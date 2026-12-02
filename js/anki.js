// Aba "Anki": revisão pontual, dentro do programa, dos cards criados pelo Gerador de Anki.
// Página inicial: números do dia, rotas (meta de agora, vencidos, erros recentes, mais difíceis) e o acervo por matéria e bloco.
// Tela de estudo: #/anki/estudar/<modo>/<arg> — modos: meta (blocos da meta, com os 10 min antes das questões),
// blocos, materia, vencidos, erros, dificeis.
var Anki = (function () {
  var el = UI.el;

  // ---------- Página inicial ----------
  function render(raiz, partes) {
    if (partes[0] === 'estudar') return renderEstudo(raiz, partes.slice(1));
    pararRelogio();
    est = null; // reabrir uma revisão monta a fila de novo (sem os cards já respondidos)
    raiz.appendChild(el('div', { class: 'pagina-topo' }, [
      el('div', null, [
        el('h1', { class: 'pagina-titulo', text: 'Anki' }),
        el('div', { class: 'pagina-subtitulo', text: 'Cards do Gerador de Anki ligados aos blocos · revisões pontuais (a agenda daqui não conversa com a do Anki)' })
      ]),
      el('div', { class: 'pagina-acoes' }, [
        UI.botao('Importações', gerenciar, 'btn-secundario', 'engrenagem'),
        UI.botao('Importar .apkg', function () { abrirImportar(); }, 'btn-primario', 'upload')
      ])
    ]));
    var caixa = el('div');
    raiz.appendChild(caixa);
    if (!AnkiDados.pronto()) {
      caixa.appendChild(el('p', { class: 'data-fraca', text: 'Carregando os cards…' }));
      AnkiDados.carregar().then(function () { if (location.hash.indexOf('#/anki') === 0) App.atualizar(); });
      return;
    }
    desenharInicio(caixa);
  }

  function desenharInicio(caixa) {
    var ix = AnkiDados.indexar(), total = AnkiDados.todas().length;
    var pend = Drive.configurado() ? AnkiDados.pendentesDoDrive() : [];
    if (pend.length) caixa.appendChild(avisoDrive(pend));
    if (!total) {
      caixa.appendChild(el('div', { class: 'vazio' }, [
        el('p', { class: 'vazio-destaque', text: 'Nenhum card importado neste aparelho.' }),
        el('p', { text: 'No Anki, exporte o baralho do Gerador (Arquivo › Exportar › "Pacote de baralho do Anki (.apkg)", com as mídias) e importe aqui, escolhendo a matéria e o bloco (ou deixe no automático, pelo nome do baralho). Um bloco pode receber vários arquivos.' }),
        el('div', { class: 'vazio-acoes' }, UI.botao('Importar .apkg', function () { abrirImportar(); }, 'btn-primario', 'upload'))
      ]));
      return;
    }
    var ligados = Object.keys(ix.porMateria).reduce(function (s, k) { return s + ix.porMateria[k].length; }, 0);
    var todosIds = Object.keys(ix.porMateria).reduce(function (a, k) { return a.concat(ix.porMateria[k]); }, []);
    var c = AnkiDados.contar(todosIds);
    caixa.appendChild(el('div', { class: 'ak-kpis' }, [
      kpi('Revisados hoje', AnkiDados.revisadosHoje(), 'cards'),
      kpi('Sequência', AnkiDados.sequencia(), AnkiDados.sequencia() === 1 ? 'dia com revisão' : 'dias com revisão'),
      kpi('Vencidos', c.vencido, 'sugestão, sem obrigação'),
      kpi('Acervo', UI.fmtNum(ligados), 'cards · ' + UI.fmtNum(c.novo) + ' novos')
    ]));
    if (ligados < total) caixa.appendChild(el('div', { class: 'ak-alerta' }, [UI.icone('alerta'),
      el('span', null, [el('strong', { text: (total - ligados) + ' cards sem matéria. ' }), 'O nome do baralho não bateu com nenhuma matéria do programa. ',
        el('button', { type: 'button', class: 'link', text: 'Escolher a matéria', onclick: gerenciar })])]));
    caixa.appendChild(rotas());
    caixa.appendChild(acervo(ix));
  }
  function kpi(rotulo, valor, sub) {
    return el('div', { class: 'ak-caixa ak-kpi' }, [el('span', { class: 'ak-rotulo', text: rotulo }), el('div', { class: 'ak-numero' }, [String(valor), ' ', el('small', { text: sub })])]);
  }

  function rotas() {
    var meta = AnkiDados.metaAtual(), metaIds = meta ? AnkiDados.idsDosBlocos(meta.blocos.map(function (b) { return b.id; })) : [];
    var cm = AnkiDados.contar(metaIds), venc = AnkiDados.vencidos(), err = AnkiDados.errosRecentes(7), dif = AnkiDados.maisDificeis();
    var R = [
      { cor: 'var(--teal)', etq: meta ? meta.disciplina.nome + (meta.blocos.length ? ' · ' + AnkiDados.nomeBlocos(meta.blocos) : '') : 'Sem ciclo', titulo: 'Meta de agora',
        texto: 'Cards dos blocos da etapa atual do ciclo', rodape: metaIds.length ? (cm.vencido + cm.novo ? (cm.vencido + cm.novo) + ' para revisar agora' : 'tudo em dia') + ' · ' + metaIds.length + ' no total' : 'nenhum card destes blocos',
        href: metaIds.length ? '#/anki/estudar/blocos/' + meta.blocos.map(function (b) { return b.id; }).join(',') : null },
      { cor: 'var(--vermelho)', etq: 'Todas as matérias', titulo: 'Vencidos', texto: 'Cards com a revisão vencida', rodape: venc.length ? venc.length + ' a revisar' : 'nada vencido', href: venc.length ? '#/anki/estudar/vencidos' : null },
      { cor: 'var(--azul)', etq: 'Últimos 7 dias', titulo: 'Erros recentes', texto: 'Cards em que você marcou "Errei"', rodape: err.length + ' cards', href: err.length ? '#/anki/estudar/erros' : null },
      { cor: 'var(--amarelo)', etq: 'Pelo seu histórico', titulo: 'Mais difíceis', texto: 'Cards que você já errou 2 vezes ou mais', rodape: dif.length + ' cards', href: dif.length ? '#/anki/estudar/dificeis' : null }
    ];
    return el('div', { class: 'ak-rotas' }, R.map(function (r) {
      return el('div', { class: 'ak-caixa ak-rota', style: { borderTopColor: r.cor } }, [
        el('span', { class: 'ak-etq', text: r.etq }),
        el('h3', { text: r.titulo }),
        el('p', { text: r.texto }),
        el('div', { class: 'ak-rota-rodape' }, [el('span', { class: 'data-fraca', text: r.rodape }),
          r.href ? el('a', { href: r.href, text: 'Revisar →' }) : el('span', { class: 'data-fraca', text: '—' })])
      ]);
    }));
  }

  // Acervo (opção A): as matérias na mesma linha das abas Teoria/Questões/Resumos, agrupadas pelo andamento da teoria;
  // a setinha abre os blocos com cards logo abaixo. Matérias sem cards aparecem com "+ Importar".
  var abertas = null; // matérias com os blocos abertos (a primeira vez: a da meta atual)
  function ultimaRevisao(ids) {
    var u = null;
    ids.forEach(function (id) { var p = AnkiDados.progresso(id); if (p && p.u && (!u || p.u > u)) u = p.u; });
    return u;
  }
  function numeros(c) {
    if (!c.total) return [el('span', { class: 'sem-resumo', text: 'nenhum card importado' })];
    return [
      el('span', null, [el('strong', { text: UI.fmtNum(c.total) }), c.total === 1 ? ' card' : ' cards']),
      el('span', { text: UI.fmtNum(c.novo) + (c.novo === 1 ? ' novo' : ' novos') }),
      c.vencido ? el('span', { class: 'ak-venc', text: c.vencido + (c.vencido === 1 ? ' vencido' : ' vencidos') }) : el('span', { text: 'nada vencido' })
    ];
  }
  function acervo(ix) {
    var ds = Dados.disciplinas();
    if (!abertas) {
      abertas = {};
      var meta = AnkiDados.metaAtual();
      if (meta && (ix.porMateria[meta.disciplina.id] || []).length) abertas[meta.disciplina.id] = true;
    }
    var caixa = el('div', { class: 'ak-acervo-linhas' });
    function desenhar() {
      caixa.innerHTML = '';
      Teoria.agrupar(ds, function (d) { return linhaMateria(d, ix, desenhar); }, function (grupo) {
        var n = grupo.filter(function (d) { return (ix.porMateria[d.id] || []).length; }).length;
        return n + ' de ' + grupo.length + ' com cards';
      }).forEach(function (g) { caixa.appendChild(g); });
    }
    desenhar();
    return caixa;
  }
  function linhaMateria(d, ix, redesenhar) {
    var ids = ix.porMateria[d.id] || [], c = AnkiDados.contar(ids), tem = !!ids.length, aberta = tem && abertas[d.id];
    var ult = tem ? ultimaRevisao(ids) : null;
    return el('div', { class: 'linha-disciplina linha-questoes linha-resumo linha-anki', style: { borderLeftColor: d.cor } }, [
      el('div', { class: 'linha-teoria-cab' }, [
        tem ? el('button', { type: 'button', class: 'ak-seta' + (aberta ? ' aberta' : ''), title: aberta ? 'Fechar os blocos' : 'Ver os blocos', 'aria-expanded': aberta ? 'true' : 'false',
          onclick: function () { if (abertas[d.id]) delete abertas[d.id]; else abertas[d.id] = true; redesenhar(); } }, UI.icone('seta')) : el('span', { class: 'ak-seta-vazia' }),
        el('span', { class: 'bolinha', style: { background: d.cor } }),
        el('span', { class: 'linha-nome', text: d.nome }),
        el('span', { class: 'linha-teoria-numeros' }, numeros(c))
      ]),
      el('div', { class: 'linha-teoria-estudo' }, [el('span', { class: 'metrica-rotulo', text: 'Última revisão' }), el('strong', { text: ult ? UI.haQuanto(ult) : '—' })]),
      el('div', { class: 'par-botoes' }, [
        el('button', { type: 'button', class: 'par-editar', title: 'Importar .apkg para ' + d.nome, onclick: function () { abrirImportar(d.id); } }, UI.icone('engrenagem')),
        tem ? el('a', { class: 'par-abrir', href: '#/anki/estudar/materia/' + d.id }, [UI.icone('play'), 'Revisar matéria'])
          : el('button', { type: 'button', class: 'par-abrir comecar', onclick: function () { abrirImportar(d.id); } }, '+ Importar')
      ]),
      aberta ? blocosDaMateria(d, ix) : null
    ]);
  }
  function blocosDaMateria(d, ix) {
    var com = [], vazios = [];
    Dados.blocosDe(d.id).forEach(function (b) { ((ix.porBloco[b.id] || []).length ? com : vazios).push(b); });
    var sem = ix.semBloco[d.id] || [];
    function linha(nome, ids, b) {
      var c = AnkiDados.contar(ids);
      var partes = [c.total + (c.total === 1 ? ' card' : ' cards'), c.novo + (c.novo === 1 ? ' novo' : ' novos')];
      if (c.aprendendo) partes.push(c.aprendendo + ' aprendendo');
      if (c.emdia) partes.push(c.emdia + ' em dia');
      return el('div', { class: 'ak-bl' }, [
        el('div', { class: 'ak-bl-nome' }, [el('strong', { text: nome }), el('span', { class: 'data-fraca', text: partes.join(' · ') }),
          c.vencido ? el('span', { class: 'ak-venc', text: c.vencido + (c.vencido === 1 ? ' vencido' : ' vencidos') }) : null]),
        el('div', { class: 'ak-bl-acoes' }, [
          b ? el('a', { class: 'ak-mini', href: '#/anki/estudar/blocos/' + b.id }, [UI.icone('play'), 'Revisar']) : null,
          b ? el('button', { type: 'button', class: 'btn-icone', title: 'Importar .apkg para o ' + b.nome, onclick: function () { abrirImportar(d.id, b.id); } }, UI.icone('upload')) : null
        ])
      ]);
    }
    return el('div', { class: 'ak-blocos' }, [
      com.map(function (b) { return linha(b.nome, ix.porBloco[b.id], b); }),
      sem.length ? linha('Sem bloco', sem, null) : null,
      vazios.length ? el('div', { class: 'ak-bl-vazios' }, ['Sem cards: ' + vazios.map(function (b) { return b.nome; }).join(', ') + ' · ',
        el('button', { type: 'button', class: 'link', text: 'Importar para um bloco', onclick: function () { abrirImportar(d.id); } })]) : null
    ]);
  }

  // ---------- Importação ----------
  // Janela de importação: os arquivos (um ou vários) e o destino — matéria e bloco, ou automático pelo nome do baralho.
  function abrirImportar(disciplinaId, blocoId) {
    var arquivos = [];
    var lista = el('div', { class: 'ak-arquivos' });
    var entrada = el('input', { type: 'file', accept: '.apkg', multiple: true, hidden: true, onchange: function () {
      Array.prototype.forEach.call(entrada.files || [], function (f) { if (!arquivos.some(function (a) { return a.name === f.name && a.size === f.size; })) arquivos.push(f); });
      entrada.value = ''; desenharLista();
    } });
    function desenharLista() {
      lista.innerHTML = '';
      if (!arquivos.length) { lista.appendChild(el('p', { class: 'data-fraca', text: 'Nenhum arquivo escolhido.' })); return; }
      arquivos.forEach(function (f, i) {
        lista.appendChild(el('div', { class: 'ak-arquivo' }, [UI.icone('cartas'), el('span', { text: f.name }), el('span', { class: 'data-fraca', text: Math.max(1, Math.round(f.size / 1024)) + ' KB' }),
          el('button', { type: 'button', class: 'btn-icone', title: 'Tirar da lista', onclick: function () { arquivos.splice(i, 1); desenharLista(); } }, UI.icone('lixeira'))]));
      });
    }
    var materia = el('select', { onchange: function () { desenharBlocos(); } }, [el('option', { value: '', text: 'Automático (pelo nome do baralho)' })]
      .concat(Dados.disciplinas().map(function (d) { return el('option', { value: d.id, text: d.nome }); })));
    materia.value = disciplinaId || '';
    var bloco = el('select');
    function desenharBlocos() {
      var d = materia.value;
      bloco.innerHTML = '';
      bloco.appendChild(el('option', { value: '', text: d ? 'Automático (pelo baralho ou etiqueta Aula_NN)' : '—' }));
      if (d) Dados.blocosDe(d).forEach(function (b) {
        var aulas = (b.materiais || []).map(function (a) { return a.nome; }).join(' · ');
        bloco.appendChild(el('option', { value: b.id, text: b.nome + (aulas ? ' — ' + aulas.slice(0, 70) : '') }));
      });
      bloco.disabled = !d;
      bloco.value = d && blocoId && Dados.bloco(blocoId) && Dados.bloco(blocoId).disciplinaId === d ? blocoId : '';
    }
    desenharBlocos(); desenharLista();
    var erro = el('div', { class: 'erro-form', hidden: true });
    var m = UI.modal('Importar .apkg', [
      el('p', { class: 'modal-desc', text: 'No Anki: Arquivo › Exportar › "Pacote de baralho do Anki (.apkg)", com as mídias. Pode escolher vários arquivos para o mesmo destino; um bloco pode receber quantos arquivos quiser.' }),
      el('div', { class: 'campo' }, [el('span', { class: 'campo-rotulo', text: 'Arquivos' }), lista,
        el('div', null, UI.botao('Escolher arquivos…', function () { entrada.click(); }, 'btn-secundario', 'upload')), entrada]),
      el('div', { class: 'campos-linha' }, [UI.campo('Matéria', materia), UI.campo('Bloco', bloco)]),
      el('p', { class: 'campo-ajuda', text: 'No automático, a matéria vem do nome do baralho e o bloco, de "Bloco NN" no baralho ou da etiqueta Aula_NN. Escolhendo o bloco, todos os cards dos arquivos vão para ele.' }),
      erro
    ], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Importar', classe: 'btn-primario', acao: function () {
        if (!arquivos.length) { erro.textContent = 'Escolha pelo menos um arquivo .apkg.'; erro.hidden = false; return false; }
        var dest = { disciplinaId: materia.value || null, blocoId: bloco.value || null };
        setTimeout(function () { importarArquivos(arquivos.slice(), dest); }, 0);
      } }
    ], { icone: 'upload' });
    m.caixa.classList.add('modal-largo');
  }
  function textoDestino(imp) {
    var b = imp.blocoId ? Dados.bloco(imp.blocoId) : null, d = b ? Dados.disciplina(b.disciplinaId) : imp.disciplinaId ? Dados.disciplina(imp.disciplinaId) : null;
    if (imp.blocoId && !b) return 'Bloco excluído do programa';
    if (b) return (d ? d.nome + ' · ' : '') + b.nome;
    if (d) return d.nome + ' · blocos pelo baralho';
    return 'Automático (pelo nome do baralho)';
  }
  // destino: { disciplinaId, blocoId } ; doDrive: as importações (de outro aparelho) baixadas do Google Drive, na ordem dos arquivos.
  function importarArquivos(arquivos, destino, doDrive) {
    var texto = el('p', { class: 'modal-desc', text: 'Preparando…' });
    var m = UI.modal('Importando os cards', [el('div', { class: 'ak-importando' }, [el('span', { class: 'ak-girando' }), texto])], [], { icone: 'upload' });
    var resultados = [];
    var cadeia = Promise.resolve();
    arquivos.forEach(function (f, i) {
      cadeia = cadeia.then(function () {
        var pre = arquivos.length > 1 ? '(' + (i + 1) + ' de ' + arquivos.length + ') ' + f.name + ': ' : '';
        var rec = doDrive ? doDrive[i] : null, dest = rec ? { disciplinaId: rec.disciplinaId, blocoId: rec.blocoId } : destino;
        return AnkiDados.importar(f, function (t) { texto.textContent = pre + t; }, dest, rec ? rec.id : null).then(function (r) {
          r.arquivo = f.name; r.destino = textoDestino(dest || {}); resultados.push(r);
          if (rec) { AnkiDados.marcarImportadoAqui(rec.id); return; }
          // Com o Google Drive ligado, o .apkg sobe para lá e os outros aparelhos importam com o mesmo destino.
          if (Drive.configurado() && Drive.ligado()) return AnkiDados.guardarArquivo(r.id, f).then(function () { Drive.enviarAnki(r.id, f.name); });
        }, function (e) { resultados.push({ arquivo: f.name, erro: e.message || String(e) }); });
      });
    });
    return cadeia.then(function () { m.fechar(); App.atualizar(); resumoImportacao(resultados, !!doDrive); });
  }
  function resumoImportacao(rs, doDrive) {
    var ix = AnkiDados.indexar(), semMateria = Object.keys(ix.grupos).map(function (k) { return ix.grupos[k]; }).filter(function (g) { return !g.disciplina; });
    UI.modal('Importação concluída', [
      rs.map(function (r) {
        return el('div', { class: 'ak-import-linha' + (r.erro ? ' erro' : '') }, r.erro ? [el('strong', { text: r.arquivo }), el('div', { text: 'Não importado: ' + r.erro })] : [
          el('strong', { text: r.arquivo }),
          el('div', { text: r.total + ' cards: ' + r.novos + ' novos, ' + r.alterados + ' atualizados, ' + r.iguais + ' sem mudança' + (r.imagens ? ' · ' + r.imagens + (r.imagens === 1 ? ' imagem' : ' imagens') : '') + '.' }),
          el('div', { class: 'data-fraca', text: 'Destino: ' + r.destino })
        ]);
      }),
      semMateria.length ? el('div', { class: 'ak-alerta' }, [UI.icone('alerta'), el('span', null, [el('strong', { text: 'Baralhos sem matéria: ' }), semMateria.map(function (g) { return g.nome; }).join(', ') + '. Escolha a matéria em "Importações" ou importe de novo escolhendo a matéria.'])]) : null,
      el('p', { class: 'modal-desc', text: 'Importar de novo o mesmo baralho atualiza os cards, sem duplicar, e mantém o progresso de cada um.' + (doDrive ? ' Baixado do Google Drive.' : Drive.configurado() && Drive.ligado() ? ' O arquivo também vai para o Google Drive, para os outros aparelhos.' : '') })
    ], [semMateria.length ? { texto: 'Escolher matérias', classe: 'btn-secundario', acao: function () { setTimeout(gerenciar, 0); } } : null, { texto: 'Fechar', classe: 'btn-primario' }].filter(Boolean), { icone: 'check' });
  }
  function avisoDrive(pend) {
    return el('div', { class: 'ak-alerta ak-alerta-azul' }, [UI.icone('upload'),
      el('span', null, [el('strong', { text: pend.length === 1 ? 'Há 1 importação no Google Drive que ainda não está neste aparelho. ' : 'Há ' + pend.length + ' importações no Google Drive que ainda não estão neste aparelho. ' }),
        pend.map(function (p) { return p.nome + ' (' + textoDestino(p) + ')'; }).join(', ')]),
      UI.botao('Baixar e importar', function () {
        var b = this; b.disabled = true; b.textContent = 'Baixando…';
        var arqs = [];
        pend.reduce(function (pr, p) {
          return pr.then(function () { return Drive.baixarAnki(p.driveId).then(function (blob) { arqs.push(new File([blob], p.nome)); }); });
        }, Promise.resolve()).then(function () { return importarArquivos(arqs, null, pend); })
          .catch(function (e) { UI.aviso(e.message); b.disabled = false; b.textContent = 'Baixar e importar'; });
      }, 'btn-primario')
    ]);
  }

  // ---------- Importações: lista (excluir) e matéria dos baralhos importados no automático ----------
  function gerenciar() {
    var ix = AnkiDados.indexar(), gs = Object.keys(ix.grupos).map(function (k) { return ix.grupos[k]; }).sort(function (a, b) { return a.grupo.localeCompare(b.grupo, 'pt-BR'); });
    var ds = Dados.disciplinas(), imps = AnkiDados.listaImportacoes(), excluidos = AnkiDados.idsExcluidos();
    function fmtQuando(ms) { var d = new Date(ms); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
    var linhasImp = imps.length ? imps.map(function (imp) {
      return el('div', { class: 'ak-baralho ak-imp' }, [
        el('div', { class: 'ak-baralho-nome' }, [el('strong', { text: imp.nome }),
          el('span', { class: 'data-fraca', text: textoDestino(imp) }),
          el('span', { class: 'data-fraca', text: (imp.ativos >= imp.cards ? imp.cards + ' cards' : !imp.ativos ? imp.cards + ' cards, todos importados de novo depois (vale a importação mais nova)' : imp.ativos + ' de ' + imp.cards + ' cards (os outros foram importados de novo depois)') + ' · ' + fmtQuando(imp.em || Date.now()) + (imp.driveId ? ' · no Google Drive' : '') })]),
        el('button', { type: 'button', class: 'btn btn-secundario btn-pequeno ak-excluir-imp', onclick: function () {
          UI.confirmar('Excluir a importação "' + imp.nome + '" (' + textoDestino(imp) + ')? Os cards que vieram só dela saem do programa, em todos os aparelhos. O progresso fica guardado: importando de novo, eles voltam de onde pararam.', function () {
            AnkiDados.excluirImportacao(imp.id).then(function () { m.fechar(); App.atualizar(); UI.aviso('Importação excluída'); setTimeout(gerenciar, 0); });
          }, 'Excluir');
        } }, [UI.icone('lixeira'), 'Excluir'])
      ]);
    }) : el('p', { text: 'Nenhuma importação ainda.' });
    var corpo = gs.map(function (g) {
      var escolha = el('select', { onchange: function () {
        AnkiDados.escolherMateria(g.grupo, escolha.value === 'auto' ? null : escolha.value);
        App.atualizar(); UI.aviso('Matéria do baralho atualizada');
      } }, [el('option', { value: 'auto', text: g.auto ? 'Automático: ' + g.auto.nome : 'Automático: nenhuma encontrada' })]
        .concat(ds.map(function (d) { return el('option', { value: d.id, text: d.nome }); }))
        .concat([el('option', { value: 'nenhuma', text: 'Não usar estes cards' })]));
      var atual = g.disciplina ? g.disciplina.id : null;
      escolha.value = !g.disciplina && g.auto ? 'nenhuma' : atual && (!g.auto || g.auto.id !== atual) ? atual : 'auto';
      var semB = g.disciplina ? g.ids.filter(function (id) { return !(ix.daNota[id] && ix.daNota[id].blocoIds.length); }).length : 0;
      return el('div', { class: 'ak-baralho' + (g.disciplina ? '' : ' sem') }, [
        el('div', { class: 'ak-baralho-nome' }, [el('strong', { text: g.nome }), el('span', { class: 'data-fraca', text: g.grupo.split('::').join(' › ') }),
          el('span', { class: 'data-fraca', text: g.ids.length + ' cards' + (semB ? ' · ' + semB + ' sem bloco' : '') })]),
        escolha
      ]);
    });
    var m = UI.modal('Importações', [
      el('p', { class: 'modal-desc', text: 'Cada arquivo importado aparece aqui, com o destino escolhido. Excluir tira do programa os cards que vieram só daquela importação.' }),
      el('div', { class: 'ak-baralhos' }, linhasImp),
      excluidos.length ? el('div', { class: 'ak-secao-auto ak-excluidos' }, [
        el('div', null, [el('div', { class: 'ak-rotulo', text: 'Cards excluídos na revisão' }),
          el('span', { class: 'data-fraca', text: excluidos.length + (excluidos.length === 1 ? ' card fora das revisões' : ' cards fora das revisões') })]),
        UI.botao('Restaurar todos', function () { AnkiDados.restaurarTodos(); m.fechar(); App.atualizar(); UI.aviso('Cards restaurados'); setTimeout(gerenciar, 0); }, 'btn-secundario btn-pequeno')
      ]) : null,
      gs.length ? el('div', { class: 'ak-secao-auto' }, [
        el('div', { class: 'ak-rotulo', text: 'Matéria dos baralhos importados no automático' }),
        el('p', { class: 'campo-ajuda', text: 'A matéria vem do nome do baralho (ou do campo Matéria) e o bloco, de "Bloco NN" no baralho ou da etiqueta Aula_NN. Se a matéria não bater, escolha aqui.' }),
        el('div', { class: 'ak-baralhos' }, corpo)
      ]) : null
    ], [
      { texto: 'Importar .apkg', classe: 'btn-secundario', acao: function () { setTimeout(function () { abrirImportar(); }, 0); } },
      { texto: 'Fechar', classe: 'btn-primario' }
    ], { icone: 'cartas' });
    m.caixa.classList.add('modal-largo');
    // Abre no topo (o foco automático iria para o primeiro seletor, lá embaixo).
    if (document.activeElement && m.caixa.contains(document.activeElement)) document.activeElement.blur();
    var corpoModal = m.caixa.querySelector('.modal-corpo'); if (corpoModal) corpoModal.scrollTop = 0;
  }

  // ---------- Tela de estudo ----------
  var est = null, relogio = null;
  function pararRelogio() { if (relogio) { clearInterval(relogio); relogio = null; } }

  // adiantar: inclui os já revisados que ainda não venceram (botão "Revisar mesmo assim").
  function definirSessao(modo, arg, adiantar) {
    var chave = modo + '/' + (arg || ''), ids = [], titulo = '', sub = '', misturar = false, d = null;
    if (modo === 'meta' || modo === 'blocos') {
      var bs = String(arg || '').split(',').map(Dados.bloco).filter(Boolean);
      d = bs[0] ? Dados.disciplina(bs[0].disciplinaId) : null;
      ids = AnkiDados.idsDosBlocos(bs.map(function (b) { return b.id; }));
      titulo = (d ? d.nome + ' · ' : '') + AnkiDados.nomeBlocos(bs);
      sub = modo === 'meta' ? 'Revisão da meta' : 'Revisão do bloco';
      misturar = bs.length > 1;
    } else if (modo === 'materia') {
      d = Dados.disciplina(arg); ids = d ? AnkiDados.idsDaMateria(d.id) : [];
      titulo = d ? d.nome : 'Matéria'; sub = 'Revisão da matéria'; misturar = true;
    } else if (modo === 'vencidos') { ids = AnkiDados.vencidos(); titulo = 'Vencidos'; sub = 'Todas as matérias'; }
    else if (modo === 'erros') { ids = AnkiDados.errosRecentes(7); titulo = 'Erros recentes'; sub = 'Últimos 7 dias'; misturar = true; }
    else if (modo === 'dificeis') { ids = AnkiDados.maisDificeis(); titulo = 'Mais difíceis'; sub = 'Errados 2 vezes ou mais'; misturar = true; }
    // Blocos, matéria e meta: vencidos e novos (o que já foi revisado volta só quando vencer). Erros recentes e mais
    // difíceis são listas escolhidas de propósito: entram mesmo antes de vencer.
    var fila = AnkiDados.montarFila(ids, { misturar: misturar, soVencidos: modo === 'vencidos', incluirVistos: adiantar || modo === 'erros' || modo === 'dificeis' });
    return { chave: chave, modo: modo, disciplina: d, titulo: titulo, sub: sub, ids: ids, adiantar: !!adiantar, fila: fila, total: fila.length, pos: 0, feitos: 0,
      respondido: false, julgou: null, sorteio: {}, historico: [], inicio: Date.now(), notas: { 1: 0, 2: 0, 3: 0, 4: 0 }, repetidos: {} };
  }

  function renderEstudo(raiz, partes) {
    var modo = partes[0] || 'vencidos', arg = partes[1] || '';
    if (!AnkiDados.pronto()) {
      raiz.appendChild(el('p', { class: 'data-fraca', text: 'Carregando os cards…' }));
      AnkiDados.carregar().then(function () { App.atualizar(); });
      return;
    }
    if (!est || est.chave !== modo + '/' + arg) est = definirSessao(modo, arg);
    var tela = el('div', { class: 'ak-estudo', id: 'ak-estudo' });
    raiz.appendChild(tela);
    desenharEstudo(tela);
    pararRelogio();
    relogio = setInterval(atualizarRelogio, 1000);
  }

  function voltar() {
    var meta = est && est.modo === 'meta';
    var revisados = est ? est.feitos : 0, seg = est ? Math.round((Date.now() - est.inicio) / 1000) : 0;
    var cronMeta = Sessao.estadoAnki && Sessao.estadoAnki().ativo;
    est = null; pararRelogio();
    location.hash = meta ? '#/metas' : '#/anki';
    // Revisão fora da meta, sem cronômetro: oferece lançar o tempo como "Anki" (conta nas horas, sem matéria).
    if (!meta && !cronMeta && !Sessao.cronometroAtivo() && revisados && seg >= 60) {
      setTimeout(function () {
        UI.modal('Lançar o tempo de revisão?', [el('p', { text: 'Você revisou ' + revisados + (revisados === 1 ? ' card' : ' cards') + ' em ' + Math.max(1, Math.round(seg / 60)) + ' min. Quer lançar esse tempo como Anki no histórico?' })], [
          { texto: 'Agora não', classe: 'btn-secundario' },
          { texto: 'Lançar o tempo', classe: 'btn-primario', acao: function () { Sessao.abrir({ tipo: 'anki', segundos: Math.max(60, Math.round(seg / 60) * 60) }); } }
        ], { icone: 'cartas' });
      }, 50);
    }
  }

  function textoRelogio() {
    var e = Sessao.estadoAnki ? Sessao.estadoAnki() : null;
    if (e && e.ativo) {
      var s = Math.min(e.segundos, e.limite);
      return { texto: e.feito ? 'Questões' : 'Anki ' + mmss(s) + ' / ' + mmss(e.limite), feito: e.feito, pausado: !e.rodando };
    }
    return { texto: mmss(Math.round((Date.now() - (est ? est.inicio : Date.now())) / 1000)), feito: false };
  }
  function mmss(s) { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  function atualizarRelogio() {
    var r = document.getElementById('ak-relogio');
    if (!r) { pararRelogio(); return; }
    var t = textoRelogio();
    r.querySelector('span:last-child').textContent = t.texto + (t.pausado ? ' (pausado)' : '');
    r.classList.toggle('feito', !!t.feito);
    var aviso = document.getElementById('ak-aviso-fim');
    if (aviso) aviso.hidden = !(est && est.modo === 'meta' && t.feito);
  }

  function desenharEstudo(tela) {
    tela = tela || document.getElementById('ak-estudo');
    if (!tela || !est) return;
    tela.innerHTML = '';
    var t = textoRelogio();
    var pct = est.total ? Math.min(100, est.feitos / est.total * 100) : 0;
    tela.appendChild(el('div', { class: 'ak-estudo-topo' }, [
      el('button', { type: 'button', class: 'btn btn-secundario ak-encerrar', onclick: voltar }, [UI.icone('voltar'), 'Encerrar']),
      el('div', { class: 'ak-onde' }, [el('strong', { text: est.titulo || 'Revisão' }), el('small', { text: est.sub + ' · ' + Math.min(est.feitos + (est.pos < est.fila.length ? 1 : 0), est.fila.length) + ' de ' + est.fila.length + ' cards' })]),
      el('span', { class: 'ak-relogio' + (t.feito ? ' feito' : ''), id: 'ak-relogio' }, [UI.icone('relogio'), el('span', { text: t.texto })])
    ]));
    tela.appendChild(el('div', { class: 'ak-progresso' }, el('i', { style: { width: pct + '%' } })));
    var id = est.fila[est.pos];
    if (!est.fila.length) tela.appendChild(fimVazio());
    else if (id == null) tela.appendChild(fimFila());
    else tela.appendChild(cartao(AnkiDados.nota(id)));
    var avisoFim = el('div', { class: 'ak-aviso-fim', id: 'ak-aviso-fim', hidden: !(est.modo === 'meta' && t.feito) }, [UI.icone('check'),
      el('div', null, [el('strong', { text: 'Os 10 min de Anki acabaram.' }), el('div', { class: 'data-fraca', text: 'Termine este card e vá para as questões. O cronômetro continua contando o tempo da meta.' })]),
      el('a', { class: 'btn btn-primario', href: '#/metas', onclick: function () { est = null; pararRelogio(); } }, ['Ir para as questões', UI.icone('seta')])]);
    tela.appendChild(avisoFim);
    if (est.historico.length) tela.appendChild(el('div', { class: 'ak-desfazer' }, el('button', { type: 'button', class: 'link', onclick: desfazer,
      text: est.historico[est.historico.length - 1].tipo === 'excluir' ? '↶ Desfazer a exclusão do card (Ctrl+Z)' : '↶ Desfazer a última resposta (Ctrl+Z)' })));
    var corpo = tela.querySelector('.ak-card');
    if (corpo) { AnkiDados.resolverImagens(corpo); AnkiDados.renderizarFormulas(corpo); }
  }
  // Botão para revisar também os que já foram revisados e ainda não venceram (adianta a revisão).
  function botaoAdiantar(emDia) {
    return el('button', { type: 'button', class: 'btn btn-secundario', text: 'Revisar mesmo assim (' + emDia.n + (emDia.n === 1 ? ' card' : ' cards') + ')', onclick: function () {
      var ch = est.chave.split('/'), meta = est.modo === 'meta';
      est = definirSessao(ch[0], ch.slice(1).join('/'), true); est.sub = (meta ? 'Revisão da meta' : est.sub) + ' · adiantada';
      desenharEstudo();
    } });
  }
  function fimVazio() {
    var emDia = AnkiDados.emDiaEntre(est.ids || []);
    if (emDia.n) return el('div', { class: 'vazio' }, [el('p', { class: 'vazio-destaque', text: 'Tudo em dia por aqui.' }),
      el('p', { text: (emDia.n === 1 ? 'O único card daqui já foi revisado' : 'Os ' + emDia.n + ' cards daqui já foram revisados') + ' e ainda não venceram. O primeiro volta em ' + UI.fmtData(emDia.proxima) + '. Revisar antes da hora também conta e afasta a próxima revisão.' }),
      el('div', { class: 'vazio-acoes' }, [botaoAdiantar(emDia),
        est.modo === 'meta' ? el('a', { class: 'btn btn-primario', href: '#/metas', onclick: function () { est = null; pararRelogio(); }, text: 'Ir para as questões' }) : el('a', { class: 'btn btn-primario', href: '#/anki', text: 'Voltar para a aba Anki' })])]);
    return el('div', { class: 'vazio' }, [el('p', { class: 'vazio-destaque', text: 'Nenhum card para revisar aqui.' }),
      el('p', { text: est.modo === 'meta' || est.modo === 'blocos' ? 'Nenhum card importado está ligado a este bloco. Importe o .apkg do Gerador na aba Anki (escolhendo o bloco, ou com "Bloco NN" no nome do baralho / etiqueta Aula_NN).' : 'Tudo em dia.' }),
      el('div', { class: 'vazio-acoes' }, [el('a', { class: 'btn btn-secundario', href: '#/anki', text: 'Ir para a aba Anki' })])]);
  }
  function fimFila() {
    var n = est.notas;
    return el('div', { class: 'ak-caixa ak-fim' }, [
      UI.icone('trofeu'),
      el('h2', { text: 'Fila concluída' }),
      el('p', { text: est.feitos + (est.feitos === 1 ? ' card revisado' : ' cards revisados') + ' · Errei ' + n[1] + ' · Chute ' + n[2] + ' · Acertei ' + n[3] + ' · Muito fácil ' + n[4] }),
      el('div', { class: 'vazio-acoes' }, [
        el('button', { type: 'button', class: 'btn btn-secundario', text: 'Revisar de novo', onclick: function () { var ch = est.chave.split('/'); est = definirSessao(ch[0], ch.slice(1).join('/')); desenharEstudo(); } }),
        est.modo === 'meta' ? el('a', { class: 'btn btn-primario', href: '#/metas', text: 'Ir para as questões' }) : el('button', { type: 'button', class: 'btn btn-primario', text: 'Voltar', onclick: voltar })
      ])
    ]);
  }

  // ---------- Card ----------
  var NOMES_TIPO = { ce: 'Certo ou Errado', 'ce-antigo': 'Certo ou Errado', desc: 'Descrição → Resposta', lista: 'Lista', comp: 'Comparação', form: 'Fórmula', expl: 'Explicação', basico: 'Pergunta e resposta' };
  // Limpa o HTML do card (é do baralho do próprio usuário, mas não executa nada) e troca as imagens pelas guardadas.
  function limpo(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html || '');
    Array.prototype.forEach.call(t.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button'), function (n) { n.remove(); });
    Array.prototype.forEach.call(t.content.querySelectorAll('*'), function (n) {
      Array.prototype.slice.call(n.attributes).forEach(function (a) {
        var nome = a.name.toLowerCase();
        if (nome.indexOf('on') === 0 || ((nome === 'href' || nome === 'src') && /^\s*javascript:/i.test(a.value))) n.removeAttribute(a.name);
      });
      if (n.tagName === 'IMG') { var s = n.getAttribute('src') || ''; if (s && !/^(https?:|data:|blob:)/i.test(s)) { n.setAttribute('data-midia', s); n.removeAttribute('src'); } }
      if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
    });
    var d = document.createElement('div'); d.appendChild(t.content);
    return d.innerHTML.replace(/\[sound:[^\]]*\]/g, '');
  }
  function textoPuro(html) { var d = document.createElement('div'); d.innerHTML = String(html || ''); return (d.textContent || '').replace(/ /g, ' ').trim(); }
  function vazio(html) { return !textoPuro(html) && !/<img/i.test(String(html || '')); }

  var RE_VAR = /\[([^\[\]]*\|[^\[\]]*)\]/g;
  // [certa|errada|errada2]: 50% de sair a versão certa; na errada, cada trecho tem 50% de trocar (ao menos um troca).
  function sortearCE(raw) {
    var n = (raw.match(RE_VAR) || []).length, ok = Math.random() < 0.5, errado = [], algum = false, j;
    for (j = 0; j < n; j++) { errado[j] = !ok && Math.random() < 0.5; algum = algum || errado[j]; }
    if (!ok && n && !algum) errado[Math.floor(Math.random() * n)] = true;
    var escolhas = [], i = 0;
    var limpa = raw.replace(RE_VAR, function (_, d) { var o = d.split('|'), certa = o[0].trim(), p = errado[i] ? o[1 + Math.floor(Math.random() * (o.length - 1))].trim() : certa; escolhas.push([p, certa, errado[i++]]); return p; });
    i = 0;
    var marcada = raw.replace(RE_VAR, function () { var p = escolhas[i++]; return p[2] ? '<span class="ce-wrong">' + p[0] + '</span> <span class="ce-right">(' + p[1] + ')</span>' : '<span class="ce-right">' + p[1] + '</span>'; });
    return { limpa: limpa, marcada: marcada, certo: n ? ok : null };
  }
  function linhas(html) {
    return String(html || '').replace(/<br\s*\/?>|<\/div>|<\/p>|<\/li>|\n/gi, '\u0001').replace(/<\/?(div|p|li|ul|ol)[^>]*>/gi, '').split('\u0001')
      .map(function (s) { return s.replace(/&nbsp;/g, ' ').trim().replace(/^(\d+\s*[.)\-–]|[-•*–])\s*/, ''); })
      .filter(function (s) { return s.replace(/<[^>]*>/g, '').trim() !== '' || /<img/i.test(s); });
  }
  // Explicação: a regra do modelo "07. Explicação" (linha com # abre um bloco; sem #, "Título | texto"; sem nenhum, só o texto).
  function blocosExplicacao(html) {
    var GAP = '<div class="ex-gap"></div>', box = document.createElement('div');
    box.innerHTML = html;
    var ls = [], cur = [];
    function flush(force) { if (cur.length || force) ls.push({ n: cur }); cur = []; }
    (function walk(p) {
      Array.prototype.slice.call(p.childNodes).forEach(function (c) {
        var t = c.nodeType === 1 ? c.tagName : '';
        if (t === 'BR') flush(true);
        else if (t === 'DIV' || t === 'P') { flush(false); walk(c); flush(false); }
        else if (/^(UL|OL|TABLE|BLOCKQUOTE|PRE|HR)$/.test(t)) { flush(false); ls.push({ blk: c }); }
        else cur.push(c);
      });
    })(box);
    flush(false);
    ls.forEach(function (l) { if (l.blk) return; var d = document.createElement('div'); l.n.forEach(function (n) { d.appendChild(n.cloneNode(true)); }); l.d = d; l.txt = d.textContent.replace(/ /g, ' ').trim(); });
    var hasHash = ls.some(function (l) { return l.d && /^#+\s*\S/.test(l.txt); });
    var hasPipe = !hasHash && ls.some(function (l) { return l.d && l.txt.indexOf('|') !== -1; });
    var intro = [], blocos = [], alvo = intro;
    ls.forEach(function (l) {
      if (l.blk) { alvo.push(l.blk.outerHTML); return; }
      var d = l.d;
      if (hasHash && /^#+\s*\S/.test(l.txt)) {
        var w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT), tn;
        while ((tn = w.nextNode())) { if (tn.nodeValue.replace(/ /g, ' ').trim()) { tn.nodeValue = tn.nodeValue.replace(/^[\s ]*#+[\s ]*/, ''); break; } }
        var b = { t: d.innerHTML.trim(), b: [] }; blocos.push(b); alvo = b.b;
      } else if (hasPipe && l.txt.indexOf('|') !== -1) {
        var hh = d.innerHTML, i = hh.indexOf('|');
        var nb = { t: hh.slice(0, i).trim().replace(/^(\d+\s*[.)\-–]|[-•*–])\s+/, ''), b: [] }, resto = hh.slice(i + 1).trim();
        if (resto) nb.b.push('<div>' + resto + '</div>');
        blocos.push(nb); alvo = nb.b;
      } else alvo.push(l.txt || d.querySelector('img') ? '<div>' + d.innerHTML + '</div>' : GAP);
    });
    function limpar(a) { while (a.length && a[0] === GAP) a.shift(); while (a.length && a[a.length - 1] === GAP) a.pop(); return a.join(''); }
    return { intro: limpar(intro), blocos: blocos.map(function (b) { return { t: b.t, b: limpar(b.b) }; }) };
  }
  function variaveis(html) {
    return linhas(html).map(function (l) {
      var m = l.match(/^(.+?)\s*(?:\s=\s|:\s|\s[-–]\s|=|&nbsp;➝|➝)\s*(.+)$/);
      return m ? '<span class="ak-var"><span class="ak-sym">' + m[1].trim() + '</span><span class="ak-mean">' + m[2].trim() + '</span></span>' : '<span class="ak-var"><span class="ak-mean">' + l + '</span></span>';
    }).join('');
  }
  function bloco(titulo, html, tipo) {
    return vazio(html) && !/class="(ak-|li-|cp-|ex-)/.test(html) ? '' : '<div class="ak-just' + (tipo ? ' ' + tipo : '') + '"><div class="t">' + titulo + '</div><div class="c">' + html + '</div></div>';
  }
  function linkTec(c) {
    var u = textoPuro(c.TecLink || c.LinkTec || '');
    var m = /https?:\/\/\S+/.exec(u) || /href="(https?:[^"]+)"/.exec(c.TecLink || c.LinkTec || '');
    var url = m ? (m[1] || m[0]) : null;
    return url ? '<a class="ak-link-tec" target="_blank" rel="noopener noreferrer" href="' + url.replace(/"/g, '&quot;') + '">Ver questão no TEC ↗</a>' : '';
  }
  function enunciado(rotulo, texto, sub) { return '<div class="ak-enunciado"><span class="ak-rotulo-enun">' + rotulo + '</span>' + texto + (sub ? '<span class="ak-sub">' + sub + '</span>' : '') + '</div>'; }
  var MOSTRAR = '<div class="ak-julgar"><button type="button" class="btn btn-primario ak-mostrar" data-mostrar>Mostrar resposta</button></div><div class="ak-dica">Espaço</div>';
  var MOSTRAR_CE = '<div class="ak-julgar"><button type="button" class="btn btn-primario ak-mostrar" data-mostrar>Mostrar resposta</button></div><div class="ak-dica">Espaço · julgue de cabeça e depois confira</div>';
  function notasHtml(id, sugerida) {
    return '<div class="ak-notas">' + [[1, 'n1'], [2, 'n2'], [3, 'n3'], [4, 'n4']].map(function (x) {
      return '<button type="button" class="ak-nota ' + x[1] + (sugerida === x[0] ? ' sugerida' : '') + '" data-nota="' + x[0] + '"><b>' + AnkiDados.NOTAS[x[0]] + '<kbd>' + x[0] + '</kbd></b><span>próxima: ' + AnkiDados.textoDias(AnkiDados.previsao(id, x[0])) + '</span></button>';
    }).join('') + '</div>';
  }

  function cartao(n) {
    var c = {}, r = est.respondido, h = '', resp = '', sug = null, gabarito = null;
    Object.keys(n.campos).forEach(function (k) { c[k] = limpo(n.campos[k]); });
    var aula = (n.tags.map(function (t) { var m = /aula[_\s-]*0*(\d+)$/i.exec(t); return m ? m[1].padStart(2, '0') : null; }).filter(Boolean)[0]);
    var x = AnkiDados.indexar().daNota[n.id], bs = x ? x.blocoIds.map(Dados.bloco).filter(Boolean) : [];
    var materia = textoPuro(c.Materia || c.Titulo) || (x && x.disciplinaId && Dados.disciplina(x.disciplinaId) ? Dados.disciplina(x.disciplinaId).nome : '');
    var assunto = textoPuro(c.Assunto || c.Subtitulo);
    if (n.tipo === 'ce' || n.tipo === 'ce-antigo') {
      var s;
      if (n.tipo === 'ce') s = est.sorteio[n.id] || (est.sorteio[n.id] = sortearCE(c.Afirmativa));
      else { var st = textoPuro(c.Status).toLowerCase(); s = { limpa: c.Enunciado, marcada: c.Enunciado, certo: st.indexOf('certo') === 0 ? true : st.indexOf('errado') === 0 ? false : null }; }
      // Sem botões de julgar (versão C): julga-se de cabeça, "Mostrar resposta" revela o gabarito na cor dele
      // (cabeçalho e ícone verdes = CERTO, vermelhos = ERRADO) e as notas de baixo dizem se acertou.
      h = enunciado('Julgue a afirmativa', r ? s.marcada : s.limpa) + (r ? '' : MOSTRAR_CE);
      if (r) {
        gabarito = s.certo;
        resp = (s.certo == null ? '' : '<div class="ak-gab ' + (s.certo ? 'c' : 'e') + '"><div class="ak-gab-ic">' + (s.certo ? '✓' : '✕') + '</div><div><strong>' + (s.certo ? 'Certo' : 'Errado') +
          '</strong><span>' + (s.certo ? 'A afirmativa está correta.' : 'A afirmativa está errada.') + '</span></div></div>') +
          (n.tipo === 'ce-antigo' ? bloco('Comentário', c.Comentario) + bloco('Complemento', c.Complemento, 'compl') : bloco('Aprofundamento', c.Aprofundamento, 'compl'));
      }
    } else if (n.tipo === 'desc') {
      h = enunciado('Descrição', c.Descricao, vazio(c.Pergunta) ? 'O que é?' : c.Pergunta) + (r ? '' : MOSTRAR);
      if (r) resp = bloco('Resposta', '<div class="ak-resposta">' + c.Resposta + '</div>', 'resp') + bloco('Aprofundamento', c.Aprofundamento, 'compl');
    } else if (n.tipo === 'lista') {
      var its = linhas(c.Itens);
      h = enunciado('Liste', c.Pergunta, 'Quantos itens? <span class="ak-contador">' + its.length + '</span>') + (r ? '' : MOSTRAR);
      if (r) resp = bloco('Resposta', '<ol class="li-list">' + its.map(function (t, i) { return '<li><span class="li-n">' + (i + 1) + '</span><span class="li-t">' + t + '</span></li>'; }).join('') + '</ol>', 'resp') + bloco('Aprofundamento', c.Aprofundamento, 'compl');
    } else if (n.tipo === 'comp') {
      var troca = est.sorteio[n.id] != null ? est.sorteio[n.id] : (est.sorteio[n.id] = Math.random() < 0.5);
      var A = troca ? c.ItemB : c.ItemA, B = troca ? c.ItemA : c.ItemB, ca = troca ? 'ib' : 'ia', cb = troca ? 'ia' : 'ib';
      h = enunciado('Compare', c.Pergunta, '<b class="nome-' + ca + '">' + A + '</b><span class="cp-x">×</span><b class="nome-' + cb + '">' + B + '</b>') + (r ? '' : MOSTRAR);
      if (r) resp = bloco('Resposta', '<table class="cp-table"><thead><tr><th class="' + ca + '">' + A + '</th><th class="' + cb + '">' + B + '</th></tr></thead><tbody>' +
        linhas(c.Criterios).map(function (l) {
          var p = l.split('|').map(function (y) { return y.trim(); });
          if (p.length >= 3) p = p.slice(1);
          if (p.length === 2) { if (troca) p.reverse(); return '<tr><td class="' + ca + '">' + p[0] + '</td><td class="' + cb + '">' + p[1] + '</td></tr>'; }
          return '<tr><td colspan="2" class="cp-same">' + p[0] + '</td></tr>';
        }).join('') + '</tbody></table>', 'resp') + bloco('Aprofundamento', c.Aprofundamento, 'compl');
    } else if (n.tipo === 'form') {
      h = enunciado('Fórmula', c.Nome, 'Qual é a fórmula?') + (r ? '' : MOSTRAR);
      if (r) resp = bloco('Resposta', '<div class="ak-formula">' + String(c.Formula).replace(/<br\s*\/?>\s*$/i, '') + '</div>' + (vazio(c.Variaveis) ? '' : '<div class="ak-vars">' + variaveis(c.Variaveis) + '</div>'), 'resp') +
        bloco('Exemplo de aplicação', c.Exemplo) + bloco('Aprofundamento', c.Aprofundamento, 'compl');
    } else if (n.tipo === 'expl') {
      var bl = blocosExplicacao(c.Explicacao);
      h = enunciado('Explique', c.Pergunta, bl.blocos.length ? 'Pontos-chave: <span class="ak-contador">' + bl.blocos.length + '</span>' : '') + (r ? '' : MOSTRAR);
      if (r) resp = bloco('Explicação', (bl.intro ? '<div>' + bl.intro + '</div>' : '') + bl.blocos.map(function (b, i) {
        return '<div class="ex-blk"><div class="ex-head"><span class="ex-n">' + (i + 1) + '</span><span class="ex-t">' + b.t + '</span></div>' + (b.b ? '<div class="ex-b">' + b.b + '</div>' : '') + '</div>';
      }).join(''), 'resp') + bloco('Aprofundamento', c.Aprofundamento, 'compl');
    } else {
      var ks = Object.keys(c).filter(function (k) { return !vazio(c[k]); });
      h = enunciado('Pergunta', c[ks[0]] || '') + (r ? '' : MOSTRAR);
      if (r) resp = ks.slice(1).map(function (k, i) { return bloco(i ? k : 'Resposta', c[k], i ? '' : 'resp'); }).join('');
    }
    if (r) resp += linkTec(c) + (gabarito != null ? '<div class="ak-pergunta-notas">E você, acertou?</div>' : '') + notasHtml(n.id, sug);
    var lado = (aula ? 'Aula ' + aula + ' · ' : '') + (assunto || (bs[0] ? bs[0].nome : ''));
    var box = el('div', { class: 'ak-card' });
    var corCab = gabarito == null ? '' : gabarito ? ' c' : ' e';
    box.innerHTML = '<div class="ak-card-cab' + corCab + '"><span>' + (NOMES_TIPO[n.tipo] || n.modelo).toUpperCase() + (gabarito == null ? '' : ' · GABARITO: ' + (gabarito ? 'CERTO' : 'ERRADO')) + '</span><span class="ak-card-lado">' + escapar(lado) + '</span>' +
      '<button type="button" class="ak-excluir-card" data-excluir title="Excluir este card">' + UI.icone('lixeira').innerHTML + '</button></div>' +
      '<div class="ak-card-corpo"><div class="ak-card-assunto"><b>' + escapar(materia) + '</b>' + (assunto ? ' · ' + escapar(assunto) : '') + '</div>' + h + resp + '</div>';
    box.addEventListener('click', aoClicarCard);
    return box;
  }
  function escapar(t) { return String(t || '').replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }

  function aoClicarCard(e) {
    var j = e.target.closest('[data-julgar]'); if (j) { julgar(j.getAttribute('data-julgar')); return; }
    if (e.target.closest('[data-mostrar]')) { mostrar(); return; }
    var nb = e.target.closest('[data-nota]'); if (nb) { responder(Number(nb.getAttribute('data-nota'))); return; }
    if (e.target.closest('[data-excluir]')) confirmarExclusao();
  }
  // Exclui o card mostrado agora: sai desta fila e de todas as revisões, em todos os aparelhos (mesmo importando o
  // baralho de novo). Dá para desfazer (Ctrl+Z) ou restaurar depois em "Importações".
  function confirmarExclusao() {
    var id = est && est.fila[est.pos];
    if (id == null) return;
    UI.modal('Excluir este card?', [el('p', { text: 'Ele sai desta revisão e de todas as próximas, em todos os aparelhos, mesmo se o baralho for importado de novo. Para trazer de volta: "Desfazer" aqui ou "Restaurar" em Importações.' })], [
      { texto: 'Cancelar', classe: 'btn-secundario' },
      { texto: 'Excluir card', classe: 'btn-perigo', acao: function () { excluirAtual(); } }
    ], { icone: 'lixeira' });
  }
  function excluirAtual() {
    var id = est.fila[est.pos];
    var antes = est.fila.slice();
    AnkiDados.excluirCard(id);
    est.historico.push({ tipo: 'excluir', id: id, pos: est.pos, fila: antes, respondido: est.respondido, julgou: est.julgou });
    est.fila = est.fila.filter(function (x, i) { return i < est.pos || x !== id; });
    est.total = est.fila.length; est.respondido = false; est.julgou = null; delete est.sorteio[id];
    desenharEstudo();
    UI.aviso('Card excluído');
  }
  function julgar(v) { if (!est || est.respondido) return; est.julgou = v; est.respondido = true; desenharEstudo(); }
  function mostrar() { if (!est || est.respondido) return; est.respondido = true; desenharEstudo(); }
  function responder(nota) {
    if (!est || !est.respondido) return;
    var id = est.fila[est.pos];
    if (id == null) return;
    var anterior = AnkiDados.progresso(id);
    AnkiDados.responder(id, nota);
    est.historico.push({ id: id, anterior: anterior ? Object.assign({}, anterior) : null, pos: est.pos, nota: nota, repetiu: false });
    est.notas[nota]++;
    est.feitos++;
    // "Errei": o card volta no fim desta fila (uma vez), além de amanhã.
    if (nota === 1 && !est.repetidos[id]) { est.repetidos[id] = true; est.fila.push(id); est.total = est.fila.length; est.historico[est.historico.length - 1].repetiu = true; }
    est.pos++; est.respondido = false; est.julgou = null; delete est.sorteio[id];
    desenharEstudo();
    window.scrollTo(0, 0);
  }
  function desfazer() {
    if (!est || !est.historico.length) return;
    var h = est.historico.pop();
    if (h.tipo === 'excluir') {
      AnkiDados.restaurarCard(h.id);
      est.fila = h.fila; est.total = est.fila.length; est.pos = h.pos; est.respondido = false; est.julgou = null;
      desenharEstudo(); UI.aviso('Card restaurado');
      return;
    }
    AnkiDados.desfazer(h.id, h.anterior);
    est.notas[h.nota]--; est.feitos--;
    if (h.repetiu) { est.fila.pop(); delete est.repetidos[h.id]; est.total = est.fila.length; }
    est.pos = h.pos; est.respondido = false; est.julgou = null;
    desenharEstudo();
  }
  document.addEventListener('keydown', function (e) {
    if (!est || !document.getElementById('ak-estudo') || document.querySelector('.modal-fundo')) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
    var k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); desfazer(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var n = est.fila[est.pos] != null ? AnkiDados.nota(est.fila[est.pos]) : null;
    if (!n) return;
    if (!est.respondido) {
      var ce = n.tipo === 'ce' || n.tipo === 'ce-antigo';
      if (ce && k === 'c' && document.querySelector('[data-julgar]')) { e.preventDefault(); julgar('certo'); }
      else if (ce && k === 'e' && document.querySelector('[data-julgar]')) { e.preventDefault(); julgar('errado'); }
      else if (k === ' ' || k === 'enter') { e.preventDefault(); mostrar(); }
    } else if (/^[1-4]$/.test(k)) { e.preventDefault(); responder(Number(k)); }
    else if (k === ' ' || k === 'enter') {
      var s = document.querySelector('.ak-nota.sugerida'); e.preventDefault();
      responder(s ? Number(s.getAttribute('data-nota')) : 3);
    }
  });
  // Saiu da tela de estudo (por qualquer caminho): ao voltar, a fila é montada de novo.
  window.addEventListener('hashchange', function () { if (location.hash.indexOf('#/anki/estudar') !== 0) { est = null; pararRelogio(); } });
  // Mudanças vindas da nuvem ou de outra aba: só redesenha a página inicial (a tela de estudo segue a fila montada).
  AnkiDados.aoMudar(function () { if (location.hash === '#/anki' || location.hash === '#/anki/') App.atualizar(); });

  return { render: render, importarArquivos: importarArquivos };
})();
