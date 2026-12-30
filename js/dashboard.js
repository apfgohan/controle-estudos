// Dashboard: estatísticas com filtros. Também guarda as peças da página de Metas (meta atual, ciclo, caixas do topo).
var Dashboard = (function () {
  var el = UI.el;
  var SEMANAS = 8;

  // ---------- Datas e somatórios ----------
  function inicioSemana(iso) { // semanas começam na segunda-feira
    var d = new Date(iso + 'T00:00:00');
    return UI.somarDias(iso, -((d.getDay() + 6) % 7));
  }

  function fmtHoras(seg) {
    var min = Math.round((seg || 0) / 60);
    var h = Math.floor(min / 60), m = min % 60;
    if (!h) return m + 'min';
    return h + 'h' + (m ? String(m).padStart(2, '0') : '');
  }

  function fmtMinutos(min) { return min ? fmtHoras(min * 60) : ''; }

  // Linhas da dica dos gráficos de horas.
  function dicaHoras(s) {
    return [s.nome, 'Total: ' + fmtHoras(s.segundos), 'Teoria: ' + fmtHoras(s.teoria), 'Questões: ' + fmtHoras(s.questoes)]
      .concat(s.anki ? ['Anki: ' + fmtHoras(s.anki)] : []);
  }

  function resumoPeriodo(de, ate, disciplinaId) {
    var r = { segundos: 0, teoria: 0, questoes: 0, anki: 0, acertos: 0, erros: 0 };
    Dados.db.sessoes.forEach(function (s) {
      if (s.data < de || s.data > ate) return;
      if (disciplinaId && s.disciplinaId !== disciplinaId) return;
      r.segundos += s.segundos || 0;
      if (s.tipo === 'teoria') r.teoria += s.segundos || 0;
      else if (s.tipo === 'anki') r.anki += s.segundos || 0;
      else r.questoes += s.segundos || 0;
      (s.cadernos || []).forEach(function (c) { r.acertos += c.acertos; r.erros += c.erros; });
    });
    r.feitas = r.acertos + r.erros;
    r.pct = r.feitas ? r.acertos / r.feitas * 100 : 0;
    return r;
  }

  // ---------- Períodos dos gráficos (dia, semana, mês) ----------
  var DIAS = 7, MESES = 6;
  var PERIODOS = {
    dia: { nome: 'Dia', titulo: 'por dia', sub: 'Últimos ' + DIAS + ' dias' },
    semana: { nome: 'Semana', titulo: 'por semana', sub: 'Últimas ' + SEMANAS + ' semanas' },
    mes: { nome: 'Mês', titulo: 'por mês', sub: 'Últimos ' + MESES + ' meses' }
  };
  var CHAVE_PERIODO = 'controle-estudos.periodo-graficos';

  function periodoSalvo(grafico) {
    try { var p = JSON.parse(localStorage.getItem(CHAVE_PERIODO) || '{}')[grafico]; return PERIODOS[p] ? p : 'semana'; }
    catch (e) { return 'semana'; }
  }
  function salvarPeriodo(grafico, tipo) {
    try {
      var tudo = JSON.parse(localStorage.getItem(CHAVE_PERIODO) || '{}');
      tudo[grafico] = tipo;
      localStorage.setItem(CHAVE_PERIODO, JSON.stringify(tudo));
    } catch (e) { /* preferência só de conveniência */ }
  }

  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function semPonto(t) { t = t.replace('.', ''); return t.charAt(0).toUpperCase() + t.slice(1); }

  // Lista de intervalos do mais antigo ao atual: [{ de, ate, rotulo, nome, ...resumoPeriodo }]
  function periodos(tipo) {
    var lista = [], hoje = UI.hoje(), i, r;
    if (tipo === 'dia') {
      for (i = DIAS - 1; i >= 0; i--) {
        var dia = UI.somarDias(hoje, -i);
        var d = new Date(dia + 'T00:00:00');
        r = resumoPeriodo(dia, dia);
        r.rotulo = semPonto(d.toLocaleDateString('pt-BR', { weekday: 'short' }));
        r.nome = (i === 0 ? 'Hoje' : semPonto(d.toLocaleDateString('pt-BR', { weekday: 'long' }))) + ', ' + UI.fmtData(dia).slice(0, 5);
        lista.push(r);
      }
    } else if (tipo === 'mes') {
      var agora = new Date(hoje + 'T00:00:00');
      for (i = MESES - 1; i >= 0; i--) {
        var ini = new Date(agora.getFullYear(), agora.getMonth() - i, 1);
        var fim = new Date(agora.getFullYear(), agora.getMonth() - i + 1, 0);
        r = resumoPeriodo(iso(ini), iso(fim));
        r.rotulo = semPonto(ini.toLocaleDateString('pt-BR', { month: 'short' }));
        r.nome = semPonto(ini.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }));
        lista.push(r);
      }
    } else {
      var seg = inicioSemana(hoje);
      for (i = SEMANAS - 1; i >= 0; i--) {
        var de = UI.somarDias(seg, -7 * i);
        r = resumoPeriodo(de, UI.somarDias(de, 6));
        r.rotulo = UI.fmtData(de).slice(0, 5);
        r.nome = 'Semana de ' + r.rotulo;
        lista.push(r);
      }
    }
    return lista;
  }

  // ---------- Dica flutuante (tooltip) ----------
  var dica = null;
  function mostrarDica(alvo, linhas) {
    if (!dica) { dica = el('div', { class: 'dica', role: 'tooltip' }); document.body.appendChild(dica); }
    dica.innerHTML = '';
    linhas.forEach(function (l, i) { dica.appendChild(el('div', { class: i === 0 ? 'dica-titulo' : '', text: l })); });
    dica.style.display = 'block';
    var r = alvo.getBoundingClientRect();
    var larg = dica.offsetWidth;
    var x = Math.min(Math.max(8, r.left + r.width / 2 - larg / 2), window.innerWidth - larg - 8);
    var y = r.top - dica.offsetHeight - 8;
    if (y < 8) y = r.bottom + 8;
    dica.style.left = x + 'px';
    dica.style.top = y + 'px';
  }
  function esconderDica() { if (dica) dica.style.display = 'none'; }
  window.addEventListener('scroll', esconderDica, true);

  function comDica(n, linhas) {
    n.setAttribute('tabindex', '0');
    n.setAttribute('aria-label', linhas.join('. '));
    n.addEventListener('mouseenter', function () { mostrarDica(n, linhas); });
    n.addEventListener('focus', function () { mostrarDica(n, linhas); });
    n.addEventListener('mouseleave', esconderDica);
    n.addEventListener('blur', esconderDica);
    return n;
  }

  // ---------- Gráficos ----------
  // Colunas verticais (uma série). itens: [{ rotulo, valor, textoValor, dica: [linhas], pct? }]
  // Com comLinha, desenha por cima a linha de % de acerto (eixo 0–100% à direita).
  function graficoColunas(itens, vazio, comLinha) {
    var max = Math.max.apply(null, itens.map(function (i) { return i.valor; }).concat([0]));
    if (!max) return el('div', { class: 'grafico-vazio', text: vazio });
    var ultimo = itens.length - 1;
    var colunas = el('div', { class: 'colunas' }, itens.map(function (it, i) {
      var altura = it.valor ? Math.max(2, it.valor / max * 100) : 0;
      return comDica(el('div', { class: 'coluna' + (i === ultimo ? ' atual' : '') }, [
        el('div', { class: 'coluna-area' }, [
          // rótulo só na semana atual e na maior (rótulos seletivos)
          (i === ultimo || it.valor === max) && it.valor ? el('div', { class: 'coluna-valor', text: it.textoValor, style: { bottom: altura + '%' } }) : null,
          el('div', { class: 'coluna-barra', style: { height: altura + '%' } })
        ]),
        el('div', { class: 'coluna-rotulo', text: it.rotulo })
      ]), it.dica);
    }));
    if (!comLinha) return colunas;
    colunas.appendChild(camadaLinha(itens));
    return el('div', { class: 'combo' }, [
      colunas,
      el('div', { class: 'eixo-dir' }, el('div', { class: 'eixo-area' }, [100, 75, 50, 25, 0].map(function (v) {
        return el('span', { text: v + '%', style: { top: (100 - v) + '%' } });
      })))
    ]);
  }

  // Linha suave ligando os períodos que têm questões (períodos sem questões interrompem a linha).
  function camadaLinha(itens) {
    var n = itens.length, d = '', ant = null;
    var pontos = itens.map(function (it, i) {
      return it.pct == null ? null : { x: (i + 0.5) / n * 100, y: 100 - it.pct };
    });
    pontos.forEach(function (p) {
      if (!p) { ant = null; return; }
      if (!ant) d += 'M' + p.x + ' ' + p.y;
      else {
        var meio = (p.x - ant.x) / 2;
        d += 'C' + (ant.x + meio) + ' ' + ant.y + ' ' + (p.x - meio) + ' ' + p.y + ' ' + p.x + ' ' + p.y;
      }
      ant = p;
    });
    var camada = el('div', { class: 'linha-camada', 'aria-hidden': 'true' }, [
      el('div', { class: 'linha-grade', style: { top: '0' } }),
      el('div', { class: 'linha-grade', style: { top: '50%' } })
    ]);
    var svg = el('div', { class: 'linha-svg' });
    svg.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="' + d + '" vector-effect="non-scaling-stroke"/></svg>';
    camada.appendChild(svg);
    pontos.forEach(function (p) {
      if (p) camada.appendChild(el('span', { class: 'linha-ponto', style: { left: p.x + '%', top: p.y + '%' } }));
    });
    return camada;
  }

  // Cartão com alternador Dia | Semana | Mês; só o conteúdo do cartão é redesenhado ao trocar.
  // montar(tipo) devolve { conteudo, legenda: [nós] }
  function cartaoPeriodo(grafico, titulo, montar) {
    var tipo = periodoSalvo(grafico);
    var cartao = el('section', { class: 'painel cartao-grafico' });
    var tudo = Dados.estaMesclado(); // visão de todas as fases: o redesenho também junta as fases
    function desenhar() {
      var p = PERIODOS[tipo], m = tudo ? Dados.comTodosOsEspacos(function () { return montar(tipo); }) : montar(tipo);
      cartao.innerHTML = '';
      cartao.appendChild(el('div', { class: 'grafico-topo' }, [
        el('div', null, [
          el('h2', { class: 'secao-titulo', text: titulo + ' ' + p.titulo }),
          el('span', { class: 'data-fraca', text: p.sub })
        ]),
        el('div', { class: 'alternar', role: 'group', 'aria-label': 'Agrupar por' }, Object.keys(PERIODOS).map(function (k) {
          return el('button', {
            type: 'button', class: k === tipo ? 'ativo' : '', text: PERIODOS[k].nome, 'aria-pressed': String(k === tipo),
            onclick: function () { if (k === tipo) return; tipo = k; salvarPeriodo(grafico, k); esconderDica(); desenhar(); }
          });
        }))
      ]));
      if (m.legenda) cartao.appendChild(el('div', { class: 'legenda' }, m.legenda));
      cartao.appendChild(m.conteudo);
    }
    desenhar();
    return cartao;
  }

  function itemLegenda(classe, texto, valor) {
    return el('span', { class: 'legenda-item' }, [el('span', { class: 'legenda-marca ' + classe }), texto, valor ? el('strong', { text: valor }) : null]);
  }

  // Barras horizontais por disciplina. itens: [{ nome, cor, pct, texto, dica }]
  function graficoBarras(itens, vazio) {
    if (!itens.length) return el('div', { class: 'grafico-vazio', text: vazio });
    return el('div', { class: 'barras-h' }, itens.map(function (it) {
      return comDica(el('div', { class: 'barra-h' }, [
        el('div', { class: 'barra-h-nome' }, [el('span', { class: 'bolinha', style: { background: it.cor } }), el('span', { text: it.nome })]),
        el('div', { class: 'barra-h-trilho' }, el('div', { class: 'barra-h-valor', style: { width: Math.max(it.pct ? 1 : 0, it.pct) + '%' } })),
        el('div', { class: 'barra-h-texto', text: it.texto })
      ]), it.dica);
    }));
  }

  function cartaoGrafico(titulo, subtitulo, conteudo) {
    return el('section', { class: 'painel cartao-grafico' }, [
      el('div', { class: 'grafico-topo' }, [
        el('h2', { class: 'secao-titulo', text: titulo }),
        subtitulo ? el('span', { class: 'data-fraca', text: subtitulo }) : null
      ]),
      conteudo
    ]);
  }

  // Quadro da meta: um quadradinho por questão (certas, erradas e as que faltam), o tempo já gasto e os assuntos.
  // Na teoria, os quadradinhos são as páginas do PDF (ou as aulas, sem páginas informadas).
  // cron: o painel do cronômetro (só na box da meta atual); sem ele, o tempo gasto fica na linha dos números.
  function quadroMeta(d, cron, etiquetas) {
    var a = Dados.andamentoMeta(d.id), questoes = a.unidade === 'questoes';
    var total = Math.max(a.qtd, a.feitas), resta = Math.max(0, a.qtd - a.feitas), boas = questoes ? a.certas : a.feitas, grade = null, partes = [];
    function cont(n, um, varios, classe) { return el('span', { class: classe }, [el('strong', { text: UI.fmtNum(n) }), ' ' + (n === 1 ? um : varios)]); }
    var classeBoa = questoes ? 'certa' : 'lida';
    if (total > 200) { // muitas: uma barra contínua, na mesma proporção
      grade = el('div', { class: 'qm-barra' }, [[boas, classeBoa], [questoes ? a.erradas : 0, 'errada']].map(function (x) { return el('i', { class: x[1], style: { width: x[0] / total * 100 + '%' } }); }));
    } else if (total) {
      // Linhas do mesmo tamanho (32 no celular = 2 de 16, e não 20 + 12).
      var colunas = function (max) { return Math.ceil(total / Math.ceil(total / max)); };
      grade = el('div', { class: 'qm-grade' + (total > 60 ? ' miuda' : '') });
      grade.style.setProperty('--qm-col', colunas(total > 120 ? 50 : 40)); grade.style.setProperty('--qm-col-cel', colunas(total > 60 ? 25 : 20));
      for (var i = 0; i < total; i++) grade.appendChild(el('i', { class: i < boas ? classeBoa : i < a.feitas ? 'errada' : '' }));
    }
    if (questoes) {
      partes = [cont(a.certas, 'certa', 'certas', 'qm-certas'), cont(a.erradas, 'errada', 'erradas', 'qm-erradas')];
      if (a.qtd) partes.push(cont(resta, 'restante', 'restantes'));
    } else {
      var pag = a.unidade === 'paginas';
      partes = [cont(a.feitas, pag ? 'página lida' : 'aula concluída', pag ? 'páginas lidas' : 'aulas concluídas', 'qm-lidas'), cont(resta, 'restante', 'restantes')];
    }
    if (grade) { grade.setAttribute('role', 'img'); grade.setAttribute('aria-label', partes.map(function (x) { return x.textContent; }).join(', ')); }
    var titulo = !total ? 'Nenhum estudo lançado nesta meta' : questoes ? (a.qtd ? UI.fmtNum(a.qtd) + (a.qtd === 1 ? ' questão' : ' questões') : 'Questões')
      : UI.fmtNum(total) + (a.unidade === 'paginas' ? (total === 1 ? ' página' : ' páginas') : ' aulas');
    if (!total && a.segundos) titulo = 'Esta meta';
    var tempo = el('strong', { class: 'qm-tempo', 'data-disc': d.id, 'data-base': a.segundos });
    // Assuntos numerados, em duas colunas. Na box da meta atual a lista tem sempre a altura de 2 linhas e rola: a
    // quantidade de assuntos não muda o tamanho da box. Um só fica na mesma linha do título.
    var ass = a.assuntos, no0 = null;
    var listaAss = !ass.length ? null : el('div', { class: 'qm-lista' + (ass.length === 1 ? ' um' : '') }, [
      el('div', { class: 'qm-lista-titulo', text: 'Assuntos' + (ass.length > 1 ? ' · ' + ass.length : '') }),
      el('ol', { class: 'qm-assuntos', tabindex: cron && ass.length > 2 ? '0' : null }, ass.map(function (n, k) {
        return el('li', { class: n.sub ? 'sub' : '', title: n.nome }, [ass.length > 1 ? el('span', { class: 'qm-num', text: String(k + 1).padStart(2, '0') }) : null, el('span', { text: n.nome })]);
      }))
    ]);
    if (etiquetas) { no0 = etiquetasAssuntos(ass); listaAss = null; }
    var no = el('div', { class: 'qm' }, [
      grade,
      el('div', { class: 'qm-numeros' }, [
        el('span', { class: 'qm-partes' }, [el('strong', { class: 'qm-titulo', text: titulo }), total ? partes : null,
          questoes && a.feitas ? el('span', null, [el('strong', { text: Math.round(a.certas / a.feitas * 100) + '%' }), ' de acerto']) : null]),
        cron ? null : el('span', { class: 'qm-relogio', title: 'Estudos lançados nesta meta, mais o cronômetro em andamento' }, [UI.icone('relogio'), 'Tempo gasto ', tempo])
      ]),
      cron ? cron(tempo) : null,
      listaAss
    ]);
    tempoDaMeta(tempo);
    no.etiquetas = no0;
    return no;
  }
  // Assuntos em etiquetas, logo abaixo da tarefa: até 2 linhas (estimadas pelo tamanho dos nomes); o resto fica em
  // "+N assuntos ›", que mostra todos ao clicar.
  function etiquetasAssuntos(ass) {
    if (!ass || !ass.length) return null;
    var varios = ass.length > 1, usado = 110, limite = 2 * 640 - 120, cabem = 0;
    ass.forEach(function (n, k) { usado += n.nome.length * 6.8 + (varios ? 62 : 34); if (usado <= limite) cabem = k + 1; });
    cabem = Math.max(1, cabem);
    if (cabem === ass.length - 1 && usado - limite < 140) cabem = ass.length;
    function item(n, k) { return el('span', { class: 'qm-et' + (n.sub ? ' sub' : ''), title: n.nome }, [varios ? el('b', { text: String(k + 1).padStart(2, '0') }) : null, n.nome]); }
    var no = el('div', { class: 'qm-etiquetas' }, [el('span', { class: 'qm-et-titulo', text: 'Assuntos' + (varios ? ' · ' + ass.length : '') })]);
    ass.slice(0, cabem).forEach(function (n, k) { no.appendChild(item(n, k)); });
    if (cabem < ass.length) {
      var resto = ass.length - cabem;
      var mais = el('button', { type: 'button', class: 'qm-et-mais', text: '+' + resto + (resto === 1 ? ' assunto' : ' assuntos') + ' ›', title: 'Mostrar todos os assuntos',
        onclick: function () { mais.remove(); ass.slice(cabem).forEach(function (n, j) { no.appendChild(item(n, cabem + j)); }); } });
      no.appendChild(mais);
    }
    return no;
  }
  // Lançado + o cronômetro, se ele estiver contando a meta desta matéria.
  function tempoDaMeta(n) { n.textContent = fmtHoras((Number(n.dataset.base) || 0) + Sessao.segundosDaMeta(n.dataset.disc)); }
  setInterval(function () {
    document.querySelectorAll('.qm-tempo').forEach(tempoDaMeta);
    var c = Sessao.cronometro();
    document.querySelectorAll('.qc-relogio').forEach(function (n) { n.textContent = UI.fmtDuracao(c ? c.segundos : 0); });
  }, 1000);

  // Cronômetro dentro da box: o mesmo da barra do topo. Parado → Iniciar; contando → Pausar; pausado → Retomar.
  // Se ele estiver contando outra coisa (estudo extra, Anki, outra matéria), o painel diz o que é.
  function painelCron(d, opMeta, semMeta) {
    return function (tempo) {
      var no = el('div', { class: 'qc' });
      no.desenhar = function () {
        var c = Sessao.cronometro(), desta = !!(c && c.daMeta && c.disciplinaId === d.id), botoes;
        no.className = 'qc' + (c ? c.rodando ? ' rodando' : ' pausado' : '');
        if (!c) {
          var iniciar = UI.botao('Iniciar cronômetro', function () { if (opMeta) Sessao.iniciarCronometro(Object.assign({}, opMeta)); }, 'btn-primario', 'play');
          if (!opMeta) { iniciar.disabled = true; iniciar.title = semMeta; }
          botoes = [iniciar];
        } else {
          botoes = [c.rodando ? UI.botao('Pausar', Sessao.pausarCronometro, 'btn-primario', 'pausa') : UI.botao('Retomar', Sessao.retomarCronometro, 'btn-primario', 'play'),
            UI.botao('Finalizar e lançar', Sessao.finalizarCronometro, 'btn-secundario')];
        }
        no.innerHTML = '';
        no.appendChild(el('div', { class: 'qc-estado', text: (!c ? 'Cronômetro parado' : c.rodando ? 'Contando' : 'Pausado') + (c && !desta ? ': ' + c.nome : '') }));
        no.appendChild(el('div', { class: 'qc-relogio', text: UI.fmtDuracao(c ? c.segundos : 0) }));
        no.appendChild(el('div', { class: 'qc-acoes' }, botoes));
        no.appendChild(el('div', { class: 'qc-rotulo', title: 'Estudos lançados nesta meta, mais o cronômetro em andamento' }, ['Tempo gasto nesta meta ', tempo]));
        tempoDaMeta(tempo);
      };
      no.desenhar();
      return no;
    };
  }
  document.addEventListener('cronometro', function () { document.querySelectorAll('.qc').forEach(function (n) { if (n.desenhar) n.desenhar(); }); });

  // ---------- Próxima matéria ----------
  function cartaoProxima() {
    var c = Dados.db.ciclo;
    var item = Dados.proximaDoCiclo();
    if (!item) {
      return el('section', { class: 'painel proxima vazia' }, [
        el('div', { class: 'rotulo-secao', text: 'Meta atual' }),
        el('p', { class: 'vazio-destaque', text: 'Monte seu ciclo de estudos' }),
        el('p', { class: 'data-fraca', text: 'Defina a sequência de matérias (pode repetir) e o programa mostra aqui qual é a próxima. Cada estudo lançado da matéria da vez avança o ciclo.' }),
        Dados.disciplinas().length
          ? UI.botao('Montar ciclo', editarCiclo, 'btn-primario')
          : el('a', { class: 'btn btn-primario', href: '#/teoria', text: 'Cadastrar disciplinas primeiro' })
      ]);
    }
    var d = Dados.disciplina(item.disciplinaId);
    var p = Dados.progressoTeoria(d.id);
    var q = Dados.statsQuestoes(d.id, true);
    var anot = Dados.ultimaAnotacao(d.id);
    var modo = Dados.modoDeEstudo(d.id);
    var rec = recomendacao(d, modo), opMeta = rec ? rec.opMeta : null;
    var semMeta = 'Faça primeiro o cadastro indicado na recomendação';
    var lancar = UI.botao('Lançar meta', function () { if (opMeta) Sessao.abrir(Object.assign({}, opMeta)); }, 'btn-primario', 'play');
    if (!opMeta) { lancar.disabled = true; lancar.title = semMeta; }
    var qm = rec ? quadroMeta(d, painelCron(d, opMeta, semMeta), true) : null;

    return el('section', { class: 'painel proxima', style: { borderTopColor: d.cor } }, [
      el('div', { class: 'proxima-topo' }, [
        el('div', { class: 'rotulo-secao', text: 'Meta atual' }),
        el('span', { class: 'data-fraca', text: (c.posicaoAtual + 1) + 'º de ' + c.itens.length + ' no ciclo · volta ' + ((c.voltas || 0) + 1) })
      ]),
      el('div', { class: 'proxima-nome' }, [
        el('h2', { class: 'materia-clicavel', text: d.nome, tabindex: '0', role: 'button', title: 'Ver o processo desta matéria',
          onclick: function () { verProcesso(d); },
          onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); verProcesso(d); } } }),
        seloModo(modo),
        el('div', { class: 'proxima-cantos' }, [refazerCanto(d, opMeta), (rec && rec.canto) || null])
      ]),
      linhaDoGrupo(d),
      el('div', { class: 'proxima-dados' }, [
        el('span', null, ['Teoria ', el('strong', { text: UI.fmtPct(p.pct) + ' (' + p.feitos + '/' + p.total + ')' })]),
        el('span', null, ['Acerto ', q.feitas ? [UI.acerto(q.pct, q.feitas), ' de ' + UI.fmtNum(q.feitas)] : el('strong', { text: '—' })]),
        el('span', null, ['Último estudo ', el('strong', { text: UI.haQuanto(Dados.idsDaUnidade(d.id).map(function (id) { return Dados.ultimoEstudo(id); }).filter(Boolean).sort().pop() || null).replace(/^\S/, function (x) { return x.toLowerCase(); }) })])
      ]),
      rec,
      qm ? qm.etiquetas : null,
      qm,
      andamentoAtual(d, modo),
      anot ? UI.blocoAnotacao(anot, { teoria: 'Teoria', questoes: 'Questões', revisao: 'Revisão' }[anot.tipo]) : null,
      el('div', { class: 'proxima-acoes' }, [
        lancar,
        UI.botao('Pular', function () { Dados.avancarCiclo(1); App.atualizar(); }, 'btn-secundario'),
        el('span', { class: 'proxima-links' }, [
          el('button', { type: 'button', class: 'link', text: 'Ver teoria', onclick: function () { verTeoria(d); } }), ' · ',
          el('button', { type: 'button', class: 'link', text: 'Ver cadernos', onclick: function () { verCadernos(d); } }), ' · ',
          el('button', { type: 'button', class: 'link', text: 'Ver processo', onclick: function () { verProcesso(d); } })
        ])
      ])
    ]);
  }

  // Grupo de matérias: quais são estudadas juntas nele.
  function linhaDoGrupo(d) {
    var ms = d.ehGrupo ? Dados.membrosFundidos(d.id) : [];
    if (!ms.length) return null;
    return el('div', { class: 'grupo-membros', title: 'Matérias estudadas juntas no Modo Revisão' }, ms.map(function (m) {
      return el('span', null, [el('span', { class: 'bolinha', style: { background: m.cor } }), m.nome]);
    }));
  }

  // Modo Leitura (teoria + baterias dos Cadernos de Teoria + baterias de erros) enquanto não terminar;
  // depois, Modo Revisão com os pontos fracos das Estatísticas.
  // O Modo Revisão vale quando o Modo Leitura termina ou quando foi escolhido antes, na aba Teoria.
  function recomendacao(d, modo) {
    if (modo.modo === 'revisao') return recomendacaoRevisao(d);
    return modo.plano.blocos ? recomendacaoLeitura(d, modo.plano) : null;
  }

  function seloModo(modo) {
    return modo.modo === 'revisao'
      ? el('span', { class: 'selo-modo revisao', title: modo.escolhido ? 'Modo Revisão escolhido na aba Teoria (o Modo Leitura não foi concluído)' : 'Teoria e todas as baterias concluídas' }, 'Modo Revisão')
      : el('span', { class: 'selo-modo leitura', title: 'Teoria e baterias de questões em andamento' }, 'Modo Leitura');
  }

  function textoEtapa(it) {
    if (it.tipo === 'teoria') return it.numPdf ? 'Estudar a teoria do PDF ' + it.numPdf + ' do ' + it.bloco.nome : 'Estudar Teoria do ' + it.bloco.nome;
    if (it.tipo === 'pdf' && it.parte === 'revisao') return 'Revisar ' + it.qtd + ' questões do ' + it.bloco.nome;
    if (it.tipo === 'pdf' && it.parte === 'bateria') return 'Resolver a bateria de ' + it.qtd + ' questões ' + Dados.tituloPdf(it.chave).replace(/^Bateria /, '');
    if (it.tipo === 'favoritas') {
      var alvo = it.grupo === 'duvidas' ? 'em que fiquei em dúvida' : 'que errei 2x ou mais';
      var resta = it.qtd ? it.qtd - it.feitas : 0;
      return it.feitas && resta > 0
        ? 'Terminar ' + (resta === 1 ? 'a questão restante' : 'as ' + resta + ' questões restantes') + ' das favoritadas ' + alvo
        : 'Resolver as questões favoritadas ' + alvo;
    }
    if (it.tipo === 'anotacoes') return 'Resolver as questões com anotações';
    if (it.tipo === 'pdf') return it.parte === 'erradas' ? 'Refazer as ' + Dados.tituloPdf(it.chave).replace(/^Questões /, 'questões ') : 'Resolver ' + (it.parte === 'todas' ? '' : 'as ') + Dados.tituloPdf(it.chave).replace(/^Questões /, 'questões ').replace(/^Todas /, 'todas ') + (it.parte === 'aula' ? '' : ' (PDF)');
    if (it.tipo === 'erros') return 'Realizar a bateria de erros ' + (it.par.blocos.length === 1 ? 'do ' : 'dos ') + Dados.nomePar(it.par);
    return 'Realizar a ' + it.numero + 'ª bateria de questões do ' + it.bloco.nome;
  }

  function linkCaderno(c) {
    return c.link
      ? el('a', { class: 'rec-caderno', href: c.link, target: '_blank', rel: 'noopener noreferrer' }, [c.nome, UI.icone('externo', 'icone-pequeno')])
      : el('span', { class: 'rec-caderno', text: c.nome });
  }

  function recomendacaoLeitura(d, plano) {
    var atual = plano.pendentes[0];
    var depois = plano.pendentes[1];
    var feitas = plano.itens.length - plano.pendentes.length;
    var detalhe, acao, op = null, cadTopo = null; // cadTopo: o caderno da etapa (botão do TEC ao lado do título)
    var info = null, botaoLer = null; // info: a linha embaixo do título; botaoLer: Abrir PDF (à direita)

    if (atual.tipo === 'anotacoes') {
      // Última meta do Modo Leitura: o caderno de questões com anotações (pasta de favoritadas).
      var ca = atual.caderno;
      if (!ca) {
        detalhe = el('p', { class: 'data-fraca' }, ['Monte no TEC o caderno com as questões em que você fez anotações e ',
          el('a', { href: '#/questoes/' + d.id, text: 'cadastre-o na pasta "' + Dados.NOME_PASTA_FAVORITAS + '" (grupo "Questões com anotações")' }), '.']);
      } else {
        detalhe = el('div', { class: 'rec-bateria' }, [
          el('div', { class: 'rec-bateria-linha' }, [el('span', { class: 'rec-faltam', text: atual.feitas ? atual.feitas + ' questões lançadas' : 'Resolva todas as questões do caderno' })]),
          el('p', { class: 'data-fraca', text: 'Ao lançar, marque "Finalizei este caderno" quando terminar.' })
        ]);
        cadTopo = ca;
        op = { tipo: 'questoes', cadernoIds: [ca.id] };
      }
    } else if (atual.tipo === 'pdf') {
      // Questões do próprio PDF: as aulas do bloco (ou dos blocos, nas erradas) e acertos/erros ao lançar.
      var aulasPdf = [];
      atual.blocos.forEach(function (b) { Dados.aulasDe(b.id).forEach(function (a) { if (a.tipo === 'pdf') aulasPdf.push(a); }); });
      info = atual.parte === 'erradas' ? [el('strong', { text: atual.qtd + (atual.qtd === 1 ? ' questão errada' : ' questões erradas') }), ' nas questões do PDF ' + (atual.blocos.length === 1 ? 'deste bloco' : 'destes blocos')]
        : aulasPdf.length === 1 ? ['Questões do próprio material: ', el('strong', { text: Dados.nomeAula(aulasPdf[0]) })] : 'Questões do próprio material da aula';
      if (atual.aula) { aulasPdf = [atual.aula]; info = ['Questões do próprio PDF: ', el('strong', { text: Dados.nomeAula(atual.aula) })]; }
      if (atual.prog) {
        // Respondidas no programa: o botão abre as questões, com o cronômetro da meta.
        var sp = Dados.situacaoPdf(atual.chave);
        if (atual.parte === 'aula') info = [el('strong', { text: Dados.nomeAula(atual.aula) }), ' · ' + atual.qtd + ' questões' + (atual.totalPdf > atual.qtd ? ' (sorteadas das ' + atual.totalPdf + ' do PDF)' : atual.ineditas ? ' (' + atual.ineditas + ' inéditas)' : '')];
        else if (atual.parte === 'revisao') info = 'Questões aleatórias dos PDFs do ' + atual.bloco.nome + ', visto 3 blocos atrás';
        else if (atual.parte === 'bateria') info = ['Sorteadas dos PDFs ' + (atual.blocos.length === 1 ? 'do bloco' : 'destes blocos'), atual.jaErradas ? [', com ' + (atual.jaErradas === 1 ? 'a ' : 'as '), el('strong', { text: atual.jaErradas + (atual.jaErradas === 1 ? ' que você já errou' : ' que você já errou') })] : null];
        if (sp.lancarCertas + sp.lancarErradas) info = [].concat(info, ' · ' + (sp.lancarCertas + sp.lancarErradas) + ' respondidas, a lançar');
        aulasPdf = [];
        acao = UI.botao(sp.feitas ? 'Continuar as questões' : 'Resolver as questões', function () { QuestoesPdf.comecar(atual.chave, Object.assign({ daMeta: true, disciplinaId: d.id }, op)); }, 'btn-primario', 'play');
      } else if (atual.parte === 'aula') {
        detalhe = el('p', { class: 'data-fraca' }, [PdfsDados.temPdf(atual.aula.id) ? 'O programa não reconheceu questões neste PDF: resolva nele e lance os totais. ' : 'Envie o PDF na aba Teoria para responder as questões no programa, ou resolva fora e lance os totais. ',
          el('button', { type: 'button', class: 'link', text: 'Este PDF não tem questões', onclick: function () { Dados.definirSemQuestoes(atual.aula.id, true); App.atualizar(); UI.aviso('Etapa retirada. Para desfazer, vá à aula na aba Teoria.'); } })]);
      }
      if (aulasPdf.length === 1 && PdfsDados.temPdf(aulasPdf[0].id)) botaoLer = el('a', { class: 'rc-tec', href: '#/leitor/' + aulasPdf[0].id }, [UI.icone('livro'), 'Abrir PDF']);
      if (aulasPdf.length > 1) detalhe = el('div', null, [
        el('ul', { class: 'rec-topicos' }, aulasPdf.slice(0, 4).map(function (a) {
          var ler = PdfsDados.temPdf(a.id) ? el('a', { class: 'btn btn-ler rec-abrir-pdf', href: '#/leitor/' + a.id }, [UI.icone('livro'), 'Abrir PDF']) : null;
          return el('li', null, [a.link ? el('a', { href: a.link, target: '_blank', rel: 'noopener noreferrer', text: Dados.nomeAula(a) }) : Dados.nomeAula(a), ler]);
        }).concat(aulasPdf.length > 4 ? [el('li', { class: 'data-fraca', text: '+ ' + (aulasPdf.length - 4) + ' PDFs' })] : []))
      ]);
      op = { tipo: 'questoes', pdf: { chave: atual.chave, parte: atual.parte, titulo: Dados.tituloPdf(atual.chave), prog: atual.prog || undefined, qtd: atual.parte === 'erradas' ? atual.qtd : 0 } };
    } else if (atual.tipo === 'favoritas') {
      var cf = atual.caderno;
      if (!cf) {
        detalhe = el('p', { class: 'data-fraca' }, ['Ainda não há o caderno de ' + Dados.GRUPOS_FAVORITAS[atual.grupo].toLowerCase() + '. ',
          el('a', { href: '#/questoes/' + d.id, text: 'Cadastre-o na pasta "' + Dados.NOME_PASTA_FAVORITAS + '"' }), '.']);
      } else {
        info = ['Antes de iniciar a teoria do ', el('strong', { text: atual.bloco.nome }), ' · caderno ', el('strong', { text: cf.nome }), atual.qtd ? '' : '. Ao lançar, informe quantas questões o caderno tem agora.'];
        cadTopo = cf;
        acao = [
          !atual.feitas ? UI.botao('Caderno sem questões', function () {
            Dados.marcarRodadaVazia(cf.id, atual.bloco.id, true);
            App.atualizar();
            UI.aviso('Rodada pulada. Para desfazer, vá ao caderno na aba Questões.');
          }, 'btn-secundario') : null
        ];
        op = { tipo: 'questoes', cadernoIds: [cf.id] };
      }
    } else if (atual.tipo === 'erros') {
      var ce = atual.caderno;
      if (!ce) {
        detalhe = el('p', { class: 'data-fraca' }, ['Monte no TecConcursos um caderno com as questões que você errou nas baterias ' +
          (atual.par.blocos.length === 1 ? 'deste bloco' : 'destes blocos') + ' e ',
          el('a', { href: '#/questoes/' + d.id, text: 'cadastre-o na pasta "' + Dados.NOME_PASTA_ERROS + '"' }), '.']);
      } else if (!atual.qtd) {
        detalhe = el('p', { class: 'data-fraca' }, ['Informe o total de questões do caderno "' + ce.nome + '" ',
          el('a', { href: '#/questoes/' + d.id, text: 'em Questões' }), '.']);
      } else {
        info = ['Caderno ', el('strong', { text: ce.nome }), ' · ' + atual.qtd + (atual.qtd === 1 ? ' questão' : ' questões')];
        cadTopo = ce;
        op = { tipo: 'questoes', cadernoIds: [ce.id] };
      }
    } else if (atual.tipo === 'teoria') {
      // PDF com todas as páginas lançadas mas não concluído (ex.: trocado, somando as páginas do antigo) e com o
      // marcador do leitor: a leitura passa a valer pela página do marcador (gravado uma vez; depois somam as sessões).
      atual.aulas.forEach(function (a) {
        if (a.concluido || !window.Leitor || !Leitor.marcador) return;
        var l = Dados.leituraAula(a), m = Leitor.marcador(a.id);
        if (l.total && !l.faltam && m && m.pagina) Dados.ajustarLeituraAula(a.id, Math.min(m.pagina, l.total) - 1);
      });
      var faltam = atual.aulas.filter(function (a) { return !a.concluido; });
      // A meta (terminar a teoria do bloco) pode exigir várias tarefas; com páginas por tarefa, mostra só o pedaço seguinte (ex.: PDF 00, págs. 21 a 40).
      var metasT = Dados.metasDaTeoria(atual.aulas), ppm = Dados.paginasPorMeta(), estaMeta = ppm && metasT.length ? metasT[0] : null;
      function textoAula(a) {
        var l = Dados.leituraAula(a);
        var paginas = !l.total ? '' : !l.lidas ? l.total + ' págs.'
          : l.faltam ? 'faltam ' + l.faltam + ' de ' + l.total + ' págs. (da ' + l.inicio + 'ª à ' + l.total + 'ª)'
          : 'as ' + l.total + ' págs. já foram lançadas; falta marcar como concluída';
        return Dados.nomeAula(a) + (a.curso ? ' · ' + a.curso : '') + (paginas ? ' · ' + paginas : '');
      }
      // Só o que ler agora (as páginas estão nos quadradinhos embaixo); o botão Abrir PDF fica à direita.
      if (!atual.aulas.length) detalhe = el('p', { class: 'data-fraca' }, ['Este bloco ainda não tem aulas. ', el('a', { href: '#/teoria/' + d.id, text: 'Cadastre-as no Controle de Teoria' }), '.']);
      else if (estaMeta) {
        info = [el('strong', { text: 'Nesta tarefa: ' }), estaMeta.aulas.map(function (u) {
              return u.de ? 'ler ' + (u.ate - u.de + 1) + ' págs. do ' + Dados.nomeAula(u.aula) + ' (da ' + u.de + 'ª à ' + u.ate + 'ª)'
                : u.lido ? 'concluir o ' + Dados.nomeAula(u.aula) + ' (todas as ' + Dados.totalPaginas(u.aula) + ' págs. já lançadas)'
                : Dados.nomeAula(u.aula);
        }).join(' · ') + (metasT.length > 1 ? ' · ' + metasT.length + ' tarefas para terminar a meta' : '')];
        var uLer = estaMeta.aulas.filter(function (x) { return PdfsDados.temPdf(x.aula.id); })[0];
        if (uLer) botaoLer = el('a', { class: 'rc-tec', href: '#/leitor/' + uLer.aula.id + (uLer.de ? '/' + uLer.de : '') }, [UI.icone('livro'), 'Abrir PDF']);
      } else {
        info = faltam.length === 1 ? textoAula(faltam[0]) : faltam.length + ' aulas para concluir';
        var aLer = faltam.filter(function (x) { return PdfsDados.temPdf(x.id); })[0];
        if (aLer) botaoLer = el('a', { class: 'rc-tec', href: '#/leitor/' + aLer.id }, [UI.icone('livro'), 'Abrir PDF']);
      }
      if (atual.aulas.length) op = { tipo: 'teoria', aulaIds: (estaMeta ? estaMeta.aulas.map(function (u) { return u.aula; }) : faltam).map(function (a) { return a.id; }) };
    } else if (!atual.caderno) {
      detalhe = el('p', { class: 'data-fraca' }, ['Este bloco ainda não tem caderno. ',
        el('a', { href: '#/questoes/' + d.id, text: 'Cadastre-o na pasta "' + Dados.NOME_PASTA_TEORIA + '"' }), '.']);
    } else if (!atual.bateria || !atual.bateria.qtd) {
      detalhe = el('p', { class: 'data-fraca' }, ['Informe o total de questões do caderno "' + atual.caderno.nome + '" ',
        el('a', { href: '#/questoes/' + d.id, text: 'em Questões' }), ' para dividir as baterias.']);
    } else {
      var c = atual.caderno;
      info = ['Caderno ', el('strong', { text: c.nome }), ' · ' + atual.bateria.qtd + (atual.bateria.qtd === 1 ? ' questão' : ' questões')];
      cadTopo = c;
      op = { tipo: 'questoes', cadernoIds: [c.id] };
    }

    // Antes das questões do Modo Leitura (menos as favoritadas): 10 min de revisão no Anki do assunto, dentro do
    // tempo da meta. Com o cronômetro da meta, um aviso toca aos 10 min (Sessao: contexto.ankiAntes).
    var ankiAntes = !!(op && op.tipo === 'questoes' && atual.tipo !== 'favoritas');
    if (ankiAntes) op.ankiAntes = true;
    // Erros de todos os blocos (fim do Modo Leitura) e favoritadas: aproveitar as questões para aprimorar o resumo.
    var todosOsErros = (atual.tipo === 'erros' && atual.par && atual.par.blocos.length === plano.blocos) ||
      (atual.tipo === 'pdf' && atual.parte === 'erradas' && plano.blocos > 1 && atual.blocos.length === plano.blocos);
    var resumoAviso = todosOsErros ? avisoResumo(d, 'Estas são as questões que você errou em todo o Modo Leitura: o melhor material para completar o resumo antes do Modo Revisão.')
      : atual.tipo === 'favoritas' ? avisoResumo(d, 'As dúvidas mostram o que o resumo ainda não explica bem.') : null;
    var no = comMeta(op, d, el('div', { class: 'recomendacao rc-compacta rc-c rec-' + corEtapa(atual) }, [
      el('div', { class: 'rc-lin' }, [
        el('div', { class: 'rc-txt' }, [
          el('span', { class: 'rc-tipo', text: rotuloEtapa(atual) }),
          el('strong', { class: 'rec-titulo', text: textoEtapa(atual) }),
          info ? el('div', { class: 'rc-det' }, info) : null
        ]),
        el('div', { class: 'rc-botoes' }, [botaoLer, cadTopo ? botaoTec(cadTopo, true) : null, acao])
      ]),
      resumoAviso,
      detalhe,
      el('div', { class: 'rc-rodape' }, [
        el('span', { class: 'rec-depois-rotulo', text: 'Em seguida' }),
        el('span', { text: depois ? textoEtapa(depois) : 'Fim do Modo Leitura: a matéria passa para o Modo Revisão.' }),
        el('span', { class: 'rc-volta', title: plano.questoesPdf ? 'Questões do PDF (o TEC entra no Modo Revisão)' : plano.numBaterias + ' baterias por bloco', text: '· ' + feitas + ' de ' + plano.itens.length + ' etapas concluídas' })
      ])
    ]));
    // Os 10 min de Anki ficam fora da tarefa, no canto ao lado do nome da matéria.
    no.canto = ankiAntes ? recAnki(d, atual, op) : null;
    return no;
  }
  function rotuloEtapa(it) {
    return it.tipo === 'teoria' ? 'Teoria' : it.tipo === 'favoritas' ? 'Favoritadas' : it.tipo === 'erros' ? 'Bateria de erros' : it.tipo === 'anotacoes' ? 'Anotações'
      : it.tipo === 'pdf' ? (it.parte === 'erradas' ? 'Erradas do PDF' : it.parte === 'bateria' ? 'Bateria sortida' : it.parte === 'revisao' ? 'Revisão' : 'Questões do PDF') : 'Bateria de questões';
  }

  // Quadro dos 10 min de Anki antes das questões, com a revisão no próprio programa (aba Anki): os cards dos blocos
  // da etapa, juntos (bateria → o bloco; erros de um par → os 2 blocos; erros de todos → todos; PDF → os blocos da parte).
  function recAnki(d, atual, op) {
    var bs = atual.tipo === 'erros' ? atual.par.blocos : atual.blocos ? atual.blocos : atual.bloco ? [atual.bloco] : [];
    var ids = window.AnkiDados ? AnkiDados.idsDosBlocos(bs.map(function (b) { return b.id; })) : [];
    var c = ids.length ? AnkiDados.contar(ids) : null;
    var href = '#/anki/estudar/meta/' + bs.map(function (b) { return b.id; }).join(',');
    function revisar() {
      if (!Sessao.cronometroAtivo()) Sessao.iniciarCronometro(Object.assign({ daMeta: true, disciplinaId: d.id }, op));
      location.hash = href;
    }
    var nomes = bs.length > 1 ? Dados.nomePar({ blocos: bs }) : bs[0] ? bs[0].nome : 'Bloco';
    var detalheC = ids.length ? (c.vencido + c.novo ? (c.vencido + c.novo) + ' para revisar agora' + (c.vencido ? ' (' + c.vencido + ' vencidos, ' + c.novo + ' novos)' : '') : 'tudo em dia') +
      (c.aprendendo + c.emdia ? ' · ' + (c.aprendendo + c.emdia) + ' já revisados, ainda não vencidos' : '') : '';
    var curto = ids.length ? (c.vencido + c.novo ? (c.vencido + c.novo) + ' para revisar' : 'tudo em dia')
      : window.AnkiDados && !AnkiDados.pronto() ? 'carregando os cards…' : 'sem cards neste aparelho';
    var botao = ids.length ? UI.botao('Revisar', revisar, 'btn-primario btn-anki', 'play') : el('a', { class: 'rz-anki-imp', href: '#/anki', text: 'Importar .apkg' });
    if (ids.length) botao.title = 'Revisar no programa: ' + detalheC;
    return el('div', { class: 'rz-anki', title: 'Antes das questões: 10 min de Anki dos cards ' + (bs.length > 1 ? 'dos ' : 'do ') + nomes + '. Contam no tempo da meta; com o cronômetro, um aviso toca quando for hora das questões.' }, [
      UI.icone('cartas'),
      el('span', { class: 'rz-anki-txt' }, [el('span', null, [el('strong', { text: '10 min de Anki' }), ' antes']), el('small', { text: nomes + ' · ' + curto })]),
      botao
    ]);
  }

  // Quadro "Aproveite para aprimorar o resumo" (erros de todos os blocos e favoritadas), com o atalho para o resumo.
  function avisoResumo(d, porque) {
    return el('div', { class: 'resumo-aviso', title: 'A cada questão errada ou com dúvida, registre no resumo de ' + d.nome + ' o ponto que causou o erro (regra, exceção, pegadinha). ' + porque }, [
      UI.icone('lapis'),
      el('span', null, [el('strong', { text: 'Aprimore o resumo:' }), ' registre o ponto de cada erro ou dúvida.']),
      botaoResumo(d)
    ]);
  }

  // A recomendação guarda o que o botão "Lançar meta" deve abrir (null: falta cadastrar algo antes).
  function comMeta(op, d, n) {
    n.opMeta = op ? Object.assign({ daMeta: true, disciplinaId: d.id }, op) : null;
    return n;
  }

  // ---------- Erradas da tarefa anterior (Modo Revisão) ----------
  // Antes da tarefa do momento, as questões erradas na tarefa anterior da matéria: cada uma abre o TEC numa janela ao
  // lado (sempre a mesma) e você marca se acertou. As que errar de novo voltam antes da próxima tarefa.
  function abrirQuestaoTec(link) {
    var w = Math.round(screen.availWidth / 2);
    var j = window.open(link, 'questao-tec', 'width=' + w + ',height=' + screen.availHeight + ',left=' + (screen.availWidth - w) + ',top=0');
    if (j) try { j.focus(); } catch (e) { /* outra janela */ }
  }
  function pedirLinksErradas(d, sessao, erros) {
    var campo = el('textarea', { rows: 6, placeholder: 'https://www.tecconcursos.com.br/questoes/1234567\nhttps://www.tecconcursos.com.br/questoes/2345678\n(ou só os números, um por linha)' });
    var lidos = el('div', { class: 'data-fraca' });
    campo.addEventListener('input', function () { var n = Dados.numerosTec(campo.value).length; lidos.textContent = n ? n + (n === 1 ? ' questão reconhecida' : ' questões reconhecidas') + (erros ? ' de ' + erros + ' erradas' : '') : ''; });
    UI.modal('Erradas para refazer — ' + d.nome, [
      el('p', { class: 'modal-desc', text: (erros ? 'Você errou ' + erros + (erros === 1 ? ' questão' : ' questões') + ' nesta tarefa. ' : '') + 'Cole os links das erradas (do TEC, um por linha ou todos juntos): elas serão refeitas antes da próxima tarefa de ' + d.nome + '.' }),
      UI.campo('Links das questões', campo), lidos
    ], [
      sessao ? { texto: 'Não vou refazer', classe: 'btn-secundario btn-esquerda', acao: function () { Dados.dispensarErradas(sessao.id); App.atualizar(); } } : null,
      { texto: 'Depois', classe: 'btn-secundario' },
      { texto: 'Salvar', classe: 'btn-primario', acao: function () {
        if (!Dados.numerosTec(campo.value).length) { lidos.textContent = 'Não achei nenhum link de questão do TEC (…tecconcursos.com.br/questoes/NÚMERO).'; campo.focus(); return false; }
        var r = Dados.adicionarErradas(d.id, sessao ? sessao.id : null, campo.value);
        App.atualizar();
        UI.aviso(r.novas ? r.novas + (r.novas === 1 ? ' questão para refazer' : ' questões para refazer') : 'Essas questões já estavam na lista');
      } }
    ].filter(Boolean), { icone: 'link' });
  }
  // Painel das erradas dentro do programa: a questão do TEC num quadro (com o seu login do TEC no navegador), a lista ao
  // lado e as marcações. Se o TEC não abrir no quadro, "Abrir numa janela" abre a mesma questão fora.
  var painelRf = null;
  function fecharPainelRefazer() {
    if (!painelRf) return;
    painelRf.no.remove(); document.removeEventListener('keydown', painelRf.teclas, true);
    document.body.classList.remove('rf-painel-aberto'); painelRf = null;
    App.atualizar();
  }
  function painelRefazer(d, chave, op) {
    if (painelRf) fecharPainelRefazer();
    if (op && window.Sessao && !Sessao.cronometroAtivo()) Sessao.iniciarCronometro(Object.assign({ daMeta: true, disciplinaId: d.id }, op));
    var quadro = el('iframe', { class: 'rf-quadro', title: 'Questão do TEC', allow: 'clipboard-write; fullscreen' });
    var nums = el('div', { class: 'rf-nums' }), barra = el('div', { class: 'rf-barra' }), atual = chave, carregada = '';
    function lista() { return Dados.erradasParaRefazer(d.id); }
    function mostrar() {
      var ls = lista(), x = ls.filter(function (y) { return y.chave === atual; })[0] || ls.filter(function (y) { return !y.feita; })[0] || ls[0];
      if (!x) { fecharPainelRefazer(); return; }
      atual = x.chave;
      if (carregada !== x.link) { quadro.src = x.link; carregada = x.link; }
      var falta = ls.filter(function (y) { return !y.feita; }).length, i = ls.indexOf(x);
      // As erradas como números no topo: verde = acertou, vermelho = errou de novo, contorno azul = a que está aberta.
      nums.innerHTML = '';
      ls.forEach(function (y, k) {
        var dica = 'Questão ' + y.num + (y.feita ? (y.ok ? ' · acertou' : ' · errou de novo') : '') + (y.vezes ? ' · errou ' + y.vezes + '× aqui' : '');
        nums.appendChild(el('button', { type: 'button', class: 'rf-n' + (y.chave === atual ? ' atual' : '') + (y.feita ? (y.ok ? ' ok' : ' no') : ''), title: dica, 'aria-label': dica, text: String(k + 1), onclick: function () { atual = y.chave; mostrar(); } }));
      });
      nums.hidden = ls.length < 2;
      barra.innerHTML = '';
      barra.appendChild(el('div', { class: 'rf-barra-info' }, [el('strong', { text: 'Questão ' + x.num }), el('span', { text: d.nome + ' · ' + (falta ? 'faltam ' + falta + ' de ' + ls.length : 'todas refeitas') + (x.vezes ? ' · errou ' + x.vezes + '× aqui' : '') })]));
      barra.appendChild(nums);
      barra.appendChild(el('div', { class: 'rf-barra-acoes' }, x.feita ? [
        el('span', { class: 'rf-res ' + (x.ok ? 'ok' : 'no'), text: x.ok ? '✓ Acertou' : '✕ Errou: volta na próxima tarefa' }),
        el('button', { type: 'button', class: 'btn btn-secundario', text: 'Desfazer', onclick: function () { Dados.desfazerErrada(x.chave); mostrar(); } }),
        falta ? el('button', { type: 'button', class: 'btn btn-primario', text: 'Próxima →', onclick: proxima }) : el('button', { type: 'button', class: 'btn btn-primario', text: 'Concluir', onclick: fecharPainelRefazer })
      ] : [
        el('button', { type: 'button', class: 'btn rf-certo', title: 'Acertei (tecla C)', text: '✓ Acertei', onclick: function () { marcar(true); } }),
        el('button', { type: 'button', class: 'btn rf-errado', title: 'Errei de novo (tecla E)', text: '✕ Errei', onclick: function () { marcar(false); } })
      ]));
      barra.appendChild(el('div', { class: 'rf-barra-fim' }, [
        x.feita ? null : el('button', { type: 'button', class: 'link', title: 'Tirar da lista sem refazer', text: 'Tirar da lista', onclick: function () { Dados.tirarErrada(x.chave); mostrar(); } }),
        el('button', { type: 'button', class: 'link', title: 'Se a questão não aparecer aqui, abra numa janela do navegador', text: 'Abrir numa janela', onclick: function () { abrirQuestaoTec(x.link); } }),
        el('button', { type: 'button', class: 'rf-fechar rf-tamanho', title: grande ? 'Voltar ao tamanho normal' : 'Aumentar', 'aria-label': grande ? 'Voltar ao tamanho normal' : 'Aumentar', text: grande ? '⤡' : '⤢', onclick: function () { tamanho(!grande); mostrar(); } }),
        el('button', { type: 'button', class: 'rf-fechar', title: 'Fechar (Esc)', 'aria-label': 'Fechar', text: '✕', onclick: fecharPainelRefazer })
      ]));
    }
    function marcar(ok) { Dados.marcarErrada(atual, ok); mostrar(); }
    function proxima() {
      var ls = lista(), i = ls.map(function (y) { return y.chave; }).indexOf(atual);
      var n = ls.slice(i + 1).concat(ls.slice(0, i)).filter(function (y) { return !y.feita; })[0];
      if (n) { atual = n.chave; mostrar(); } else fecharPainelRefazer();
    }
    // Caixa no centro, com o programa visível em volta; o tamanho escolhido vale para as próximas (neste aparelho).
    var grande = false;
    var no = el('div', { class: 'rf-fundo', onclick: function (e) { if (e.target === no) fecharPainelRefazer(); } },
      el('div', { class: 'rf-painel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Refazer as erradas' }, [barra, quadro]));
    function tamanho(g) { grande = g; no.classList.toggle('grande', g); try { localStorage.setItem('rfGrande', g ? '1' : ''); } catch (x) { /* sem armazenamento */ } }
    try { if (localStorage.getItem('rfGrande')) tamanho(true); } catch (x) { /* sem armazenamento */ }
    function teclas(e) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
      if (e.key === 'Escape') { e.preventDefault(); fecharPainelRefazer(); return; }
      var x = lista().filter(function (y) { return y.chave === atual; })[0];
      if (x && !x.feita && (e.key === 'c' || e.key === 'C')) marcar(true);
      else if (x && !x.feita && (e.key === 'e' || e.key === 'E')) marcar(false);
      else if (x && x.feita && (e.key === 'ArrowRight' || e.key === 'Enter')) { e.preventDefault(); proxima(); }
    }
    document.addEventListener('keydown', teclas, true);
    document.body.appendChild(no); document.body.classList.add('rf-painel-aberto');
    painelRf = { no: no, teclas: teclas };
    mostrar();
  }
  // No canto da box, ao lado do nome da matéria: um quadradinho numerado por errada. Clicar abre a questão no painel,
  // onde se marca, desfaz ou tira da lista. Verde = acertou, vermelho = errou de novo, contorno azul = a próxima.
  function refazerCanto(d, op) {
    var lista = Dados.erradasParaRefazer(d.id), sem = Dados.erradasSemLinks(d.id);
    if (!lista.length && !sem) return null;
    function ligacao(texto, dica, acao) { return el('button', { type: 'button', class: 'link', text: texto, title: dica, onclick: acao }); }
    var semLinks = sem ? [
      ligacao('Colar os links', 'Cole os links das erradas da tarefa anterior para refazê-las antes desta', function () { pedirLinksErradas(d, sem.sessao, sem.erros); }),
      ligacao('Não vou refazer', 'Dispensar estas erradas', function () { Dados.dispensarErradas(sem.sessao.id); App.atualizar(); })
    ] : [];
    if (!lista.length) {
      return el('div', { class: 'rz' }, [el('span', { class: 'rz-rotulo pendente', text: sem.erros + (sem.erros === 1 ? ' errada' : ' erradas') + ' na tarefa anterior' }), semLinks]);
    }
    var falta = lista.filter(function (x) { return !x.feita; }), acertos = lista.filter(function (x) { return x.ok; }).length;
    return el('div', { class: 'rz' }, [
      el('span', { class: 'rz-rotulo' + (falta.length ? ' pendente' : ' pronta'), title: falta.length ? 'Refaça as erradas da tarefa anterior antes desta. As que errar de novo voltam antes da próxima.' : 'Erradas da tarefa anterior refeitas' },
        falta.length ? 'Refazer ' + (falta.length === lista.length ? lista.length : falta.length + ' de ' + lista.length) + (lista.length === 1 ? ' errada' : ' erradas') : [UI.icone('check'), 'Refeitas: ' + acertos + ' de ' + lista.length + (lista.length === 1 ? ' certa' : ' certas')]),
      el('div', { class: 'rz-nums' }, lista.map(function (x, i) {
        var dica = 'Questão ' + x.num + (x.feita ? (x.ok ? ' · acertou' : ' · errou de novo: volta na próxima tarefa') : ' · clique para refazer') + (x.vezes ? ' · errou ' + x.vezes + '× aqui' : '');
        return el('button', { type: 'button', class: 'rz-n' + (x.feita ? (x.ok ? ' ok' : ' no') : x === falta[0] ? ' vez' : ''), title: dica, 'aria-label': (i + 1) + '. ' + dica, text: String(i + 1), onclick: function () { painelRefazer(d, x.chave, op); } });
      }).concat(el('button', { type: 'button', class: 'rz-n mais', title: 'Colar mais links', 'aria-label': 'Colar mais links', text: '+', onclick: function () { pedirLinksErradas(d, null, 0); } }))),
      sem ? el('span', { class: 'rz-sem' }, ['+ ' + sem.erros + ' sem links:', semLinks]) : null
    ]);
  }
  // ---------- Recomendação do Modo Revisão ----------
  // Ciclo: caderno de simulado → favoritadas (dúvidas, depois erradas 2x+) → pontos fracos → próximo simulado.
  // plano.simulado já é o caderno da vez (ou o próximo, quando a etapa atual é favoritadas ou fracos).
  function textoEtapaRevisao(etapa, plano, meta) {
    if (etapa === 'simulado') {
      var cs = plano.simuladosMeta || [], c = cs[0];
      if (plano.sistemaSimulado === 'prova') {
        if (!cs.length) return 'Cadastrar provas para o simulado (pelo menos ' + plano.minimoSimulado + ' questões)';
        return cs.length === 1 ? 'Resolver a prova "' + c.nome + '"' : 'Resolver ' + cs.length + ' provas de simulado (' + plano.simuladosMetaTotal + ' questões)';
      }
      var t = Dados.tipoSimulado(c ? c.tipoSimulado : plano.tipoSimulado);
      return (c ? 'Resolver o simulado "' + c.nome + '"' : 'Cadastrar e resolver um simulado de ' + plano.minimoSimulado + ' questões') + (t ? ' · ' + t[1] : '');
    }
    if (etapa === 'duvidas') return 'Resolver as favoritadas em que fiquei em dúvida' + (meta ? ' (meta ' + meta + ' de ' + Dados.METAS_FAVORITAS.duvidas + ')' : '');
    if (etapa === 'erros2x') return 'Resolver as favoritadas que errei 2x ou mais';
    if (etapa === 'resumo') return 'Ler e complementar o resumo da matéria';
    return 'Revisar os 3 assuntos em que estou mais fraco';
  }

  function linkQuestoes(d, texto) { return el('a', { href: '#/questoes/' + d.id, text: texto }); }

  // Caderno com o link do TEC; sem link, o botão para colar (os cadernos criados pelo programa nascem sem link).
  function cadernoComLink(c, semNome) {
    if (c.link && semNome) return el('a', { class: 'btn btn-secundario btn-colar-link', href: c.link, target: '_blank', rel: 'noopener noreferrer' }, [UI.icone('externo'), 'Abrir o caderno no TEC']);
    if (c.link) return linkCaderno(c);
    return el('span', { class: 'rec-sem-link' }, [semNome ? null : el('span', { class: 'rec-caderno', text: c.nome }),
      el('button', { type: 'button', class: 'btn btn-secundario btn-colar-link', onclick: function () { colarLink(c); } }, [UI.icone('link'), 'Colar link do TEC'])]);
  }
  function colarLink(c) {
    var campo = el('input', { type: 'text', inputmode: 'url', placeholder: 'https://www.tecconcursos.com.br/...', value: c.link || '' });
    UI.modal('Link do caderno no TEC', [
      el('p', { class: 'modal-desc', text: 'Monte no TecConcursos o caderno "' + c.nome + '" e cole aqui o endereço dele.' }),
      UI.campo('Link', campo)
    ], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Salvar', classe: 'btn-primario', acao: function () {
        if (!campo.value.trim()) { campo.focus(); return false; }
        Dados.atualizarCaderno(c.id, { link: campo.value });
        App.atualizar(); UI.aviso('Link salvo');
      } }
    ], { icone: 'link' });
  }

  // Recomendação do Modo Revisão, enxuta: título com a pílula do andamento, o "?" com a explicação (abre ao clicar),
  // os cadernos em cartõezinhos lado a lado e uma linha só com o "Em seguida" e a volta.
  function botaoTec(c, inteiro) {
    if (c.link) return el('a', { class: 'rc-tec', href: c.link, target: '_blank', rel: 'noopener noreferrer', title: 'Abrir "' + c.nome + '" no TEC' }, [UI.icone('externo'), inteiro ? 'Abrir no TEC' : 'TEC']);
    return el('button', { type: 'button', class: 'rc-tec', title: 'Colar o link do caderno "' + c.nome + '"', onclick: function () { colarLink(c); } }, [UI.icone('link'), 'Colar link']);
  }
  // Grupo de matérias que não era uma matéria: o resumo é o de cada uma delas.
  function botaoResumo(d) {
    var ds = d.ehGrupo && !d.fixo ? Dados.membrosFundidos(d.id) : [d];
    return ds.map(function (x) { return el('a', { class: 'rc-tec', href: '#/resumos/' + x.id, title: 'Abrir o resumo de ' + x.nome }, [UI.icone('livro'), ds.length > 1 ? x.nome : 'Resumo']); });
  }
  function cartaoRec(nome, info, rodapeEsq, direita, classe) {
    return el('div', { class: 'rc-cartao' + (classe ? ' ' + classe : ''), title: nome }, [
      el('span', { class: 'rc-nome', text: nome }),
      info ? el('div', { class: 'rc-info-linha', text: info }) : null,
      el('div', { class: 'rc-linha' }, [rodapeEsq || el('span'), direita || null])
    ]);
  }

  function recomendacaoRevisao(d) {
    var plano = Dados.planoRevisao(d.id);
    var etapa = plano.etapa, detalhe = [], ajuda = '', pilula = '', op = null, metaAtual = null, botoes = []; // botoes: ao lado do título

    if (etapa === 'simulado') {
      var cs = plano.simuladosMeta, porProva = plano.sistemaSimulado === 'prova', tipo = Dados.tipoSimulado(plano.tipoSimulado);
      ajuda = porProva ? 'Um caderno por prova: a meta junta as provas da lista até somar pelo menos ' + plano.minimoSimulado + ' questões.'
        : 'Um caderno de ' + plano.minimoSimulado + ' questões por volta. ' + (tipo ? 'Área da vez: ' + tipo[1] + ' (' + tipo[2] + '). ' : '') + 'A fila vai da Área Fiscal para Fiscal e Controle e por fim Todas as áreas.';
      if (!cs.length) {
        detalhe.push(el('p', { class: 'data-fraca' }, [plano.simulados.length ? 'Todos os cadernos de simulado cadastrados já foram resolvidos. ' : 'Ainda não há cadernos de simulado. ',
          linkQuestoes(d, 'Cadastre ' + (porProva ? 'as próximas provas' : 'o próximo') + ' na pasta "' + Dados.NOME_PASTA_SIMULADO + '"'),
          porProva ? ' (um caderno por prova, somando pelo menos ' + plano.minimoSimulado + ' questões).' : ' (' + plano.minimoSimulado + ' questões' + (tipo ? ', ' + tipo[2] : '') + ').']));
      } else if (cs.some(function (c) { return !c.totalQuestoes; })) {
        detalhe.push(el('p', { class: 'data-fraca' }, ['Informe o total de questões de ' + cs.filter(function (c) { return !c.totalQuestoes; }).map(function (c) { return '"' + c.nome + '"'; }).join(', ') + ' ', linkQuestoes(d, 'em Questões'), '.']));
      } else {
        var falta = plano.minimoSimulado - plano.somaSimulado;
        if (cs.length === 1) botoes.push(botaoTec(cs[0], true));
        else detalhe.push(el('div', { class: 'rc-grade' }, cs.map(function (c) {
          var f = plano.feitasDe(c), t = Dados.tipoSimulado(c.tipoSimulado);
          return cartaoRec(c.nome, (porProva ? '' : t ? t[1] + ' · ' : '') + c.totalQuestoes + ' questões',
            el('span', { class: 'rc-forte', text: f ? 'Faltam ' + Math.max(0, c.totalQuestoes - f) : 'Não iniciado' }), botaoTec(c));
        })));
        if (porProva && plano.simuladosMetaTotal < falta) detalhe.push(el('p', { class: 'data-fraca' }, ['As provas cadastradas somam ' + plano.simuladosMetaTotal + ' de ' + falta + ' questões: ', linkQuestoes(d, 'cadastre mais provas'), '.']));
        op = { tipo: 'questoes', cadernoIds: cs.map(function (c) { return c.id; }) };
      }
    } else if (etapa === 'duvidas' || etapa === 'erros2x') {
      var f = plano.favoritas[etapa];
      metaAtual = plano.metasFav + 1;
      var deMetas = plano.metasFavMeta || Dados.METAS_FAVORITAS[etapa] || 1;
      pilula = deMetas > 1 ? 'Meta ' + metaAtual + ' de ' + deMetas : '';
      ajuda = 'O caderno muda o tempo todo (entram e saem questões): resolva o que houver nele nesta meta, não precisa terminá-lo. Cada sessão lançada com ele conta 1 meta. ' +
        'Aproveite para aprimorar o resumo: a cada questão errada ou com dúvida, registre no resumo o ponto que causou o erro (regra, exceção, pegadinha).';
      if (!f) {
        detalhe.push(el('p', { class: 'data-fraca' }, ['Ainda não há o caderno de ' + Dados.GRUPOS_FAVORITAS[etapa].toLowerCase() + '. ',
          linkQuestoes(d, 'Cadastre-o na pasta "' + Dados.NOME_PASTA_FAVORITAS + '"'), '.']));
      } else {
        botoes.push(botaoTec(f), botaoResumo(d));
        op = { tipo: 'questoes', cadernoIds: [f.id] };
      }
    } else if (etapa === 'resumo') {
      var cr = plano.cadernoResumo;
      ajuda = 'Leia o resumo e complemente-o com o que ficou guardado no Caderno de Resumo do TEC (questões feitas antes, com os seus comentários). O objetivo não é resolver as questões dele, e sim levar os pontos para o resumo. Ao lançar a meta, a etapa fica concluída.';
      botoes.push(botaoResumo(d), cr ? botaoTec(cr) : null);
      op = { tipo: 'teoria', resumo: true };
    } else {
      // Os 3 assuntos da meta: um caderno do TEC (10 a 15 questões) para cada, criado pelo programa (falta só o link).
      var trio = plano.trio || [];
      var feitos = trio.filter(function (a) { return a.concluido; }).length;
      function pct1(v) { return UI.fmtPct(Math.round(v * 10) / 10); }
      pilula = feitos + '/' + trio.length + ' cadernos';
      ajuda = 'Os cadernos já estão criados na pasta "' + Dados.NOME_PASTA_FRACOS + '": monte no TEC um caderno de 10 a 15 questões de cada assunto e cole o link. Ao lançar, marque "Terminei o caderno" no assunto concluído; a meta volta até os 3 terminarem.';
      detalhe.push(el('div', { class: 'rc-grade' }, trio.map(function (a, i) {
        var info = [a.feitas != null ? a.erros + ' erros em ' + a.feitas : null, a.relevancia != null ? 'incid. ' + pct1(a.relevancia) : null, a.questoes ? a.questoes + ' lançadas' : null].filter(Boolean).join(' · ');
        return cartaoRec((i + 1) + '. ' + a.nome, info,
          a.concluido ? el('span', { class: 'rc-forte txt-ok' }, [UI.icone('check'), 'Terminado'])
            : a.feitas != null ? el('span', { class: 'rc-forte pct-erro ' + (a.classe || ''), text: pct1(a.pctErro) + ' de erro' }) : el('span'),
          a.caderno && !a.concluido ? botaoTec(a.caderno) : null, a.concluido ? 'feito' : '');
      })));
      op = { tipo: 'revisao' };
    }

    // Em seguida: a 2ª meta de dúvidas, ou a próxima etapa da volta.
    var prox = plano.faltam[1] || null;
    var textoDepois = !prox ? textoEtapaRevisao('simulado', plano)
      : prox.tipo === 'simulado' ? (prox.caderno ? 'Resolver o simulado "' + prox.caderno.nome + '"' : 'Resolver mais um simulado (cadastre um novo)')
      : textoEtapaRevisao(prox.tipo, plano, prox.tipo === 'duvidas' ? prox.meta : null);
    if (etapa === 'resumo') textoDepois = 'Nova volta: ' + textoEtapaRevisao('simulado', plano).replace(/^R/, 'r').replace(/^C/, 'c');
    var textoAjuda = ajuda ? el('p', { class: 'rc-ajuda', hidden: true, text: ajuda }) : null;
    var rotulo = etapa === 'simulado' ? 'Simulado' : etapa === 'duvidas' ? 'Favoritadas · dúvidas' : etapa === 'erros2x' ? 'Favoritadas · errei 2x+' : etapa === 'resumo' ? 'Resumo' : 'Pontos fracos';
    return comMeta(op, d, el('div', { class: 'recomendacao rec-revisao rc-compacta rc-c rec-' + (etapa === 'simulado' ? 'simulado' : etapa === 'fracos' ? 'erros' : etapa === 'resumo' ? 'resumo' : 'favoritas') }, [
      el('div', { class: 'rc-lin' }, [
        el('div', { class: 'rc-txt' }, [
          el('span', { class: 'rc-tipo', text: rotulo }),
          el('div', { class: 'rc-tt-linha' }, [
            el('strong', { class: 'rec-titulo', text: textoEtapaRevisao(etapa, plano) }),
            pilula ? el('span', { class: 'rc-pilula', text: pilula }) : null,
            textoAjuda ? el('button', { type: 'button', class: 'rc-info', title: ajuda, 'aria-label': 'Como fazer esta etapa', onclick: function () { textoAjuda.hidden = !textoAjuda.hidden; } }, '?') : null
          ])
        ]),
        el('div', { class: 'rc-botoes' }, botoes)
      ]),
      textoAjuda,
      detalhe,
      el('div', { class: 'rc-rodape' }, [
        el('span', { class: 'rec-depois-rotulo', text: 'Em seguida' }),
        el('span', { text: textoDepois }),
        el('span', { class: 'rc-volta', text: '· volta ' + plano.rodada + ' · ' + plano.simuladosConcluidos + (plano.simuladosConcluidos === 1 ? ' simulado concluído' : ' simulados concluídos') })
      ])
    ]));
  }

  // ---------- Processo até o fim da teoria (bloquinhos) ----------
  var TIPO_COR = { teoria: 'teoria', bateria: 'questoes', favoritas: 'favoritas', erros: 'erros', anotacoes: 'anotacoes' };
  // Questões do PDF: ímpares e pares na cor das questões; as erradas na cor dos erros.
  function corEtapa(it) { return it.tipo === 'pdf' ? (it.parte === 'erradas' ? 'erros' : it.parte === 'bateria' ? 'bateria' : it.parte === 'revisao' ? 'revpdf' : 'questoes') : TIPO_COR[it.tipo]; }

  function bloquinhoEtapa(it, atual) {
    var nome, sub;
    if (it.tipo === 'teoria') {
      var prontos = it.aulas.filter(function (a) { return a.concluido; }).length;
      nome = it.numPdf ? 'Leitura PDF ' + it.numPdf : 'Teoria';
      sub = it.aula && !it.concluido && Dados.leituraAula(it.aula).lidas ? Dados.leituraAula(it.aula).lidas + '/' + Dados.leituraAula(it.aula).total + ' págs.' : prontos && !it.concluido ? prontos + '/' + it.aulas.length + ' aulas' : it.bloco.nome;
    } else if (it.tipo === 'favoritas') {
      nome = it.grupo === 'duvidas' ? 'Dúvidas' : 'Errei 2x+';
      sub = it.rodada && it.rodada.vazia ? 'Sem questões' : it.feitas && it.qtd ? it.feitas + '/' + it.qtd : 'Favoritadas';
    } else if (it.tipo === 'anotacoes') {
      nome = 'Anotações';
      sub = it.caderno ? (it.feitas && !it.concluido ? it.feitas + ' feitas' : 'Favoritadas') : 'Cadastrar caderno';
    } else if (it.tipo === 'pdf') {
      nome = it.parte === 'impares' ? 'Ímpares' : it.parte === 'pares' ? 'Pares' : it.parte === 'todas' ? 'Todas' : it.parte === 'aula' ? 'Questões' + (it.numPdf ? ' PDF ' + it.numPdf : '') : it.parte === 'bateria' ? 'Bateria' : it.parte === 'revisao' ? 'Revisão' : 'Erradas';
      sub = it.parte === 'erradas' ? (it.semErros ? 'Sem erros · ' : '') + (it.blocos.length === 1 ? it.blocos[0].nome : Dados.nomePar({ blocos: it.blocos })) : it.parte === 'revisao' ? it.qtd + ' · ' + it.bloco.nome : it.parte === 'bateria' ? it.qtd + ' · ' + Dados.nomePar({ blocos: it.blocos }) : it.parte === 'aula' && it.qtd ? (it.feitas && !it.concluido ? it.feitas + '/' : '') + it.qtd + ' questões' : it.bloco.nome;
    } else if (it.tipo === 'erros') {
      nome = 'Erros';
      sub = (it.feitas && !it.concluido ? it.feitas + '/' + it.qtd + ' · ' : '') + Dados.nomePar(it.par);
    } else {
      var b = it.bateria;
      nome = it.numero + 'ª bateria';
      sub = (b && b.feitas && !it.concluido ? b.feitas + '/' + b.qtd + ' · ' : '') + it.bloco.nome;
    }
    return el('div', { class: 'etapa etapa-' + corEtapa(it) + (it.concluido ? ' feita' : '') + (it === atual ? ' atual' : ''), title: textoEtapa(it) }, [
      el('div', { class: 'etapa-nome' }, [it.concluido ? UI.icone('check') : null, el('span', { text: nome })]),
      el('div', { class: 'etapa-sub', text: sub }),
      it === atual ? el('div', { class: 'etapa-agora', text: 'Agora' }) : null
    ]);
  }

  function gradeProcesso(d) {
    var plano = Dados.planoTeoria(d.id);
    if (!plano.blocos) return el('p', { class: 'data-fraca', text: 'Cadastre os blocos de teoria desta matéria para ver o processo.' });
    var atual = plano.pendentes[0], feitas = plano.itens.length - plano.pendentes.length, grupos = [];
    plano.itens.forEach(function (it) {
      // As favoritadas encerram o bloco anterior; cada bloco começa com a teoria (só muda a apresentação, não a ordem).
      var passoGrupo = it.tipo === 'favoritas' ? it.passo - 1 : it.passo;
      var g = grupos[grupos.length - 1];
      if (!g || g.passo !== passoGrupo) grupos.push(g = { passo: passoGrupo, itens: [] });
      g.itens.push(it);
    });
    var blocos = Dados.blocosDe(d.id);
    return el('div', { class: 'processo' }, [
      el('div', { class: 'processo-resumo' }, [
        el('strong', { text: feitas + ' de ' + plano.itens.length + ' etapas concluídas' }),
        el('span', { class: 'data-fraca', text: plano.pendentes.length ? 'Faltam ' + plano.pendentes.length : 'Modo Leitura concluído' })
      ]),
      UI.barra(plano.itens.length ? feitas / plano.itens.length * 100 : 0),
      el('div', { class: 'processo-legenda' }, [['teoria', 'Teoria'], ['questoes', 'Questões'], ['erros', 'Erros']].concat(plano.questoesPdf ? [['bateria', 'Bateria'], ['revpdf', 'Revisão']] : []).map(function (x) {
        return el('span', { class: 'etapa-' + x[0] }, [el('i'), x[1]]);
      })),
      grupos.map(function (g) {
        var prontos = g.itens.filter(function (it) { return it.concluido; }).length;
        return el('div', { class: 'processo-grupo' }, [
          el('div', { class: 'processo-grupo-topo' }, [
            el('span', { text: g.passo <= blocos.length ? blocos[g.passo - 1].nome : 'Depois da última teoria' }),
            el('span', { class: 'data-fraca', text: prontos + '/' + g.itens.length })
          ]),
          el('div', { class: 'processo-etapas' }, g.itens.map(function (it) { return bloquinhoEtapa(it, atual); }))
        ]);
      })
    ]);
  }

  // Processo do Modo Revisão: o que foi feito em cada volta e o que falta na volta atual.
  function bloquinhoRevisao(e, estado) {
    var nome, sub, cor = 'favoritas';
    if (e.tipo === 'simulado') {
      cor = 'simulado';
      nome = 'Simulado';
      var c = e.cadernos && e.cadernos[0];
      if (e.cadernos && e.cadernos.length > 1) sub = e.cadernos.length + (e.porProva ? ' provas · ' : ' cadernos · ') + (estado !== 'feita' && e.feitas ? e.feitas + '/' : '') + e.total + ' questões' + (e.semCaderno ? ' · cadastrar mais' : '');
      else sub = !c ? 'Cadastrar novo' : (estado !== 'feita' && e.feitas && c.totalQuestoes ? e.feitas + '/' + c.totalQuestoes + ' · ' : '') + c.nome;
    } else if (e.tipo === 'resumo') {
      cor = 'resumo';
      nome = 'Resumo';
      sub = estado === 'feita' && e.data ? 'Feito em ' + UI.fmtData(e.data) : 'Ler e complementar';
    } else if (e.tipo === 'fracos') {
      cor = 'erros';
      nome = 'Pontos fracos';
      sub = estado === 'feita' ? (e.questoes + ' questões · ' + e.assuntos + (e.assuntos === 1 ? ' assunto' : ' assuntos'))
        : e.progresso || 'Assuntos fracos';
    } else {
      nome = e.tipo === 'duvidas' ? 'Dúvidas' : 'Errei 2x+';
      sub = !e.caderno ? 'Cadastrar caderno' : e.meta && e.de > 1 ? 'Meta ' + e.meta + ' de ' + e.de : 'Favoritadas';
    }
    return el('div', { class: 'etapa etapa-' + cor + (estado ? ' ' + estado : ''), title: nome + ' · ' + sub }, [
      el('div', { class: 'etapa-nome' }, [estado === 'feita' ? UI.icone('check') : null, el('span', { text: nome })]),
      el('div', { class: 'etapa-sub', text: sub }),
      estado === 'atual' ? el('div', { class: 'etapa-agora', text: 'Agora' }) : null
    ]);
  }

  // Bloquinhos de uma volta (feitas + o que falta), com os simulados seguidos juntos num bloquinho só:
  // é 1 meta que apresenta vários simulados (provas, ou cadernos por área).
  function bloquinhosDaVolta(feitas, faltam, porProva) {
    var itens = feitas.map(function (e) { return { e: e, estado: 'feita' }; })
      .concat((faltam || []).map(function (e, i) { return { e: e, estado: i ? '' : 'atual' }; }));
    var saida = [];
    itens.forEach(function (it) {
      var ant = saida[saida.length - 1];
      if (it.e.tipo !== 'simulado') { saida.push(it); return; }
      var cads = it.e.cadernos || (it.e.caderno ? [it.e.caderno] : []);
      var feitasQ = it.estado === 'feita' ? cads.reduce(function (s, c) { return s + (c.totalQuestoes || 0); }, 0) : it.e.feitas || 0;
      if (!ant || !ant.junto) {
        ant = { junto: true, estado: it.estado, e: { tipo: 'simulado', porProva: porProva || it.e.porProva, cadernos: [], feitas: 0, total: 0, semCaderno: false } };
        saida.push(ant);
      }
      cads.forEach(function (c) { if (ant.e.cadernos.indexOf(c) < 0) { ant.e.cadernos.push(c); ant.e.total += c.totalQuestoes || 0; } });
      ant.e.feitas += feitasQ;
      if (!cads.length) ant.e.semCaderno = true;
      if (it.e.porProva) ant.e.porProva = true;
      if (it.estado === 'atual') ant.estado = 'atual';
      else if (it.estado === '' && ant.estado === 'feita') ant.estado = 'atual';
    });
    return saida.map(function (it) { return bloquinhoRevisao(it.e, it.estado); });
  }

  function gradeRevisao(d) {
    var p = Dados.planoRevisao(d.id);
    var dessaVolta = p.historico.filter(function (e) { return e.rodada === p.rodada; });
    p.faltam.forEach(function (e) {
      if (e.tipo === 'fracos' && p.etapa === 'fracos') e.progresso = p.fracosQuestoes + '/' + p.metaQuestoes + ' questões · ' + Object.keys(p.fracosAssuntos).length + '/' + p.metaAssuntos + ' assuntos';
    });
    var voltas = [];
    for (var v = 1; v <= p.rodada; v++) voltas.push(v);
    var blocosAtual = bloquinhosDaVolta(dessaVolta, p.faltam, p.sistemaSimulado === 'prova'), total = blocosAtual.length;
    var prontas = blocosAtual.filter(function (b) { return b.classList.contains('feita'); }).length;
    function grupo(titulo, contagem, blocos) {
      return el('div', { class: 'processo-grupo' }, [
        el('div', { class: 'processo-grupo-topo' }, [el('span', { text: titulo }), el('span', { class: 'data-fraca', text: contagem })]),
        el('div', { class: 'processo-etapas' }, blocos)
      ]);
    }
    return el('div', { class: 'processo' }, [
      el('div', { class: 'processo-resumo' }, [
        el('strong', { text: 'Volta ' + p.rodada + ': ' + prontas + ' de ' + total + ' etapas concluídas' }),
        el('span', { class: 'data-fraca', text: p.simuladosConcluidos + ' de ' + p.simulados.length + (p.simulados.length === 1 ? ' simulado' : ' simulados') })
      ]),
      UI.barra(total ? prontas / total * 100 : 0),
      el('div', { class: 'processo-legenda' }, [['simulado', 'Simulado'], ['favoritas', 'Favoritadas'], ['erros', 'Pontos fracos']].map(function (x) {
        return el('span', { class: 'etapa-' + x[0] }, [el('i'), x[1]]);
      })),
      voltas.reverse().map(function (n) {
        if (n === p.rodada) return grupo('Volta ' + n + ' (atual)', prontas + '/' + total, blocosAtual);
        return grupo('Volta ' + n, 'Concluída', bloquinhosDaVolta(p.historico.filter(function (e) { return e.rodada === n; }), [], p.sistemaSimulado === 'prova'));
      })
    ]);
  }

  // Andamento do bloco da vez (Modo Leitura) ou da volta atual (Modo Revisão), para a caixa da meta atual:
  // o mesmo grupo de etapas do "Ver processo".
  function andamentoAtual(d, modo) {
    if (modo.modo === 'revisao') {
      var p = Dados.planoRevisao(d.id);
      var feitas = p.historico.filter(function (e) { return e.rodada === p.rodada; });
      p.faltam.forEach(function (e) {
        if (e.tipo === 'fracos' && p.etapa === 'fracos' && e.trio) e.progresso = e.trio.filter(function (a) { return a.concluido; }).length + '/' + e.trio.length + ' cadernos';
      });
      var blocosR = bloquinhosDaVolta(feitas, p.faltam, p.sistemaSimulado === 'prova');
      var prontasR = blocosR.filter(function (b) { return b.classList.contains('feita'); }).length;
      return el('div', { class: 'processo-grupo proxima-andamento' }, [
        el('div', { class: 'processo-grupo-topo' }, [el('span', { text: 'Volta ' + p.rodada + ' do Modo Revisão' }), el('span', { class: 'data-fraca', text: prontasR + '/' + blocosR.length })]),
        el('div', { class: 'processo-etapas' }, blocosR)
      ]);
    }
    var plano = modo.plano;
    if (!plano.blocos || !plano.pendentes.length) return null;
    var atual = plano.pendentes[0], grupos = [];
    plano.itens.forEach(function (it) {
      var passoGrupo = it.tipo === 'favoritas' ? it.passo - 1 : it.passo;
      var g = grupos[grupos.length - 1];
      if (!g || g.passo !== passoGrupo) grupos.push(g = { passo: passoGrupo, itens: [] });
      g.itens.push(it);
    });
    var grupo = grupos.filter(function (g) { return g.itens.indexOf(atual) >= 0; })[0];
    if (!grupo) return null;
    var blocos = Dados.blocosDe(d.id), prontos = grupo.itens.filter(function (it) { return it.concluido; }).length;
    return el('div', { class: 'processo-grupo proxima-andamento' }, [
      el('div', { class: 'processo-grupo-topo' }, [
        el('span', { text: grupo.passo <= blocos.length ? blocos[grupo.passo - 1].nome : 'Depois da última teoria' }),
        el('span', { class: 'data-fraca', text: prontos + '/' + grupo.itens.length })
      ]),
      el('div', { class: 'processo-etapas' }, grupo.itens.map(function (it) { return bloquinhoEtapa(it, atual); }))
    ]);
  }

  // O processo mostrado segue o modo da matéria: Leitura (até o fim da teoria) ou Revisão.
  function processoDa(d) {
    return Dados.modoDeEstudo(d.id).modo === 'revisao'
      ? { titulo: 'Processo do Modo Revisão', conteudo: gradeRevisao(d) }
      : { titulo: 'Processo até o fim da teoria', conteudo: gradeProcesso(d) };
  }

  function verProcesso(d) {
    var pr = processoDa(d);
    UI.modal(d.nome, pr.conteudo, [{ texto: 'Fechar', classe: 'btn-secundario' }], { subtitulo: pr.titulo }).caixa.classList.add('modal-largo');
  }

  // ---------- Ciclo ----------
  function painelCiclo() {
    var c = Dados.db.ciclo;
    var cab = el('div', { class: 'grafico-topo' }, [
      el('h2', { class: 'secao-titulo', text: 'Ciclo de estudos' }),
      UI.botao(c.itens.length ? 'Editar ciclo' : 'Montar ciclo', editarCiclo, 'btn-contorno')
    ]);
    if (!c.itens.length) {
      return el('section', { class: 'painel painel-ciclo' }, [cab, el('p', { class: 'data-fraca', text: 'Nenhum ciclo montado ainda.' })]);
    }
    var pct = c.posicaoAtual / c.itens.length * 100, modos = resumoModosCiclo(c.itens, null, true);
    return el('section', { class: 'painel painel-ciclo' }, [
      cab,
      avisoModoCiclo(),
      el('div', { class: 'ciclo-resumo' }, [
        el('span', { text: 'Volta ' + ((c.voltas || 0) + 1) + ' · ' + c.posicaoAtual + ' de ' + c.itens.length + ' concluídas' }),
        el('span', { class: 'data-fraca', title: 'Ciclo completo', text: modos.totalTexto })
      ]),
      UI.barra(pct),
      modos,
      el('ol', { class: 'ciclo-lista' }, c.itens.map(function (item, i) {
        var d = Dados.disciplina(item.disciplinaId);
        var estado = i < c.posicaoAtual ? 'feito' : i === c.posicaoAtual ? 'atual' : '';
        return el('li', { class: 'ciclo-item clicavel ' + estado, tabindex: '0', role: 'button',
          title: estado === 'feito' ? 'Ver o que foi estudado' : 'Ver a recomendação desta matéria',
          onclick: function (e) { if (!e.target.closest('.ciclo-ir')) detalheCiclo(i); },
          onkeydown: function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); detalheCiclo(i); } }
        }, [
          el('span', { class: 'ciclo-num' }, estado === 'feito' ? UI.icone('check') : String(i + 1)),
          el('span', { class: 'bolinha', style: { background: d ? d.cor : '#ccc' } }),
          el('span', { class: 'ciclo-nome' }, [d ? d.nome : '(disciplina excluída)', d ? linhaDoGrupo(d) : null]),
          item.minutosPlanejados ? el('span', { class: 'data-fraca', text: fmtMinutos(item.minutosPlanejados) }) : null,
          estado === 'atual' ? UI.selo('Agora', 'info')
            : el('button', { type: 'button', class: 'link ciclo-ir', text: 'Ir para cá', title: 'Tornar esta a matéria da vez', onclick: function () {
                Dados.irParaPosicaoCiclo(i);
                App.atualizar();
              } })
        ]);
      }))
    ]);
  }

  // Faixa quando uma matéria do ciclo muda de modo: oferece ajustar as vagas (Leitura 2×, Revisão 1×) e, se houver
  // matéria fora do ciclo, incluir a próxima.
  function avisoModoCiclo() {
    var mud = Dados.mudancasDeModo();
    if (!mud.length) return null;
    var nomes = mud.map(function (x) {
      var d = Dados.disciplina(x.id);
      return d.nome + ' passou para ' + (x.para === 'revisao' ? 'Revisão' : 'Leitura');
    });
    var foraDele = Dados.materiasForaDoCiclo();
    var saiuDaLeitura = mud.some(function (x) { return x.para === 'revisao'; });
    var proxima = saiuDaLeitura && foraDele.length ? foraDele[0] : null;
    var incluir = proxima ? el('input', { type: 'checkbox', checked: true }) : null;
    return el('div', { class: 'ciclo-aviso-modo' }, [
      el('div', null, [el('strong', { text: nomes.join('; ') + '.' }), ' Atualizar o ciclo (' + (Dados.db.ciclo.ordem === 'equilibrada' ? 'gera a ordem equilibrada de novo' : 'ajusta só as vagas dessa matéria') + ')?']),
      proxima ? el('label', { class: 'ciclo-aviso-incluir' }, [incluir, ' Incluir a próxima matéria fora do ciclo: ' + proxima.nome]) : null,
      el('div', { class: 'ciclo-aviso-botoes' }, [
        UI.botao('Atualizar', function () {
          Dados.atualizarCicloPorModo(incluir && incluir.checked ? [proxima.id] : []);
          App.atualizar();
          UI.aviso('Ciclo atualizado');
        }, 'btn-primario'),
        UI.botao('Agora não', function () { Dados.aceitarModosAtuais(); App.atualizar(); }, 'btn-secundario')
      ])
    ]);
  }

  // Clique numa matéria do ciclo: as já feitas mostram o que foi estudado nesta volta;
  // a atual e as próximas mostram a recomendação de agora para aquela matéria.
  function detalheCiclo(i) {
    var c = Dados.db.ciclo, item = c.itens[i];
    var d = item && Dados.disciplina(item.disciplinaId);
    if (!d) return;
    var feito = i < c.posicaoAtual;
    var posicao = (i + 1) + 'º no ciclo · volta ' + ((c.voltas || 0) + 1);
    var corpo;

    if (feito) {
      var r = Dados.sessoesDaPosicaoCiclo(i);
      corpo = r.sessoes.length ? [
        r.aproximado ? el('p', { class: 'aviso-suave', text: 'Este estudo foi lançado antes do programa registrar a posição no ciclo; mostrando a última sessão desta matéria.' }) : null,
        el('div', { class: 'ciclo-sessoes' }, r.sessoes.map(function (s) {
          return el('div', { class: 'ciclo-sessao' }, [
            el('div', { class: 'ciclo-sessao-topo' }, [
              Sessao.seloTipo(s.tipo),
              el('span', { class: 'data-forte', text: UI.fmtData(s.data) }),
              el('span', { class: 'registro-tempo' }, [UI.icone('relogio'), UI.fmtDuracao(s.segundos)])
            ]),
            el('div', { class: 'registro-detalhe', text: Sessao.descrever(s) }),
            s.anotacao ? el('div', { class: 'registro-anotacao' }, [UI.icone('nota'), el('span', { text: s.anotacao })]) : null
          ]);
        }))
      ] : [el('p', { class: 'data-fraca', text: 'Nenhum estudo foi lançado nesta posição do ciclo nesta volta (ela pode ter sido pulada).' })];
    } else {
      var modo = Dados.modoDeEstudo(d.id);
      var anot = Dados.ultimaAnotacao(d.id), recD = recomendacao(d, modo);
      corpo = [
        el('div', { class: 'ciclo-detalhe-modo' }, [seloModo(modo),
          i > c.posicaoAtual ? el('span', { class: 'data-fraca', text: 'Recomendação de agora; pode mudar com os estudos lançados até chegar a vez desta matéria.' }) : null]),
        refazerCanto(d, recD && recD.opMeta),
        recD ? quadroMeta(d) : null,
        recD || el('p', { class: 'data-fraca', text: 'Sem recomendação: cadastre os blocos de teoria desta matéria.' }),
        anot ? UI.blocoAnotacao(anot, { teoria: 'Teoria', questoes: 'Questões', revisao: 'Revisão' }[anot.tipo]) : null
      ];
    }
    var pr = processoDa(d);
    corpo.push(el('h3', { class: 'processo-titulo', text: pr.titulo }), pr.conteudo);
    var m = UI.modal(d.nome, corpo, [{ texto: 'Fechar', classe: 'btn-secundario' }],
      { subtitulo: (feito ? 'O que foi estudado · ' : 'Recomendação · ') + posicao });
    m.caixa.classList.add('modal-largo');
    // Os botões da recomendação abrem o formulário de lançamento: fecha esta janela antes.
    m.caixa.querySelectorAll('.recomendacao .btn, .recomendacao a:not([target]), .rz button').forEach(function (b) { b.addEventListener('click', m.fechar); });
  }

  // Duração média de uma sessão da matéria nas últimas 12 semanas (sem Anki), para estimar o tempo das vagas sem tempo
  // planejado; sem sessões da matéria, a média de todas.
  function duracoesMedias() {
    var de = UI.somarDias(UI.hoje(), -83), por = {}, tot = { s: 0, n: 0 };
    Dados.db.sessoes.forEach(function (s) {
      if (s.tipo === 'anki' || s.data < de || !(s.segundos > 0)) return;
      var x = por[s.disciplinaId] || (por[s.disciplinaId] = { s: 0, n: 0 });
      x.s += s.segundos; x.n++; tot.s += s.segundos; tot.n++;
    });
    return function (id) { var x = por[id]; return x && x.n ? x.s / x.n / 60 : tot.n ? tot.s / tot.n / 60 : 60; };
  }

  // Resumo do ciclo por modo: matérias, vagas e tempo (planejado; "≈" quando alguma vaga usa a duração média).
  // semTotal: sem o quadro "Ciclo completo" (na página Metas o total vai para a linha da volta: resultado.totalTexto).
  function resumoModosCiclo(itens, media, semTotal) {
    media = media || duracoesMedias();
    var r = { leitura: { mats: {}, vagas: 0, min: 0, est: false }, revisao: { mats: {}, vagas: 0, min: 0, est: false } };
    itens.forEach(function (x) {
      if (!Dados.disciplina(x.disciplinaId)) return;
      var g = r[Dados.modoDeEstudo(x.disciplinaId).modo === 'revisao' ? 'revisao' : 'leitura'];
      g.mats[x.disciplinaId] = true;
      g.vagas++;
      if (x.minutosPlanejados) g.min += x.minutosPlanejados;
      else { g.min += media(x.disciplinaId); g.est = true; }
    });
    function bloco(classe, titulo, g) {
      var n = Object.keys(g.mats).length;
      return el('div', { class: 'ciclo-modo-bloco ' + classe }, [
        el('span', { class: 'selo-modo ' + classe, text: titulo }),
        el('strong', { text: n + (n === 1 ? ' matéria' : ' matérias') }),
        el('span', { class: 'data-fraca', text: g.vagas + (g.vagas === 1 ? ' vaga' : ' vagas') + (g.vagas ? ' · ' + (g.est ? '≈ ' : '') + fmtHoras(Math.round(g.min) * 60) : '') })
      ]);
    }
    var total = r.leitura.min + r.revisao.min, est = r.leitura.est || r.revisao.est;
    var no = el('div', { class: 'ciclo-modos' + (semTotal ? ' dois' : ''), title: est ? 'Vagas sem tempo planejado usam a duração média das sessões da matéria nas últimas 12 semanas.' : 'Pelo tempo planejado de cada vaga.' }, [
      bloco('leitura', 'Modo Leitura', r.leitura),
      bloco('revisao', 'Modo Revisão', r.revisao),
      semTotal ? null : el('div', { class: 'ciclo-modo-bloco total' }, [
        el('span', { class: 'ciclo-modo-rotulo', text: 'Ciclo completo' }),
        el('strong', { text: itens.length + (itens.length === 1 ? ' vaga' : ' vagas') }),
        el('span', { class: 'data-fraca', text: itens.length ? (est ? '≈ ' : '') + fmtHoras(Math.round(total) * 60) : '' })
      ])
    ]);
    no.totalTexto = itens.length + (itens.length === 1 ? ' vaga' : ' vagas') + (itens.length ? ' · ' + (est ? '≈ ' : '') + fmtHoras(Math.round(total) * 60) : '');
    return no;
  }

  // Editor do ciclo, em dois modos:
  //  - automático: marca as matérias; Leitura entra 2×, Revisão 1×, em ordem equilibrada (ciclo.ordem = 'equilibrada');
  //  - manual: escolhe quantas vezes cada matéria aparece (1, 2, 3 ou mais) e a ordem (ciclo.ordem = 'manual').
  function editarCiclo() {
    // Matéria que já está num grupo é representada por ele; a que espera outra terminar não pode entrar.
    var discs = Dados.disciplinas().filter(function (d) { return Dados.materiaNoCiclo(d.id) === d.id && !Dados.bloqueio(d.id); });
    var presas = Dados.materias().filter(function (d) { return Dados.bloqueio(d.id); });
    var c0 = Dados.db.ciclo;
    var itens = c0.itens.map(function (i) { return { id: i.id, disciplinaId: i.disciplinaId, minutosPlanejados: i.minutosPlanejados }; });
    var modo = c0.ordem === 'equilibrada' ? 'auto' : c0.itens.length ? 'manual' : 'auto';
    var media = duracoesMedias();
    var erro = el('div', { class: 'erro-form', hidden: true });
    var lista = el('div', { class: 'editor-ciclo' });
    var resumo = el('div');
    var painelAuto = el('div', { class: 'ciclo-painel-modo' });
    var painelManual = el('div', { class: 'ciclo-painel-modo' });
    var acoesLista = el('div', { class: 'editor-acoes' });

    // Matérias marcadas no automático: as salvas antes ou, na primeira vez, as que já estão no ciclo.
    var marcadas = {};
    (c0.materias && c0.materias.length ? c0.materias : itens.map(function (x) { return x.disciplinaId; }))
      .forEach(function (id) { marcadas[id] = true; });
    function escolhidas() { return discs.filter(function (d) { return marcadas[d.id]; }).map(function (d) { return d.id; }); }

    // Progresso do Modo Leitura de cada matéria: etapas concluídas / total (as mesmas da previsão).
    var progresso = {};
    Previsao.calcular().materias.forEach(function (x) {
      var total = x.concluidas + x.restantes;
      progresso[x.d.id] = { feitas: x.concluidas, total: total, pct: total ? x.concluidas / total * 100 : 0 };
    });
    function nomeComProgresso(d) {
      var nome = el('span', { class: 'ciclo-escolha-nome', text: d.nome }), pr = progresso[d.id];
      if (Dados.vagasNoCiclo(d.id) !== 2 || !pr) return nome;
      return el('span', { class: 'ciclo-escolha-texto', title: pr.total ? UI.fmtNum(pr.feitas) + ' de ' + UI.fmtNum(pr.total) + ' etapas do Modo Leitura (' + Math.round(pr.pct) + '%)' : 'Sem etapas cadastradas' }, [
        nome,
        el('span', { class: 'ciclo-mini-barra' }, [
          el('span', { class: 'ciclo-mini-trilho' }, el('span', { style: { width: pr.pct + '%', background: d.cor } })),
          el('span', { class: 'ciclo-mini-pct', text: Math.round(pr.pct) + '%' })
        ])
      ]);
    }
    // Duas colunas: Modo Leitura à esquerda, Modo Revisão à direita.
    function colunas(titulos, item) {
      function coluna(titulo, ds) {
        return el('div', { class: 'ciclo-escolha-coluna' }, [
          el('div', { class: 'ciclo-escolha-titulo', text: titulo + ' (' + ds.length + ')' }),
          ds.length ? null : el('p', { class: 'data-fraca', text: 'Nenhuma matéria.' })
        ].concat(ds.map(item)));
      }
      return el('div', { class: 'ciclo-escolha' }, [
        coluna(titulos[0], discs.filter(function (d) { return Dados.vagasNoCiclo(d.id) === 2; })),
        coluna(titulos[1], discs.filter(function (d) { return Dados.vagasNoCiclo(d.id) === 1; }))
      ]);
    }

    function minutosPorMateria() {
      var m = {};
      itens.forEach(function (x) { if (m[x.disciplinaId] == null && x.minutosPlanejados) m[x.disciplinaId] = x.minutosPlanejados; });
      return m;
    }
    function contagem() {
      var c = {};
      itens.forEach(function (x) { c[x.disciplinaId] = (c[x.disciplinaId] || 0) + 1; });
      return c;
    }
    function usarOrdem(ids) {
      var min = minutosPorMateria();
      itens = ids.map(function (id) { return { disciplinaId: id, minutosPlanejados: min[id] || 0 }; });
    }

    // ----- Automático -----
    function desenharAuto() {
      painelAuto.innerHTML = '';
      painelAuto.appendChild(el('p', { class: 'data-fraca', text: 'Marque as matérias do ciclo. Cada matéria em Revisão entra 1 vez; cada uma em Leitura entra 2 vezes, e as mais importantes sobem para 3 se for preciso para a teoria ter no mínimo o dobro das vagas da revisão. A ordem espaça as vagas da mesma matéria e evita matérias parecidas em sequência.' }));
      painelAuto.appendChild(colunas(['Modo Leitura · 2× ou 3× no ciclo', 'Modo Revisão · 1× no ciclo'], function (d) {
        var n = Dados.vagasNoCiclo(d.id);
        var caixa = el('input', { type: 'checkbox', checked: !!marcadas[d.id], onchange: function () { marcadas[d.id] = caixa.checked; } });
        return el('label', { class: 'ciclo-escolha-item' }, [
          caixa,
          el('span', { class: 'bolinha', style: { background: d.cor } }),
          nomeComProgresso(d),
          el('span', { class: 'selo-modo ' + (n === 2 ? 'leitura' : 'revisao'), text: n === 2 ? 'Leitura · 2–3×' : 'Revisão · 1×' })
        ]);
      }));
      painelAuto.appendChild(el('div', { class: 'ciclo-gerar' }, [
        UI.botao('Gerar ciclo automaticamente', function () {
          if (!escolhidas().length) { erro.textContent = 'Marque pelo menos uma matéria.'; erro.hidden = false; return; }
          erro.hidden = true;
          usarOrdem(Dados.gerarOrdemCiclo(escolhidas()));
          desenhar();
        }, 'btn-primario')
      ]));
    }

    // ----- Manual -----
    function desenharManual() {
      painelManual.innerHTML = '';
      var cont = contagem();
      painelManual.appendChild(el('p', { class: 'data-fraca', text: 'Escolha quantas vezes cada matéria aparece no ciclo (0 tira a matéria). Depois ajuste a ordem na sequência, com ↑ e ↓, ou espace as vagas automaticamente.' }));
      painelManual.appendChild(colunas(['Modo Leitura', 'Modo Revisão'], function (d) {
        var n = cont[d.id] || 0;
        function mudar(delta) {
          var novo = Math.max(0, Math.min(9, n + delta));
          if (novo === n) return;
          if (delta > 0) {
            // Nova vaga o mais longe possível das outras da mesma matéria.
            itens.splice(Dados.lugarMaisLonge(itens, d.id), 0, { disciplinaId: d.id, minutosPlanejados: minutosPorMateria()[d.id] || 0 });
          } else {
            for (var k = itens.length - 1; k >= 0; k--) if (itens[k].disciplinaId === d.id) { itens.splice(k, 1); break; }
          }
          desenhar();
        }
        return el('div', { class: 'ciclo-escolha-item' + (n ? '' : ' fora') }, [
          el('span', { class: 'bolinha', style: { background: d.cor } }),
          nomeComProgresso(d),
          el('div', { class: 'ciclo-contador', title: 'Vezes no ciclo' }, [
            el('button', { type: 'button', class: 'btn-icone', text: '−', disabled: !n, title: 'Uma vez a menos', onclick: function () { mudar(-1); } }),
            el('span', { class: 'ciclo-contador-num', text: n + '×' }),
            el('button', { type: 'button', class: 'btn-icone', text: '+', disabled: n >= 9, title: 'Uma vez a mais', onclick: function () { mudar(1); } })
          ])
        ]);
      }));
      painelManual.appendChild(el('div', { class: 'ciclo-gerar' }, [
        UI.botao('Espaçar as vagas automaticamente', function () {
          var cont2 = contagem(), ids = discs.filter(function (d) { return cont2[d.id]; }).map(function (d) { return d.id; });
          usarOrdem(Dados.gerarOrdemCiclo(ids, cont2));
          desenhar();
        }, 'btn-secundario'),
        el('span', { class: 'data-fraca', text: 'Mantém as quantidades e reorganiza a ordem.' })
      ]));
    }

    function desenharLista() {
      var manual = modo === 'manual';
      lista.innerHTML = '';
      if (!itens.length) lista.appendChild(el('p', { class: 'data-fraca', text: manual ? 'Use o + ao lado das matérias para montar o ciclo.' : 'Marque as matérias e clique em "Gerar ciclo automaticamente".' }));
      itens.forEach(function (item, i) {
        var d = Dados.disciplina(item.disciplinaId);
        var h = el('input', { type: 'number', min: 0, step: 1, value: item.minutosPlanejados ? Math.floor(item.minutosPlanejados / 60) : '', placeholder: '0', oninput: tempo });
        var m = el('input', { type: 'number', min: 0, max: 59, step: 5, value: item.minutosPlanejados ? item.minutosPlanejados % 60 : '', placeholder: '0', oninput: tempo });
        function tempo() { item.minutosPlanejados = (Number(h.value) || 0) * 60 + (Number(m.value) || 0); resumo.replaceChildren(resumoModosCiclo(itens, media)); }
        function mover(dir) {
          var j = i + dir;
          if (j < 0 || j >= itens.length) return;
          itens.splice(j, 0, itens.splice(i, 1)[0]);
          desenhar();
        }
        var materia;
        if (manual) {
          var sel = el('select', { onchange: function () { item.disciplinaId = sel.value; desenhar(); } }, discs.map(function (x) {
            return el('option', { value: x.id, text: x.nome, selected: x.id === item.disciplinaId });
          }));
          materia = sel;
        } else {
          materia = el('div', { class: 'editor-materia' }, [el('span', { class: 'bolinha', style: { background: d ? d.cor : '#ccc' } }), ' ' + (d ? d.nome : '(disciplina excluída)')]);
        }
        lista.appendChild(el('div', { class: 'editor-linha' }, [
          el('span', { class: 'ciclo-num', text: String(i + 1) }),
          materia,
          el('div', { class: 'tempo', title: 'Tempo planejado (opcional)' }, [h, el('span', { text: 'h' }), m, el('span', { text: 'min' })]),
          manual ? el('div', { class: 'editor-botoes' }, [
            el('button', { type: 'button', class: 'btn-icone', title: 'Subir', text: '↑', disabled: i === 0, onclick: function () { mover(-1); } }),
            el('button', { type: 'button', class: 'btn-icone', title: 'Descer', text: '↓', disabled: i === itens.length - 1, onclick: function () { mover(1); } }),
            el('button', { type: 'button', class: 'btn-icone', title: 'Remover', text: '✕', onclick: function () { itens.splice(i, 1); desenhar(); } })
          ]) : null
        ]));
      });
      acoesLista.innerHTML = '';
      if (manual) acoesLista.appendChild(el('button', { type: 'button', class: 'link', text: '+ Adicionar matéria no fim', onclick: function () {
        var ultimo = itens[itens.length - 1];
        itens.push({ disciplinaId: ultimo ? ultimo.disciplinaId : discs[0].id, minutosPlanejados: 0 });
        desenhar();
        var s = lista.querySelectorAll('select');
        if (s.length) s[s.length - 1].focus();
      } }));
    }

    var opAuto, opManual;
    function opcao(valor, titulo, texto) {
      return el('button', { type: 'button', class: 'ciclo-opcao', onclick: function () { modo = valor; erro.hidden = true; desenhar(); } }, [
        el('strong', { text: titulo }),
        el('span', { text: texto })
      ]);
    }
    opAuto = opcao('auto', 'Gerar ciclo automaticamente', 'Leitura 2×, Revisão 1×, em ordem equilibrada.');
    opManual = opcao('manual', 'Criar ciclo manualmente', 'Você escolhe quantas vezes cada matéria aparece e a ordem.');

    function desenhar() {
      opAuto.classList.toggle('ativa', modo === 'auto');
      opManual.classList.toggle('ativa', modo === 'manual');
      painelAuto.hidden = modo !== 'auto';
      painelManual.hidden = modo !== 'manual';
      if (modo === 'auto') desenharAuto(); else desenharManual();
      desenharLista();
      resumo.replaceChildren(resumoModosCiclo(itens, media));
    }

    desenhar();
    var m = UI.modal('Ciclo de estudos', [
      el('div', { class: 'ciclo-opcoes' }, [opAuto, opManual]),
      resumo,
      presas.length ? el('p', { class: 'data-fraca ciclo-presas' }, [UI.icone('cadeado', 'icone-pequeno'), ' Ainda não podem entrar: ' + presas.map(function (d) { return d.nome + ' (depois de ' + Dados.bloqueio(d.id).nome + ')'; }).join(', ') + '.']) : null,
      painelAuto,
      painelManual,
      el('h3', { class: 'processo-titulo', text: 'Sequência' }),
      lista,
      acoesLista,
      erro
    ], [
      Dados.db.ciclo.itens.length ? { texto: 'Recomeçar do 1º', classe: 'btn-secundario btn-esquerda', acao: function () {
        Dados.recomecarCiclo();
        App.atualizar();
        UI.aviso('Ciclo reiniciado na 1ª matéria');
      } } : null,
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Salvar ciclo', classe: 'btn-primario', acao: function () {
        if (!itens.length) { erro.textContent = 'Monte o ciclo antes de salvar.'; erro.hidden = false; return false; }
        var mats = modo === 'auto' ? escolhidas() : [];
        itens.forEach(function (x) { if (mats.indexOf(x.disciplinaId) < 0) mats.push(x.disciplinaId); });
        Dados.definirCiclo(itens, { materias: mats, ordem: modo === 'auto' ? 'equilibrada' : 'manual' });
        App.atualizar();
        UI.aviso('Ciclo salvo');
      } }
    ].filter(Boolean), { subtitulo: 'Escolha como montar o ciclo' });
    m.caixa.classList.add('modal-largo');
  }

  // ---------- Indicadores ----------
  // Caixa de indicador: título, número grande e linhas de detalhe [valor em negrito, texto].
  function caixa(titulo, valor, linhas, rodape) {
    return el('div', { class: 'caixa-kpi' }, [
      el('div', { class: 'caixa-titulo', text: titulo }),
      el('div', { class: 'caixa-valor', text: valor }),
      el('div', { class: 'caixa-linhas' }, linhas.map(function (l) {
        return el('div', null, [el('strong', { text: l[0] }), ' ' + l[1]]);
      })),
      rodape ? el('div', { class: 'caixa-rodape' }, rodape) : null
    ]);
  }

  function indicadores() {
    var hoje = UI.hoje();
    var iniSemana = inicioSemana(hoje);
    var semana = resumoPeriodo(iniSemana, hoje);
    var dia = resumoPeriodo(hoje, hoje);
    var total = resumoPeriodo('0000-01-01', '9999-12-31');

    // Média por dia: desde o primeiro estudo lançado até hoje.
    var primeiro = Dados.db.sessoes.reduce(function (m, s) { return !m || s.data < m ? s.data : m; }, null);
    var dias = primeiro ? UI.diasEntre(primeiro, hoje) + 1 : 0;
    var mediaDia = dias ? total.segundos / dias : 0;

    var aulas = [];
    Dados.blocosDeTeoria().forEach(function (b) { aulas = aulas.concat(b.materiais || []); });
    var feitos = aulas.filter(function (a) { return a.concluido; }).length;
    var totalTopicos = aulas.length;
    var semanaTopicos = Dados.topicosHistoricos().concat(Dados.aulasHistoricas()).filter(function (t) { return t.concluido && t.dataConclusao && t.dataConclusao >= iniSemana; }).length;
    function pct1(v) { return UI.fmtPct(Math.round(v * 10) / 10); }
    function semanaRodape(texto) { return [el('span', { class: 'caixa-semana', text: 'Nesta semana' }), ' ', texto]; }

    // Mesmas colunas da grade de baixo: as 3 caixas ocupam a largura da "Próxima matéria" e as metas a do Ciclo.
    return el('div', { class: 'grade-kpi' }, [
      el('div', { class: 'kpi-tres' }, [
        caixa('Tempo de estudo', UI.fmtDuracao(total.segundos), [
          [UI.fmtDuracao(mediaDia), 'média por dia'],
          [fmtHoras(dia.segundos), 'estudadas hoje']
        ], semanaRodape(fmtHoras(semana.segundos) + ' · teoria ' + fmtHoras(semana.teoria) + ' · questões ' + fmtHoras(semana.questoes) + (semana.anki ? ' · Anki ' + fmtHoras(semana.anki) : ''))),
        caixa('Desempenho', total.feitas ? pct1(total.pct) : '—', [
          [UI.fmtNum(total.acertos), 'Acertos'],
          [UI.fmtNum(total.erros), 'Erros']
        ], semanaRodape(semana.feitas ? pct1(semana.pct) + ' (' + UI.fmtNum(semana.acertos) + ' acertos · ' + UI.fmtNum(semana.erros) + ' erros)' : 'sem questões')),
        caixa('Progresso', totalTopicos ? pct1(feitos / totalTopicos * 100) : '—', [
          [UI.fmtNum(feitos), 'Aulas concluídas'],
          [UI.fmtNum(totalTopicos - feitos), 'Aulas pendentes']
        ], semanaRodape(semanaTopicos + (semanaTopicos === 1 ? ' aula concluída' : ' aulas concluídas')))
      ]),
      caixaMetas(semana)
    ]);
  }

  // ---------- Previsão de conclusão do edital ----------
  function fmtDecimal(v) { return v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function textoEtapas(n) { return UI.fmtNum(n) + (n === 1 ? ' etapa' : ' etapas'); }

  // Metas batidas = estudos lançados pela meta do ciclo (os que avançam o ciclo). Semana começa na segunda.
  // Lançamentos pela meta da vez nesta semana (segunda até hoje) e na passada (até o mesmo dia), em ordem.
  function listaMetasSemana() {
    var hoje = UI.hoje(), seg = inicioSemana(hoje), segAnt = UI.somarDias(seg, -7), hojeAnt = UI.somarDias(hoje, -7);
    var agora = [], antes = [];
    Dados.db.sessoes.forEach(function (s) {
      if (!s.ciclo) return;
      if (s.data >= seg && s.data <= hoje) agora.push(s);
      else if (s.data >= segAnt && s.data <= hojeAnt) antes.push(s);
    });
    function ordem(a, b) { return a.data === b.data ? (a.criadoEm || 0) - (b.criadoEm || 0) : (a.data < b.data ? -1 : 1); }
    return { agora: agora.sort(ordem), antes: antes.sort(ordem), seg: seg, segAnt: segAnt, hoje: hoje, hojeAnt: hojeAnt };
  }
  // Só conta matéria no Modo Leitura com a etapa concluída (aula/PDF terminado, bateria completa…); ver Dados.metaDaSessao.
  function contaComoBatida(s) { var m = Dados.metaDaSessao(s); return !!(m && m.conta); }
  function metasBatidas() {
    var l = listaMetasSemana();
    return { agora: l.agora.filter(contaComoBatida).length, antes: l.antes.filter(contaComoBatida).length };
  }

  var DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  function fmtDiaCurto(iso) {
    var p = iso.split('-');
    return DIAS_SEMANA[new Date(+p[0], +p[1] - 1, +p[2]).getDay()] + ' ' + p[2] + '/' + p[1];
  }
  function detalheMetasSemana() {
    var l = listaMetasSemana(), m;
    function linha(s) {
      var d = Dados.disciplina(s.disciplinaId);
      var mt = Dados.metaDaSessao(s);
      var teoria = s.tipo === 'teoria';
      var status = mt.modo !== 'leitura' ? ['parcial', 'Matéria no Modo Revisão: não conta']
        : mt.concluida ? ['ok', teoria ? 'Concluiu a aula' : 'Concluiu a etapa']
        : ['parcial', teoria ? 'Leitura não concluída: não conta' : 'Etapa não concluída: não conta'];
      return el('div', { class: 'meta-semana-linha' + (mt.conta ? '' : ' meta-parcial') }, [
        el('div', { class: 'meta-semana-dia', text: fmtDiaCurto(s.data) }),
        el('div', { class: 'meta-semana-corpo' }, [
          el('div', { class: 'registro-disc' }, [
            el('span', { class: 'bolinha', style: { background: d ? d.cor : '#ccc' } }),
            el('span', { text: d ? d.nome : '(disciplina excluída)' }),
            Sessao.seloTipo(s.tipo)
          ]),
          el('div', { class: 'registro-detalhe', text: Sessao.descrever(s) })
        ]),
        el('div', { class: 'meta-semana-lado' }, [
          el('div', { class: 'meta-semana-tempo', text: UI.fmtDuracao(s.segundos) }),
          el('div', { class: 'meta-status meta-status-' + status[0], text: status[1] }),
          el('button', { type: 'button', class: 'link', text: 'Editar', onclick: function () { m.fechar(); Sessao.abrir({ sessaoId: s.id }); } })
        ])
      ]);
    }
    function secao(titulo, lista) {
      var n = lista.filter(contaComoBatida).length, fora = lista.length - n;
      return el('div', { class: 'meta-semana-secao' }, [
        el('div', { class: 'meta-semana-titulo' }, [
          el('strong', { text: titulo }),
          el('span', { class: 'data-fraca', text: ' · ' + UI.fmtNum(n) + (n === 1 ? ' meta batida' : ' metas batidas') + (fora ? ' · ' + fora + (fora === 1 ? ' lançamento não conta' : ' lançamentos não contam') : '') })
        ]),
        lista.length ? el('div', { class: 'meta-semana-lista' }, lista.map(linha)) : el('p', { class: 'data-fraca', text: 'Nenhum lançamento pela meta.' })
      ]);
    }
    m = UI.modal('Metas da semana', [
      secao('Nesta semana (' + fmtDiaCurto(l.seg) + ' até ' + fmtDiaCurto(l.hoje) + ')', l.agora),
      secao('Semana passada (' + fmtDiaCurto(l.segAnt) + ' até ' + fmtDiaCurto(l.hojeAnt) + ')', l.antes),
      el('p', { class: 'data-fraca meta-semana-nota', text: 'Entram aqui os estudos lançados pela "Lançar meta" da matéria da vez (os que avançam o ciclo). Só conta como meta batida o que avança a conclusão da teoria: matéria no Modo Leitura que terminou a aula/PDF ou concluiu a etapa de questões (bateria, rodada, caderno de erros). Leitura parcial, bateria incompleta e matérias no Modo Revisão avançam o ciclo, mas não contam. Estudo extra não entra.' })
    ], [{ texto: 'Fechar', classe: 'btn-secundario' }], { subtitulo: 'O que entrou na contagem de metas batidas' });
    m.caixa.classList.add('modal-largo');
  }

  function caixaPrevisao() {
    var r = Previsao.calcular();
    if (r.vazio) return null;
    var valor, linhas;
    if (r.concluido) {
      valor = 'Concluído';
      linhas = [['Todas as matérias', 'já estão no Modo Revisão']];
    } else if (r.semRitmo) {
      valor = 'Sem previsão';
      linhas = [[textoEtapas(r.etapasRestantes), 'restantes'], ['Sem estudos', 'nas últimas 12 semanas para calcular o ritmo']];
    } else {
      valor = Previsao.fmtMes(r.data);
      linhas = [[textoEtapas(r.etapasRestantes), 'restantes']];
      if (r.ritmoRecenteBaixo) linhas.push(['Ritmo recente baixo:', fmtDecimal(r.horasSemanaRecente) + ' h/semana nas últimas 4 semanas']);
    }
    if (r.dataMeta) linhas.push([Previsao.fmtMes(r.dataMeta), 'cumprindo a meta de ' + UI.fmtNum(r.metaHoras) + ' h/semana']);
    // Metas do ciclo cumpridas nesta semana (de segunda até hoje), comparando com os mesmos dias da semana passada.
    var mb = metasBatidas();
    var dif = mb.agora - mb.antes;
    function abrirMetas(e) { e.stopPropagation(); detalheMetasSemana(); }
    linhas.push(el('div', { class: 'previsao-metas', role: 'button', tabindex: '0', title: 'Ver quais foram', onclick: abrirMetas,
      onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirMetas(e); } } }, [
      el('strong', { text: UI.fmtNum(mb.agora) + (mb.agora === 1 ? ' meta batida' : ' metas batidas') }), ' nesta semana ',
      el('span', { class: classeDiferenca(dif) + ' dif-selo', title: 'Semana passada, até o mesmo dia: ' + mb.antes, text: dif ? (dif > 0 ? '+' : '−') + Math.abs(dif) + ' vs. semana passada' : 'igual à semana passada' })
    ]));
    function abrir() { detalhePrevisao(r); }
    return el('div', { class: 'caixa-kpi caixa-topo caixa-previsao', role: 'button', tabindex: '0', title: 'Ver o detalhe por matéria', onclick: abrir,
      onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } } }, [
      el('div', { class: 'previsao-cabeca' }, [
        el('div', { class: 'caixa-titulo', text: 'Conclusão do edital' }),
        el('div', { class: 'previsao-valor', text: valor })
      ]),
      el('div', { class: 'caixa-linhas' }, linhas.map(function (l) {
        return Array.isArray(l) ? el('div', null, [el('strong', { text: l[0] }), ' ' + l[1]]) : l;
      })),
      faixaSequencia(Patentes.calcular())
    ]);
  }

  // ---------- Comparação com a semana anterior ----------
  // A semana atual ainda não terminou: compara os mesmos dias (de segunda até o dia de hoje).
  var NOMES_DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

  function textoPeriodoComparado(diasDaSemana) {
    if (diasDaSemana === 7) return 'Semana inteira, de segunda a domingo';
    if (diasDaSemana === 1) return 'Só a segunda-feira de cada semana';
    return 'De ' + NOMES_DIAS[0] + ' a ' + NOMES_DIAS[diasDaSemana - 1] + ' em cada semana';
  }

  function classeDiferenca(v) { return 'dif' + (v > 0 ? ' dif-mais' : v < 0 ? ' dif-menos' : ''); }

  function linhaComparada(rotulo, atual, diferenca, texto) {
    return el('div', { class: 'comparar-item' }, [
      el('span', { class: 'comparar-rotulo', text: rotulo }),
      el('strong', { text: atual }),
      el('span', { class: classeDiferenca(diferenca), text: texto })
    ]);
  }

  function caixaComparacao() {
    var hoje = UI.hoje(), seg = inicioSemana(hoje);
    var dias = UI.diasEntre(seg, hoje) + 1;
    var agora = resumoPeriodo(seg, hoje);
    var antes = resumoPeriodo(UI.somarDias(seg, -7), UI.somarDias(hoje, -7));
    var temAcerto = agora.feitas > 0 && antes.feitas > 0;
    function pct1(v) { return UI.fmtPct(Math.round(v * 10) / 10); }
    function sinal(v) { return v > 0 ? '+' : v < 0 ? '−' : ''; }
    var difAcerto = temAcerto ? Math.round((agora.pct - antes.pct) * 10) / 10 : 0;
    var difSeg = agora.segundos - antes.segundos, difQ = agora.feitas - antes.feitas;
    function barra(rotulo, pct, classe) {
      return el('div', { class: 'comparar-barra ' + classe }, [
        el('span', { text: rotulo }),
        el('div', { class: 'comparar-trilho' }, el('div', { style: { width: Math.min(100, pct) + '%' } })),
        el('span', { class: 'comparar-pct', text: pct1(pct) })
      ]);
    }
    return el('div', { class: 'caixa-kpi caixa-topo' }, [
      el('div', { class: 'caixa-titulo', text: 'Você vs. semana passada' }),
      el('div', { class: 'comparar-periodo', text: textoPeriodoComparado(dias) }),
      el('div', { class: 'comparar-acerto' }, [
        el('span', { class: 'previsao-valor', text: agora.feitas ? pct1(agora.pct) : '—' }),
        temAcerto ? el('span', { class: classeDiferenca(difAcerto) + ' dif-selo', text: sinal(difAcerto) + UI.fmtPct(Math.abs(difAcerto)).replace('%', '') + ' p.p.' }) : null,
        el('span', { class: 'comparar-rotulo', text: 'de acerto' })
      ]),
      temAcerto ? el('div', { class: 'comparar-barras' }, [barra('Antes', antes.pct, 'antes'), barra('Agora', agora.pct, 'agora')]) : null,
      el('div', { class: 'comparar-linhas' }, [
        linhaComparada('Horas', fmtHoras(agora.segundos), difSeg, difSeg ? sinal(difSeg) + fmtHoras(Math.abs(difSeg)) : 'igual'),
        linhaComparada('Questões', UI.fmtNum(agora.feitas), difQ, difQ ? sinal(difQ) + UI.fmtNum(Math.abs(difQ)) : 'igual')
      ])
    ]);
  }

  // ---------- Sua semana (topo da página Metas) ----------
  // À esquerda, 3 faixas empilhadas (desempenho da semana, tempo de estudo, etapas restantes); à direita, as barras da
  // conclusão do edital e da meta de horas da semana. No cabeçalho, a sequência de dias e o recorde.
  function caixaSemana() {
    var hoje = UI.hoje(), seg = inicioSemana(hoje);
    var agora = resumoPeriodo(seg, hoje), antes = resumoPeriodo(UI.somarDias(seg, -7), UI.somarDias(hoje, -7));
    var total = resumoPeriodo('0000-01-01', '9999-12-31'), dia = resumoPeriodo(hoje, hoje);
    var primeiro = Dados.db.sessoes.reduce(function (m, s) { return !m || s.data < m ? s.data : m; }, null);
    var dias = primeiro ? UI.diasEntre(primeiro, hoje) + 1 : 0;
    var pat = Patentes.calcular(), prev = Previsao.calcular(), mb = metasBatidas();
    function pct1(v) { return UI.fmtPct(Math.round(v * 10) / 10); }
    function sinal(v) { return v > 0 ? '+' : v < 0 ? '−' : ''; }
    function clicavel(no, acao, dica) {
      no.setAttribute('role', 'button'); no.setAttribute('tabindex', '0'); if (dica) no.title = dica;
      no.addEventListener('click', acao);
      no.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); acao(e); } });
      no.classList.add('clicavel');
      return no;
    }
    function faixa(icone, cor, rot, sub, valor) {
      return el('div', { class: 'ss-faixa ss-' + cor }, [
        el('span', { class: 'ss-ic' }, UI.icone(icone)),
        el('div', { class: 'ss-txt' }, [el('div', { class: 'ss-rot', text: rot }), el('div', { class: 'ss-sub' }, sub)]),
        el('strong', { class: 'ss-num', text: valor })
      ]);
    }
    // Desempenho: mesmos dias da semana passada (de segunda até o dia de hoje).
    var difA = agora.feitas && antes.feitas ? Math.round((agora.pct - antes.pct) * 10) / 10 : null;
    var fDes = faixa('alvo', 'verde', 'Desempenho semanal',
      !agora.feitas ? 'sem questões nesta semana' : difA == null ? UI.fmtNum(agora.feitas) + ' questões' : [el('span', { class: classeDiferenca(difA), text: sinal(difA) + UI.fmtPct(Math.abs(difA)).replace('%', '') + ' p.p.' }), ' vs. semana passada'],
      agora.feitas ? pct1(agora.pct) : '—');
    var fTempo = faixa('relogio', 'azul', 'Tempo de estudo', [el('strong', { text: fmtHoras(dia.segundos) }), ' hoje · ', el('strong', { text: fmtHoras(dias ? total.segundos / dias : 0) }), '/dia'], fmtHoras(total.segundos));
    var fEtapas = null;
    if (!prev.vazio) {
      var feitasE = prev.etapasConcluidas, todasE = prev.etapasConcluidas + prev.etapasRestantes;
      fEtapas = clicavel(faixa('caderno', 'roxo', 'Etapas restantes', [el('strong', { text: UI.fmtNum(feitasE) }), ' de ' + UI.fmtNum(todasE) + ' concluídas'], UI.fmtNum(prev.etapasRestantes)),
        function () { detalhePrevisao(prev); }, 'Ver a conclusão do edital por matéria');
    }
    // Barras: aulas concluídas de todas as matérias e horas da semana contra a meta.
    var aulas = [];
    Dados.blocosDeTeoria().forEach(function (b) { aulas = aulas.concat(b.materiais || []); });
    var feitas = aulas.filter(function (a) { return a.concluido; }).length;
    var metaSeg = (Number((Dados.db.metas || {}).horas) || 0) * 3600;
    function linhaBarra(rot, sub, pct, valor, dir, extra) {
      // Barra na largura toda: título e detalhe em cima, à esquerda; o número em cima, à direita; o complemento embaixo.
      return el('div', { class: 'ss-linha' }, [
        el('div', { class: 'ss-tt' }, [el('span', { class: 'ss-rot' }, [rot, extra || null]), el('span', { class: 'ss-sub' }, sub)]),
        el('strong', { class: 'ss-val', text: valor }),
        el('div', { class: 'ss-trilho' + (pct >= 100 ? ' completa' : '') }, el('i', { style: { width: Math.min(100, pct) + '%' } })),
        el('div', { class: 'ss-dir' }, dir)
      ]);
    }
    var previsaoTxt = prev.vazio ? 'cadastre as matérias' : prev.concluido ? 'teoria concluída' : prev.semRitmo ? 'sem ritmo para estimar'
      : ['previsão ', el('strong', { text: Previsao.fmtMes(prev.data) })];
    var difM = mb.agora - mb.antes;
    var metasTxt = el('span', { class: 'previsao-metas', role: 'button', tabindex: '0', title: 'Ver quais foram (semana passada, até o mesmo dia: ' + mb.antes + ')',
      onclick: function (e) { e.stopPropagation(); detalheMetasSemana(); },
      onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); detalheMetasSemana(); } } },
      [el('strong', { text: UI.fmtNum(mb.agora) + (mb.agora === 1 ? ' meta batida' : ' metas batidas') }), difM ? el('span', { class: classeDiferenca(difM), text: ' ' + sinal(difM) + Math.abs(difM) }) : null]);
    var lEdital = linhaBarra('Conclusão do edital', UI.fmtNum(feitas) + ' de ' + UI.fmtNum(aulas.length) + ' aulas',
      aulas.length ? feitas / aulas.length * 100 : 0, aulas.length ? pct1(feitas / aulas.length * 100) : '—', previsaoTxt);
    if (!prev.vazio) clicavel(lEdital, function () { detalhePrevisao(prev); }, prev.dataMeta ? 'Cumprindo a meta de ' + UI.fmtNum(prev.metaHoras) + ' h/semana: ' + Previsao.fmtMes(prev.dataMeta) + '. Clique para ver por matéria.' : 'Ver por matéria');
    var lSemana = linhaBarra('Meta da semana', metasTxt, metaSeg ? agora.segundos / metaSeg * 100 : 0, fmtHoras(agora.segundos),
      metaSeg ? ['de ' + fmtHoras(metaSeg) + ' · ', el('strong', { text: Math.floor(agora.segundos / metaSeg * 100) + '%' })] : 'sem meta de horas',
      UI.botaoEngrenagem(editarMetas, 'Definir a meta de horas'));
    var sq = pat.sequencia, dica = pat.pausa ? 'Em pausa até ' + UI.fmtData(pat.pausa.fim) : sq && !pat.estudouHoje ? 'Estude hoje para manter a sequência' : '';
    return el('section', { class: 'painel sua-semana' }, [
      el('div', { class: 'ss-cab' }, [
        el('span', { class: 'ss-titulo', text: 'Sua semana' }),
        el('span', { class: 'ss-selo', title: dica }, ['🔥 ', el('strong', { text: qtdDias(sq) }), sq === 1 ? ' seguido' : ' seguidos', dica ? ' · ' + (pat.pausa ? 'em pausa' : 'estude hoje') : '']),
        el('span', { class: 'ss-selo' }, ['🏆 recorde ', el('strong', { text: qtdDias(pat.melhorSequencia) })])
      ]),
      el('div', { class: 'ss-corpo' }, [
        el('div', { class: 'ss-col' }, [fDes, fTempo, fEtapas]),
        el('div', { class: 'ss-barras' }, [lEdital, el('div', { class: 'ss-div' }), lSemana])
      ])
    ]);
  }

  // Comparação com a semana passada (mesmos dias), no cabeçalho de Próximas metas.
  function comparacaoSemana() {
    var hoje = UI.hoje(), seg = inicioSemana(hoje);
    var agora = resumoPeriodo(seg, hoje), antes = resumoPeriodo(UI.somarDias(seg, -7), UI.somarDias(hoje, -7));
    function pct1(v) { return UI.fmtPct(Math.round(v * 10) / 10); }
    function sinal(v) { return v > 0 ? '+' : v < 0 ? '−' : ''; }
    var difA = agora.feitas && antes.feitas ? Math.round((agora.pct - antes.pct) * 10) / 10 : null;
    var difS = agora.segundos - antes.segundos, difQ = agora.feitas - antes.feitas;
    function item(rot, v, dif, txt) {
      return el('div', { class: 'cs-item' }, [el('span', { class: 'cs-rot', text: rot }), el('span', { class: 'cs-v' }, [el('strong', { text: v }), dif == null ? null : el('span', { class: classeDiferenca(dif), text: dif ? txt : 'igual' })])]);
    }
    return el('div', { class: 'comparar-semana', title: 'Desta semana até hoje, contra os mesmos dias da semana passada' }, [
      el('div', { class: 'cs-titulo' }, [el('span', { text: 'Vs. semana passada' }), el('span', { text: textoPeriodoComparado(UI.diasEntre(seg, hoje) + 1).replace('Semana inteira, de segunda a domingo', 'segunda a domingo') })]),
      item('Acerto', agora.feitas ? pct1(agora.pct) : '—', difA, difA == null ? '' : sinal(difA) + UI.fmtPct(Math.abs(difA)).replace('%', '') + ' p.p.'),
      item('Horas', fmtHoras(agora.segundos), difS, sinal(difS) + fmtHoras(Math.abs(difS))),
      item('Questões', UI.fmtNum(agora.feitas), difQ, sinal(difQ) + UI.fmtNum(Math.abs(difQ)))
    ]);
  }

  function linhaTopo() {
    return el('div', { class: 'grade-topo-tres' }, [cartaoPerfil(), caixaPrevisao(), caixaComparacao()]);
  }

  function detalhePrevisao(r) {
    function peso(x) { return x.horas > 0 ? (x.data ? new Date(x.data).getTime() : Infinity) : -1; }
    var linhas = r.materias.filter(function (x) { return !x.d.ehGrupo; }).sort(function (a, b) { return peso(b) - peso(a); }).map(function (x) {
      var situacao = x.horas > 0 ? (x.modo === 'revisao' ? 'Teoria pendente' : 'Modo Leitura') : 'Concluída';
      return el('tr', null, [
        el('td', null, [el('span', { class: 'bolinha', style: { background: x.d.cor } }), ' ' + x.d.nome]),
        el('td', { text: situacao }),
        el('td', { class: 'previsao-num', text: UI.fmtNum(x.concluidas) + '/' + UI.fmtNum(x.concluidas + x.restantes) }),
        el('td', { class: 'previsao-num', text: x.data ? Previsao.fmtMes(x.data) : '—' }),
        r.dataMeta ? el('td', { class: 'previsao-num', text: x.dataMeta ? Previsao.fmtMes(x.dataMeta) : '—' }) : null
      ]);
    });
    var m = r.medias;
    var tipos = [['teoria', 'teoria', 'Aulas de teoria'], ['bateria', 'questoes', 'Baterias de questões'], ['erros', 'erros', 'Baterias de erros'], ['pdf', 'questoes', 'Questões do PDF']];
    UI.modal('Conclusão do edital', [
      !r.concluido && r.data ? el('p', { class: 'modal-desc', text: 'Mantendo o ritmo das últimas 12 semanas (' + fmtDecimal(r.horasSemana) + ' h/semana), a previsão é ' + Previsao.fmtMes(r.data) + '. A data muda conforme o seu ritmo real.' + (r.ritmoRecenteBaixo ? ' Nas últimas 4 semanas o ritmo caiu para ' + fmtDecimal(r.horasSemanaRecente) + ' h/semana; se continuar assim, a data vai se afastar.' : '') }) : null,
      !r.concluido && r.dataMeta ? el('p', { class: 'modal-desc', text: 'Cumprindo a meta de ' + UI.fmtNum(r.metaHoras) + ' h/semana todas as semanas, a previsão é ' + Previsao.fmtMes(r.dataMeta) + '.' }) : null,
      el('div', { class: 'processo-resumo' }, [
        el('strong', { text: UI.fmtNum(r.etapasConcluidas) + '/' + UI.fmtNum(r.etapasConcluidas + r.etapasRestantes) + ' etapas concluídas' }),
        el('span', { class: 'data-fraca', text: fmtDecimal(r.mediaEtapasSemana) + ' concluídas por semana nas últimas 4 semanas' })
      ]),
      el('div', { class: 'previsao-tipos' }, tipos.map(function (t) {
        return el('div', { class: 'previsao-tipo etapa-' + t[1] }, [
          el('div', { class: 'previsao-tipo-nome', text: t[2] }),
          el('div', { class: 'previsao-tipo-num', text: UI.fmtNum(r.etapasFeitas[t[0]]) + '/' + UI.fmtNum(r.etapasFeitas[t[0]] + r.etapas[t[0]]) }),
          el('div', { class: 'previsao-tipo-media', text: fmtDecimal(r.etapasPorSemana[t[0]]) + ' por semana' })
        ]);
      })),
      el('div', { class: 'tabela-rolagem previsao-tabela' }, el('table', { class: 'tabela tabela-previsao' }, [
        el('thead', null, el('tr', null, [
          el('th', { text: 'Matéria' }), el('th', { text: 'Situação' }), el('th', { class: 'previsao-num', text: 'Etapas' }), el('th', { class: 'previsao-num', text: 'Previsão' }),
          r.dataMeta ? el('th', { class: 'previsao-num', text: 'Com a meta' }) : null
        ])),
        el('tbody', null, linhas)
      ])),
      el('h3', { class: 'processo-titulo', text: 'Como é calculado' }),
      el('ul', { class: 'previsao-premissas' }, [
        'O ritmo é a média de horas por semana das últimas 12 semanas (ou desde o primeiro estudo, se for menos), sem contar os dias de pausa. Assim, uma semana fraca não derruba a previsão.',
        'O ciclo é repetido no futuro a partir da posição atual. Posições de matérias em Revisão gastam tempo, mas não adiantam o edital.',
        'Quando uma matéria termina o Modo Leitura, continua no ciclo com 1 vaga, em Revisão, e entra a próxima matéria de fora, na ordem de importância das matérias, com 2 vagas (Leitura 2×, Revisão 1×).',
        'Matéria que só começa depois de outra entra no cálculo quando a outra termina o Modo Leitura.',
        'Com páginas por meta (Configurações), cada meta de teoria custa os seus minutos por página × as páginas da meta, pelas sessões em que as páginas foram lançadas.',
        'Cada matéria usa as próprias médias; com menos de 5 aulas concluídas ou 100 questões, usa as gerais: ' + UI.fmtNum(Math.round(m.horasTopico * 60)) + ' min por aula e ' + UI.fmtNum(Math.round(m.questoesHora)) + ' questões por hora.',
        'Cadernos ainda não cadastrados são estimados pela média dos outros.',
        'Matéria em Modo Revisão soma só as aulas que faltam, não as baterias pendentes.',
        'Na teoria, cada aula conta como uma etapa (bloco ainda sem aulas cadastradas: cada tópico). Para chegar à data, as etapas restantes são convertidas em horas, porque cada etapa tem um tamanho diferente.'
      ].map(function (t) { return el('li', { text: t }); }))
    ], [{ texto: 'Fechar', classe: 'btn-secundario' }], { subtitulo: 'Previsão para concluir a teoria de todas as matérias' }).caixa.classList.add('modal-largo');
  }

  // ---------- Metas da semana ----------
  function caixaMetas(semana) {
    var m = Dados.db.metas || {};
    var metaSeg = (Number(m.horas) || 0) * 3600, metaQ = Number(m.questoes) || 0;
    var digitos = String(metaQ).length;
    return el('div', { class: 'caixa-kpi caixa-metas' }, [
      el('div', { class: 'metas-topo' }, [
        el('div', { class: 'caixa-titulo', text: 'Metas da semana' }),
        UI.botaoEngrenagem(editarMetas, 'Definir metas')
      ]),
      linhaMeta('Horas', UI.fmtDuracao(semana.segundos) + (metaSeg ? '/' + UI.fmtDuracao(metaSeg) : ''), semana.segundos, metaSeg),
      linhaMeta('Questões', String(semana.feitas).padStart(digitos, '0') + (metaQ ? '/' + metaQ : ''), semana.feitas, metaQ),
      el('div', { class: 'caixa-rodape', text: 'De segunda a domingo · recomeça toda segunda-feira' })
    ]);
  }

  function linhaMeta(rotulo, texto, feito, meta) {
    var pct = meta ? Math.min(100, feito / meta * 100) : 0;
    return el('div', { class: 'meta' }, [
      el('div', { class: 'meta-topo' }, [el('span', { class: 'meta-rotulo', text: rotulo }), el('span', { class: 'meta-numeros', text: texto })]),
      el('div', { class: 'meta-trilho' + (meta && feito >= meta ? ' completa' : '') }, [
        el('div', { class: 'meta-valor', style: { width: pct + '%' } }),
        el('span', { class: 'meta-pct', text: meta ? Math.floor(feito / meta * 100) + '%' : 'sem meta' })
      ])
    ]);
  }

  function editarMetas() {
    var m = Dados.db.metas || {};
    var horas = el('input', { type: 'number', min: 0, step: 1, value: m.horas || 0 });
    var questoes = el('input', { type: 'number', min: 0, step: 1, value: m.questoes || 0 });
    UI.modal('Metas da semana', [
      el('div', { class: 'campos-linha' }, [UI.campo('Horas de estudo', horas), UI.campo('Questões', questoes)]),
      el('p', { class: 'campo-ajuda', text: 'Contam as sessões lançadas de segunda a domingo. Use 0 para não ter meta.' })
    ], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Salvar', classe: 'btn-primario', acao: function () {
        Dados.db.metas = { horas: Math.max(0, Number(horas.value) || 0), questoes: Math.max(0, Math.round(Number(questoes.value) || 0)) };
        Dados.salvar();
        App.atualizar();
        UI.aviso('Metas atualizadas');
      } }
    ]);
  }

  // ---------- Janelas "Ver teoria" e "Ver cadernos" ----------
  function itemLink(nomeIcone, titulo, sub, link, extra) {
    var conteudo = [
      el('div', { class: 'item-link-icone' }, UI.icone(nomeIcone)),
      el('div', { class: 'item-link-texto' }, [
        el('div', { class: 'item-link-titulo', text: titulo }),
        sub ? el('div', { class: 'item-link-sub', text: sub }) : null
      ]),
      extra || null,
      link
        ? el('span', { class: 'chip-link ativo' }, [UI.icone('externo'), 'Abrir link'])
        : el('span', { class: 'chip-link' }, [UI.icone('alerta'), 'Sem link'])
    ];
    return link
      ? el('a', { class: 'item-link', href: link, target: '_blank', rel: 'noopener noreferrer' }, conteudo)
      : el('div', { class: 'item-link sem' }, conteudo);
  }

  function grupoLinks(titulo, contagem, itens) {
    return el('div', { class: 'grupo-links' }, [
      el('div', { class: 'grupo-links-topo' }, [el('span', { text: titulo }), el('span', { text: contagem })]),
      itens
    ]);
  }

  function verTeoria(d) {
    var ms = d.ehGrupo ? Dados.membrosFundidos(d.id) : [], blocos = [];
    (ms.length ? ms : [d]).forEach(function (m) { Dados.blocosDe(m.id).forEach(function (b) { if (Dados.aulasDe(b.id).length) blocos.push(ms.length ? { id: b.id, nome: m.nome + ' · ' + b.nome } : b); }); });
    var corpo = blocos.length ? blocos.map(function (b) {
      var as = Dados.aulasDe(b.id);
      return grupoLinks(b.nome, as.length + (as.length === 1 ? ' aula' : ' aulas'), as.map(function (a) {
        return itemLink('lista', Dados.nomeAula(a), a.curso || null, a.link, a.concluido ? el('span', { class: 'mini-check', title: 'Concluída' }, UI.icone('check')) : null);
      }));
    }) : el('p', { class: 'data-fraca', text: 'Nenhuma aula cadastrada nesta disciplina.' });
    UI.modal('Aulas de teoria · ' + d.nome, el('div', { class: 'lista-links' }, corpo), [], {
      icone: 'lista', subtitulo: 'Selecione uma aula com link cadastrado para abri-la.'
    }).caixa.classList.add('modal-links');
  }

  function verCadernos(d) {
    var pastas = [];
    [d.id].concat(Dados.fontesRevisao(d.id)).forEach(function (id) { pastas = pastas.concat(Dados.pastasDe(id).filter(function (p) { return Dados.cadernosDe(p.id).length; })); });
    var corpo = pastas.length ? pastas.map(function (p) {
      var cs = Dados.cadernosDe(p.id);
      return grupoLinks(p.nome, cs.length + (cs.length === 1 ? ' caderno' : ' cadernos'), cs.map(function (c) {
        var s = Dados.statsCaderno(c.id);
        var info = s.total ? el('span', { class: 'item-link-info', text: s.feitas + '/' + s.total }) : null;
        return itemLink('caderno2', c.nome, c.assunto, c.link, info);
      }));
    }) : el('p', { class: 'data-fraca', text: 'Nenhum caderno cadastrado nesta disciplina.' });
    UI.modal('Cadernos de questões · ' + d.nome, el('div', { class: 'lista-links' }, corpo), [], {
      icone: 'caderno2', subtitulo: 'Selecione um caderno para abrir o link cadastrado.'
    }).caixa.classList.add('modal-links');
  }

  // ---------- Gráficos do painel ----------
  function graficos() {
    function pct1(v) { return UI.fmtPct(Math.round(v * 10) / 10); }
    function vazio(tipo) { return 'Sem dados neste período (' + PERIODOS[tipo].sub.toLowerCase() + ').'; }

    var horas = cartaoPeriodo('horas', 'Horas de estudo', function (tipo) {
      var lista = periodos(tipo), total = 0;
      var itens = lista.map(function (s) {
        total += s.segundos;
        return {
          rotulo: s.rotulo, valor: s.segundos, textoValor: fmtHoras(s.segundos),
          dica: dicaHoras(s)
        };
      });
      return {
        legenda: [itemLegenda('barra', 'Horas', fmtHoras(total))],
        conteudo: graficoColunas(itens, vazio(tipo))
      };
    });

    var questoes = cartaoPeriodo('questoes', 'Questões', function (tipo) {
      var lista = periodos(tipo), feitas = 0, acertos = 0;
      var itens = lista.map(function (s) {
        feitas += s.feitas; acertos += s.acertos;
        return {
          rotulo: s.rotulo, valor: s.feitas, textoValor: UI.fmtNum(s.feitas), pct: s.feitas ? s.pct : null,
          dica: [s.nome, UI.fmtNum(s.feitas) + ' questões', s.feitas ? 'Acerto: ' + pct1(s.pct) + ' (' + UI.fmtNum(s.acertos) + ' · ' + UI.fmtNum(s.erros) + ' erros)' : 'Sem questões']
        };
      });
      return {
        legenda: [
          itemLegenda('barra', 'Questões', UI.fmtNum(feitas)),
          itemLegenda('linha', 'Média de acertos', feitas ? pct1(acertos / feitas * 100) : '—')
        ],
        conteudo: graficoColunas(itens, vazio(tipo), true)
      };
    });

    var discs = Dados.disciplinas();
    var teoria = discs.filter(function (d) { return !d.ehGrupo && Dados.progressoTeoria(d.id).total; }).map(function (d) {
      var p = Dados.progressoTeoria(d.id);
      return { nome: d.nome, cor: d.cor, pct: p.pct, texto: UI.fmtPct(Math.round(p.pct)), dica: [d.nome, p.feitos + ' de ' + p.total + ' aulas', UI.fmtPct(p.pct)] };
    });
    var acerto = discs.filter(function (d) { return Dados.statsQuestoes(d.id).feitas; }).map(function (d) {
      var q = Dados.statsQuestoes(d.id);
      return { nome: d.nome, cor: d.cor, pct: q.pct, texto: UI.fmtPct(Math.round(q.pct * 10) / 10), dica: [d.nome, UI.fmtNum(q.feitas) + ' questões', q.acertos + ' acertos · ' + q.erros + ' erros', UI.fmtPct(q.pct)] };
    });
    return el('div', { class: 'grade-graficos' }, [
      horas,
      questoes,
      cartaoGrafico('Progresso da teoria', 'Aulas concluídas por disciplina', graficoBarras(teoria, 'Cadastre as aulas no Controle de Teoria.')),
      cartaoGrafico('Taxa de acerto', 'Todas as questões lançadas', graficoBarras(acerto, 'Nenhuma questão lançada ainda.'))
    ]);
  }

  // ---------- Perfil ----------
  // Frase motivacional do dia: troca à meia-noite e é a mesma o dia inteiro.
  var FRASES = [
    'Constância vence talento quando o talento não é constante.',
    'Cada questão resolvida é um passo a menos até a posse.',
    'Não pare quando estiver cansado. Pare quando tiver terminado.',
    'O edital é grande, mas você é maior que ele.',
    'Disciplina é fazer o que precisa ser feito, mesmo sem vontade.',
    'Hoje o estudo, amanhã o Diário Oficial.',
    'Errar no treino é o que faz acertar na prova.',
    'Pequenos avanços todos os dias viram grandes resultados.',
    'A vaga já existe. Falta só o seu nome nela.',
    'Quem estuda com método não depende de sorte.',
    'Um bloco de cada vez. Um dia de cada vez.',
    'O cansaço passa; a aprovação fica.',
    'Seu concorrente também está cansado. Continue.',
    'Revise o que errou: é ali que estão os seus pontos.',
    'Foco no processo, o resultado é consequência.',
    'Não existe estudo perdido, só estudo acumulado.',
    'Você não precisa ser perfeito, precisa ser persistente.',
    'A rotina de hoje constrói a nomeação de amanhã.',
    'Quem desiste não aparece na lista de aprovados.',
    'Faça hoje o que o você do futuro vai agradecer.',
    'Mais uma sessão. Só mais uma. É assim que se chega lá.',
    'Lembre por que começou.',
    'Treino difícil, prova fácil.',
    'O sacrifício é temporário; a estabilidade é para sempre.',
    'Progresso, não perfeição.',
    'Vencer o edital é vencer a si mesmo todos os dias.',
    'Sua maior concorrência é a sua versão de ontem.',
    'Estudar quando ninguém está vendo é o que aparece no resultado.',
    'Grandes conquistas exigem rotinas comuns bem feitas.',
    'Acredite no plano e cumpra o ciclo.',
    'Ultrapasse seus limites: sempre existe um nível acima.'
  ];

  function fraseDoDia() {
    var dia = Math.floor(new Date(UI.hoje() + 'T12:00:00').getTime() / 86400000);
    return FRASES[dia % FRASES.length];
  }

  // Dias seguidos com pelo menos uma sessão lançada. A sequência atual continua valendo até o fim de hoje
  // mesmo que ainda não tenha estudado hoje (conta a partir de ontem).
  function qtdDias(n) { return n + (n === 1 ? ' dia' : ' dias'); }

  // Patente atual: abre a janela com todas as patentes, o XP e as pausas.
  function faixaPatente(r) {
    return el('button', { type: 'button', class: 'perfil-patente' + (r.risco ? ' risco' : ''), title: 'Ver minha patente', onclick: Patentes.abrir }, [
      Patentes.insignia(r.indice),
      el('span', { class: 'perfil-patente-corpo' }, [
        el('span', { class: 'perfil-patente-topo' }, [
          el('strong', { text: r.patente.nome }),
          el('span', { class: 'data-fraca' }, [UI.fmtNum(r.xp) + ' XP', r.xpHoje > 0 ? el('span', { class: 'xp-hoje', text: ' · +' + UI.fmtNum(r.xpHoje) + ' hoje' }) : null])
        ]),
        UI.barra(r.pct),
        el('span', { class: 'data-fraca', text: Patentes.textoProxima(r) }),
        r.requisito ? el('span', { class: 'patente-requisito' + (r.requisito.ok ? ' ok' : ''), text: Patentes.textoRequisito(r) }) : null,
        r.risco ? el('span', { class: 'perfil-patente-risco', text: 'Estude hoje para não ser rebaixado' }) : null
      ])
    ]);
  }

  function cartaoPerfil() {
    var p = Dados.db.perfil || {};
    var r = Patentes.calcular();
    return el('section', { class: 'painel perfil-tec' }, [
      el('div', { class: 'perfil-topo' }, [
        fotoPerfil(p),
        el('div', { class: 'perfil-texto' }, [
          el('div', { class: 'perfil-nome', text: p.nome || 'Meu perfil' }),
          el('div', { class: 'perfil-frase', text: '“' + fraseDoDia() + '”' })
        ]),
        UI.botaoEngrenagem(editarPerfil, 'Editar perfil')
      ]),
      faixaPatente(r)
    ]);
  }

  // Dias seguidos de estudo (fica na caixa Conclusão do edital).
  function faixaSequencia(r) {
    return el('div', { class: 'perfil-sequencia' }, [
      el('div', null, [
        el('span', { class: 'perfil-seq-rotulo', text: 'Sequência atual' }),
        el('span', { class: 'perfil-seq-valor', text: qtdDias(r.sequencia) + (r.sequencia === 1 ? ' seguido' : ' seguidos') }),
        r.pausa ? el('span', { class: 'perfil-seq-dica', text: 'em pausa até ' + UI.fmtData(r.pausa.fim) })
          : r.sequencia && !r.estudouHoje ? el('span', { class: 'perfil-seq-dica', text: 'estude hoje para manter' }) : null
      ]),
      el('div', null, [
        el('span', { class: 'perfil-seq-rotulo', text: 'Melhor sequência' }),
        el('span', { class: 'perfil-seq-valor', text: qtdDias(r.melhorSequencia) })
      ])
    ]);
  }

  function fotoPerfil(p) {
    var inicial = el('div', { class: 'perfil-foto perfil-inicial', text: (p.nome || '?').trim().charAt(0).toUpperCase() });
    if (!p.foto) return inicial;
    var img = el('img', { class: 'perfil-foto', src: p.foto, alt: '' });
    img.onerror = function () { img.replaceWith(inicial); };
    return img;
  }

  // Reduz a foto enviada para 256×256 (corte central) e guarda junto com os dados.
  function lerFoto(arquivo, pronto) {
    var leitor = new FileReader();
    leitor.onload = function () {
      var img = new Image();
      img.onload = function () {
        var lado = Math.min(img.width, img.height), tam = 256;
        var c = document.createElement('canvas');
        c.width = c.height = tam;
        c.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, tam, tam);
        pronto(c.toDataURL('image/jpeg', 0.88));
      };
      img.onerror = function () { UI.aviso('Não foi possível ler essa imagem'); };
      img.src = leitor.result;
    };
    leitor.readAsDataURL(arquivo);
  }

  function editarPerfil() {
    var p = Dados.db.perfil || {};
    var foto = p.foto || '';
    var previa = el('div', { class: 'perfil-previa' });
    function desenharPrevia() { previa.innerHTML = ''; previa.appendChild(fotoPerfil({ nome: nome.value, foto: foto })); }
    var nome = el('input', { type: 'text', value: p.nome || '', placeholder: 'Seu nome' });
    var cargo = el('input', { type: 'text', value: p.cargo || 'Auditor Fiscal - Área Fiscal', placeholder: 'Auditor Fiscal - Área Fiscal' });
    var arquivo = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: function () {
      if (arquivo.files[0]) lerFoto(arquivo.files[0], function (url) { foto = url; desenharPrevia(); });
    } });
    desenharPrevia();

    UI.modal('Perfil', [
      el('div', { class: 'perfil-editar-foto' }, [
        previa,
        el('div', { class: 'pasta-acoes' }, [
          UI.botao('Trocar foto…', function () { arquivo.click(); }, 'btn-secundario'),
          UI.botao('Remover', function () { foto = ''; desenharPrevia(); }, 'btn-secundario'),
          arquivo
        ])
      ]),
      UI.campo('Nome', nome, 'A frase abaixo do nome é escolhida automaticamente e muda todo dia.'),
      UI.campo('Cargo', cargo, 'Aparece embaixo do título, no menu lateral.')
    ], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Salvar', classe: 'btn-primario', acao: function () {
        Dados.atualizarPerfil({ nome: nome.value.trim(), foto: foto, cargo: cargo.value.trim() });
        App.atualizar();
        UI.aviso('Perfil atualizado');
      } }
    ]);
  }

  // ---------- Dashboard: estatísticas, com filtro de matéria e de período ----------
  var CHAVE_FILTRO = 'controle-estudos.filtro-dashboard';
  var OPCOES_PERIODO = [['hoje', 'Hoje'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['tudo', 'Histórico completo'], ['pers', 'Personalizar…']];
  var OPCOES_MAPA = [['7', '7 dias'], ['30', '30 dias'], ['tudo', 'Tudo']];
  var ZONA_ATENCAO = 75;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function filtroSalvo() {
    var f = {};
    try { f = JSON.parse(localStorage.getItem(CHAVE_FILTRO) || '{}') || {}; } catch (e) { f = {}; }
    var m = f.mapa || {};
    return {
      fase: f.fase === 'tudo' ? 'tudo' : 'atual',
      materia: f.materia && Dados.disciplina(f.materia) ? f.materia : '',
      periodo: OPCOES_PERIODO.some(function (o) { return o[0] === f.periodo; }) ? f.periodo : '7',
      de: f.de || '', ate: f.ate || '',
      // O mapa de dificuldades tem filtros próprios, independentes dos de cima.
      mapa: {
        fonte: (m.fonte || f.fonte) === 'tec' ? 'tec' : 'programa',
        materia: m.materia && Dados.disciplina(m.materia) ? m.materia : '',
        periodo: OPCOES_MAPA.some(function (o) { return o[0] === m.periodo; }) ? m.periodo : 'tudo'
      }
    };
  }
  function salvarFiltro(f) { try { localStorage.setItem(CHAVE_FILTRO, JSON.stringify(f)); } catch (e) { /* preferência */ } }

  function primeiraData() { return Dados.db.sessoes.reduce(function (m, s) { return !m || s.data < m ? s.data : m; }, null); }
  function intervalo(f) {
    var hoje = UI.hoje(), de = hoje, ate = hoje;
    if (f.periodo === '7') de = UI.somarDias(hoje, -6);
    else if (f.periodo === '30') de = UI.somarDias(hoje, -29);
    else if (f.periodo === 'tudo') de = primeiraData() || hoje;
    else if (f.periodo === 'pers') {
      var a = f.de || UI.somarDias(hoje, -29), b = f.ate || hoje;
      de = a <= b ? a : b; ate = a <= b ? b : a;
    }
    return { de: de, ate: ate, dias: UI.diasEntre(de, ate) + 1, tudo: f.periodo === 'tudo' };
  }

  function diasEstudados(de, ate, disc) {
    var dias = {};
    Dados.db.sessoes.forEach(function (s) { if (s.tipo !== 'anki' && s.data >= de && s.data <= ate && (!disc || s.disciplinaId === disc)) dias[s.data] = true; });
    return Object.keys(dias).length;
  }

  function diferenca(v, fmt) {
    if (v == null) return null;
    return el('span', { class: classeDiferenca(v) }, (v > 0 ? '+' : v < 0 ? '−' : '') + (v ? fmt(Math.abs(v)) : 'igual') + ' vs. período anterior');
  }

  // Título do relatório: "1 a 7 de novembro", "9 de outubro a 7 de novembro"...
  function tituloPeriodo(iv) {
    function txt(d, comAno, comMes) {
      var o = { day: 'numeric' };
      if (comMes) o.month = 'long';
      if (comAno) o.year = 'numeric';
      return new Date(d + 'T00:00:00').toLocaleDateString('pt-BR', o);
    }
    if (iv.de === iv.ate) return txt(iv.de, iv.de.slice(0, 4) !== UI.hoje().slice(0, 4), true);
    var mesmoAno = iv.de.slice(0, 4) === iv.ate.slice(0, 4), mesmoMes = mesmoAno && iv.de.slice(0, 7) === iv.ate.slice(0, 7);
    var anoFim = iv.ate.slice(0, 4) !== UI.hoje().slice(0, 4) || !mesmoAno;
    return txt(iv.de, !mesmoAno, !mesmoMes) + ' a ' + txt(iv.ate, anoFim, true);
  }

  var ROTULO_RELATORIO = { hoje: 'Relatório de hoje', '7': 'Relatório dos últimos 7 dias', '30': 'Relatório dos últimos 30 dias', tudo: 'Relatório de todo o histórico', pers: 'Relatório do período escolhido' };
  var ROTULO_ANTERIOR = { hoje: 'vs ontem', '7': 'vs semana anterior', '30': 'vs 30 dias anteriores', pers: 'vs período anterior' };

  // Quadro com horas, questões e acurácia do período, comparados com o período anterior de mesmo tamanho.
  function resumoDashboard(iv, disc, f) {
    var r = resumoPeriodo(iv.de, iv.ate, disc);
    var ant = iv.tudo ? null : resumoPeriodo(UI.somarDias(iv.de, -iv.dias), UI.somarDias(iv.de, -1), disc);
    var rotuloAnt = ROTULO_ANTERIOR[f.periodo];
    function comparacao(v, fmt) {
      if (!ant) return el('div', { class: 'dash-num-sub', text: 'Desde o primeiro estudo lançado' });
      return el('div', { class: 'dash-num-sub' }, [
        el('strong', { class: classeDiferenca(v), text: v ? (v > 0 ? '+' : '−') + fmt(Math.abs(v)) : '=' }), ' ' + rotuloAnt
      ]);
    }
    function numero(rotulo, valor, sufixo, sub, classe) {
      return el('div', { class: 'dash-num' }, [
        el('div', { class: 'dash-num-rotulo', text: rotulo }),
        el('div', { class: 'dash-num-valor' + (classe ? ' ' + classe : '') }, [valor, sufixo ? el('small', { text: sufixo }) : null]),
        sub
      ]);
    }
    var classeAcerto = !r.feitas ? '' : r.pct >= 80 ? 'bom' : r.pct >= ZONA_ATENCAO ? 'medio' : 'ruim';
    return el('section', { class: 'painel dash-resumo' }, [
      numero('Horas estudadas', fmtHoras(r.segundos), '', comparacao(r.segundos - (ant ? ant.segundos : 0), fmtHoras)),
      numero('Questões', UI.fmtNum(r.feitas), '', comparacao(r.feitas - (ant ? ant.feitas : 0), UI.fmtNum)),
      numero('Acurácia', r.feitas ? UI.fmtNum(Math.round(r.pct)) : '—', r.feitas ? '%' : '',
        el('div', { class: 'dash-num-sub' }, [el('strong', { text: UI.fmtNum(r.acertos) }), r.acertos === 1 ? ' certa' : ' certas',
          ant && r.feitas && ant.feitas ? el('span', { class: classeDiferenca(r.pct - ant.pct), text: ' · ' + (r.pct >= ant.pct ? '+' : '−') +
            fmtDecimal(Math.abs(r.pct - ant.pct)) + ' p.p.' }) : null]), classeAcerto)
    ]);
  }

  // Meta de horas: a meta semanal (de todas as matérias), proporcional ao tamanho do período.
  function caixaMetaPeriodo(iv, f) {
    var metaSeg = (Number((Dados.db.metas || {}).horas) || 0) * 3600;
    var feito = resumoPeriodo(iv.de, iv.ate).segundos;
    var semanal = f.periodo === '7';
    var plano = metaSeg * iv.dias / 7;
    var pct = plano ? feito / plano * 100 : 0;
    var C = 2 * Math.PI * 52, len = Math.min(100, pct) / 100 * C;
    var anel = el('div', { class: 'dash-anel', html: '<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--superficie-3)" stroke-width="12"/>' +
      (len ? '<circle cx="60" cy="60" r="52" fill="none" stroke="var(--verde)" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + len.toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 60 60)"/>' : '') +
      '</svg><span>' + (plano ? Math.floor(pct) + '%' : '—') + '</span>' });
    var corpo = plano ? [
      el('div', { class: 'dash-num-rotulo', text: semanal ? 'Meta semanal' : 'Meta do período' }),
      el('strong', { class: 'dash-meta-valor', text: fmtHoras(feito) + ' de ' + fmtHoras(plano) }),
      el('span', { class: 'data-fraca', text: semanal ? 'Planejado: ' + fmtHoras(plano) : 'Meta semanal de ' + fmtHoras(metaSeg) + ', proporcional a ' + qtdDias(iv.dias) }),
      f.materia ? el('span', { class: 'data-fraca', text: 'Horas de todas as matérias' }) : null
    ] : [
      el('div', { class: 'dash-num-rotulo', text: 'Meta semanal' }),
      el('span', { class: 'data-fraca', text: 'Nenhuma meta de horas definida.' }),
      UI.botao('Definir meta', editarMetas, 'btn-secundario')
    ];
    return el('section', { class: 'painel dash-meta' }, [anel, el('div', { class: 'dash-meta-corpo' }, corpo)]);
  }

  // "Seu ritmo": horas por dia (até 14 dias) ou por semana/mês, com a linha da meta e "folga" nos dias sem estudo.
  function graficoRitmo(iv, disc) {
    var bk = baldes(iv, disc);
    var metaDia = (Number((Dados.db.metas || {}).horas) || 0) * 3600 / 7;
    var porDia = bk.tipo === 'dia';
    bk.lista.forEach(function (s) { s.meta = metaDia * s.dias; });
    var metaRef = porDia ? metaDia : bk.tipo === 'semana' ? metaDia * 7 : metaDia * 30;
    // Folga no topo para o rótulo das horas caber acima da barra mais alta.
    var maximo = Math.max.apply(null, bk.lista.map(function (s) { return s.segundos; }).concat([disc ? 0 : metaRef, 1])) * 1.15;
    var colunas = bk.lista.map(function (s) {
      var h = s.segundos / maximo * 100;
      var bateu = !disc && s.meta && s.segundos >= s.meta;
      return comDica(el('div', { class: 'ritmo-col' }, [
        el('div', { class: 'ritmo-area' }, s.segundos ? [
          el('span', { class: 'ritmo-valor', text: fmtHoras(s.segundos) }),
          el('div', { class: 'ritmo-barra' + (bateu ? ' bateu' : ''), style: { height: Math.max(2, h) + '%' } })
        ] : [el('span', { class: 'ritmo-folga', text: 'folga' }), el('div', { class: 'ritmo-vazio' })]),
        el('div', { class: 'ritmo-rotulo' }, [el('strong', { text: s.rotulo }), s.sub ? el('span', { text: s.sub }) : null])
      ]), dicaHoras(s).concat(!disc && s.meta ? ['Meta: ' + fmtHoras(s.meta)] : []));
    });
    var linha = !disc && metaRef ? el('div', { class: 'ritmo-guia' }, el('div', { class: 'ritmo-meta', style: { bottom: (metaRef / maximo * 100) + '%' } })) : null;
    var nome = porDia ? (iv.dias === 1 ? 'Seu ritmo hoje' : 'Seu ritmo nos ' + iv.dias + ' dias') : bk.tipo === 'semana' ? 'Seu ritmo por semana' : 'Seu ritmo por mês';
    var legenda = !disc && metaRef ? el('span', { class: 'ritmo-legenda' }, [el('i'), (porDia ? 'meta diária ' : bk.tipo === 'semana' ? 'meta semanal ' : 'meta mensal ≈ ') + fmtHoras(metaRef)])
      : disc ? el('span', { class: 'data-fraca', text: 'A meta vale para todas as matérias' }) : null;
    return el('section', { class: 'painel cartao-grafico' }, [
      el('div', { class: 'grafico-topo' }, [el('h2', { class: 'secao-titulo', text: nome }), legenda]),
      el('div', { class: 'ritmo' + (bk.lista.length > 8 ? ' ritmo-denso' : '') }, [el('div', { class: 'ritmo-colunas' }, colunas), linha])
    ]);
  }

  // Períodos do gráfico: por dia até 14 dias, por semana até 120 dias e por mês acima disso.
  function baldes(iv, disc) {
    var lista = [], tipo = iv.dias <= 14 ? 'dia' : iv.dias <= 120 ? 'semana' : 'mes', r, d;
    if (tipo === 'dia') {
      for (d = iv.de; d <= iv.ate; d = UI.somarDias(d, 1)) {
        r = resumoPeriodo(d, d, disc);
        var dt = new Date(d + 'T00:00:00');
        r.rotulo = semPonto(dt.toLocaleDateString('pt-BR', { weekday: 'short' })).slice(0, 3);
        r.sub = UI.fmtData(d).slice(0, 5);
        r.dias = 1;
        r.nome = semPonto(dt.toLocaleDateString('pt-BR', { weekday: 'long' })) + ', ' + UI.fmtData(d);
        lista.push(r);
      }
    } else if (tipo === 'semana') {
      for (d = inicioSemana(iv.de); d <= iv.ate; d = UI.somarDias(d, 7)) {
        var a = d < iv.de ? iv.de : d, b = UI.somarDias(d, 6) > iv.ate ? iv.ate : UI.somarDias(d, 6);
        r = resumoPeriodo(a, b, disc);
        r.rotulo = UI.fmtData(a).slice(0, 5);
        r.nome = 'De ' + UI.fmtData(a) + ' a ' + UI.fmtData(b);
        r.dias = UI.diasEntre(a, b) + 1;
        lista.push(r);
      }
    } else {
      var ini = new Date(iv.de + 'T00:00:00');
      for (var m = new Date(ini.getFullYear(), ini.getMonth(), 1); iso(m) <= iv.ate; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
        var fim = new Date(m.getFullYear(), m.getMonth() + 1, 0);
        var a2 = iso(m) < iv.de ? iv.de : iso(m), b2 = iso(fim) > iv.ate ? iv.ate : iso(fim);
        r = resumoPeriodo(a2, b2, disc);
        r.rotulo = semPonto(m.toLocaleDateString('pt-BR', { month: 'short' }));
        r.sub = String(m.getFullYear());
        r.dias = UI.diasEntre(a2, b2) + 1;
        r.nome = semPonto(m.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }));
        lista.push(r);
      }
    }
    return { tipo: tipo, lista: lista };
  }

  function graficoQuestoes(iv, disc) {
    function pct1(v) { return UI.fmtPct(Math.round(v * 10) / 10); }
    var bk = baldes(iv, disc), nomeTipo = { dia: 'por dia', semana: 'por semana', mes: 'por mês' }[bk.tipo];
    var feitas = 0, acertos = 0;
    var quest = bk.lista.map(function (s) {
      feitas += s.feitas; acertos += s.acertos;
      return { rotulo: bk.tipo === 'dia' && bk.lista.length > 7 ? s.sub : s.rotulo, valor: s.feitas, textoValor: UI.fmtNum(s.feitas), pct: s.feitas ? s.pct : null,
        dica: [s.nome, UI.fmtNum(s.feitas) + ' questões', s.feitas ? 'Acerto: ' + pct1(s.pct) : 'Sem questões'] };
    });
    return el('section', { class: 'painel cartao-grafico' }, [
      el('div', { class: 'grafico-topo' }, [el('h2', { class: 'secao-titulo', text: 'Questões e acerto' }), el('span', { class: 'data-fraca', text: 'Agrupado ' + nomeTipo })]),
      el('div', { class: 'legenda' }, [itemLegenda('barra', 'Questões', UI.fmtNum(feitas)), itemLegenda('linha', 'Média de acertos', feitas ? pct1(acertos / feitas * 100) : '—')]),
      graficoColunas(quest, 'Sem questões neste período.', true)
    ]);
  }

  // Rosca de horas por matéria (ou teoria x questões, quando uma matéria está filtrada).
  function rosca(fatias, centro, sub) {
    var total = fatias.reduce(function (s, f) { return s + f.valor; }, 0), R = 60, C = 2 * Math.PI * R, ini = 0;
    var maior = fatias.reduce(function (m, f) { return Math.max(m, f.valor); }, 0) || 1;
    var svg = '<svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="60" fill="none" stroke="var(--superficie-3)" stroke-width="22"/>';
    fatias.forEach(function (f) {
      if (!f.valor) return;
      var len = f.valor / total * C;
      svg += '<circle cx="80" cy="80" r="60" fill="none" stroke="' + f.cor + '" stroke-width="22" stroke-dasharray="' + len.toFixed(2) + ' ' + C.toFixed(2) + '" stroke-dashoffset="' + (-ini).toFixed(2) + '" transform="rotate(-90 80 80)"/>';
      ini += len;
    });
    svg += '</svg>';
    return el('div', { class: 'rosca' }, [
      el('div', { class: 'rosca-grafico' }, [el('div', { html: svg }), el('div', { class: 'rosca-centro' }, [el('strong', { text: centro }), el('span', { text: sub })])]),
      el('ul', { class: 'rosca-legenda' }, fatias.filter(function (f) { return f.valor; }).sort(function (a, b) { return b.valor - a.valor; }).map(function (f) {
        return el('li', null, [el('span', { class: 'bolinha', style: { background: f.cor } }), el('span', { class: 'rosca-nome', text: f.nome }),
          el('strong', { text: fmtHoras(f.valor) }), el('span', { class: 'data-fraca', text: Math.round(f.valor / total * 100) + '%' }),
          // Barrinha proporcional à maior matéria: só aparece no celular.
          el('span', { class: 'rosca-barra' }, el('span', { style: { width: (f.valor / maior * 100).toFixed(1) + '%', background: f.cor } }))]);
      }))
    ]);
  }

  function horasPorMateria(iv, disc) {
    var fatias;
    if (disc) {
      var r = resumoPeriodo(iv.de, iv.ate, disc);
      fatias = [{ nome: 'Teoria', valor: r.teoria, cor: '#3b8cf0' }, { nome: 'Questões', valor: r.questoes, cor: '#3ecf7c' }];
    } else {
      fatias = Dados.disciplinas().map(function (d) { return { nome: d.nome, cor: d.cor, valor: resumoPeriodo(iv.de, iv.ate, d.id).segundos }; });
      fatias.push({ nome: 'Anki', cor: '#45cdbd', valor: resumoPeriodo(iv.de, iv.ate).anki }); // sem matéria: fatia própria, para o total bater com as horas
    }
    var total = fatias.reduce(function (s, f) { return s + f.valor; }, 0);
    var cartao = cartaoGrafico(disc ? 'Teoria x questões' : 'Horas por matéria', 'No período escolhido',
      total ? rosca(fatias, fmtHoras(total), 'no período') : el('div', { class: 'grafico-vazio', text: 'Sem estudos neste período.' }));
    cartao.classList.add('cartao-horas');
    return cartao;
  }

  // Progresso no edital: assuntos de teoria concluídos e baterias de questões concluídas, por matéria.
  function progressoEdital(disc) {
    var linhas = Dados.disciplinas().filter(function (d) { return disc ? d.id === disc : !d.ehGrupo; }).map(function (d) {
      var t = Dados.progressoTeoria(d.id), itens = Dados.planoTeoria(d.id).itens.filter(function (it) { return it.tipo === 'bateria' || (it.tipo === 'pdf' && it.parte !== 'erradas'); });
      var bat = itens.length ? itens.filter(function (it) { return it.concluido; }).length / itens.length * 100 : 0;
      return { d: d, teoria: t.total ? t.pct : 0, bat: bat, temTeoria: !!t.total, temBat: !!itens.length };
    }).filter(function (x) { return x.temTeoria || x.temBat; });
    var conteudo = linhas.length ? el('div', { class: 'progresso-edital' }, linhas.map(function (x) {
      return comDica(el('div', { class: 'progresso-linha' }, [
        el('span', { class: 'progresso-nome' }, [el('span', { class: 'bolinha', style: { background: x.d.cor } }), x.d.nome]),
        el('div', { class: 'progresso-barras' }, [
          el('div', { class: 'progresso-trilho' }, el('div', { class: 'progresso-teoria', style: { width: x.teoria + '%' } })),
          el('div', { class: 'progresso-trilho' }, el('div', { class: 'progresso-questoes', style: { width: x.bat + '%' } }))
        ]),
        el('span', { class: 'progresso-num' }, [el('strong', { text: Math.round(x.teoria) + '%' }), ' / ' + Math.round(x.bat) + '%'])
      ]), [x.d.nome, 'Teoria: ' + Math.round(x.teoria) + '% dos assuntos', 'Questões: ' + Math.round(x.bat) + '% das baterias']);
    })) : el('div', { class: 'grafico-vazio', text: 'Cadastre os blocos de teoria para ver o progresso.' });
    return el('section', { class: 'painel cartao-grafico' }, [
      el('div', { class: 'grafico-topo' }, [
        el('h2', { class: 'secao-titulo', text: 'Progresso no edital' }),
        el('div', { class: 'legenda' }, [itemLegenda('teoria', 'Teoria'), itemLegenda('questoes', 'Baterias de questões')])
      ]),
      conteudo
    ]);
  }

  function acertoPorMateria(iv, disc) {
    var itens = Dados.disciplinas().filter(function (d) { return !disc || d.id === disc; }).map(function (d) {
      var r = resumoPeriodo(iv.de, iv.ate, d.id);
      return r.feitas ? { nome: d.nome, cor: d.cor, pct: r.pct, texto: UI.fmtPct(Math.round(r.pct * 10) / 10),
        dica: [d.nome, UI.fmtNum(r.feitas) + ' questões no período', r.acertos + ' acertos · ' + r.erros + ' erros'] } : null;
    }).filter(Boolean).sort(function (a, b) { return a.pct - b.pct; });
    return cartaoGrafico('Taxa de acerto por matéria', 'No período escolhido, da menor para a maior', graficoBarras(itens, 'Sem questões neste período.'));
  }

  // ---------- Mapa de dificuldades ----------
  // Programa: cada ponto é um bloco de teoria, com as questões dos cadernos de teoria lançadas no período (tamanho = relevância).
  // TEC: cada ponto é um assunto das planilhas importadas (tamanho = quantidade de questões).
  function pontosPrograma(iv, disc) {
    var porCaderno = {}, pontos = [];
    Dados.db.sessoes.forEach(function (s) {
      if (s.data < iv.de || s.data > iv.ate || (disc && s.disciplinaId !== disc)) return;
      (s.cadernos || []).forEach(function (l) {
        if (!l.cadernoId) return;
        var x = porCaderno[l.cadernoId] || (porCaderno[l.cadernoId] = { n: 0, a: 0 }), a = Number(l.acertos) || 0;
        x.a += a; x.n += a + (Number(l.erros) || 0);
      });
    });
    Dados.disciplinas().forEach(function (d) {
      if (disc && d.id !== disc) return;
      Dados.blocosDe(d.id).forEach(function (b) {
        var c = Dados.cadernoDoBloco(b.id), x = c && porCaderno[c.id];
        if (!x || !x.n) return;
        var rel = Dados.relevancia(b);
        pontos.push({ nome: b.nome, materia: d.nome, cor: d.cor, n: x.n, pct: x.a / x.n * 100, peso: rel, extra: 'Relevância: ' + rel + ' de 5' });
      });
    });
    return pontos;
  }
  function pontosTec(disc) {
    var pontos = [];
    if (!window.Estatisticas || !Estatisticas.agregar) return pontos;
    Estatisticas.agregar({ importacao: '', disciplina: disc || '' }).forEach(function (d) {
      d.topicos.forEach(function (t) {
        if (!t.folha || t.feitas < MINIMO_TEC) return;
        pontos.push({ nome: t.nome, materia: d.disciplina.nome, cor: d.disciplina.cor, n: t.feitas, pct: t.acertos / t.feitas * 100, peso: t.feitas,
          extra: (t.caminho && t.caminho.length ? t.caminho.join(' › ') : '') });
      });
    });
    return pontos;
  }

  var MINIMO_TEC = 5;
  function corAcerto(p) { return p >= 85 ? '#3ecf7c' : p >= ZONA_ATENCAO ? '#f2b33d' : '#f2607a'; }

  function graficoDispersao(pontos, fonte) {
    var estreito = window.innerWidth < 700; // no celular, desenho mais estreito para o texto não ficar minúsculo
    var L = estreito ? 400 : 760, A = estreito ? 340 : 380, esq = 42, dir = 12, topo = 14, base = 40;
    var maxN = Math.max.apply(null, pontos.map(function (p) { return p.n; }).concat([10]));
    var alvo = maxN * 1.1, passo = Math.pow(10, Math.floor(Math.log10(alvo))) / 2, teto = Math.ceil(alvo / passo) * passo;
    var minPct = Math.min.apply(null, pontos.map(function (p) { return p.pct; }).concat([60]));
    var piso = Math.max(0, Math.floor((minPct - 5) / 10) * 10);
    // Escala de raiz no eixo das questões: espalha os assuntos com poucas questões, que são a maioria.
    function x(n) { return esq + Math.sqrt(n / teto) * (L - esq - dir); }
    function y(p) { return topo + (100 - p) / (100 - piso) * (A - topo - base); }
    var maxPeso = Math.max.apply(null, pontos.map(function (p) { return p.peso; }).concat([1]));
    function raio(p) { return fonte === 'programa' ? 4 + p.peso * 2.2 : 3.5 + 9 * Math.sqrt(p.peso / maxPeso); }
    function no(tag, attrs) { var n = document.createElementNS(SVG_NS, tag); for (var k in attrs) n.setAttribute(k, attrs[k]); return n; }
    var svg = no('svg', { viewBox: '0 0 ' + L + ' ' + A, class: 'mapa-dif-svg', role: 'img', 'aria-label': 'Mapa de dificuldades' });
    svg.appendChild(no('rect', { x: esq, y: y(ZONA_ATENCAO), width: L - esq - dir, height: y(piso) - y(ZONA_ATENCAO), class: 'mapa-zona' }));
    for (var p = piso; p <= 100; p += 10) {
      svg.appendChild(no('line', { x1: esq, x2: L - dir, y1: y(p), y2: y(p), class: 'mapa-grade' }));
      var t = no('text', { x: esq - 8, y: y(p) + 4, class: 'mapa-eixo', 'text-anchor': 'end' }); t.textContent = p + '%'; svg.appendChild(t);
    }
    for (var i = 0; i <= 4; i++) {
      var v = Math.round(teto * i * i / 16), tx = no('text', { x: x(v), y: A - base + 18, class: 'mapa-eixo', 'text-anchor': 'middle' });
      tx.textContent = UI.fmtNum(v); svg.appendChild(tx);
    }
    svg.appendChild(no('line', { x1: esq, x2: L - dir, y1: y(ZONA_ATENCAO), y2: y(ZONA_ATENCAO), class: 'mapa-limite' }));
    if (ZONA_ATENCAO % 10) { var rot = no('text', { x: esq - 8, y: y(ZONA_ATENCAO) + 4, class: 'mapa-rotulo zona', 'text-anchor': 'end' }); rot.textContent = ZONA_ATENCAO + '%'; svg.appendChild(rot); }
    var rz = no('text', { x: esq + 8, y: y(piso) - 8, class: 'mapa-rotulo zona' }); rz.textContent = 'zona de atenção · abaixo de ' + ZONA_ATENCAO + '%'; svg.appendChild(rz);
    var eixoX = no('text', { x: L - dir, y: A - 4, class: 'mapa-eixo', 'text-anchor': 'end' }); eixoX.textContent = 'questões resolvidas →'; svg.appendChild(eixoX);
    pontos.slice().sort(function (a, b) { return b.peso - a.peso; }).forEach(function (pt) {
      var c = no('circle', { cx: x(pt.n), cy: y(pt.pct), r: raio(pt), fill: corAcerto(pt.pct), class: 'mapa-ponto' });
      comDica(c, [pt.nome, pt.materia, 'Acerto: ' + UI.fmtPct(Math.round(pt.pct * 10) / 10) + ' em ' + UI.fmtNum(pt.n) + ' questões'].concat(pt.extra ? [pt.extra] : []));
      svg.appendChild(c);
    });
    return svg;
  }

  function mapaDificuldades(f) {
    var fm = f.mapa, fonte = fm.fonte, disc = fm.materia;
    var iv = intervalo({ periodo: fm.periodo });
    var pontos = fonte === 'tec' ? pontosTec(disc) : pontosPrograma(iv, disc);
    function mudar() { salvarFiltro(f); App.atualizar(); }
    var seletor = el('div', { class: 'alternar', role: 'group', 'aria-label': 'Fonte' }, [['programa', 'Programa (Modo Leitura)'], ['tec', 'TEC (planilhas)']].map(function (o) {
      return el('button', { type: 'button', class: o[0] === fonte ? 'ativo' : '', text: o[1], 'aria-pressed': String(o[0] === fonte),
        onclick: function () { if (o[0] === fonte) return; fm.fonte = o[0]; mudar(); } });
    }));
    var materia = el('select', { class: 'dash-materia', 'aria-label': 'Matéria do mapa', onchange: function () { fm.materia = materia.value; mudar(); } },
      [el('option', { value: '', text: 'Todas as matérias', selected: !disc })].concat(Dados.disciplinas().map(function (d) {
        return el('option', { value: d.id, text: nomeComFase(d), selected: d.id === disc });
      })));
    var periodo = fonte === 'programa' ? el('div', { class: 'alternar', role: 'group', 'aria-label': 'Período do mapa' }, OPCOES_MAPA.map(function (o) {
      return el('button', { type: 'button', class: o[0] === fm.periodo ? 'ativo' : '', text: o[1], 'aria-pressed': String(o[0] === fm.periodo),
        onclick: function () { if (o[0] === fm.periodo) return; fm.periodo = o[0]; mudar(); } });
    })) : el('span', { class: 'data-fraca', text: 'Todas as planilhas importadas' });
    var revisar = pontos.filter(function (p) { return p.pct < ZONA_ATENCAO; })
      .sort(function (a, b) { return b.n - a.n || a.pct - b.pct; }).slice(0, 8);
    var explica = fonte === 'tec'
      ? 'Cada ponto é um assunto das planilhas do TEC com ' + MINIMO_TEC + ' questões ou mais. O tamanho é a quantidade de questões.'
      : 'Cada ponto é um bloco de teoria, com as questões do caderno de teoria dele. O tamanho é a relevância do bloco.';
    return el('section', { class: 'painel cartao-grafico' }, [
      el('div', { class: 'grafico-topo' }, [el('h2', { class: 'secao-titulo', text: 'Mapa de dificuldades' }), seletor]),
      el('div', { class: 'dash-filtros mapa-filtros' }, [materia, periodo]),
      el('p', { class: 'data-fraca mapa-explica', text: explica }),
      el('div', { class: 'mapa-dif' }, [
        pontos.length ? el('div', { class: 'mapa-dif-grafico' }, graficoDispersao(pontos, fonte))
          : el('div', { class: 'grafico-vazio', text: fonte === 'tec' ? 'Nenhuma planilha do TEC importada para esta seleção.' : 'Sem questões de cadernos de teoria neste período.' }),
        el('div', { class: 'mapa-revisar' }, [
          el('div', { class: 'caixa-titulo', text: 'Revise primeiro' }),
          revisar.length ? el('ol', { class: 'mapa-revisar-lista' }, revisar.map(function (p) {
            return el('li', null, [
              el('span', { class: 'mapa-revisar-nome', text: p.nome }),
              el('span', { class: 'data-fraca', text: p.materia + ' · ' + UI.fmtPct(Math.round(p.pct * 10) / 10) + ' em ' + UI.fmtNum(p.n) })
            ]);
          })) : el('p', { class: 'data-fraca', text: pontos.length ? 'Nada abaixo de ' + ZONA_ATENCAO + '%. Dificuldades vencidas!' : '—' }),
          el('div', { class: 'mapa-legenda' }, [
            el('span', null, [el('i', { style: { background: '#3ecf7c' } }), '85% ou mais']),
            el('span', null, [el('i', { style: { background: '#f2b33d' } }), ZONA_ATENCAO + '% a 85%']),
            el('span', null, [el('i', { style: { background: '#f2607a' } }), 'abaixo de ' + ZONA_ATENCAO + '%'])
          ])
        ])
      ])
    ]);
  }

  // ---------- Leitura: páginas lidas e aulas vistas ----------
  function paginasNoPeriodo(de, ate, disc) {
    var p = 0, sessoes = 0;
    Dados.db.sessoes.forEach(function (s) {
      if (s.tipo !== 'teoria' || !s.paginas || s.data < de || s.data > ate || (disc && s.disciplinaId !== disc)) return;
      var n = 0; for (var id in s.paginas) n += Number(s.paginas[id]) || 0;
      if (n > 0) { p += n; sessoes++; }
    });
    return { paginas: p, sessoes: sessoes };
  }
  // Situação das aulas de uma matéria (ou de todas): aulas vistas, PDFs vistos, páginas lidas e cadastradas.
  function situacaoAulas(disc) {
    var r = { aulas: 0, vistas: 0, pdfs: 0, pdfsVistos: 0, paginas: 0, lidas: 0 };
    (disc ? Dados.db.blocos : Dados.blocosDeTeoria()).forEach(function (b) {
      if (disc && b.disciplinaId !== disc) return;
      (b.materiais || []).forEach(function (a) {
        r.aulas++; if (a.concluido) r.vistas++;
        if (a.tipo === 'pdf') { r.pdfs++; if (a.concluido) r.pdfsVistos++; }
        var l = Dados.leituraAula(a);
        if (l.total) { r.paginas += l.total; r.lidas += a.concluido ? l.total : l.lidas; }
      });
    });
    return r;
  }
  function painelLeitura(iv, disc, f) {
    var atual = paginasNoPeriodo(iv.de, iv.ate, disc);
    var ant = iv.tudo ? null : paginasNoPeriodo(UI.somarDias(iv.de, -iv.dias), UI.somarDias(iv.de, -1), disc);
    var concluidas = 0;
    Dados.db.blocos.forEach(function (b) {
      if (disc && b.disciplinaId !== disc) return;
      (b.materiais || []).forEach(function (a) { if (a.concluido && !a.herdado && a.dataConclusao >= iv.de && a.dataConclusao <= iv.ate) concluidas++; });
    });
    var sit = situacaoAulas(disc), ppm = Dados.paginasPorMeta();
    var mediaReal = atual.sessoes ? atual.paginas / atual.sessoes : null;
    function numero(rotulo, valor, sub) {
      return el('div', { class: 'leitura-num' }, [el('div', { class: 'dash-num-rotulo', text: rotulo }), el('div', { class: 'leitura-valor', text: valor }), sub ? el('div', { class: 'dash-num-sub' }, sub) : null]);
    }
    var dif = ant ? atual.paginas - ant.paginas : null;
    var linhas = [];
    if (!disc) {
      Dados.materias().forEach(function (d) {
        var s = situacaoAulas(d.id);
        if (!s.aulas) return;
        linhas.push(el('div', { class: 'leitura-linha' }, [
          el('span', { class: 'leitura-materia' }, [el('span', { class: 'bolinha', style: { background: d.cor } }), el('span', { text: nomeComFase(d) })]),
          el('span', { class: 'data-fraca', text: s.vistas + '/' + s.aulas + ' aulas' + (s.paginas ? ' · ' + UI.fmtNum(s.lidas) + '/' + UI.fmtNum(s.paginas) + ' págs.' : '') }),
          UI.barra(s.paginas ? s.lidas / s.paginas * 100 : s.vistas / s.aulas * 100, d.cor)
        ]));
      });
    }
    return el('section', { class: 'painel cartao-grafico painel-leitura' }, [
      el('div', { class: 'grafico-topo' }, [el('h2', { class: 'secao-titulo', text: 'Leitura' }), el('span', { class: 'data-fraca', text: 'Páginas dos PDFs e aulas vistas' })]),
      el('div', { class: 'leitura-numeros' }, [
        numero('Páginas lidas', UI.fmtNum(atual.paginas), dif == null ? 'no período' : [el('strong', { class: classeDiferenca(dif), text: dif ? (dif > 0 ? '+' : '−') + UI.fmtNum(Math.abs(dif)) : '=' }), ' ' + (ROTULO_ANTERIOR[f.periodo] || 'vs período anterior')]),
        numero('Aulas concluídas', UI.fmtNum(concluidas), 'no período'),
        numero('Páginas por tarefa', mediaReal == null ? '—' : String(Math.round(mediaReal * 10) / 10).replace('.', ','), ppm ? 'configurado: ' + ppm : 'sem valor em Configurações'),
        numero('Aulas vistas', sit.aulas ? sit.vistas + '/' + sit.aulas : '—', sit.pdfs ? sit.pdfsVistos + '/' + sit.pdfs + ' PDFs' + (sit.paginas ? ' · ' + UI.fmtNum(sit.lidas) + '/' + UI.fmtNum(sit.paginas) + ' págs.' : '') : 'nenhum PDF cadastrado')
      ]),
      sit.aulas ? el('div', { class: 'leitura-progresso' }, [
        el('div', { class: 'data-fraca', text: sit.paginas ? 'Páginas lidas de todos os PDFs com páginas: ' + UI.fmtPct(Math.round(sit.lidas / sit.paginas * 100)) : 'Aulas vistas: ' + UI.fmtPct(Math.round(sit.vistas / sit.aulas * 100)) }),
        UI.barra(sit.paginas ? sit.lidas / sit.paginas * 100 : sit.vistas / sit.aulas * 100)
      ]) : null,
      linhas.length ? el('div', { class: 'leitura-lista' }, linhas) : null
    ]);
  }

  function filtrosDashboard(f, iv) {
    function mudar() { salvarFiltro(f); App.atualizar(); }
    var materia = el('select', { class: 'dash-materia', 'aria-label': 'Matéria', onchange: function () { f.materia = materia.value; mudar(); } },
      [el('option', { value: '', text: 'Todas as matérias', selected: !f.materia })].concat(Dados.disciplinas().map(function (d) {
        return el('option', { value: d.id, text: nomeComFase(d), selected: d.id === f.materia });
      })));
    // Fase: só a atual ou o acumulado de todas (aparece quando existe mais de uma fase).
    var fase = Dados.idsDasFases().length > 1 ? el('select', { class: 'dash-materia', 'aria-label': 'Fase', onchange: function () { f.fase = fase.value; f.materia = ''; mudar(); } }, [
      el('option', { value: 'atual', text: 'Fase atual: ' + Dados.faseAtual().nome, selected: f.fase !== 'tudo' }),
      el('option', { value: 'tudo', text: 'Tudo (todas as fases)', selected: f.fase === 'tudo' })
    ]) : null;
    var periodo = el('div', { class: 'dash-periodos', role: 'group', 'aria-label': 'Período' }, OPCOES_PERIODO.map(function (o) {
      return el('button', { type: 'button', class: o[0] === f.periodo ? 'ativo' : '', text: o[1], 'aria-pressed': String(o[0] === f.periodo),
        onclick: function () { if (o[0] === f.periodo) return; f.periodo = o[0]; if (o[0] === 'pers' && !f.de) { f.de = iv.de; f.ate = iv.ate; } mudar(); } });
    }));
    var imprimir = el('button', { type: 'button', class: 'btn-imprimir', title: 'Imprimir o relatório', 'aria-label': 'Imprimir o relatório', onclick: function () { window.print(); } }, UI.icone('imprimir'));
    var datas = f.periodo === 'pers' ? el('div', { class: 'dash-datas' }, [
      el('input', { type: 'date', value: iv.de, max: UI.hoje(), onchange: function (e) { f.de = e.target.value; mudar(); } }),
      el('span', { text: 'até' }),
      el('input', { type: 'date', value: iv.ate, max: UI.hoje(), onchange: function (e) { f.ate = e.target.value; mudar(); } })
    ]) : null;
    return el('div', { class: 'dash-controles' }, [el('div', { class: 'dash-controles-linha' }, [periodo, imprimir]), el('div', { class: 'dash-controles-linha' }, [datas, fase, materia])]);
  }

  // Nome da matéria com a fase, na visão de todas as fases (a mesma matéria pode existir em várias).
  function nomeComFase(d) { return Dados.estaMesclado() ? d.nome + ' · ' + Dados.faseDe(d.id).nome : d.nome; }

  function render(raiz) {
    var tudo = false;
    try { tudo = (JSON.parse(localStorage.getItem(CHAVE_FILTRO) || '{}') || {}).fase === 'tudo'; } catch (e) { tudo = false; }
    if (tudo && Dados.idsDasFases().length > 1) return Dados.comTodosOsEspacos(function () { renderPainel(raiz); });
    renderPainel(raiz);
  }
  function renderPainel(raiz) {
    var f = filtroSalvo(), iv = intervalo(f), disc = f.materia;
    var d = disc ? Dados.disciplina(disc) : null;
    if (Dados.estaVazio()) {
      raiz.appendChild(el('div', { class: 'pagina-topo' }, el('h1', { class: 'pagina-titulo', text: 'Dashboard' })));
      raiz.appendChild(el('div', { class: 'vazio' }, [el('p', { class: 'vazio-destaque', text: 'Ainda não há estudos para mostrar.' }),
        el('div', { class: 'vazio-acoes' }, el('a', { class: 'btn btn-primario', href: '#/teoria', text: 'Ir para o Controle de Teoria' }))]));
      return;
    }
    var dias = diasEstudados(iv.de, iv.ate, disc);
    raiz.appendChild(el('div', { class: 'dash-cabeca' }, [
      el('div', { class: 'dash-titulos' }, [
        el('div', { class: 'dash-chamada' }, [el('span', { class: 'dash-ponto' }), ROTULO_RELATORIO[f.periodo] + (Dados.estaMesclado() ? ' · todas as fases' : '') + (d ? ' · ' + nomeComFase(d) : '')]),
        el('h1', { class: 'dash-titulo', text: tituloPeriodo(iv) }),
        el('div', { class: 'dash-sub', text: dias + ' de ' + qtdDias(iv.dias) + ' estudados.' })
      ]),
      filtrosDashboard(f, iv)
    ]));
    raiz.appendChild(el('div', { class: 'dash-topo' }, [resumoDashboard(iv, disc, f), caixaMetaPeriodo(iv, f)]));
    raiz.appendChild(graficoRitmo(iv, disc));
    var mapa = MapaMetas.painel(); // o edital inteiro: não segue o período nem a matéria do relatório
    if (mapa) raiz.appendChild(mapa);
    raiz.appendChild(el('div', { class: 'grade-dois' }, [graficoQuestoes(iv, disc), horasPorMateria(iv, disc)]));
    raiz.appendChild(el('div', { class: 'grade-dois' }, [progressoEdital(disc), acertoPorMateria(iv, disc)]));
    raiz.appendChild(painelLeitura(iv, disc, f));
    raiz.appendChild(mapaDificuldades(f));
  }

  // ---------- Matéria finalizada: janela com o resumo do desempenho e o ciclo atualizado ----------
  // Aparece uma vez depois do ajuste automático do ciclo (Dados.ajustarCicloAuto guarda o resumo em ciclo.ajuste).
  var ajusteAberto = false;
  function desempenhoMateria(id) {
    var ss = Dados.sessoesDe(id), q = Dados.statsQuestoes(id), p = Dados.progressoTeoria(id);
    var datas = ss.map(function (s) { return s.data; }).filter(Boolean).sort();
    var dias = datas.length ? Math.round((new Date(datas[datas.length - 1] + 'T12:00') - new Date(datas[0] + 'T12:00')) / 86400000) + 1 : 0;
    var tT = Dados.tempoAcumulado(id, 'teoria'), tQ = Dados.tempoAcumulado(id, 'questoes'), tTot = Dados.tempoAcumulado(id);
    function kpi(rot, val, sub) { return el('div', { class: 'fim-kpi' }, [el('span', { class: 'fim-kpi-rot', text: rot }), el('strong', { text: val }), sub ? el('small', { text: sub }) : null]); }
    return el('div', { class: 'fim-desempenho' }, [
      kpi('Tempo total', fmtHoras(tTot), 'teoria ' + fmtHoras(tT) + ' · questões ' + fmtHoras(tQ)),
      kpi('Questões', q.feitas ? UI.fmtNum(q.feitas) : '—', q.feitas ? UI.fmtNum(q.acertos) + ' acertos · ' + UI.fmtNum(q.erros) + ' erros' : null),
      kpi('Acerto', q.feitas ? UI.fmtPct(Math.round(q.pct * 10) / 10) : '—', null),
      kpi('Período', dias ? dias + (dias === 1 ? ' dia' : ' dias') : '—', ss.length + (ss.length === 1 ? ' sessão' : ' sessões') + ' · ' + p.total + ' aulas')
    ]);
  }
  function mostrarAjusteCiclo() {
    var a = Dados.db.ciclo && Dados.db.ciclo.ajuste;
    if (!a || ajusteAberto) return;
    ajusteAberto = true;
    function cor(id) { var d = Dados.disciplina(id); return d ? d.cor : '#999'; }
    function linha(x, classe, sub, selo) {
      return el('div', { class: 'fim-linha' + (classe ? ' ' + classe : '') }, [
        el('span', { class: 'bolinha', style: { background: cor(x.id) } }),
        el('span', { class: 'fim-linha-txt' }, [el('strong', { text: x.nome }), el('small', { text: sub })]),
        selo ? el('span', { class: 'selo-modo ' + selo, text: selo === 'revisao' ? 'Revisão' : 'Teoria' }) : null
      ]);
    }
    var fin = a.finalizadas || [];
    var titulo = fin.length ? (fin.length === 1 ? fin[0].nome + ': teoria concluída!' : 'Teoria concluída em ' + fin.length + ' matérias!') : 'O ciclo foi atualizado';
    var corpo = [
      el('div', { class: 'fim-cab' }, [el('div', { class: 'fim-ico' }, UI.icone('check')), el('h2', { text: titulo }),
        el('p', { text: fin.length ? (fin.length === 1 ? 'A matéria passou' : 'As matérias passaram') + ' para o Modo Revisão. O ciclo foi atualizado.' : 'As matérias mudaram e as vagas foram recalculadas.' })])
    ];
    fin.forEach(function (x) {
      if (Dados.disciplina(x.id)) corpo.push(el('div', { class: 'fim-bloco' }, [el('div', { class: 'fim-rotulo', text: 'Como foi ' + x.nome }), desempenhoMateria(x.id)]));
    });
    var mudou = fin.map(function (x) { return linha(x, '', (x.grupo ? 'Agora é estudada em ' + x.grupo : 'Agora ' + x.vezes + '× no ciclo') + (x.de ? ' (era ' + x.de + '×)' : ''), 'revisao'); })
      .concat((a.voltaram || []).map(function (x) { return linha(x, '', 'Voltou para a teoria · ' + x.vezes + '× no ciclo', 'leitura'); }));
    if (mudou.length) corpo.push(el('div', { class: 'fim-bloco' }, mudou));
    if ((a.fundidas || []).length) {
      corpo.push(el('div', { class: 'fim-rotulo fim-centro', text: 'Estudadas juntas na revisão' }));
      corpo.push(el('div', { class: 'fim-bloco' }, a.fundidas.map(function (x) { return linha(x, '', x.membros.join(' + ') + ' · ' + x.vezes + '× no ciclo', 'revisao'); })));
    }
    if ((a.sairam || []).length) {
      corpo.push(el('div', { class: 'fim-rotulo fim-centro', text: 'Saiu do ciclo' }));
      corpo.push(el('div', { class: 'fim-bloco' }, a.sairam.map(function (x) { return linha(x, '', 'Só começa depois de terminar ' + x.espera, null); })));
    }
    if ((a.entram || []).length) {
      corpo.push(el('div', { class: 'fim-rotulo fim-centro', text: 'Entra no estudo da teoria' }));
      corpo.push(el('div', { class: 'fim-bloco' }, a.entram.map(function (x) { return linha(x, 'entra', 'Próxima da fila de importância · ' + x.vezes + '× no ciclo', 'leitura'); })));
    } else if (fin.length) {
      corpo.push(el('p', { class: 'data-fraca fim-centro', text: 'Não há outra matéria em teoria fora do ciclo para entrar no lugar.' }));
    }
    if ((a.mudaram || []).length) corpo.push(el('div', { class: 'fim-bloco' }, a.mudaram.map(function (x) {
      return linha(x, '', x.de + '× → ' + x.vezes + '× no ciclo (para manter a teoria com o dobro das vagas da revisão)', null);
    })));
    var teo = 0, rev = 0;
    Dados.db.ciclo.itens.forEach(function (x) { if (Dados.disciplina(x.disciplinaId)) { if (Dados.modoDeEstudo(x.disciplinaId).modo === 'revisao') rev++; else teo++; } });
    corpo.push(el('p', { class: 'data-fraca fim-centro', text: 'Ciclo: ' + Dados.db.ciclo.itens.length + ' vagas · teoria ' + teo + ' × revisão ' + rev + (teo < 2 * rev ? ' (todas as matérias em teoria já estão no máximo de 3×)' : '') }));
    function fechar() { ajusteAberto = false; Dados.dispensarAjusteCiclo(); }
    var m = UI.modal('Ciclo atualizado', corpo, [
      { texto: 'Ver o ciclo', classe: 'btn-secundario', acao: function () { fechar(); location.hash = '#/metas'; setTimeout(function () { var p = document.querySelector('.painel-ciclo, .ciclo'); if (p) p.scrollIntoView({ block: 'center' }); }, 100); } },
      { texto: 'Continuar', classe: 'btn-primario', acao: fechar }
    ]);
    m.caixa.classList.add('modal-fim-teoria');
    // Fechar pelo ✕, Esc ou clique fora também dispensa o aviso.
    var obs = new MutationObserver(function () { if (!document.body.contains(m.caixa)) { obs.disconnect(); if (ajusteAberto) fechar(); } });
    obs.observe(document.body, { childList: true });
  }

  return {
    render: render,
    mostrarAjusteCiclo: mostrarAjusteCiclo,
    linhaTopo: linhaTopo, indicadores: indicadores, caixaSemana: caixaSemana, comparacaoSemana: comparacaoSemana, cartaoProxima: cartaoProxima, painelCiclo: painelCiclo,
    detalheCiclo: detalheCiclo, textoEtapa: textoEtapa, fotoPerfil: fotoPerfil, editarPerfil: editarPerfil, fmtHoras: fmtHoras
  };
})();
