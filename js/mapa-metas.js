// Mapa das metas (Dashboard): um bloco por meta do Modo Leitura, com a cor do tipo e a sigla da matéria, numa lista só: as
// feitas, a atual e as que faltam, na ordem prevista pelo ciclo (Previsao.mapa). As feitas nos últimos 7 dias têm um ✓.
// Ao escolher uma matéria, mostra os blocos dela.
window.MapaMetas = (function () {
  var el = UI.el;
  var TIPOS = [['t', 'Teoria'], ['q', 'Questões'], ['e', 'Erradas'], ['s', 'Baterias'], ['r', 'Revisões']];
  var materia = '', aberta = false; // valem até recarregar a página

  function tipo(it) {
    if (it.tipo === 'teoria') return 't';
    if (it.tipo === 'erros' || it.parte === 'erradas') return 'e';
    return it.parte === 'bateria' ? 's' : it.parte === 'revisao' ? 'r' : 'q';
  }
  function letra(it) { return it.parte === 'revisao' ? 'R' : it.parte === 'bateria' ? 'B' : { t: 'T', q: 'Q', e: 'E' }[tipo(it)]; }

  // ---------- Siglas ----------
  var SIGLAS = [[/reforma/, 'RT'], [/^direito tributario/, 'DT'], [/custos/, 'CC'], [/contabilidade/, 'CG'], [/fluencia/, 'FD'], [/tecnologia da informacao/, 'TI'],
    [/administrativo/, 'DA'], [/constitucional/, 'DC'], [/auditoria/, 'AUD'], [/portugues/, 'POR'], [/exatas/, 'EXA'], [/matematica financeira/, 'MF'], [/estatistica/, 'EST'],
    [/raciocinio/, 'RL'], [/legislacao/, 'LT'], [/civil/, 'CIV'], [/penal/, 'PEN'], [/afo|financeiro/, 'AFO'], [/empresarial/, 'EMP'], [/econom/, 'ECO']];
  function simples(t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  // Uma sigla por matéria, sem repetir: a conhecida, ou as iniciais, ou as 3 primeiras letras.
  function siglas(ds) {
    var usadas = {}, r = {};
    ds.forEach(function (d) {
      var n = simples(d.nome), conhecida = SIGLAS.filter(function (s) { return s[0].test(n); })[0];
      var palavras = n.split(/[^a-z0-9]+/).filter(function (p) { return p.length > 2; });
      var tenta = [conhecida && conhecida[1], palavras.length > 1 ? palavras.map(function (p) { return p[0]; }).join('').slice(0, 3) : null, n.replace(/[^a-z0-9]/g, '').slice(0, 3)];
      for (var k = 2; k < 30; k++) tenta.push((n.replace(/[^a-z0-9]/g, '').slice(0, 2) || 'm') + k);
      var s = tenta.filter(function (x) { return x && !usadas[x.toUpperCase()]; })[0].toUpperCase();
      usadas[s] = true; r[d.id] = s;
    });
    return r;
  }

  // ---------- Partes da tela ----------
  function bloco(m, texto, clicavel) {
    var quando = m.ok ? (m.em ? 'Feita em ' + UI.fmtData(m.em) : 'Feita') : m.em ? 'Prevista para ' + Previsao.fmtMes(m.em) : 'Falta fazer';
    return el('span', {
      class: 'mm-b mm-' + tipo(m.it) + (m.ok ? ' feita' : '') + (m.agora ? ' agora' : '') + (m.recente ? ' recente' : '') + (clicavel ? ' clicavel' : ''),
      title: m.d.nome + '\n' + Dashboard.textoEtapa(m.it) + '\n' + (m.agora ? 'Meta atual · ' : '') + quando,
      text: texto,
      onclick: clicavel ? function () { escolher(m.d.id); } : null
    });
  }
  function numero(valor, rotulo) { return el('div', null, [el('strong', { text: valor }), el('span', { text: rotulo })]); }
  function resumo(metas, x, r) {
    var ok = metas.filter(function (m) { return m.ok; }).length, falta = metas.length - ok;
    var recentes = metas.filter(function (m) { return m.recente; }).length, antes = metas.filter(function (m) { return m.anterior; }).length;
    return el('div', { class: 'mm-resumo' }, [
      numero(UI.fmtNum(ok), (ok === 1 ? 'feita' : 'feitas') + ' (' + Math.floor(ok / metas.length * 100) + '%)'),
      numero(UI.fmtNum(falta), falta === 1 ? 'falta' : 'faltam')
    ].concat(!falta ? numero('Concluída', x ? 'a teoria desta matéria' : 'toda a teoria') : [
      x.data ? numero(Previsao.fmtMes(x.data), 'fim no seu ritmo') : null,
      x.dataMeta ? numero(Previsao.fmtMes(x.dataMeta), 'fim com ' + UI.fmtNum(r.metaHoras) + ' h/semana') : null
    ], el('div', { class: 'mm-7dias' }, [el('strong', { text: UI.fmtNum(recentes) }), el('span', { text: (recentes === 1 ? 'feita' : 'feitas') + ' nos últimos 7 dias · nos 7 anteriores: ' + UI.fmtNum(antes) })])));
  }
  function legenda(metas) {
    return el('div', { class: 'mm-legenda' }, TIPOS.map(function (t) {
      var l = metas.filter(function (m) { return tipo(m.it) === t[0]; });
      return l.length ? el('span', null, [el('i', { class: 'mm-' + t[0] + ' feita' }), t[1] + ' ', el('b', { text: l.filter(function (m) { return m.ok; }).length + '/' + l.length })]) : null;
    }).concat([
      el('span', null, [el('i', { class: 'mm-t' }), 'Cor clara: falta fazer']),
      metas.some(function (m) { return m.agora; }) ? el('span', null, [el('i', { class: 'mm-q agora' }), 'Meta atual']) : null,
      metas.some(function (m) { return m.recente; }) ? el('span', null, [el('i', { class: 'mm-q feita recente' }), 'Feita nos últimos 7 dias']) : null
    ]));
  }
  // A lista única. Fechada, mostra um trecho em volta da meta atual (todas as dos últimos 7 dias sempre aparecem).
  function lista(metas, sig) {
    var estreita = window.innerWidth < 700, feitas = metas.filter(function (m) { return m.ok; }).length;
    var recentes = metas.filter(function (m) { return m.recente; }).length;
    var de = Math.max(0, feitas - Math.max(estreita ? 21 : 46, recentes)), ate = Math.min(metas.length, feitas + (estreita ? 49 : 115));
    var cabe = de === 0 && ate === metas.length;
    return el('div', { class: 'mm-secao' }, [
      cabe ? null : el('div', { class: 'mm-titulo' }, [
        el('span', { text: aberta ? 'Todas as metas, na ordem' : (de ? '+' + UI.fmtNum(de) + (de === 1 ? ' feita antes' : ' feitas antes') : 'Desde a primeira meta') + (ate < metas.length ? ' · +' + UI.fmtNum(metas.length - ate) + ' depois' : '') }),
        el('button', { type: 'button', class: 'link', text: aberta ? 'Ver menos' : 'Ver todas as ' + UI.fmtNum(metas.length), onclick: function () { aberta = !aberta; redesenhar(); } })
      ]),
      el('div', { class: 'mm-lista' }, (aberta ? metas : metas.slice(de, ate)).map(function (m) { return bloco(m, sig[m.d.id], true); }))
    ]);
  }  // Os blocos de uma matéria, com as metas de cada um e até quando ele deve terminar.
  function blocosDaMateria(x) {
    var nomes = Dados.blocosDe(x.d.id), grupos = {};
    x.metas.forEach(function (m) { (grupos[m.it.passo] = grupos[m.it.passo] || []).push(m); });
    return el('div', { class: 'mm-blocos' }, Object.keys(grupos).sort(function (a, b) { return a - b; }).map(function (k) {
      var l = grupos[k], b = nomes[k - 1], falta = l.filter(function (m) { return !m.ok; }), fim = falta.length ? falta[falta.length - 1].em : null;
      return el('div', { class: 'mm-bloco' }, [
        el('div', { class: 'mm-bloco-cab' }, [
          el('strong', { text: b ? b.nome : 'Bloco ' + String(k).padStart(2, '0') }),
          el('span', { text: !falta.length ? 'feito' : fim ? 'até ' + Previsao.fmtMes(fim) : l.length - falta.length + '/' + l.length })
        ]),
        el('div', { class: 'mm-bloco-metas' }, l.map(function (m) { return bloco(m, letra(m.it), false); }))
      ]);
    }));
  }

  var no = null, mapa = null;
  function escolher(id) { materia = id; redesenhar(); }
  function redesenhar() { if (!no) return; var novo = montar(); no.replaceWith(novo); no = novo; }
  function montar() {
    var x = mapa.materias.filter(function (m) { return m.d.id === materia; })[0] || null;
    var metas = x ? x.metas : mapa.metas, sig = siglas(mapa.materias.map(function (m) { return m.d; }));
    var sel = el('select', { 'aria-label': 'Matéria do mapa', onchange: function () { escolher(sel.value); } }, [el('option', { value: '', text: 'Todas as matérias' })].concat(mapa.materias.map(function (m) {
      return el('option', { value: m.d.id, text: m.d.nome + ' (' + sig[m.d.id] + ')', selected: m === x });
    })));
    return el('section', { class: 'painel mapa-metas' }, [
      el('div', { class: 'mm-cab' }, [el('h2', { class: 'secao-titulo', text: 'Mapa das metas' }), sel]),
      resumo(metas, x || mapa.previsao, mapa.previsao),
      legenda(metas),
      x ? blocosDaMateria(x) : lista(metas, sig)
    ]);
  }
  // Devolve o painel (null = nenhuma matéria com blocos cadastrados).
  function painel() {
    mapa = Previsao.mapa();
    no = mapa.metas.length ? montar() : null;
    return no;
  }

  return { painel: painel, siglas: siglas };
})();
