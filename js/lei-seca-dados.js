// Lei Seca: cada lei fica fora dos dados principais, em dois registros:
//   {id}    = o texto da lei e as questões C/E (muda só ao importar)
//             { id, v: 2, nome, ementa, disciplinaId, divisoes, artigos, qs, partes (ver lei-seca-partes.js), criadaEm, atualizadoEm }
//   {id}_p  = o andamento (muda a cada resposta ou destaque; é pequeno)
//             { id, v: 2, prog: true, r: { questaoId: { r: 'C'|'E'|'', t, e: vezes que errou } },
//               d: { parteId: { t, s: [trechos destacados] } }, c: { artigoId: { t } },
//               m: { questaoId: { d: 'Art. 4º, II' (ou '' = volta ao do arquivo), t } }, atualizadoEm }
//   {id}_c_{artigoId} = o comentário do artigo (à parte, porque pode ter imagens)
//             { id, v: 2, com: true, artId, html, atualizadoEm }
// No aparelho: IndexedDB. Na nuvem: usuarios/{uid}/leis/{id} = { json, atualizadoEm } e leisInfo/{id} = índice leve.
// Entre aparelhos, no texto vale a versão mais recente; o andamento é juntado questão por questão e trecho por trecho.
// Registros da aba antiga (sem v: 2) são ignorados.
var LeiSecaDados = (function () {
  var BANCO = 'controle-estudos-leis', LOJA = 'leis', VERSAO = 2;
  var ESPERA_NUVEM = 4000, NOVA_TENTATIVA = 30000, LIMITE_NUVEM = 9.5 * 1024 * 1024;
  var abrindo = null, timers = {};

  function abrir() {
    if (abrindo) return abrindo;
    abrindo = new Promise(function (ok, erro) {
      if (!window.indexedDB) { erro(new Error('Este navegador não permite guardar as leis.')); return; }
      var req = indexedDB.open(BANCO, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(LOJA, { keyPath: 'id' }); };
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { erro(req.error); };
    });
    abrindo.catch(function () { abrindo = null; });
    return abrindo;
  }
  function transacao(modo, fazer) {
    return abrir().then(function (db) {
      return new Promise(function (ok, erro) {
        var t = db.transaction(LOJA, modo), pedido = fazer(t.objectStore(LOJA));
        t.oncomplete = function () { ok(pedido ? pedido.result : undefined); };
        t.onerror = function () { erro(t.error); };
        t.onabort = function () { erro(t.error || new Error('Gravação cancelada')); };
      });
    });
  }
  function obter(id) { return transacao('readonly', function (l) { return l.get(id); }).then(function (r) { return r && r.v === VERSAO ? r : null; }); }
  function todos() { return transacao('readonly', function (l) { return l.getAll(); }).then(function (r) { return (r || []).filter(function (x) { return x.v === VERSAO; }); }); }
  function gravarLocal(rec) { return transacao('readwrite', function (l) { return l.put(rec); }).then(function () { return rec; }); }
  function apagarLocal(id) { return transacao('readwrite', function (l) { l.delete(id + '_p'); return l.delete(id); }).then(function () { return transacao('readwrite', function (l) { l.delete(IDBKeyRange.bound(id + '_c_', id + '_c_￿')); }); }); }

  function nuvemPronta() { return !!(window.Nuvem && Nuvem.podeGravar && Nuvem.podeGravar() && Nuvem.salvarLei); }
  function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function andamentoVazio(leiId) { return { id: leiId + '_p', v: VERSAO, prog: true, r: {}, d: {}, c: {}, m: {}, atualizadoEm: 0 }; }
  function info(rec) { return { v: VERSAO, nome: rec.nome || '', ementa: rec.ementa || '', disciplinaId: rec.disciplinaId || '', artigos: (rec.artigos || []).length, questoes: (rec.qs || []).length, nPartes: (rec.partes || []).length, atualizadoEm: rec.atualizadoEm || 0 }; }

  // Junta dois andamentos: em cada questão e em cada dispositivo vale a marca mais recente.
  function juntar(a, b) {
    if (!b) return a;
    ['r', 'd', 'c', 'm'].forEach(function (k) {
      a[k] = a[k] || {};
      Object.keys(b[k] || {}).forEach(function (id) { if (!a[k][id] || (b[k][id].t || 0) > (a[k][id].t || 0)) a[k][id] = b[k][id]; });
    });
    a.atualizadoEm = Math.max(a.atualizadoEm || 0, b.atualizadoEm || 0);
    return a;
  }

  // Grava neste aparelho agora e agenda o envio para a nuvem.
  function salvar(rec) {
    rec.atualizadoEm = Date.now();
    rec.pendente = true;
    return gravarLocal(rec).then(function () {
      clearTimeout(timers[rec.id]); timers[rec.id] = setTimeout(function () { enviar(rec.id); }, ESPERA_NUVEM);
      return rec;
    });
  }
  function remoto(id) { return Nuvem.buscarLei(id).then(function (x) { var r = x && x.json ? JSON.parse(x.json) : null; return r && r.v === VERSAO ? r : null; }); }

  function enviar(id) {
    clearTimeout(timers[id]); delete timers[id];
    if (!nuvemPronta()) return Promise.resolve(false);
    return obter(id).then(function (rec) {
      if (!rec || !rec.pendente) return false;
      var enviado = rec.atualizadoEm;
      return (rec.prog ? remoto(id) : Promise.resolve(null)).then(function (outro) {
        var copia = JSON.parse(JSON.stringify(rec)); delete copia.pendente;
        if (rec.prog) juntar(copia, outro);
        var json = JSON.stringify(copia);
        if (json.length > LIMITE_NUVEM) { console.warn('Lei grande demais para a nuvem', id); return false; }
        return Nuvem.salvarLei(id, { json: json, atualizadoEm: copia.atualizadoEm }).then(function () {
          return rec.prog || rec.com ? null : Nuvem.salvarLeiInfo(id, info(rec));
        }).then(function () { return obter(id); }).then(function (atual) {
          if (atual && atual.atualizadoEm === enviado) { atual.pendente = false; return gravarLocal(atual); }
        }).then(function () { return true; });
      });
    }).catch(function (e) {
      console.error('Lei não enviada para a nuvem', e);
      clearTimeout(timers[id]); timers[id] = setTimeout(function () { enviar(id); }, NOVA_TENTATIVA);
      return false;
    });
  }
  function enviarPendentes() { return todos().then(function (l) { return Promise.all(l.filter(function (r) { return r.pendente; }).map(function (r) { return enviar(r.id); })); }).catch(function () {}); }
  window.addEventListener('pagehide', function () { Object.keys(timers).forEach(function (id) { enviar(id); }); });
  window.addEventListener('online', enviarPendentes);
  setInterval(function () { if (nuvemPronta()) enviarPendentes(); }, NOVA_TENTATIVA * 2);

  // Lista para a entrada da aba: as leis deste aparelho e as que só estão na nuvem, com o andamento conhecido aqui.
  function listar() {
    return todos().then(function (recs) {
      var prog = {}, porId = {};
      recs.forEach(function (r) { if (r.prog) prog[r.id] = r; });
      recs.forEach(function (r) { if (!r.prog && !r.com) porId[r.id] = Object.assign({ id: r.id, local: true, rec: r, prog: prog[r.id + '_p'] || null }, info(r)); });
      function lista() { return Object.keys(porId).map(function (k) { return porId[k]; }).sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }); }); }
      if (!nuvemPronta()) return lista();
      return Nuvem.listarLeisInfo().then(function (ix) {
        Object.keys(ix).forEach(function (id) {
          var x = ix[id];
          if (x.v !== VERSAO) return;
          if (x.apagada) { if (porId[id] && x.atualizadoEm >= porId[id].atualizadoEm) { delete porId[id]; apagarLocal(id); } return; } // excluída em outro aparelho
          if (!porId[id]) porId[id] = Object.assign({ id: id }, x);
        });
        return lista();
      }).catch(function () { return lista(); });
    });
  }

  // ---------- Comentários ----------
  function chaveCom(leiId, artId) { return leiId + '_c_' + artId; }
  // { artigoId: html }; os que mudaram em outro aparelho são baixados (o andamento diz quando cada um mudou).
  function comentarios(id, prog) {
    var r = {};
    return Promise.all(Object.keys(prog.c || {}).map(function (art) {
      var k = chaveCom(id, art);
      return obter(k).then(function (local) {
        if ((local && local.atualizadoEm >= prog.c[art].t) || !nuvemPronta()) return local;
        return remoto(k).then(function (x) { if (!x) return local; x.pendente = false; return gravarLocal(x); }).catch(function () { return local; });
      }).then(function (x) { if (x && x.html) r[art] = x.html; });
    })).then(function () { return r; });
  }
  function salvarComentario(leiId, artId, html, prog) {
    return salvar({ id: chaveCom(leiId, artId), v: VERSAO, com: true, artId: artId, html: html }).then(function (rec) {
      prog.c = prog.c || {}; prog.c[artId] = { t: rec.atualizadoEm };
      return salvar(prog);
    });
  }

  // Abrir uma lei: { lei, prog, com }, já com o que veio da nuvem.
  function carregar(id) {
    return carregarBase(id).then(function (x) { return comentarios(id, x.prog).then(function (c) { x.com = c; return x; }); });
  }
  function carregarBase(id) {
    return Promise.all([obter(id), obter(id + '_p')]).then(function (l) {
      var lei = l[0], prog = l[1] || andamentoVazio(id);
      if (!nuvemPronta()) return { lei: lei, prog: prog };
      return Promise.all([
        Nuvem.listarLeisInfo().then(function (ix) { // só baixa o texto se o da nuvem for mais novo
          var x = ix[id];
          if (x && x.v === VERSAO && !x.apagada && (!lei || x.atualizadoEm > lei.atualizadoEm)) return remoto(id).then(function (r) { if (r) { lei = r; r.pendente = false; return gravarLocal(r); } });
        }).catch(function (e) { console.error(e); }),
        remoto(id + '_p').then(function (r) { if (r) { juntar(prog, r); return gravarLocal(prog); } }).catch(function (e) { console.error(e); })
      ]).then(function () { return { lei: lei, prog: prog }; });
    });
  }

  function apagar(id) {
    Object.keys(timers).forEach(function (k) { if (k === id || k.indexOf(id + '_') === 0) { clearTimeout(timers[k]); delete timers[k]; } });
    var nuvem = nuvemPronta() ? obter(id + '_p').then(function (p) {
      return Promise.all([id, id + '_p'].concat(Object.keys((p && p.c) || {}).map(function (a) { return chaveCom(id, a); })).map(function (k) { return Nuvem.apagarLei(k); }));
    }).then(function () { return Nuvem.salvarLeiInfo(id, { v: VERSAO, apagada: true, atualizadoEm: Date.now() }); }).catch(function (e) { console.error(e); }) : Promise.resolve();
    return nuvem.then(function () { return apagarLocal(id); });
  }

  // Backup: leis e andamento vão juntos no arquivo.
  function exportarTodos() { return todos().then(function (l) { return l.map(function (r) { var c = Object.assign({}, r); delete c.pendente; return c; }); }).catch(function () { return []; }); }
  function importarTodos(lista) {
    return transacao('readwrite', function (l) {
      (lista || []).forEach(function (r) { if (!r || !r.id || r.v !== VERSAO) return;
        var agora = Date.now();
        if (r.prog) Object.keys(r.c || {}).forEach(function (a) { r.c[a].t = agora; }); // os outros aparelhos baixam os comentários restaurados
        l.put(Object.assign({}, r, { pendente: true, atualizadoEm: agora })); });
    }).then(enviarPendentes);
  }

  return { listar: listar, carregar: carregar, obter: obter, salvar: salvar, salvarComentario: salvarComentario, apagar: apagar, novoId: novoId, andamentoVazio: andamentoVazio, juntar: juntar, exportarTodos: exportarTodos, importarTodos: importarTodos, enviarPendentes: enviarPendentes };
})();
