// Cards do "Gerador de Anki" dentro do programa (aba Anki).
//   Notas e imagens: só neste aparelho (IndexedDB "controle-estudos-anki"), importadas de um .apkg.
//                    Com o Google Drive ligado, o .apkg também sobe para o Drive e os outros aparelhos o importam de lá.
//   Progresso:       Dados.db.anki (vai para a nuvem com o resto): agenda de cada card, dias com revisão e as matérias
//                    escolhidas à mão para os baralhos. A agenda do programa NÃO conversa com a do Anki.
var AnkiDados = (function () {
  var BANCO = 'controle-estudos-anki', NOTAS = 'notas', MIDIA = 'midia', ARQS = 'arquivos';
  var CDN = 'https://cdn.jsdelivr.net/npm/';
  var LIBS = { jszip: CDN + 'jszip@3.10.1/dist/jszip.min.js', fzstd: CDN + 'fzstd@0.1.1/umd/index.js', sql: CDN + 'sql.js@1.10.3/dist/sql-wasm.js' };
  var SQL_DIR = CDN + 'sql.js@1.10.3/dist/';
  var KATEX = CDN + 'katex@0.16.11/dist/';
  var CHAVE_DRIVE_LOCAL = 'controle-estudos.anki-drive-importados';

  // ---------- Banco local ----------
  var abrindo = null;
  function abrir() {
    if (abrindo) return abrindo;
    abrindo = new Promise(function (ok, erro) {
      if (!window.indexedDB) { erro(new Error('Este navegador não permite guardar os cards.')); return; }
      var req = indexedDB.open(BANCO, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(NOTAS)) db.createObjectStore(NOTAS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(MIDIA)) db.createObjectStore(MIDIA, { keyPath: 'nome' });
        if (!db.objectStoreNames.contains(ARQS)) db.createObjectStore(ARQS, { keyPath: 'nome' });
      };
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { erro(req.error); };
    });
    abrindo.catch(function () { abrindo = null; });
    return abrindo;
  }
  function transacao(lojas, modo, fazer) {
    return abrir().then(function (db) {
      return new Promise(function (ok, erro) {
        var t = db.transaction(lojas, modo);
        var pedido = fazer(t);
        t.oncomplete = function () { ok(pedido && 'result' in pedido ? pedido.result : undefined); };
        t.onerror = function () { erro(t.error); };
        t.onabort = function () { erro(t.error || new Error('Gravação cancelada')); };
      });
    });
  }

  // ---------- Notas em memória ----------
  var notas = null, porId = {}, carregando = null, ouvintes = [];
  function aoMudar(f) { ouvintes.push(f); }
  function avisar() { indice = null; ouvintes.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }
  function carregar() {
    if (notas) return Promise.resolve(notas);
    if (carregando) return carregando;
    carregando = transacao(NOTAS, 'readonly', function (t) { return t.objectStore(NOTAS).getAll(); }).then(function (lista) {
      notas = lista || []; porId = {};
      notas.forEach(function (n) { porId[n.id] = n; });
      carregando = null;
      migrarLegado();
      return limparExcluidas().then(function () { return notas; });
    }, function (e) { carregando = null; notas = []; porId = {}; console.error(e); return notas; });
    return carregando;
  }
  function pronto() { return !!notas; }
  // Cards visíveis: os que têm ao menos uma importação não excluída (a exclusão vem também de outro aparelho, pela nuvem).
  // Cards excluídos na tela de estudo também ficam de fora (mesmo importando o baralho de novo), até serem restaurados.
  function todas() { var x = estado().excluidos; return (notas || []).filter(function (n) { return !(x[n.id] && x[n.id].x) && !!importacaoDe(n); }); }
  // ---------- Cards excluídos ----------
  // estado().excluidos: { idDaNota: { x: true/false, em } } (restaurar grava x: false, para a nuvem não trazer de volta a exclusão).
  function excluirCard(id) { estado().excluidos[id] = { x: true, em: Date.now() }; Dados.salvar(); avisar(); }
  function restaurarCard(id) { estado().excluidos[id] = { x: false, em: Date.now() }; Dados.salvar(); avisar(); }
  function idsExcluidos() { var x = estado().excluidos; return Object.keys(x).filter(function (id) { return x[id].x && porId[id]; }); }
  function restaurarTodos() { idsExcluidos().forEach(function (id) { estado().excluidos[id] = { x: false, em: Date.now() }; }); Dados.salvar(); avisar(); }
  function nota(id) { return porId[id] || null; }

  // ---------- Bibliotecas (só na importação e nas fórmulas) ----------
  var scripts = {};
  function script(url) {
    if (scripts[url]) return scripts[url];
    scripts[url] = new Promise(function (ok, erro) {
      var s = document.createElement('script');
      s.src = url; s.async = true;
      s.onload = function () { ok(); };
      s.onerror = function () { delete scripts[url]; erro(new Error('Não foi possível carregar uma biblioteca (sem internet?).')); };
      document.head.appendChild(s);
    });
    return scripts[url];
  }
  var sqlPronto = null;
  function bibliotecas() {
    return Promise.all([script(LIBS.jszip), script(LIBS.fzstd), script(LIBS.sql)]).then(function () {
      if (!sqlPronto) sqlPronto = window.initSqlJs({ locateFile: function (f) { return SQL_DIR + f; } });
      return sqlPronto;
    });
  }
  // Fórmulas em LaTeX (\[ … \] e \( … \)) dos cards de Fórmula: KaTeX, carregado na primeira vez que aparece uma.
  var katexPronto = null;
  function temFormula(html) { return /\\\[|\\\(/.test(html || ''); }
  function renderizarFormulas(no) {
    if (!no || !temFormula(no.innerHTML)) return Promise.resolve();
    if (!katexPronto) {
      var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = KATEX + 'katex.min.css'; document.head.appendChild(css);
      katexPronto = script(KATEX + 'katex.min.js').then(function () { return script(KATEX + 'contrib/auto-render.min.js'); });
      katexPronto.catch(function () { katexPronto = null; });
    }
    return katexPronto.then(function () {
      if (window.renderMathInElement) window.renderMathInElement(no, { delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }], throwOnError: false });
    }).catch(function (e) { console.warn(e); });
  }

  // ---------- Leitura do .apkg ----------
  // .apkg = zip com a coleção (SQLite) e as imagens numeradas. Anki atual: coleção "collection.anki21b" e cada imagem
  // comprimidas com zstd, e o mapa "media" em protobuf (também zstd). Anki antigo: "collection.anki21"/"anki2" e "media" em JSON.
  function zstd(u8) { return u8 && u8[0] === 0x28 && u8[1] === 0xb5 && u8[2] === 0x2f && u8[3] === 0xfd ? window.fzstd.decompress(u8) : u8; }
  function varint(b, p) { var v = 0, s = 0, x; do { x = b[p.i++]; v += (x & 0x7f) * Math.pow(2, s); s += 7; } while (x >= 0x80); return v; }
  // Campos de uma mensagem protobuf: [{ n: número, b: bytes }] (só os de tamanho variável; os outros são pulados).
  function camposPb(b) {
    var r = [], p = { i: 0 };
    while (p.i < b.length) {
      var k = varint(b, p), n = Math.floor(k / 8), t = k & 7;
      if (t === 0) varint(b, p);
      else if (t === 2) { var len = varint(b, p); r.push({ n: n, b: b.subarray(p.i, p.i + len) }); p.i += len; }
      else if (t === 5) p.i += 4;
      else if (t === 1) p.i += 8;
      else break;
    }
    return r;
  }
  var utf8 = new TextDecoder('utf-8');
  function mapaMidia(zip) {
    var f = zip.file('media');
    if (!f) return Promise.resolve({});
    return f.async('uint8array').then(function (u8) {
      var bruto = zstd(u8), mapa = {};
      var texto = bruto[0] === 0x7b ? utf8.decode(bruto) : null; // "{" = JSON do formato antigo
      if (texto) { try { return JSON.parse(texto); } catch (e) { return {}; } }
      camposPb(bruto).filter(function (c) { return c.n === 1; }).forEach(function (c, i) {
        var nome = camposPb(c.b).filter(function (x) { return x.n === 1; })[0];
        if (nome) mapa[String(i)] = utf8.decode(nome.b);
      });
      return mapa;
    });
  }
  function consulta(db, sql) {
    try {
      var r = db.exec(sql)[0];
      if (!r) return [];
      return r.values.map(function (v) { var o = {}; r.columns.forEach(function (c, i) { o[c] = v[i]; }); return o; });
    } catch (e) { return null; }
  }
  // Modelos e campos (Anki atual: tabelas notetypes/fields; antigo: JSON em col.models).
  function modelos(db) {
    var r = {}, nts = consulta(db, 'select id, name from notetypes');
    if (nts && nts.length) {
      nts.forEach(function (m) { r[m.id] = { nome: m.name, campos: [] }; });
      (consulta(db, 'select ntid, ord, name from fields order by ntid, ord') || []).forEach(function (f) { if (r[f.ntid]) r[f.ntid].campos[f.ord] = f.name; });
      return r;
    }
    var col = consulta(db, 'select models, decks from col');
    if (col && col[0]) {
      var ms = JSON.parse(col[0].models || '{}');
      Object.keys(ms).forEach(function (id) { r[id] = { nome: ms[id].name, campos: (ms[id].flds || []).sort(function (a, b) { return a.ord - b.ord; }).map(function (f) { return f.name; }) }; });
    }
    return r;
  }
  function baralhos(db) {
    var r = {}, ds = consulta(db, 'select id, name from decks');
    if (ds && ds.length) { ds.forEach(function (d) { r[d.id] = String(d.name).split('\u001f').join('::'); }); return r; }
    var col = consulta(db, 'select decks from col');
    if (col && col[0]) { var js = JSON.parse(col[0].decks || '{}'); Object.keys(js).forEach(function (id) { r[id] = js[id].name; }); }
    return r;
  }
  // Tipo do card pelos campos do modelo (vale para os modelos do Gerador e para os antigos).
  function tipoPelosCampos(cs) {
    function tem(n) { return cs.indexOf(n) >= 0; }
    if (tem('Afirmativa')) return 'ce';
    if (tem('Enunciado') && tem('Status')) return 'ce-antigo';
    if (tem('Descricao') && tem('Resposta')) return 'desc';
    if (tem('Itens')) return 'lista';
    if (tem('ItemA') && tem('ItemB')) return 'comp';
    if (tem('Formula')) return 'form';
    if (tem('Explicacao')) return 'expl';
    return 'basico';
  }
  function hex(texto) { var b = new TextEncoder().encode(texto), s = ''; for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }
  function idDaNota(guid) { return 'n' + hex(guid); } // a chave vai para a nuvem: só letras e números

  function lerApkg(arquivo, aoProgresso) {
    var passo = aoProgresso || function () {};
    passo('Carregando as bibliotecas…');
    return bibliotecas().then(function (SQL) {
      passo('Abrindo o arquivo…');
      return window.JSZip.loadAsync(arquivo).then(function (zip) {
        var nomeCol = ['collection.anki21b', 'collection.anki21', 'collection.anki2'].filter(function (n) { return zip.file(n); })[0];
        if (!nomeCol) throw new Error('Este arquivo não parece ser um baralho do Anki (.apkg).');
        return Promise.all([zip.file(nomeCol).async('uint8array'), mapaMidia(zip)]).then(function (r) {
          var db = new SQL.Database(zstd(r[0]));
          try {
            var ms = modelos(db), ds = baralhos(db);
            var deckDaNota = {};
            (consulta(db, 'select nid, did, ord from cards order by ord desc') || []).forEach(function (c) { deckDaNota[c.nid] = c.did; });
            var lista = (consulta(db, 'select id, guid, mid, mod, tags, flds from notes') || []).map(function (n) {
              var m = ms[n.mid] || { nome: 'Desconhecido', campos: [] }, valores = String(n.flds || '').split('\u001f'), campos = {};
              m.campos.forEach(function (nome, i) { if (nome) campos[nome] = valores[i] || ''; });
              if (!m.campos.length) valores.forEach(function (v, i) { campos['Campo ' + (i + 1)] = v; });
              return { id: idDaNota(String(n.guid)), guid: String(n.guid), nid: n.id, modelo: m.nome, tipo: tipoPelosCampos(m.campos), campos: campos,
                deck: ds[deckDaNota[n.id]] || '', tags: String(n.tags || '').trim().split(/\s+/).filter(Boolean), mod: n.mod || 0 };
            });
            if (/anki2$/.test(nomeCol) && !lista.length) throw new Error('Este .apkg está no formato de aviso do Anki novo: exporte de novo pelo Anki atualizado.');
            return { notas: lista, mapa: r[1], zip: zip };
          } finally { db.close(); }
        });
      });
    }).then(function (x) {
      // Só as imagens usadas pelos cards.
      var usadas = {};
      x.notas.forEach(function (n) { Object.keys(n.campos).forEach(function (k) { String(n.campos[k]).replace(/src=["']([^"']+)["']/gi, function (_, s) { usadas[decodeURIComponent(s)] = true; usadas[s] = true; }); }); });
      var midia = [], numeros = Object.keys(x.mapa).filter(function (k) { return usadas[x.mapa[k]] && x.zip.file(k); });
      passo('Lendo ' + numeros.length + ' imagens…');
      return Promise.all(numeros.map(function (k) {
        return x.zip.file(k).async('uint8array').then(function (u8) {
          var nome = x.mapa[k], ext = (nome.split('.').pop() || '').toLowerCase();
          var tipo = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }[ext] || 'application/octet-stream';
          midia.push({ nome: nome, blob: new Blob([zstd(u8)], { type: tipo }) });
        });
      })).then(function () { return { notas: x.notas, midia: midia }; });
    });
  }

  // ---------- Importações ----------
  // Cada arquivo importado é uma importação, com destino: matéria e bloco escolhidos (ou automático, pelo nome do baralho).
  // Um bloco pode receber vários arquivos. Excluir uma importação tira os cards que só vieram dela (o progresso fica
  // guardado: importando de novo, eles voltam de onde pararam). A lista fica em Dados.db.anki.importacoes (vai para a
  // nuvem): { id: { nome, tamanho, cards, em, disciplinaId, blocoId, driveId, excluida } }; cada nota guarda imps: [ids].
  function novoIdImp() { return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function importacoes() { return estado().importacoes; }
  function importacao(id) { var r = importacoes()[id]; return r && !r.excluida ? r : null; }
  // A importação que vale para a nota: a mais recente que não foi excluída (sem registro ainda, conta como válida).
  function importacaoDe(n) {
    var ims = n.imps || [], todas = importacoes();
    for (var i = ims.length - 1; i >= 0; i--) {
      var r = todas[ims[i]];
      if (!r) return { id: ims[i] };
      if (!r.excluida) return Object.assign({ id: ims[i] }, r);
    }
    return null;
  }
  // Cards importados antes das importações existirem (versão 2026-12-01c): uma importação automática por arquivo.
  function migrarLegado() {
    var semImp = (notas || []).filter(function (n) { return !n.imps; });
    if (!semImp.length) return;
    var porArq = {};
    semImp.forEach(function (n) { var a = n.arquivo || 'Importação anterior'; (porArq[a] || (porArq[a] = [])).push(n); });
    Object.keys(porArq).forEach(function (a) {
      var id = 'leg' + hex(a).slice(0, 240);
      if (!importacoes()[id]) importacoes()[id] = { nome: a, tamanho: 0, cards: porArq[a].length, em: porArq[a][0].importadoEm || Date.now(), disciplinaId: null, blocoId: null, driveId: null };
      porArq[a].forEach(function (n) { n.imps = [id]; });
    });
    Dados.salvar();
    transacao(NOTAS, 'readwrite', function (t) { var l = t.objectStore(NOTAS); semImp.forEach(function (n) { l.put(n); }); }).catch(function (e) { console.error(e); });
  }
  // Apaga deste aparelho os cards cujas importações foram todas excluídas (aqui ou em outro aparelho).
  function limparExcluidas() {
    var sair = [], mudar = [];
    (notas || []).forEach(function (n) {
      if (!n.imps || !n.imps.length) return;
      var vivas = n.imps.filter(function (id) { var r = importacoes()[id]; return !r || !r.excluida; });
      if (!vivas.length) sair.push(n); else if (vivas.length !== n.imps.length) { n.imps = vivas; mudar.push(n); }
    });
    if (!sair.length && !mudar.length) return Promise.resolve();
    return transacao(NOTAS, 'readwrite', function (t) {
      var l = t.objectStore(NOTAS);
      sair.forEach(function (n) { l.delete(n.id); });
      mudar.forEach(function (n) { l.put(n); });
    }).then(function () {
      var fora = {}; sair.forEach(function (n) { fora[n.id] = true; delete porId[n.id]; });
      notas = notas.filter(function (n) { return !fora[n.id]; });
      avisar();
    }).catch(function (e) { console.error(e); });
  }

  // Guarda o que veio do .apkg. destino: { disciplinaId, blocoId } (vazio = automático); impId: o da importação que veio
  // do Google Drive (outro aparelho). A mesma nota (mesmo GUID) é atualizada, sem duplicar, e mantém o progresso.
  function importar(arquivo, aoProgresso, destino, impId) {
    destino = destino || {};
    return Promise.all([lerApkg(arquivo, aoProgresso), carregar()]).then(function (r) {
      var x = r[0], novos = 0, alterados = 0, iguais = 0, agora = Date.now(), id = impId || novoIdImp();
      x.notas.forEach(function (n) {
        var antiga = porId[n.id];
        if (!antiga) novos++;
        else if (JSON.stringify(antiga.campos) !== JSON.stringify(n.campos) || antiga.deck !== n.deck || antiga.tags.join(' ') !== n.tags.join(' ')) alterados++;
        else iguais++;
        n.importadoEm = antiga ? antiga.importadoEm : agora;
        n.atualizadoEm = agora;
        n.arquivo = arquivo.name || '';
        n.imps = (antiga && antiga.imps ? antiga.imps.filter(function (i) { return i !== id; }) : []).concat([id]);
      });
      if (aoProgresso) aoProgresso('Guardando ' + x.notas.length + ' cards…');
      return transacao([NOTAS, MIDIA], 'readwrite', function (t) {
        var ln = t.objectStore(NOTAS), lm = t.objectStore(MIDIA);
        x.notas.forEach(function (n) { ln.put(n); });
        x.midia.forEach(function (m) { lm.put(m); });
      }).then(function () {
        x.notas.forEach(function (n) { if (!porId[n.id]) notas.push(n); else notas[notas.indexOf(porId[n.id])] = n; porId[n.id] = n; });
        x.midia.forEach(function (m) { if (urls[m.nome]) { URL.revokeObjectURL(urls[m.nome]); delete urls[m.nome]; } });
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
        var ant = importacoes()[id];
        importacoes()[id] = { nome: arquivo.name || 'baralho.apkg', tamanho: arquivo.size || 0, cards: x.notas.length, em: ant ? ant.em : agora,
          disciplinaId: destino.disciplinaId || null, blocoId: destino.blocoId || null, driveId: ant ? ant.driveId || null : null };
        Dados.salvar();
        avisar();
        return { id: id, total: x.notas.length, novos: novos, alterados: alterados, iguais: iguais, imagens: x.midia.length, ids: x.notas.map(function (n) { return n.id; }) };
      });
    });
  }
  function excluirImportacao(id) {
    var r = importacoes()[id];
    if (!r) return Promise.resolve();
    if (r.driveId && window.Drive && Drive.configurado()) Drive.apagar(r.driveId);
    importacoes()[id] = { nome: r.nome, excluida: true, em: Date.now() };
    Dados.salvar();
    removerArquivo(id).catch(function () {});
    return limparExcluidas().then(avisar);
  }
  function listaImportacoes() {
    var t = importacoes(), cont = {};
    (notas || []).forEach(function (n) { var i = importacaoDe(n); if (i) cont[i.id] = (cont[i.id] || 0) + 1; });
    return Object.keys(t).filter(function (k) { return !t[k].excluida; }).map(function (k) { return Object.assign({ id: k, ativos: cont[k] || 0 }, t[k]); })
      .sort(function (a, b) { return (b.em || 0) - (a.em || 0); });
  }

  // ---------- Imagens ----------
  var urls = {};
  function urlMidia(nome) {
    if (urls[nome]) return Promise.resolve(urls[nome]);
    return transacao(MIDIA, 'readonly', function (t) { return t.objectStore(MIDIA).get(nome); }).then(function (m) {
      if (!m) return null;
      urls[nome] = urls[nome] || URL.createObjectURL(m.blob);
      return urls[nome];
    }).catch(function () { return null; });
  }
  // Troca o src das imagens do card (nome do arquivo no .apkg) pela imagem guardada neste aparelho.
  function resolverImagens(no) {
    Array.prototype.forEach.call(no.querySelectorAll('img[data-midia]'), function (img) {
      var nome = img.getAttribute('data-midia');
      urlMidia(nome).then(function (u) { if (!u) { try { u = decodeURIComponent(nome); } catch (e) { u = null; } return u && u !== nome ? urlMidia(u) : null; } return u; })
        .then(function (u) { if (u) img.src = u; else img.classList.add('midia-faltando'); });
    });
  }

  // ---------- Arquivos .apkg para o Google Drive ----------
  function guardarArquivo(nome, blob) { return transacao(ARQS, 'readwrite', function (t) { return t.objectStore(ARQS).put({ nome: nome, blob: blob, em: Date.now() }); }); }
  function obterArquivo(nome) { return transacao(ARQS, 'readonly', function (t) { return t.objectStore(ARQS).get(nome); }).then(function (r) { return r || null; }); }
  function removerArquivo(nome) { return transacao(ARQS, 'readwrite', function (t) { return t.objectStore(ARQS).delete(nome); }); }
  // Importações no Drive (a lista vai na nuvem, comum aos aparelhos) e quais já foram importadas neste aparelho.
  function importadosAqui() { try { return JSON.parse(localStorage.getItem(CHAVE_DRIVE_LOCAL) || '{}') || {}; } catch (e) { return {}; } }
  function marcarImportadoAqui(impId) { var m = importadosAqui(); m[impId] = Date.now(); try { localStorage.setItem(CHAVE_DRIVE_LOCAL, JSON.stringify(m)); } catch (e) { /* tenta de novo depois */ } }
  function pendentesDoDrive() {
    var aqui = importadosAqui(), tem = {};
    (notas || []).forEach(function (n) { (n.imps || []).forEach(function (i) { tem[i] = true; }); });
    return listaImportacoes().filter(function (x) { return x.driveId && !aqui[x.id] && !tem[x.id]; });
  }
  function arquivoEnviado(impId, driveId) {
    var r = importacoes()[impId];
    if (!r || r.excluida) return false; // excluída enquanto enviava: o arquivo do Drive vai para a lixeira
    r.driveId = driveId;
    Dados.salvar();
    marcarImportadoAqui(impId);
    return true;
  }

  // ---------- Progresso (Dados.db.anki) ----------
  // cards: { idDaNota: { d: próxima revisão, i: intervalo (dias), f: facilidade, r: revisões, e: erros, u: última, ue: último erro, n: última nota } }
  // materias: { grupoDoBaralho: disciplinaId | 'nenhuma' } ; dias: { 'AAAA-MM-DD': cards revisados } ; importacoes: ver acima
  function estado() {
    var db = Dados.db, a = db.anki || (db.anki = {});
    if (!a.cards) a.cards = {};
    if (!a.materias) a.materias = {};
    if (!a.dias) a.dias = {};
    if (!a.importacoes) a.importacoes = {};
    if (!a.excluidos) a.excluidos = {};
    return a;
  }
  function progresso(id) { return estado().cards[id] || null; }
  function situacao(id, hoje) {
    var p = progresso(id);
    if (!p || !p.r) return 'novo';
    if (p.d <= (hoje || UI.hoje())) return 'vencido';
    return p.i < 7 ? 'aprendendo' : 'emdia';
  }
  var NOTAS_NOMES = { 1: 'Errei', 2: 'Acertei no chute', 3: 'Acertei', 4: 'Muito fácil' };
  // Agenda própria (4 botões): na 1ª vez (ou depois de um erro) 2 / 3 / 5 dias; depois o intervalo cresce ×1,3 / ×facilidade / ×3,5.
  function calcular(p, nota) {
    var x = p ? Object.assign({}, p) : { i: 0, f: 2.5, r: 0, e: 0 }, base = x.i > 0, i;
    if (nota === 1) { x.e = (x.e || 0) + 1; x.f = Math.max(1.3, (x.f || 2.5) - 0.2); x.i = 0; i = 1; }
    else {
      if (nota === 2) { i = base ? Math.max(x.i + 1, Math.round(x.i * 1.3)) : 2; x.f = Math.max(1.3, (x.f || 2.5) - 0.15); }
      else if (nota === 3) i = base ? Math.max(x.i + 1, Math.round(x.i * (x.f || 2.5))) : 3;
      else { i = base ? Math.max(x.i + 2, Math.round(x.i * 3.5)) : 5; x.f = Math.min(3.5, (x.f || 2.5) + 0.15); }
      i = Math.min(i, 365); x.i = i;
    }
    return { p: x, dias: i };
  }
  function previsao(id, nota) { return calcular(progresso(id), nota).dias; }
  function textoDias(n) {
    if (n <= 1) return 'amanhã';
    if (n < 30) return n + ' dias';
    if (n < 365) { var m = Math.round(n / 30); return m + (m === 1 ? ' mês' : ' meses'); }
    return '1 ano';
  }
  function responder(id, nota) {
    var a = estado(), hoje = UI.hoje(), c = calcular(a.cards[id], nota), p = c.p;
    p.d = UI.somarDias(hoje, c.dias); p.r = (p.r || 0) + 1; p.u = hoje; p.n = nota;
    if (nota === 1) p.ue = hoje;
    a.cards[id] = p;
    a.dias[hoje] = (a.dias[hoje] || 0) + 1;
    // Guarda só os últimos 400 dias de contagem.
    var limite = UI.somarDias(hoje, -400);
    Object.keys(a.dias).forEach(function (d) { if (d < limite) delete a.dias[d]; });
    Dados.salvar();
    return p;
  }
  function desfazer(id, anterior) {
    var a = estado(), hoje = UI.hoje();
    if (anterior) a.cards[id] = anterior; else delete a.cards[id];
    if (a.dias[hoje]) a.dias[hoje]--;
    Dados.salvar();
  }
  function revisadosHoje() { return estado().dias[UI.hoje()] || 0; }
  // Dias seguidos com revisão no programa (hoje conta se já houve; senão, a sequência até ontem).
  function sequencia() {
    var dias = estado().dias, d = UI.hoje(), n = 0;
    if (!dias[d]) d = UI.somarDias(d, -1);
    while (dias[d]) { n++; d = UI.somarDias(d, -1); }
    return n;
  }

  // ---------- Ligação com matérias e blocos do programa ----------
  // Matéria: pelo nome do baralho ("Reestruturação::02. Contabilidade Geral e Avançada 📊::Bloco 01 - …" → "02. Contabilidade")
  // ou pelo campo Matéria; pode ser trocada à mão (estado().materias). Bloco: "Bloco 03" no baralho → Bloco 03 da matéria;
  // um nível entre a matéria e o bloco ("08. Exatas::Matemática Financeira::Bloco 02") vira o bloco que tem essa aula;
  // sem "Bloco" no baralho, a etiqueta "Aula_NN" → os blocos que têm a "Aula NN".
  function chave(t) {
    return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s]/g, ' ').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function semNumero(t) { return chave(t).replace(/^\d+\s+/, ''); }
  var RE_BLOCO = /^\s*bloco\s*0*(\d+)/i;
  function grupoDe(n) {
    var segs = String(n.deck || '').split('::'), i = segs.findIndex(function (s) { return RE_BLOCO.test(s); });
    return i > 0 ? segs.slice(0, i).join('::') : n.deck || '(sem baralho)';
  }
  function nomeDoGrupo(g) { var s = String(g).split('::'); return s[s.length - 1].replace(/[^\p{L}\p{N}\s.,()\-–]/gu, '').trim() || g; }
  function parecido(a, b) { return a && b && (a === b || (a.length >= 5 && b.length >= 5 && (a.indexOf(b) === 0 || b.indexOf(a) === 0))); }
  function materiaAutomatica(grupo, materiaCampo) {
    var ds = Dados.disciplinas(), segs = String(grupo).split('::').reverse().map(semNumero).concat([semNumero(materiaCampo)]).filter(Boolean);
    // Nome igual vence; depois, o começo do nome (o mais longo, para "Contabilidade de Custos" não cair em "Contabilidade").
    for (var k = 0; k < segs.length; k++) {
      var igual = ds.filter(function (x) { return semNumero(x.nome) === segs[k]; })[0];
      if (igual) return igual;
    }
    for (k = 0; k < segs.length; k++) {
      var cands = ds.filter(function (x) { return parecido(semNumero(x.nome), segs[k]); })
        .sort(function (a, b) { return semNumero(b.nome).length - semNumero(a.nome).length; });
      if (cands.length) return cands[0];
    }
    return null;
  }
  function materiaDoGrupo(grupo, materiaCampo) {
    var m = estado().materias[chaveGrupo(grupo)];
    if (m === 'nenhuma') return null;
    if (m) { var d = Dados.disciplina(m); if (d) return d; }
    return materiaAutomatica(grupo, materiaCampo);
  }
  function chaveGrupo(g) { return 'g' + hex(String(g)).slice(0, 200); }
  function escolherMateria(grupo, disciplinaId) {
    var a = estado();
    if (disciplinaId) a.materias[chaveGrupo(grupo)] = disciplinaId; else delete a.materias[chaveGrupo(grupo)];
    Dados.salvar();
    indice = null;
  }
  function blocoPorNumero(d, num) {
    return Dados.blocosDe(d.id).filter(function (b) { var m = RE_BLOCO.exec(b.nome); return m && Number(m[1]) === num; })[0] || null;
  }
  function blocosDaNota(n, d) {
    if (!d) return [];
    var segs = String(n.deck || '').split('::'), iB = segs.findIndex(function (s) { return RE_BLOCO.test(s); }), bs = Dados.blocosDe(d.id);
    if (iB > 0) {
      // Nível intermediário (ex.: "Matemática Financeira") que é o nome de uma aula da matéria.
      var meio = segs[iB - 1], cm = semNumero(meio);
      if (!parecido(semNumero(d.nome), cm)) {
        var comAula = bs.filter(function (b) { return (b.materiais || []).some(function (a) { return parecido(semNumero(a.nome), cm); }); });
        if (comAula.length) return comAula.slice(0, 1);
      }
      var b = blocoPorNumero(d, Number(RE_BLOCO.exec(segs[iB])[1]));
      return b ? [b] : [];
    }
    var nums = n.tags.map(function (t) { var m = /(?:^|::)aula[_\s-]*0*(\d+)$/i.exec(t); return m ? Number(m[1]) : null; }).filter(function (x) { return x != null; });
    if (!nums.length) return [];
    return bs.filter(function (b) { return (b.materiais || []).some(function (a) { var m = /\baula\s*0*(\d+)\b/i.exec(a.nome); return m && nums.indexOf(Number(m[1])) >= 0; }); });
  }
  // Índice (refeito quando os cards ou as matérias mudam): por bloco, por matéria e os grupos de baralho.
  var indice = null, indiceDe = null;
  function indexar() {
    var marca = Dados.db.atualizadoEm + '|' + todas().length;
    if (indice && indiceDe === marca) return indice;
    var r = { porBloco: {}, porMateria: {}, semBloco: {}, grupos: {}, daNota: {} }, memo = {};
    todas().forEach(function (n) {
      // Destino escolhido na importação: o bloco (e a matéria dele) ou só a matéria (bloco pelo baralho/etiqueta).
      var imp = importacaoDe(n), bEsc = imp && imp.blocoId ? Dados.bloco(imp.blocoId) : null;
      var dEsc = bEsc ? Dados.disciplina(bEsc.disciplinaId) : imp && imp.disciplinaId ? Dados.disciplina(imp.disciplinaId) : null;
      var d = dEsc;
      if (!d) {
        var g = grupoDe(n), mc = n.campos.Materia || n.campos.Titulo || '';
        if (!(g in memo)) memo[g] = materiaDoGrupo(g, mc);
        d = memo[g];
        var gr = r.grupos[g] || (r.grupos[g] = { grupo: g, nome: nomeDoGrupo(g), materiaCampo: mc, disciplina: d, auto: materiaAutomatica(g, mc), ids: [] });
        gr.ids.push(n.id);
      }
      if (!d) { r.daNota[n.id] = { disciplinaId: null, blocoIds: [] }; return; }
      var bs = bEsc ? [bEsc] : blocosDaNota(n, d);
      (r.porMateria[d.id] || (r.porMateria[d.id] = [])).push(n.id);
      if (!bs.length) (r.semBloco[d.id] || (r.semBloco[d.id] = [])).push(n.id);
      bs.forEach(function (b) { (r.porBloco[b.id] || (r.porBloco[b.id] = [])).push(n.id); });
      r.daNota[n.id] = { disciplinaId: d.id, blocoIds: bs.map(function (b) { return b.id; }) };
    });
    indice = r; indiceDe = marca;
    return r;
  }
  function idsDosBlocos(blocoIds) {
    var ix = indexar(), visto = {}, r = [];
    blocoIds.forEach(function (b) { (ix.porBloco[b] || []).forEach(function (id) { if (!visto[id]) { visto[id] = true; r.push(id); } }); });
    return r;
  }
  function idsDaMateria(disciplinaId) { return (indexar().porMateria[disciplinaId] || []).slice(); }
  function contar(ids) {
    var hoje = UI.hoje(), c = { total: ids.length, novo: 0, vencido: 0, aprendendo: 0, emdia: 0 };
    ids.forEach(function (id) { c[situacao(id, hoje)]++; });
    return c;
  }

  // Blocos da etapa atual do ciclo: bateria/teoria → o bloco; erros de um par → os 2 blocos; erros de todos → todos;
  // questões do PDF → os blocos da parte; Modo Revisão → todos os blocos da matéria.
  function blocosDaEtapa(d) {
    var modo = Dados.modoDeEstudo(d.id), atual = modo.modo === 'leitura' && modo.plano ? modo.plano.pendentes[0] : null;
    if (d.ehGrupo) return { blocos: Dados.idsDaUnidade(d.id).reduce(function (r, id) { return r.concat(Dados.blocosDe(id)); }, []), etapa: 'Modo Revisão' };
    if (!atual) return { blocos: Dados.blocosDe(d.id), etapa: modo.modo === 'revisao' ? 'Modo Revisão' : '' };
    var bs = atual.tipo === 'erros' ? atual.par.blocos : atual.blocos ? atual.blocos : atual.bloco ? [atual.bloco] : [];
    return { blocos: bs, etapa: atual.tipo };
  }
  function metaAtual() {
    var it = Dados.proximaDoCiclo && Dados.proximaDoCiclo(), d = it && Dados.disciplina(it.disciplinaId);
    if (!d) return null;
    var x = blocosDaEtapa(d);
    return { disciplina: d, blocos: x.blocos, etapa: x.etapa };
  }
  function nomeBlocos(bs) {
    if (!bs.length) return '';
    if (bs.length === 1) return bs[0].nome;
    return Dados.nomePar ? Dados.nomePar({ blocos: bs }) : bs.map(function (b) { return b.nome; }).join(', ');
  }

  // ---------- Fila de estudo ----------
  // Vencidos primeiro, depois os já vistos (os que vencem antes na frente) e por fim os novos. Com vários blocos, os
  // cards se misturam (vencidos e vistos embaralhados; novos intercalados bloco a bloco, na ordem do baralho).
  function embaralhar(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function montarFila(ids, opcoes) {
    opcoes = opcoes || {};
    var hoje = UI.hoje(), venc = [], vistos = [], novos = [];
    ids.forEach(function (id) {
      var p = progresso(id);
      if (!p || !p.r) novos.push(id); else if (p.d <= hoje) venc.push(id); else vistos.push(id);
    });
    venc.sort(function (a, b) { return progresso(a).d < progresso(b).d ? -1 : 1; });
    if (opcoes.misturar) { embaralhar(venc); embaralhar(vistos); }
    vistos.sort(function (a, b) { return progresso(a).d < progresso(b).d ? -1 : progresso(a).d > progresso(b).d ? 1 : 0; });
    function ordem(id) { var n = nota(id); return n ? n.nid || 0 : 0; }
    novos.sort(function (a, b) { return ordem(a) - ordem(b); });
    if (opcoes.misturar) {
      var ix = indexar(), porB = {}, chaves = [];
      novos.forEach(function (id) { var b = ((ix.daNota[id] || {}).blocoIds || [])[0] || '-'; if (!porB[b]) { porB[b] = []; chaves.push(b); } porB[b].push(id); });
      novos = []; var resta = true;
      for (var k = 0; resta; k++) { resta = false; chaves.forEach(function (b) { if (porB[b][k]) { novos.push(porB[b][k]); resta = true; } }); }
    }
    if (opcoes.soVencidos) return venc;
    // Os já revisados que ainda não venceram só entram quando pedido (rotas de erros, ou "revisar mesmo assim").
    return venc.concat(opcoes.incluirVistos ? vistos : [], novos);
  }
  // Cards já revisados e ainda não vencidos entre os ids, e a data do primeiro a vencer.
  function emDiaEntre(ids) {
    var hoje = UI.hoje(), n = 0, prox = null;
    ids.forEach(function (id) { var p = progresso(id); if (p && p.r && p.d > hoje) { n++; if (!prox || p.d < prox) prox = p.d; } });
    return { n: n, proxima: prox };
  }
  function errosRecentes(dias) {
    var desde = UI.somarDias(UI.hoje(), -(dias || 7)), c = estado().cards;
    return todas().filter(function (n) { return c[n.id] && c[n.id].ue && c[n.id].ue >= desde; }).map(function (n) { return n.id; });
  }
  function maisDificeis() {
    var c = estado().cards;
    return todas().filter(function (n) { var p = c[n.id]; return p && (p.e >= 2 || (p.e >= 1 && p.f < 2.1)); }).map(function (n) { return n.id; });
  }
  function vencidos() {
    var hoje = UI.hoje(), c = estado().cards, ix = indexar();
    return todas().filter(function (n) { var p = c[n.id], x = ix.daNota[n.id]; return p && p.r && p.d <= hoje && x && x.disciplinaId; }).map(function (n) { return n.id; });
  }

  carregar().then(function (l) { if (l.length && window.App) App.atualizar(); });

  return {
    carregar: carregar, pronto: pronto, todas: todas, nota: nota, aoMudar: aoMudar,
    excluirCard: excluirCard, restaurarCard: restaurarCard, idsExcluidos: idsExcluidos, restaurarTodos: restaurarTodos,
    importar: importar, excluirImportacao: excluirImportacao, listaImportacoes: listaImportacoes, limparExcluidas: limparExcluidas,
    resolverImagens: resolverImagens, renderizarFormulas: renderizarFormulas,
    guardarArquivo: guardarArquivo, obterArquivo: obterArquivo, removerArquivo: removerArquivo,
    arquivoEnviado: arquivoEnviado, pendentesDoDrive: pendentesDoDrive, marcarImportadoAqui: marcarImportadoAqui,
    progresso: progresso, situacao: situacao, previsao: previsao, textoDias: textoDias, responder: responder, desfazer: desfazer,
    revisadosHoje: revisadosHoje, sequencia: sequencia, NOTAS: NOTAS_NOMES,
    indexar: indexar, idsDosBlocos: idsDosBlocos, idsDaMateria: idsDaMateria, contar: contar, escolherMateria: escolherMateria,
    metaAtual: metaAtual, blocosDaEtapa: blocosDaEtapa, nomeBlocos: nomeBlocos, montarFila: montarFila, emDiaEntre: emDiaEntre,
    errosRecentes: errosRecentes, maisDificeis: maisDificeis, vencidos: vencidos
  };
})();
