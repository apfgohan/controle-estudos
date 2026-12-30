// Previsão de conclusão do edital: quando toda a teoria estará feita e todas as matérias só no Modo Revisão.
// Nada é gravado: o cálculo sai dos estudos lançados, do plano de cada matéria e do ciclo.
var Previsao = (function () {
  var JANELA_DIAS = 28;    // etapas concluídas por semana (informativo)
  var JANELA_RITMO = 84;   // horas por semana usadas na data: 12 semanas, para uma pausa curta não distorcer
  var MIN_TOPICOS = 5, MIN_QUESTOES = 100;   // abaixo disso, a matéria usa a média geral
  var FAVORITAS_PADRAO = 20;                 // questões por rodada, enquanto nenhuma foi lançada
  var HORAS_TOPICO_PADRAO = 1.25, QUESTOES_HORA_PADRAO = 24, ERRO_PADRAO = 0.25, BATERIA_PADRAO = 30;
  var LIMITE_PASSOS = 500000;

  // Tempo, tópicos e questões lançados: de uma matéria ou (sem id) de todas.
  function medidas(disciplinaId) {
    var m = { segTeoria: 0, segQuestoes: 0, questoes: 0, erros: 0, topicos: 0 };
    Dados.db.sessoes.forEach(function (s) {
      if (s.tipo === 'anki' || (disciplinaId && s.disciplinaId !== disciplinaId)) return;
      if (s.tipo === 'teoria') { m.segTeoria += s.segundos || 0; return; }
      m.segQuestoes += s.segundos || 0;
      (s.cadernos || []).forEach(function (l) {
        m.questoes += (Number(l.acertos) || 0) + (Number(l.erros) || 0);
        m.erros += Number(l.erros) || 0;
      });
    });
    Dados.topicosHistoricos(disciplinaId).concat(Dados.aulasHistoricas(disciplinaId)).forEach(function (t) { if (t.concluido) m.topicos++; });
    return m;
  }

  function mediasGerais() {
    var g = medidas();
    var partes = [];
    Dados.disciplinas().forEach(function (d) { partes = partes.concat(bateriasDaMateria(d.id)); });
    return {
      horasTopico: g.topicos && g.segTeoria ? g.segTeoria / 3600 / g.topicos : HORAS_TOPICO_PADRAO,
      questoesHora: g.questoes && g.segQuestoes ? g.questoes / (g.segQuestoes / 3600) : QUESTOES_HORA_PADRAO,
      taxaErro: g.questoes ? g.erros / g.questoes : ERRO_PADRAO,
      bateria: partes.length ? media(partes) : BATERIA_PADRAO
    };
  }

  function media(lista) { return lista.reduce(function (s, n) { return s + n; }, 0) / lista.length; }

  // Tamanhos das baterias dos cadernos de teoria com total informado.
  function bateriasDaMateria(disciplinaId) {
    var pt = Dados.pastaTeoria(disciplinaId), partes = [];
    if (!pt) return partes;
    Dados.cadernosDe(pt.id).forEach(function (c) {
      Dados.divisaoBaterias(c, Dados.numBaterias(disciplinaId)).forEach(function (q) { if (q > 0) partes.push(q); });
    });
    return partes;
  }

  // Tamanho médio de uma rodada de favoritadas de dúvida, pelos totais já informados.
  function mediaRodadas(disciplinaId) {
    var totais = {};
    Dados.db.sessoes.forEach(function (s) {
      if (s.disciplinaId !== disciplinaId) return;
      (s.cadernos || []).forEach(function (l) {
        var c = l.rodada && l.totalRodada ? Dados.caderno(l.cadernoId) : null;
        if (c && c.grupo === Dados.GRUPO_FAVORITAS_LEITURA) totais[l.cadernoId + '|' + l.rodada] = l.totalRodada;
      });
    });
    var lista = Object.keys(totais).map(function (k) { return totais[k]; });
    return lista.length ? media(lista) : FAVORITAS_PADRAO;
  }

  function questoesDoBloco(bloco, bateriaMedia, nb) {
    var c = Dados.cadernoDoBloco(bloco.id);
    var partes = c ? Dados.divisaoBaterias(c, nb).filter(function (q) { return q > 0; }) : [];
    return partes.length ? partes.reduce(function (s, n) { return s + n; }, 0) : bateriaMedia * nb;
  }

  // Horas que ainda faltam para a matéria passar a rodar só no Modo Revisão.
  function horasRestantes(d, gerais) {
    var m = Dados.modoDeEstudo(d.id), plano = m.plano, propria = medidas(d.id);
    var horasTopico = propria.topicos >= MIN_TOPICOS && propria.segTeoria ? propria.segTeoria / 3600 / propria.topicos : gerais.horasTopico;
    var propriaQ = propria.questoes >= MIN_QUESTOES && propria.segQuestoes;
    var questoesHora = propriaQ ? propria.questoes / (propria.segQuestoes / 3600) : gerais.questoesHora;
    var taxaErro = propriaQ ? propria.erros / propria.questoes : gerais.taxaErro;
    var partes = bateriasDaMateria(d.id);
    var bateriaMedia = partes.length ? media(partes) : gerais.bateria;
    var rodada = mediaRodadas(d.id);
    var horas = 0, totalQ = 0, etapas = etapasVazias(), novasDoBloco = {}; // novasDoBloco: questões do PDF ainda não feitas, por bloco
    var ppm = Dados.paginasPorMeta(), horasMeta = ppm ? horasPorMetaTeoria(d.id, horasTopico) : 0;

    plano.pendentes.forEach(function (it) {
      if (it.tipo === 'teoria') {
        // Cada aula que falta é uma etapa; bloco ainda sem aulas é estimado pelo que faltava nos tópicos antigos.
        var h = it.bloco.herancaTeoria;
        // Com páginas por meta (Configurações): o tempo vem das metas que faltam (pedaço de PDF ou outra aula), cada uma
        // custando uma meta média de teoria; a etapa mostrada continua sendo a aula.
        if (ppm && it.aulas.length) {
          var nm = Dados.metasDaTeoria(it.aulas).length;
          etapas.teoria += it.aulas.filter(function (a) { return !a.concluido; }).length;
          horas += nm * horasMeta;
          return;
        }
        var faltam = it.aulas.length ? it.aulas.filter(function (a) { return !a.concluido; }).length : h ? h.qtd - h.feitos : 0;
        etapas.teoria += faltam;
        horas += faltam * horasTopico;
        return;
      }
      if (m.modo === 'revisao') return; // em Revisão, só a teoria que falta conta
      etapas[it.tipo]++;
      var questoes;
      if (it.tipo === 'bateria') {
        questoes = it.bateria && it.bateria.qtd ? it.bateria.qtd - it.bateria.feitas : bateriaMedia;
      } else if (it.tipo === 'anotacoes') {
        questoes = rodada; // sem total conhecido: como uma rodada de favoritadas
      } else if (it.tipo === 'pdf') {
        // Questões do PDF: sem total conhecido, o máximo da meta (20); ímpares/pares, meia bateria. Erradas: as que já errou e
        // a parte que deve errar nas questões do bloco que ainda faltam.
        questoes = it.prog || it.parte === 'erradas' || it.parte === 'bateria' || it.parte === 'revisao' ? Math.max(0, it.qtd - it.feitas) : it.parte === 'aula' ? Dados.QUESTOES_META_PDF : it.parte === 'todas' ? bateriaMedia : bateriaMedia / 2;
        if (it.parte === 'erradas') questoes += (novasDoBloco[it.bloco.id] || 0) * taxaErro;
        else if (it.parte !== 'bateria' && it.parte !== 'revisao') novasDoBloco[it.bloco.id] = (novasDoBloco[it.bloco.id] || 0) + questoes;
      } else if (it.tipo === 'favoritas') {
        questoes = it.qtd ? it.qtd - it.feitas : rodada;
      } else if (it.qtd) {
        questoes = it.qtd - it.feitas;
      } else {
        questoes = it.par.blocos.reduce(function (s, b) { return s + questoesDoBloco(b, bateriaMedia, plano.numBaterias); }, 0) * taxaErro;
      }
      horas += Math.max(0, questoes) / questoesHora; totalQ += Math.max(0, questoes);
    });
    // O que já foi concluído: aulas de teoria (bloco sem aulas: a herança dos tópicos antigos) e etapas de questões.
    var feitas = etapasVazias();
    if (!d.ehGrupo) Dados.blocosDe(d.id).forEach(function (b) {
      var as = Dados.aulasDe(b.id);
      feitas.teoria += as.length ? as.filter(function (a) { return a.concluido; }).length : b.herancaTeoria ? b.herancaTeoria.feitos : 0;
    });
    plano.itens.forEach(function (it) { if (it.concluido && it.tipo !== 'teoria') feitas[it.tipo]++; });
    return { horas: horas, questoes: Math.round(totalQ), modo: m.modo, etapas: etapas, feitas: feitas };
  }

  // Troca da origem das questões (Teoria): o que falta em cada matéria com os cadernos do TEC e com as questões do PDF.
  function compararQuestoes(ids) {
    var gerais = mediasGerais();
    return ids.map(function (id) {
      function ver(valor) { return Dados.comOrigemQuestoes(id, valor, function (d) { var r = horasRestantes(d, gerais); r.blocosTec = (d.blocosTec || []).length; return r; }); }
      return { d: Dados.disciplina(id), blocos: Dados.blocosDe(id).length, tec: ver('tec'), pdf: ver('pdf') };
    });
  }

  // Tempo de uma meta de teoria: minutos por página (sessões com páginas lançadas) × páginas por meta. Usa a matéria
  // com 5 ou mais sessões assim; senão, todas. Sem páginas lançadas: duração média de uma sessão de teoria.
  function horasPorMetaTeoria(disciplinaId, padrao) {
    var ppm = Dados.paginasPorMeta();
    function porPagina(filtro) {
      var seg = 0, pag = 0, n = 0;
      Dados.db.sessoes.forEach(function (s) {
        if (s.tipo !== 'teoria' || !(s.segundos > 0) || !s.paginas || !filtro(s)) return;
        var p = 0;
        for (var k in s.paginas) p += Number(s.paginas[k]) || 0;
        if (p > 0) { seg += s.segundos; pag += p; n++; }
      });
      return { h: pag ? seg / pag / 3600 : 0, n: n };
    }
    if (ppm) {
      var pp = porPagina(function (s) { return s.disciplinaId === disciplinaId; });
      if (pp.n >= MIN_TOPICOS) return pp.h * ppm;
      var pg = porPagina(function () { return true; });
      if (pg.n) return pg.h * ppm;
    }
    return duracaoMediaTeoria(disciplinaId, padrao);
  }

  function duracaoMediaTeoria(disciplinaId, padrao) {
    function media(filtro) {
      var seg = 0, n = 0;
      Dados.db.sessoes.forEach(function (s) { if (s.tipo === 'teoria' && (s.segundos || 0) > 0 && filtro(s)) { seg += s.segundos; n++; } });
      return { h: n ? seg / n / 3600 : 0, n: n };
    }
    var p = media(function (s) { return s.disciplinaId === disciplinaId; });
    if (p.n >= MIN_TOPICOS) return p.h;
    var g = media(function () { return true; });
    return g.n ? g.h : padrao;
  }

  function etapasVazias() { return { teoria: 0, bateria: 0, favoritas: 0, erros: 0, pdf: 0, anotacoes: 0 }; }
  function somaEtapas(e) { return e.teoria + e.bateria + e.favoritas + e.erros + (e.pdf || 0) + (e.anotacoes || 0); }

  // Devolve a função que diz em que data uma etapa concluída do Modo Leitura ficou pronta (null = não dá para saber).
  function datasDasEtapas() {
    var acum = {};
    Dados.db.sessoes.slice().sort(function (a, b) {
      return a.data === b.data ? (a.criadoEm || 0) - (b.criadoEm || 0) : (a.data < b.data ? -1 : 1);
    }).forEach(function (s) {
      (s.cadernos || []).forEach(function (l) {
        if (!l.cadernoId) return;
        var lista = acum[l.cadernoId] || (acum[l.cadernoId] = []);
        var antes = lista.length ? lista[lista.length - 1].total : 0;
        lista.push({ data: s.data, total: antes + (Number(l.acertos) || 0) + (Number(l.erros) || 0) });
      });
    });
    // Data em que as questões lançadas no caderno alcançaram a quantidade pedida.
    function dataAlcancou(cadernoId, quantidade) {
      var lista = acum[cadernoId] || [];
      for (var i = 0; i < lista.length; i++) if (lista[i].total >= quantidade) return lista[i].data;
      return null;
    }
    return function (it) {
      if (it.tipo === 'teoria') return (it.aulas || []).reduce(function (m, a) { return a.dataConclusao && (!m || a.dataConclusao > m) ? a.dataConclusao : m; }, null);
      if (it.tipo === 'bateria') return it.caderno && it.bateria ? dataAlcancou(it.caderno.id, it.bateria.ate) : null;
      if (it.tipo === 'erros') return it.caderno ? dataAlcancou(it.caderno.id, it.qtd) : null;
      if (it.tipo === 'pdf' || it.tipo === 'anotacoes') return it.ultimo;
      return it.rodada && !it.rodada.vazia ? it.rodada.ultimo : null; // rodada marcada como "sem questões" não foi estudo
    };
  }

  // Etapas do Modo Leitura concluídas desde a data "de", pela data em que cada uma ficou pronta.
  function etapasConcluidasDesde(de) {
    var contagem = etapasVazias(), dataDe = datasDasEtapas();
    Dados.disciplinas().forEach(function (d) {
      Dados.topicosHistoricos(d.id).concat(Dados.aulasHistoricas(d.id)).forEach(function (t) {
        if (t.concluido && t.dataConclusao && t.dataConclusao >= de) contagem.teoria++;
      });
      Dados.planoTeoria(d.id).itens.forEach(function (it) {
        if (!it.concluido || it.tipo === 'teoria') return;
        var data = dataDe(it);
        if (data && data >= de) contagem[it.tipo]++;
      });
    });
    return contagem;
  }

  // Ritmo real: horas por semana e tempo médio de cada posição do ciclo (cerca de uma sessão), nos últimos "dias".
  // Com menos histórico que isso, conta desde a primeira sessão; dias de pausa (patente) não entram na divisão.
  function ritmo(dias) {
    var hoje = UI.hoje(), de = UI.somarDias(hoje, -(dias - 1)), seg = 0, n = 0, primeira = null;
    Dados.db.sessoes.forEach(function (s) {
      if (s.tipo === 'anki') return; // o Anki não avança o edital
      if (!primeira || s.data < primeira) primeira = s.data;
      if (s.data < de) return;
      seg += s.segundos || 0;
      n++;
    });
    if (primeira && primeira > de) de = primeira;
    var total = UI.diasEntre(de, hoje) + 1;
    (Dados.db.pausas || []).forEach(function (p) {
      var a = p.inicio > de ? p.inicio : de, b = p.fim < hoje ? p.fim : hoje;
      if (a <= b) total -= UI.diasEntre(a, b) + 1;
    });
    total = Math.max(7, total); // menos de uma semana não dá média confiável
    return { horasSemana: seg / 3600 / (total / 7), horasPosicao: n ? seg / 3600 / n : 0 };
  }

  // Repete o ciclo a partir da posição atual, descontando o tempo de cada posição da matéria dela. Regras do ciclo:
  //  - matéria em Revisão ocupa no máximo 1 vaga; em Leitura, 2;
  //  - ao terminar o Modo Leitura, a matéria continua no ciclo, com 1 vaga, e entra a próxima matéria de fora (na ordem das matérias);
  //  - a que entra fica com a vaga liberada (ou uma no fim) e ganha a 2ª a meio ciclo de distância;
  //  - matéria que depende de outra só entra depois que a outra termina (até lá, passa a seguinte da fila);
  //  - matérias do mesmo grupo que terminaram dividem uma vaga só de Revisão.
  // Sem ciclo montado, não há tempo em Revisão: as horas são divididas entre as matérias que faltam.
  function simular(materias, horasPosicao) {
    var resto = {}, fim = {}, visitas = []; // visitas: { id, em: horas até começar, usado: horas de estudo da matéria }
    materias.forEach(function (x) { resto[x.d.id] = x.horas; });
    var c = Dados.db.ciclo, semCiclo = !c.itens.length;
    var posicoes = c.itens.map(function (it) { return it.disciplinaId; }).filter(function (id) { return resto[id] !== undefined; });
    var fila = materias.filter(function (x) { return x.horas > 0 && posicoes.indexOf(x.d.id) < 0; }).map(function (x) { return x.d.id; });
    fila = Dados.ordemImportancia(fila); // a mesma ordem em que o ciclo chama as matérias de fora
    var espera = {}, faltam = 0; // espera: { matéria: a que precisa terminar antes }; faltam: vagas de teoria ainda sem matéria
    fila.forEach(function (id) { var b = Dados.bloqueio(id); if (b && resto[b.id] > 0) espera[id] = b.id; });
    // Tira da fila a primeira matéria que já pode começar (null = nenhuma).
    function proximaLivre() {
      for (var k = 0; k < fila.length; k++) if (!espera[fila[k]] || !(resto[espera[fila[k]]] > 0)) return fila.splice(k, 1)[0];
      return null;
    }
    if (semCiclo) for (var livre = proximaLivre(); livre; livre = proximaLivre()) posicoes.push(livre);
    if (!posicoes.length && !fila.length) return { horas: 0, fim: fim, visitas: visitas };
    var i = semCiclo || !posicoes.length ? 0 : Math.max(0, c.posicaoAtual) % posicoes.length, tempo = 0;

    // Refaz a lista mantendo só a 1ª vaga da matéria; as demais passam para a nova (se houver) ou somem.
    function umaVaga(id, nova) {
      var novo = [], viu = false, novoI = 0, entrou = false;
      posicoes.forEach(function (x, k) {
        if (x !== id) novo.push(x);
        else if (!viu) { viu = true; novo.push(x); }
        else if (nova && !entrou) { novo.push(nova); entrou = true; }
        if (k === i) novoI = Math.max(0, novo.length - 1);
      });
      if (nova && !entrou) novo.push(nova);
      posicoes = novo;
      i = novoI;
    }
    // Regra do ciclo: matéria em Leitura tem 2 vagas. A que entra ganha a 2ª a meio ciclo da 1ª.
    function segundaVaga(idNova) {
      var k = posicoes.indexOf(idNova);
      if (k < 0 || posicoes.lastIndexOf(idNova) !== k) return;
      var onde = (k + Math.ceil((posicoes.length + 1) / 2)) % (posicoes.length + 1);
      posicoes.splice(onde, 0, idNova);
      if (onde <= i) i++;
    }
    // Terminou e o grupo dela já tem vaga de Revisão: as duas passam a dividir a mesma.
    function juntarAoGrupo(id) {
      var g = (Dados.disciplina(id) || {}).grupoId;
      if (!g || !posicoes.some(function (x) { return x === g || (x !== id && resto[x] <= 0 && (Dados.disciplina(x) || {}).grupoId === g); })) return;
      var k = posicoes.indexOf(id);
      if (k < 0) return;
      posicoes.splice(k, 1);
      if (k <= i) i--;
    }
    // Matérias que já estão em Revisão começam com 1 vaga só.
    materias.forEach(function (x) { if (x.horas <= 0) umaVaga(x.d.id, null); });
    i = posicoes.length ? i % posicoes.length : 0;

    function ativa() { return posicoes.some(function (id) { return resto[id] > 0; }); }

    for (var passo = 0; passo < LIMITE_PASSOS; passo++) {
      if (!ativa()) {
        if (!fila.length) break;
        var entra = proximaLivre() || fila.shift();
        posicoes.push(entra); // ciclo só com Revisão: a próxima matéria de fora entra
        i = posicoes.length - 1;
        segundaVaga(entra);
      }
      var id = posicoes[i];
      if (resto[id] > 0) {
        var usado = Math.min(horasPosicao, resto[id]);
        visitas.push({ id: id, em: tempo, usado: usado });
        tempo += usado;
        resto[id] -= usado;
        if (resto[id] <= 1e-9) {
          resto[id] = 0;
          fim[id] = tempo;
          if (semCiclo) {
            posicoes.splice(i, 1);
            i--;
            for (var l = proximaLivre(); l; l = proximaLivre()) posicoes.push(l);
            if (!posicoes.length) break;
          } else {
            var nova = proximaLivre();
            umaVaga(id, nova);
            if (nova) segundaVaga(nova); else if (fila.length) faltam++;
            // Vagas que ficaram sem matéria porque todas da fila esperavam outra terminar.
            while (nova && faltam > 0 && (nova = proximaLivre())) { posicoes.push(nova); segundaVaga(nova); faltam--; }
            juntarAoGrupo(id);
          }
        }
      } else {
        tempo += horasPosicao; // posição de Revisão: o tempo passa, mas o edital não avança
      }
      i = (i + 1) % posicoes.length;
    }
    return { horas: tempo, fim: fim, visitas: visitas };
  }

  function dataEm(horas, horasSemana) {
    return UI.somarDias(UI.hoje(), Math.ceil(horas / horasSemana * 7));
  }

  function calcular() {
    var gerais = mediasGerais();
    var materias = Dados.disciplinas().map(function (d) {
      var r = horasRestantes(d, gerais);
      return { d: d, horas: r.horas, modo: r.modo, etapas: r.etapas, feitas: r.feitas, restantes: somaEtapas(r.etapas), concluidas: somaEtapas(r.feitas), data: null };
    });
    var pendentes = materias.filter(function (x) { return x.horas > 0; });
    var r = {
      materias: materias,
      total: materias.filter(function (x) { return !x.d.ehGrupo; }).length,
      emRevisao: materias.filter(function (x) { return x.modo === 'revisao' && !x.d.ehGrupo; }).length,
      horasRestantes: pendentes.reduce(function (s, x) { return s + x.horas; }, 0),
      vazio: !materias.length,
      concluido: !!materias.length && !pendentes.length,
      medias: gerais, data: null, semRitmo: false
    };
    r.etapas = etapasVazias();
    r.etapasFeitas = etapasVazias();
    materias.forEach(function (x) {
      for (var k in r.etapas) { r.etapas[k] += x.etapas[k]; r.etapasFeitas[k] += x.feitas[k]; }
    });
    r.etapasRestantes = somaEtapas(r.etapas);
    r.etapasConcluidas = somaEtapas(r.etapasFeitas);
    var semanas = JANELA_DIAS / 7;
    var feitas = etapasConcluidasDesde(UI.somarDias(UI.hoje(), -(JANELA_DIAS - 1)));
    r.etapasPorSemana = etapasVazias();
    for (var k in feitas) r.etapasPorSemana[k] = feitas[k] / semanas;
    r.mediaEtapasSemana = somaEtapas(feitas) / semanas;
    var ri = ritmo(JANELA_RITMO);
    r.horasSemana = ri.horasSemana;
    r.horasSemanaRecente = ritmo(JANELA_DIAS).horasSemana;
    r.ritmoRecenteBaixo = ri.horasSemana > 0 && r.horasSemanaRecente < ri.horasSemana * 0.5;
    // Meta de horas da semana (Dashboard): a mesma simulação, como se a meta fosse cumprida toda semana.
    r.metaHoras = Number((Dados.db.metas || {}).horas) || 0;
    r.dataMeta = null;
    if (r.vazio || r.concluido) return r;
    if (!ri.horasSemana) r.semRitmo = true;
    if (!ri.horasSemana && !r.metaHoras) return r;
    var sim = simular(materias, ri.horasPosicao || HORAS_TOPICO_PADRAO);
    r.visitas = sim.visitas;
    if (r.metaHoras) r.dataMeta = dataEm(sim.horas, r.metaHoras);
    materias.forEach(function (x) {
      if (sim.fim[x.d.id] === undefined) return;
      if (ri.horasSemana) x.data = dataEm(sim.fim[x.d.id], ri.horasSemana);
      if (r.metaHoras) x.dataMeta = dataEm(sim.fim[x.d.id], r.metaHoras);
    });
    if (ri.horasSemana) r.data = dataEm(sim.horas, ri.horasSemana);
    return r;
  }

  // Mapa das metas (Dashboard): todas as metas do Modo Leitura, com a data em que foram feitas ou a prevista. As que
  // faltam seguem a ordem do ciclo simulado; as horas de cada matéria são divididas por igual entre as metas dela.
  // Matéria em Revisão: as metas que ficaram para trás não contam (não serão feitas).
  function mapa() {
    var r = calcular(), hs = r.horasSemana || r.metaHoras, dataDe = datasDasEtapas(), todas = [], porMateria = {};
    (r.visitas || []).forEach(function (v) { (porMateria[v.id] = porMateria[v.id] || []).push(v); });
    var hoje = UI.hoje(), de7 = UI.somarDias(hoje, -6), de14 = UI.somarDias(hoje, -13); // últimos 7 dias, contando hoje, e os 7 antes deles
    var c = Dados.db.ciclo, vez = c.itens.length ? (c.itens[c.posicaoAtual % c.itens.length] || {}).disciplinaId : null;
    var materias = r.materias.filter(function (x) { return !x.d.ehGrupo; }).map(function (x) {
      var vs = porMateria[x.d.id] || [], ant = null;
      var itens = Dados.planoTeoria(x.d.id).itens.filter(function (it) { return it.concluido || x.modo !== 'revisao'; });
      var faltam = itens.filter(function (it) { return !it.concluido; }).length, porMeta = x.horas / (faltam || 1), k = 0;
      // Horas do ciclo até a matéria acumular "h" horas de estudo.
      function quando(h) {
        for (var i = 0, soma = 0; i < vs.length; i++) { if (h <= soma + vs[i].usado + 1e-6) return vs[i].em + Math.max(0, h - soma); soma += vs[i].usado; }
        return null;
      }
      var metas = itens.map(function (it, i) {
        var m = { d: x.d, it: it, ok: !!it.concluido, em: null, ordem: i, inicio: Infinity, agora: false, recente: false, anterior: false };
        if (m.ok) {
          var feita = dataDe(it); // sem data própria, usa a da meta anterior só para a ordem
          m.recente = !!feita && feita >= de7 && feita <= hoje;
          m.anterior = !!feita && feita >= de14 && feita < de7;
          m.em = feita || ant; ant = m.em;
          return m;
        }
        m.agora = !k && x.d.id === vez;
        var ini = quando(k * porMeta + 1e-4), fim = quando((k + 1) * porMeta);
        k++;
        if (ini != null) m.inicio = ini;
        if (fim != null && hs) m.em = dataEm(fim, hs);
        return m;
      });
      todas = todas.concat(metas);
      return { d: x.d, metas: metas, data: x.data, dataMeta: x.dataMeta };
    }).filter(function (x) { return x.metas.length; });
    todas.forEach(function (m, i) { m.n = i; });
    todas.sort(function (a, b) {
      if (a.ok !== b.ok) return a.ok ? -1 : 1;
      if (a.ok) return (a.em || '') < (b.em || '') ? -1 : (a.em || '') > (b.em || '') ? 1 : a.n - b.n;
      if (a.agora !== b.agora) return a.agora ? -1 : 1;
      return a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : a.n - b.n;
    });
    return { metas: todas, materias: materias, previsao: r };
  }

  function fmtMes(iso) {
    return new Date(iso + 'T00:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(' de ', '/');
  }

  return { calcular: calcular, compararQuestoes: compararQuestoes, mapa: mapa, fmtMes: fmtMes, JANELA_DIAS: JANELA_DIAS, JANELA_RITMO: JANELA_RITMO };
})();
