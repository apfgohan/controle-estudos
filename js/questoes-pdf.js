// Questões do PDF respondidas no programa (#/questoes-pdf/<chave da etapa>), para as matérias com "Questões do PDF".
//  - Reconhecimento: ao enviar o PDF, as questões são lidas (QuestoesPdfLer) e a aula ganha uma ficha (Dados: a.questoes).
//    O texto das questões fica só no aparelho (IndexedDB), refeito a partir do PDF quando falta.
//  - Respostas: em Dados (respostasPdf). Grifos, caneta e alternativas eliminadas: junto dos grifos do leitor
//    (PdfsDados, registro "questoes-<aula>"), então também vão para a nuvem.
//  - Lançamento: acertos, erros e tempo saem das respostas e do cronômetro; dá para seguir para a próxima meta.
var QuestoesPdf = (function () {
  var el = UI.el, SVG = 'http://www.w3.org/2000/svg';
  var CORES = [['Amarelo', '#FFE283'], ['Verde', '#BFEBB2'], ['Azul', '#BFDCFB'], ['Rosa', '#FFC8D0'], ['Lilás', '#DCCDFB']];
  var TINTAS = [['Azul', '#1f4fd8'], ['Vermelha', '#d62828'], ['Preta', '#1b1b1b'], ['Verde', '#1f8a4c']];
  var GROSSURAS = [['Fina', 1.6], ['Média', 2.8], ['Grossa', 4.8]], GROSSURAS_GRIFO = [['Fina', 12], ['Média', 16], ['Grossa', 22]];

  // ---------- Questões guardadas no aparelho ----------
  var abrindo = null, memoria = {};
  function banco() {
    if (abrindo) return abrindo;
    abrindo = new Promise(function (ok, erro) {
      if (!window.indexedDB) { erro(new Error('Este navegador não permite guardar as questões.')); return; }
      var r = indexedDB.open('controle-estudos-questoes', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('questoes', { keyPath: 'aulaId' }); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { erro(r.error); };
    });
    abrindo.catch(function () { abrindo = null; });
    return abrindo;
  }
  function transacao(modo, fazer) {
    return banco().then(function (b) { return new Promise(function (ok, erro) {
      var t = b.transaction('questoes', modo), p = fazer(t.objectStore('questoes'));
      t.oncomplete = function () { ok(p.result); }; t.onerror = t.onabort = function () { erro(t.error); };
    }); });
  }

  function arqDaAula(a, rec) { return a.arquivo ? Dados.arqDaFicha(a.arquivo) : rec ? Dados.arqDaFicha(rec) : ''; }

  // Lê as questões do PDF guardado neste aparelho e atualiza a ficha da aula. Devolve o registro { arq, v, questoes }.
  // soNovo (matérias que usam o TEC): só guarda a ficha se o PDF for do padrão novo; o outro fica marcado como antigo.
  function processar(aulaId, soNovo) {
    return Promise.all([PdfsDados.obterPdf(aulaId), Leitor.carregarPdfJs()]).then(function (r) {
      var rec = r[0]; if (!rec) throw new Error('O PDF desta aula não está neste aparelho.');
      return rec.blob.arrayBuffer().then(function (buf) { return r[1].getDocument({ data: buf }).promise; }).then(function (doc) {
        return QuestoesPdfLer.ler(doc).then(function (lido) { doc.destroy(); return lido; }, function (e) { doc.destroy(); throw e; });
      }).then(function (lido) {
        var x = Dados.aula(aulaId); if (!x) throw new Error('Aula não encontrada.');
        if (soNovo && (lido.mista === undefined || !lido.questoes.length)) { Dados.marcarPdfAntigo(aulaId, arqDaAula(x.aula, rec)); return { aulaId: aulaId, questoes: [] }; }
        var todas = lido.questoes.concat(lido.extras).filter(function (q) { return q.g && q.e; });
        var g = { aulaId: aulaId, arq: arqDaAula(x.aula, rec), v: QuestoesPdfLer.VERSAO, questoes: todas.map(function (q) {
          return { id: q.id, h: q.h, tipo: q.tipo, n: q.n, banca: q.banca, e: q.e, alts: q.alts, ce: q.ce, g: q.g, coment: q.coment || [], tabela: !!q.tabela, p: q.p, y: q.y, trecho: q.trecho.map(function (l) { return [l.p, l.y, l.h]; }) };
        }) };
        var f = { arq: g.arq, v: g.v, qs: todas.map(function (q) { var m = { id: q.id, h: q.h }; if (q.g === 'X') m.x = true; return m; }), ineditas: todas.filter(function (q) { return q.tipo !== 'Questão'; }).length };
        if (lido.teoria && todas.length) { f.teoria = lido.teoria.paginas; f.corta = lido.teoria.corta; f.y = lido.teoria.y; }
        if (lido.mista && todas.length) f.mista = true; else if (lido.mista === false) f.fixacao = lido.meio; // PDF com as questões comentadas ao longo da teoria
        if (JSON.stringify(x.aula.questoes || null) !== JSON.stringify(f)) Dados.definirQuestoesAula(aulaId, f);
        memoria[aulaId] = g;
        return transacao('readwrite', function (l) { return l.put(g); }).catch(function (e) { console.warn('Questões só na memória', e); }).then(function () { return g; });
      });
    });
  }

  // Questões de uma aula: da memória, do aparelho ou lidas do PDF (baixado do Google Drive, se preciso).
  function carregar(aulaId) {
    var x = Dados.aula(aulaId); if (!x) return Promise.reject(new Error('Aula não encontrada.'));
    var arq = x.aula.questoes && x.aula.questoes.arq;
    function vale(g) { return g && g.v === QuestoesPdfLer.VERSAO && (!arq || g.arq === arq); }
    if (vale(memoria[aulaId])) return Promise.resolve(memoria[aulaId]);
    return transacao('readonly', function (l) { return l.get(aulaId); }).catch(function () { return null; }).then(function (g) {
      if (vale(g)) return (memoria[aulaId] = g);
      if (PdfsDados.temPdf(aulaId)) return processar(aulaId);
      if (x.aula.arquivo && x.aula.arquivo.driveId && window.Drive && Drive.configurado() && Drive.temToken()) return Drive.baixarPdf(aulaId).then(function () { return processar(aulaId); });
      var e = new Error('O PDF "' + Dados.nomeAula(x.aula) + '" não está neste aparelho.'); e.aulaId = aulaId; throw e;
    });
  }

  // PDFs que já estão no aparelho e ainda não foram lidos (enviados antes desta função existir, ou a leitura melhorou).
  var conferindo = false, falhas = {};
  function conferir() {
    if (conferindo || !Dados.db.disciplinas.length) return;
    // Com a nuvem ligada, espera a comparação com ela terminar: gravar antes poderia passar por cima do outro aparelho.
    if (window.Nuvem && Nuvem.ativa() && !Nuvem.podeGravar()) return;
    var lista = [];
    Dados.disciplinas().forEach(function (d) {
      var tec = !Dados.questoesPdf(d.id);
      Dados.blocosDe(d.id).forEach(function (b) { Dados.aulasDe(b.id).forEach(function (a) {
        if (a.tipo !== 'pdf' || !PdfsDados.temPdf(a.id) || falhas[a.id]) return;
        if (tec && (a.concluido || a.pdfAntigo === arqDaAula(a))) return;
        if (!a.questoes || a.questoes.v !== QuestoesPdfLer.VERSAO || (a.arquivo && a.questoes.arq !== arqDaAula(a))) lista.push(a.id);
      }); });
    });
    if (!lista.length) return;
    conferindo = true;
    lista.reduce(function (p, id) { return p.then(function () { return processar(id, !Dados.questoesPdf(Dados.aula(id).bloco.disciplinaId)).catch(function (e) { falhas[id] = true; console.error('Questões não lidas', e); }); }); }, Promise.resolve())
      .then(function () { conferindo = false; if (/^#?\/?(metas|teoria|)(\/|$)/.test(location.hash) && !document.querySelector('.modal-fundo')) App.atualizar(); });
  }
  [3000, 9000, 25000].forEach(function (t) { setTimeout(conferir, t); });
  window.addEventListener('hashchange', function () { setTimeout(conferir, 800); });

  // ---------- Etapas ----------
  // { it, d, plano } da etapa no plano da matéria (null se ela não existe mais).
  function achar(chave) {
    chave = Dados.chavePdfAtual(chave);
    var b = Dados.bloco((chave.split('|')[1] || '').split(',')[0]), d = b && Dados.disciplina(b.disciplinaId); if (!d) return null;
    var plano = Dados.planoTeoria(d.id), it = plano.itens.filter(function (x) { return x.chave === chave; })[0];
    // PDF de um bloco feito pela regra antiga, ou de matéria já terminada: fora da sequência, mas dá para responder (estudo extra).
    var x = !it && chave.split('|')[0] === 'aula' && Dados.aula(chave.split('|')[2]), n = x ? Dados.questoesDaMetaPdf(x.aula).length : 0;
    if (n) it = { tipo: 'pdf', parte: 'aula', extra: true, bloco: x.bloco, blocos: [x.bloco], chave: chave, aula: x.aula, qtd: n, totalPdf: Dados.questoesDaAula(x.aula).length, ineditas: x.aula.questoes.ineditas || 0, prog: true, feitas: 0, acertos: 0, erros: 0, concluido: true };
    return it ? { it: it, d: d, plano: plano } : null;
  }
  function rota(chave) { return '#/questoes-pdf/' + encodeURIComponent(chave); }
  function abrir(chave) { location.hash = rota(chave); }
  function contextoPdf(it, d, extra) { return Object.assign({ tipo: 'questoes', disciplinaId: d.id, pdf: { chave: it.chave, parte: it.parte, titulo: Dados.tituloPdf(it.chave), prog: it.prog } }, extra || {}); }
  function ehDaVez(d) { var v = Dados.proximaDoCiclo(); return !!(v && v.disciplinaId === d.id); }

  // Botão da meta: abre as questões já com o cronômetro da meta contando.
  function comecar(chave, opMeta) {
    if (!Sessao.cronometroAtivo() && opMeta) { var c = Object.assign({}, opMeta); delete c.ankiAntes; Sessao.iniciarCronometro(c); }
    abrir(chave);
  }
  // Continua a mesma sessão de estudo em outra etapa: troca o contexto do cronômetro e abre a tela dela.
  function seguirPara(chave, extra) { var x = achar(chave); if (x) seguirItem(x.it, x.d, extra); }
  function seguirItem(it, d, extra) {
    if (it.tipo === 'teoria') {
      var a = it.aulas.filter(function (y) { return !y.concluido; })[0];
      Sessao.trocarCronometro(Object.assign({ tipo: 'teoria', disciplinaId: d.id, aulaIds: a ? [a.id] : [] }, extra || {}));
      location.hash = a && a.arquivo ? '#/leitor/' + a.id : '#/metas';
      return;
    }
    Sessao.trocarCronometro(contextoPdf(it, d, extra));
    if (it.prog) abrir(it.chave); else location.hash = '#/metas';
  }

  function camposTempo(segundos) {
    var h = el('input', { type: 'number', min: 0, step: 1, value: Math.floor(segundos / 3600), 'aria-label': 'Horas' }), m = el('input', { type: 'number', min: 0, max: 59, step: 1, value: Math.floor(segundos % 3600 / 60), 'aria-label': 'Minutos' });
    var mudou = false; [h, m].forEach(function (c) { c.addEventListener('input', function () { mudou = true; }); });
    return { no: el('div', { class: 'campo' }, [el('span', { class: 'campo-rotulo', text: 'Tempo de estudo' }), el('div', { class: 'tempo' }, [h, el('span', { text: 'h' }), m, el('span', { text: 'min' })])]),
      valor: function () { return mudou ? (Number(h.value) || 0) * 3600 + (Number(m.value) || 0) * 60 : segundos; } };
  }
  function avisoLancado(antes, texto) {
    var g = Patentes.aposLancar(antes);
    UI.aviso(texto + (g > 0 ? ' · +' + UI.fmtNum(g) + ' XP' : ''));
  }
  function nomeEtapa(it) { return Dashboard.textoEtapa(it); }

  // ---------- Fim da teoria ----------
  // Chamado no fim da leitura: lança a teoria (o tempo do cronômetro) e segue para as questões na mesma sessão.
  function depoisDaTeoria(aulaId) {
    var x = Dados.aula(aulaId), chave = 'aula|' + x.bloco.id + '|' + aulaId, e = achar(chave), d = e && e.d;
    if (!e) return;
    var primeira = e.plano.pendentes[0], cr = Sessao.cronometro(), ctx = cr && cr.contexto;
    if (x.aula.concluido) { // a leitura já foi lançada
      if (!cr && !e.it.concluido) Sessao.iniciarCronometro(contextoPdf(e.it, d, { daMeta: ehDaVez(d) && primeira === e.it }));
      abrir(chave); return;
    }
    var daLeitura = !!(ctx && ctx.tipo === 'teoria' && ctx.disciplinaId === d.id);
    var daMeta = daLeitura ? !!ctx.daMeta : ehDaVez(d) && !!primeira && primeira.tipo === 'teoria' && primeira.aulas.indexOf(x.aula) >= 0;
    var l = Dados.leituraAula(x.aula), tempo = camposTempo(daLeitura ? cr.segundos : 0), erro = el('div', { class: 'erro-form', hidden: true });
    UI.modal('Fim da teoria', [
      el('p', null, [el('strong', { text: Dados.nomeAula(x.aula) }), l.total ? ' · ' + (l.faltam ? l.faltam + (l.faltam === 1 ? ' página lida (a ' : ' páginas lidas (da ') + l.inicio + 'ª' + (l.faltam > 1 ? ' à ' + l.total + 'ª' : '') + ')' : 'todas as páginas lidas') : '']),
      el('p', { class: 'modal-desc', text: daMeta ? 'A leitura é lançada agora como uma meta e as questões entram em seguida como outra, na mesma sessão de estudo. O ciclo só avança quando você terminar.' : 'A leitura é lançada agora como estudo extra e as questões entram em seguida.' }),
      tempo.no, erro
    ], [
      { texto: 'Só abrir as questões', classe: 'btn-secundario btn-esquerda', acao: function () { abrir(chave); } },
      { texto: 'Lançar a leitura e começar as questões', classe: 'btn-primario', acao: function () {
        var seg = tempo.valor();
        if (seg <= 0) { erro.textContent = 'Informe o tempo da leitura.'; erro.hidden = false; return false; }
        var antes = Patentes.calcular(), pag = {}; if (l.faltam) pag[aulaId] = l.faltam;
        Dados.criarSessao({ data: UI.hoje(), disciplinaId: d.id, tipo: 'teoria', aulaIds: [aulaId], paginas: pag, segundos: seg, daMeta: daMeta, continua: true });
        if (l.total) Dados.concluirLidas([aulaId], UI.hoje());
        if (!Dados.aula(aulaId).aula.concluido) Dados.definirAulaConcluida(aulaId, true, UI.hoje());
        Leitor.limparLeitura(aulaId);
        Dados.fecharMeta();
        // Cronômetro de outra coisa em andamento: fica como está.
        if (!cr || daLeitura) seguirPara(chave, { daMeta: daMeta, continuacao: daMeta }); else abrir(chave);
        avisoLancado(antes, 'Leitura lançada');
      } }
    ], { icone: 'livro' });
  }

  // ---------- Lançar as questões ----------
  // op: opções da meta (cronômetro, "Lançar meta"); vazio quando vem da própria tela.
  function lancar(chave, op) {
    op = op || {};
    var x = achar(chave); if (!x) { UI.aviso('Esta etapa não existe mais'); return; }
    var it = x.it, d = x.d, st = Dados.situacaoPdf(it.chave), cr = Sessao.cronometro(), ctx = cr && cr.contexto;
    // O cronômetro da leitura também serve, se ela já foi concluída (as questões foram abertas sem trocar a tarefa).
    var lida = ctx && ctx.tipo === 'teoria' && (ctx.aulaIds || []).every(function (id) { var a = Dados.aula(id); return !a || a.aula.concluido; });
    var usaCron = !!(ctx && ctx.disciplinaId === d.id && (ctx.tipo === 'questoes' || lida));
    // Cronômetro da meta, mas com as questões de outra etapa abertas: é estudo extra, o ciclo não anda.
    var daMeta = usaCron ? !!ctx.daMeta && (!!ctx.continuacao || x.plano.pendentes[0] === it || !!(ctx.pdf && Dados.chavePdfAtual(ctx.pdf.chave) === it.chave)) : op.daMeta != null ? !!op.daMeta : ehDaVez(d) && x.plano.pendentes[0] === it;
    var novas = st.lancarCertas + st.lancarErradas;
    if (!novas) { semNovas(it, d, st, usaCron ? ctx : {}, op, daMeta); return; }
    var tempo = camposTempo(usaCron ? cr.segundos : st.segundos), erro = el('div', { class: 'erro-form', hidden: true });
    var nota = el('textarea', { rows: 2, placeholder: 'Ex.: Revisar o art. 12 antes de continuar.' });
    var maoA = el('input', { type: 'number', min: 0, step: 1 }), maoE = el('input', { type: 'number', min: 0, step: 1 }), temMao = it.parte === 'erradas' && it.aMao > 0;
    // A próxima etapa, se der para continuar nesta mesma sessão (as erradas sem nenhum erro são puladas).
    var prox = !st.fim ? null : x.plano.pendentes.filter(function (y) { return y !== it && !(y.parte === 'erradas' && !y.qtd); })[0] || null;
    function gravar(continua) {
      var seg = tempo.valor();
      if (seg <= 0) { erro.textContent = 'Informe o tempo de estudo.'; erro.hidden = false; return false; }
      var antes = Patentes.calcular(), vez = Dados.proximaDoCiclo();
      Dados.criarSessao({ data: UI.hoje(), disciplinaId: d.id, tipo: 'questoes', segundos: seg, anotacao: nota.value, daMeta: daMeta, continua: continua,
        cadernos: [{ acertos: st.lancarCertas + (Number(maoA.value) || 0), erros: st.lancarErradas + (Number(maoE.value) || 0), pdf: { chave: it.chave, parte: it.parte, prog: true, fim: st.fim } }] });
      Dados.fecharMeta();
      if (continua) {
        var m = Dados.modoDeEstudo(d.id), seg2 = m.modo === 'leitura' ? m.plano.pendentes[0] : null;
        if (seg2) { seguirItem(seg2, d, { daMeta: daMeta, continuacao: daMeta }); avisoLancado(antes, 'Questões lançadas'); return; }
        if (daMeta) Dados.avancarCiclo(1);
      }
      if (usaCron) Sessao.encerrarCronometro();
      if (location.hash.indexOf('#/questoes-pdf') === 0) location.hash = '#/metas'; else App.atualizar();
      var agora = Dados.proximaDoCiclo(), dp = agora && agora !== vez && Dados.disciplina(agora.disciplinaId);
      avisoLancado(antes, 'Questões lançadas' + (dp ? ' · agora é ' + dp.nome : ''));
    }
    var botoes = [{ texto: 'Cancelar', classe: 'btn-secundario' }];
    if (prox) botoes.push({ texto: 'Lançar e continuar', classe: 'btn-secundario', acao: function () { return gravar(true); } });
    botoes.push({ texto: 'Lançar', classe: 'btn-primario', acao: function () { return gravar(false); } });
    UI.modal(daMeta ? 'Lançar meta' : 'Estudo extra', [
      el('p', null, [el('strong', { text: Dados.tituloPdf(it.chave) }), ' · ' + d.nome]),
      el('div', { class: 'qp-resumo' }, [quadro(st.lancarCertas, 'acertos', 'ok'), quadro(st.lancarErradas, 'erros', 'no'), quadro(Math.round(st.lancarCertas / novas * 100) + '%', 'de acerto', ''), quadro(st.feitas + '/' + st.total, 'respondidas', '')]),
      el('p', { class: 'modal-desc', text: st.fim ? 'Todas as questões foram respondidas: a etapa fica concluída.' + (prox ? ' Em seguida: ' + nomeEtapa(prox).replace(/^./, function (c) { return c.toLowerCase(); }) + '. Em "Lançar e continuar", ela entra nesta mesma sessão de estudo.' : '')
        : 'Faltam ' + (st.total - st.feitas) + ' questões: o que você já respondeu é lançado agora e a etapa continua na próxima vez.' }),
      temMao ? el('div', { class: 'campos-linha' }, [UI.campo('Refeitas no próprio PDF · acertos', maoA), UI.campo('Erros', maoE, it.aMao + ' erradas vieram de PDFs sem questões no programa.')]) : null,
      tempo.no, UI.campo('Anotação para a próxima vez', nota), erro
    ], botoes, { icone: 'caderno2' });
  }
  function quadro(v, r, c) { return el('div', { class: c }, [el('strong', { text: String(v) }), el('span', { text: r })]); }
  // Nada respondido desde o último lançamento.
  function semNovas(it, d, st, ctx, op, daMeta) {
    var botoes = [];
    if (!st.feitas && !it.concluido) botoes.push({ texto: 'Lançar à mão', classe: 'btn-secundario btn-esquerda', acao: function () {
      Sessao.abrir(Object.assign({}, op, { aMao: true, disciplinaId: d.id, tipo: 'questoes', daMeta: daMeta, pdf: { chave: it.chave, parte: it.parte, titulo: Dados.tituloPdf(it.chave) } }));
    } });
    if (ctx.continuacao) botoes.push({ texto: 'Encerrar a sessão', classe: 'btn-secundario', acao: function () {
      Dados.avancarCiclo(1); Sessao.encerrarCronometro();
      if (location.hash.indexOf('#/questoes-pdf') === 0) location.hash = '#/metas'; else App.atualizar();
      var v = Dados.proximaDoCiclo(), p = v && Dados.disciplina(v.disciplinaId); UI.aviso('Sessão encerrada' + (p ? ' · agora é ' + p.nome : ''));
    } });
    else botoes.push({ texto: 'Fechar', classe: 'btn-secundario' });
    botoes.push({ texto: 'Abrir as questões', classe: 'btn-primario', acao: function () { abrir(it.chave); } });
    UI.modal('Nenhuma questão para lançar', [el('p', { text: st.feitas ? 'As ' + st.feitas + ' questões respondidas em "' + Dados.tituloPdf(it.chave) + '" já foram lançadas.' : 'Você ainda não respondeu nenhuma questão de "' + Dados.tituloPdf(it.chave) + '".' }),
      ctx.continuacao ? el('p', { class: 'modal-desc', text: 'As outras metas desta sessão já estão lançadas. Encerrar a sessão avança o ciclo para a próxima matéria; as questões ficam para a próxima vez.' }) : null], botoes);
  }

  // ---------- Tela ----------
  var s = null; // { chave, etapa, raiz, corpo, qs, i, anot, mem, desde }
  var modo = '', cor = 0, tinta = 0, grossa = 1, grossaG = 1, obs = null, fl = null, usoCaneta = -1e9, desfazerTraco = null, ultimo = {}, timers = {};

  function render(raiz, partes) {
    var chave = Dados.chavePdfAtual(decodeURIComponent(partes.join('/')));
    Sessao.questoesAbertas();
    if (s && s.chave === chave && s.qs) { raiz.appendChild(s.raiz); s.desde = Date.now(); tela(); return; }
    fechar();
    var x = achar(chave), caixa = el('div', { class: 'qp' }); raiz.appendChild(caixa);
    if (!x) { vazio(caixa, 'Esta etapa não existe mais.', 'Os blocos ou as aulas da matéria mudaram.', []); return; }
    if (x.it.parte === 'bateria' || x.it.parte === 'revisao') Dados.sortearBateria(chave);
    var lista = Dados.questoesDaEtapaPdf(chave) || [];
    var eu = s = { chave: chave, etapa: Dados.etapaDaChave(chave), raiz: caixa, qs: null, i: 0, anot: {}, mem: {}, desde: Date.now() };
    if (!lista.length) { vazio(caixa, x.it.parte === 'erradas' ? 'Nenhuma questão errada neste bloco.' : 'As questões deste PDF ainda não foram reconhecidas.', '', []); s = null; return; }
    caixa.appendChild(el('div', { class: 'qp-caixa qp-vazio', text: 'Abrindo as questões…' }));
    var aulas = lista.map(function (q) { return q.aulaId; }).filter(function (id, k, t) { return t.indexOf(id) === k; });
    aulas.reduce(function (p, id) { return p.then(function (r) { return Promise.all([carregar(id), PdfsDados.sincronizarGrifos('questoes-' + id)]).then(function (y) { r[id] = y; return r; }); }); }, Promise.resolve({})).then(function (r) {
      if (s !== eu) return;
      eu.qs = [];
      aulas.forEach(function (id) { eu.anot[id] = {}; (r[id][1].itens || []).forEach(function (a) { eu.anot[id][a.id] = a; }); });
      lista.forEach(function (q) { var g = r[q.aulaId][0].questoes.filter(function (y) { return y.id === q.id && y.h === q.h; })[0]; if (g) eu.qs.push(Object.assign({ aulaId: q.aulaId }, g)); });
      if (!eu.qs.length) throw new Error('As questões guardadas não correspondem mais ao PDF desta aula.');
      var k = eu.qs.findIndex(function (q) { return !R(q); }); eu.i = Math.max(0, k); eu.desde = Date.now();
      tela();
    }).catch(function (e) {
      if (s !== eu) return; console.error(e); s = null; caixa.innerHTML = '';
      var a = e.aulaId && Dados.aula(e.aulaId);
      vazio(caixa, e.message || 'Não foi possível abrir as questões.', a ? 'As questões são lidas do próprio PDF.' : '', a ? [el('a', { class: 'btn btn-primario', href: '#/leitor/' + a.aula.id, text: a.aula.arquivo && a.aula.arquivo.driveId ? 'Baixar o PDF do Google Drive' : 'Enviar o PDF' })] : []);
    });
  }
  function vazio(caixa, titulo, texto, acoes) {
    caixa.appendChild(el('div', { class: 'vazio' }, [el('p', { class: 'vazio-destaque', text: titulo }), texto ? el('p', { text: texto }) : null, el('div', { class: 'vazio-acoes' }, acoes.concat([el('a', { class: 'btn btn-secundario', href: '#/metas', text: 'Voltar para as metas' })]))]));
  }
  function fechar() { if (!s) return; if (s.qs) tempo(); enviarAgora(); fecharFl(); s = null; modo = ''; }
  function naTela() { return !!(s && s.qs && document.body.contains(s.raiz)); }
  window.addEventListener('hashchange', function () { if (s && location.hash.indexOf('#/questoes-pdf') !== 0) fechar(); });

  // Resposta nesta etapa; anotações dela (na refação, a questão começa limpa); e o que vale só com a tela aberta.
  function R(q) { return Dados.respostaPdf(q.aulaId, q, s.etapa); }
  function A(q) { var k = q.id + (s.etapa === 'aula' ? '' : '~' + s.etapa), t = s.anot[q.aulaId], a = t[k] || (t[k] = { id: k }); if (!a.d) a.d = {}; if (!a.t) a.t = []; if (!a.fora) a.fora = {};
    // r = grifos. Os antigos (d, por campo do texto) passam para o formato de agora.
    if (!a.r) a.r = []; Object.keys(a.d).forEach(function (c) { a.d[c].forEach(function (g) { a.r.push({ g: g.g, k: c, i: g.i, f: g.f }); }); }); a.d = {};
    return a; }
  function M(q) { var k = q.aulaId + q.id; return s.mem[k] || (s.mem[k] = { m: '', c: false, seg: 0 }); }
  function acertou(q) { var r = R(q); return r ? r.ok : null; }

  function gravarAnot(q) { clearTimeout(timers[q.aulaId]); var t = s.anot[q.aulaId]; timers[q.aulaId] = setTimeout(function () { salvarAnot(q.aulaId, t); }, 900); timers[q.aulaId]._t = t; pend[q.aulaId] = t; }
  var pend = {};
  function salvarAnot(id, t) {
    clearTimeout(timers[id]); delete timers[id]; delete pend[id];
    var itens = Object.keys(t).map(function (k) { return t[k]; }).filter(function (a) { return a.t.length || (a.r || []).length || Object.keys(a.d || {}).some(function (c) { return a.d[c].length; }) || Object.keys(a.fora).some(function (c) { return a.fora[c]; }); });
    PdfsDados.salvarGrifos('questoes-' + id, itens, 0, null).catch(function (e) { console.error(e); });
  }
  function enviarAgora() { Object.keys(pend).forEach(function (id) { salvarAnot(id, pend[id]); }); }
  window.addEventListener('pagehide', enviarAgora);

  function tempo() { var q = s.qs[s.i]; if (q && s.desde && !R(q)) M(q).seg += Math.min(900, (Date.now() - s.desde) / 1000); s.desde = Date.now(); }
  document.addEventListener('visibilitychange', function () { if (!naTela()) return; if (document.hidden) { tempo(); s.desde = 0; } else s.desde = Date.now(); });
  function ir(n) { tempo(); s.i = Math.max(0, Math.min(s.qs.length - 1, n)); tela(); }

  function tela() {
    fecharFl();
    var x = achar(s.chave), c = s.raiz, q = s.qs[s.i], y = window.scrollY; if (!x) return;
    c.style.minHeight = c.offsetHeight + 'px'; c.innerHTML = '';
    c.className = 'qp' + (modo ? ' qp-modo-' + modo : '');
    c.appendChild(cabecalho(x));
    c.appendChild(el('div', { class: 'qp-caixa' }, [
      el('div', { class: 'qp-barra' }, [ferramentas(q), el('span', { class: 'qp-esp' }), placar()]), folha(q), comentario(q),
      el('div', { class: 'qp-pe' }, [mapa(), el('span', { class: 'qp-esp' }), resultado(q), verComent(q), botoes(q)])]));
    c.style.minHeight = ''; window.scrollTo(0, y);
    criarTinta(c, q);
  }
  function cabecalho(x) {
    var it = x.it, st = Dados.situacaoPdf(it.chave), aula = it.aula, sub;
    if (it.extra) sub = Dados.nomeAula(aula) + ' · fora da sequência (estudo extra)';
    else if (it.concluido) sub = 'Etapa concluída' + (it.feitas ? ' · ' + it.acertos + ' de ' + it.feitas + ' certas (' + Math.round(it.acertos / it.feitas * 100) + '%)' : '');
    else if (it.parte === 'revisao') sub = s.qs.length + ' questões aleatórias do bloco';
    else if (it.parte === 'bateria') sub = s.qs.length + ' questões sorteadas' + (it.jaErradas ? ', com as ' + it.jaErradas + ' que você já errou' : '');
    else if (it.parte === 'erradas') sub = s.qs.length + (s.qs.length === 1 ? ' questão para refazer' : ' questões para refazer');
    else sub = Dados.nomeAula(aula) + (it.totalPdf > it.qtd ? ' · ' + it.qtd + ' sorteadas das ' + it.totalPdf + ' do PDF' : it.ineditas ? ' · ' + (it.qtd - it.ineditas) + ' do capítulo e ' + it.ineditas + ' inéditas' : '');
    return el('div', { class: 'qp-cab' }, [
      el('a', { class: 'leitor-bt', href: '#/metas', title: 'Voltar para as metas (as respostas ficam guardadas)', 'aria-label': 'Voltar para as metas' }, UI.icone('voltar')),
      el('div', { class: 'qp-cab-texto' }, [el('h1', { text: Dados.tituloPdf(it.chave) }), el('div', { class: 'data-fraca', text: x.d.nome + ' · ' + sub })]),
      aula ? el('a', { class: 'btn btn-secundario', href: '#/leitor/' + aula.id }, [UI.icone('livro'), 'Teoria']) : null,
      st.lancarCertas + st.lancarErradas ? UI.botao('Finalizar e lançar', function () { lancar(s.chave); }, 'btn-secundario') : null
    ]);
  }

  function texto(cl, t, campo) { var n = el('div', { class: 'qp-txt ' + (cl || ''), 'data-c': campo }, pedacos(t)); return n; }
  // Um espaço entre os parágrafos e os itens (I, II, III): a quebra continua no texto, então as posições dos grifos não mudam.
  function pedacos(t) { return t.split(/(\n)/).filter(Boolean).map(function (x) { return x === '\n' ? el('span', { class: 'qp-par', text: x }) : document.createTextNode(x); }); }
  function ferramentas(q) {
    function bt(ic, t, m, dica) { return el('button', { type: 'button', class: 'leitor-bt' + (modo === m ? ' ativo' : ''), title: dica, 'aria-pressed': String(modo === m), onclick: function () { modo = modo === m ? '' : m; tela(); } }, [UI.icone(ic), el('span', { class: 'qp-rot', text: t })]); }
    var bola = el('button', { type: 'button', class: 'leitor-cor-atual', title: 'Cor e grossura do marca-texto (teclas 1 a 5)', 'aria-label': 'Cor do marca-texto', style: { background: CORES[cor][1] }, onclick: function (ev) { ev.stopPropagation(); cores(bola, CORES, function (k) { cor = k; modo = 'grifo'; tela(); }); grossuras(GROSSURAS_GRIFO, grossaG, function (k) { grossaG = k; modo = 'grifo'; }); } });
    var bolaT = el('button', { type: 'button', class: 'leitor-cor-atual', title: 'Cor e grossura da caneta', 'aria-label': 'Cor e grossura da caneta', style: { background: TINTAS[tinta][1] }, onclick: function (ev) { ev.stopPropagation(); cores(bolaT, TINTAS, function (k) { tinta = k; modo = 'caneta'; tela(); });
      grossuras(GROSSURAS, grossa, function (k) { grossa = k; modo = 'caneta'; }); } });
    return el('div', { class: 'qp-ferr' }, [
      el('span', { class: 'leitor-grifar' }, [bt('grifo', 'Grifar', 'grifo', 'Arraste sobre o texto: a faixa encaixa na linha. A borracha tira o grifo.'), bola]),
      el('span', { class: 'leitor-grifar' }, [bt('lapis', 'Caneta', 'caneta', 'Escrever, riscar e circular à mão livre'), bolaT]), bt('borracha', 'Borracha', 'borracha', 'Passe por cima de um traço ou de um grifo para apagar'),
      el('button', { type: 'button', class: 'leitor-bt', title: 'Mostra a questão como está no PDF', onclick: function () { verPdf(q); } }, [UI.icone('lupa'), el('span', { class: 'qp-rot', text: 'Ver no PDF' })])]);
  }
  function folha(q) {
    var a = A(q), m = M(q), r = R(q), x = s.etapa === 'aula' ? null : Dados.aula(q.aulaId);
    var f = el('div', { class: 'qp-folha' }, [
      el('div', { class: 'qp-enun' }, [el('div', { class: 'qp-num' }, [el('strong', { text: s.etapa === 'aula' ? q.tipo + ' ' + q.n : 'Questão ' + (s.i + 1) + ' de ' + s.qs.length }), el('span', { text: q.banca })]),
        x ? el('div', { class: 'qp-origem', text: q.tipo + ' ' + q.n + ' · ' + Dados.nomeAula(x.aula) + ' · ' + x.bloco.nome }) : null, texto('', q.e, 'e'),
        q.tabela ? el('p', { class: 'qp-tab', text: 'Esta questão tem tabela. Se algo ficar confuso, use Ver no PDF.' }) : null]),
      el('div', { class: 'qp-alts' }, (q.ce ? ['Certo', 'Errado'] : q.alts).map(function (t, n) {
        var L = q.ce ? 'CE'[n] : 'ABCDE'[n], cl = 'qp-alt' + (a.fora[L] ? ' fora' : '') + (!r ? (m.m === L ? ' marcada' : '') : L === q.g ? ' certa' : r.r === L && !r.ok ? ' errada' : '');
        return el('div', { class: cl, title: r ? null : 'Dois cliques: ' + (a.fora[L] ? 'trazer de volta' : 'eliminar'), onclick: function (ev) { if (!r && !ev.target.closest('.qp-elim')) clicar(q, L, !!ev.target.closest('.qp-letra')); } }, [
          el('button', { type: 'button', class: 'qp-letra', text: L, 'aria-label': 'Marcar ' + (q.ce ? t : 'a alternativa ' + L) }), texto('', t, 'a' + L),
          r ? el('button', { type: 'button', class: 'qp-elim', disabled: true, 'aria-hidden': 'true', style: { visibility: 'hidden' }, text: '✕' }) : el('button', { type: 'button', class: 'qp-elim', title: a.fora[L] ? 'Trazer a alternativa de volta' : 'Eliminar a alternativa', text: a.fora[L] ? '↺' : '✕', onclick: function () { eliminar(q, L); } })]);
      }))]);
    return f;
  }
  // Um clique marca; dois cliques rápidos eliminam (ou trazem de volta), sem perder a resposta que já estava marcada.
  function clicar(q, L, naLetra) {
    var m = M(q), agora = Date.now(), k = q.aulaId + q.id + L;
    if (ultimo.id === k && agora - ultimo.t < 380) { getSelection().removeAllRanges(); m.m = ultimo.m; ultimo = {}; eliminar(q, L); return; }
    ultimo = { id: k, t: agora, m: m.m };
    if (A(q).fora[L] || (!naLetra && String(getSelection()))) return; // eliminada só volta com dois cliques ou no botão
    marcar(q, L);
  }
  function eliminar(q, L) { var a = A(q), m = M(q); a.fora[L] = !a.fora[L]; if (a.fora[L] && m.m === L) m.m = ''; gravarAnot(q); tela(); }
  function marcar(q, L) { var m = M(q); m.m = m.m === L ? '' : L; tela(); }
  function responder() {
    var q = s.qs[s.i], m = M(q); if (!m.m || R(q)) return; tempo();
    Dados.responderPdf(q.aulaId, q, s.etapa, m.m, q.g === 'X' || m.m === q.g, m.seg); tela();
  }
  function resultado(q) {
    var r = R(q); if (!r) return null;
    return el('span', { class: 'qp-res ' + (r.ok ? 'ok' : 'no'), role: 'status', text: q.g === 'X' ? 'Questão anulada: conta como acerto' : r.ok ? 'Você acertou' : 'Você errou · gabarito: ' + (q.ce ? (q.g === 'C' ? 'Certo' : 'Errado') : q.g) });
  }
  function verComent(q) { var m = M(q); return R(q) && q.coment.length ? el('button', { type: 'button', class: 'btn btn-secundario', text: m.c ? 'Esconder comentário' : 'Ver comentário', onclick: function () { m.c = !m.c; tela(); } }) : null; }
  function comentario(q) {
    if (!R(q) || !M(q).c) return null;
    return el('div', { class: 'qp-coment', 'data-c': 'coment' }, [el('h3', { text: 'Comentários' })].concat(q.coment.map(function (b) {
      if (b.t === 'lei') return el('blockquote', null, b.ls.map(function (l) { var m = l.match(/^(Arts?\. ?[\d.]+[º°]?(?:-[A-Z])?\.?|§ ?\d+[º°]?|[IVXLC]+ [-–]|[a-z]\))\s/); return el('div', null, m ? [el('b', { text: m[1] }), l.slice(m[1].length)] : l); }));
      return el('p', null, [b.rot ? el('strong', { class: b.ok === true ? 'ok' : b.ok === false ? 'no' : '', text: b.rot + ' ' }) : null, b.txt]);
    })));
  }
  function botoes(q) {
    var r = R(q), falta = s.qs.some(function (y) { return !R(y); }), st = Dados.situacaoPdf(s.chave), lanca = !falta && st.lancarCertas + st.lancarErradas > 0, fim = s.i === s.qs.length - 1;
    return el('div', { class: 'qp-botoes' }, [
      el('button', { type: 'button', class: 'btn btn-secundario', text: 'Anterior', disabled: s.i === 0 || null, onclick: function () { ir(s.i - 1); } }),
      r ? null : el('button', { type: 'button', class: 'btn btn-primario', text: 'Responder', disabled: M(q).m ? null : true, onclick: responder }),
      lanca ? el('button', { type: 'button', class: 'btn btn-primario', text: 'Finalizar e lançar', onclick: function () { lancar(s.chave); } })
        : fim && r && falta ? el('button', { type: 'button', class: 'btn btn-primario', text: 'Ir para a que falta', onclick: function () { ir(s.qs.findIndex(function (y) { return !R(y); })); } })
        : null,
      fim ? null : el('button', { type: 'button', class: 'btn ' + (r && !lanca ? 'btn-primario' : 'btn-secundario'), text: r ? 'Próxima' : 'Pular', onclick: function () { ir(s.i + 1); } })]);
  }
  function placar() {
    var fe = s.qs.filter(function (q) { return R(q); }), ac = fe.filter(acertou).length;
    return el('div', { class: 'qp-placar' }, [['ok', ac, ac === 1 ? 'acerto' : 'acertos'], ['no', fe.length - ac, fe.length - ac === 1 ? 'erro' : 'erros'], ['', fe.length ? Math.round(ac / fe.length * 100) + '%' : '—', 'de acerto']].map(function (x) { return el('div', { class: x[0] }, [el('b', { text: String(x[1]) }), el('span', { text: x[2] })]); }));
  }
  function mapa() { return el('div', { class: 'qp-mapa' }, s.qs.map(function (q, k) { var a = acertou(q); return el('button', { type: 'button', title: q.tipo + ' ' + q.n + (a === null ? '' : a ? ' · acertou' : ' · errou'), 'aria-current': k === s.i ? 'true' : null, class: (a === null ? '' : a ? 'ok' : 'no') + (k === s.i ? ' atual' : ''), text: String(k + 1), onclick: function () { ir(k); } }); })); }

  // ---------- Texto na tela: linhas e letras embaixo de um grifo ----------
  function textos(campo) { var w = document.createTreeWalker(campo, NodeFilter.SHOW_TEXT), r = [], n, de = 0; while ((n = w.nextNode())) { r.push({ n: n, de: de }); de += n.length; } return r; }
  // Retângulos (na janela) das linhas que o trecho i..f ocupa hoje.
  function linhasDoTrecho(campo, i, f) {
    var r = [];
    textos(campo).forEach(function (t) {
      var a = Math.max(0, i - t.de), b = Math.min(t.n.length, f - t.de); if (b <= a || t.n.data === '\n') return;
      var g = document.createRange(); g.setStart(t.n, a); g.setEnd(t.n, b);
      [].forEach.call(g.getClientRects(), function (c) {
        if (c.width < 0.5) return; var u = r[r.length - 1];
        if (u && Math.abs(u.y - c.top) < u.h * 0.5) { var d = Math.max(u.x + u.w, c.right); u.x = Math.min(u.x, c.left); u.w = d - u.x; } else r.push({ x: c.left, y: c.top, w: c.width, h: c.height });
      });
    });
    return r;
  }
  // Letras cujo meio está entre x0 e x1, na linha que passa por ym.
  function trechoNaFaixa(campo, x0, x1, ym) {
    var i = -1, f = -1, g = document.createRange();
    textos(campo).forEach(function (t) {
      g.selectNodeContents(t.n); if (![].some.call(g.getClientRects(), function (c) { return ym >= c.top && ym <= c.bottom; })) return;
      for (var k = 0; k < t.n.length; k++) { g.setStart(t.n, k); g.setEnd(t.n, k + 1); var c = g.getBoundingClientRect(), m = (c.left + c.right) / 2; if (c.width && ym >= c.top && ym <= c.bottom && m >= x0 && m <= x1) { if (i < 0) i = t.de + k; f = t.de + k + 1; } }
    });
    return i < 0 ? null : { i: i, f: f };
  }

  // ---------- Caneta e marca-texto (os da extensão Anotador Tec) ----------
  // Caneta: um ponto por quadro, largura pela pressão ou pela velocidade. Marca-texto: faixa reta com pontas redondas,
  // encaixada na linha de texto, com um círculo do tamanho da marca no lugar do cursor.
  // A camada cobre a página inteira. Cada traço guarda a posição a partir de uma zona (z): a folha da questão (sem z), o
  // comentário ('c', só aparece com ele aberto) ou o rodapé e o espaço abaixo dele ('p').
  function r1(n) { return Math.round(n * 10) / 10; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function contorno(t, andando) {
    var c = AnotTecPF.getStroke(t.p, { size: t.l * 1.6, thinning: 0.6, smoothing: 0.5, streamline: t.s, easing: function (x) { return Math.sin(x * Math.PI / 2); }, simulatePressure: !t.real, last: !andando });
    if (!c.length) return ''; var d = 'M' + r1(c[0][0]) + ' ' + r1(c[0][1]) + 'Q';
    c.forEach(function (a, k) { var b = c[(k + 1) % c.length]; d += r1(a[0]) + ' ' + r1(a[1]) + ' ' + r1((a[0] + b[0]) / 2) + ' ' + r1((a[1] + b[1]) / 2) + ' '; }); return d + 'Z';
  }
  function distSeg(p, a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]); }
  function svgEl(tag, pai, at) { var n = document.createElementNS(SVG, tag); for (var k in at || {}) n.setAttribute(k, at[k]); if (pai) pai.appendChild(n); return n; }
  function faixaDaLinha(l) { return { y: l.y + l.h * 0.12, h: l.h * 0.8 }; }
  function criarTinta(raiz, q) {
    var folha = raiz.querySelector('.qp-folha'), caixa = raiz.querySelector('.qp-caixa'), conteudo = document.getElementById('conteudo'), e = A(q), mem = M(q);
    var zonas = { f: folha, c: raiz.querySelector('.qp-coment'), p: raiz.querySelector('.qp-pe') }, org = {}, larg = 0, camG = el('div', { class: 'qp-camada qp-camada-g' }), cam = el('div', { class: 'qp-camada qp-tinta' });
    var svgG = svgEl('svg', camG), svgT = svgEl('svg', cam), gs = { g: {}, t: {} }; ['f', 'c', 'p'].forEach(function (z) { gs.g[z] = svgEl('g', svgG); gs.t[z] = svgEl('g', svgT); });
    raiz.appendChild(camG); raiz.appendChild(cam);
    var at = null, no = null, tipo = '', pendente = null, quadro = null, ativo = null, ini = null, apagou = false, redesenhar = false;
    if (!mem.h) { mem.h = []; mem.r = []; }

    // ----- Tamanho da camada e desenho do que está guardado -----
    function ajustar() {
      var r = raiz.getBoundingClientRect(), p = conteudo.parentNode.getBoundingClientRect(), t = conteudo.getBoundingClientRect(), l = Math.max(0, p.left), y = t.top;
      [camG, cam].forEach(function (c) { c.style.left = l - r.left + 'px'; c.style.top = y - r.top + 'px'; c.style.width = Math.min(p.right, document.documentElement.clientWidth) - l + 'px'; c.style.height = Math.max(t.bottom, window.innerHeight) - y + 'px'; });
      larg = folha.clientWidth;
      for (var z in zonas) if (zonas[z]) { var b = zonas[z].getBoundingClientRect(); org[z] = [b.left - l, b.top - y]; gs.g[z].setAttribute('transform', 'translate(' + org[z] + ')'); gs.t[z].setAttribute('transform', 'translate(' + org[z] + ')'); }
    }
    function visivel(t) { return !!zonas[t.z || 'f']; }
    // Traço feito com a folha em outra largura: acompanha na horizontal.
    function risco(t) { var p = svgEl('path', gs.t[t.z || 'f'], { d: contorno(t) }); p.style.fill = t.c === 2 ? 'var(--qp-preta)' : TINTAS[t.c][1]; if (t.w && Math.abs(t.w - larg) > 2) p.setAttribute('transform', 'scale(' + (larg / t.w).toFixed(4) + ' 1)'); return p; }
    // Faixas do grifo: a original enquanto o texto está no mesmo lugar; se ele mudou de linha, as linhas atuais do trecho.
    function faixas(t) {
      var campo = t.k && raiz.querySelector('[data-c="' + t.k + '"]'), ls = campo ? linhasDoTrecho(campo, t.i, t.f) : [], o = zonas[t.z || 'f'].getBoundingClientRect();
      ls.forEach(function (l) { l.x -= o.left; l.y -= o.top; });
      if (!ls.length) { if (t.x == null) return []; var k = t.l ? larg / t.l : 1; return [{ x: t.x * k, y: t.y, w: t.w * k, h: t.h }]; }
      if (t.r && ls.length === 1 && Math.abs(ls[0].x - t.r[0]) < 2.5 && Math.abs(ls[0].y - t.r[1]) < 2.5 && Math.abs(ls[0].w - t.r[2]) < 4) return [t];
      return ls.map(function (l) { var f = faixaDaLinha(l); return { x: l.x - 3, y: f.y, w: l.w + 6, h: f.h }; });
    }
    function barra(z, c) { return svgEl('rect', gs.g[z], { fill: CORES[c][1] }); }
    function medir(n, f) { n.setAttribute('x', r1(f.x)); n.setAttribute('y', r1(f.y)); n.setAttribute('width', r1(f.w)); n.setAttribute('height', r1(f.h)); n.setAttribute('rx', r1(f.h / 2)); }
    function refazer() {
      for (var z in gs.g) { gs.g[z].innerHTML = ''; gs.t[z].innerHTML = ''; }
      e.t.filter(visivel).forEach(risco); e.r.filter(visivel).forEach(function (t) { faixas(t).forEach(function (f) { medir(barra(t.z || 'f', t.g), f); }); });
    }
    ajustar(); refazer();
    if (obs) obs.disconnect();
    if (window.ResizeObserver) { var tam = ''; obs = new ResizeObserver(function () { var n = [folha.clientWidth, folha.clientHeight, conteudo.clientWidth, conteudo.clientHeight].join(); if (!tam) { tam = n; return; } if (n === tam || !document.body.contains(cam)) return; tam = n; if (at) { redesenhar = true; return; } ajustar(); refazer(); }); obs.observe(folha); obs.observe(conteudo); }

    // ----- Voltar e avançar (Ctrl+Z e Ctrl+Y) -----
    function guardar() { mem.h.push([e.t.slice(), e.r.slice()]); if (mem.h.length > 100) mem.h.shift(); mem.r = []; }
    function passo(de, para) { var x = de.pop(); if (!x) return; para.push([e.t.slice(), e.r.slice()]); e.t = x[0]; e.r = x[1]; refazer(); gravarAnot(q); }
    desfazerTraco = function (avancar) { if (avancar) passo(mem.r, mem.h); else passo(mem.h, mem.r); };

    // ----- Mira do marca-texto -----
    var mira = svgEl('circle', svgT, { class: 'qp-mira' }), quadroMira = null, posMira = null, tamMira = 0;
    function porMira(x, y, d) { mira.setAttribute('cx', x); mira.setAttribute('cy', y); mira.setAttribute('r', Math.max(1, d / 2 - 0.5)); mira.style.display = 'block'; }
    function moverMira(ev) {
      if (modo !== 'grifo') return; var o = cam.getBoundingClientRect(), x = ev.clientX - o.left, y = ev.clientY - o.top; mira.style.fill = CORES[cor][1];
      if (at && tipo === 'grifo') { porMira(x, at.y + at.h / 2 + org[at.z || 'f'][1], at.h); return; }
      posMira = [ev.clientX, ev.clientY]; porMira(x, y, tamMira || GROSSURAS_GRIFO[grossaG][1]);
      if (!quadroMira) quadroMira = requestAnimationFrame(function () { quadroMira = null; if (!posMira || at) return; var l = linhaDeTexto(posMira[0], posMira[0], posMira[1], 1); tamMira = l ? l.h * 0.8 : GROSSURAS_GRIFO[grossaG][1]; mira.setAttribute('r', Math.max(1, tamMira / 2 - 0.5)); });
    }
    function semCamada(fn) { cam.style.pointerEvents = 'none'; try { return fn(); } finally { cam.style.pointerEvents = ''; } }
    // A linha de texto da questão embaixo do ponto: a altura dela é a régua do grifo.
    function linhaDeTexto(x0, x1, y, amostras) {
      if (!document.caretRangeFromPoint) return null; var n = amostras || 5, achados = [];
      semCamada(function () { for (var k = 1; k <= n; k++) {
        var c = document.caretRangeFromPoint(x0 + (x1 - x0) * k / (n + 1), y), t = c && c.startContainer; if (!t || t.nodeType !== 3 || !t.length || t.data === '\n') continue;
        if (!t.parentNode.closest('.qp-folha, .qp-coment') || t.parentNode.closest('button')) continue;
        var i = Math.min(c.startOffset, t.length - 1), g = document.createRange(); g.setStart(t, i); g.setEnd(t, i + 1); var b = g.getBoundingClientRect();
        if (!b.height || b.height > 80 || y < b.top - b.height * 0.5 || y > b.bottom + b.height * 0.5) continue;
        achados.push({ y: b.top, h: b.height, d: Math.abs(b.top + b.height / 2 - y), campo: t.parentNode.closest('[data-c]') });
      } });
      return achados.sort(function (a, b) { return a.d - b.d; })[0] || null;
    }

    // ----- Entrada: mesa digitalizadora, mouse e toque -----
    function zonaDe(y) { return y >= zonas.p.getBoundingClientRect().top ? 'p' : zonas.c && y >= zonas.c.getBoundingClientRect().top ? 'c' : ''; }
    function pt(ev, z, real) { var o = zonas[z || 'f'].getBoundingClientRect(), p = [r2(ev.clientX - o.left), r2(ev.clientY - o.top)]; if (real) p.push(Math.round(ev.pressure * 1000) / 1000); return p; }
    function mais(ev) { var p = pt(ev, at.z, at.real), u = at.p[at.p.length - 1]; if (p[0] !== u[0] || p[1] !== u[1]) at.p.push(p); }
    function previa(andando) {
      if (tipo === 'grifo') medir(no, { x: Math.min(at.x0, at.x1) - at.h / 2, y: at.y, w: Math.abs(at.x1 - at.x0) + at.h, h: at.h }); else no.setAttribute('d', contorno(at, andando));
    }
    function apagar(ev) {
      var t = e.t.filter(function (t) { if (!visivel(t)) return true; var p = pt(ev, t.z), k = t.w ? larg / t.w : 1, a = [p[0] / k, p[1]]; return !t.p.some(function (y, i) { return distSeg(a, t.p[Math.max(0, i - 1)], y) < 8 + t.l; }); });
      var r = e.r.filter(function (t) { if (!visivel(t)) return true; var p = pt(ev, t.z); return !faixas(t).some(function (f) { return p[0] >= f.x - 4 && p[0] <= f.x + f.w + 4 && p[1] >= f.y - 4 && p[1] <= f.y + f.h + 4; }); });
      if (t.length === e.t.length && r.length === e.r.length) return;
      if (!apagou) guardar(); apagou = true; e.t = t; e.r = r; refazer(); gravarAnot(q);
    }
    // Toque sem arrastar em cima de um botão (letra da alternativa, Responder, Próxima…): aperta o botão em vez de desenhar.
    function botaoEm(ev) { var b = semCamada(function () { var n = document.elementFromPoint(ev.clientX, ev.clientY); return n && n.closest('button, a'); }); return b && raiz.contains(b) && !b.disabled ? b : null; }
    function descer(ev) {
      var trase = ev.pointerType === 'pen' && (ev.button === 5 || ev.buttons & 32); // borracha na ponta de trás da caneta
      if (ev.pointerType === 'pen') usoCaneta = ev.timeStamp; else if (ev.pointerType === 'touch' && ev.timeStamp - usoCaneta < 1000) return; // palma da mão
      if (ev.button > 0 && !trase && !(ev.button === 2 && ev.pointerType === 'pen')) return; // o botão lateral da caneta não interrompe o traço
      ev.preventDefault();
      if (ativo != null) { if (ev.pointerType === 'touch') return; subir({ pointerId: ativo }); } // o "soltar" do traço anterior se perdeu
      ativo = ev.pointerId; pendente = null; apagou = false; ini = { x: ev.clientX, y: ev.clientY, d: 0 };
      var z = zonaDe(ev.clientY), linha = modo === 'grifo' && !trase ? linhaDeTexto(ev.clientX - 6, ev.clientX + 6, ev.clientY) : null, r = caixa.getBoundingClientRect();
      try { cam.setPointerCapture(ev.pointerId); } catch (x) { /* sem captura */ }
      // Dedo fora da questão: rola a página.
      if (ev.pointerType === 'touch' && (ev.clientY > r.bottom || ev.clientY < r.top || ev.clientX < r.left || ev.clientX > r.right)) { tipo = 'rolar'; return; }
      if (modo === 'borracha' || trase) { tipo = 'apagar'; apagar(ev); return; }
      if (modo === 'grifo') {
        var p = pt(ev, z), h = GROSSURAS_GRIFO[grossaG][1], f = linha && faixaDaLinha(linha); tipo = 'grifo';
        at = { g: cor, z: z, linha: linha, x0: p[0], x1: p[0], h: f ? f.h : h, y: f ? f.y - zonas[z || 'f'].getBoundingClientRect().top : p[1] - h / 2 }; no = barra(z || 'f', cor); moverMira(ev);
      } else {
        var real = ev.pointerType !== 'mouse' && ev.pressure !== 0.5; tipo = 'caneta';
        at = { c: tinta, l: GROSSURAS[grossa][1], real: real, s: ev.pointerType === 'mouse' ? 0.5 : 0.2, w: larg, p: [pt(ev, z, real)] }; if (z) at.z = z; no = risco(at);
      }
      previa(true);
    }
    function avancar(ev) { if (tipo === 'grifo') at.x1 = pt(ev, at.z)[0]; else mais(ev); }
    function mover(ev) {
      if (ev.pointerType === 'pen') usoCaneta = ev.timeStamp; moverMira(ev);
      if (ativo == null) { if (ev.pointerType === 'pen' && ev.buttons & 1) descer(ev); return; } // alguns drivers de mesa não avisam que a caneta encostou
      if (ativo !== ev.pointerId) return;
      if (tipo === 'rolar') { window.scrollBy(0, (ini.u == null ? ini.y : ini.u) - ev.clientY); ini.u = ev.clientY; ini.d = Math.max(ini.d, Math.abs(ev.clientY - ini.y)); return; }
      ini.d = Math.max(ini.d, Math.hypot(ev.clientX - ini.x, ev.clientY - ini.y));
      if (tipo === 'apagar') { apagar(ev); return; }
      pendente = ev; if (!quadro) quadro = requestAnimationFrame(function () { quadro = null; if (!at) return; if (pendente) { avancar(pendente); pendente = null; } previa(true); });
    }
    function subir(ev) {
      if (ativo == null || ativo !== ev.pointerId) return; var t = tipo; ativo = null; tipo = '';
      var b = ev.type === 'pointerup' && ini.d < 5 && !apagou ? botaoEm(ev) : null;
      if (b) { if (no) no.remove(); at = no = null; b.click(); return; }
      if (!at) return; if (quadro) { cancelAnimationFrame(quadro); quadro = null; }
      var a = at; tipo = t; if (pendente) { avancar(pendente); pendente = null; }
      if (t === 'grifo') { no.remove(); guardar(); e.r.push(fecharGrifo(a)); }
      else {
        if (ev.clientX != null) {
          var f = pt(ev, a.z, a.real), u = a.p[a.p.length - 1]; if (a.real && !(ev.pressure > 0)) f[2] = u[2];
          if (a.p.length === 1 && f[0] === u[0] && f[1] === u[1]) { f[0] += 0.0001; f[1] += 0.0001; } if (f[0] !== u[0] || f[1] !== u[1]) a.p.push(f);
        }
        previa(false); guardar(); e.t.push(a);
      }
      at = no = null; tipo = ''; gravarAnot(q);
      if (redesenhar) { redesenhar = false; ajustar(); } if (t === 'grifo') refazer();
    }
    function fecharGrifo(a) {
      var z = a.z || 'f', o = zonas[z].getBoundingClientRect(), x0 = Math.min(a.x0, a.x1), x1 = Math.max(a.x0, a.x1), y = a.y, h = a.h, linha = a.linha;
      // Começou num espaço sem texto: tenta achar a linha ao longo do trecho grifado.
      if (!linha) { linha = linhaDeTexto(x0 - h / 2 + o.left, x1 + h / 2 + o.left, y + h / 2 + o.top); if (linha) { var f = faixaDaLinha(linha); y = f.y - o.top; h = f.h; } }
      var t = { g: a.g, x: r1(x0 - h / 2), y: r1(y), w: r1(x1 - x0 + h), h: r1(h), l: larg }; if (a.z) t.z = a.z;
      var n = linha && linha.campo && trechoNaFaixa(linha.campo, t.x + o.left, t.x + t.w + o.left, y + h / 2 + o.top);
      if (n) { var c = linhasDoTrecho(linha.campo, n.i, n.f)[0]; if (c) { t.k = linha.campo.getAttribute('data-c'); t.i = n.i; t.f = n.f; t.r = [r1(c.x - o.left), r1(c.y - o.top), r1(c.w)]; } }
      return t;
    }
    cam.addEventListener('pointerdown', descer); cam.addEventListener('pointermove', mover);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { cam.addEventListener(n, subir); });
    cam.addEventListener('pointerleave', function () { if (!at) { mira.style.display = 'none'; posMira = null; } });
    cam.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
  }
  function grossuras(lista, atual, fn) { fl.appendChild(el('div', { class: 'leitor-cores-linha', style: { marginTop: '10px' } }, lista.map(function (g, k) { return el('button', { type: 'button', class: 'leitor-grossura' + (atual === k ? ' ativa' : ''), text: g[0], onclick: function (x) { x.stopPropagation(); fn(k); tela(); } }); }))); }
  function fecharFl() { if (fl) { fl.remove(); fl = null; } }
  function cores(anc, cs, fn) { fecharFl(); var r = anc.getBoundingClientRect(); fl = el('div', { class: 'leitor-flutuante', style: { left: Math.max(8, r.left - 60) + 'px', top: r.bottom + 6 + 'px', padding: '10px' } }, el('div', { class: 'leitor-cores-linha' }, cs.map(function (c, k) { return el('button', { type: 'button', class: 'leitor-cor', title: c[0], 'aria-label': c[0], style: { background: c[1] }, onclick: function (ev) { ev.stopPropagation(); fn(k); } }); }))); document.body.appendChild(fl); }

  // ---------- Ver no PDF: recorta a questão da página original ----------
  function verPdf(q) {
    var por = {}; por[q.p] = [q.y + 4]; q.trecho.forEach(function (l) { (por[l[0]] = por[l[0]] || []).push(l[1] + l[2] + 2, l[1] - 6); });
    var cx = el('div', { text: 'Abrindo o PDF…' }), f = el('div', { class: 'qp-pdf', title: 'Clique para fechar', onclick: function () { f.remove(); } }, cx); document.body.appendChild(f);
    Promise.all([Leitor.carregarPdfJs(), PdfsDados.obterPdf(q.aulaId)]).then(function (r) {
      if (!r[1]) throw new Error('O PDF desta aula não está neste aparelho.');
      return r[1].blob.arrayBuffer().then(function (b) { return r[0].getDocument({ data: b }).promise; });
    }).then(function (doc) {
      cx.textContent = '';
      return Object.keys(por).map(Number).sort(function (a, b) { return a - b; }).reduce(function (p, n) { return p.then(function () { return doc.getPage(n); }).then(function (pg) {
        var vp = pg.getViewport({ scale: 2 }), t = document.createElement('canvas'), y0 = vp.convertToViewportPoint(0, Math.max.apply(null, por[n]))[1], y1 = vp.convertToViewportPoint(0, Math.min.apply(null, por[n]))[1]; t.width = vp.width; t.height = vp.height;
        return pg.render({ canvasContext: t.getContext('2d'), viewport: vp }).promise.then(function () { var c = document.createElement('canvas'); c.width = vp.width; c.height = Math.max(1, y1 - y0); c.getContext('2d').drawImage(t, 0, -y0); cx.appendChild(c); }); }); }, Promise.resolve()).then(function () { doc.destroy(); });
    }).catch(function (e) { cx.textContent = e.message; });
  }

  document.addEventListener('click', fecharFl);
  document.addEventListener('keydown', function (ev) {
    if (!naTela() || document.querySelector('.modal-fundo') || /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    var v = document.querySelector('.qp-pdf'); if (v) { if (ev.key === 'Escape') v.remove(); return; }
    if (ev.ctrlKey || ev.metaKey) { var cz = ev.key.toLowerCase(); if ((cz === 'z' || cz === 'y') && desfazerTraco) { ev.preventDefault(); desfazerTraco(cz === 'y' || ev.shiftKey); } return; }
    if (ev.altKey) return;
    var q = s.qs[s.i], k = ev.key.toUpperCase();
    if (/^[1-5]$/.test(k)) { cor = k - 1; modo = 'grifo'; tela(); }
    else if (k === 'ESCAPE') { modo = ''; tela(); }
    else if (k === 'ARROWRIGHT') ir(s.i + 1); else if (k === 'ARROWLEFT') ir(s.i - 1);
    else if (k === 'ENTER' && ev.target.tagName !== 'BUTTON' && ev.target.tagName !== 'A') { if (R(q)) ir(s.i + 1); else responder(); }
    else if (k.length === 1 && !R(q) && (q.ce ? 'CE' : 'ABCDE'.slice(0, q.alts.length)).indexOf(k) >= 0 && !A(q).fora[k]) marcar(q, k);
  });

  return { render: render, processar: processar, conferir: conferir, abrir: abrir, rota: rota, comecar: comecar, seguirPara: seguirPara, depoisDaTeoria: depoisDaTeoria, lancar: lancar };
})();
