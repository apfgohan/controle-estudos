// Lei Seca em partes: uma lei pode ser estudada por pedaços (ex.: na CF, uma parte por bloco da matéria).
// A parte é só um recorte: { id, nome, blocoId, arts: '44 a 58, 70 a 75' }, guardada em lei.partes. Respostas, destaques e
// comentários continuam no artigo, então aparecem na parte e na lei inteira. O mesmo artigo pode estar em várias partes.
var LeiSecaPartes = (function () {
  var el = UI.el;

  // ---------- Artigos escritos por extenso ("44 a 58 e 70 a 75", "103-A", "ADCT 1 a 10") ----------
  function chave(num) { // "1.024-A" → número que segue a ordem da lei
    var m = String(num).replace(/[.ºo°\s]/g, '').match(/^(\d+)(?:-([A-Za-z]{1,2}))?$/);
    if (!m) return null;
    var s = (m[2] || '').toUpperCase(), n = 0;
    for (var i = 0; i < s.length; i++) n = n * 27 + s.charCodeAt(i) - 64;
    return Number(m[1]) * 1000 + n;
  }
  function ler(lei, txt) {
    var erros = [], faixas = [];
    String(txt || '').split(/\s*[,;]\s*|\s+e\s+/i).forEach(function (t) {
      t = t.trim(); if (!t) return;
      var m = t.match(/^(ADCT|Anexo)?\s*(?:arts?\.?|artigos?)?\s*([\d.]+\s*[ºo°]?(?:\s*-\s*[A-Z]{1,2})?)(?:\s*(?:a|à|ao|até|–)\s*(?:arts?\.?\s*)?([\d.]+\s*[ºo°]?(?:\s*-\s*[A-Z]{1,2})?))?$/i);
      var de = m && chave(m[2]), ate = m && (m[3] ? chave(m[3]) : de);
      if (!m || de == null || ate == null || ate < de) { erros.push(t); return; }
      faixas.push({ b: (m[1] || '').toLowerCase(), de: de, ate: ate });
    });
    var arts = lei.artigos.filter(function (a) {
      var k = chave(a.num), b = (a.bloco || '').toLowerCase();
      return faixas.some(function (f) { return f.b === b && k >= f.de && k <= f.ate; });
    });
    return { arts: arts, erros: erros };
  }
  function artigos(lei, parte) { return ler(lei, parte.arts).arts; }
  // Artigos → texto, juntando os seguidos ("92 a 135").
  function escrever(lei, arts) {
    var marcado = {}, r = [], ini = null, fim = null;
    arts.forEach(function (a) { marcado[a.id] = true; });
    function nome(a) { return a.rotulo.replace(/^Art\. /, ''); }
    function fechar() { if (ini) r.push((ini.bloco ? ini.bloco + ' ' : '') + nome(ini) + (fim !== ini ? ' a ' + nome(fim) : '')); ini = null; }
    lei.artigos.forEach(function (a) {
      if (!marcado[a.id] || (ini && ini.bloco !== a.bloco)) fechar();
      if (marcado[a.id]) { if (!ini) ini = a; fim = a; }
    });
    fechar();
    return r.length > 1 ? r.slice(0, -1).join(', ') + ' e ' + r[r.length - 1] : r[0] || '';
  }
  function rotulo(lei, arts) { return arts.length ? (arts.length === 1 ? 'Art. ' : 'Arts. ') + escrever(lei, arts) : 'Nenhum artigo'; }

  // ---------- Divisões da lei ----------
  // Divisões em que o artigo está, da maior para a menor (Título IV, Capítulo III, Seção I).
  function cadeia(lei, i) {
    var r = [], nivel = 99;
    for (; i != null && i >= 0; i--) { var d = lei.divisoes[i]; if (d.nivel < nivel) { r.unshift(i); nivel = d.nivel; } }
    return r;
  }
  // "DO PODER JUDICIÁRIO" → "Do Poder Judiciário"; "TÍTULO IV" → "Título IV".
  var MIUDAS = /^(a|à|às|ao|aos|o|os|as|e|em|ou|da|das|de|do|dos|na|nas|no|nos|para|por|com|sem|sobre)$/;
  function frase(t) {
    if (t !== t.toUpperCase()) return t;
    return t.split(' ').map(function (x, i) { var m = x.toLowerCase(); return i && MIUDAS.test(m) ? m : m.replace(/(^|[-(])([a-zà-ÿ])/g, function (_, a, b) { return a + b.toUpperCase(); }); }).join(' ');
  }
  function fraseRotulo(t) { return t.split(' ').map(function (x) { return /^[IVXLC]+(-[A-Z])?$/.test(x) ? x : frase(x); }).join(' '); }
  function nomeDivisao(d) { var n = d.nome && !/^\(/.test(d.nome) ? frase(d.nome) : ''; return n || fraseRotulo(d.rotulo); }
  function arvore(lei) {
    var porDiv = lei.divisoes.map(function () { return []; });
    lei.artigos.forEach(function (a) { if (a.divisao != null) cadeia(lei, a.divisao).forEach(function (i) { porDiv[i].push(a); }); });
    var nos = lei.divisoes.map(function (d, i) { return { d: d, i: i, arts: porDiv[i] }; }).filter(function (n) { return n.arts.length; });
    if (!nos.length) return lei.artigos.map(function (a) { return { nome: a.rotulo, prof: 0, arts: [a], art: true }; });
    return nos.map(function (n) {
      return { nome: (n.d.nivel <= 2 && n.d.nome ? fraseRotulo(n.d.rotulo) + '. ' : '') + nomeDivisao(n.d), prof: cadeia(lei, n.i).length - 1, nivel: n.d.nivel, arts: n.arts };
    });
  }
  // Uma parte por título (ou por capítulo, quando o título tem capítulos).
  function porNivel(lei, nivel) {
    var r = [], ult = null;
    lei.artigos.forEach(function (a) {
      var c = cadeia(lei, a.divisao).filter(function (i) { return lei.divisoes[i].nivel <= nivel; }).pop();
      if (c == null) return;
      if (ult !== c) { r.push({ i: c, arts: [] }); ult = c; }
      r[r.length - 1].arts.push(a);
    });
    return r.map(function (x) { return nova(nomeDivisao(lei.divisoes[x.i]), '', escrever(lei, x.arts)); });
  }
  function nova(nome, blocoId, arts) { return { id: LeiSecaDados.novoId(), nome: nome, blocoId: blocoId, arts: arts }; }

  // Constituição: a divisão dos blocos de Direito Constitucional.
  var MODELO_CF = [
    [1, 'Direitos e Deveres Individuais e Coletivos', '1 a 5'], [2, 'Direitos Sociais, Nacionalidade e Direitos Políticos', '6 a 17'],
    [3, 'Organização do Estado e Administração Pública', '18 a 43'], [4, 'Poder Legislativo e Fiscalização', '44 a 58, 70 a 75'],
    [5, 'Processo Legislativo e Poder Executivo', '59 a 69, 76 a 91'], [6, 'Poder Judiciário e Funções Essenciais', '92 a 135'],
    [7, 'Sistema Tributário Nacional', '145 a 162'], [8, 'Controle de Constitucionalidade', '97, 102, 103, 103-A, 125']
  ];
  function numBloco(b) { var m = b && b.nome.match(/(\d+)/); return m ? Number(m[1]) : null; }
  function modeloCF(lei) {
    if (!/^constitui/i.test(lei.ementa || '') || lei.artigos.length < 200) return null;
    var bs = Dados.blocosDe(lei.disciplinaId);
    if (!bs.length) return null;
    return function () {
      return MODELO_CF.map(function (m) {
        var b = bs.filter(function (x) { return numBloco(x) === m[0]; })[0], p = nova(m[1], b ? b.id : '', m[2]);
        p.arts = escrever(lei, artigos(lei, p));
        return p;
      });
    };
  }

  function bloco(lei, parte) { return parte.blocoId ? Dados.blocosDe(lei.disciplinaId).filter(function (b) { return b.id === parte.blocoId; })[0] || null : null; }
  // Com bloco, na ordem dos blocos; depois as outras, na ordem da lei.
  function ordenar(lei, partes) {
    var bs = Dados.blocosDe(lei.disciplinaId).map(function (b) { return b.id; });
    function k(p) { var i = bs.indexOf(p.blocoId), a = artigos(lei, p)[0]; return (i < 0 ? 999 : i) * 10000 + (a ? lei.artigos.indexOf(a) : 9999); }
    return partes.map(function (p) { return { p: p, k: k(p) }; }).sort(function (a, b) { return a.k - b.k; }).map(function (x) { return x.p; });
  }

  // ---------- Janela "Partes da lei" ----------
  // qsDoArt: { artigoId: nº de questões }; aoSalvar(partes) devolve uma promessa.
  function editar(lei, qsDoArt, aoSalvar) {
    var partes = (lei.partes || []).map(function (p) { return Object.assign({}, p); }), sel = partes[0] || null, cartoes = [];
    var blocos = Dados.blocosDe(lei.disciplinaId), nos = arvore(lei);
    var lista = el('div', { class: 'lp-lista' }), arv = el('div', { class: 'lp-arvore' }), erro = el('div', { class: 'erro-form', hidden: true });

    function dados(p) { var x = ler(lei, p.arts); x.ids = {}; x.arts.forEach(function (a) { x.ids[a.id] = true; }); return x; }
    function sigla(p) { var n = numBloco(bloco(lei, p)); return n ? 'B' + n : 'P' + (partes.indexOf(p) + 1); }

    function cartao(p) {
      var c = { p: p };
      c.arts = el('input', { type: 'text', value: p.arts, placeholder: 'Ex.: 44 a 58 e 70 a 75', 'aria-label': 'Artigos da parte', oninput: function () { p.arts = c.arts.value; c.conta(); desenharArvore(); } });
      c.resumo = el('span'); c.num = el('span');
      c.conta = function () {
        var x = dados(p), q = x.arts.reduce(function (s, a) { return s + (qsDoArt[a.id] || 0); }, 0);
        c.resumo.textContent = x.erros.length ? 'Não entendi: ' + x.erros.join(', ') : rotulo(lei, x.arts);
        c.resumo.classList.toggle('lp-erro', !!x.erros.length);
        c.num.textContent = x.arts.length + (x.arts.length === 1 ? ' artigo, ' : ' artigos, ') + q + (q === 1 ? ' questão' : ' questões');
      };
      c.no = el('div', { class: 'lp-parte', onclick: function () { escolher(p); } }, [
        el('div', { class: 'lp-l1' + (blocos.length ? '' : ' sem-bloco') }, [
          blocos.length ? el('select', { 'aria-label': 'Bloco da matéria', onchange: function (e) { p.blocoId = e.target.value; desenharArvore(); } }, [el('option', { value: '', text: 'Sem bloco' })].concat(blocos.map(function (b) { return el('option', { value: b.id, text: b.nome, selected: b.id === p.blocoId }); }))) : null,
          el('input', { type: 'text', value: p.nome, maxlength: 90, placeholder: 'Nome. Ex.: Poder Judiciário', 'aria-label': 'Nome da parte', oninput: function (e) { p.nome = e.target.value; } })
        ]),
        el('div', { class: 'lp-l2' }, [c.arts, el('button', { type: 'button', class: 'ls-mini perigo', text: 'Excluir', onclick: function (e) { e.stopPropagation(); var i = partes.indexOf(p); partes.splice(i, 1); sel = partes[Math.min(i, partes.length - 1)] || null; desenhar(); } })]),
        el('div', { class: 'lp-l3' }, [c.resumo, c.num])
      ]);
      c.no.addEventListener('focusin', function () { escolher(p); });
      c.conta();
      return c;
    }
    function escolher(p) {
      if (sel === p) return;
      sel = p;
      marcar(); desenharArvore();
    }
    function marcar() { cartoes.forEach(function (c) { c.no.classList.toggle('sel', c.p === sel); }); }
    function desenhar() {
      lista.innerHTML = '';
      cartoes = partes.map(cartao);
      cartoes.forEach(function (c) { lista.appendChild(c.no); });
      if (!partes.length) lista.appendChild(sugestoes());
      marcar(); desenharArvore();
    }
    // Sem partes ainda: os jeitos de começar com tudo pronto.
    function sugestoes() {
      var ops = [], cf = modeloCF(lei), niveis = {};
      nos.forEach(function (n) { if (!n.art) niveis[n.nivel] = (niveis[n.nivel] || 0) + 1; });
      function usar(f) { return function () { partes = f(); sel = partes[0] || null; desenhar(); }; }
      if (cf) ops.push(UI.botao('Dividir pelos meus blocos', usar(cf), 'btn-primario'));
      if (niveis[2] > 1) ops.push(UI.botao('Uma parte por título', usar(function () { return porNivel(lei, 2); }), 'btn-secundario'));
      if (niveis[3] > 1) ops.push(UI.botao('Uma parte por capítulo', usar(function () { return porNivel(lei, 3); }), 'btn-secundario'));
      return el('div', { class: 'lp-vazio' }, [el('p', { text: 'A lei ainda está inteira. ' + (ops.length ? 'Comece com uma divisão pronta e ajuste, ou crie as partes uma a uma.' : 'Crie a primeira parte.') }), el('div', { class: 'lp-ops' }, ops)]);
    }
    function desenharArvore() {
      var rol = arv.scrollTop, ds = partes.map(function (p) { return { p: p, ids: dados(p).ids }; }), meu = ds.filter(function (d) { return d.p === sel; })[0];
      arv.innerHTML = '';
      nos.forEach(function (n) {
        function quantos(d) { return n.arts.filter(function (a) { return d.ids[a.id]; }).length; }
        var k = meu ? quantos(meu) : 0, cx = el('input', { type: 'checkbox', disabled: !sel, checked: k === n.arts.length && k > 0, onchange: function () { alternar(n, cx.checked); } });
        cx.indeterminate = k > 0 && k < n.arts.length;
        arv.appendChild(el('label', { class: n.prof || n.art ? '' : 'lp-tit', style: { paddingLeft: 6 + n.prof * 18 + 'px' } }, [
          cx, el('span', { text: n.nome }), n.art ? null : el('span', { class: 'lp-ar', text: escrever(lei, n.arts) }),
          el('span', { class: 'lp-selos' }, ds.filter(function (d) { return quantos(d) === n.arts.length; }).map(function (d) { return el('b', { class: d === meu ? 'meu' : '', title: d.p.nome, text: sigla(d.p) }); }))
        ]));
      });
      arv.scrollTop = rol;
    }
    function alternar(n, por) {
      var ids = dados(sel).ids;
      n.arts.forEach(function (a) { if (por) ids[a.id] = true; else delete ids[a.id]; });
      sel.arts = escrever(lei, lei.artigos.filter(function (a) { return ids[a.id]; }));
      var c = cartoes.filter(function (x) { return x.p === sel; })[0];
      c.arts.value = sel.arts; c.conta(); desenharArvore();
    }
    function adicionar() {
      var p = nova('', '', ''); partes.push(p); sel = p; desenhar();
      var c = cartoes[cartoes.length - 1]; c.no.scrollIntoView({ block: 'nearest' }); c.no.querySelector('input').focus();
    }
    function falha(p, t) { if (p) { escolher(p); cartoes.filter(function (c) { return c.p === p; })[0].no.scrollIntoView({ block: 'nearest' }); } erro.textContent = t; erro.hidden = false; return false; }
    function salvar() {
      for (var i = 0; i < partes.length; i++) {
        var p = partes[i], x = dados(p);
        p.nome = p.nome.trim();
        if (!p.nome) return falha(p, 'Dê um nome a cada parte.');
        if (x.erros.length) return falha(p, 'Na parte "' + p.nome + '", não entendi: ' + x.erros.join(', ') + '.');
        if (!x.arts.length) return falha(p, 'A parte "' + p.nome + '" está sem artigos.');
        p.arts = escrever(lei, x.arts);
      }
      aoSalvar(ordenar(lei, partes));
    }
    desenhar();
    var m = UI.modal('Partes: ' + lei.nome, [
      el('div', { class: 'lp-duas' }, [
        el('div', null, [el('h3', { text: 'Partes' }), el('p', { class: 'data-fraca', text: 'Escolha a parte e marque ao lado os capítulos dela, ou digite os artigos. Um artigo pode estar em mais de uma parte.' }), lista, UI.botao('+ Nova parte', adicionar, 'btn-secundario')]),
        el('div', null, [el('h3', { text: 'Sumário da lei' }), el('p', { class: 'data-fraca', text: 'As marcas mostram em que parte cada trecho já está.' }), arv])
      ]), erro
    ], [{ texto: 'Cancelar', classe: 'btn-secundario' }, { texto: 'Salvar', classe: 'btn-primario', acao: salvar }]);
    m.caixa.classList.add('modal-partes');
  }

  return { artigos: artigos, rotulo: rotulo, bloco: bloco, cadeia: cadeia, editar: editar, ler: ler, escrever: escrever };
})();
