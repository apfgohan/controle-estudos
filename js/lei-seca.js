// Aba "Lei Seca": a lei limpa, em texto corrido, com as questões Certo/Errado de cada artigo logo abaixo dele.
//   #/lei-seca           → leis importadas
//   #/lei-seca/ID        → a lei (sumário à esquerda, barra de destaques e o texto)
//   #/lei-seca/ID/art-11 → a lei, já no artigo
// Importância do artigo (1 a 3 estrelas): pelo peso acumulado das questões, do artigo mais cobrado para o menos.
// O acerto daqui fica separado do acerto do TEC (não mexe nos pontos fracos); o tempo pode ser lançado como teoria.
var LeiSeca = (function () {
  var el = UI.el;
  var NOMES_NIVEL = { 3: 'Muito cobrado', 2: 'Cobrado', 1: 'Pouco cobrado' };
  var CHAVE_ULTIMO = 'controle-estudos.lei-ultimo-artigo', CHAVE_COR = 'controle-estudos.lei-marca-cor';
  var CORES = Leitor.CORES, NOMES_COR = { amarelo: 'Amarelo', verde: 'Verde', azul: 'Azul', vermelho: 'Vermelho', lilas: 'Lilás' };
  var v = null; // lei aberta: { id, lei, prog, partes, artDaParte, qsArt, porParte, nivel, rank, soltas, abertos, ordem, ferr, ... }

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

  // ---------- Entrada da aba: as leis ----------
  function render(raiz, partes) {
    if (partes[0]) return renderLei(raiz, partes[0], partes[1]);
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
      caixa.appendChild(el('div', { class: 'ls-leis' }, leis.map(linhaLei)));
    }).catch(function (e) { caixa.innerHTML = ''; caixa.appendChild(el('p', { class: 'erro-form', text: 'Não foi possível abrir as leis: ' + e.message })); });
  }
  function ultimos() { try { return JSON.parse(localStorage.getItem(CHAVE_ULTIMO) || '{}') || {}; } catch (e) { return {}; } }
  function linhaLei(l) {
    var d = Dados.disciplina(l.disciplinaId), c = l.qs && l.prog ? contar(l.qs, l.prog) : null, ult = ultimos()[l.id];
    return el('div', { class: 'ls-lei', style: { borderLeftColor: d ? d.cor : 'var(--borda-forte)' } }, [
      el('div', { class: 'ls-lei-nome' }, [el('a', { href: '#/lei-seca/' + l.id, text: l.nome }), el('span', { class: 'data-fraca', text: [d ? d.nome : 'Sem matéria', plural(l.artigos, 'artigo', 'artigos')].join(' · ') })]),
      el('div', { class: 'ls-lei-num' }, [el('strong', { text: (c ? UI.fmtNum(c.feitas) : '0') + ' de ' + UI.fmtNum(l.questoes) }), ' questões feitas']),
      el('div', { class: 'ls-lei-num' }, [el('strong', { text: c && c.feitas ? c.pct + '%' : '—' }), ' de acerto']),
      el('div', { class: 'par-botoes' }, [
        el('button', { type: 'button', class: 'par-editar', title: 'Editar, atualizar ou excluir ' + l.nome, onclick: function () { LeiSecaDados.carregar(l.id).then(function (x) { if (x.lei) abrirImportar(x.lei); }); } }, UI.icone('engrenagem')),
        el('a', { class: 'par-abrir', href: '#/lei-seca/' + l.id + (ult ? '/' + ult.id : '') }, ult ? 'Continuar no ' + ult.rotulo : 'Começar')
      ])
    ]);
  }

  // ---------- Adicionar ou atualizar ----------
  function abrirImportar(rec) {
    var leiLida = null, qsLidas = null;
    var nome = el('input', { type: 'text', value: rec ? rec.nome : '', placeholder: 'Ex.: LGPD', maxlength: 80 });
    var disc = el('select', null, [el('option', { value: '', text: 'Nenhuma' })].concat(Dados.disciplinas().map(function (d) { return el('option', { value: d.id, text: d.nome, selected: !!rec && rec.disciplinaId === d.id }); })));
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
      var novo = { id: rec ? rec.id : LeiSecaDados.novoId(), v: 2, nome: nome.value.trim(), ementa: leiLida ? leiLida.nome : base.ementa || '', disciplinaId: disc.value, divisoes: base.divisoes, artigos: base.artigos, qs: questoesFinais(), criadaEm: rec ? rec.criadaEm : Date.now() };
      LeiSecaDados.salvar(novo).then(function () {
        v = null;
        UI.aviso(rec ? 'Lei atualizada' : 'Lei adicionada');
        if (rec) App.atualizar(); else location.hash = '#/lei-seca/' + novo.id;
      }).catch(function (e) { alert('Não foi possível guardar a lei: ' + e.message); });
    }
    var botoes = [{ texto: 'Cancelar', classe: 'btn-secundario' }, { texto: rec ? 'Salvar' : 'Adicionar', classe: 'btn-primario', acao: salvar }];
    if (rec) botoes.unshift({ texto: 'Excluir', classe: 'btn-perigo btn-esquerda', acao: function () {
      setTimeout(function () {
        UI.confirmar('Excluir "' + rec.nome + '" com as questões, as respostas e os destaques? Não dá para desfazer.', function () {
          LeiSecaDados.apagar(rec.id).then(function () { v = null; UI.aviso('Lei excluída'); if (location.hash === '#/lei-seca') App.atualizar(); else location.hash = '#/lei-seca'; });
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
    var x = { id: id, lei: lei, prog: prog, com: com || {}, caixasCom: {}, partes: {}, artDaParte: {}, qsArt: {}, porParte: {}, nivel: {}, soltas: [], abertos: {}, ordem: 'lei', ferr: '', cor: CORES[0][0] };
    try { var c = localStorage.getItem(CHAVE_COR); if (CORES.some(function (k) { return k[0] === c; })) x.cor = c; } catch (e) { /* preferência */ }
    lei.artigos.forEach(function (a) { x.qsArt[a.id] = []; a.partes.forEach(function (p) { x.partes[p.id] = p; x.artDaParte[p.id] = a; }); });
    x.alvo = {};
    lei.qs.forEach(function (q) {
      var p = LeiSecaLer.parteDaQuestao(q, x.partes);
      if (!p) { x.soltas.push(q); return; }
      x.alvo[q.id] = p;
      x.porParte[p] = (x.porParte[p] || 0) + 1;
      x.qsArt[x.artDaParte[p].id].push(q);
    });
    // Quem soma a primeira metade das questões tem 3 estrelas; até 80%, 2; o restante, 1. Empatados ficam juntos.
    x.rank = lei.artigos.filter(function (a) { return x.qsArt[a.id].length; }).sort(function (a, b) { return x.qsArt[b.id].length - x.qsArt[a.id].length; });
    x.total = lei.qs.length - x.soltas.length;
    var soma = 0, antQ = -1, antN = 0;
    x.rank.forEach(function (a) {
      var n = x.qsArt[a.id].length;
      antN = n === antQ ? antN : soma < x.total * .5 ? 3 : soma < x.total * .8 ? 2 : 1;
      x.nivel[a.id] = antN; soma += n; antQ = n;
    });
    return x;
  }

  function renderLei(raiz, id, artId) {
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
    v.nums = el('div', { class: 'ls-nums' });
    v.folha = el('div', { class: 'ls-folha' });
    v.sum = el('nav', { class: 'ls-sum', 'aria-label': 'Artigos' });
    raiz.appendChild(el('div', { class: 'pagina-topo ls-cab' }, [
      el('div', null, [
        el('a', { class: 'ls-voltar', href: '#/lei-seca', text: '← Lei Seca' }),
        el('h1', { class: 'pagina-titulo', text: v.lei.nome }),
        v.lei.ementa && v.lei.ementa !== v.lei.nome ? el('div', { class: 'pagina-subtitulo', text: emFrase(v.lei.ementa) }) : null
      ]),
      el('div', { class: 'pagina-acoes' }, [v.nums, UI.botaoEngrenagem(function () { abrirImportar(v.lei); }, 'Editar ou atualizar a lei')])
    ]));
    raiz.appendChild(el('div', { class: 'ls-grade' }, [v.sum, v.col = el('div', { class: 'ls-col' }, [barraDestaques(), v.folha])]));
    desenharSumario();
    var ant = null;
    v.lei.artigos.forEach(function (a) {
      var d = v.lei.divisoes[a.divisao];
      if (d && a.divisao !== ant) v.folha.appendChild(el('div', { class: 'ls-divisao', text: nomeDivisao(d) }));
      ant = a.divisao;
      v.folha.appendChild(desenharArtigo(a));
    });
    if (v.soltas.length) {
      var s = { id: 'soltas', rotulo: 'fim da lei' }; v.qsArt.soltas = v.soltas;
      v.folha.appendChild(el('div', { class: 'ls-divisao', text: 'Questões sem artigo nesta lei' }));
      v.folha.appendChild(faixa(s));
    }
    numeros();
    mostrarFerramenta();
    if (artId && v.foiPara !== artId) { v.foiPara = artId; setTimeout(function () { irPara(artId, true); }, 0); }
  }
  function emFrase(t) { return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; }
  function nomeDivisao(d) { return d.rotulo + (d.nome && !/^\(/.test(d.nome) ? ' · ' + d.nome : ''); }
  function numeros() {
    if (!v || !v.nums) return;
    var c = contar(v.lei.qs);
    v.nums.innerHTML = '';
    [[UI.fmtNum(v.lei.artigos.length), 'artigos'], [UI.fmtNum(c.feitas) + '/' + UI.fmtNum(v.lei.qs.length), 'questões feitas'], [c.pct == null ? '—' : c.pct + '%', 'de acerto']].forEach(function (x) {
      v.nums.appendChild(el('div', null, [el('strong', { text: x[0] }), x[1]]));
    });
  }

  function estrelas(n) {
    return el('span', { class: 'ls-est', title: NOMES_NIVEL[n], role: 'img', 'aria-label': NOMES_NIVEL[n] }, ['★★★'.slice(0, n), el('i', { text: '★★★'.slice(n) })]);
  }
  function desenharArtigo(a) {
    var q = v.qsArt[a.id].length, n = v.nivel[a.id], pct = q ? Math.round(q / v.total * 100) : 0;
    return el('section', { class: 'ls-artigo', id: 'ls-' + a.id }, [
      n ? el('div', { class: 'ls-imp' }, [estrelas(n), nQuestoes(q) + ' (' + (pct || 'menos de 1') + '% do total)']) : null,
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
    var ult = null, lista = el('div', { class: 'ls-sum-lista' });
    (v.ordem === 'cob' ? v.rank : v.lei.artigos).forEach(function (a) {
      var d = v.lei.divisoes[a.divisao], t = v.ordem === 'cob' ? NOMES_NIVEL[v.nivel[a.id]] + 's' : d ? nomeDivisao(d) : '', q = v.qsArt[a.id].length;
      if (t && t !== ult) lista.appendChild(el('div', { class: 'ls-sum-div', text: t }));
      ult = t;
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
    var u = ultimos(); u[v.id] = { id: a.id, rotulo: a.rotulo };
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
          el('span', { class: 'ls-q-acoes' }, [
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
  function mini(texto, f) { return el('button', { type: 'button', class: 'ls-mini', text: texto, onclick: f }); }
  // Só quando a questão cobra um inciso ou parágrafo: o caput está logo acima, não precisa repetir.
  function linkDispositivo(q) {
    var p = v.alvo[q.id];
    if (!p || v.partes[p].tipo === 'caput') return null;
    return el('button', { type: 'button', title: 'Mostrar na lei', text: q.d + ' ↑', onclick: function () {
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
  function pintar(tx) {
    var id = tx.getAttribute('data-tx'), t = v.partes[id].texto, pos = 0, grifo = null;
    tx.textContent = '';
    trechos(id).forEach(function (s) {
      var fim = Math.min(s.f, t.length), classes = [s.b ? 'ls-b' : '', s.c ? 'ls-c' + s.c : '', s.m ? 'ls-m' : ''].filter(Boolean).join(' ');
      if (s.i > pos) { tx.appendChild(document.createTextNode(t.slice(pos, s.i))); grifo = null; }
      var no = classes ? el('span', { class: classes, text: t.slice(s.i, fim) }) : document.createTextNode(t.slice(s.i, fim));
      if (s.g) { // trechos vizinhos da mesma cor formam uma faixa só
        if (!grifo || grifo.g !== s.g || grifo.n !== s.n) { grifo = { g: s.g, n: s.n, no: el('span', { class: 'ls-g', style: { background: corHex(s.g) }, title: s.n || null, 'data-nota': s.n || null, 'data-de': String(s.i) }) }; tx.appendChild(grifo.no); }
        grifo.no.appendChild(no); grifo.no.setAttribute('data-ate', fim);
      } else { grifo = null; tx.appendChild(no); }
      pos = fim;
    });
    tx.appendChild(document.createTextNode(t.slice(pos)));
    return tx;
  }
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
  function aplicar(op) {
    var sel = selecao();
    if (!sel.length) return false;
    var campo = OPS[op][0], valor = op === 'g' ? v.cor : OPS[op][1];
    // Aplicar de novo o mesmo destaque no mesmo trecho tira (o marca-texto só troca a cor; sai pelo balão ou em Limpar).
    var tirar = op !== 'g' && op !== 'limpar' && sel.every(function (s) { return porLetra(s.id).slice(s.i, s.f).every(function (x) { return x[campo] === valor; }); });
    sel.forEach(function (s) {
      var l = porLetra(s.id);
      for (var k = s.i; k < s.f; k++) {
        if (op === 'limpar') l[k] = {};
        else if (tirar) delete l[k][campo];
        else l[k][campo] = valor;
      }
      gravarLetras(s.id, l);
    });
    window.getSelection().removeAllRanges();
    return true;
  }
  // Com um trecho selecionado, aplica; sem seleção, liga (ou desliga) a ferramenta para ir arrastando.
  function usar(op) { if (!aplicar(op)) { v.ferr = v.ferr === op ? '' : op; } mostrarFerramenta(); }
  function usarCor(nome) {
    v.cor = nome;
    try { localStorage.setItem(CHAVE_COR, nome); } catch (e) { /* preferência */ }
    if (!aplicar('g')) v.ferr = 'g';
    mostrarFerramenta();
  }
  function mostrarFerramenta() {
    if (!v || !v.bts) return;
    Object.keys(v.bts).forEach(function (k) { v.bts[k].classList.toggle('ativo', v.ferr === k); v.bts[k].setAttribute('aria-pressed', String(v.ferr === k)); });
    v.bola.style.background = corHex(v.cor);
    v.dicaBarra.textContent = v.ferr ? 'Arraste sobre a lei para aplicar. Esc desliga.' : 'Selecione um trecho da lei e clique.';
    v.col.classList.toggle('ls-ferr', !!v.ferr);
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
    var ir = el('select', { class: 'ls-ir', 'aria-label': 'Ir para o artigo', onchange: function () { if (ir.value) irPara(ir.value); ir.value = ''; } }, [el('option', { value: '', text: 'Artigo…' })].concat(v.lei.artigos.map(function (a) { var n = v.nivel[a.id]; return el('option', { value: a.id, text: a.rotulo + (n ? ' ' + '★★★'.slice(0, n) : '') }); })));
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
  document.addEventListener('mouseup', function (e) { if (aberta() && v.ferr && !toque && !(e.target.closest && e.target.closest('.ls-barra, .leitor-flutuante'))) setTimeout(function () { if (aberta() && v.ferr) aplicar(v.ferr); }, 0); });
  // No celular, a seleção é ajustada pelas alças: aplica quando ela para de mudar.
  document.addEventListener('selectionchange', function () {
    if (!toque || !aberta() || !v.ferr) return;
    clearTimeout(esperaToque); esperaToque = setTimeout(function () { if (aberta() && v.ferr) aplicar(v.ferr); }, 900);
  });
  document.addEventListener('mousedown', function (e) { if (flutuante && !flutuante.contains(e.target)) fecharFlutuante(); });
  document.addEventListener('click', function (e) {
    if (!aberta() || !e.target.closest) return;
    var g = e.target.closest('.ls-g');
    if (g && v.folha.contains(g) && window.getSelection().isCollapsed) abrirBalao(g, e.clientX, e.clientY);
  });
  document.addEventListener('keydown', function (e) {
    if (!aberta() || document.querySelector('.modal-fundo') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '') || e.target.isContentEditable) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'b') { if (aplicar('b')) e.preventDefault(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { fecharFlutuante(); v.ferr = ''; mostrarFerramenta(); }
    else if (/^[1-5]$/.test(e.key)) { e.preventDefault(); usarCor(CORES[Number(e.key) - 1][0]); }
  });

  // ---------- Tempo de estudo ----------
  // Conta só com a lei na tela e com movimento nos últimos 3 minutos. Ao sair, oferece lançar (2 min ou mais).
  var tempo = { id: null, seg: 0, mexeu: 0 };
  ['pointerdown', 'pointermove', 'keydown', 'scroll'].forEach(function (n) { window.addEventListener(n, function () { tempo.mexeu = Date.now(); }, { passive: true }); });
  setInterval(function () {
    if (!aberta() || document.visibilityState !== 'visible' || Date.now() - tempo.mexeu > 180000) return;
    if (tempo.id !== v.id) tempo = { id: v.id, seg: 0, mexeu: tempo.mexeu, lei: v.lei };
    tempo.lei = v.lei;
    tempo.seg += 5;
  }, 5000);
  window.addEventListener('hashchange', function () {
    fecharFlutuante();
    if (!tempo.id || location.hash.indexOf('#/lei-seca/' + tempo.id) === 0) return;
    var t = tempo; tempo = { id: null, seg: 0, mexeu: t.mexeu };
    var d = t.lei && Dados.disciplina(t.lei.disciplinaId), min = Math.round(t.seg / 60);
    // Com o cronômetro ligado, o tempo já está sendo contado por ele.
    if (t.seg < 120 || !d || Sessao.cronometroAtivo()) return;
    setTimeout(function () {
      UI.modal('Lançar o tempo de Lei Seca?', [el('p', { text: 'Você estudou ' + t.lei.nome + ' por ' + min + ' min. Quer lançar esse tempo em ' + d.nome + '?' })], [
        { texto: 'Agora não', classe: 'btn-secundario' },
        { texto: 'Lançar ' + min + ' min', classe: 'btn-primario', acao: function () {
          Dados.criarSessao({ data: UI.hoje(), disciplinaId: d.id, tipo: 'teoria', segundos: min * 60, lei: t.lei.nome });
          App.atualizar();
          UI.aviso('Estudo lançado');
        } }
      ], { icone: 'balanca' });
    }, 50);
  });

  return { render: render };
})();
