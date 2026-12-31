// Aba "Controle de Teoria": disciplinas, blocos e tópicos.
var Teoria = (function () {
  var el = UI.el;

  // ---------- Lista de disciplinas ----------
  // Duas abas: Teoria (matérias no Modo Leitura) e Revisão (as que já estão no Modo Revisão).
  var ladoLista = 'teoria';
  function renderLista(raiz) {
    var lista = Dados.materias(), lados = { teoria: [], revisao: [] };
    lista.forEach(function (d) { lados[Dados.modoDeEstudo(d.id).modo === 'revisao' ? 'revisao' : 'teoria'].push(d); });

    raiz.appendChild(el('div', { class: 'pagina-topo' }, [
      el('div', null, [
        el('h1', { class: 'pagina-titulo', text: 'Controle de Teoria' }),
        el('div', { class: 'pagina-subtitulo', text: lista.length ? 'Selecione a disciplina para continuar' : 'Comece cadastrando suas disciplinas' })
      ]),
      el('div', { class: 'pagina-acoes' }, [
        el('div', { class: 'contador' }, [el('strong', { text: lista.length }), ' disciplina' + (lista.length === 1 ? '' : 's')]),
        UI.botao('+ Disciplina', function () { editarDisciplina(null); }, 'btn-primario')
      ])
    ]));

    if (!lista.length) {
      raiz.appendChild(el('div', { class: 'vazio' }, [
        el('p', { text: 'Nenhuma disciplina cadastrada ainda.' }),
        el('div', { class: 'vazio-acoes' }, [
          UI.botao('+ Cadastrar disciplina', function () { editarDisciplina(null); }, 'btn-primario'),
          UI.botao('Carregar dados de exemplo', function () { Dados.carregarExemplo(); App.atualizar(); }, 'btn-secundario')
        ])
      ]));
      return;
    }

    raiz.appendChild(el('div', { class: 'abas-teoria', role: 'tablist' }, [['teoria', 'Teoria'], ['revisao', 'Revisão']].map(function (a) {
      var ativa = ladoLista === a[0];
      return el('button', { type: 'button', role: 'tab', 'aria-selected': String(ativa), class: ativa ? 'ativa' : '', onclick: function () { if (!ativa) { ladoLista = a[0]; App.atualizar(); } } },
        [a[1], el('span', { text: String(lados[a[0]].length) })]);
    })));
    raiz.appendChild(el('p', { class: 'data-fraca lista-ordem-ajuda', text: 'Arraste pela alça ⋮⋮ (ou use as setas) para pôr as matérias em ordem de importância. A ordem vale para todas as abas.' }));
    var ex = Dados.exatasParaSeparar();
    if (ex) raiz.appendChild(el('div', { class: 'separar-exatas' }, [
      UI.icone('link'),
      el('div', null, [el('strong', { text: 'Separar Exatas em 3 matérias' }), el('span', { text: 'Matemática Financeira, Estatística e Raciocínio Lógico entram com os blocos do guia e a teoria concluída. Na revisão, continuam juntas em Exatas.' })]),
      el('button', { type: 'button', class: 'link', text: 'Agora não', onclick: function () { Dados.dispensarSeparacaoExatas(); App.atualizar(); } }),
      UI.botao('Ver divisão e adicionar', separarExatas, 'btn-primario')
    ]));
    var fl = Dados.fluenciaParaTI();
    if (fl) raiz.appendChild(el('div', { class: 'separar-exatas' }, [
      UI.icone('link'),
      el('div', null, [el('strong', { text: 'Adicionar Tecnologia da Informação' }), el('span', { text: '4 blocos. Só começa depois de ' + fl.nome + ' terminar o Modo Leitura e, na revisão, as duas são estudadas juntas.' })]),
      el('button', { type: 'button', class: 'link', text: 'Agora não', onclick: function () { Dados.dispensarTI(); App.atualizar(); } }),
      UI.botao('Ver blocos e adicionar', function () { adicionarTI(fl); }, 'btn-primario')
    ]));
    var atual = lados[ladoLista];
    if (!atual.length) {
      raiz.appendChild(el('div', { class: 'vazio' }, el('p', { text: ladoLista === 'revisao' ? 'Nenhuma matéria em revisão ainda. Elas aparecem aqui quando terminam o Modo Leitura.' : 'Todas as matérias já estão em revisão.' })));
      return;
    }
    var noTec = ladoLista === 'teoria' ? atual.filter(function (d) { return !d.ehGrupo && !Dados.questoesPdf(d.id) && Dados.blocosDe(d.id).length; }) : [];
    if (noTec.length) raiz.appendChild(el('div', { class: 'separar-exatas' }, [
      UI.icone('livro'),
      el('div', null, [el('strong', { text: 'Questões do Modo Leitura' }), el('span', { text: noTec.length + (noTec.length === 1 ? ' matéria usa' : ' matérias usam') + ' os cadernos do TEC. Compare com as questões do PDF e escolha quais trocar.' })]),
      UI.botao('Comparar e trocar', function () { trocarParaPdf(noTec); }, 'btn-secundario')
    ]));
    var trocar = ladoLista === 'teoria' ? Dados.pdfsParaTrocar() : [];
    if (trocar.length) {
      var qtdPdfs = trocar.reduce(function (s, x) { return s + x.pdfs.length; }, 0);
      raiz.appendChild(el('div', { class: 'separar-exatas' }, [
        UI.icone('pdf'),
        el('div', null, [el('strong', { text: 'PDFs no padrão novo' }), el('span', { text: (qtdPdfs === 1 ? 'Falta enviar 1 PDF' : 'Faltam enviar ' + qtdPdfs + ' PDFs') + ' em ' + (trocar.length === 1 ? '1 matéria' : trocar.length + ' matérias') + ' do ciclo. Primeiro da fila: ' + trocar[0].d.nome + ', ' + trocar[0].pdfs[0].bloco.nome + '.' })]),
        UI.botao('Ver lista', pdfsNovos, 'btn-secundario')
      ]));
    }
    // A ordem de importância é a de todas as matérias: as posições valem na lista completa.
    function pos(d) { return d ? lista.indexOf(d) : null; }
    if (ladoLista === 'revisao') { raiz.appendChild(listaRevisao(atual, pos)); return; }
    agrupar(atual, function (d, i, ant, prox) { return linhaDisciplina(d, pos(d), ant == null ? null : pos(atual[ant]), prox == null ? null : pos(atual[prox])); }, null, true)
      .forEach(function (n) { raiz.appendChild(n); });
  }

  // Aba Revisão: uma lista só; as matérias estudadas juntas ficam na moldura do grupo, no lugar da primeira delas.
  function listaRevisao(ds, pos) {
    function grupoDe(d) { return Dados.materiaNoCiclo(d.id) !== d.id ? d.grupoId : null; }
    function linhas(l) { return l.map(function (d, k) { return linhaDisciplina(d, pos(d), pos(l[k - 1]), pos(l[k + 1]), true); }); }
    var soltas = ds.filter(function (d) { return !grupoDe(d); }), linhasSoltas = linhas(soltas), feitos = {}, itens = [];
    ds.forEach(function (d) {
      var gid = grupoDe(d);
      if (!gid) { itens.push(linhasSoltas[soltas.indexOf(d)]); return; }
      if (feitos[gid]) return;
      feitos[gid] = true;
      var g = Dados.disciplina(gid);
      itens.push(el('div', { class: 'moldura-grupo' }, [
        el('div', { class: 'moldura-grupo-cab' }, [UI.icone('link'), el('strong', { text: g.nome }), el('span', { text: 'estudadas juntas' }), UI.botaoEngrenagem(function () { editarDisciplina(g); }, 'Editar o grupo ' + g.nome)])
      ].concat(linhas(ds.filter(function (x) { return grupoDe(x) === gid; })))));
    });
    return el('div', { class: 'grupo-disciplinas grupo-revisao' }, el('div', { class: 'lista-disciplinas' }, [
      el('div', { class: 'grupo-disciplinas-titulo' }, [
        el('span', { class: 'grupo-disciplinas-ti' }, UI.icone('check')), el('span', { text: 'Em revisão' }), el('span', { class: 'grupo-disciplinas-qtd', text: String(ds.length) })
      ])
    ].concat(itens)));
  }

  // Três grupos (também nas abas Resumos e Questões): teoria finalizada, teoria em andamento e ainda não começada.
  // A ordem de importância vale dentro de cada grupo. criarLinha(d, posição geral, posição da anterior e da seguinte
  // no mesmo grupo) devolve a linha da matéria.
  // ladoGrupo (opcional): função que recebe as matérias do grupo e devolve um texto para a direita do título.
  // comBloqueadas (aba Teoria): as que esperam outra matéria terminar ficam num grupo à parte.
  function agrupar(lista, criarLinha, ladoGrupo, comBloqueadas) {
    var grupos = [['finalizada', comBloqueadas ? 'Aulas concluídas, faltam as questões' : 'Teoria finalizada', 'check'], ['andamento', 'Estou vendo a teoria', 'livro'], ['nao', 'Ainda não comecei', 'relogio'], ['bloqueada', 'Bloqueadas por outra matéria', 'cadeado']];
    var porGrupo = { finalizada: [], andamento: [], nao: [], bloqueada: [] };
    lista.forEach(function (d, i) { porGrupo[comBloqueadas && Dados.bloqueio(d.id) ? 'bloqueada' : estadoTeoria(d)].push({ d: d, i: i }); });
    return grupos.filter(function (g) { return porGrupo[g[0]].length; }).map(function (g) {
      var itens = porGrupo[g[0]];
      // v.2: o título do grupo fica dentro da caixa, com ícone, como nas outras caixas.
      return el('div', { class: 'grupo-disciplinas grupo-' + g[0] }, [
        el('div', { class: 'lista-disciplinas' }, [
          el('div', { class: 'grupo-disciplinas-titulo' }, [
            el('span', { class: 'grupo-disciplinas-ti' }, UI.icone(g[2])),
            el('span', { text: g[1] }),
            el('span', { class: 'grupo-disciplinas-qtd', text: String(itens.length) }),
            ladoGrupo ? el('span', { class: 'grupo-disciplinas-lado', text: ladoGrupo(itens.map(function (x) { return x.d; })) }) : null
          ])
        ].concat(itens.map(function (x, k) {
          return criarLinha(x.d, x.i, k ? itens[k - 1].i : null, k < itens.length - 1 ? itens[k + 1].i : null);
        })))
      ]);
    });
  }

  // 'finalizada' (todas as aulas concluídas), 'andamento' (alguma aula concluída ou estudo de teoria lançado) ou 'nao'.
  function estadoTeoria(d) {
    if (d.ehGrupo && !Dados.grupoAtivo(d.id)) return Dados.membrosDoGrupo(d.id).some(function (x) { return estadoTeoria(x) !== 'nao'; }) ? 'andamento' : 'nao';
    if (d.ehGrupo) return 'finalizada';
    var p = Dados.progressoTeoria(d.id);
    if (p.total > 0 && p.feitos === p.total) return 'finalizada';
    if (p.feitos > 0 || Dados.ultimoEstudo(d.id, 'teoria')) return 'andamento';
    return 'nao';
  }

  // Arrastar uma matéria para outra posição (ordem de importância).
  var arrastando = null;
  // ant/prox: posição (na ordem geral) da matéria anterior e da seguinte dentro do mesmo grupo (null nas pontas).
  function alcaOrdem(d, i, ant, prox) {
    var alca = el('span', { class: 'linha-alca', draggable: 'true', title: 'Arraste para mudar a ordem', text: '⋮⋮' });
    alca.addEventListener('dragstart', function (e) {
      arrastando = d.id;
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', d.id); } catch (x) { /* IE */ }
      var linha = alca.closest('.linha-disciplina');
      if (e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(linha, 20, 20);
      setTimeout(function () { linha.classList.add('arrastando'); }, 0);
    });
    alca.addEventListener('dragend', function () { arrastando = null; document.querySelectorAll('.linha-disciplina').forEach(function (l) { l.classList.remove('arrastando', 'soltar-antes', 'soltar-depois'); }); });
    return el('div', { class: 'linha-ordem' }, [
      el('button', { type: 'button', class: 'linha-seta', title: 'Subir', disabled: ant == null, text: '▲', onclick: function () { Dados.moverDisciplina(d.id, ant); App.atualizar(); } }),
      alca,
      el('button', { type: 'button', class: 'linha-seta', title: 'Descer', disabled: prox == null, text: '▼', onclick: function () { Dados.moverDisciplina(d.id, prox); App.atualizar(); } })
    ]);
  }
  function soltavel(linha, i) {
    linha.addEventListener('dragover', function (e) {
      if (!arrastando) return;
      e.preventDefault();
      var r = linha.getBoundingClientRect(), antes = e.clientY < r.top + r.height / 2;
      linha.classList.toggle('soltar-antes', antes); linha.classList.toggle('soltar-depois', !antes);
    });
    linha.addEventListener('dragleave', function () { linha.classList.remove('soltar-antes', 'soltar-depois'); });
    linha.addEventListener('drop', function (e) {
      if (!arrastando) return;
      e.preventDefault();
      var r = linha.getBoundingClientRect(), antes = e.clientY < r.top + r.height / 2;
      var atual = Dados.materias().map(function (x) { return x.id; }).indexOf(arrastando);
      var pos = antes ? i : i + 1;
      if (atual < pos) pos--; // a própria matéria sai da lista antes de entrar na nova posição
      var id = arrastando; arrastando = null;
      Dados.moverDisciplina(id, pos);
      App.atualizar();
    });
    return linha;
  }

  // Linha da matéria (v.2): nome, progresso e a trilha de aulas (um traço por aula, na ordem dos blocos, preenchido
  // quando concluída), último estudo e o par de botões editar + abrir.
  // revisao: linha da aba Revisão (a moldura já mostra o grupo; avisa se ficaram aulas para trás).
  function linhaDisciplina(d, i, ant, prox, revisao) {
    var p = Dados.progressoTeoria(d.id);
    var completa = p.total > 0 && p.feitos === p.total;
    var espera = Dados.bloqueio(d.id), grupo = d.grupoId && Dados.disciplina(d.grupoId);
    var aulas = [];
    Dados.blocosDe(d.id).forEach(function (b) { aulas = aulas.concat(Dados.aulasDe(b.id)); });
    var trilha = aulas.length
      ? el('div', { class: 'trilha-aulas', title: p.feitos + ' de ' + p.total + ' aulas concluídas' }, aulas.map(function (a) {
          return el('i', { class: a.concluido ? 'feita' : '', title: Dados.nomeAula(a) + (a.concluido ? ' · concluída' : '') });
        }))
      : el('div', { class: 'data-fraca', text: 'Nenhuma aula cadastrada.' });
    var linha = el('div', { class: 'linha-disciplina linha-teoria com-ordem' + (espera ? ' presa' : ''), style: { borderLeftColor: d.cor } }, [
      alcaOrdem(d, i, ant, prox),
      el('div', { class: 'linha-teoria-corpo' }, [
        el('div', { class: 'linha-teoria-cab' }, [
          el('span', { class: 'bolinha', style: { background: d.cor } }),
          el('span', { class: 'linha-nome' + (completa ? ' completo' : ''), text: d.nome }),
          grupo && !(revisao && Dados.materiaNoCiclo(d.id) !== d.id) ? el('button', { type: 'button', class: 'tag-grupo', title: Dados.materiaNoCiclo(d.id) !== d.id ? 'Na revisão, é estudada em ' + grupo.nome + '. Clique para editar o grupo.' : 'Entra em ' + grupo.nome + ' quando terminar o Modo Leitura. Clique para editar o grupo.', onclick: function () { editarDisciplina(grupo); } }, [UI.icone('link'), grupo.nome]) : null,
          revisao && p.feitos < p.total ? el('span', { class: 'tag-espera', title: 'A matéria foi para o Modo Revisão antes de concluir as aulas' }, 'Faltam ' + (p.total - p.feitos) + (p.total - p.feitos === 1 ? ' aula' : ' aulas')) : null,
          espera ? el('span', { class: 'tag-espera', title: 'Só entra no ciclo quando ' + espera.nome + ' terminar o Modo Leitura' }, [UI.icone('cadeado'), 'Depois de ' + espera.nome]) : null,
          el('span', { class: 'linha-teoria-numeros' }, [
            el('strong', { text: UI.fmtPct(p.pct) }),
            el('span', { text: p.feitos + ' / ' + p.total + ' aulas' })
          ])
        ]),
        trilha
      ]),
      el('div', { class: 'linha-teoria-estudo' }, [
        el('span', { class: 'metrica-rotulo', text: 'Último estudo' }),
        el('strong', { text: UI.haQuanto(Dados.ultimoEstudo(d.id, 'teoria')) })
      ]),
      el('div', { class: 'par-botoes' }, [
        el('button', { type: 'button', class: 'par-editar', title: 'Editar disciplina (nome, cor, peso)', onclick: function () { editarDisciplina(d); } }, UI.icone('engrenagem')),
        el('a', { class: 'par-abrir', href: '#/teoria/' + d.id }, ['Abrir disciplina', UI.icone('seta')])
      ])
    ]);
    linha.style.setProperty('--cor', d.cor); // a trilha de aulas usa a cor da matéria
    return soltavel(linha, i);
  }

  // Confere a divisão de blocos das 3 matérias de Exatas antes de gravar e oferece as outras ligações.
  function separarExatas() {
    var contab = Dados.acharMateria(/^contabilidade( geral)?$/), custos = Dados.acharMateria(/custos/);
    var trib = Dados.acharMateria(/^direito tributario$/), reforma = Dados.acharMateria(/reforma tributaria/);
    function opcao(tem, texto) {
      var c = el('input', { type: 'checkbox', checked: tem });
      return { c: c, no: tem ? el('label', { class: 'opcao-check' }, [c, ' ' + texto]) : null };
    }
    var dep = opcao(!!(contab && custos && !custos.depoisDe), 'Contabilidade de Custos só começa depois de terminar Contabilidade');
    var gC = opcao(!!(contab && custos && !contab.grupoId && !custos.grupoId), 'Juntar Contabilidade e Contabilidade de Custos na revisão, quando as duas terminarem');
    var gT = opcao(!!(trib && reforma && !trib.grupoId && !reforma.grupoId), 'Juntar Direito Tributário e Reforma Tributária na revisão, quando as duas terminarem');
    UI.modal('Separar Exatas', [
      el('p', { class: 'modal-desc', text: 'Confira a divisão. Exatas mantém os cadernos, o histórico e a volta atual da revisão.' }),
      Dados.EXATAS_GUIA.map(function (m) {
        var ja = Dados.acharMateria(m.re), n = m.blocos.reduce(function (s, b) { return s + b.length; }, 0);
        return el('details', { class: 'divisao-guia' }, [
          el('summary', null, [el('span', { class: 'bolinha', style: { background: m.cor } }), el('strong', { text: m.nome }), el('span', { class: 'data-fraca', text: ja ? 'já cadastrada: só entra no grupo' : m.blocos.length + ' blocos · ' + n + ' aulas' })]),
          el('ol', null, m.blocos.map(function (b) { return el('li', { text: b.join(' · ') }); }))
        ]);
      }),
      dep.no || gC.no || gT.no ? el('div', { class: 'campos-teoria' }, [el('div', { class: 'campo-rotulo', text: 'Também aplicar' }), dep.no, gC.no, gT.no]) : null
    ], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Adicionar as 3 matérias', classe: 'btn-primario', acao: function () {
        if (!Dados.separarExatas()) return;
        if (dep.no && dep.c.checked) Dados.definirDependencia(custos.id, contab.id);
        function juntar(nome, a, b) { var g = Dados.criarGrupo(nome, a); Dados.definirGrupo(a.id, g.id); Dados.definirGrupo(b.id, g.id); }
        if (gC.no && gC.c.checked) juntar('Contabilidade Geral e de Custos', contab, custos);
        if (gT.no && gT.c.checked) juntar('Tributário e Reforma', trib, reforma);
        App.atualizar();
        UI.aviso('Matérias adicionadas');
      } }
    ]).caixa.classList.add('modal-largo');
  }

  function adicionarTI(fl) {
    var g = fl.grupoId && Dados.disciplina(fl.grupoId);
    UI.modal('Adicionar Tecnologia da Informação', [
      el('div', { class: 'divisao-guia divisao-ti' }, el('ol', null, Dados.TI_BLOCOS.map(function (b) { return el('li', { text: b.join(' · ') }); }))),
      el('p', { class: 'modal-desc', text: 'Começa depois de ' + fl.nome + '. Na revisão, as duas ficam no grupo "' + (g ? g.nome : 'Fluência de Dados e TI') + '". Cada aula entra com 60 páginas; ajuste quando tiver os PDFs.' })
    ], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Adicionar', classe: 'btn-primario', acao: function () { if (Dados.adicionarTI()) { App.atualizar(); UI.aviso('Tecnologia da Informação adicionada'); } } }
    ]);
  }

  // Dependência e grupo da matéria. Devolve { no, salvar(id) }.
  function camposLigacao(d) {
    var antes = el('select', null, [el('option', { value: '', text: 'Pode começar a qualquer momento' })].concat((d ? Dados.possiveisAntes(d.id) : Dados.materias()).map(function (x) {
      return el('option', { value: x.id, text: x.nome, selected: !!(d && d.depoisDe === x.id) });
    })));
    var nomeNovo = el('input', { type: 'text', placeholder: 'Ex.: Tecnologia e Dados' });
    var campoNovo = UI.campo('Nome do grupo', nomeNovo);
    var grupo = el('select', { onchange: function () { campoNovo.hidden = grupo.value !== 'novo'; if (!campoNovo.hidden) nomeNovo.focus(); } }, [el('option', { value: '', text: 'Nenhum' })].concat(Dados.grupos().map(function (g) {
      var ms = Dados.membrosDoGrupo(g.id).map(function (x) { return x.nome; });
      return el('option', { value: g.id, text: g.nome + (ms.length ? ' (' + ms.join(', ') + ')' : ''), selected: !!(d && d.grupoId === g.id) });
    })).concat(el('option', { value: 'novo', text: '+ Novo grupo…' })));
    campoNovo.hidden = true;
    return {
      no: el('div', { class: 'campos-teoria' }, [
        el('div', { class: 'campo-rotulo', text: 'Ligação com outras matérias' }),
        el('div', { class: 'campos-linha' }, [
          UI.campo('Só começar depois de', antes, 'Entra no ciclo quando a outra terminar o Modo Leitura.'),
          UI.campo('Grupo na revisão', grupo, 'As matérias do grupo que terminaram o Modo Leitura viram uma só no ciclo.')
        ]),
        campoNovo
      ]),
      valido: function () { if (grupo.value === 'novo' && !nomeNovo.value.trim()) { nomeNovo.focus(); return false; } return true; },
      salvar: function (id) {
        var alvo = Dados.disciplina(id);
        if ((alvo.depoisDe || '') !== antes.value) Dados.definirDependencia(id, antes.value);
        if (grupo.value === 'novo') Dados.definirGrupo(id, Dados.criarGrupo(nomeNovo.value.trim(), alvo).id);
        else if ((alvo.grupoId || '') !== grupo.value) Dados.definirGrupo(id, grupo.value);
      }
    };
  }

  function editarDisciplina(d) {
    var ehGrupo = !!(d && d.ehGrupo), ligacao = ehGrupo ? null : camposLigacao(d);
    var nome = el('input', { type: 'text', value: d ? d.nome : '', placeholder: 'Ex.: Direito Tributário', required: true });
    var cor = el('input', { type: 'color', value: d ? d.cor : corSugerida() });
    var peso = el('input', { type: 'number', min: 0, step: 1, value: d ? d.peso : 1 });
    // Simulados do Modo Revisão: por área (cadernos de N questões, da Área Fiscal para Todas as áreas) ou por prova.
    var sim = d ? Dados.simuladosDe(d.id) : { sistema: 'area', questoes: 50 };
    var qtdSim = el('input', { type: 'number', min: 1, step: 1, value: sim.questoes });
    var ajudaQtd = el('span', { class: 'campo-ajuda' });
    var sistema = el('select', { onchange: textoSim }, [
      el('option', { value: 'area', text: 'Por área', selected: sim.sistema === 'area' }),
      el('option', { value: 'prova', text: 'Por prova', selected: sim.sistema === 'prova' })
    ]);
    var ajudaSistema = el('span', { class: 'campo-ajuda' });
    function textoSim() {
      ajudaSistema.textContent = sistema.value === 'prova' ? 'Um caderno por prova; a meta junta várias provas.' : 'Área Fiscal → Fiscal e Controle → Todas as áreas.';
      ajudaQtd.textContent = sistema.value === 'prova'
        ? 'Mínimo de questões por meta (soma das provas).'
        : 'Questões de cada caderno de simulado (em geral 50).';
    }
    textoSim();

    var botoes = [{ texto: 'Cancelar', classe: 'btn-secundario' }];
    if (d) botoes.unshift({ texto: 'Excluir', classe: 'btn-perigo btn-esquerda', acao: function () {
      UI.confirmar('Excluir "' + d.nome + '"? ' + (ehGrupo ? 'As matérias do grupo continuam, separadas, mas os cadernos e as sessões lançadas no grupo serão apagados.' : 'Todos os blocos, tópicos, cadernos, sessões e o resumo dessa disciplina serão apagados.'), function () {
        Dados.excluirDisciplina(d.id);
        location.hash = location.hash.split('/').slice(0, 2).join('/'); // volta para a lista da aba atual
        App.atualizar();
      });
    } });
    botoes.push({ texto: 'Salvar', classe: 'btn-primario', acao: function () {
      var n = nome.value.trim();
      if (!n) { nome.focus(); return false; }
      if (ligacao && !ligacao.valido()) return false;
      var simulados = { sistema: sistema.value, questoes: qtdSim.value };
      var alvo = d;
      if (d) Dados.atualizarDisciplina(d.id, { nome: n, cor: cor.value, peso: peso.value, simulados: simulados });
      else { alvo = Dados.criarDisciplina({ nome: n, cor: cor.value, peso: peso.value }); Dados.atualizarDisciplina(alvo.id, { simulados: simulados }); ladoLista = 'teoria'; }
      if (ligacao) ligacao.salvar(alvo.id);
      App.atualizar();
    } });

    UI.modal(ehGrupo ? 'Editar grupo de matérias' : d ? 'Editar disciplina' : 'Nova disciplina', [
      ehGrupo ? el('p', { class: 'modal-desc', text: 'Matérias: ' + (Dados.membrosDoGrupo(d.id).map(function (x) { return x.nome + (Dados.materiaNoCiclo(x.id) !== x.id ? '' : ' (na teoria)'); }).join(', ') || 'nenhuma') + '. Para incluir ou tirar uma, edite a matéria.' }) : null,
      UI.campo('Nome', nome),
      el('div', { class: 'campos-linha' }, [
        UI.campo('Cor', cor),
        UI.campo('Peso', peso, 'Importância no edital')
      ]),
      ligacao ? ligacao.no : null,
      el('div', { class: 'campos-teoria' }, [
        el('div', { class: 'campo-rotulo', text: 'Simulados do Modo Revisão' }),
        el('div', { class: 'campos-linha' }, [
          el('label', { class: 'campo' }, [el('span', { class: 'campo-rotulo', text: 'Sistema' }), sistema, ajudaSistema]),
          el('label', { class: 'campo' }, [el('span', { class: 'campo-rotulo', text: 'Questões' }), qtdSim, ajudaQtd])
        ])
      ])
    ], botoes);
  }

  var paleta = ['#4f7cff', '#e5534b', '#4fc9d6', '#d64fa8', '#6cc24a', '#e07b4f', '#2bb5a0', '#8a63d2', '#e0b030', '#5b6b82'];
  function corSugerida() { return paleta[Dados.disciplinas().length % paleta.length]; }

  // ---------- Tela da disciplina ----------
  // Escolha do modo de estudo: seguir o Modo Leitura até o fim (passa sozinho para o Modo Revisão)
  // ou entrar logo no Modo Revisão. Com o Modo Leitura concluído, a matéria já está em Revisão.
  // De onde vêm as questões no Modo Leitura: cadernos do TEC (baterias) ou o próprio PDF (ímpares, pares e erradas).
  function opcaoQuestoes(d) {
    var pdf = Dados.questoesPdf(d.id);
    function op(valor, titulo, sub) {
      var ativo = (valor === 'pdf') === pdf;
      return el('button', { type: 'button', class: 'opcao-modo' + (ativo ? ' ativo' : ''), 'aria-pressed': String(ativo), onclick: function () {
        if (ativo) return;
        if (valor === 'pdf') { trocarParaPdf([d]); return; }
        UI.confirmar('Voltar a usar os cadernos do TEC em ' + d.nome + '? O Modo Leitura volta às baterias dos cadernos de teoria. As questões do PDF já lançadas continuam no histórico.', function () {
          Dados.atualizarDisciplina(d.id, { questoes: valor });
          App.atualizar();
          UI.aviso(d.nome + ': cadernos do TEC no Modo Leitura');
        }, 'Trocar');
      } }, [el('strong', { text: titulo }), el('span', { text: sub })]);
    }
    return el('div', { class: 'opcoes-questoes' }, [
      el('span', { class: 'rotulo-pequeno', text: 'Questões do Modo Leitura' }),
      el('div', { class: 'opcoes-modo' }, [
        op('tec', 'Questões do TEC', 'Cadernos de teoria por bloco, em 3 baterias'),
        op('pdf', 'Questões do PDF', 'Respondidas no programa, logo após cada PDF; erradas por bloco, bateria a cada 3 blocos e revisões. O TEC entra só no Modo Revisão')
      ])
    ]);
  }

  // Lista dos PDFs a trocar pelo padrão novo, por matéria do ciclo, com o envio ali mesmo.
  function pdfsNovos() {
    var corpo = el('div', { class: 'pdn' }), enviando = {};
    function situacao(p) {
      if (!p.aula) return 'Bloco sem aula cadastrada';
      var s = p.lido ? (p.feitas ? p.feitas + (p.qtd ? ' de ' + p.qtd : '') + ' questões respondidas' : 'Leitura pronta, faltam as questões') : p.lidas ? 'Lido: ' + p.lidas + ' de ' + p.total + ' páginas' : 'Não lido';
      if (!p.aula.arquivo) s += ' · sem PDF no programa';
      return s + (p.conferir ? ' · arquivo ainda não conferido' : '');
    }
    function linha(d, p) {
      var acao;
      if (!p.aula) acao = el('a', { class: 'btn btn-secundario', href: '#/teoria/' + d.id, onclick: function () { m.fechar(); }, text: 'Abrir matéria' });
      else {
        var entrada = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true, onchange: function () {
          var f = entrada.files[0]; if (!f) return;
          enviando[p.aula.id] = true; desenhar();
          Leitor.enviarPdf(p.aula, f).catch(function () { /* aviso já mostrado */ }).then(function () { delete enviando[p.aula.id]; desenhar(); App.atualizar(); });
        } });
        var bt = UI.botao(enviando[p.aula.id] ? 'Enviando…' : 'Enviar PDF', function () {
          if (!p.comecou) { entrada.click(); return; }
          UI.confirmar(p.lido ? 'Trocar o PDF de "' + p.aula.nome + '"? Você já respondeu ' + p.feitas + ' questões do atual, e elas não passam para o novo. Se faltam poucas, vale terminar com o atual.'
            : 'Trocar o PDF de "' + p.aula.nome + '"? As ' + p.lidas + ' páginas já lidas deixam de contar, e os grifos do atual ficam fora do lugar no novo.', function () { entrada.click(); }, 'Trocar');
        }, 'btn-secundario');
        bt.disabled = !!enviando[p.aula.id];
        acao = el('span', null, [bt, entrada]);
      }
      return el('div', { class: 'pdn-linha' }, [
        el('div', null, [el('strong', { text: p.bloco.nome + (p.aula ? ' · ' + p.aula.nome : '') }), el('small', { class: p.comecou ? 'comecou' : '', text: situacao(p) })]), acao
      ]);
    }
    function desenhar() {
      var l = Dados.pdfsParaTrocar(); corpo.innerHTML = '';
      if (!l.length) corpo.appendChild(el('p', { class: 'tabela-vazia', text: 'Tudo certo: os PDFs pendentes do ciclo já estão no padrão novo.' }));
      if (l.some(function (x) { return x.pdfs.some(function (p) { return p.conferir; }); })) corpo.appendChild(el('p', { class: 'data-fraca', text: '"Arquivo ainda não conferido": o PDF não está neste aparelho ou ainda não foi lido aqui. Se já for do padrão novo, abra a aula em Ler e ele sai da lista.' }));
      l.forEach(function (x) {
        corpo.appendChild(el('div', { class: 'pdn-materia' }, [
          el('div', { class: 'pdn-cab' }, [el('span', { class: 'pdn-cor', style: 'background:' + x.d.cor }), el('strong', { text: x.d.nome }), el('span', { text: x.pdfs.length === 1 ? '1 PDF' : x.pdfs.length + ' PDFs' })])
        ].concat(x.pdfs.map(function (p) { return linha(x.d, p); }))));
      });
    }
    desenhar();
    var m = UI.modal('PDFs no padrão novo', [
      el('p', { class: 'modal-desc', text: 'Aulas ainda não lidas ou com questões por fazer, nas matérias do ciclo em Modo Leitura. A ordem é a do ciclo, a partir da matéria da vez.' }),
      corpo
    ], [{ texto: 'Fechar', classe: 'btn-secundario' }]);
    m.caixa.classList.add('modal-troca');
  }

  // Troca das questões do TEC pelas do PDF, em uma ou várias matérias, com o que falta em cada jeito.
  function trocarParaPdf(ds) {
    var varias = ds.length > 1, linhas = Previsao.compararQuestoes(ds.map(function (d) { return d.id; })), total = el('div', { class: 'troca-total' });
    function h(x) { return UI.fmtNum(Math.round(x)) + ' h'; }
    linhas.forEach(function (x) { x.marca = el('input', { type: 'checkbox', checked: !varias || Math.round(x.pdf.horas) <= Math.round(x.tec.horas), 'aria-label': 'Trocar ' + x.d.nome, onchange: somar }); });
    function escolhidas() { return linhas.filter(function (x) { return !varias || x.marca.checked; }); }
    function somar() {
      var l = escolhidas(), t = 0, p = 0; l.forEach(function (x) { t += x.tec.horas; p += x.pdf.horas; });
      var dif = Math.round(t) - Math.round(p);
      total.textContent = !l.length ? 'Nenhuma matéria marcada.' : 'De ' + h(t) + ' para ' + h(p) + (dif > 0 ? ': ' + h(dif) + ' a menos.' : dif < 0 ? ': ' + h(-dif) + ' a mais.' : ': sem diferença de tempo.');
    }
    somar();
    var m = UI.modal('Usar as questões do PDF', [
      el('p', { class: 'modal-desc', text: 'Depois de cada PDF vêm as questões dele (até 20); no fim do bloco, as erradas. A cada 3 blocos, uma bateria de 40, e 3 blocos depois de cada bloco, uma revisão de 20. O TEC entra no Modo Revisão.' }),
      el('div', { class: 'troca-tabela' }, [el('div', { class: 'troca-linha troca-cab' }, [el('span', { text: 'O que falta' }), el('span', { text: 'TEC' }), el('span', { text: 'PDF' })])].concat(linhas.map(function (x) {
        var n = x.pdf.blocosTec, melhor = Math.round(x.pdf.horas) - Math.round(x.tec.horas);
        function lado(r, classe) { return el('span', { class: classe }, [el('strong', { text: h(r.horas) }), el('small', { text: UI.fmtNum(r.questoes) + ' questões' })]); }
        return el(varias ? 'label' : 'div', { class: 'troca-linha' }, [
          el('span', { class: 'troca-nome' }, [varias ? x.marca : null, el('span', null, [el('strong', { text: x.d.nome }),
            el('small', { text: x.pdf.modo === 'revisao' && x.tec.modo !== 'revisao' ? 'Todos os blocos já feitos: vai para o Modo Revisão' : n ? n + ' de ' + x.blocos + (n === 1 ? ' bloco já conta como concluído' : ' blocos já contam como concluídos') : 'Nenhum bloco concluído ainda' })])]),
          lado(x.tec, ''), lado(x.pdf, melhor < 0 ? 'troca-menos' : melhor > 0 ? 'troca-mais' : '')
        ]);
      }))),
      varias ? total : null,
      el('p', { class: 'data-fraca', text: 'Conta como concluído o bloco com a teoria pronta e pelo menos 1 bateria do TEC feita. As baterias e os erros que ainda faltavam nele saem da sequência; o que você já fez continua no histórico.' })
    ], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: varias ? 'Trocar as marcadas' : 'Trocar', classe: 'btn-primario', acao: function () {
        var l = escolhidas(); if (!l.length) { UI.aviso('Marque pelo menos uma matéria'); return false; }
        l.forEach(function (x) { Dados.atualizarDisciplina(x.d.id, { questoes: 'pdf' }); });
        App.atualizar();
        UI.aviso(l.length === 1 ? l[0].d.nome + ': questões do PDF no Modo Leitura' : l.length + ' matérias com as questões do PDF');
      } }
    ]);
    m.caixa.classList.add('modal-troca');
  }

  function painelModo(d) {
    var m = Dados.modoDeEstudo(d.id);
    var pendentes = m.plano.pendentes.length;
    if (Dados.materiaNoCiclo(d.id) !== d.id) {
      var g = Dados.disciplina(d.grupoId);
      return el('div', { class: 'painel-modo' }, [
        el('div', { class: 'painel-modo-texto' }, [
          el('span', { class: 'rotulo-pequeno', text: 'Modo de estudo' }),
          el('span', { class: 'selo-modo revisao', text: 'Modo Revisão' }),
          el('span', { class: 'data-fraca' }, ['Estudada em ', el('a', { href: '#/questoes/' + g.id, text: g.nome }), ', com ' + Dados.membrosFundidos(g.id).filter(function (x) { return x.id !== d.id; }).map(function (x) { return x.nome; }).join(' e ') + '.'])
        ])
      ]);
    }
    if (m.leituraConcluida) {
      return el('div', { class: 'painel-modo' }, [
        el('div', { class: 'painel-modo-texto' }, [
          el('span', { class: 'rotulo-pequeno', text: 'Modo de estudo' }),
          el('span', { class: 'selo-modo revisao', text: 'Modo Revisão' }),
          el('span', { class: 'data-fraca', text: 'O Modo Leitura foi concluído (teoria e todas as baterias).' })
        ])
      ]);
    }
    function opcao(valor, titulo, sub) {
      var ativo = (valor === 'revisao') === m.escolhido;
      return el('button', { type: 'button', class: 'opcao-modo' + (ativo ? ' ativo' : ''), 'aria-pressed': String(ativo), onclick: function () {
        if (ativo) return;
        Dados.atualizarDisciplina(d.id, { modo: valor });
        App.atualizar();
        UI.aviso(valor === 'revisao' ? d.nome + ' agora está no Modo Revisão' : d.nome + ' voltou para o Modo Leitura');
      } }, [el('strong', { text: titulo }), el('span', { text: sub })]);
    }
    return el('div', { class: 'painel-modo' }, [
      el('div', { class: 'painel-modo-texto' }, [
        el('span', { class: 'rotulo-pequeno', text: 'Modo de estudo' }),
        el('span', { class: 'selo-modo ' + m.modo, text: m.modo === 'revisao' ? 'Modo Revisão' : 'Modo Leitura' })
      ]),
      el('div', { class: 'opcoes-modo' }, [
        opcao('auto', 'Seguir o Modo Leitura até o fim', '' + (Dados.questoesPdf(d.id) ? 'Teoria e questões do PDF' : 'Teoria e baterias') + '; passa sozinho para o Modo Revisão ao terminar' + (pendentes ? ' (faltam ' + pendentes + (pendentes === 1 ? ' etapa)' : ' etapas)') : '')),
        opcao('revisao', 'Ir direto para o Modo Revisão', 'Simulados, favoritadas e pontos fracos, mesmo sem concluir o Modo Leitura')
      ]),
      opcaoQuestoes(d)
    ]);
  }

  // Parte das questões da matéria que cai nos assuntos escolhidos em todos os blocos (sem contar duas vezes
  // um assunto e o pai dele, mesmo em blocos diferentes). null sem incidência de referência importada.
  function coberturaTec(disciplinaId) {
    var arv = Dados.arvoreIncidencia(disciplinaId);
    if (!arv || arv.totais.todas == null) return null;
    var chaves = [];
    Dados.blocosDe(disciplinaId).forEach(function (b) {
      Dados.topicosDe(b.id).forEach(function (t) { if (t.tec && arv.nos[t.tec.chave] && chaves.indexOf(t.tec.chave) < 0) chaves.push(t.tec.chave); });
    });
    var s = Dados.somarIncidencia(arv, chaves);
    return { pct: s.pct.todas || 0, qtd: s.qtd.todas || 0, total: arv.totais.todas, assuntos: chaves.length };
  }

  function renderDisciplina(raiz, id) {
    var d = Dados.disciplina(id);
    if (!d || d.ehGrupo) { location.hash = '#/teoria'; return; }
    var p = Dados.progressoTeoria(d.id);
    var anot = Dados.ultimaAnotacao(d.id, 'teoria');
    var detalheAnot = anot && anot.aulaIds && anot.aulaIds.length
      ? 'Aula: ' + anot.aulaIds.map(function (id) { var x = Dados.aula(id); return x ? Dados.nomeAula(x.aula) : ''; }).filter(Boolean).join('; ')
      : anot && anot.topicoIds && anot.topicoIds.length
        ? 'Tópico: ' + anot.topicoIds.map(function (t) { var x = Dados.topico(t); return x ? x.nome : ''; }).filter(Boolean).join('; ')
        : '';
    var cob = coberturaTec(d.id);
    // Faixa de cobertura: quanto das questões cobradas da matéria cai nos assuntos escolhidos nos blocos.
    var ref = Dados.posEdital() ? Dados.bancaReferencia() : 'todas';
    var cobertura = cob ? el('div', { class: 'cobertura-tec' + (Dados.posEdital() ? ' pos' : ''), title: 'Soma da incidência dos assuntos do TEC escolhidos nos blocos (um assunto e o pai dele contam uma vez só)' }, [
      el('div', { class: 'cobertura-topo' }, [
        el('span', { class: 'cobertura-rotulo', text: 'Cobertura dos assuntos cobrados na Área Fiscal' + (ref !== 'todas' ? ' pela ' + Dados.NOME_BANCA[ref] : '') }),
        el('strong', { class: 'cobertura-valor', text: fmtPct1(cob.pct) })
      ]),
      el('div', { class: 'cobertura-barra' }, el('div', { style: { width: Math.min(100, cob.pct) + '%' } }))
    ]) : null;

    raiz.appendChild(el('section', { class: 'painel' }, [
      el('div', { class: 'pagina-topo' }, [
        el('div', null, [
          el('h1', { class: 'disciplina-titulo', text: d.nome }),
          el('div', { class: 'pagina-subtitulo', text: 'Controle de Teoria' })
        ]),
        el('div', { class: 'pagina-acoes' }, [
          UI.botao('Histórico de estudos', function () { historico(d); }, 'btn-contorno', 'historico'),
          UI.botao('Trocar disciplina', function () { trocarDisciplina('teoria'); }, 'btn-contorno', 'trocar')
        ])
      ]),
      el('div', { class: 'cartoes' }, [
        UI.cartao('progresso', 'Progresso', UI.fmtPct(p.pct)),
        UI.cartao('lista', 'Aulas', p.feitos + ' / ' + p.total),
        UI.cartao('info', 'Último estudo', UI.haQuanto(Dados.ultimoEstudo(d.id, 'teoria'))),
        UI.cartao('relogio', 'Tempo acumulado', UI.fmtDuracao(Dados.tempoAcumulado(d.id, 'teoria')))
      ]),
      cobertura,
      painelModo(d),
      UI.blocoAnotacao(anot, detalheAnot)
    ]));

    raiz.appendChild(el('section', { class: 'painel' }, [
      el('h2', { class: 'secao-titulo', text: 'Controle de Teoria' }),
      el('div', { class: 'progresso-geral' }, [
        el('div', { class: 'progresso-geral-esq' }, [
          el('div', { class: 'rotulo-pequeno', text: 'Progresso' }),
          el('div', { class: 'pct-grande' + (p.pct >= 100 ? ' completo' : ''), text: UI.fmtPct(p.pct) }),
          UI.barra(p.pct, d.cor)
        ]),
        el('div', { class: 'mini-cartao' }, [el('div', { class: 'rotulo-pequeno', text: 'Estudado' }), el('div', { class: 'mini-valor', text: p.feitos + ' / ' + p.total })]),
        el('div', { class: 'mini-cartao clicavel', title: 'Alterar peso', onclick: function () { editarDisciplina(d); } }, [
          el('div', { class: 'rotulo-pequeno', text: 'Peso' }), el('div', { class: 'mini-valor', text: d.peso })
        ])
      ]),
      painelIncidencia(d),
      el('div', { class: 'novo-bloco' }, [
        UI.botao('+ Bloco', function () { editarBloco(d, null); }, 'btn-tracejado'),
        el('span', { text: 'Cada bloco reúne assuntos do TEC e as aulas que os cobrem.' }),
        Dados.blocosDe(d.id).length ? el('span', { class: 'novo-bloco-acoes' }, [
          el('button', { type: 'button', class: 'link', text: 'Recolher todos', onclick: function () { recolherTodos(Dados.blocosDe(d.id), true); App.atualizar(); } }),
          el('button', { type: 'button', class: 'link', text: 'Abrir todos', onclick: function () { recolherTodos(Dados.blocosDe(d.id), false); App.atualizar(); } })
        ]) : null
      ])
    ].concat(Dados.blocosDe(d.id).map(function (b) { return cartaoBloco(d, b); }))));
  }

  // ---------- Incidência (TEC): importada por matéria e banca, aqui na Teoria ----------
  function erroImportacao(texto) {
    UI.modal('Não foi possível importar', el('p', { text: texto }), [{ texto: 'Fechar', classe: 'btn-secundario' }]);
  }

  function importarIncidencia(d, banca, arquivo) {
    if (!arquivo || !Dados.NOME_BANCA[banca]) return;
    var nomeBanca = Dados.NOME_BANCA[banca];
    Planilha.ler(arquivo).then(function (r) {
      if (r.tipo !== 'incidencia') return erroImportacao('Esta planilha é de histórico de desempenho, não de incidência. O histórico se importa na aba Estatísticas; aqui vai o índice de um caderno do TEC (colunas Hierarquia, Índice, Quantidade e Porcentagem).');
      var lista = r.disciplinas;
      // Uma matéria por planilha; se vierem várias, usa a que corresponde a esta.
      var alvo = lista.length === 1 ? lista[0] : lista.filter(function (x) { return Estatisticas._corresponder(x.nomePlanilha).escolha === d.id; })[0];
      if (!alvo) return erroImportacao('A planilha tem ' + lista.length + ' matérias (' + lista.map(function (x) { return x.nomePlanilha; }).join(', ') + ') e nenhuma corresponde a ' + d.nome + '.');
      function salvar() {
        Dados.salvarIncidencia({ disciplinaId: d.id, banca: banca, nomeArquivo: arquivo.name, total: alvo.total, assuntos: alvo.topicos });
        Dados.definirApelido(Planilha.normalizar(alvo.nomePlanilha), d.id);
        App.atualizar();
        UI.aviso('Incidência importada (' + nomeBanca + '): ' + UI.fmtNum(alvo.total) + ' questões em ' + alvo.topicos.length + ' assuntos');
      }
      var avisos = [], c = Estatisticas._corresponder(alvo.nomePlanilha), ja = Dados.incidencia(d.id, banca);
      if (c.escolha !== d.id) avisos.push('A planilha é da matéria "' + alvo.nomePlanilha + '", que não parece ser ' + d.nome + '.');
      if (ja) avisos.push('Ela substitui a incidência de ' + nomeBanca + ' importada em ' + new Date(ja.importadoEm).toLocaleDateString('pt-BR') + '.');
      if (avisos.length) UI.confirmar(avisos.join(' ') + ' Importar para ' + d.nome + '?', salvar, 'Importar');
      else salvar();
    }).catch(function (e) {
      console.error(e);
      erroImportacao(e.message || 'Não foi possível ler a planilha.');
    });
  }

  // Quadro das quatro bancas da matéria: o que já foi importado e os botões para importar, substituir ou excluir.
  function painelIncidencia(d) {
    var bancaAlvo = null;
    var arquivo = el('input', { type: 'file', accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', hidden: true,
      onchange: function () { importarIncidencia(d, bancaAlvo, arquivo.files[0]); arquivo.value = ''; } });
    function escolher(banca) { bancaAlvo = banca; arquivo.value = ''; arquivo.click(); }
    // No Pós-Edital só interessa a banca do edital (ou todas, se a banca não estiver entre as do TEC).
    var pos = Dados.posEdital(), ref = Dados.bancaReferencia();
    var bancas = pos ? Dados.BANCAS.filter(function (x) { return x[0] === ref; }) : Dados.BANCAS;
    var cartoes = bancas.map(function (x) {
      var inc = Dados.incidencia(d.id, x[0]);
      var referencia = x[0] === ref;
      return el('div', { class: 'inc-banca' + (inc ? ' ok' : '') + (referencia ? ' inc-referencia' : '') }, [
        el('div', { class: 'inc-banca-nome' }, [inc ? UI.icone('check') : null, el('span', { text: x[0] === 'todas' ? 'Todas as bancas' : x[1] })]),
        el('div', { class: 'inc-banca-info', text: inc ? UI.fmtNum(inc.total) + ' questões · ' + inc.assuntos.length + ' assuntos · ' + new Date(inc.importadoEm).toLocaleDateString('pt-BR')
          : referencia ? 'Base das estrelas dos blocos' : 'Não importada' }),
        el('div', { class: 'inc-banca-acoes' }, [
          el('button', { type: 'button', class: 'link', text: inc ? 'Substituir' : 'Importar', onclick: function () { escolher(x[0]); } }),
          inc ? el('button', { type: 'button', class: 'link link-perigo', text: 'Excluir', onclick: function () {
            UI.confirmar('Excluir a incidência de ' + x[1] + ' de ' + d.nome + '? Os assuntos já escolhidos nos blocos continuam, mas sem os números desta banca.', function () {
              Dados.excluirIncidencia(inc.id); App.atualizar();
            });
          } }) : null
        ])
      ]);
    });
    var c = Dados.faseAtual().concurso;
    return el('div', { class: 'painel-incidencia' }, [
      el('div', { class: 'grafico-topo' }, [
        el('h3', { class: 'secao-titulo', text: 'Incidência dos assuntos (TEC)' }),
        el('span', { class: 'data-fraca', text: pos
          ? 'Pós-Edital (' + c.nome + '): vale só a planilha ' + (ref === 'todas' ? 'de todas as bancas, porque a banca ' + Dados.nomeBancaEdital(c) + ' não está no TEC' : 'da banca do edital, ' + Dados.NOME_BANCA[ref])
          : 'Planilha do índice de um caderno da matéria no TEC, uma por banca' })
      ]),
      el('div', { class: 'inc-bancas' + (pos ? ' inc-uma' : '') }, cartoes),
      arquivo
    ]);
  }

  function fmtPct1(v) { return UI.fmtPct(Math.round((v || 0) * 10) / 10); }
  // Nome da referência das estrelas: "todas as bancas" ou, no Pós-Edital, a banca do edital.
  function nomeRef() { var r = Dados.posEdital() ? Dados.bancaReferencia() : 'todas'; return r === 'todas' ? 'todas as bancas' : Dados.NOME_BANCA[r]; }

  // Peso de uma banca em relação a "Todas": 'mais' (30% acima ou mais), 'menos' (30% abaixo ou mais) ou ''.
  function pesoBanca(pctBanca, pctTodas) {
    if (pctTodas == null || !pctTodas) return pctBanca ? 'mais' : '';
    var r = (pctBanca || 0) / pctTodas;
    return r >= 1.3 ? 'mais' : r <= 0.7 ? 'menos' : '';
  }

  // Chips das bancas (menos "Todas") com a % e se ela dá mais ou menos peso que a média geral.
  function chipsBancas(pct, titulo) {
    return Dados.BANCAS.filter(function (x) { return x[0] !== 'todas' && pct[x[0]] != null; }).map(function (x) {
      var p = pesoBanca(pct[x[0]], pct.todas);
      return el('span', { class: 'chip-banca' + (p ? ' ' + p : ''), title: (titulo || '') + x[1] + ': ' + fmtPct1(pct[x[0]]) + ' das questões da matéria' +
        (p === 'mais' ? ' · dá mais peso que a média das bancas' : p === 'menos' ? ' · dá menos peso que a média das bancas' : '') },
        x[1] + ' ' + fmtPct1(pct[x[0]]) + (p === 'mais' ? ' ▲' : p === 'menos' ? ' ▼' : ''));
    });
  }

  // Relevância do bloco: automática pela incidência do TEC (assuntos do bloco x bloco médio da matéria); sem ela, 1 a 5 marcada à mão.
  function estrelasBloco(b) {
    var n = Dados.relevancia(b), inc = Dados.incidenciaBloco(b);
    if (inc && inc.auto) {
      return el('span', { class: 'estrelas auto', title: 'Automática: ' + fmtPct1(inc.pct.todas) + ' das questões da matéria (' + nomeRef() + ') · ' +
        (Math.round(inc.razao * 100) / 100).toString().replace('.', ',') + ' vezes a média dos blocos', 'aria-label': 'Relevância ' + n + ' de 5' },
        [1, 2, 3, 4, 5].map(function (i) { return el('span', { class: 'estrela' + (i <= n ? ' cheia' : ''), text: '★' }); }));
    }
    return el('span', { class: 'estrelas', title: 'Relevância deste bloco: ' + n + ' de 5 (escolha os assuntos do TEC para calcular automaticamente)', role: 'group', 'aria-label': 'Relevância' }, [1, 2, 3, 4, 5].map(function (i) {
      return el('button', { type: 'button', class: 'estrela' + (i <= n ? ' cheia' : ''), text: '★', title: i + (i === 1 ? ' estrela' : ' estrelas'),
        onclick: function () { Dados.definirRelevancia(b.id, i); App.atualizar(); } });
    }));
  }

  var ICONE_MATERIAL = { pdf: 'pdf', video: 'video', resumo: 'lista', lei: 'lei' };
  function nomeTipoMaterial(tipo) { var x = Dados.TIPOS_MATERIAL.filter(function (y) { return y[0] === tipo; })[0]; return x ? x[1] : 'PDF'; }

  // Blocos recolhidos (só uma preferência visual deste navegador), como as pastas da aba Questões.
  var CHAVE_RECOLHIDOS = 'controle-estudos.blocos-recolhidos';
  var recolhidos = {};
  try { recolhidos = JSON.parse(localStorage.getItem(CHAVE_RECOLHIDOS)) || {}; } catch (e) { recolhidos = {}; }
  function gravarRecolhidos() { try { localStorage.setItem(CHAVE_RECOLHIDOS, JSON.stringify(recolhidos)); } catch (e) { /* sem problema */ } }
  function alternarBloco(id) { if (recolhidos[id]) delete recolhidos[id]; else recolhidos[id] = true; gravarRecolhidos(); }
  function recolherTodos(blocos, fechar) { blocos.forEach(function (b) { if (fechar) recolhidos[b.id] = true; else delete recolhidos[b.id]; }); gravarRecolhidos(); }

  // Aula do bloco: tipo, nome, curso e link (é o que se estuda e marca como concluído).
  function editarAula(b, m) {
    var tipo = m ? m.tipo : 'pdf';
    var seg = el('div', { class: 'segmentado' });
    function desenhar() {
      seg.innerHTML = '';
      Dados.TIPOS_MATERIAL.forEach(function (x) {
        seg.appendChild(el('button', { type: 'button', class: tipo === x[0] ? 'ativo' : '', text: x[1], onclick: function () { tipo = x[0]; desenhar(); } }));
      });
      if (campoPaginas) campoPaginas.style.display = tipo === 'pdf' ? '' : 'none';
      if (campoArquivo) campoArquivo.style.display = tipo === 'pdf' ? '' : 'none';
    }
    // Arquivo do PDF (fica só neste aparelho). As páginas da aula continuam as de teoria: o total do PDF só é mostrado.
    var novoArquivo = null, removerArquivo = false;
    var infoArquivo = el('span', { class: 'data-fraca' });
    var entradaPdf = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true, onchange: function () {
      var f = entradaPdf.files[0]; if (!f) return;
      infoArquivo.textContent = 'Lendo ' + f.name + '…';
      Leitor.contarPaginas(f).then(function (n) {
        novoArquivo = { arquivo: f, paginas: n }; removerArquivo = false;
        desenharArquivo();
        if (!paginas.value) { paginas.placeholder = 'Teoria de ' + n; paginas.focus(); }
      }).catch(function () { novoArquivo = null; infoArquivo.textContent = 'Não foi possível ler esse arquivo como PDF.'; });
    } });
    var acoesArquivo = el('div', { class: 'pasta-acoes' });
    function desenharArquivo() {
      var temAqui = m && PdfsDados.temPdf(m.id) && !removerArquivo;
      var ficha = novoArquivo ? { nome: novoArquivo.arquivo.name, paginas: novoArquivo.paginas, tamanho: novoArquivo.arquivo.size } : removerArquivo ? null : m && m.arquivo;
      infoArquivo.textContent = ficha ? ficha.nome + ' · PDF com ' + ficha.paginas + ' páginas (' + Math.max(1, Math.round((ficha.tamanho || 0) / 1048576)) + ' MB)' + (novoArquivo ? ' · será guardado ao salvar' : (temAqui ? ' · neste aparelho' : ' · não está neste aparelho') + (window.Drive && Drive.configurado() ? (ficha.driveId ? ' · no Google Drive ✓' : Drive.situacao().progresso[m.id] != null ? ' · enviando para o Google Drive' : ' · ainda não está no Google Drive') : '')) + '. Em "Páginas", informe só as de teoria.' : 'Nenhum PDF. Envie o arquivo para ler, grifar e anotar no programa.';
      acoesArquivo.innerHTML = '';
      acoesArquivo.appendChild(UI.botao(ficha ? 'Trocar PDF…' : 'Enviar PDF…', function () { entradaPdf.click(); }, 'btn-secundario'));
      if (ficha) acoesArquivo.appendChild(UI.botao('Remover', function () { novoArquivo = null; removerArquivo = true; desenharArquivo(); }, 'btn-secundario'));
    }
    var campoArquivo = UI.campo('Arquivo do PDF', el('div', { class: 'aula-arquivo' }, [infoArquivo, acoesArquivo, entradaPdf]), 'O PDF fica guardado só neste aparelho; grifos e anotações vão para a nuvem.');
    desenharArquivo();
    // Só PDF tem páginas: com elas, as tarefas de teoria são calculadas pelas páginas lidas por tarefa.
    var paginas = el('input', { type: 'number', min: 1, step: 1, value: m && m.paginas ? m.paginas : '', placeholder: 'Ex.: 60' });
    var campoPaginas = UI.campo('Páginas', paginas, 'Opcional. Com as páginas, a meta mostra o que falta ler e a previsão usa as páginas lidas por tarefa (Configurações).');
    desenhar();
    var nome = el('input', { type: 'text', value: m ? m.nome : '', placeholder: 'Ex.: 00 - Atos Administrativos' });
    var idLista = 'cursos-' + b.id;
    var curso = el('input', { type: 'text', value: m ? m.curso : '', placeholder: 'Ex.: Estratégia', list: idLista });
    var lista = el('datalist', { id: idLista }, Dados.cursosUsados().map(function (c) { return el('option', { value: c }); }));
    var link = el('input', { type: 'text', inputmode: 'url', value: m ? m.link : '', placeholder: 'https://...' });
    // Aula já cadastrada: dá para passar para outro bloco da matéria (estudos, PDF e grifos vão junto).
    var outros = m ? Dados.blocosDe(b.disciplinaId) : [];
    var selBloco = outros.length > 1 ? el('select', null, outros.map(function (x) { return el('option', { value: x.id, text: x.nome + (x.id === b.id ? ' (atual)' : ''), selected: x.id === b.id }); })) : null;
    var botoes = [{ texto: 'Cancelar', classe: 'btn-secundario' }];
    if (m) botoes.unshift({ texto: 'Excluir', classe: 'btn-perigo btn-esquerda', acao: function () {
      UI.confirmar('Excluir a aula "' + m.nome + '"?', function () { Dados.excluirMaterial(b.id, m.id); App.atualizar(); });
    } });
    botoes.push({ texto: 'Salvar', classe: 'btn-primario', acao: function () {
      if (!nome.value.trim()) { nome.focus(); return false; }
      var campos = { tipo: tipo, nome: nome.value, curso: curso.value, link: link.value, paginas: paginas.value };
      var salva = m ? (Dados.atualizarMaterial(b.id, m.id, campos), m) : Dados.criarMaterial(b.id, campos);
      if (m && selBloco && selBloco.value !== b.id) {
        Dados.moverMaterial(b.id, m.id, selBloco.value);
        var para = Dados.bloco(selBloco.value);
        delete recolhidos[selBloco.value]; gravarRecolhidos(); // o bloco de destino fica aberto, mostrando a aula
        UI.aviso('Aula movida para o ' + (para ? para.nome : 'outro bloco'));
      }
      if (salva && tipo === 'pdf' && novoArquivo) {
        Leitor.enviarPdf(salva, novoArquivo.arquivo).then(function () { App.atualizar(); }).catch(function () { /* aviso já mostrado */ });
      } else if (salva && (removerArquivo || tipo !== 'pdf') && (salva.arquivo || PdfsDados.temPdf(salva.id))) {
        PdfsDados.removerPdf(salva.id).catch(function () {}); Dados.definirArquivoAula(salva.id, null);
      }
      App.atualizar();
    } });
    UI.modal(m ? 'Editar aula' : 'Nova aula — ' + b.nome, [
      UI.campo('Tipo', seg),
      UI.campo('Nome', nome, 'Sem o tipo, que já aparece antes do nome. Ex.: 00 - Atos Administrativos, ou 01 - Bancos de Dados.'),
      campoPaginas,
      campoArquivo,
      selBloco ? UI.campo('Bloco', selBloco, 'Para mover a aula para outro bloco da matéria. Os estudos lançados, o PDF e os grifos vão junto.') : null,
      UI.campo('Curso', curso), lista,
      UI.campo('Link', link, 'Opcional: abre a aula com um clique.')
    ], botoes);
  }

  // O que falta para o bloco ficar completo (assuntos do TEC e aulas), com a situação de antes da troca.
  function avisoBloco(b, temAssuntos, temAulas) {
    var partes = [];
    if (!temAssuntos) partes.push('escolha os assuntos do TEC');
    if (!temAulas) partes.push('cadastre as aulas');
    if (!partes.length) return null;
    var h = b.herancaTeoria, antes = '';
    if (!temAulas && h) {
      antes = h.concluida ? ' A teoria deste bloco já estava concluída' + (h.data ? ' (até ' + UI.fmtData(h.data) + ')' : '') + ': as aulas que você cadastrar entram concluídas.'
        : h.feitos ? ' Antes da troca, ' + h.feitos + ' de ' + h.qtd + ' tópicos estavam concluídos.' : '';
    }
    return el('div', { class: 'aviso-suave bloco-heranca' }, [el('strong', { text: 'Para completar este bloco: ' + partes.join(' e ') + '.' }), antes]);
  }

  // Assunto do bloco em chip: código, nome e % (todas as bancas); na dica, os subassuntos e as bancas. Clique edita.
  function chipAssunto(d, t) {
    var arv = t.tec && Dados.arvoreIncidencia(d.id), n = arv && arv.nos[t.tec.chave];
    var dica = [t.nome], pct = {}, mais = [], menos = [];
    if (n) {
      Object.keys(n.bancas).forEach(function (k) { pct[k] = n.bancas[k].pct; });
      Dados.BANCAS.forEach(function (x) {
        if (x[0] === 'todas' || pct[x[0]] == null) return;
        var p = pesoBanca(pct[x[0]], pct.todas);
        if (p === 'mais') mais.push(x[1]); else if (p === 'menos') menos.push(x[1]);
        dica.push(x[1] + ': ' + fmtPct1(pct[x[0]]) + (p === 'mais' ? ' ▲' : p === 'menos' ? ' ▼' : ''));
      });
      var desc = Dados.descendentes(n);
      if (desc.length) dica.push('Inclui: ' + desc.map(function (x) { return x.codigo + ' ' + x.nome; }).join('; '));
    } else if (!t.tec) dica.push('Tópico manual (sem incidência do TEC)');
    return el('button', { type: 'button', class: 'chip-assunto' + (n ? '' : ' manual'), title: dica.join('\n') + '\n(clique para editar)', onclick: function () { editarTopico(d, t); } }, [
      n ? el('span', { class: 'tec-codigo', text: n.codigo }) : null,
      el('span', { class: 'chip-assunto-nome', text: t.nome }),
      pct.todas != null ? el('em', { text: fmtPct1(pct.todas) }) : null,
      mais.length ? el('span', { class: 'tec-mais', text: '▲' }) : null
    ]);
  }

  function linhaAula(d, b, a) {
    var ultimo = Dados.ultimoEstudoAula(a.id);
    var lei = Dados.leituraAula(a);
    var sub = a.concluido ? 'Concluída' + (a.dataConclusao ? ' em ' + UI.fmtData(a.dataConclusao) : '') + (a.herdado ? ' (antes da troca)' : '')
      : (lei.total ? (lei.lidas ? lei.lidas + ' de ' + lei.total + ' páginas lidas · ' : lei.total + ' páginas · ') : '') + (ultimo ? 'pendente · último estudo em ' + UI.fmtData(ultimo) : 'pendente');
    sub = sub.charAt(0).toUpperCase() + sub.slice(1);
    var doPdf = a.tipo === 'pdf' && Dados.questoesPdf(d.id), nq = doPdf ? Dados.questoesDaAula(a).length : 0, chaveQ = 'aula|' + b.id + '|' + a.id;
    if (nq) sub += ' · ' + nq + ' questões';
    else if (doPdf && a.questoes) sub += ' · questões não reconhecidas no PDF';
    return el('div', { class: 'aula' + (a.concluido ? ' concluida' : '') }, [
      el('button', { type: 'button', class: 'btn-check' + (a.concluido ? ' marcado' : ''), title: a.concluido ? 'Desmarcar como concluída' : 'Marcar como concluída',
        onclick: function () { Dados.definirAulaConcluida(a.id, !a.concluido); App.atualizar(); } }, UI.icone('check')),
      el('div', { class: 'aula-corpo' }, [
        el('div', { class: 'aula-nome aula-' + a.tipo }, [
          UI.icone(ICONE_MATERIAL[a.tipo] || 'pdf'),
          el('span', { class: 'aula-tipo', text: nomeTipoMaterial(a.tipo) }),
          a.link ? el('a', { href: a.link, target: '_blank', rel: 'noopener noreferrer', title: 'Abrir a aula', text: a.nome }) : el('span', { title: 'Sem link — cadastre na engrenagem', text: a.nome }),
          a.curso ? el('span', { class: 'aula-curso', text: '· ' + a.curso }) : null
        ]),
        el('div', { class: 'aula-sub' }, [sub, doPdf && a.semQuestoes && !nq ? [' · sem questões (', el('button', { type: 'button', class: 'link', text: 'desfazer', onclick: function () { Dados.definirSemQuestoes(a.id, false); App.atualizar(); } }), ')'] : null]),
        lei.total && !a.concluido && lei.lidas ? el('div', { class: 'aula-paginas' }, UI.barra(lei.lidas / lei.total * 100)) : null
      ]),
      el('div', { class: 'aula-acoes' }, [
        a.tipo === 'pdf' && PdfsDados.temPdf(a.id) ? el('a', { class: 'btn btn-ler', href: '#/leitor/' + a.id, title: 'Ler o PDF no programa' }, [UI.icone('livro'), 'Ler']) : null,
        a.tipo === 'pdf' && a.arquivo && a.arquivo.driveId && !PdfsDados.temPdf(a.id) ? el('a', { class: 'btn btn-ler', href: '#/leitor/' + a.id, title: 'O PDF está no Google Drive: é baixado para este aparelho na primeira vez' }, [UI.icone('livro'), 'Ler']) : null,
        a.tipo === 'pdf' && a.arquivo && !a.arquivo.driveId && !PdfsDados.temPdf(a.id) ? el('a', { class: 'btn btn-ler fora', href: '#/leitor/' + a.id, title: 'O PDF foi enviado em outro aparelho e ainda não está no Google Drive: envie o arquivo aqui' }, [UI.icone('livro'), 'Enviar PDF']) : null,
        nq ? el('a', { class: 'btn btn-ler', href: QuestoesPdf.rota(chaveQ), title: 'Responder as questões deste PDF' }, [UI.icone('caderno2'), 'Questões']) : null,
        window.Sessao ? UI.botao('Lançar estudo', function () { Sessao.abrir({ disciplinaId: d.id, tipo: 'teoria', aulaIds: [a.id] }); }, 'btn-lancar', 'play') : null,
        UI.botaoEngrenagem(function () { editarAula(b, a); }, 'Editar aula')
      ])
    ]);
  }

  function cartaoBloco(d, b) {
    var pb = Dados.progressoBloco(b.id);
    var topicos = Dados.topicosDe(b.id), aulas = Dados.aulasDe(b.id);
    var inc = Dados.incidenciaBloco(b);
    var fechado = !!recolhidos[b.id];
    var topo = el('div', { class: 'bloco-topo bloco-topo-clicavel', title: fechado ? 'Abrir o bloco' : 'Recolher o bloco', onclick: function (e) {
      if (e.target.closest('button, a, input')) return;
      alternarBloco(b.id);
      App.atualizar();
    } }, [
      el('div', { class: 'bloco-titulo' }, [
        el('span', { class: 'bloco-seta' + (fechado ? '' : ' aberta') }, UI.icone('abrir')),
        el('div', { class: 'bloco-nome', text: b.nome })
      ]),
      el('div', { class: 'bloco-direita' }, [
        inc && inc.pct.todas != null ? el('span', { class: 'bloco-incidencia', title: 'Questões da matéria (' + nomeRef() + ') que caem nos assuntos deste bloco', text: fmtPct1(inc.pct.todas) + ' das questões' }) : null,
        estrelasBloco(b),
        el('span', { class: 'pilula' + (pb.total && pb.pct >= 100 ? ' completo' : ''), text: pb.total ? pb.feitos + '/' + pb.total + (pb.total === 1 ? ' aula' : ' aulas') + ' • ' + UI.fmtPct(pb.pct) : 'sem aulas' }),
        UI.botaoEngrenagem(function () { editarBloco(d, b); }, 'Editar bloco')
      ])
    ]);
    if (fechado) return el('div', { class: 'bloco recolhido' }, [topo, UI.barra(pb.pct, d.cor)]);
    return el('div', { class: 'bloco' }, [
      topo,
      inc ? el('div', { class: 'bloco-bancas' }, chipsBancas(inc.pct)) : null,
      UI.barra(pb.pct, d.cor),
      el('div', { class: 'bloco-secao' }, [el('span', { class: 'materiais-rotulo', text: 'Assuntos do bloco' })].concat(
        topicos.map(function (t) { return chipAssunto(d, t); }),
        [el('button', { type: 'button', class: 'chip-assunto acao', text: topicos.length ? 'Alterar assuntos' : '+ Escolher assuntos do TEC', onclick: function () { escolherAssuntos(d, b); } }),
          el('button', { type: 'button', class: 'link', text: '+ Tópico manual', onclick: function () { novosTopicos(b); } })]
      )),
      avisoBloco(b, !!topicos.length, !!aulas.length),
      el('div', { class: 'materiais-rotulo bloco-rotulo-aulas', text: 'Aulas' }),
      aulas.length ? el('div', { class: 'aulas' }, aulas.map(function (a) { return linhaAula(d, b, a); }))
        : el('div', { class: 'tabela-vazia aulas-vazio', text: 'Nenhuma aula neste bloco.' }),
      el('button', { type: 'button', class: 'btn-adicionar-linha', onclick: function () { editarAula(b, null); }, text: '+ Aula' })
    ]);
  }
  // Modal: árvore da incidência da matéria. Marcar um assunto inclui todos os subassuntos dele.
  function escolherAssuntos(d, b) {
    var arv = Dados.arvoreIncidencia(d.id);
    if (!arv) {
      UI.modal('Assuntos do TEC — ' + b.nome, [
        el('p', { class: 'modal-desc', text: 'Ainda não há incidência importada para ' + d.nome + '.' }),
        el('p', { text: 'Importe a planilha de incidência do TEC no quadro "Incidência dos assuntos (TEC)", logo acima dos blocos desta matéria (comece pela banca "Todas").' })
      ], [{ texto: 'Fechar', classe: 'btn-secundario' }]);
      return;
    }
    var bancas = Dados.BANCAS.filter(function (x) { return arv.totais[x[0]] != null; });
    var sel = Dados.topicosDe(b.id).filter(function (t) { return t.tec && arv.nos[t.tec.chave]; }).map(function (t) { return t.tec.chave; });
    var outros = {};
    Dados.blocosDe(d.id).forEach(function (o) {
      if (o.id === b.id) return;
      Dados.topicosDe(o.id).forEach(function (t) { if (t.tec) outros[t.tec.chave] = o.nome; });
    });
    var abertos = {};
    sel.forEach(function (c) { var n = arv.nos[c]; while (n && n.pai && arv.nos[n.pai]) { abertos[n.pai] = true; n = arv.nos[n.pai]; } });
    var busca = el('input', { type: 'search', placeholder: 'Ex.: responsabilidade, ICMS, 07.04…', oninput: desenhar });
    var lista = el('div', { class: 'arvore-tec' });
    var total = el('div', { class: 'arvore-total' });

    // Blocos que cobrem um assunto: o próprio (se está em outro bloco) ou os subassuntos dele.
    // total = todos os subassuntos estão cobertos (por outros blocos ou já marcados neste).
    function cobertura(n) {
      if (outros[n.chave]) return { blocos: [outros[n.chave]], total: true };
      if (sel.indexOf(n.chave) >= 0 || incluidoPorPai(n)) return { blocos: [], total: true };
      if (!n.filhos.length) return { blocos: [], total: false };
      var bl = {}, total = true;
      n.filhos.forEach(function (f) { var c = cobertura(f); c.blocos.forEach(function (x) { bl[x] = true; }); if (!c.total) total = false; });
      return { blocos: Object.keys(bl).sort(function (a, b) { return a.localeCompare(b, 'pt-BR', { numeric: true }); }), total: total };
    }
    function marcaCobertura(n, marcado) {
      if (outros[n.chave]) return { texto: 'no ' + outros[n.chave], classe: 'at-outro' };
      if (marcado || !n.filhos.length) return null;
      var c = cobertura(n);
      if (!c.blocos.length) return null;
      return { texto: (c.total ? '' : 'em parte ') + textoBlocos(c.blocos), classe: c.total ? 'at-outro' : 'at-parcial' };
    }
    // "no Bloco 02"; vários: "nos blocos 02 e 09", "nos blocos 02, 05 e 09" (nomes fora do padrão: "no A e no B").
    function textoBlocos(nomes) {
      if (nomes.length === 1) return 'no ' + nomes[0];
      function juntar(l) { return l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]; }
      var nums = nomes.map(function (n) { var m = /^bloco\s+(.+)$/i.exec(n); return m ? m[1] : null; });
      if (nums.every(function (x) { return x != null; })) return 'nos blocos ' + juntar(nums);
      return juntar(nomes.map(function (n) { return 'no ' + n; }));
    }
    function incluidoPorPai(n) {
      for (var p = n.pai && arv.nos[n.pai]; p; p = p.pai && arv.nos[p.pai]) if (sel.indexOf(p.chave) >= 0) return true;
      return false;
    }
    function bate(n, termo) {
      if (!termo) return true;
      if (Planilha.normalizar(n.codigo + ' ' + n.nome).indexOf(termo) >= 0) return true;
      return n.filhos.some(function (f) { return bate(f, termo); });
    }
    function alternar(n, marcar) {
      sel = sel.filter(function (c) { return c !== n.chave; });
      if (marcar) {
        var desc = Dados.descendentes(n).map(function (x) { return x.chave; });
        sel = sel.filter(function (c) { return desc.indexOf(c) < 0; }).concat([n.chave]);
      }
      desenhar();
    }
    function linha(n, nivel, termo) {
      if (!bate(n, termo)) return [];
      var incl = incluidoPorPai(n), marcado = incl || sel.indexOf(n.chave) >= 0;
      var aberto = termo ? true : !!abertos[n.chave];
      var cob = marcaCobertura(n, marcado);
      var linhaEl = el('div', { class: 'at-linha' + (incl ? ' at-incluido' : '') + (cob ? ' ' + cob.classe : ''), style: { paddingLeft: (8 + nivel * 18) + 'px' } }, [
        n.filhos.length ? el('button', { type: 'button', class: 'at-abrir' + (aberto ? ' aberto' : ''), title: aberto ? 'Fechar' : 'Abrir', onclick: function () { abertos[n.chave] = !aberto; desenhar(); } }, UI.icone('abrir'))
          : el('span', { class: 'at-abrir vazio' }),
        el('label', { class: 'at-nome' }, [
          el('input', { type: 'checkbox', checked: marcado, disabled: incl, onchange: function (e) { alternar(n, e.target.checked); } }),
          el('span', { class: 'at-codigo', text: n.codigo }),
          el('span', { text: n.nome }),
          cob ? el('span', { class: 'at-marca', title: cob.classe === 'at-parcial' ? 'Parte dos subassuntos já está em outros blocos' : 'Coberto por outros blocos', text: cob.texto }) : null,
          incl ? el('span', { class: 'at-marca', text: 'incluído' }) : null
        ]),
        el('div', { class: 'at-nums' }, bancas.map(function (x) {
          var v = n.bancas[x[0]], p = x[0] === 'todas' ? '' : pesoBanca(v && v.pct, n.bancas.todas && n.bancas.todas.pct);
          return el('span', { class: 'at-num' + (p ? ' ' + p : ''), text: v ? fmtPct1(v.pct) : '—' });
        }))
      ]);
      var r = [linhaEl];
      if (aberto) n.filhos.forEach(function (f) { r = r.concat(linha(f, nivel + 1, termo)); });
      return r;
    }
    function desenhar() {
      var termo = Planilha.normalizar(busca.value);
      lista.innerHTML = '';
      lista.appendChild(el('div', { class: 'at-linha at-cabecalho' }, [el('span'), el('span', { text: 'Assunto' }),
        el('div', { class: 'at-nums' }, bancas.map(function (x) { return el('span', { class: 'at-num', text: x[0] === 'todas' ? (Dados.posEdital() && Dados.bancaReferencia() !== 'todas' ? Dados.NOME_BANCA[Dados.bancaReferencia()] : 'Todas') : x[1] }); }))]));
      arv.raizes.forEach(function (n) { linha(n, 0, termo).forEach(function (x) { lista.appendChild(x); }); });
      // Totalizador: % do bloco e as estrelas que ele teria.
      var s = Dados.somarIncidencia(arv, sel);
      var rel = Dados.relevanciasDaDisciplina(d.id), outrosPct = Object.keys(rel).filter(function (id) { return id !== b.id; }).map(function (id) { return rel[id].pct.todas || 0; });
      var estrelas = null;
      if (arv.totais.todas != null && sel.length) {
        var media = outrosPct.concat([s.pct.todas]).reduce(function (a, v) { return a + v; }, 0) / (outrosPct.length + 1);
        estrelas = media > 0 ? Dados.estrelasPorRazao(s.pct.todas / media) : null;
      }
      total.innerHTML = '';
      total.appendChild(el('span', null, [el('strong', { text: sel.length + (sel.length === 1 ? ' assunto' : ' assuntos') }),
        sel.length ? ' · ' + (s.pct.todas != null ? fmtPct1(s.pct.todas) + ' das questões (' + nomeRef() + ')' : '') : '']));
      if (estrelas) total.appendChild(el('span', { class: 'estrelas auto', title: 'Estrelas previstas para o bloco' }, [1, 2, 3, 4, 5].map(function (i) { return el('span', { class: 'estrela' + (i <= estrelas ? ' cheia' : ''), text: '★' }); })));
      if (sel.length) total.appendChild(el('span', { class: 'bloco-bancas' }, chipsBancas(s.pct)));
    }
    desenhar();
    var m = UI.modal('Assuntos do TEC — ' + b.nome, [
      el('p', { class: 'modal-desc', text: 'Marque os assuntos estudados neste bloco. Marcar um assunto inclui todos os subassuntos dele. As % são da matéria em cada banca; ▲/▼ indicam banca que dá mais ou menos peso que a média.' }),
      UI.campo('Buscar assunto', busca), lista, total
    ], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Salvar assuntos', classe: 'btn-primario', acao: function () {
        Dados.definirAssuntosTec(b.id, sel);
        App.atualizar();
        UI.aviso('Assuntos do ' + b.nome + ' atualizados');
      } }
    ]);
    m.caixa.classList.add('modal-largo', 'modal-arvore');
  }

  function editarBloco(d, b) {
    var nome = el('input', { type: 'text', value: b ? b.nome : 'Bloco ' + String(Dados.blocosDe(d.id).length + 1).padStart(2, '0'), required: true });
    var posicao = b ? UI.seletorPosicao(Dados.blocosDe(d.id).length, b.ordem) : null;
    var topicos = b ? null : el('textarea', { rows: 6, placeholder: 'Opcional: cole aqui os tópicos deste bloco, um por linha.' });
    var botoes = [{ texto: 'Cancelar', classe: 'btn-secundario' }];
    if (b) botoes.unshift({ texto: 'Excluir', classe: 'btn-perigo btn-esquerda', acao: function () {
      UI.confirmar('Excluir "' + b.nome + '" e todos os seus tópicos?', function () { Dados.excluirBloco(b.id); App.atualizar(); });
    } });
    botoes.push({ texto: 'Salvar', classe: 'btn-primario', acao: function () {
      var n = nome.value.trim();
      if (!n) { nome.focus(); return false; }
      if (b) Dados.atualizarBloco(b.id, n, Number(posicao.value));
      else {
        var novo = Dados.criarBloco(d.id, n);
        var linhas = separarLinhas(topicos.value);
        if (linhas.length) Dados.criarTopicos(novo.id, linhas);
      }
      App.atualizar();
    } });
    UI.modal(b ? 'Editar bloco' : 'Novo bloco', [
      UI.campo('Nome do bloco', nome),
      posicao ? UI.campo('Posição', posicao) : null,
      topicos ? UI.campo('Tópicos', topicos) : null
    ], botoes);
  }

  function novosTopicos(b) {
    var texto = el('textarea', { rows: 8, placeholder: 'Um tópico por linha. Ex.:\nIntrodução ao Direito Tributário.\nTributos (arts. 03º ao 08º - CTN).' });
    UI.modal('Adicionar tópicos manuais — ' + b.nome, [
      UI.campo('Tópicos', texto, 'Para assuntos que não estão na incidência do TEC: cada linha vira um tópico, sem estrelas automáticas.')
    ], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Adicionar', classe: 'btn-primario', acao: function () {
        var linhas = separarLinhas(texto.value);
        if (!linhas.length) { texto.focus(); return false; }
        Dados.criarTopicos(b.id, linhas);
        App.atualizar();
        UI.aviso(linhas.length + (linhas.length === 1 ? ' tópico adicionado' : ' tópicos adicionados'));
      } }
    ]);
  }

  function editarTopico(d, t) {
    var nome = el('textarea', { rows: 2, value: t.nome });
    // Vínculo com o assunto do TEC (a lista é a árvore da incidência, com recuo por nível).
    var arv = Dados.arvoreIncidencia(d.id), opcoesTec = [];
    function juntar(n, nivel) { opcoesTec.push({ n: n, nivel: nivel }); n.filhos.forEach(function (f) { juntar(f, nivel + 1); }); }
    if (arv) arv.raizes.forEach(function (n) { juntar(n, 0); });
    var tec = arv ? el('select', { onchange: function () { var n = arv.nos[tec.value]; if (n) nome.value = n.nome; } }, [
      el('option', { value: '', text: '— Tópico manual (sem assunto do TEC) —', selected: !t.tec })
    ].concat(opcoesTec.map(function (o) {
      return el('option', { value: o.n.chave, text: '  '.repeat(o.nivel) + o.n.codigo + ' ' + o.n.nome, selected: !!(t.tec && t.tec.chave === o.n.chave) });
    }))) : null;
    var bloco = el('select', null, Dados.blocosDe(d.id).map(function (b) {
      return el('option', { value: b.id, text: b.nome, selected: b.id === t.blocoId });
    }));
    var posicao = UI.seletorPosicao(Dados.topicosDe(t.blocoId).length, t.ordem);
    bloco.addEventListener('change', function () { posicao.disabled = bloco.value !== t.blocoId; });
    UI.modal('Editar tópico', [
      UI.campo('Nome', nome),
      tec ? UI.campo('Assunto do TEC', tec, 'Os links dos materiais ficam no bloco (Materiais).') : null,
      el('div', { class: 'campos-linha' }, [UI.campo('Bloco', bloco), UI.campo('Posição no bloco', posicao)])
    ], [
      { texto: 'Excluir', classe: 'btn-perigo btn-esquerda', acao: function () {
        UI.confirmar('Excluir o tópico "' + t.nome + '"?', function () { Dados.excluirTopico(t.id); App.atualizar(); });
      } },
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Salvar', classe: 'btn-primario', acao: function () {
        var n = nome.value.trim();
        if (!n) { nome.focus(); return false; }
        var mudouBloco = bloco.value !== t.blocoId;
        var campos = { nome: n, blocoId: bloco.value };
        if (tec) { var no = arv.nos[tec.value]; campos.tec = no ? { chave: no.chave, codigo: no.codigo } : null; }
        Dados.atualizarTopico(t.id, campos, mudouBloco ? null : Number(posicao.value));
        App.atualizar();
      } }
    ]);
  }

  // Também usado pela aba Questões: `rota` é a aba de destino, `resumo(d)` o texto à direita.
  function trocarDisciplina(rota, resumo) {
    rota = rota || 'teoria';
    resumo = resumo || function (d) { return UI.fmtPct(Dados.progressoTeoria(d.id).pct); };
    var lista = el('div', { class: 'lista-escolha' });
    var m = UI.modal('Trocar disciplina', lista, [{ texto: 'Fechar', classe: 'btn-secundario' }]);
    (rota === 'teoria' ? Dados.materias() : rota === 'questoes' ? Dados.unidadesQuestoes() : Dados.disciplinas()).forEach(function (d) {
      lista.appendChild(el('button', { type: 'button', class: 'item-escolha', style: { borderLeftColor: d.cor }, onclick: function () {
        m.fechar();
        location.hash = '#/' + rota + '/' + d.id;
      } }, [el('span', { text: d.nome }), el('span', { class: 'data-fraca', text: resumo(d) })]));
    });
  }

  function historico(d, ids) { Sessao.historico(d, ids); }

  function separarLinhas(texto) {
    return texto.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  }

  function render(raiz, params) {
    if (params[0]) renderDisciplina(raiz, params[0]);
    else renderLista(raiz);
  }

  return { render: render, agrupar: agrupar, estadoTeoria: estadoTeoria, editarDisciplina: editarDisciplina, trocarDisciplina: trocarDisciplina, historico: historico, importarIncidencia: importarIncidencia };
})();
