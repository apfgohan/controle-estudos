// Aba "Lei Seca": a lei limpa, em texto corrido, com as questões Certo/Errado de cada artigo logo abaixo dele.
//   #/lei-seca                → as matérias que têm lei
//   #/lei-seca/m/MATERIA      → as leis da matéria e as partes de cada uma
//   #/lei-seca/ID             → a lei (sumário à esquerda, barra de destaques e o texto)
//   #/lei-seca/ID/p-PARTE     → só uma parte da lei
//   …/art-11 no fim           → já no artigo
// Importância do artigo (1 a 3 estrelas): pelo peso acumulado das questões, do artigo mais cobrado para o menos.
// O acerto daqui fica separado do acerto do TEC (não mexe nos pontos fracos); o tempo pode ser lançado como teoria.
var LeiSeca = (function () {
  var el = UI.el;
  var NOMES_NIVEL = { 3: 'Muito cobrado', 2: 'Cobrado', 1: 'Pouco cobrado' };
  var CHAVE_ULTIMO = 'controle-estudos.lei-ultimo-artigo', CHAVE_COR = 'controle-estudos.lei-marca-cor';
  var CORES = Leitor.CORES, NOMES_COR = { amarelo: 'Amarelo', verde: 'Verde', azul: 'Azul', vermelho: 'Vermelho', lilas: 'Lilás' };
  var v = null; // lei aberta: { id, lei, prog, partes, artDaParte, qsArt, porParte, soltas, abertos, ordem, ferr, ... }
  // e o recorte na tela (a lei inteira ou uma parte): parteId, parte, arts, qs, nivel, rank, total

  function plural(n, um, muitos) { return UI.fmtNum(n) + ' ' + (n === 1 ? um : muitos); }
  function nQuestoes(n) { return plural(n, 'questão', 'questões'); }

  // ---------- Andamento ----------
  // Vale a última resposta; "e" guarda quantas vezes a questão já foi errada.
  function resposta(q, prog) { var x = ((prog || v.prog).r || {})[q.id]; return x && x.r ? x.r : ''; }
  function contar(qs, prog) {
    var f = 0, c = 0;
    qs.forEach(function (q) { var r = resposta(q, prog); if (r) { f++; if (r === q.g) c++; } });
    return { feitas: f, certas: c, erradas: f - c, pct: f ? Math.round(c / f * 100) : null };
  }
  function responder(q, r) {
    var ant = v.prog.r[q.id] || {};
    v.prog.r[q.id] = { r: r, t: Date.now(), e: (ant.e || 0) + (r !== q.g ? 1 : 0) };
    LeiSecaDados.salvar(v.prog);
  }
  function limparRespostas(qs) {
    qs.forEach(function (q) { var x = v.prog.r[q.id]; if (x && x.r) v.prog.r[q.id] = { r: '', t: Date.now(), e: x.e || 0 }; });
    LeiSecaDados.salvar(v.prog);
  }

  // Dispositivo da questão: o que você escolheu ao mover a questão ou, sem isso, o do arquivo.
  function movida(q, prog) { var m = (((prog || v.prog).m) || {})[q.id]; return m && m.d ? m.d : ''; }
  function dispositivo(q, prog) { return movida(q, prog) || q.d; }
  // Questões excluídas por você (m[id].x): somem da lei, mas ficam no andamento para poder restaurar.
  function excluida(q, prog) { var m = (((prog || v.prog).m) || {})[q.id]; return !!(m && m.x); }
  function ativas(rec, prog) { return (rec.qs || []).filter(function (q) { return !excluida(q, prog || { m: {} }); }); }
  function parteDe(q, partes, prog) { var d = movida(q, prog); return LeiSecaLer.parteDaQuestao(d ? { d: d } : q, partes); }

  // ---------- Entrada da aba: as leis ----------
  function render(raiz, partes) {
    if (partes[0] === 'm') return renderMateria(raiz, partes[1]);
    if (partes[0]) { var p = /^p-/.test(partes[1] || '') ? partes[1].slice(2) : ''; return renderLei(raiz, partes[0], p, p ? partes[2] : partes[1]); }
    v = null;
    raiz.appendChild(el('div', { class: 'pagina-topo' }, [
      el('div', null, [el('h1', { class: 'pagina-titulo', text: 'Lei Seca' }), el('div', { class: 'pagina-subtitulo', text: 'Leia o artigo e responda na hora às questões dele.' })]),
      el('div', { class: 'pagina-acoes' }, UI.botao('Adicionar lei', function () { abrirImportar(null); }, 'btn-primario', 'upload'))
    ]));
    var caixa = el('div', null, el('p', { class: 'data-fraca', text: 'Carregando as leis…' }));
    raiz.appendChild(caixa);
    LeiSecaDados.listar().then(function (leis) {
      caixa.innerHTML = '';
      if (!leis.length) {
        caixa.appendChild(el('div', { class: 'vazio' }, [
          el('p', { class: 'vazio-destaque', text: 'Nenhuma lei adicionada.' }),
          el('p', { text: 'Salve a página da lei no site do Planalto (Ctrl+S) e envie o arquivo aqui, junto com o arquivo .md das questões Certo/Errado. Trechos revogados e notas de alteração saem sozinhos.' }),
          el('div', { class: 'vazio-acoes' }, UI.botao('Adicionar lei', function () { abrirImportar(null); }, 'btn-primario', 'upload'))
        ]));
        return;
      }
      var porMat = {};
      leis.forEach(function (l) { var d = Dados.disciplina(l.disciplinaId), k = d ? d.id : 'sem'; (porMat[k] = porMat[k] || []).push(l); });
      Teoria.agrupar(Dados.disciplinas().filter(function (d) { return porMat[d.id]; }), function (d) { return linhaMateria(d, porMat[d.id]); }, function (ds) {
        var n = ds.reduce(function (s, d) { return s + porMat[d.id].length; }, 0);
        return plural(n, 'lei', 'leis');
      }).forEach(function (n) { caixa.appendChild(n); });
      if (porMat.sem) caixa.appendChild(el('div', { class: 'grupo-disciplinas' }, el('div', { class: 'lista-disciplinas' }, linhaMateria(SEM_MATERIA, porMat.sem))));
    }).catch(function (e) { caixa.innerHTML = ''; caixa.appendChild(el('p', { class: 'erro-form', text: 'Não foi possível abrir as leis: ' + e.message })); });
  }
  function ultimos() { try { return JSON.parse(localStorage.getItem(CHAVE_ULTIMO) || '{}') || {}; } catch (e) { return {}; } }
  var SEM_MATERIA = { id: 'sem', nome: 'Sem matéria', cor: '#8a92a6' };
  // Questões de cada artigo da lei: { artigoId: [questões] }.
  function questoesPorArtigo(rec, prog) {
    var ps = {}, art = {}, r = {};
    rec.artigos.forEach(function (a) { r[a.id] = []; a.partes.forEach(function (p) { ps[p.id] = true; art[p.id] = a.id; }); });
    ativas(rec, prog).forEach(function (q) { var p = parteDe(q, ps, prog || { m: {} }); if (p) r[art[p]].push(q); });
    return r;
  }
  // O que dá para estudar numa lei: as partes dela ou, sem partes, a lei inteira: [{ parte, arts, qs }].
  function trechosDaLei(l) {
    if (!l.rec) return [{ parte: null, arts: null, qs: [] }]; // só na nuvem por enquanto
    if (!(l.rec.partes || []).length) return [{ parte: null, arts: l.rec.artigos, qs: ativas(l.rec, l.prog) }];
    var porArt = questoesPorArtigo(l.rec, l.prog);
    return l.rec.partes.map(function (p) {
      var arts = LeiSecaPartes.artigos(l.rec, p);
      return { parte: p, arts: arts, qs: arts.reduce(function (r, a) { return r.concat(porArt[a.id]); }, []) };
    });
  }
  function contarLei(l) { return l.rec ? contar(ativas(l.rec, l.prog), l.prog || { r: {} }) : { feitas: 0, certas: 0, erradas: 0, pct: null }; }
  function somar(leis) {
    var t = { feitas: 0, certas: 0, total: 0 };
    leis.forEach(function (l) { var c = contarLei(l); t.feitas += c.feitas; t.certas += c.certas; t.total += l.questoes; });
    t.pct = t.feitas ? Math.round(t.certas / t.feitas * 100) : null;
    return t;
  }
  // Linha da matéria, como nas outras abas; a trilha tem um traço por parte (ou por lei), preenchido pelas questões feitas.
  function linhaMateria(d, leis) {
    var s = somar(leis), np = leis.reduce(function (n, l) { return n + (l.nPartes || 0); }, 0);
    var trilha = el('div', { class: 'trilha-aulas ls-trilha' });
    leis.forEach(function (l) {
      trechosDaLei(l).forEach(function (t) {
        var c = contar(t.qs, l.prog || { r: {} });
        trilha.appendChild(el('i', { title: l.nome + (t.parte ? ', ' + t.parte.nome : '') + ': ' + c.feitas + ' de ' + nQuestoes(t.qs.length) }, el('b', { style: { width: (t.qs.length ? c.feitas / t.qs.length * 100 : 0) + '%' } })));
      });
    });
    var linha = el('div', { class: 'linha-disciplina linha-questoes linha-lei', style: { borderLeftColor: d.cor } }, [
      el('div', null, [
        el('div', { class: 'linha-teoria-cab' }, [
          el('span', { class: 'bolinha', style: { background: d.cor } }), el('span', { class: 'linha-nome', text: d.nome }),
          el('span', { class: 'linha-teoria-numeros' }, [el('strong', { title: 'Acerto na Lei Seca', text: s.pct == null ? '—' : s.pct + '%' }), el('span', { text: UI.fmtNum(s.feitas) + ' de ' + nQuestoes(s.total) })])
        ]), trilha
      ]),
      el('div', { class: 'linha-teoria-estudo' }, [el('span', { class: 'metrica-rotulo', text: 'Leis' }), el('strong', { text: plural(leis.length, 'lei', 'leis') + (np ? ' · ' + plural(np, 'parte', 'partes') : '') })]),
      el('div', { class: 'par-botoes' }, [
        d.id === 'sem' ? null : el('button', { type: 'button', class: 'par-editar', title: 'Editar disciplina (nome, cor, peso)', onclick: function () { Teoria.editarDisciplina(d); } }, UI.icone('engrenagem')),
        el('a', { class: 'par-abrir', href: '#/lei-seca/m/' + d.id }, ['Abrir matéria', UI.icone('seta')])
      ])
    ]);
    linha.style.setProperty('--cor', d.cor);
    return linha;
  }

  // ---------- A matéria: as leis e as partes de cada uma ----------
  function renderMateria(raiz, discId) {
    v = null;
    var d = discId === 'sem' ? SEM_MATERIA : Dados.disciplina(discId);
    if (!d) { location.replace('#/lei-seca'); return; }
    var sub = el('div', { class: 'pagina-subtitulo', text: 'Carregando as leis…' }), caixa = el('div');
    function adicionar() { abrirImportar(null, d.id); }
    raiz.appendChild(el('div', { class: 'pagina-topo' }, [
      el('div', null, [el('a', { class: 'ls-voltar', href: '#/lei-seca', text: '← Lei Seca' }), el('h1', { class: 'pagina-titulo', text: d.nome }), sub]),
      el('div', { class: 'pagina-acoes' }, UI.botao('Adicionar lei', adicionar, 'btn-primario', 'upload'))
    ]));
    raiz.appendChild(caixa);
    function desenhar() {
      return LeiSecaDados.listar().then(function (todas) {
        if (!caixa.isConnected) return [];
        var leis = todas.filter(function (l) { var x = Dados.disciplina(l.disciplinaId); return (x ? x.id : 'sem') === d.id; }), s = somar(leis);
        caixa.innerHTML = '';
        sub.textContent = s.feitas ? UI.fmtNum(s.feitas) + ' de ' + UI.fmtNum(s.total) + ' questões feitas, ' + s.pct + '% de acerto' : nQuestoes(s.total);
        if (!leis.length) { sub.textContent = ''; caixa.appendChild(el('div', { class: 'vazio' }, [el('p', { class: 'vazio-destaque', text: 'Nenhuma lei nesta matéria.' }), el('div', { class: 'vazio-acoes' }, UI.botao('Adicionar lei', adicionar, 'btn-primario', 'upload'))])); return leis; }
        leis.forEach(function (l) { caixa.appendChild(caixaLei(l, d)); });
        return leis;
      });
    }
    // Mostra o que já está aqui; depois busca o que mudou em outro aparelho.
    desenhar().then(function (leis) {
      if (!window.Nuvem || !Nuvem.podeGravar || !Nuvem.podeGravar() || !leis.length) return;
      return Promise.all(leis.map(function (l) { return LeiSecaDados.carregar(l.id); })).then(function () { if (caixa.isConnected) return desenhar(); });
    }).catch(function (e) { caixa.appendChild(el('p', { class: 'erro-form', text: 'Não foi possível abrir as leis: ' + e.message })); });
  }
  function caixaLei(l, d) {
    var ts = trechosDaLei(l), temPartes = !!(ts[0] && ts[0].parte), ult = ultimos()[l.id], dentro = {}, fora = 0;
    if (temPartes) {
      ts.forEach(function (t) { t.arts.forEach(function (a) { dentro[a.id] = true; }); });
      fora = l.rec.artigos.filter(function (a) { return !dentro[a.id]; }).length;
    }
    function editar() { LeiSecaDados.obter(l.id).then(function (rec) { if (rec) abrirImportar(rec); }); }
    var c = el('div', { class: 'lista-disciplinas ls-lei', style: { borderLeftColor: d.cor } }, [
      el('div', { class: 'ls-lei-cab' }, [
        el('strong', { text: l.nome }),
        el('span', { class: 'data-fraca', text: temPartes ? plural(ts.length, 'parte', 'partes') + (fora ? ' · ' + plural(fora, 'artigo fora das partes', 'artigos fora das partes') : '') : plural(l.artigos, 'artigo', 'artigos') }),
        el('span', { class: 'ls-lei-acoes' }, l.rec ? [
          temPartes ? el('a', { class: 'ls-mini', href: '#/lei-seca/' + l.id, text: 'Lei inteira' }) : null,
          mini(temPartes ? 'Editar partes' : 'Dividir em partes', function () { dividir(l.id); }),
          el('button', { type: 'button', class: 'ls-mini', title: 'Editar, atualizar ou excluir ' + l.nome, 'aria-label': 'Editar ' + l.nome, onclick: editar }, UI.icone('engrenagem'))
        ] : el('span', { class: 'data-fraca', text: 'Baixando da nuvem…' }))
      ])
    ].concat(ts.map(function (t) { return linhaTrecho(l, t, ult); })));
    c.style.setProperty('--cor', d.cor);
    return c;
  }
  function linhaTrecho(l, t, ult) {
    var c = contar(t.qs, l.prog || { r: {} }), n = t.qs.length, p = t.parte, b = p && LeiSecaPartes.bloco(l.rec, p);
    var onde = ult && ult.p ? ult.p[p ? p.id : 'inteira'] : !p && ult, atual = !!(p && ult && ult.parte === p.id);
    return el('a', { class: 'ls-trecho' + (atual ? ' atual' : ''), href: '#/lei-seca/' + l.id + (p ? '/p-' + p.id : '') + (onde ? '/' + onde.id : '') }, [
      b || p ? el('span', { class: 'ls-trecho-bl', text: b ? b.nome : '' }) : null,
      el('span', { class: 'ls-trecho-nome' }, [el('b', { text: p ? p.nome : 'Lei inteira' }), el('span', { text: t.arts ? LeiSecaPartes.rotulo(l.rec, t.arts) : plural(l.artigos, 'artigo', 'artigos') })]),
      el('span', { class: 'ls-trecho-qs' }, n ? [UI.fmtNum(c.feitas) + ' de ' + nQuestoes(n), el('i', null, el('b', { style: { width: c.feitas / n * 100 + '%' } }))] : 'sem questões'),
      el('span', { class: 'ls-trecho-pct', title: 'Acerto', text: c.pct == null ? '—' : c.pct + '%' }),
      el('span', { class: 'ls-trecho-ir', text: (onde ? 'Continuar no ' + onde.rotulo : 'Começar') + ' →' })
    ]);
  }
  function dividir(id) {
    Promise.all([LeiSecaDados.obter(id), LeiSecaDados.obter(id + '_p')]).then(function (x) {
      var rec = x[0];
      if (!rec) return;
      var porArt = questoesPorArtigo(rec, x[1]), n = {};
      Object.keys(porArt).forEach(function (k) { n[k] = porArt[k].length; });
      LeiSecaPartes.editar(rec, n, function (partes) {
        rec.partes = partes;
        LeiSecaDados.salvar(rec).then(function () { v = null; UI.aviso(partes.length ? 'Partes salvas' : 'A lei voltou a ficar inteira'); App.atualizar(); }).catch(function (e) { alert('Não foi possível salvar as partes: ' + e.message); });
      });
    });
  }
  // ---------- Adicionar ou atualizar ----------
  function abrirImportar(rec, discId) {
    var leiLida = null, qsLidas = null;
    var nome = el('input', { type: 'text', value: rec ? rec.nome : '', placeholder: 'Ex.: LGPD', maxlength: 80 });
    var disc = el('select', null, [el('option', { value: '', text: 'Nenhuma' })].concat(Dados.disciplinas().map(function (d) { return el('option', { value: d.id, text: d.nome, selected: (rec ? rec.disciplinaId : discId) === d.id }); })));
    var fLei = el('input', { type: 'file', accept: '.html,.htm,.pdf,text/html,application/pdf', onchange: function () { ler(fLei.files[0], 'lei'); } });
    var fQs = el('input', { type: 'file', accept: '.md,.txt,text/markdown,text/plain', onchange: function () { ler(fQs.files[0], 'qs'); } });
    var trocar = el('input', { type: 'checkbox' });
    var info = el('div', { class: 'ls-conferir', hidden: true }), erro = el('div', { class: 'erro-form', hidden: true });
    function falha(t) { erro.textContent = t; erro.hidden = false; return false; }

    function ler(arquivo, tipo) {
      erro.hidden = true;
      if (tipo === 'lei') leiLida = null; else qsLidas = null;
      if (!arquivo) { conferir(); return; }
      var p = tipo === 'lei' ? LeiSecaLer.lerArquivo(arquivo).then(function (x) {
        var m = LeiSecaLer.montar(x);
        if (!m.artigos.length) throw new Error('nenhum artigo encontrado no arquivo.');
        leiLida = m;
      }) : arquivo.text().then(function (t) {
        var x = LeiSecaLer.lerQuestoes(t);
        if (!x.questoes.length) throw new Error('nenhuma questão encontrada. Cada uma precisa começar com "### código".');
        qsLidas = x;
      });
      p.then(conferir).catch(function (e) { conferir(); falha(arquivo.name + ': ' + e.message); });
    }
    function questoesFinais() {
      var novas = qsLidas ? qsLidas.questoes : [], antigas = rec && !(qsLidas && trocar.checked) ? rec.qs : [], ids = {};
      novas.forEach(function (q) { ids[q.id] = true; });
      return antigas.filter(function (q) { return !ids[q.id]; }).concat(novas);
    }
    function conferir() {
      var base = leiLida || rec, linhas = [];
      if (leiLida) linhas.push(plural(leiLida.artigos.length, 'artigo', 'artigos') + ' no texto vigente.');
      if (qsLidas) {
        linhas.push(nQuestoes(qsLidas.questoes.length) + ' no arquivo.');
        if (base) {
          var ps = {}, sem = [], aprox = [];
          base.artigos.forEach(function (a) { a.partes.forEach(function (p) { ps[p.id] = true; }); });
          qsLidas.questoes.forEach(function (q) { var id = LeiSecaLer.parteDaQuestao(q, ps); if (!id) sem.push(q.id); else if (id !== LeiSecaLer.idDispositivo(q.d)) aprox.push(q.id + ' (' + q.d + ')'); });
          linhas.push(sem.length ? nQuestoes(sem.length) + ' sem artigo nesta lei: ' + sem.slice(0, 8).join(', ') + (sem.length > 8 ? '…' : '') + '. Elas ficam no fim da lei.' : 'Todas foram ligadas a um artigo.');
          if (aprox.length) linhas.push('Inciso ou parágrafo não encontrado, ligadas ao artigo: ' + aprox.slice(0, 6).join(', ') + (aprox.length > 6 ? '…' : '') + '.');
        }
        qsLidas.avisos.slice(0, 5).forEach(function (a) { linhas.push('Ficou de fora: ' + a + '.'); });
      }
      info.hidden = !linhas.length; info.innerHTML = '';
      linhas.forEach(function (t) { info.appendChild(el('div', { text: t })); });
    }
    function salvar() {
      var base = leiLida || rec;
      if (!nome.value.trim()) return falha('Dê um nome à lei.');
      if (!base) return falha('Envie o arquivo da lei (HTML do Planalto ou PDF).');
      var novo = { id: rec ? rec.id : LeiSecaDados.novoId(), v: 2, nome: nome.value.trim(), ementa: leiLida ? leiLida.nome : base.ementa || '', disciplinaId: disc.value, divisoes: base.divisoes, artigos: base.artigos, qs: questoesFinais(), partes: rec && rec.partes ? rec.partes : [], criadaEm: rec ? rec.criadaEm : Date.now() };
      LeiSecaDados.salvar(novo).then(function () {
        v = null;
        UI.aviso(rec ? 'Lei atualizada' : 'Lei adicionada');
        var destino = '#/lei-seca/m/' + (novo.disciplinaId || 'sem');
        if (rec || location.hash === destino) App.atualizar(); else location.hash = destino;
      }).catch(function (e) { alert('Não foi possível guardar a lei: ' + e.message); });
    }
    var botoes = [{ texto: 'Cancelar', classe: 'btn-secundario' }, { texto: rec ? 'Salvar' : 'Adicionar', classe: 'btn-primario', acao: salvar }];
    if (rec) botoes.unshift({ texto: 'Excluir', classe: 'btn-perigo btn-esquerda', acao: function () {
      setTimeout(function () {
        UI.confirmar('Excluir "' + rec.nome + '" com as questões, as respostas e os destaques? Não dá para desfazer.', function () {
          LeiSecaDados.apagar(rec.id).then(function () { v = null; UI.aviso('Lei excluída'); if (/^#\/lei-seca(\/m\/|$)/.test(location.hash)) App.atualizar(); else location.hash = '#/lei-seca'; });
        });
      }, 0);
    } });
    UI.modal(rec ? 'Editar lei' : 'Adicionar lei', [
      el('div', { class: 'campos-linha' }, [UI.campo('Nome', nome), UI.campo('Matéria', disc)]),
      UI.campo(rec ? 'Trocar o texto da lei (opcional)' : 'Arquivo da lei', fLei, 'Página do Planalto salva em HTML (melhor) ou PDF.'),
      UI.campo(rec ? 'Mais questões (opcional)' : 'Questões Certo/Errado (opcional)', fQs, 'Arquivo .md. ' + (rec ? 'Questões com o mesmo código são atualizadas; as outras são somadas às que já existem.' : 'Dá para enviar depois.')),
      rec ? el('label', { class: 'ls-trocar' }, [trocar, ' Substituir todas as questões atuais pelas do arquivo']) : null,
      info, erro
    ], botoes);
  }

  // ---------- A lei aberta ----------
  function preparar(id, lei, prog, com) {
    lei.partes = lei.partes || [];
    var x = { id: id, lei: lei, prog: prog, com: com || {}, caixasCom: {}, partes: {}, artDaParte: {}, qsArt: {}, porParte: {}, soltas: [], abertos: {}, ordem: 'lei', ferr: {}, cor: CORES[0][0] };
    try { var c = localStorage.getItem(CHAVE_COR); if (CORES.some(function (k) { return k[0] === c; })) x.cor = c; } catch (e) { /* preferência */ }
    lei.artigos.forEach(function (a) { x.qsArt[a.id] = []; a.partes.forEach(function (p) { x.partes[p.id] = p; x.artDaParte[p.id] = a; }); });
    x.alvo = {}; x.qsAtivas = ativas(lei, prog);
    x.qsAtivas.forEach(function (q) {
      var p = parteDe(q, x.partes, prog);
      if (!p) { x.soltas.push(q); return; }
      x.alvo[q.id] = p;
      x.porParte[p] = (x.porParte[p] || 0) + 1;
      x.qsArt[x.artDaParte[p].id].push(q);
    });
    return x;
  }
  // O que está na tela: a lei inteira ou só os artigos de uma parte (as estrelas comparam os artigos do recorte).
  function recortar(x, parteId) {
    var lei = x.lei, parte = lei.partes.filter(function (p) { return p.id === parteId; })[0] || null;
    x.parteId = parte ? parte.id : ''; x.parte = parte; x.foiPara = null; x.nivel = {};
    x.arts = parte ? LeiSecaPartes.artigos(lei, parte) : lei.artigos;
    x.qs = parte ? x.arts.reduce(function (r, a) { return r.concat(x.qsArt[a.id]); }, []) : x.qsAtivas;
    // Quem soma a primeira metade das questões tem 3 estrelas; até 80%, 2; o restante, 1. Empatados ficam juntos.
    x.rank = x.arts.filter(function (a) { return x.qsArt[a.id].length; }).sort(function (a, b) { return x.qsArt[b.id].length - x.qsArt[a.id].length; });
    x.total = x.qs.length - (parte ? 0 : x.soltas.length);
    var soma = 0, antQ = -1, antN = 0;
    x.rank.forEach(function (a) {
      var n = x.qsArt[a.id].length;
      antN = n === antQ ? antN : soma < x.total * .5 ? 3 : soma < x.total * .8 ? 2 : 1;
      x.nivel[a.id] = antN; soma += n; antQ = n;
    });
    return x;
  }

  function renderLei(raiz, id, parteId, artId) {
    fecharFlutuante();
    if (!v || v.id !== id) {
      v = null;
      raiz.appendChild(el('p', { class: 'data-fraca', text: 'Abrindo a lei…' }));
      LeiSecaDados.carregar(id).then(function (x) {
        if (location.hash.indexOf('#/lei-seca/' + id) !== 0) return;
        if (!x.lei) { UI.aviso('Lei não encontrada neste aparelho'); location.hash = '#/lei-seca'; return; }
        v = preparar(id, x.lei, x.prog, x.com);
        App.atualizar();
      }).catch(function (e) { raiz.innerHTML = ''; raiz.appendChild(el('p', { class: 'erro-form', text: 'Não foi possível abrir a lei: ' + e.message })); });
      return;
    }
    if (v.parteId !== parteId) recortar(v, parteId);
    if (parteId && !v.parte) { location.replace('#/lei-seca/' + id); return; } // a parte foi excluída
    v.nums = el('div', { class: 'ls-nums' });
    v.folha = el('div', { class: 'ls-folha' });
    v.sum = el('nav', { class: 'ls-sum', 'aria-label': 'Artigos' });
    raiz.appendChild(el('div', { class: 'pagina-topo ls-cab' }, [
      el('div', null, [
        linkMateria(v.lei.disciplinaId),
        el('h1', { class: 'pagina-titulo', text: v.parte ? v.parte.nome : v.lei.nome }),
        v.parte ? el('div', { class: 'pagina-subtitulo', text: v.lei.nome + ', ' + LeiSecaPartes.rotulo(v.lei, v.arts).replace(/^Art/, 'art') })
          : v.lei.ementa && v.lei.ementa !== v.lei.nome ? el('div', { class: 'pagina-subtitulo', text: emFrase(v.lei.ementa) }) : null,
        trocaDeParte()
      ]),
      el('div', { class: 'pagina-acoes' }, [v.nums, UI.botaoEngrenagem(function () { abrirImportar(v.lei); }, 'Editar ou atualizar a lei')])
    ]));
    raiz.appendChild(el('div', { class: 'ls-grade' }, [v.sum, v.col = el('div', { class: 'ls-col' }, [barraDestaques(), v.folha])]));
    desenharSumario();
    var ant = [];
    v.arts.forEach(function (a) {
      ant = divisoesNovas(a, ant, function (t) { v.folha.appendChild(el('div', { class: 'ls-divisao', text: t })); });
      v.folha.appendChild(desenharArtigo(a));
    });
    if (v.parte) v.folha.appendChild(fimDaParte());
    if (!v.parte && v.soltas.length) {
      var s = { id: 'soltas', rotulo: 'fim da lei' }; v.qsArt.soltas = v.soltas;
      v.folha.appendChild(el('div', { class: 'ls-divisao', text: 'Questões sem artigo nesta lei' }));
      v.folha.appendChild(faixa(s));
    }
    numeros();
    mostrarFerramenta();
    if (artId && v.foiPara !== artId) { v.foiPara = artId; setTimeout(function () { irPara(artId, true); }, 0); }
  }
  // Título, capítulo e seção que começam neste artigo (os de cima também, quando mudam junto).
  function divisoesNovas(a, ant, f) {
    var c = a.divisao == null ? [] : LeiSecaPartes.cadeia(v.lei, a.divisao);
    c.forEach(function (i) { if (ant.indexOf(i) < 0) f(nomeDivisao(v.lei.divisoes[i])); });
    return c;
  }
  function linkMateria(discId) {
    var d = Dados.disciplina(discId);
    return el('a', { class: 'ls-voltar', href: '#/lei-seca/m/' + (d ? d.id : 'sem'), text: '← ' + (d ? d.nome : 'Lei Seca') });
  }
  function nomeDaParte(p) { var b = LeiSecaPartes.bloco(v.lei, p); return (b ? b.nome + ' · ' : '') + p.nome; }
  function hrefParte(p) { return '#/lei-seca/' + v.id + (p ? '/p-' + p.id : ''); }
  function trocaDeParte() {
    var ps = v.lei.partes, i = ps.indexOf(v.parte);
    if (!ps.length) return null;
    function seta(t, titulo, p) { return el('button', { type: 'button', class: 'ls-seta', title: titulo, 'aria-label': titulo, disabled: !p, text: t, onclick: function () { location.hash = hrefParte(p); } }); }
    return el('div', { class: 'ls-troca' }, [
      seta('←', 'Parte anterior', i > 0 ? ps[i - 1] : null),
      el('select', { 'aria-label': 'Parte da lei', onchange: function (e) { location.hash = hrefParte(ps[Number(e.target.value)]); } }, ps.map(function (p, k) { return el('option', { value: String(k), text: nomeDaParte(p), selected: k === i }); }).concat(el('option', { value: '-1', text: 'Lei inteira', selected: i < 0 }))),
      seta('→', 'Próxima parte', ps[i + 1])
    ]);
  }
  function fimDaParte() {
    var ps = v.lei.partes, i = ps.indexOf(v.parte), prox = ps[i + 1], b = prox && LeiSecaPartes.bloco(v.lei, prox);
    return el('div', { class: 'ls-fim' }, [
      el('div', null, [el('strong', { text: 'Fim desta parte' }), prox ? el('div', { class: 'data-fraca', text: 'Próxima: ' + prox.nome + ', ' + LeiSecaPartes.rotulo(v.lei, LeiSecaPartes.artigos(v.lei, prox)).replace(/^Art/, 'art') }) : null]),
      prox ? el('a', { class: 'btn btn-primario', href: hrefParte(prox), text: 'Ir para ' + (b ? 'o ' + b.nome : 'a próxima parte') }) : el('a', { class: 'btn btn-secundario', href: '#/lei-seca/m/' + (Dados.disciplina(v.lei.disciplinaId) ? v.lei.disciplinaId : 'sem'), text: 'Voltar à matéria' })
    ]);
  }
  function emFrase(t) { return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; }
  function nomeDivisao(d) { return d.rotulo + (d.nome && !/^\(/.test(d.nome) ? ' · ' + d.nome : ''); }
  function numeros() {
    if (!v || !v.nums) return;
    var c = contar(v.qs);
    v.nums.innerHTML = '';
    [[UI.fmtNum(v.arts.length), v.arts.length === 1 ? 'artigo' : 'artigos'], [UI.fmtNum(c.feitas) + '/' + UI.fmtNum(v.qs.length), 'questões feitas'], [c.pct == null ? '—' : c.pct + '%', 'de acerto']].forEach(function (x) {
      v.nums.appendChild(el('div', null, [el('strong', { text: x[0] }), x[1]]));
    });
    var ex = excluidas().length;
    if (ex) v.nums.appendChild(el('button', { type: 'button', class: 'ls-excl-link', title: 'Ver e restaurar as questões excluídas', text: ex + (ex === 1 ? ' excluída' : ' excluídas'), onclick: restaurarQuestoes }));
  }

  function estrelas(n) {
    return el('span', { class: 'ls-est', title: NOMES_NIVEL[n], role: 'img', 'aria-label': NOMES_NIVEL[n] }, ['★★★'.slice(0, n), el('i', { text: '★★★'.slice(n) })]);
  }
  function desenharArtigo(a) {
    var q = v.qsArt[a.id].length, n = v.nivel[a.id], pct = q ? Math.round(q / v.total * 100) : 0;
    return el('section', { class: 'ls-artigo', id: 'ls-' + a.id }, [
      n ? el('div', { class: 'ls-imp' }, [estrelas(n), nQuestoes(q) + ' (' + (pct || 'menos de 1') + (v.parte ? '% desta parte)' : '% do total)')]) : null,
      a.rubrica ? el('div', { class: 'ls-rubrica', text: a.rubrica }) : null,
      el('div', null, a.partes.map(desenharParte)),
      comentario(a),
      q ? faixa(a) : null
    ]);
  }
  // O bloco do comentário é guardado: redesenhar a tela no meio da edição não perde o texto nem o desfazer.
  function comentario(a) {
    var x = v;
    return x.caixasCom[a.id] || (x.caixasCom[a.id] = LeiSecaComentarios.criar({ html: x.com[a.id], aoMudar: function (html) {
      x.com[a.id] = html;
      LeiSecaDados.salvarComentario(x.id, a.id, html, x.prog).catch(function (e) { UI.aviso('Não foi possível salvar o comentário: ' + e.message); });
    } }));
  }
  function gravarComentarios() { if (v) Object.keys(v.caixasCom).forEach(function (k) { v.caixasCom[k].gravarJa(); }); }
  window.addEventListener('pagehide', gravarComentarios);
  window.addEventListener('hashchange', gravarComentarios);
  function desenharParte(p) {
    var n = v.porParte[p.id] || 0, selo = el('span', { class: 'ls-n', title: n ? 'Cobrado em ' + nQuestoes(n) : null, text: n || '' });
    if (n) selo.style.background = 'rgba(240,150,60,' + Math.min(.85, .18 + n * .07) + ')';
    return el('div', { class: 'ls-parte ls-' + p.tipo, 'data-parte': p.id }, [
      el('div', null, [p.rubrica ? el('div', { class: 'ls-rubrica', text: p.rubrica }) : null, el('span', { class: 'ls-rot', text: p.rotulo }), pintar(el('span', { class: 'ls-tx', 'data-tx': p.id }))]), selo
    ]);
  }

  // ---------- Sumário ----------
  function desenharSumario() {
    v.sum.innerHTML = '';
    v.sum.appendChild(el('div', { class: 'ls-ordem' }, [['lei', 'Ordem da lei'], ['cob', 'Mais cobrados']].map(function (x) {
      return el('button', { type: 'button', class: v.ordem === x[0] ? 'ativo' : '', 'aria-pressed': String(v.ordem === x[0]), text: x[1], onclick: function () { v.ordem = x[0]; desenharSumario(); } });
    })));
    var ult = v.ordem === 'cob' ? null : [], lista = el('div', { class: 'ls-sum-lista' });
    function titulo(t) { lista.appendChild(el('div', { class: 'ls-sum-div', text: t })); }
    (v.ordem === 'cob' ? v.rank : v.arts).forEach(function (a) {
      var q = v.qsArt[a.id].length, n = v.nivel[a.id];
      if (v.ordem !== 'cob') ult = divisoesNovas(a, ult, titulo);
      else if (n !== ult) { titulo(NOMES_NIVEL[n] + 's'); ult = n; }
      lista.appendChild(el('button', { type: 'button', class: 'ls-sum-art' + (q ? '' : ' sem'), onclick: function () { irPara(a.id); } }, [el('span', { text: a.rotulo }), q ? estrelas(v.nivel[a.id]) : el('span'), el('span', { class: 'ls-sum-n', text: q || '' })]));
    });
    v.sum.appendChild(lista);
  }
  function irPara(artId, seco) {
    var n = document.getElementById('ls-' + artId);
    if (n) { n.scrollIntoView({ block: 'start', behavior: seco ? 'auto' : 'smooth' }); lembrarArtigo(artId); }
  }
  function lembrarArtigo(artId) {
    var a = v && v.lei.artigos.filter(function (x) { return x.id === artId; })[0];
    if (!a) return;
    // "p" guarda também onde parou em cada parte.
    var u = ultimos(), p = (u[v.id] && u[v.id].p) || {}, onde = { id: a.id, rotulo: a.rotulo };
    p[v.parteId || 'inteira'] = onde;
    u[v.id] = { id: a.id, rotulo: a.rotulo, parte: v.parteId, t: Date.now(), p: p };
    try { localStorage.setItem(CHAVE_ULTIMO, JSON.stringify(u)); } catch (e) { /* preferência */ }
  }
  // Onde a leitura está: o artigo que ocupa o alto da tela (lembrado para "Continuar no Art. N").
  var esperaRolagem = null;
  window.addEventListener('scroll', function () {
    if (!v || !v.folha || !v.folha.isConnected || esperaRolagem) return;
    esperaRolagem = setTimeout(function () {
      esperaRolagem = null;
      if (!v || !v.folha || !v.folha.isConnected) return;
      var as = v.folha.querySelectorAll('.ls-artigo'), atual = null;
      for (var i = 0; i < as.length; i++) { if (as[i].getBoundingClientRect().top > 240) break; atual = as[i]; }
      if (atual && window.scrollY > 200) lembrarArtigo(atual.id.slice(3));
    }, 600);
  }, { passive: true });

  // ---------- Questões do artigo ----------
  function faixa(a) {
    var fx = el('div', { class: 'ls-faixa' });
    fx.appendChild(v.abertos[a.id] ? caixaQuestoes(a, fx) : botaoQuestoes(a, fx));
    return fx;
  }
  function trocarFaixa(fx, novo) { fx.innerHTML = ''; fx.appendChild(novo); }
  function botaoQuestoes(a, fx) {
    var qs = v.qsArt[a.id], c = contar(qs);
    return el('button', { type: 'button', class: 'ls-abrir', onclick: function () { v.abertos[a.id] = true; trocarFaixa(fx, caixaQuestoes(a, fx)); } }, [
      (c.feitas === qs.length ? 'Ver as ' : c.feitas ? 'Continuar as ' : 'Responder ') + nQuestoes(qs.length) + (a.id === 'soltas' ? '' : ' do ' + a.rotulo),
      c.feitas ? el('span', { text: c.feitas + ' feitas, ' + c.pct + '% de acerto' }) : null
    ]);
  }
  function caixaQuestoes(a, fx) {
    var qs = v.qsArt[a.id], topo = el('div', { class: 'ls-q-topo' }), corpo = el('div');
    function fechar() {
      delete v.abertos[a.id]; trocarFaixa(fx, botaoQuestoes(a, fx));
      fx.scrollIntoView({ block: 'nearest' });
    }
    function refazer(lista) { limparRespostas(lista); itens(); }
    function cabeca() {
      var c = contar(qs);
      topo.innerHTML = '';
      topo.appendChild(el('strong', { text: 'Questões do ' + a.rotulo }));
      topo.appendChild(el('span', { text: c.feitas ? c.feitas + ' de ' + qs.length + ' feitas, ' + c.pct + '% de acerto' : nQuestoes(qs.length) }));
      topo.appendChild(el('span', { class: 'ls-q-acoes' }, [
        c.erradas ? mini('↺ Refazer as que errei (' + c.erradas + ')', function () { refazer(qs.filter(function (q) { var r = resposta(q); return r && r !== q.g; })); }) : null,
        c.feitas ? mini('↺ Refazer todas', function () { refazer(qs); }) : null,
        mini('Fechar', fechar)
      ]));
      numeros();
    }
    function itens() { corpo.innerHTML = ''; qs.forEach(function (q, i) { corpo.appendChild(item(q, i)); }); cabeca(); }
    function item(q, i) {
      var r = resposta(q), ok = r === q.g, erros = (v.prog.r[q.id] || {}).e || 0, n;
      function marcar(x) { if (resposta(q)) return; responder(q, x); n.replaceWith(item(q, i)); cabeca(); }
      n = el('div', { class: 'ls-q' }, [
        el('div', { class: 'ls-q-linha' }, [
          el('strong', { text: 'Questão ' + (i + 1) }), el('span', { text: q.banca }),
          erros && !(r && !ok && erros === 1) ? el('span', { class: 'ls-q-erros', text: 'já errou ' + erros + '×' }) : null,
          movida(q) ? el('span', { class: 'ls-q-movida', title: 'No arquivo: ' + (q.d || 'sem dispositivo'), text: 'movida por você' }) : null,
          el('span', { class: 'ls-q-acoes' }, [
            mini('Mover', function () { mover(q); }),
            mini('Excluir', function () { excluir(q); }),
            r ? mini('↺ Refazer', function () { limparRespostas([q]); n.replaceWith(item(q, i)); cabeca(); }) : null,
            q.link ? el('a', { class: 'ls-mini tec', href: q.link, target: '_blank', rel: 'noopener', text: 'Abrir no TEC ↗' }) : null
          ])
        ]),
        el('p', { class: 'ls-q-texto', text: q.e }),
        el('div', { class: 'ls-ce' }, [['C', 'Certo'], ['E', 'Errado']].map(function (x) {
          return el('button', { type: 'button', disabled: !!r, class: r ? (r === x[0] ? (ok ? 'ok' : 'no') : q.g === x[0] ? 'gab' : '') : '', text: (r === x[0] ? (ok ? '✓ ' : '✕ ') : '') + x[1], onclick: function () { marcar(x[0]); } });
        })),
        r ? el('div', { class: 'ls-res ' + (ok ? 'ok' : 'no') }, [
          el('div', { class: 'ls-res-topo' }, [el('strong', { text: (ok ? 'Você acertou' : 'Você errou') + ': o item está ' + (q.g === 'C' ? 'certo' : 'errado') }), linkDispositivo(q)]),
          q.j, q.al ? el('div', { class: 'ls-alerta', text: '⚠ ' + q.al }) : null
        ]) : null
      ]);
      return n;
    }
    itens();
    return el('div', { class: 'ls-caixa' }, [topo, corpo, el('div', { class: 'ls-q-pe' }, mini('Fechar as questões', fechar))]);
  }
  // Grava a escolha sobre a questão no andamento (m) e remonta a lei na tela, mantendo o que estava aberto.
  function mudarQuestao(q, o, texto) {
    var x = v;
    x.prog.m = x.prog.m || {};
    o.t = Date.now();
    x.prog.m[q.id] = o;
    LeiSecaDados.salvar(x.prog);
    var abertos = x.abertos, parteId = x.parteId, caixas = x.caixasCom;
    v = preparar(x.id, x.lei, x.prog, x.com);
    v.abertos = abertos; v.caixasCom = caixas; v.ordem = x.ordem; v.ferr = x.ferr; v.cor = x.cor;
    recortar(v, parteId);
    v.foiPara = x.foiPara;
    App.atualizar();
    if (texto) UI.aviso(texto);
  }
  // ---------- Excluir e restaurar questões ----------
  // A exclusão fica no andamento: vale em todos os aparelhos e continua depois de enviar um .md novo.
  function excluir(q) {
    UI.confirmar('Excluir esta questão? Ela some da lei, mas dá para restaurar depois em "excluídas", no topo da página.', function () {
      var m = (v.prog.m || {})[q.id] || {};
      mudarQuestao(q, { d: m.d || '', x: 1 }, 'Questão excluída');
    });
  }
  function excluidas() { return (v.lei.qs || []).filter(function (q) { return excluida(q); }); }
  function restaurarQuestoes() {
    var lista = el('div', { class: 'ls-excl-lista' }), janela;
    function montar() {
      var qs = excluidas();
      lista.innerHTML = '';
      if (!qs.length) { if (janela) janela.fechar(); return; }
      qs.forEach(function (q) {
        lista.appendChild(el('div', { class: 'ls-excl' }, [
          el('div', { class: 'ls-excl-txt' }, [el('strong', { text: dispositivo(q) || 'Sem dispositivo' }), ' ', q.e.length > 200 ? q.e.slice(0, 200) + '…' : q.e]),
          el('button', { type: 'button', class: 'btn btn-secundario btn-pequeno', text: 'Restaurar', onclick: function () { var m = v.prog.m[q.id] || {}; mudarQuestao(q, { d: m.d || '' }, 'Questão restaurada'); montar(); } })
        ]));
      });
    }
    montar();
    janela = UI.modal('Questões excluídas', [el('p', { class: 'data-fraca', text: 'Elas não aparecem na lei nem nas contagens. Restaure as que quiser de volta.' }), lista], [{ texto: 'Fechar', classe: 'btn-secundario' }]);
  }
  // ---------- Mover a questão para outro artigo ----------
  // A escolha fica no andamento (m), não no arquivo: vale em todos os aparelhos e continua depois de enviar um .md novo.
  function mover(q) {
    var x = v, atual = dispositivo(q), campo = el('input', { type: 'text', value: atual, placeholder: 'Ex.: Art. 4º, II', maxlength: 60 });
    var achado = el('div', { class: 'ls-mover-achado' }), alvo = null;
    function conferir() {
      var d = campo.value.trim(), id = d && LeiSecaLer.idDispositivo(d);
      alvo = id ? LeiSecaLer.parteDaQuestao({ d: d }, x.partes) : null;
      achado.innerHTML = ''; achado.className = 'ls-mover-achado' + (alvo ? '' : ' erro');
      if (!d) { achado.textContent = 'Escreva o artigo, como no arquivo: "Art. 5º", "Art. 5º, XI", "Art. 7º, § 1º".'; return; }
      if (!alvo) { achado.textContent = id ? 'Esse artigo não está nesta lei.' : 'Não entendi. Escreva como "Art. 5º, XI".'; return; }
      var p = x.partes[alvo], a = x.artDaParte[alvo];
      if (alvo !== id) achado.appendChild(el('div', { class: 'ls-mover-aviso', text: 'Não achei esse inciso ou parágrafo; a questão vai para o ' + (p.tipo === 'caput' ? a.rotulo : a.rotulo + ', ' + p.rotulo.replace(/\s*–$/, '')) + '.' }));
      achado.appendChild(el('div', null, [el('strong', { text: (p.tipo === 'caput' ? '' : a.rotulo + ', ') + p.rotulo.replace(/\s*–$/, '') + ' ' }), p.texto.length > 220 ? p.texto.slice(0, 220) + '…' : p.texto]));
      if (x.parte && LeiSecaPartes.artigos(x.lei, x.parte).indexOf(a) < 0) achado.appendChild(el('div', { class: 'ls-mover-aviso', text: 'Esse artigo não está nesta parte: a questão vai sair daqui.' }));
    }
    campo.addEventListener('input', conferir);
    function gravar(d, texto) { mudarQuestao(q, { d: d }, texto); }
    var botoes = [{ texto: 'Cancelar', classe: 'btn-secundario' }, { texto: 'Mover', classe: 'btn-primario', acao: function () {
      conferir();
      if (!alvo) return false;
      var d = campo.value.trim(), a = x.artDaParte[alvo];
      if (d === q.d) { if (movida(q)) gravar('', 'A questão voltou ao ' + a.rotulo); return; }
      if (d === atual) return;
      gravar(d, 'Questão movida para o ' + a.rotulo);
    } }];
    if (movida(q)) botoes.unshift({ texto: 'Voltar ao do arquivo', classe: 'btn-secundario btn-esquerda', acao: function () { gravar('', 'A questão voltou ao ' + (q.d || 'fim da lei')); } });
    UI.modal('Mover a questão', [
      el('p', { class: 'ls-mover-enunciado', text: q.e.length > 260 ? q.e.slice(0, 260) + '…' : q.e }),
      el('div', { class: 'data-fraca', text: 'No arquivo: ' + (q.d || 'sem dispositivo') + (movida(q) ? '. Agora: ' + atual + '.' : '.') }),
      UI.campo('Artigo certo', campo), achado
    ], botoes);
    conferir();
    campo.select();
  }  function mini(texto, f) { return el('button', { type: 'button', class: 'ls-mini', text: texto, onclick: f }); }
  // Só quando a questão cobra um inciso ou parágrafo: o caput está logo acima, não precisa repetir.
  function linkDispositivo(q) {
    var p = v.alvo[q.id];
    if (!p || v.partes[p].tipo === 'caput') return null;
    return el('button', { type: 'button', title: 'Mostrar na lei', text: dispositivo(q) + ' ↑', onclick: function () {
      v.folha.querySelectorAll('.ls-foco').forEach(function (n) { n.classList.remove('ls-foco'); });
      var n = v.folha.querySelector('[data-parte="' + p + '"]');
      if (n) { n.classList.add('ls-foco'); n.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    } });
  }

  // ---------- Destaques: marca-texto, negrito, cor da letra e maiúsculas ----------
  // O texto da lei nunca muda. Cada dispositivo guarda seus trechos: { i, f, g: cor do marca-texto, n: anotação,
  // b: negrito, c: 'v' (vermelho) | 'a' (azul), m: maiúsculas }, com o tamanho do texto (l) na hora da marcação.
  var CAMPOS = ['g', 'n', 'b', 'c', 'm'];
  function trechos(id) { var x = v.prog.d[id], t = v.partes[id].texto.length; return x && x.s ? x.s.filter(function (s) { return s.i < t; }) : []; }
  function porLetra(id) {
    var r = [], t = v.partes[id].texto.length, i;
    for (i = 0; i < t; i++) r.push({});
    trechos(id).forEach(function (s) { for (var k = s.i; k < Math.min(s.f, t); k++) CAMPOS.forEach(function (c) { if (s[c]) r[k][c] = s[c]; }); });
    return r;
  }
  function gravarLetras(id, l) {
    var s = [], i = 0, j;
    function igual(a, b) { return CAMPOS.every(function (c) { return a[c] === b[c]; }); }
    while (i < l.length) {
      j = i + 1; while (j < l.length && igual(l[i], l[j])) j++;
      if (CAMPOS.some(function (c) { return l[i][c]; })) s.push(Object.assign({ i: i, f: j }, l[i]));
      i = j;
    }
    v.prog.d[id] = { t: Date.now(), s: s };
    v.folha.querySelectorAll('[data-tx="' + id + '"]').forEach(pintar);
    LeiSecaDados.salvar(v.prog);
  }
  function corHex(nome) { var c = CORES.filter(function (x) { return x[0] === nome; })[0]; return (c || CORES[0])[1]; }
  // Texto do dispositivo em pedaços: os destaques e as citações a outros trechos da lei (sublinhadas, com balão).
  function pintar(tx) {
    var id = tx.getAttribute('data-tx'), t = v.partes[id].texto, ss = trechos(id), rs = remissoes(id), cortes = [0, t.length], grifo = null;
    ss.forEach(function (s) { cortes.push(s.i, Math.min(s.f, t.length)); });
    rs.forEach(function (r) { cortes.push(r.ini, r.fim); });
    cortes = cortes.filter(function (c, k) { return c <= t.length && cortes.indexOf(c) === k; }).sort(function (a, b) { return a - b; });
    tx.textContent = '';
    for (var k = 0; k < cortes.length - 1; k++) {
      var a = cortes[k], b = cortes[k + 1];
      var s = ss.filter(function (x) { return x.i <= a && x.f > a; })[0] || {}, r = rs.filter(function (x) { return x.ini <= a && x.fim > a; })[0];
      var classes = [s.b ? 'ls-b' : '', s.c ? 'ls-c' + s.c : '', s.m ? 'ls-m' : '', r ? 'ls-rem' : ''].filter(Boolean).join(' ');
      var no = classes ? el('span', { class: classes, text: t.slice(a, b) }) : document.createTextNode(t.slice(a, b));
      if (r) no.setAttribute('data-rem', String(rs.indexOf(r)));
      if (s.g) { // trechos vizinhos da mesma cor formam uma faixa só
        if (!grifo || grifo.g !== s.g || grifo.n !== s.n) { grifo = { g: s.g, n: s.n, no: el('span', { class: 'ls-g', style: { background: corHex(s.g) }, title: s.n || null, 'data-nota': s.n || null, 'data-de': String(a) }) }; tx.appendChild(grifo.no); }
        grifo.no.appendChild(no); grifo.no.setAttribute('data-ate', b);
      } else { grifo = null; tx.appendChild(no); }
    }
    return tx;
  }

  // ---------- Citações a outros trechos da mesma lei ----------
  function remissoes(id) {
    v.rems = v.rems || {};
    if (v.rems[id]) return v.rems[id];
    var p = v.partes[id], a = v.artDaParte[id], par = null, x = p;
    while (x && x.pai) { if (x.tipo === 'par') { par = x.id; break; } x = v.partes[x.pai]; }
    if (!par && p.tipo === 'par') par = p.id;
    return (v.rems[id] = LeiSecaLer.remissoes(p.texto, { art: a.id, par: par, parte: id }, function (alvo) { return !!v.partes[alvo]; }));
  }
  // "Art. 4º, § 1º, II" a partir do id.
  function nomeCompleto(id) {
    var r = [], x = v.partes[id];
    while (x && x.tipo !== 'caput') { r.unshift(x.rotulo.replace(/\s*–$/, '')); x = v.partes[x.pai]; }
    return [v.artDaParte[id].rotulo].concat(r).join(', ');
  }
  function linhaCitada(p, fraca) {
    return el('div', { class: 'ls-cit-linha ls-cit-' + p.tipo + (fraca ? ' fraca' : '') }, [el('b', { text: p.tipo === 'caput' ? '' : p.rotulo.replace(/\s*–$/, '') + ' ' }), p.texto]);
  }
  var balaoRem = null, esperaRem = null;
  function fecharRem() { clearTimeout(esperaRem); if (balaoRem) { balaoRem.remove(); balaoRem = null; } }
  function abrirRem(n) {
    var tx = n.closest('.ls-tx'), r = tx && remissoes(tx.getAttribute('data-tx'))[Number(n.getAttribute('data-rem'))];
    if (!r) return;
    fecharRem();
    var corpo = [];
    r.alvos.slice(0, 8).forEach(function (alvo) {
      var p = v.partes[alvo], a = v.artDaParte[alvo], itens = [];
      if (p.tipo === 'caput') { // o artigo inteiro (os mais longos, só o começo)
        a.partes.slice(0, 12).forEach(function (q) { itens.push(linhaCitada(q)); });
        if (a.partes.length > 12) itens.push(el('div', { class: 'ls-cit-mais', text: '… e mais ' + (a.partes.length - 12) + ' dispositivos' }));
      } else {
        var pai = v.partes[p.pai];
        if (pai && /:\s*$/.test(pai.texto)) itens.push(linhaCitada(pai, true)); // a frase que introduz o inciso
        itens.push(linhaCitada(p));
      }
      corpo.push(el('div', { class: 'ls-cit' }, [
        el('div', { class: 'ls-cit-topo' }, [el('strong', { text: nomeCompleto(alvo) }), el('button', { type: 'button', class: 'ls-cit-ir', text: 'Ir para o trecho', onclick: function () { fecharRem(); irParaTrecho(alvo); } })]),
        el('div', null, itens)
      ]));
    });
    if (r.alvos.length > 8) corpo.push(el('div', { class: 'ls-cit-mais', text: '… e mais ' + (r.alvos.length - 8) }));
    balaoRem = el('div', { class: 'ls-rem-balao', role: 'tooltip', onmouseenter: function () { clearTimeout(esperaRem); }, onmouseleave: function () { esperaRem = setTimeout(fecharRem, 250); } }, corpo);
    document.body.appendChild(balaoRem);
    var rc = n.getBoundingClientRect(), w = balaoRem.offsetWidth, h = balaoRem.offsetHeight;
    balaoRem.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, rc.left + rc.width / 2 - w / 2)) + 'px';
    balaoRem.style.top = (rc.bottom + 8 + h > window.innerHeight && rc.top - 8 - h > 60 ? rc.top - 8 - h : rc.bottom + 8) + 'px';
  }
  // Na tela, rola até o trecho e marca; fora da parte aberta, abre a lei inteira nele.
  function irParaTrecho(id) {
    var n = v.folha.querySelector('[data-parte="' + id + '"]');
    if (!n) { location.hash = '#/lei-seca/' + v.id + '/' + v.artDaParte[id].id; return; }
    v.folha.querySelectorAll('.ls-foco').forEach(function (x) { x.classList.remove('ls-foco'); });
    n.classList.add('ls-foco'); n.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  document.addEventListener('mouseover', function (e) {
    if (!aberta() || toque || !e.target.closest) return;
    var n = e.target.closest('.ls-rem');
    if (n && v.folha.contains(n)) { clearTimeout(esperaRem); esperaRem = setTimeout(function () { if (n.isConnected) abrirRem(n); }, 300); }
  });
  document.addEventListener('mouseout', function (e) {
    if (!e.target.closest || !e.target.closest('.ls-rem')) return;
    clearTimeout(esperaRem);
    if (balaoRem) esperaRem = setTimeout(fecharRem, 250);
  });
  window.addEventListener('scroll', function () { if (balaoRem && !balaoRem.matches(':hover')) fecharRem(); }, { passive: true });
  window.addEventListener('hashchange', fecharRem);
  // Trechos da lei dentro da seleção (que pode atravessar vários dispositivos).
  function selecao() {
    var s = window.getSelection(), r = [];
    if (!v || !v.folha || !v.folha.isConnected || !s.rangeCount || s.isCollapsed) return r;
    var g = s.getRangeAt(0);
    v.folha.querySelectorAll('.ls-tx').forEach(function (tx) {
      if (!g.intersectsNode(tx)) return;
      var t = tx.textContent, i = 0, f = t.length, a = document.createRange();
      if (tx.contains(g.startContainer)) { a.selectNodeContents(tx); a.setEnd(g.startContainer, g.startOffset); i = a.toString().length; }
      if (tx.contains(g.endContainer)) { a.selectNodeContents(tx); a.setEnd(g.endContainer, g.endOffset); f = a.toString().length; }
      while (i < f && /\s/.test(t[i])) i++;
      while (f > i && /\s/.test(t[f - 1])) f--;
      if (f > i) r.push({ id: tx.getAttribute('data-tx'), i: i, f: f });
    });
    return r;
  }
  var OPS = { g: ['g'], b: ['b', 1], cv: ['c', 'v'], ca: ['c', 'a'], m: ['m', 1], limpar: [] };
  // Aplica um ou mais efeitos de uma vez (ops: ['cv', 'b', 'm']...). manter: a seleção continua, para somar outro efeito.
  function aplicar(ops, manter) {
    if (typeof ops === 'string') ops = [ops];
    var sel = selecao();
    if (!sel.length || !ops.length) return false;
    var limpar = ops.indexOf('limpar') >= 0;
    // Aplicar de novo os mesmos destaques no mesmo trecho tira (o marca-texto só troca a cor; sai pelo balão ou em Limpar).
    var marcas = ops.filter(function (op) { return op !== 'g' && op !== 'limpar'; });
    var tirar = !limpar && marcas.length && sel.every(function (s) { return porLetra(s.id).slice(s.i, s.f).every(function (x) { return marcas.every(function (op) { return x[OPS[op][0]] === OPS[op][1]; }); }); });
    sel.forEach(function (s) {
      var l = porLetra(s.id);
      for (var k = s.i; k < s.f; k++) {
        if (limpar) { l[k] = {}; continue; }
        ops.forEach(function (op) {
          var campo = OPS[op][0];
          if (op === 'g') l[k].g = v.cor;
          else if (tirar) delete l[k][campo];
          else l[k][campo] = OPS[op][1];
        });
      }
      gravarLetras(s.id, l);
    });
    window.getSelection().removeAllRanges();
    if (manter) selecionarDeNovo(sel);
    return true;
  }
  // Depois de redesenhar o texto, volta a selecionar o mesmo trecho.
  function selecionarDeNovo(sel) {
    function ponto(id, pos) {
      var tx = v.folha.querySelector('[data-tx="' + id + '"]'); if (!tx) return null;
      var w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT), n, p = 0, ult = null;
      while ((n = w.nextNode())) { if (pos <= p + n.length) return [n, pos - p]; p += n.length; ult = n; }
      return ult ? [ult, ult.length] : null;
    }
    var a = ponto(sel[0].id, sel[0].i), b = ponto(sel[sel.length - 1].id, sel[sel.length - 1].f);
    if (!a || !b) return;
    var r = document.createRange(); r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]);
    v.selFeita = sel.map(function (s) { return s.id + ':' + s.i + '-' + s.f; }).join(',');
    window.getSelection().addRange(r);
  }
  // Ferramentas ligadas para ir arrastando (podem ser várias: vermelho + negrito + maiúsculas).
  function ligadas() { return Object.keys(v.ferr || {}).filter(function (k) { return v.ferr[k]; }); }
  function aplicarLigadas() {
    var ops = ligadas(), sel = selecao();
    if (!ops.length || !sel.length) return;
    if (v.selFeita && v.selFeita === sel.map(function (s) { return s.id + ':' + s.i + '-' + s.f; }).join(',')) return; // a seleção que o próprio botão refez
    v.selFeita = '';
    aplicar(ops);
  }
  function ligar(op) {
    var f = v.ferr && typeof v.ferr === 'object' ? v.ferr : {};
    if (f[op]) delete f[op];
    else {
      if (op === 'limpar') f = {};
      else delete f.limpar;
      if (op === 'cv') delete f.ca;
      if (op === 'ca') delete f.cv;
      f[op] = 1;
    }
    v.ferr = f;
  }
  // Com um trecho selecionado, aplica (e o trecho continua selecionado para somar outro efeito);
  // sem seleção, liga ou desliga a ferramenta: dá para ligar várias e arrastar aplicando todas juntas.
  function usar(op) { if (!aplicar(op, true)) ligar(op); mostrarFerramenta(); }
  function usarCor(nome) {
    v.cor = nome;
    try { localStorage.setItem(CHAVE_COR, nome); } catch (e) { /* preferência */ }
    if (!aplicar('g', true)) { ligar('g'); if (!v.ferr.g) v.ferr.g = 1; }
    mostrarFerramenta();
  }
  function mostrarFerramenta() {
    if (!v || !v.bts) return;
    var ops = ligadas();
    Object.keys(v.bts).forEach(function (k) { var on = ops.indexOf(k) >= 0; v.bts[k].classList.toggle('ativo', on); v.bts[k].setAttribute('aria-pressed', String(on)); });
    v.bola.style.background = corHex(v.cor);
    v.dicaBarra.textContent = ops.length ? 'Arraste sobre a lei para aplicar' + (ops.length > 1 ? ' os ' + ops.length + ' efeitos juntos' : '') + '. Esc desliga.' : 'Selecione um trecho e clique em um ou mais efeitos.';
    v.col.classList.toggle('ls-ferr', !!ops.length);
  }
  function barraDestaques() {
    v.bts = {};
    function naoTirarSelecao(e) { e.preventDefault(); }
    function bt(op, titulo, filho) { return (v.bts[op] = el('button', { type: 'button', class: 'rb', title: titulo, 'aria-label': titulo, onmousedown: naoTirarSelecao, onclick: function () { usar(op); } }, filho)); }
    v.bola = el('button', { type: 'button', class: 'rb-bola-cor', title: 'Cor do marca-texto (teclas 1 a 5)', 'aria-label': 'Cor do marca-texto', onmousedown: naoTirarSelecao, onclick: function () {
      var r = v.bola.getBoundingClientRect();
      flutuar(el('div', { class: 'leitor-flutuante leitor-cores' }, bolinhas(v.cor, function (c) { fecharFlutuante(); usarCor(c); })), r.left + 11, r.bottom - 8);
    } });
    v.dicaBarra = el('span', { class: 'ls-barra-dica' });
    var ir = el('select', { class: 'ls-ir', 'aria-label': 'Ir para o artigo', onchange: function () { if (ir.value) irPara(ir.value); ir.value = ''; } }, [el('option', { value: '', text: 'Artigo…' })].concat(v.arts.map(function (a) { var n = v.nivel[a.id]; return el('option', { value: a.id, text: a.rotulo + (n ? ' ' + '★★★'.slice(0, n) : '') }); })));
    return el('div', { class: 'ls-barra' }, [
      bt('g', 'Marca-texto (teclas 1 a 5 trocam a cor)', [UI.icone('grifo'), el('span', { class: 'ls-bt-nome', text: 'Marca-texto' })]), v.bola, el('span', { class: 'ls-sep' }),
      bt('b', 'Negrito (Ctrl+B)', el('b', { text: 'N' })), bt('cv', 'Letra vermelha', el('span', { class: 'ls-a ls-cv', text: 'A' })), bt('ca', 'Letra azul', el('span', { class: 'ls-a ls-ca', text: 'A' })), bt('m', 'Maiúsculas', el('span', { class: 'ls-a-m', text: 'AA' })), el('span', { class: 'ls-sep' }),
      bt('limpar', 'Tirar os destaques do trecho', el('span', { class: 'ls-bt-limpar', text: 'Limpar' })), v.dicaBarra, ir
    ]);
  }

  // ---------- Flutuantes: cores e balão do grifo ----------
  var flutuante = null;
  function fecharFlutuante() { if (flutuante) { flutuante.remove(); flutuante = null; } }
  function flutuar(no, x, y) {
    fecharFlutuante(); flutuante = no; document.body.appendChild(no);
    no.style.left = Math.max(8, Math.min(window.innerWidth - no.offsetWidth - 8, x - no.offsetWidth / 2)) + 'px';
    no.style.top = (y + 14 + no.offsetHeight > window.innerHeight ? Math.max(8, y - no.offsetHeight - 14) : y + 14) + 'px';
  }
  function bolinhas(atual, f) {
    return CORES.map(function (c, i) { return el('button', { type: 'button', class: 'leitor-cor' + (c[0] === atual ? ' ativa' : ''), title: (NOMES_COR[c[0]] || c[0]) + ' (' + (i + 1) + ')', style: { background: c[1] }, onmousedown: function (e) { e.preventDefault(); }, onclick: function () { f(c[0]); } }); });
  }
  function abrirBalao(g, x, y) {
    var id = g.closest('.ls-tx').getAttribute('data-tx'), de = Number(g.getAttribute('data-de')), ate = Number(g.getAttribute('data-ate')), atual = porLetra(id)[de] || {};
    function mudar(f) { var l = porLetra(id); for (var k = de; k < ate; k++) f(l[k]); gravarLetras(id, l); fecharFlutuante(); }
    var nota = el('textarea', { rows: 3, value: atual.n || '', placeholder: 'Anotação sobre o trecho (opcional)' }), t = g.textContent;
    function comNota(o) { var n = nota.value.trim(); if (n) o.n = n; else delete o.n; }
    flutuar(el('div', { class: 'leitor-flutuante leitor-balao' }, [
      el('div', { class: 'leitor-balao-trecho', text: '“' + (t.length > 160 ? t.slice(0, 160) + '…' : t) + '”' }),
      el('div', { class: 'leitor-cores-linha' }, bolinhas(atual.g, function (c) { mudar(function (o) { o.g = c; comNota(o); }); })),
      nota,
      el('div', { class: 'leitor-balao-acoes' }, [
        el('button', { type: 'button', class: 'link link-perigo', text: 'Excluir', onclick: function () { mudar(function (o) { delete o.g; delete o.n; }); } }),
        el('button', { type: 'button', class: 'btn btn-primario', text: 'OK', onclick: function () { mudar(comNota); } })
      ])
    ]), x, y);
  }

  // ---------- Eventos (uma vez) ----------
  function aberta() { return !!(v && v.folha && v.folha.isConnected); }
  var toque = false, esperaToque = null;
  document.addEventListener('pointerdown', function (e) { toque = e.pointerType === 'touch'; }, true);
  document.addEventListener('mouseup', function (e) { if (aberta() && ligadas().length && !toque && !(e.target.closest && e.target.closest('.ls-barra, .leitor-flutuante'))) setTimeout(function () { if (aberta()) aplicarLigadas(); }, 0); });
  // No celular, a seleção é ajustada pelas alças: aplica quando ela para de mudar.
  document.addEventListener('selectionchange', function () {
    if (!toque || !aberta() || !ligadas().length) return;
    clearTimeout(esperaToque); esperaToque = setTimeout(function () { if (aberta()) aplicarLigadas(); }, 900);
  });
  document.addEventListener('mousedown', function (e) { if (flutuante && !flutuante.contains(e.target)) fecharFlutuante(); });
  document.addEventListener('click', function (e) {
    if (!aberta() || !e.target.closest) return;
    var rem = e.target.closest('.ls-rem');
    if (rem && v.folha.contains(rem) && window.getSelection().isCollapsed && (toque || !e.target.closest('.ls-g'))) { abrirRem(rem); return; }
    if (balaoRem && !balaoRem.contains(e.target)) fecharRem();
    var g = e.target.closest('.ls-g');
    if (g && v.folha.contains(g) && window.getSelection().isCollapsed) abrirBalao(g, e.clientX, e.clientY);
  });
  document.addEventListener('keydown', function (e) {
    if (!aberta() || document.querySelector('.modal-fundo') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '') || e.target.isContentEditable) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'b') { if (aplicar('b', true)) e.preventDefault(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { fecharFlutuante(); v.ferr = {}; mostrarFerramenta(); }
    else if (/^[1-5]$/.test(e.key)) { e.preventDefault(); usarCor(CORES[Number(e.key) - 1][0]); }
  });

  // ---------- Tempo de estudo ----------
  // Conta só com a lei na tela e com movimento nos últimos 3 minutos. Ao sair, oferece lançar (2 min ou mais).
  var tempo = { id: null, seg: 0, mexeu: 0 };
  ['pointerdown', 'pointermove', 'keydown', 'scroll'].forEach(function (n) { window.addEventListener(n, function () { tempo.mexeu = Date.now(); }, { passive: true }); });
  setInterval(function () {
    if (!aberta() || document.visibilityState !== 'visible' || Date.now() - tempo.mexeu > 180000) return;
    if (tempo.id !== v.id) tempo = { id: v.id, seg: 0, mexeu: tempo.mexeu, lei: v.lei, nomes: {} };
    tempo.lei = v.lei;
    tempo.nomes[v.parte ? v.parte.nome : ''] = true;
    tempo.seg += 5;
  }, 5000);
  window.addEventListener('hashchange', function () {
    fecharFlutuante();
    if (!tempo.id || location.hash.indexOf('#/lei-seca/' + tempo.id) === 0) return;
    var t = tempo; tempo = { id: null, seg: 0, mexeu: t.mexeu };
    var d = t.lei && Dados.disciplina(t.lei.disciplinaId), min = Math.round(t.seg / 60), ps = Object.keys(t.nomes || {}), oQue = t.lei && t.lei.nome + (ps.length === 1 && ps[0] ? ' (' + ps[0] + ')' : '');
    // Com o cronômetro ligado, o tempo já está sendo contado por ele.
    if (t.seg < 120 || !d || Sessao.cronometroAtivo()) return;
    setTimeout(function () {
      UI.modal('Lançar o tempo de Lei Seca?', [el('p', { text: 'Você estudou ' + oQue + ' por ' + min + ' min. Quer lançar esse tempo em ' + d.nome + '?' })], [
        { texto: 'Agora não', classe: 'btn-secundario' },
        { texto: 'Lançar ' + min + ' min', classe: 'btn-primario', acao: function () {
          Dados.criarSessao({ data: UI.hoje(), disciplinaId: d.id, tipo: 'teoria', segundos: min * 60, lei: oQue });
          App.atualizar();
          UI.aviso('Estudo lançado');
        } }
      ], { icone: 'balanca' });
    }, 50);
  });

  return { render: render };
})();
