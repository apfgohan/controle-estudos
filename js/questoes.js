// Aba "Controle de Questões": pastas e cadernos de questões de cada disciplina.
// As disciplinas são as mesmas cadastradas no Controle de Teoria.
var Questoes = (function () {
  var el = UI.el;

  // Pastas recolhidas (só uma preferência visual deste navegador).
  var CHAVE_FECHADAS = 'controle-estudos.pastas-fechadas';
  var fechadas = {};
  try { fechadas = JSON.parse(localStorage.getItem(CHAVE_FECHADAS)) || {}; } catch (e) { fechadas = {}; }
  function alternarPasta(id) {
    if (fechadas[id]) delete fechadas[id]; else fechadas[id] = true;
    try { localStorage.setItem(CHAVE_FECHADAS, JSON.stringify(fechadas)); } catch (e) { /* sem problema */ }
  }

  // Tudo o que é mostrado de um grupo soma as matérias dele.
  function stats(d) { return Dados.statsQuestoes(d.id, Dados.idsQuestoes(d.id)); }
  function sessoesDe(d, tipo) { return Dados.idsQuestoes(d.id).reduce(function (r, id) { return r.concat(Dados.sessoesDe(id, tipo)); }, []); }
  function ultimoTreino(d) { return sessoesDe(d, 'questoes').map(function (s) { return s.data; }).sort().pop() || null; }
  function cadernosDa(d) { return Dados.idsQuestoes(d.id).reduce(function (r, id) { return r.concat(Dados.cadernosDaDisciplina(id)); }, []); }

  // ---------- Lista de disciplinas ----------
  function renderLista(raiz) {
    // As matérias de um grupo aparecem com um nome só, o do grupo.
    var lista = Dados.unidadesQuestoes();

    raiz.appendChild(el('div', { class: 'pagina-topo' }, [
      el('div', null, [
        el('h1', { class: 'pagina-titulo', text: 'Controle de Questões' }),
        el('div', { class: 'pagina-subtitulo', text: 'Selecione a disciplina para continuar' })
      ]),
      el('div', { class: 'contador' }, [el('strong', { text: lista.length }), ' disciplina' + (lista.length === 1 ? '' : 's')])
    ]));

    if (!lista.length) {
      raiz.appendChild(el('div', { class: 'vazio' }, [
        el('p', { class: 'vazio-destaque', text: 'Nenhuma disciplina cadastrada.' }),
        el('p', { text: 'As disciplinas são cadastradas no Controle de Teoria e aparecem aqui automaticamente.' }),
        el('div', { class: 'vazio-acoes' }, el('a', { class: 'btn btn-primario', href: '#/teoria', text: 'Ir para o Controle de Teoria' }))
      ]));
      return;
    }

    // Agrupadas como no Controle de Teoria: finalizadas, em andamento e não começadas (com o total de questões do grupo).
    Teoria.agrupar(lista, function (d) { return linhaDisciplina(d); }, function (ds) {
      var n = ds.reduce(function (s, d) { return s + stats(d).feitas; }, 0);
      return UI.fmtNum(n) + (n === 1 ? ' questão' : ' questões');
    }).forEach(function (n) { raiz.appendChild(n); });
  }

  // Linha da matéria (v.2): nome, acerto, questões e cadernos, a barra de acerto (mesma cor do ponto, com a marca da
  // zona de atenção em 75%), último treino e o par de botões editar + abrir.
  var ZONA_ATENCAO = 75;
  function linhaDisciplina(d) {
    var q = stats(d), membros = d.ehGrupo ? Dados.membrosDoGrupo(d.id) : [];
    var nCad = cadernosDa(d).length;
    var nivel = !q.feitas ? '' : q.pct >= 80 ? 'bom' : q.pct >= 65 ? 'medio' : 'ruim'; // as faixas de UI.acerto
    var linha = el('div', { class: 'linha-disciplina linha-questoes', style: { borderLeftColor: d.cor } }, [
      el('div', { class: 'linha-teoria-corpo' }, [
        el('div', { class: 'linha-teoria-cab' }, [
          el('span', { class: 'bolinha', style: { background: d.cor } }),
          el('span', { class: 'linha-nome', text: d.nome, title: membros.length ? membros.map(function (x) { return x.nome; }).join(' + ') : d.nome }),
          el('span', { class: 'linha-teoria-numeros' }, [
            q.feitas ? UI.acerto(q.pct, q.feitas) : el('span', { text: 'sem questões' }),
            el('span', { text: UI.fmtNum(q.feitas) + (q.feitas === 1 ? ' questão' : ' questões') }),
            el('span', { text: nCad + (nCad === 1 ? ' caderno' : ' cadernos') })
          ])
        ]),
        el('div', { class: 'barra-acerto' + (nivel ? ' acerto-' + nivel : ''), title: q.feitas ? 'Acerto de ' + UI.fmtPct(q.pct) + ' · a marca é a zona de atenção (' + ZONA_ATENCAO + '%)' : 'Sem questões ainda' }, [
          el('i', { style: { width: (q.feitas ? Math.min(100, q.pct) : 0) + '%' } }),
          el('em', { style: { left: ZONA_ATENCAO + '%' } })
        ])
      ]),
      el('div', { class: 'linha-teoria-estudo' }, [
        el('span', { class: 'metrica-rotulo', text: 'Último treino' }),
        el('strong', { text: UI.haQuanto(ultimoTreino(d)) })
      ]),
      el('div', { class: 'par-botoes' }, [
        el('button', { type: 'button', class: 'par-editar', title: 'Editar disciplina (nome, cor, peso)', onclick: function () { Teoria.editarDisciplina(d); } }, UI.icone('engrenagem')),
        el('a', { class: 'par-abrir', href: '#/questoes/' + d.id }, ['Abrir disciplina', UI.icone('seta')])
      ])
    ]);
    return linha;
  }

  // ---------- Tela da disciplina ----------
  function renderDisciplina(raiz, id) {
    var d = Dados.disciplina(Dados.unidadeQuestoes(id)); // matéria de um grupo: abre a página do grupo
    if (!d) { location.hash = '#/questoes'; return; }
    var ids = Dados.idsQuestoes(d.id);
    var q = stats(d);
    var ultimaS = sessoesDe(d, 'questoes').sort(function (a, b) { return a.data === b.data ? (b.criadoEm || 0) - (a.criadoEm || 0) : a.data < b.data ? 1 : -1; })[0];
    var anot = ultimaS && ultimaS.anotacao ? ultimaS : null;
    // As pastas fixas vêm sempre primeiro: as do Modo Leitura (Teoria, Erros) e as do Modo Revisão (Simulado, Favoritadas).
    var PESO = { teoria: 4, erros: 3, simulado: 2, favoritas: 1 };
    var pastas = Dados.pastasDe(d.id).sort(function (a, b) { return (PESO[b.tipo] || 0) - (PESO[a.tipo] || 0); });

    raiz.appendChild(el('section', { class: 'painel' }, [
      el('div', { class: 'pagina-topo' }, [
        el('div', null, [
          el('h1', { class: 'disciplina-titulo', text: d.nome }),
          el('div', { class: 'pagina-subtitulo', text: 'Controle de Questões' })
        ]),
        el('div', { class: 'pagina-acoes' }, [
          UI.botao('Histórico de estudos', function () { Teoria.historico(d, ids); }, 'btn-contorno', 'historico'),
          UI.botao('Trocar disciplina', function () {
            Teoria.trocarDisciplina('questoes', function (x) {
              var s = stats(x);
              return s.feitas ? UI.fmtNum(s.feitas) + ' questões · ' + UI.fmtPct(s.pct) : 'Sem questões';
            });
          }, 'btn-contorno', 'trocar')
        ])
      ]),
      el('div', { class: 'cartoes' }, [
        UI.cartao('lista', 'Questões feitas', UI.fmtNum(q.feitas)),
        UI.cartao('alvo', 'Acerto', q.feitas ? UI.fmtPct(q.pct) : '—'),
        UI.cartao('relogio', 'Tempo acumulado', UI.fmtDuracao(sessoesDe(d, 'questoes').reduce(function (n, s) { return n + (s.segundos || 0); }, 0))),
        UI.cartao('info', 'Último treino', UI.haQuanto(ultimoTreino(d))),
        UI.cartao('caderno', 'Cadernos ativos', String(cadernosDa(d).filter(function (c) { return !Dados.statsCaderno(c.id).completo; }).length))
      ]),
      UI.blocoAnotacao(anot, detalheAnotacao(anot))
    ]));

    raiz.appendChild(el('div', { class: 'organizacao-topo' }, [
      el('span', { class: 'data-fraca', text: 'Organização pessoal' }),
      UI.botao('+ Pasta', function () { editarPasta(d, null); }, 'btn-contorno')
    ]));

    if (d.ehGrupo) { pastasDoGrupo(raiz, d); return; }

    if (!pastas.length) {
      raiz.appendChild(el('div', { class: 'vazio' }, [
        el('p', { class: 'vazio-destaque', text: 'Nenhuma pasta de cadernos ainda.' }),
        el('p', { text: 'Crie pastas para agrupar seus cadernos, por exemplo "Bancas CEBRASPE, FCC e FGV" ou "Revisão ERRADAS".' }),
        el('div', { class: 'vazio-acoes' }, UI.botao('+ Criar pasta', function () { editarPasta(d, null); }, 'btn-primario'))
      ]));
      return;
    }

    pastas.forEach(function (p) { raiz.appendChild(cartaoPasta(d, p)); });
  }

  // Grupo de matérias: Teoria e Erros de cada matéria, separados; as pastas da revisão são uma só, com os cadernos
  // cadastrados no grupo e os que as matérias já tinham.
  function pastasDoGrupo(raiz, g) {
    var membros = Dados.membrosDoGrupo(g.id), dona = Dados.disciplina(Dados.donaRevisao(g.id));
    function titulo(t, sub) { raiz.appendChild(el('h2', { class: 'questoes-secao' }, [t, el('span', { text: sub })])); }
    function daMateria(d, p, nome, recolhida) { raiz.appendChild(cartaoPasta(d, p, { nome: p.nome + ' · ' + nome, cor: d.cor, recolhida: recolhida })); }
    function doTipo(id, tipo) { return Dados.pastasDe(id).filter(function (p) { return p.tipo === tipo; })[0] || null; }

    titulo('Modo Leitura', 'separado por matéria');
    membros.forEach(function (m) {
      var terminou = Dados.modoDeEstudo(m.id).modo === 'revisao'; // já terminou a leitura: as pastas começam recolhidas
      ['teoria', 'erros'].forEach(function (t) { var p = doTipo(m.id, t); if (p) daMateria(m, p, m.nome, terminou); });
    });
    // Cadernos de quando o grupo ainda era uma matéria só (Exatas).
    ['teoria', 'erros'].forEach(function (t) { var p = doTipo(g.id, t); if (p && Dados.cadernosDe(p.id).length) daMateria(g, p, 'antes de separar', true); });

    titulo('Modo Revisão', membros.length > 1 ? 'todas as matérias juntas' : '');
    ['simulado', 'favoritas', 'fracos'].forEach(function (t) {
      var p = doTipo(g.id, t);
      if (!p) return;
      var cs = Dados.cadernosDe(p.id);
      membros.forEach(function (m) { var pm = doTipo(m.id, t); if (pm) cs = cs.concat(Dados.cadernosDe(pm.id)); });
      cs.sort(function (a, b) { return (a.ordem || 0) - (b.ordem || 0); });
      raiz.appendChild(cartaoPasta(dona, p, { cadernos: cs }));
    });
    // Pastas criadas por você, do grupo e das matérias.
    [g].concat(membros).forEach(function (m) { Dados.pastasDe(m.id).filter(function (p) { return !p.tipo; }).forEach(function (p) { raiz.appendChild(cartaoPasta(m, p)); }); });
  }

  function detalheAnotacao(sessao) {
    if (!sessao || !sessao.cadernos || !sessao.cadernos.length) return '';
    var nomes = sessao.cadernos.map(function (c) {
      var cad = Dados.caderno(c.cadernoId);
      if (!cad) return '';
      var p = Dados.pasta(cad.pastaId);
      return (p ? p.nome + ' · ' : '') + cad.nome + (cad.assunto ? ' — ' + cad.assunto : '');
    }).filter(Boolean);
    return nomes.length ? 'Caderno: ' + nomes.join('; ') : '';
  }

  // op (grupo de matérias): { nome, cor, recolhida: começa fechada, cadernos: os de todas as matérias }.
  function cartaoPasta(d, p, op) {
    op = op || {};
    var teoria = p.tipo === 'teoria', erros = p.tipo === 'erros';
    var simulado = p.tipo === 'simulado', favoritas = p.tipo === 'favoritas', fracos = p.tipo === 'fracos';
    var chavePasta = op.recolhida ? 'aberta:' + p.id : p.id;
    var aberta = op.recolhida ? !!fechadas[chavePasta] : !fechadas[chavePasta];
    var cadernos = op.cadernos || Dados.cadernosDe(p.id);
    var sp = { feitas: 0, acertos: 0 };
    cadernos.map(function (c) { return c.pastaId; }).filter(function (x, i, l) { return l.indexOf(x) === i; }).forEach(function (x) { var y = Dados.statsPasta(x); sp.feitas += y.feitas; sp.acertos += y.acertos; });
    sp.pct = sp.feitas ? sp.acertos / sp.feitas * 100 : 0;

    var resumo = cadernos.length + (cadernos.length === 1 ? ' caderno' : ' cadernos') +
      (teoria ? ' de ' + Dados.blocosDe(d.id).length + ' blocos' : '') +
      (erros ? (function () { var g = Dados.gruposDeErros(d.id), n = g.normais.length + (g.final ? 1 : 0); return ' de ' + n + (n === 1 ? ' bateria de erros' : ' baterias de erros'); })() : '') +
      (sp.feitas ? ' · ' + UI.fmtNum(sp.feitas) + ' questões · ' + UI.fmtPct(sp.pct) : '');

    var topo = el('div', { class: 'pasta-topo', onclick: function (e) {
      if (e.target.closest('.btn-icone')) return;
      alternarPasta(chavePasta);
      App.atualizar();
    } }, [
      el('div', { class: 'pasta-titulo' }, [
        op.cor ? el('span', { class: 'bolinha', style: { background: op.cor } }) : null,
        el('span', { class: 'pasta-nome', text: op.nome || p.nome }),
        teoria || erros ? UI.selo('Modo Leitura', 'info')
          : favoritas ? UI.selo('Modo Revisão', 'sucesso')
          : simulado || fracos ? UI.selo('Modo Revisão', 'sucesso')
          : UI.botaoEngrenagem(function () { editarPasta(d, p); }, 'Editar pasta')
      ]),
      el('div', { class: 'pasta-direita' }, [
        el('span', { class: 'data-fraca', text: resumo }),
        el('span', { class: 'pasta-seta' + (aberta ? ' aberta' : '') }, UI.icone('abrir'))
      ])
    ]);

    var classe = 'pasta' + (teoria || erros ? ' pasta-teoria' : simulado || favoritas || fracos ? ' pasta-revisao' : '');
    if (!aberta) return el('section', { class: classe }, topo);

    return el('section', { class: classe }, [
      topo,
      teoria ? avisosPastaTeoria(d, p, cadernos) : null,
      erros ? avisosPastaErros(d, cadernos) : null,
      simulado || favoritas || fracos ? avisosPastaRevisao(d, p, cadernos) : null,
      el('div', { class: 'tabela-rolagem' }, el('table', { class: 'tabela tabela-cadernos' }, [
        el('thead', null, el('tr', null, [
          el('th', { text: 'Caderno' }),
          el('th', { text: teoria ? 'Baterias' : erros ? 'Blocos' : simulado || fracos ? 'Situação' : favoritas ? 'Grupo' : 'Prioridade' }),
          el('th', { text: 'Questões feitas' }),
          el('th', { text: 'Acerto' }),
          el('th', { text: 'Último treino' }),
          el('th', { text: 'Ação' })
        ])),
        el('tbody', null, cadernos.length ? cadernos.map(function (c) { return linhaCaderno(d, c, p.tipo); })
          : el('tr', null, el('td', { colspan: 6, class: 'tabela-vazia', text: teoria ? 'Cadastre um caderno para cada bloco de teoria.'
            : erros ? 'Cadastre aqui o caderno de erros de cada par de blocos quando chegar a hora (o Dashboard avisa).'
            : simulado ? (Dados.simuladosDe(d.id).sistema === 'prova' ? 'Cadastre um caderno para cada prova (com o total de questões de cada uma).' : 'Cadastre os cadernos de simulado (em geral, de ' + Dados.simuladosDe(d.id).questoes + ' questões), escolhendo a área de cada um.')
            : fracos ? 'Os cadernos aparecem aqui sozinhos quando a meta de pontos fracos começa: um para cada assunto recomendado.'
            : favoritas ? 'Cadastre o caderno de questões em que ficou em dúvida e o de questões que errou 2x ou mais.' : 'Nenhum caderno nesta pasta.' })))
      ])),
      el('button', { type: 'button', class: 'btn-adicionar-linha', onclick: function () { editarCaderno(d, p, null, cadernos); }, text: '+ Caderno' })
    ]);
  }

  // Explica a pasta de teoria e aponta o que falta para a sequência do Modo Teoria funcionar.
  function avisosPastaTeoria(d, p, cadernos) {
    var blocos = Dados.blocosDe(d.id);
    var nb = Dados.numBaterias(d.id);
    var semCaderno = blocos.filter(function (b) { return !Dados.cadernoDoBloco(b.id); });
    var semBloco = cadernos.filter(function (c) { return !c.blocoId || !Dados.bloco(c.blocoId); });
    var semTotal = cadernos.filter(function (c) { return c.blocoId && !c.totalQuestoes; });
    var avisos = [];
    if (!blocos.length) avisos.push('Cadastre os blocos de teoria desta matéria no Controle de Teoria.');
    if (semCaderno.length && blocos.length) avisos.push('Blocos sem caderno: ' + semCaderno.map(function (b) { return b.nome; }).join(', ') + '.');
    if (semBloco.length) avisos.push('Cadernos sem bloco de teoria: ' + semBloco.map(function (c) { return c.nome; }).join(', ') + ' (escolha o bloco na engrenagem).');
    if (semTotal.length) avisos.push('Informe o total de questões de: ' + semTotal.map(function (c) { return c.nome; }).join(', ') + ' (sem ele não dá para dividir as baterias).');
    if (Dados.questoesPdf(d.id)) return el('div', { class: 'pasta-teoria-info' }, [el('p', { class: 'data-fraca', text: 'Esta matéria usa as questões do próprio PDF no Modo Leitura (ímpares, pares e erradas): os cadernos de teoria não entram na sequência. Para voltar aos cadernos do TEC, troque em Teoria › Modo de estudo.' })]);
    return el('div', { class: 'pasta-teoria-info' }, [
      el('p', { class: 'data-fraca', text: 'Um caderno por bloco de teoria (' + cadernos.length + ' de ' + blocos.length + '). ' +
        'Cada caderno tem ' + nb + ' baterias' + (Dados.posEdital(d.id) ? ', cada uma com metade das questões do caderno (Pós-Edital).' : blocos.length >= 10 ? ', cada uma com 1/4 das questões do caderno (matéria com 10 blocos ou mais); o restante fica fora da sequência.' : ' de tamanho igual.') +
        ' Uma bateria fica concluída quando as questões lançadas no caderno alcançam a quantidade dela.' }),
      avisos.length ? el('ul', { class: 'pasta-teoria-avisos' }, avisos.map(function (a) { return el('li', null, [UI.icone('alerta'), el('span', { text: a })]); })) : null
    ]);
  }

  // Avisa só das baterias de erros que já chegaram na sequência (a etapa anterior foi concluída) e ainda não têm caderno.
  function avisosPastaErros(d, cadernos) {
    var plano = Dados.planoTeoria(d.id);
    var g = plano.gruposErros;
    var total = g.normais.length + (g.final ? 1 : 0);
    var liberados = plano.itens.filter(function (it, i) {
      return it.tipo === 'erros' && !it.caderno && (i === 0 || plano.itens[i - 1].concluido);
    });
    var semPar = cadernos.filter(function (c) { return !Dados.parDoCaderno(d.id, c); });
    var avisos = liberados.map(function (it) { return 'Já é hora da bateria de erros ' + 'dos ' + Dados.nomePar(it.par) + ': cadastre o caderno de erros.'; });
    if (semPar.length) avisos.push('Cadernos sem blocos definidos: ' + semPar.map(function (c) { return c.nome; }).join(', ') + ' (escolha na engrenagem).');
    return el('div', { class: 'pasta-teoria-info' }, [
      el('p', { class: 'data-fraca', text: 'Um caderno de erros por bateria de erros (' + cadernos.length + ' de ' + total + '): blocos 1 e 2, 3 e 4, e assim por diante, ' +
        'cada um no fim da linha do 2º bloco do par' +
        (g.final ? '; na linha do último bloco, o caderno com os erros dos blocos que ainda não tiveram o seu (' + Dados.nomePar(g.final) + '), que fecha o Modo Leitura' : '') + '. Cada bateria fica concluída quando todas as questões do caderno forem lançadas.' }),
      avisos.length ? el('ul', { class: 'pasta-teoria-avisos' }, avisos.map(function (a) { return el('li', null, [UI.icone('alerta'), el('span', { text: a })]); })) : null
    ]);
  }

  function avisosPastaRevisao(d, p, cadernos) {
    var avisos = [], texto;
    if (p.tipo === 'simulado') {
      var cfg = Dados.simuladosDe(d.id);
      texto = cfg.sistema === 'prova'
        ? 'Simulados por prova: cada volta do Modo Revisão começa com as provas desta pasta, na ordem da lista, juntas na mesma meta até somar pelo menos ' + cfg.questoes + ' questões. Cada prova fica concluída quando as questões lançadas alcançam o total. (O sistema e o mínimo ficam na engrenagem da matéria, na aba Teoria.)'
        : 'Simulados por área: cada volta do Modo Revisão começa com um caderno de ' + cfg.questoes + ' questões. A fila vai do mais específico para o mais amplo: todos os da Área Fiscal, depois os de Fiscal e Controle e por fim os de Todas as áreas (na ordem da lista, dentro de cada área). O caderno fica concluído quando as questões lançadas alcançam o total.';
      var semTotal = cadernos.filter(function (c) { return !c.totalQuestoes; });
      if (semTotal.length) avisos.push('Informe o total de questões de: ' + semTotal.map(function (c) { return c.nome; }).join(', ') + '.');
      var semArea = cfg.sistema === 'area' ? cadernos.filter(function (c) { return !c.tipoSimulado; }) : [];
      if (semArea.length) avisos.push('Cadernos sem área: ' + semArea.map(function (c) { return c.nome; }).join(', ') + ' (escolha na engrenagem; sem área, entram antes dos outros).');
    } else if (p.tipo === 'fracos') {
      texto = 'Quando a meta de pontos fracos do Modo Revisão começa, o programa cria aqui um caderno para cada assunto recomendado. Monte o caderno no TEC (10 a 15 questões do assunto) e cole o link na engrenagem. Se o assunto voltar a ser recomendado, o mesmo caderno é usado de novo.';
      var semLink = cadernos.filter(function (c) { return !c.link; });
      if (semLink.length) avisos.push('Sem link do TEC: ' + semLink.map(function (c) { return c.nome; }).join(', ') + '.');
    } else {
      var leitura = Dados.modoDeEstudo(d.id).modo === 'leitura';
      texto = leitura
        ? 'As favoritadas entram só no Modo Revisão. No Modo Leitura, o que volta são as questões erradas da tarefa anterior, pelos links que você cola ao lançar.'
        : 'Depois do simulado vêm as favoritadas: 2 metas do caderno de dúvidas e 1 do de erradas 2x ou mais. Como esses cadernos mudam sempre, cada sessão lançada com o caderno conta como 1 meta, com qualquer quantidade de questões. O Caderno de Resumo (questões antigas com comentários) é usado na etapa do resumo.';
      var faltam = (leitura ? [] : Dados.ORDEM_FAVORITAS).filter(function (g) { return !cadernos.some(function (c) { return c.grupo === g; }); });
      if (faltam.length) avisos.push('Falta cadastrar: ' + faltam.map(function (g) { return Dados.GRUPOS_FAVORITAS[g].toLowerCase(); }).join(' e ') + '.');
      var semGrupo = cadernos.filter(function (c) { return !c.grupo; });
      if (semGrupo.length) avisos.push('Cadernos sem grupo: ' + semGrupo.map(function (c) { return c.nome; }).join(', ') + ' (escolha na engrenagem).');
    }
    return el('div', { class: 'pasta-teoria-info' }, [
      el('p', { class: 'data-fraca', text: texto }),
      avisos.length ? el('ul', { class: 'pasta-teoria-avisos' }, avisos.map(function (a) { return el('li', null, [UI.icone('alerta'), el('span', { text: a })]); })) : null
    ]);
  }

  function statusSimulado(d, c) {
    var plano = Dados.planoRevisao(d.id), t = Dados.tipoSimulado(c.tipoSimulado);
    var selo = plano.simuladoConcluido(c) ? el('span', { class: 'bateria concluida', text: 'Concluído' })
      : plano.simuladosMeta.indexOf(c) >= 0 ? el('span', { class: 'bateria parcial', text: 'Atual' })
      : el('span', { class: 'bateria', text: 'Na fila' });
    return el('div', null, [plano.sistemaSimulado === 'area' ? el('div', { class: 'caderno-bloco', text: t ? t[1] : 'Sem área' }) : null, selo]);
  }

  // Caderno de ponto fraco: concluído quando uma sessão de Revisão marca "Terminei o caderno" no assunto.
  function statusFraco(d, c) {
    var ultimo = null, chave = c.fraco && c.fraco.chave;
    sessoesDe(d).forEach(function (s) {
      if ((s.cadernos || []).some(function (l) { return l.assunto && l.assunto.chave === chave && l.finalizado; }) && (!ultimo || s.data > ultimo)) ultimo = s.data;
    });
    var plano = Dados.modoDeEstudo(d.id).modo === 'revisao' ? Dados.planoRevisao(d.id) : null;
    var naMeta = plano && plano.etapa === 'fracos' && plano.trio.some(function (a) { return a.chave === chave && !a.concluido; });
    return el('div', null, [
      naMeta ? el('span', { class: 'bateria parcial', text: 'Na meta atual' }) : ultimo ? el('span', { class: 'bateria concluida', text: 'Concluído' }) : el('span', { class: 'bateria', text: 'Pendente' }),
      ultimo ? el('div', { class: 'data-fraca', text: 'Terminado em ' + UI.fmtData(ultimo) }) : null,
      !c.link ? el('div', { class: 'data-fraca', text: 'Falta o link do TEC' }) : null
    ]);
  }

  function statusFavorito(d, c) {
    var ultimo = null, it = Dados.rodadaExibida(c.id);
    sessoesDe(d).forEach(function (s) {
      if ((s.cadernos || []).some(function (l) { return l.cadernoId === c.id && l.finalizado; }) && (!ultimo || s.data > ultimo)) ultimo = s.data;
    });
    return el('div', null, [
      el('div', { class: 'caderno-bloco', text: c.grupo === 'duvidas' ? 'Dúvidas' : c.grupo === 'erros2x' ? 'Errei 2x ou mais' : c.grupo === 'anotacoes' ? 'Caderno de Resumo' : 'Sem grupo' }),
      Dados.modoDeEstudo(d.id).modo === 'leitura' ? el('span', { class: 'data-fraca', text: 'Entra só no Modo Revisão' }) : null,
      it && it.rodada ? el('span', { class: 'data-fraca', text: 'Rodada antes da teoria do ' + it.bloco.nome }) : null,
      it && it.rodada && it.rodada.vazia ? el('div', { class: 'data-fraca' }, ['Sem questões nesta rodada · ',
        el('button', { type: 'button', class: 'link', text: 'Desfazer', onclick: function () { Dados.marcarRodadaVazia(c.id, it.rodada.blocoId, false); App.atualizar(); } })]) : null,
      !it && ultimo ? el('span', { class: 'data-fraca', text: 'Finalizado em ' + UI.fmtData(ultimo) }) : null
    ]);
  }

  function statusErros(d, c) {
    var par = Dados.parDoCaderno(d.id, c);
    if (!par) return el('span', { class: 'data-fraca', text: 'Sem blocos definidos' });
    var s = Dados.statsCaderno(c.id);
    return el('div', null, [
      el('div', { class: 'caderno-bloco', text: (par.final ? 'Últimos blocos: ' : '') + Dados.nomePar(par) }),
      !s.total ? el('span', { class: 'data-fraca', text: 'Informe o total' })
        : el('span', { class: 'bateria' + (s.completo ? ' concluida' : s.feitas ? ' parcial' : '') }, s.completo ? 'Concluída' : Math.min(s.feitas, s.total) + '/' + s.total)
    ]);
  }

  function chipsBaterias(d, c) {
    if (!c.blocoId) return el('span', { class: 'data-fraca', text: 'Sem bloco' });
    if (!c.totalQuestoes) return el('span', { class: 'data-fraca', text: 'Informe o total' });
    return el('div', { class: 'baterias' }, Dados.bateriasCaderno(c, Dados.numBaterias(d.id)).map(function (b) {
      var estado = b.concluida ? ' concluida' : b.feitas ? ' parcial' : '';
      return el('span', { class: 'bateria' + estado, title: b.numero + 'ª bateria: ' + b.feitas + ' de ' + b.qtd + ' questões' }, [
        el('strong', { text: b.numero + 'ª' }), ' ' + b.feitas + '/' + b.qtd
      ]);
    }));
  }

  function linhaCaderno(d, c, tipoPasta) {
    var teoria = tipoPasta === 'teoria';
    var s = Dados.statsCaderno(c.id);
    // Favoritadas no Modo Leitura: mostra só a rodada atual, que recomeça zerada a cada novo bloco.
    var itRodada = tipoPasta === 'favoritas' ? Dados.rodadaExibida(c.id) : null;
    if (itRodada && itRodada.rodada) {
      var rd = itRodada.rodada;
      s = { acertos: rd.acertos, erros: rd.erros, feitas: rd.feitas, pct: rd.feitas ? rd.acertos / rd.feitas * 100 : 0, ultimo: rd.ultimo,
        total: rd.total || 0, faltam: Math.max(0, (rd.total || 0) - rd.feitas), completo: rd.concluida && !rd.vazia };
    }
    var nome = c.link
      ? el('a', { class: 'caderno-nome', href: c.link, target: '_blank', rel: 'noopener noreferrer', title: 'Abrir no TecConcursos' }, [c.nome, UI.icone('externo', 'icone-pequeno')])
      : el('span', { class: 'caderno-nome sem-link', text: c.nome });

    var feitas;
    if (s.total) {
      feitas = [
        el('div', { class: 'feitas' + (s.completo ? ' completo' : ''), text: UI.fmtNum(s.feitas) + '/' + UI.fmtNum(s.total) }),
        s.completo ? UI.selo('Caderno completo', 'completo') : el('div', { class: 'faltam', text: 'Faltam ' + UI.fmtNum(s.faltam) })
      ];
    } else {
      feitas = tipoPasta === 'fracos' ? [el('div', { class: 'faltam', text: 'Lançado pela meta de Revisão (por assunto)' })]
        : [el('div', { class: 'feitas', text: UI.fmtNum(s.feitas) }), el('div', { class: 'faltam', text: itRodada && itRodada.rodada ? 'Total informado ao lançar' : tipoPasta === 'favoritas' ? 'Caderno flexível' : 'Total não informado' })];
    }

    return el('tr', null, [
      el('td', { class: 'col-caderno' }, [
        el('div', { class: 'caderno-linha' }, [
          nome,
          UI.botaoEngrenagem(function () { editarCaderno(d, Dados.pasta(c.pastaId), c); }, 'Editar caderno'),
          pastasParaMover(d).length > 1 ? UI.botao('Mover', function () { moverCaderno(d, c); }, 'btn-mover', 'trocar') : null
        ]),
        c.assunto ? el('div', { class: 'caderno-assunto', text: c.assunto }) : null,
        teoria && c.blocoId && Dados.bloco(c.blocoId) ? el('div', { class: 'caderno-bloco', text: 'Teoria: ' + Dados.bloco(c.blocoId).nome }) : null
      ]),
      el('td', null, teoria ? chipsBaterias(d, c) : tipoPasta === 'erros' ? statusErros(d, c)
        : tipoPasta === 'simulado' ? statusSimulado(d, c) : tipoPasta === 'favoritas' ? statusFavorito(d, c) : tipoPasta === 'fracos' ? statusFraco(d, c) : UI.seloPrioridade(c.prioridade)),
      el('td', null, feitas),
      el('td', null, s.feitas ? [
        UI.acerto(s.pct, s.feitas, true),
        el('div', { class: 'data-fraca', text: s.acertos + ' acertos · ' + s.erros + ' erros' })
      ] : el('span', { class: 'data-fraca', text: '—' })),
      el('td', null, s.ultimo ? [
        el('div', { class: 'data-forte', text: UI.haQuanto(s.ultimo) }),
        el('div', { class: 'data-fraca', text: UI.fmtData(s.ultimo) })
      ] : el('span', { class: 'data-fraca', text: '—' })),
      el('td', null, el('div', { class: 'acoes-linha' },
        window.Sessao && tipoPasta !== 'fracos' ? UI.botao('Lançar estudo', function () { Sessao.abrir({ disciplinaId: d.id, tipo: 'questoes', cadernoIds: [c.id] }); }, 'btn-lancar', 'play') : null
      ))
    ]);
  }

  // ---------- Formulários ----------
  function editarPasta(d, p) {
    var nome = el('input', { type: 'text', value: p ? p.nome : '', placeholder: 'Ex.: Bancas CEBRASPE, FCC e FGV' });
    var posicao = p ? UI.seletorPosicao(Dados.pastasDe(d.id).length, p.ordem) : null;
    var botoes = [{ texto: 'Cancelar', classe: 'btn-secundario' }];
    if (p) botoes.unshift({ texto: 'Excluir', classe: 'btn-perigo btn-esquerda', acao: function () {
      var n = Dados.cadernosDe(p.id).length;
      UI.confirmar('Excluir a pasta "' + p.nome + '"' + (n ? ' e seus ' + n + ' cadernos' : '') + '? As questões já lançadas continuam contando no total da disciplina.', function () {
        Dados.excluirPasta(p.id);
        App.atualizar();
      });
    } });
    botoes.push({ texto: 'Salvar', classe: 'btn-primario', acao: function () {
      var n = nome.value.trim();
      if (!n) { nome.focus(); return false; }
      try {
        if (p) Dados.atualizarPasta(p.id, n, Number(posicao.value));
        else Dados.criarPasta(d.id, n);
      } catch (e) { UI.aviso(e.message); nome.focus(); return false; }
      App.atualizar();
    } });
    UI.modal(p ? 'Editar pasta' : 'Nova pasta', [UI.campo('Nome da pasta', nome), posicao ? UI.campo('Posição', posicao) : null], botoes);
  }

  // daPasta (grupo de matérias): os cadernos mostrados na pasta, com os que as matérias já tinham.
  function editarCaderno(d, p, c, daPasta) {
    var teoria = p.tipo === 'teoria', erros = p.tipo === 'erros';
    var simulado = p.tipo === 'simulado', favoritas = p.tipo === 'favoritas';
    var livre = teoria ? (c && c.blocoId && Dados.bloco(c.blocoId) ? Dados.bloco(c.blocoId) : Dados.blocoSemCaderno(d.id, c ? c.id : null)) : null;
    // Opções de blocos: os pares da sequência e a bateria final (mais o par antigo do caderno, se for o caso).
    var gruposErros = erros ? Dados.gruposDeErros(d.id) : null;
    var pares = erros ? gruposErros.normais.concat(gruposErros.final ? [gruposErros.final] : []) : [];
    var parAtual = erros && c ? Dados.parDoCaderno(d.id, c) : null;
    if (parAtual && pares.every(function (pr) { return pr.par !== parAtual.par; })) pares.push(parAtual);
    var parLivre = erros ? (parAtual || Dados.parSemCaderno(d.id, c ? c.id : null)) : null;
    var grupo = favoritas ? (c && c.grupo ? c.grupo : Dados.grupoLivre(d.id, c ? c.id : null)) : null;
    daPasta = daPasta || Dados.cadernosDe(p.id);
    if (favoritas && !c) grupo = Dados.GRUPOS_TODOS.filter(function (g) { return !daPasta.some(function (x) { return x.grupo === g; }); })[0] || null;
    var n = daPasta.length + 1;
    var cfgSim = simulado ? Dados.simuladosDe(d.id) : null;
    // Área sugerida: a do último caderno cadastrado (a fila vai da Área Fiscal para Todas as áreas).
    var ultimosSim = simulado ? daPasta.filter(function (x) { return x.tipoSimulado; }) : [];
    var areaSugerida = c ? c.tipoSimulado || '' : ultimosSim.length ? ultimosSim[ultimosSim.length - 1].tipoSimulado : 'fiscal';
    var nomeSugerido = livre ? livre.nome : parLivre ? 'Erros — ' + Dados.nomePar(parLivre)
      : simulado && cfgSim.sistema === 'prova' ? 'Prova — '
      : simulado ? 'Simulado ' + (Dados.tipoSimulado(areaSugerida) ? Dados.tipoSimulado(areaSugerida)[1] + ' ' : '') + String(n).padStart(2, '0')
      : favoritas ? (grupo === 'erros2x' ? 'Favoritadas — Errei 2x ou mais' : 'Favoritadas — Dúvidas')
      : 'Bloco ' + String(n).padStart(2, '0');
    var nome = el('input', { type: 'text', value: c ? c.nome : nomeSugerido });
    var assunto = el('input', { type: 'text', value: c ? c.assunto : '', placeholder: 'Ex.: Introdução e Tributos' });
    var link = el('input', { type: 'text', inputmode: 'url', value: c ? c.link : '', placeholder: 'https://www.tecconcursos.com.br/...' });
    var total = el('input', { type: 'number', min: 0, step: 1, value: c ? c.totalQuestoes || '' : simulado && cfgSim.sistema === 'area' ? cfgSim.questoes : '', placeholder: simulado && cfgSim.sistema === 'prova' ? 'Ex.: 10' : 'Ex.: 115' });
    var seletorArea = simulado && cfgSim.sistema === 'area' ? el('select', null, [el('option', { value: '', text: '— escolha a área —' })].concat(Dados.TIPOS_SIMULADO.map(function (t) {
      return el('option', { value: t[0], text: t[1] + ' (' + t[2] + ')', selected: areaSugerida === t[0] });
    }))) : null;
    var prioridade = el('select', null, [['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']].map(function (o) {
      return el('option', { value: o[0], text: o[1], selected: (c ? c.prioridade : 'media') === o[0] });
    }));
    var posicao = c ? UI.seletorPosicao(Dados.cadernosDe(c.pastaId).length, c.ordem) : null;
    var extraTeoria = teoria ? camposTeoriaCaderno(d, p, c, livre, total) : null;
    var usadosPar = erros ? Dados.cadernosDe(p.id).filter(function (x) { return (!c || x.id !== c.id) && x.par; }).map(function (x) { return x.par; }) : [];
    var seletorPar = erros ? el('select', null, [el('option', { value: '', text: '— escolha os blocos —' })].concat(pares.map(function (pr) {
      var ocupado = usadosPar.indexOf(pr.par) >= 0;
      return el('option', { value: pr.par, text: (pr.final ? 'Últimos blocos — ' : '') + Dados.nomePar(pr) + (ocupado ? ' (já tem caderno)' : ''), disabled: ocupado, selected: parLivre && parLivre.par === pr.par });
    }))) : null;
    var usadosGrupo = favoritas ? daPasta.filter(function (x) { return (!c || x.id !== c.id) && x.grupo; }).map(function (x) { return x.grupo; }) : [];
    var seletorGrupo = favoritas ? el('select', null, [el('option', { value: '', text: '— escolha o grupo —' })].concat(Dados.GRUPOS_TODOS.map(function (g) {
      var ocupado = usadosGrupo.indexOf(g) >= 0;
      return el('option', { value: g, text: Dados.GRUPOS_FAVORITAS[g] + (ocupado ? ' (já tem caderno)' : ''), disabled: ocupado, selected: grupo === g });
    }))) : null;

    var botoes = [{ texto: 'Cancelar', classe: 'btn-secundario' }];
    if (c) botoes.unshift({ texto: 'Excluir', classe: 'btn-perigo btn-esquerda', acao: function () {
      UI.confirmar('Excluir o caderno "' + c.nome + '"? As questões já lançadas continuam contando no total da disciplina.', function () {
        Dados.excluirCaderno(c.id);
        App.atualizar();
      });
    } });
    botoes.push({ texto: 'Salvar', classe: 'btn-primario', acao: function () {
      var n = nome.value.trim();
      if (!n) { nome.focus(); return false; }
      var campos = { nome: n, assunto: assunto.value.trim(), link: link.value, prioridade: prioridade.value, totalQuestoes: total.value };
      if (extraTeoria) {
        campos.blocoId = extraTeoria.bloco.value || null;
        campos.baterias = extraTeoria.baterias();
      }
      if (seletorPar) campos.par = seletorPar.value || null;
      if (seletorGrupo) { campos.grupo = seletorGrupo.value || null; campos.totalQuestoes = 0; }
      if (seletorArea) campos.tipoSimulado = seletorArea.value || null;
      if (c) Dados.atualizarCaderno(c.id, campos, Number(posicao.value));
      else {
        campos.ordem = daPasta.reduce(function (m, x) { return Math.max(m, x.ordem || 0); }, 0) + 1; // no fim da lista mostrada
        Dados.criarCaderno(p.id, campos);
      }
      App.atualizar();
    } });

    UI.modal(c ? 'Editar caderno' : 'Novo caderno — ' + p.nome, [
      UI.campo('Nome do caderno', nome),
      UI.campo('Assunto', assunto),
      UI.campo('Link do caderno no TecConcursos', link, 'Cole o endereço do caderno para abri-lo com um clique.'),
      el('div', { class: 'campos-linha' }, [
        favoritas ? null : UI.campo('Total de questões', total, erros ? 'Quantas questões erradas o caderno de erros tem'
          : simulado ? (cfgSim.sistema === 'prova' ? 'Questões desta prova' : 'Nesta matéria, ' + cfgSim.questoes + ' questões por caderno') : 'Quantas questões o caderno tem'),
        teoria || erros || simulado || favoritas ? null : UI.campo('Prioridade', prioridade),
        posicao ? UI.campo('Posição', posicao) : null
      ]),
      extraTeoria ? extraTeoria.nos : null,
      seletorArea ? el('div', { class: 'campos-teoria' }, UI.campo('Área das questões', seletorArea, 'A fila de simulados vai da Área Fiscal para Fiscal e Controle e por fim Todas as áreas.')) : null,
      seletorPar ? el('div', { class: 'campos-teoria' }, UI.campo('Blocos', seletorPar, 'A bateria de erros destes blocos fica concluída quando todas as questões do caderno forem lançadas.')) : null,
      seletorGrupo ? el('div', { class: 'campos-teoria' }, UI.campo('Grupo', seletorGrupo, 'Este caderno muda sempre, por isso o total não fica aqui: no Modo Leitura, informe quantas questões ele tem ao lançar; no Modo Revisão, cada sessão lançada com ele conta 1 meta.')) : null
    ], botoes);
  }

  // Campos só dos cadernos de teoria: o bloco correspondente e a divisão em baterias.
  // Enquanto o usuário não mexer na divisão, ela acompanha o total (partes iguais).
  function camposTeoriaCaderno(d, p, c, livre, total) {
    var nb = Dados.numBaterias(d.id);
    var usados = Dados.cadernosDe(p.id).filter(function (x) { return (!c || x.id !== c.id) && x.blocoId; }).map(function (x) { return x.blocoId; });
    var bloco = el('select', null, [el('option', { value: '', text: '— escolha o bloco —' })].concat(
      Dados.blocosDe(d.id).map(function (b) {
        var ocupado = usados.indexOf(b.id) >= 0;
        return el('option', { value: b.id, text: b.nome + (ocupado ? ' (já tem caderno)' : ''), disabled: ocupado, selected: livre && livre.id === b.id });
      })));
    var personalizada = !!(c && c.baterias && c.baterias.length >= nb);
    var inicial = c ? Dados.divisaoBaterias(c, nb) : Dados.divisaoPadrao(d.id, Number(total.value) || 0);
    var soma = el('span', { class: 'campo-ajuda' });
    var entradas = inicial.map(function (v, i) {
      return el('input', { type: 'number', min: 0, step: 1, value: v, 'aria-label': (i + 1) + 'ª bateria', oninput: function () { personalizada = true; atualizarSoma(); } });
    });
    function atualizarSoma() {
      var s = entradas.reduce(function (m, e) { return m + (Number(e.value) || 0); }, 0);
      var t = Number(total.value) || 0;
      soma.textContent = 'Soma das baterias: ' + s + (t ? ' de ' + t + ' questões' + (s > t ? ' (passa do total do caderno)' : '') : '');
    }
    function dividirIgual() {
      Dados.divisaoPadrao(d.id, Number(total.value) || 0).forEach(function (v, i) { entradas[i].value = v; });
      personalizada = false;
      atualizarSoma();
    }
    total.addEventListener('input', function () { if (!personalizada) dividirIgual(); else atualizarSoma(); });
    atualizarSoma();

    return {
      bloco: bloco,
      baterias: function () {
        var valores = entradas.map(function (e) { return Math.max(0, Math.round(Number(e.value) || 0)); });
        var padrao = Dados.divisaoPadrao(d.id, Number(total.value) || 0);
        return valores.join() === padrao.join() ? null : valores; // null = acompanha o total
      },
      nos: el('div', { class: 'campos-teoria' }, [
        UI.campo('Bloco de teoria', bloco, 'As baterias deste caderno são recomendadas depois da teoria deste bloco.'),
        el('div', { class: 'campo' }, [
          el('span', { class: 'campo-rotulo', text: 'Questões por bateria (' + nb + ' baterias)' }),
          el('div', { class: 'baterias-entrada' }, entradas.map(function (e, i) {
            return el('label', { class: 'bateria-entrada' }, [el('span', { text: (i + 1) + 'ª' }), e]);
          }).concat([el('button', { type: 'button', class: 'link', text: 'Divisão padrão', onclick: dividirIgual })])),
          soma
        ])
      ])
    };
  }

  // Num grupo, dá para mover entre as pastas de todas as matérias dele.
  function pastasParaMover(d) {
    var g = Dados.disciplina(Dados.unidadeQuestoes(d.id));
    return Dados.idsQuestoes(g.id).reduce(function (r, id) {
      return r.concat(Dados.pastasDe(id).filter(function (p) {
        // Da revisão, só as pastas do grupo; de Teoria e Erros, só as das matérias.
        return !g.ehGrupo || !p.tipo || (p.tipo === 'teoria' || p.tipo === 'erros') === (id !== g.id);
      }).map(function (p) { return { id: p.id, nome: p.nome + (id !== g.id ? ' · ' + Dados.disciplina(id).nome : '') }; }));
    }, []);
  }
  function moverCaderno(d, c) {
    var lista = el('div', { class: 'lista-escolha' });
    var m = UI.modal('Mover "' + c.nome + '" para…', lista, [{ texto: 'Cancelar', classe: 'btn-secundario' }]);
    pastasParaMover(d).forEach(function (p) {
      var atual = p.id === c.pastaId;
      lista.appendChild(el('button', {
        type: 'button', class: 'item-escolha', disabled: atual, style: { borderLeftColor: d.cor },
        onclick: function () { Dados.moverCaderno(c.id, p.id); m.fechar(); App.atualizar(); UI.aviso('Caderno movido para "' + p.nome + '"'); }
      }, [el('span', { text: p.nome }), el('span', { class: 'data-fraca', text: atual ? 'pasta atual' : Dados.cadernosDe(p.id).length + ' cadernos' })]));
    });
  }

  function render(raiz, params) {
    if (params[0]) renderDisciplina(raiz, params[0]);
    else renderLista(raiz);
  }

  return { render: render };
})();
