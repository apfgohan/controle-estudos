// Camada de dados: tudo que o programa guarda passa por aqui.
// Os dados ficam no localStorage do navegador; use a aba Backup para exportar/importar.
var Dados = (function () {
  var CHAVE = 'controle-estudos';
  var VERSAO = 1;

  function vazio() {
    return {
      versao: VERSAO,
      disciplinas: [],   // { id, nome, cor, peso, ordem }
      // materiais = as aulas do bloco (o que se estuda e marca como concluído): { id, tipo, nome, curso, link, concluido, dataConclusao, herdado }
      blocos: [],        // { id, disciplinaId, nome, ordem, relevancia, materiais: [...], herancaTeoria }
      // tec: { chave, codigo } quando o tópico é um assunto da incidência do TEC; arquivado: tópico antigo (fora da tela,
      // mas no Histórico e no XP); herdado: concluído por herança do bloco (não rende XP).
      topicos: [],       // { id, blocoId, nome, tec, ordem, concluido, dataConclusao, revisaoAgendada, ultimaRevisao, arquivado, herdado }
      pastas: [],        // { id, disciplinaId, nome, ordem }
      cadernos: [],      // { id, pastaId, nome, assunto, link, prioridade, totalQuestoes, ordem }
      sessoes: [],       // { id, data, disciplinaId, segundos, tipo, topicoIds, aulaIds, cadernos:[{cadernoId,acertos,erros}], anotacao, criadoEm }
      ciclo: { itens: [], posicaoAtual: 0, voltas: 0 },
      // Histórico importado do TecConcursos: usado SÓ na aba Estatísticas (não entra em sessões nem cadernos).
      importacoes: [],   // { id, inicio, fim, nomeArquivo, importadoEm, disciplinas: [{ disciplinaId, nomePlanilha, feitas, acertos, erros, topicos: [{ codigo, nome, caminho, feitas, acertos, erros }] }] }
      apelidos: {},      // nome da disciplina na planilha (normalizado) -> disciplinaId ou 'ignorar'
      // Incidência dos assuntos nas provas (planilha do TEC), uma por disciplina e banca.
      incidencias: [],   // { id, disciplinaId, banca, nomeArquivo, importadoEm, total, assuntos: [{ chave, codigo, nome, caminho, qtd }] }
      migracoes: { tec1: true, tec2: true, ordemMaterias: true },
      // Pontos fracos (das Estatísticas) marcados como revistos numa sessão de Revisão.
      // 'disciplinaId|chaveDoAssunto' -> { data, ate } ; 'ate' = fim da última planilha quando foi marcado.
      revistos: {},
      // Meta de pontos fracos do Modo Revisão: os 3 assuntos escolhidos quando a etapa começa, até serem concluídos.
      // disciplinaId -> { rodada, assuntos: [{ chave, nome, codigo, caminho }] }
      metaFracos: {},
      // Perfil mostrado no Dashboard: só nome e foto (caminho do arquivo ou imagem enviada, em data URL).
      perfil: { nome: 'APF Gohan - Rumo ao fisco!', foto: 'img/perfil.webp' },
      // Metas da semana (segunda a domingo) no Dashboard. 0 = sem meta.
      metas: { horas: 30, questoes: 500 },
      // Pausas programadas das patentes: { id, inicio, fim, motivo }. Nesses dias não há falta.
      pausas: [],
      // Leitura dos PDFs: páginas lidas, em média, numa meta de teoria (0 = sem estimativa por páginas).
      leitura: { paginasPorMeta: 0 },
      // Google Drive: ids das pastas do programa e a data da última cópia diária (comum a todas as fases).
      drive: {},
      // Sessões excluídas { id: quando }: ao juntar com a nuvem, não voltam (ver mesclarComRemoto).
      excluidas: {},
      // Aba Anki (cards do Gerador, comum a todas as fases): agenda de cada card, dias com revisão, matéria escolhida
      // à mão para cada baralho e as importações de .apkg (destino, Drive). Os cards em si ficam no aparelho (AnkiDados).
      anki: { cards: {}, materias: {}, dias: {}, importacoes: {}, excluidos: {} },
      // Modo Revisão: questões erradas na tarefa anterior, para refazer antes da próxima (ver "Erradas da tarefa anterior").
      refazer: { itens: {}, dispensadas: {} },
      // Questões do PDF respondidas no programa: 'aulaId|q1' -> { h, u, tent: [{ t, e, r, ok, s }] }. h = impressão digital do
      // texto da questão; e = etapa ('aula', 'erradas' ou a chave da bateria); s = segundos.
      respostasPdf: {},
      // Baterias sorteadas: chave da etapa -> { em, ids: ['aulaId|q1'] }.
      bateriasPdf: {},
      // Fase de estudo: 'pre' (Pré-Edital) ou o id de um concurso (Pós-Edital). Cada fase é um espaço separado
      // (matérias, cadernos, estudos…): o ativo fica no topo destes dados e os outros em `espacos`.
      fases: { atual: 'pre', concursos: [] }, // concursos: { id, nome, esfera, banca, bancaOutra, dataProva, criadoEm }
      espacos: {}
    };
  }

  // ---------- Fases (Pré-Edital / Pós-Edital) ----------
  // Campos que pertencem a cada espaço; o resto (perfil, pausas, metas da semana, patente) é comum a todas as fases.
  var CAMPOS_ESPACO = ['disciplinas', 'blocos', 'topicos', 'pastas', 'cadernos', 'sessoes', 'ciclo', 'importacoes', 'apelidos', 'incidencias', 'revistos', 'metaFracos'];
  var LISTAS_ESPACO = ['disciplinas', 'blocos', 'topicos', 'pastas', 'cadernos', 'sessoes', 'importacoes', 'incidencias'];
  var ESFERAS = [['federal', 'Federal'], ['estadual', 'Estadual'], ['municipal', 'Municipal']];
  var BANCAS_EDITAL = [['cebraspe', 'Cebraspe'], ['fcc', 'FCC'], ['fgv', 'FGV'], ['outra', 'Outra']];

  function espacoVazio() {
    var v = vazio(), e = {};
    CAMPOS_ESPACO.forEach(function (k) { e[k] = v[k]; });
    return e;
  }
  // A nuvem descarta listas e objetos vazios: recria o que faltar num espaço guardado.
  function normalizarEspaco(e) {
    var v = espacoVazio();
    CAMPOS_ESPACO.forEach(function (k) { if (e[k] == null) e[k] = v[k]; });
    if (!Array.isArray(e.ciclo.itens)) e.ciclo.itens = [];
    e.blocos.forEach(function (b) { if (!Array.isArray(b.materiais)) b.materiais = []; });
    e.incidencias.forEach(function (i) { if (!Array.isArray(i.assuntos)) i.assuntos = []; });
    e.importacoes.forEach(function (i) { if (!Array.isArray(i.disciplinas)) i.disciplinas = []; });
    return e;
  }

  function concurso(id) { return buscar(db.fases.concursos, id); }
  function concursos() { return db.fases.concursos.slice().sort(function (a, b) { return (b.criadoEm || 0) - (a.criadoEm || 0); }); }
  function infoFase(id) {
    var c = id && id !== 'pre' ? concurso(id) : null;
    return c ? { id: c.id, tipo: 'pos', concurso: c, nome: c.nome } : { id: 'pre', tipo: 'pre', concurso: null, nome: 'Pré-Edital' };
  }
  function faseAtual() { return infoFase(db.fases.atual); }
  // Durante a visão de todas as fases, cada matéria segue as regras da fase a que pertence.
  var faseDaDisciplina = null;
  function posEdital(disciplinaId) {
    var id = faseDaDisciplina && disciplinaId && faseDaDisciplina[disciplinaId] || db.fases.atual;
    return infoFase(id).tipo === 'pos';
  }
  function posEditalDe(dados) { var f = dados.fases; return !!(f && f.atual !== 'pre' && (f.concursos || []).some(function (c) { return c.id === f.atual; })); }
  // Banca de referência da incidência e das estrelas: no Pós-Edital, a banca do edital (ou todas, se for outra banca).
  function bancaReferencia() {
    var c = faseAtual().concurso;
    return c && NOME_BANCA[c.banca] ? c.banca : 'todas';
  }
  function nomeBancaEdital(c) {
    if (!c) return '';
    if (c.banca === 'outra') return c.bancaOutra || 'Outra banca';
    var b = BANCAS_EDITAL.filter(function (x) { return x[0] === c.banca; })[0];
    return b ? b[1] : '';
  }
  // Dias até a prova (0 = hoje; negativo = já passou); null sem data.
  function diasParaProva(c) {
    c = c || faseAtual().concurso;
    if (!c || !c.dataProva) return null;
    return Math.round((new Date(c.dataProva + 'T12:00:00') - new Date(UI.hoje() + 'T12:00:00')) / 86400000);
  }

  function camposConcurso(c, campos) {
    if (campos.nome != null) c.nome = String(campos.nome).trim() || 'Concurso';
    if (campos.esfera != null) c.esfera = ESFERAS.some(function (x) { return x[0] === campos.esfera; }) ? campos.esfera : 'federal';
    if (campos.banca != null) c.banca = BANCAS_EDITAL.some(function (x) { return x[0] === campos.banca; }) ? campos.banca : 'outra';
    if (campos.bancaOutra != null) c.bancaOutra = String(campos.bancaOutra).trim();
    if (campos.dataProva !== undefined) c.dataProva = campos.dataProva || null;
  }
  function criarConcurso(campos) {
    var c = { id: novoId(), criadoEm: Date.now() };
    camposConcurso(c, Object.assign({ nome: '', esfera: 'federal', banca: 'outra', bancaOutra: '', dataProva: null }, campos));
    db.fases.concursos.push(c);
    db.espacos[c.id] = espacoVazio();
    salvar();
    return c;
  }
  function atualizarConcurso(id, campos) {
    var c = concurso(id);
    if (!c) return;
    camposConcurso(c, campos);
    if (id === db.fases.atual) garantirPastasTeoria(db);
    cacheRel = null; cacheGrupos = null;
    salvar();
  }
  // O concurso ativo não pode ser excluído (volte a outra fase antes).
  function excluirConcurso(id) {
    if (id === db.fases.atual) return false;
    var esp = db.espacos[id];
    if (esp && window.ResumosDados) (esp.disciplinas || []).forEach(function (d) { ResumosDados.apagar(d.id).catch(function (e) { console.error(e); }); });
    db.fases.concursos = db.fases.concursos.filter(function (c) { return c.id !== id; });
    delete db.espacos[id];
    if (db.fases.acessos) delete db.fases.acessos[id];
    salvar();
    return true;
  }

  // Troca o espaço ativo: guarda o atual em `espacos` e traz o escolhido para o topo.
  function trocarFase(id) {
    var novo = id === 'pre' || concurso(id) ? id : 'pre';
    if (novo === db.fases.atual) return;
    var atual = {};
    CAMPOS_ESPACO.forEach(function (k) { atual[k] = db[k]; });
    db.espacos[db.fases.atual] = atual;
    var vem = normalizarEspaco(db.espacos[novo] || espacoVazio());
    CAMPOS_ESPACO.forEach(function (k) { db[k] = vem[k]; });
    delete db.espacos[novo];
    db.fases.acessos = db.fases.acessos || {};
    db.fases.acessos[db.fases.atual] = UI.hoje();
    db.fases.atual = novo;
    garantirPastasTeoria(db);
    dispensarAnotacoesAntigas();
    cacheRel = null; cacheGrupos = null;
    salvar();
  }

  // Espaço de uma fase sem trocar (o ativo vem do topo).
  function espacoDe(id) {
    if (id === db.fases.atual) { var e = {}; CAMPOS_ESPACO.forEach(function (k) { e[k] = db[k]; }); return e; }
    return db.espacos[id] ? normalizarEspaco(db.espacos[id]) : espacoVazio();
  }
  function idsDasFases() { return ['pre'].concat(db.fases.concursos.map(function (c) { return c.id; })); }

  // Roda `fn` com as listas de todas as fases juntas no topo (os ids são únicos entre fases). Usado pela patente,
  // que é uma só, e pela visão "Tudo" do Dashboard e do Histórico. Nada é gravado enquanto isso.
  var mesclado = false;
  function comTodosOsEspacos(fn) {
    var outros = Object.keys(db.espacos).filter(function (k) { return k !== db.fases.atual && db.espacos[k]; });
    if (mesclado || !outros.length) return fn();
    var guardado = {}, mapa = {};
    LISTAS_ESPACO.forEach(function (k) { guardado[k] = db[k]; });
    db.disciplinas.forEach(function (d) { mapa[d.id] = db.fases.atual; });
    outros.forEach(function (id) {
      var e = normalizarEspaco(db.espacos[id]);
      e.disciplinas.forEach(function (d) { mapa[d.id] = id; });
      LISTAS_ESPACO.forEach(function (k) { db[k] = db[k].concat(e[k]); });
    });
    mesclado = true; faseDaDisciplina = mapa; cacheRel = null; cacheGrupos = null;
    try { return fn(); } finally {
      LISTAS_ESPACO.forEach(function (k) { db[k] = guardado[k]; });
      mesclado = false; faseDaDisciplina = null; cacheRel = null; cacheGrupos = null;
    }
  }
  function estaMesclado() { return mesclado; }
  function faseDe(disciplinaId) { return infoFase(faseDaDisciplina && faseDaDisciplina[disciplinaId] || db.fases.atual); }

  function criarPausa(campos) {
    db.pausas.push({ id: novoId(), inicio: campos.inicio, fim: campos.fim, motivo: campos.motivo || '' });
    salvar();
  }

  // Pausa ainda não iniciada é apagada; a já iniciada termina ontem (os dias passados continuam protegidos).
  function encerrarPausa(id) {
    var p = buscar(db.pausas, id);
    if (!p) return;
    var ontem = UI.somarDias(UI.hoje(), -1);
    if (p.inicio > ontem) remover('pausas', function (x) { return x.id === id; });
    else p.fim = ontem;
    salvar();
  }

  function atualizarPerfil(campos) {
    db.perfil = { nome: campos.nome, foto: campos.foto, cargo: campos.cargo || '' };
    salvar();
  }

  var migrouAgora = false;
  function normalizar(d) {
    var migrar = !(d.migracoes && d.migracoes.tec1);
    var migrar2 = !(d.migracoes && d.migracoes.tec2);
    var base = vazio();
    for (var k in base) if (d[k] == null) d[k] = base[k];
    d.versao = VERSAO;
    if (!Array.isArray(d.fases.concursos)) d.fases.concursos = [];
    if (!d.fases.atual || (d.fases.atual !== 'pre' && !d.fases.concursos.some(function (c) { return c.id === d.fases.atual; }))) d.fases.atual = 'pre';
    Object.keys(d.espacos).forEach(function (id) { if (d.espacos[id]) normalizarEspaco(d.espacos[id]); });
    normalizarEspaco(d);
    if (!d.refazer.itens) d.refazer.itens = {};
    if (!d.refazer.dispensadas) d.refazer.dispensadas = {};
    Object.keys(d.refazer.itens).forEach(function (k) { if (!Array.isArray(d.refazer.itens[k].tent)) d.refazer.itens[k].tent = []; });
    garantirPastasTeoria(d);
    (d.blocos || []).forEach(function (b) { if (!Array.isArray(b.materiais)) b.materiais = []; });
    (d.incidencias || []).forEach(function (i) { if (!Array.isArray(i.assuntos)) i.assuntos = []; });
    if (migrar) { migrarParaTec(d); d.migracoes = Object.assign({}, d.migracoes, { tec1: true }); migrouAgora = true; }
    if (migrar2) { migrarParaAulas(d); d.migracoes = Object.assign({}, d.migracoes, { tec2: true }); migrouAgora = true; }
    // Migração única (dez/2026, Modo Revisão novo): o caderno "Questões com anotações" passa a ser o Caderno de Resumo;
    // Exatas com simulados de 30 questões e Português por prova (mínimo de 30 por meta). Dá para trocar na matéria.
    if (!(d.migracoes && d.migracoes.revisao2)) {
      [d].concat(Object.keys(d.espacos || {}).map(function (k) { return d.espacos[k]; }).filter(Boolean)).forEach(function (e) {
        (e.cadernos || []).forEach(function (c) { if (c.grupo === 'anotacoes') c.nome = 'Caderno de Resumo'; });
        (e.disciplinas || []).forEach(function (x) {
          if (x.simulados) return;
          var k = chaveNome(x.nome);
          if (/exatas/.test(k)) x.simulados = { sistema: 'area', questoes: 30 };
          else if (/portugu/.test(k)) x.simulados = { sistema: 'prova', questoes: 30 };
        });
      });
      d.migracoes = Object.assign({}, d.migracoes, { revisao2: true });
      migrouAgora = true;
    }
    // Migração única: a área dos simulados já cadastrados vem do nome ou do assunto ("[Área Fiscal]", "Fiscal e Controle", "Todas as áreas").
    if (!(d.migracoes && d.migracoes.areaSimulado)) {
      [d].concat(Object.keys(d.espacos || {}).map(function (k) { return d.espacos[k]; }).filter(Boolean)).forEach(function (e) {
        var sims = {};
        (e.pastas || []).forEach(function (p) { if (p.tipo === 'simulado') sims[p.id] = true; });
        (e.cadernos || []).forEach(function (c) {
          if (!sims[c.pastaId] || c.tipoSimulado) return;
          var t = chaveNome((c.nome || '') + ' ' + (c.assunto || ''));
          if (/controle/.test(t)) c.tipoSimulado = 'controle';
          else if (/todas as areas|todas areas/.test(t)) c.tipoSimulado = 'todas';
          else if (/area fiscal|areas? fiscal/.test(t)) c.tipoSimulado = 'fiscal';
        });
      });
      d.migracoes = Object.assign({}, d.migracoes, { areaSimulado: true });
      migrouAgora = true;
    }
    if (!(d.migracoes && d.migracoes.ordemMaterias)) {
      migrarOrdemMaterias(d);
      Object.keys(d.espacos || {}).forEach(function (id) { if (d.espacos[id]) migrarOrdemMaterias(d.espacos[id]); });
      d.migracoes = Object.assign({}, d.migracoes, { ordemMaterias: true });
      migrouAgora = true;
    }
    cacheRel = null; cacheGrupos = null;
    return d;
  }

  // Migração única (2026-11-10): os tópicos digitados à mão são arquivados (somem da tela, mas continuam no Histórico
  // e no XP) e os links deles são descartados. Cada bloco guarda como estava a teoria, para os assuntos do TEC herdarem.
  function migrarParaTec(d) {
    (d.blocos || []).forEach(function (b) {
      var ts = (d.topicos || []).filter(function (t) { return t.blocoId === b.id && !t.arquivado; });
      if (!ts.length) return;
      var ids = ts.map(function (t) { return t.id; });
      var feitos = ts.filter(function (t) { return t.concluido; });
      var estudado = (d.sessoes || []).some(function (s) { return (s.topicoIds || []).some(function (id) { return ids.indexOf(id) >= 0; }); });
      b.herancaTeoria = {
        concluida: feitos.length === ts.length, iniciada: !!feitos.length || estudado, qtd: ts.length, feitos: feitos.length,
        data: feitos.reduce(function (m, t) { return t.dataConclusao && (!m || t.dataConclusao > m) ? t.dataConclusao : m; }, null)
      };
    });
    (d.topicos || []).forEach(function (t) { t.arquivado = true; delete t.link; });
  }

  // Migração única (2026-11-10b → c): o que se conclui passa a ser a aula, não o assunto. O bloco guarda se a teoria
  // estava concluída pela regra antiga; as aulas já cadastradas num bloco concluído entram concluídas (sem XP de novo).
  function migrarParaAulas(d) {
    (d.blocos || []).forEach(function (b) {
      var ts = (d.topicos || []).filter(function (t) { return t.blocoId === b.id && !t.arquivado; });
      var h = b.herancaTeoria || null;
      var concluida = ts.length ? ts.every(function (t) { return t.concluido; }) : !!(h && h.concluida);
      var feitos = ts.filter(function (t) { return t.concluido; });
      var ids = ts.map(function (t) { return t.id; });
      var estudado = (d.sessoes || []).some(function (s) { return (s.topicoIds || []).some(function (id) { return ids.indexOf(id) >= 0; }); });
      if (!ts.length && !h) return;
      var data = feitos.reduce(function (m, t) { return t.dataConclusao && (!m || t.dataConclusao > m) ? t.dataConclusao : m; }, h ? h.data : null);
      b.herancaTeoria = {
        concluida: concluida, iniciada: !!(h && h.iniciada) || !!feitos.length || estudado, data: data,
        qtd: h ? h.qtd : ts.length, feitos: h ? h.feitos : feitos.length
      };
      if (concluida) (b.materiais || []).forEach(function (a) {
        if (a.concluido) return;
        a.concluido = true; a.dataConclusao = data || null; a.herdado = true;
      });
    });
  }

  // ---------- Pastas fixas "Cadernos de Teoria" e "Cadernos de Erros" ----------
  // Toda disciplina tem exatamente uma de cada (pasta.tipo = 'teoria' / 'erros'):
  // teoria = um caderno por bloco; erros = um caderno por par de blocos (1-2, 3-4, …).
  // Se já existir uma pasta com o nome, ela é aproveitada. Os nomes são reservados.
  // Modo Revisão: simulado = cadernos com todos os assuntos; favoritas = um caderno de dúvidas e um de erradas 2x+.
  var NOME_PASTA_TEORIA = 'Cadernos de Teoria';
  var NOME_PASTA_ERROS = 'Cadernos de Erros';
  var NOME_PASTA_SIMULADO = 'Cadernos de Simulado';
  var NOME_PASTA_FAVORITAS = 'Cadernos de Favoritadas';
  // Modo Revisão (dez/2026): um caderno por ponto fraco recomendado, criado pelo programa (só falta colar o link do TEC).
  var NOME_PASTA_FRACOS = 'Cadernos de Pontos Fracos';
  var PASTAS_FIXAS = [['teoria', NOME_PASTA_TEORIA], ['erros', NOME_PASTA_ERROS], ['simulado', NOME_PASTA_SIMULADO], ['favoritas', NOME_PASTA_FAVORITAS], ['fracos', NOME_PASTA_FRACOS]];

  function chaveNome(t) { return (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase(); }
  function nomeReservado(nome) {
    return PASTAS_FIXAS.filter(function (f) { return chaveNome(f[1]) === chaveNome(nome); }).map(function (f) { return f[1]; })[0] || null;
  }
  function pastaFixa(p) { return !!p && PASTAS_FIXAS.some(function (f) { return f[0] === p.tipo; }); }

  function garantirPastasTeoria(dados) {
    // No Pós-Edital não há bateria de erros: a pasta de erros não é criada.
    var fixas = posEditalDe(dados) ? PASTAS_FIXAS.filter(function (f) { return f[0] !== 'erros'; }) : PASTAS_FIXAS;
    dados.disciplinas.forEach(function (disc) {
      fixas.forEach(function (f) {
        var dela = dados.pastas.filter(function (p) { return p.disciplinaId === disc.id; });
        if (dela.some(function (p) { return p.tipo === f[0]; })) return;
        var existente = dela.filter(function (p) { return !p.tipo && chaveNome(p.nome) === chaveNome(f[1]); })[0];
        if (existente) { existente.tipo = f[0]; existente.nome = f[1]; return; }
        // Teoria vai para o começo; as demais fixas logo depois da última pasta fixa.
        var fixas = dela.filter(function (p) { return p.tipo; });
        var menor = dela.reduce(function (m, p) { return Math.min(m, p.ordem || 0); }, 1);
        var ultimaFixa = fixas.reduce(function (m, p) { return Math.max(m, p.ordem || 0); }, -Infinity);
        var ordem = f[0] !== 'teoria' && fixas.length ? ultimaFixa + 0.5 : menor - 1;
        dados.pastas.push({ id: novoId(), disciplinaId: disc.id, nome: f[1], tipo: f[0], ordem: ordem });
      });
    });
  }

  function carregar() {
    try {
      var texto = localStorage.getItem(CHAVE);
      if (texto) return normalizar(JSON.parse(texto));
    } catch (e) {
      console.error('Falha ao carregar dados', e);
    }
    return vazio();
  }

  var db = carregar();

  // Salva no navegador (cópia rápida) e avisa a pasta de dados e a nuvem para gravarem também.
  function salvar() {
    if (simulando) return; // reavaliação de metas antigas: o plano é refeito com parte dos estudos, nada é gravado
    if (mesclado) { console.warn('Gravação ignorada durante a visão de todas as fases'); return; }
    cacheRel = null; cacheGrupos = null;
    db.atualizadoEm = Date.now();
    gravarNoNavegador();
    if (window.Armazenamento) Armazenamento.agendar();
    if (window.Nuvem) Nuvem.agendar();
  }

  function gravarNoNavegador() {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(db));
    } catch (e) {
      console.error(e);
      if (!window.Armazenamento || !Armazenamento.conectado()) {
        alert('Não foi possível salvar os dados neste navegador. Exporte um backup para não perder nada.');
      }
    }
  }

  // Troca todos os dados por uma versão mais recente vinda da pasta ('arquivo') ou da nuvem ('nuvem')
  // e repassa ao outro destino, sem regravar a origem.
  function substituir(dados, origem) {
    migrouAgora = false;
    db = normalizar(dados);
    dispensarAnotacoesAntigas();
    gravarNoNavegador();
    if (origem !== 'arquivo' && window.Armazenamento) Armazenamento.agendar();
    // Dados vindos da nuvem que acabaram de ser migrados voltam para a nuvem já migrados.
    if ((origem !== 'nuvem' || migrouAgora) && window.Nuvem) Nuvem.agendar();
  }

  function novoId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function porOrdem(a, b) { return (a.ordem || 0) - (b.ordem || 0); }

  function proximaOrdem(lista) {
    return lista.reduce(function (m, x) { return Math.max(m, x.ordem || 0); }, 0) + 1;
  }

  function buscar(lista, id) {
    for (var i = 0; i < lista.length; i++) if (lista[i].id === id) return lista[i];
    return null;
  }

  function remover(nomeLista, filtro) {
    db[nomeLista] = db[nomeLista].filter(function (x) { return !filtro(x); });
  }

  // Coloca `item` na posição `pos` (1..n) dentro de `irmaos` e renumera a ordem.
  function reposicionar(irmaos, item, pos) {
    var lista = irmaos.slice().sort(porOrdem).filter(function (x) { return x !== item; });
    pos = Math.max(1, Math.min(pos, lista.length + 1));
    lista.splice(pos - 1, 0, item);
    lista.forEach(function (x, i) { x.ordem = i + 1; });
  }

  // ---------- Disciplinas ----------
  // Na ordem de importância definida no Controle de Teoria (arrastando as matérias); vale para todas as abas.
  // Inclui os grupos de matérias que já valem (ver "Grupos de matérias"); sem eles, use materias().
  function disciplinas() {
    return db.disciplinas.filter(function (d) { return !d.ehGrupo || grupoAtivo(d.id); }).sort(function (a, b) {
      return ordemDe(a) - ordemDe(b) || a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
    });
  }
  // O grupo aparece logo antes da primeira matéria dele.
  function ordemDe(d) {
    if (!d.ehGrupo) return d.ordem || 0;
    var ms = db.disciplinas.filter(function (x) { return x.grupoId === d.id; });
    return ms.length ? ms.reduce(function (m, x) { return Math.min(m, x.ordem || 0); }, Infinity) - 0.5 : d.ordem || 0;
  }
  function materias() { return disciplinas().filter(function (d) { return !d.ehGrupo; }); }

  // ---------- Grupos de matérias e dependências ----------
  // Grupo: um registro de disciplina com ehGrupo (cadernos, sessões e voltas do Modo Revisão próprios), que só existe na
  // revisão. As matérias dele têm grupoId e continuam separadas na teoria; cada uma entra no grupo quando termina o Modo
  // Leitura. O grupo vale com 2 matérias terminadas; "fixo" = já existia como matéria (Exatas) e vale sempre.
  // Dependência: depoisDe = a matéria que precisa terminar o Modo Leitura antes desta começar a teoria.
  var cacheGrupos = null; // { id do grupo: vale? }; zera a cada gravação
  function ehGrupo(id) { var d = disciplina(id); return !!(d && d.ehGrupo); }
  function grupos() { return db.disciplinas.filter(function (d) { return d.ehGrupo; }); }
  function leituraTerminada(id) { return modoDeEstudo(id).modo === 'revisao'; }
  function membrosDoGrupo(id) { return db.disciplinas.filter(function (d) { return d.grupoId === id && !d.ehGrupo; }).sort(porOrdem); }
  // As que já terminaram o Modo Leitura (são estudadas pelo grupo).
  function membrosFundidos(id) { return membrosDoGrupo(id).filter(function (d) { return leituraTerminada(d.id); }); }
  function grupoAtivo(id) {
    var g = disciplina(id);
    if (!g || !g.ehGrupo) return false;
    if (g.fixo) return true;
    if (simulando) return membrosFundidos(id).length >= 2;
    if (!cacheGrupos) cacheGrupos = {};
    if (cacheGrupos[id] == null) cacheGrupos[id] = membrosFundidos(id).length >= 2;
    return cacheGrupos[id];
  }
  // Quem representa a matéria no ciclo: o grupo, se ela já está nele; senão, ela mesma.
  function materiaNoCiclo(id) {
    var d = disciplina(id);
    return d && d.grupoId && grupoAtivo(d.grupoId) && leituraTerminada(id) ? d.grupoId : id;
  }
  // Ids cujos dados contam juntos na revisão: o grupo e as matérias que já estão nele; matéria comum, só ela.
  function idsDaUnidade(id) { return ehGrupo(id) ? [id].concat(membrosFundidos(id).map(function (d) { return d.id; })) : [id]; }
  // ----- Aba Questões: o grupo aparece com um nome só, mesmo antes de as matérias se juntarem no ciclo -----
  // As pastas de Teoria e de Erros são de cada matéria; as da revisão (simulado, favoritadas, pontos fracos) são do grupo.
  function unidadeQuestoes(id) {
    var d = disciplina(id), g = d && d.grupoId && disciplina(d.grupoId);
    return g && (g.fixo || membrosDoGrupo(g.id).length > 1 || cadernosDaDisciplina(g.id).length) ? g.id : id;
  }
  function idsQuestoes(id) { return ehGrupo(id) ? [id].concat(membrosDoGrupo(id).map(function (d) { return d.id; })) : [id]; }
  // As matérias da aba Questões, na ordem de importância, com cada grupo no lugar da primeira matéria dele.
  function unidadesQuestoes() {
    var ids = [];
    materias().forEach(function (d) { var u = unidadeQuestoes(d.id); if (ids.indexOf(u) < 0) ids.push(u); });
    grupos().forEach(function (g) { if (ids.indexOf(g.id) < 0 && cadernosDaDisciplina(g.id).length) ids.push(g.id); });
    return ids.map(disciplina);
  }
  // Quem faz a revisão do grupo: ele mesmo, quando já vale; antes disso, a primeira matéria que terminou a leitura.
  function donaRevisao(id) {
    if (!ehGrupo(id) || grupoAtivo(id)) return id;
    var m = membrosFundidos(id)[0] || membrosDoGrupo(id)[0];
    return m ? m.id : id;
  }
  // De quais outras matérias saem também os cadernos de revisão desta: o grupo usa os das matérias que já estão nele; a
  // matéria que terminou antes das outras usa os do grupo.
  function fontesRevisao(id) {
    if (ehGrupo(id)) return idsDaUnidade(id).slice(1);
    var d = disciplina(id);
    return d && d.grupoId && ehGrupo(d.grupoId) && !grupoAtivo(d.grupoId) ? [d.grupoId] : [];
  }
  // A matéria que ainda segura esta (null = liberada). Quem já começou a teoria não é bloqueada.
  function bloqueio(id) {
    var d = disciplina(id), antes = d && d.depoisDe ? disciplina(d.depoisDe) : null;
    if (!antes || leituraTerminada(antes.id) || leituraTerminada(id) || comecouTeoria(id)) return null;
    return antes;
  }
  // Matérias que podem ser escolhidas em "só começar depois de" (sem formar um círculo).
  function possiveisAntes(id) {
    return materias().filter(function (x) {
      for (var y = x, n = 0; y && n < 50; y = y.depoisDe ? disciplina(y.depoisDe) : null, n++) if (y.id === id) return false;
      return true;
    });
  }
  function definirDependencia(id, antesId) {
    var d = disciplina(id);
    if (!d) return;
    if (antesId && possiveisAntes(id).some(function (x) { return x.id === antesId; })) d.depoisDe = antesId; else delete d.depoisDe;
    salvar();
  }
  function criarGrupo(nome, modelo) {
    var g = { id: novoId(), nome: nome, cor: modelo && modelo.cor || '#8a63d2', peso: 1, ehGrupo: true, anotacoesVisto: true, errosTodosVisto: true, pdfRegraVisto: true, ordem: proximaOrdem(db.disciplinas) };
    if (modelo && modelo.simulados) g.simulados = Object.assign({}, modelo.simulados);
    db.disciplinas.push(g);
    garantirPastasTeoria(db);
    salvar();
    return g;
  }
  // grupoId vazio = tira do grupo. Grupo que ficou sem matérias e nunca foi usado é apagado.
  function definirGrupo(id, grupoId) {
    var d = disciplina(id), antigo = d && d.grupoId;
    if (!d || d.ehGrupo) return;
    if (grupoId && ehGrupo(grupoId)) d.grupoId = grupoId; else delete d.grupoId;
    cacheGrupos = null;
    if (antigo && antigo !== d.grupoId && !membrosDoGrupo(antigo).length && !disciplina(antigo).fixo &&
      !cadernosDaDisciplina(antigo).length && !sessoesDe(antigo).length) excluirDisciplina(antigo);
    salvar();
  }

  // Matérias de Exatas, na divisão de blocos do Guia Regular Fiscal 4.0 (uma aula por assunto do bloco).
  var EXATAS_GUIA = [
    { nome: 'Matemática Financeira', cor: '#8a63d2', re: /matematica financeira/, blocos: [
      ['Juros simples. Montante e juros. Taxa real e taxa efetiva. Taxas equivalentes.'],
      ['Juros compostos. Montante e juros. Taxa real e taxa efetiva. Taxas equivalentes.'],
      ['Capitais equivalentes. Capitalização contínua.'],
      ['Descontos: simples, composto. Desconto racional e desconto comercial.'],
      ['Amortizações. Sistema francês. Sistema de amortização constante. Sistema misto.'],
      ['Análise de Investimentos.']] },
    { nome: 'Estatística', cor: '#b07ae0', re: /estatistica/, blocos: [
      ['Conceitos e Formas de Apresentação de Dados.', 'Medidas de Posição.'],
      ['Medidas de Dispersão.', 'Assimetria e outros temas de Estatística Descritiva.'],
      ['Técnicas de Contagem e Análise Combinatória.', 'Probabilidade. Conceito, espaço amostral, axiomas.'],
      ['Distribuições Discretas: Bernoulli, Binomial, Poisson, Geométrica.'],
      ['Distribuições Contínuas: Uniforme, Normal, Exponencial, T de Student, Qui-quadrado e F-Snedecor.'],
      ['Amostragem.', 'Intervalos de confiança.'],
      ['Testes de Hipóteses.'],
      ['Correlação e Regressão Linear.']] },
    { nome: 'Raciocínio Lógico', cor: '#6f86e0', re: /raciocinio logico/, blocos: [
      ['Proposições: Definição, Reconhecimento, Princípios Lógicos.', 'Operadores Lógicos. Tabela Verdade.', 'Tautologia, Contradição e Contingência.', 'Equivalências Lógicas.'],
      ['Argumentos - métodos decorrentes da tabela verdade.', 'Diagramas lógicos.'],
      ['Raciocínio Crítico.', 'Argumentos Indutivos, argumentos por abdução. Falácias.'],
      ['Associação de informações.', 'Exercícios de "verdade/mentira".'],
      ['Lógica de primeira ordem.', 'Sequências de números, figuras, letras e palavras.', 'Orientação no plano, no espaço e no tempo.'],
      ['Conjuntos e suas operações, diagramas.', 'Números inteiros, racionais e reais e suas operações.'],
      ['Porcentagem. Juros.', 'Proporcionalidade direta e inversa.'],
      ['Problemas aritméticos, geométricos e matriciais.']] }
  ];
  function acharMateria(re) { return db.disciplinas.filter(function (d) { return !d.ehGrupo && re.test(chaveNome(d.nome)); })[0] || null; }
  // A matéria "Exatas" ainda inteira (null = já separada, dispensada ou não existe).
  function exatasParaSeparar() { return db.migracoes.exatasSeparadas ? null : acharMateria(/^exatas$/); }
  function dispensarSeparacaoExatas() { db.migracoes.exatasSeparadas = true; salvar(); }
  // Exatas vira o grupo (mantém cadernos, sessões e voltas) e as 3 matérias entram com a teoria já concluída, sem XP.
  function separarExatas() {
    var ex = exatasParaSeparar();
    if (!ex) return null;
    var antigas = [], novas = [], ordem = ex.ordem || 0;
    blocosDe(ex.id).forEach(function (b) { antigas = antigas.concat(b.materiais || []); });
    ex.ehGrupo = true; ex.fixo = true; delete ex.depoisDe; delete ex.grupoId;
    EXATAS_GUIA.forEach(function (m, i) {
      var d = acharMateria(m.re), velha = antigas.filter(function (a) { return m.re.test(chaveNome(a.nome)); })[0];
      if (!d) {
        var data = velha && velha.dataConclusao || UI.hoje();
        d = { id: novoId(), nome: m.nome, cor: m.cor, peso: ex.peso || 1, modo: 'revisao', anotacoesVisto: true, errosTodosVisto: true, pdfRegraVisto: true, ordem: ordem + (i + 1) / 10 };
        db.disciplinas.push(d);
        m.blocos.forEach(function (aulas, k) {
          db.blocos.push({
            id: novoId(), disciplinaId: d.id, nome: 'Bloco ' + String(k + 1).padStart(2, '0'), ordem: k + 1,
            materiais: aulas.map(function (nome) { return { id: novoId(), concluido: true, dataConclusao: data, herdado: true, tipo: 'pdf', nome: nome, curso: 'Estratégia', link: '', paginas: 60 }; }),
            herancaTeoria: { concluida: true, iniciada: true, data: data, qtd: aulas.length, feitos: aulas.length }
          });
        });
      }
      d.grupoId = ex.id;
      novas.push(d);
      // O histórico do TEC desse nome, que estava em Exatas, passa para a matéria (o grupo soma as três).
      db.importacoes.forEach(function (imp) { imp.disciplinas.forEach(function (x) { if (x.disciplinaId === ex.id && m.re.test(chaveNome(x.nomePlanilha))) x.disciplinaId = d.id; }); });
      for (var ap in db.apelidos) if (db.apelidos[ap] === ex.id && m.re.test(chaveNome(ap))) db.apelidos[ap] = d.id;
    });
    db.disciplinas.filter(function (d) { return !d.ehGrupo; }).sort(porOrdem).forEach(function (d, i) { d.ordem = i + 1; });
    garantirPastasTeoria(db);
    db.migracoes.exatasSeparadas = true;
    salvar();
    return { grupo: ex, materias: novas };
  }
  // Tecnologia da Informação: começa depois de Fluência de Dados e se junta a ela na revisão.
  var TI_BLOCOS = [
    ['Governança de Dados'],
    ['Segurança da Informação', 'Computação em Nuvem'],
    ['Python'],
    ['Metodologias Ágeis: Scrum, XP e Kanban']];
  // A Fluência de Dados à espera de TI (null = TI já cadastrada, dispensada ou não há Fluência).
  function fluenciaParaTI() { return db.migracoes.tiAdicionada || acharMateria(/tecnologia da informacao|^ti$/) ? null : acharMateria(/fluencia de dados/); }
  function dispensarTI() { db.migracoes.tiAdicionada = true; salvar(); }
  function adicionarTI() {
    var fl = fluenciaParaTI();
    if (!fl) return null;
    var d = criarDisciplina({ nome: 'Tecnologia da Informação', cor: '#3f8fd0', peso: fl.peso });
    TI_BLOCOS.forEach(function (aulas, k) {
      db.blocos.push({
        id: novoId(), disciplinaId: d.id, nome: 'Bloco ' + String(k + 1).padStart(2, '0'), ordem: k + 1,
        materiais: aulas.map(function (nome) { return { id: novoId(), concluido: false, dataConclusao: null, tipo: 'pdf', nome: nome, curso: 'Estratégia', link: '', paginas: 60 }; })
      });
    });
    moverDisciplina(d.id, materias().map(function (x) { return x.id; }).indexOf(fl.id) + 1);
    definirDependencia(d.id, fl.id);
    var g = fl.grupoId || criarGrupo('Fluência de Dados e TI', fl).id;
    if (!fl.grupoId) definirGrupo(fl.id, g);
    definirGrupo(d.id, g);
    db.migracoes.tiAdicionada = true;
    salvar();
    return d;
  }
  // Põe a matéria na posição "pos" (0 = a mais importante) e renumera as outras.
  function moverDisciplina(id, pos) {
    var lista = materias(), d = disciplina(id);
    if (!d || d.ehGrupo) return;
    lista = lista.filter(function (x) { return x.id !== id; });
    pos = Math.max(0, Math.min(lista.length, pos));
    lista.splice(pos, 0, d);
    lista.forEach(function (x, i) { x.ordem = i + 1; });
    salvar();
  }

  // Migração única: as matérias tinham o número no nome ("01. Direito Tributário") para ficarem em ordem; a ordem
  // passa a ser o campo "ordem" (pela ordem atual dos nomes) e o número sai do nome.
  function migrarOrdemMaterias(espaco) {
    var lista = (espaco.disciplinas || []).slice().sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base', numeric: true }); });
    lista.forEach(function (d, i) {
      d.ordem = i + 1;
      var sem = d.nome.replace(/^\s*\d{1,3}\s*[.\-–—)]\s*/, '').trim();
      if (sem) d.nome = sem;
    });
  }
  function disciplina(id) { return buscar(db.disciplinas, id); }

  function criarDisciplina(campos) {
    var d = {
      id: novoId(),
      nome: campos.nome,
      cor: campos.cor || '#4f7cff',
      peso: Number(campos.peso) || 1,
      anotacoesVisto: true,
      ordem: proximaOrdem(db.disciplinas)
    };
    db.disciplinas.push(d);
    garantirPastasTeoria(db);
    salvar();
    return d;
  }

  function atualizarDisciplina(id, campos) {
    var d = disciplina(id);
    if (!d) return;
    if (campos.nome != null) d.nome = campos.nome;
    if (campos.cor != null) d.cor = campos.cor;
    if (campos.peso != null) d.peso = Number(campos.peso) || 0;
    // modo: 'revisao' = entrar no Modo Revisão antes de terminar o Modo Leitura; 'auto' = seguir até o fim.
    if (campos.modo != null) { if (campos.modo === 'revisao') d.modo = 'revisao'; else delete d.modo; }
    // questoes: 'pdf' = no Modo Leitura, as questões são as do próprio PDF (sem cadernos de teoria); 'tec' = cadernos do TEC.
    if (campos.questoes != null) aplicarOrigemQuestoes(d, campos.questoes);
    // simulados do Modo Revisão: { sistema: 'area' | 'prova', questoes: mínimo por volta }
    if (campos.simulados != null) d.simulados = { sistema: campos.simulados.sistema === 'prova' ? 'prova' : 'area', questoes: Math.max(1, Math.round(Number(campos.simulados.questoes) || 50)) };
    salvar();
  }

  // Troca de TEC para PDF no meio da matéria (dez/2026): os blocos já feitos no TEC (teoria pronta e ao menos uma bateria
  // concluída) ficam anotados em d.blocosTec e contam como concluídos; só os outros usam as questões do PDF. d.pdfDesde =
  // quando trocou: as metas lançadas antes continuam avaliadas pela sequência do TEC.
  function aplicarOrigemQuestoes(d, valor) {
    if (valor !== 'pdf') { delete d.questoes; delete d.blocosTec; delete d.pdfDesde; return; }
    if (d.questoes === 'pdf') return;
    d.blocosTec = blocosFeitosTec(d.id); d.pdfDesde = Date.now(); d.questoes = 'pdf';
  }
  function blocosFeitosTec(disciplinaId) {
    return planoTec(disciplinaId).progresso.filter(function (p) {
      return p.teoriaConcluida && (p.baterias || []).some(function (b) { return b.concluida; });
    }).map(function (p) { return p.bloco.id; });
  }
  // Roda fn como se a matéria usasse a outra origem das questões, sem gravar nada (comparativo da troca).
  function comOrigemQuestoes(disciplinaId, valor, fn) {
    var d = disciplina(disciplinaId), antes = { questoes: d.questoes, blocosTec: d.blocosTec, pdfDesde: d.pdfDesde };
    try { aplicarOrigemQuestoes(d, valor); return fn(d); }
    finally { Object.keys(antes).forEach(function (k) { if (antes[k] === undefined) delete d[k]; else d[k] = antes[k]; }); }
  }

  // Modo de estudo da disciplina: Revisão quando o Modo Leitura termina (automático) ou quando o usuário escolhe antes.
  function modoDeEstudo(disciplinaId) {
    var d = disciplina(disciplinaId);
    var plano = planoTeoria(disciplinaId);
    var escolhido = !!(d && d.modo === 'revisao');
    // Grupo de matérias só existe no Modo Revisão (ao reavaliar metas antigas vale o plano que ele tinha como matéria).
    if (d && d.ehGrupo && !simulando) return { modo: 'revisao', escolhido: false, leituraConcluida: true, plano: plano };
    return {
      modo: plano.concluido || escolhido ? 'revisao' : 'leitura',
      escolhido: escolhido && !plano.concluido,
      leituraConcluida: plano.concluido,
      plano: plano
    };
  }

  function excluirDisciplina(id) {
    apagarArquivosDasAulas(db.blocos.filter(function (b) { return b.disciplinaId === id; }));
    var blocoIds = db.blocos.filter(function (b) { return b.disciplinaId === id; }).map(function (b) { return b.id; });
    var pastaIds = db.pastas.filter(function (p) { return p.disciplinaId === id; }).map(function (p) { return p.id; });
    remover('topicos', function (t) { return blocoIds.indexOf(t.blocoId) >= 0; });
    remover('incidencias', function (i) { return i.disciplinaId === id; });
    remover('cadernos', function (c) { return pastaIds.indexOf(c.pastaId) >= 0; });
    remover('blocos', function (b) { return b.disciplinaId === id; });
    remover('pastas', function (p) { return p.disciplinaId === id; });
    remover('sessoes', function (s) { return s.disciplinaId === id; });
    db.importacoes.forEach(function (imp) {
      imp.disciplinas = imp.disciplinas.filter(function (x) { return x.disciplinaId !== id; });
    });
    for (var ap in db.apelidos) if (db.apelidos[ap] === id) delete db.apelidos[ap];
    for (var rv in db.revistos) if (rv.indexOf(id + '|') === 0) delete db.revistos[rv];
    delete db.metaFracos[id];
    db.ciclo.itens = db.ciclo.itens.filter(function (i) { return i.disciplinaId !== id; });
    if (db.ciclo.posicaoAtual >= db.ciclo.itens.length) db.ciclo.posicaoAtual = 0;
    remover('disciplinas', function (d) { return d.id === id; });
    db.disciplinas.forEach(function (d) { if (d.grupoId === id) delete d.grupoId; if (d.depoisDe === id) delete d.depoisDe; });
    if (window.ResumosDados) ResumosDados.apagar(id).catch(function (e) { console.error(e); });
    salvar();
  }

  // ---------- Blocos ----------
  function blocosDe(disciplinaId) {
    return db.blocos.filter(function (b) { return b.disciplinaId === disciplinaId; }).sort(porOrdem);
  }
  function bloco(id) { return buscar(db.blocos, id); }

  function criarBloco(disciplinaId, nome) {
    var b = { id: novoId(), disciplinaId: disciplinaId, nome: nome, ordem: proximaOrdem(blocosDe(disciplinaId)) };
    db.blocos.push(b);
    salvar();
    return b;
  }

  function atualizarBloco(id, nome, posicao) {
    var b = bloco(id);
    if (!b) return;
    if (nome) b.nome = nome;
    if (posicao) reposicionar(blocosDe(b.disciplinaId), b, posicao);
    salvar();
  }

  // Relevância do bloco de teoria (1 a 5 estrelas). Com assuntos do TEC e a incidência de "Todas as bancas", é automática;
  // senão vale a marcada à mão (sem valor gravado, 3).
  function relevancia(b) {
    var inc = b ? incidenciaBloco(b) : null;
    if (inc && inc.auto) return inc.estrelas;
    var n = b && Number(b.relevancia); return n >= 1 && n <= 5 ? n : 3;
  }
  function definirRelevancia(id, n) {
    var b = bloco(id);
    if (!b) return;
    b.relevancia = Math.max(1, Math.min(5, Math.round(Number(n) || 3)));
    salvar();
  }

  // PDFs e grifos das aulas ficam fora destes dados (PdfsDados): apaga junto com a aula.
  function apagarArquivosDasAulas(blocos) {
    if (!window.PdfsDados) return;
    blocos.forEach(function (b) { (b.materiais || []).forEach(function (a) {
      PdfsDados.apagarAula(a.id).catch(function (e) { console.error(e); });
      PdfsDados.apagarAula('questoes-' + a.id).catch(function (e) { console.error(e); });
      if (a.arquivo && a.arquivo.driveId && window.Drive) Drive.apagar(a.arquivo.driveId);
    }); });
  }

  function excluirBloco(id) {
    apagarArquivosDasAulas(db.blocos.filter(function (b) { return b.id === id; }));
    var ids = topicosDe(id).map(function (t) { return t.id; });
    remover('topicos', function (t) { return t.blocoId === id; });
    db.sessoes.forEach(function (s) {
      if (s.topicoIds) s.topicoIds = s.topicoIds.filter(function (t) { return ids.indexOf(t) < 0; });
    });
    remover('blocos', function (b) { return b.id === id; });
    db.cadernos.forEach(function (c) { if (c.blocoId === id) c.blocoId = null; });
    salvar();
  }

  // ---------- Tópicos ----------
  // Só os tópicos ativos (os arquivados ficam fora da tela, do progresso e do plano).
  function topicosDe(blocoId) {
    return db.topicos.filter(function (t) { return t.blocoId === blocoId && !t.arquivado; }).sort(porOrdem);
  }
  function topico(id) { return buscar(db.topicos, id); }

  // Tópicos que contam para o histórico (XP, ritmo, último estudo): ativos e arquivados, menos os concluídos por herança.
  function topicosHistoricos(disciplinaId) {
    var ids = disciplinaId ? blocosDe(disciplinaId).map(function (b) { return b.id; }) : null;
    return db.topicos.filter(function (t) { return !t.herdado && (!ids || ids.indexOf(t.blocoId) >= 0); });
  }

  function topicosDaDisciplina(disciplinaId) {
    var r = [];
    blocosDe(disciplinaId).forEach(function (b) { r = r.concat(topicosDe(b.id)); });
    return r;
  }

  function criarTopicos(blocoId, nomes) {
    var ordem = proximaOrdem(topicosDe(blocoId));
    nomes.forEach(function (nome) {
      db.topicos.push({
        id: novoId(), blocoId: blocoId, nome: nome, ordem: ordem++,
        concluido: false, dataConclusao: null, revisaoAgendada: null, ultimaRevisao: null
      });
    });
    salvar();
  }

  function atualizarTopico(id, campos, posicao) {
    var t = topico(id);
    if (!t) return;
    if (campos.nome) t.nome = campos.nome;
    if (campos.tec !== undefined) { if (campos.tec) t.tec = { chave: campos.tec.chave, codigo: campos.tec.codigo || '' }; else delete t.tec; }
    if (campos.blocoId && campos.blocoId !== t.blocoId) {
      t.blocoId = campos.blocoId;
      t.ordem = proximaOrdem(topicosDe(campos.blocoId).filter(function (x) { return x !== t; }));
    }
    if (posicao) reposicionar(topicosDe(t.blocoId), t, posicao);
    salvar();
  }

  function definirConcluido(id, concluido, data) {
    var t = topico(id);
    if (!t) return;
    if (t.herdado) { delete t.herdado; t.dataConclusao = null; } // marcado por você: passa a valer como estudo seu
    t.concluido = !!concluido;
    t.dataConclusao = concluido ? (t.dataConclusao || data || UI.hoje()) : null;
    salvar();
  }

  function agendarRevisao(id, data) {
    var t = topico(id);
    if (!t) return;
    t.revisaoAgendada = data || null;
    salvar();
  }

  function concluirRevisao(id) {
    var t = topico(id);
    if (!t) return;
    t.ultimaRevisao = UI.hoje();
    t.revisaoAgendada = null;
    salvar();
  }

  function excluirTopico(id) {
    remover('topicos', function (t) { return t.id === id; });
    db.sessoes.forEach(function (s) {
      if (s.topicoIds) s.topicoIds = s.topicoIds.filter(function (t) { return t !== id; });
    });
    salvar();
  }

  // ---------- Pastas de cadernos ----------
  function pastasDe(disciplinaId) {
    return db.pastas.filter(function (p) { return p.disciplinaId === disciplinaId; }).sort(porOrdem);
  }
  function pasta(id) { return buscar(db.pastas, id); }
  function pastaDoTipo(disciplinaId, tipo) {
    return db.pastas.filter(function (p) { return p.disciplinaId === disciplinaId && p.tipo === tipo; })[0] || null;
  }
  function pastaTeoria(disciplinaId) { return pastaDoTipo(disciplinaId, 'teoria'); }
  function pastaErros(disciplinaId) { return pastaDoTipo(disciplinaId, 'erros'); }
  function pastaSimulado(disciplinaId) { return pastaDoTipo(disciplinaId, 'simulado'); }
  function pastaFavoritas(disciplinaId) { return pastaDoTipo(disciplinaId, 'favoritas'); }
  function pastaFracos(disciplinaId) { return pastaDoTipo(disciplinaId, 'fracos'); }

  // Os nomes das pastas fixas são reservados (lança erro se repetido).
  function criarPasta(disciplinaId, nome) {
    var reservado = nomeReservado(nome);
    if (reservado) throw new Error('Já existe a pasta "' + reservado + '" nesta disciplina. Escolha outro nome.');
    var p = { id: novoId(), disciplinaId: disciplinaId, nome: nome, ordem: proximaOrdem(pastasDe(disciplinaId)) };
    db.pastas.push(p);
    salvar();
    return p;
  }

  function atualizarPasta(id, nome, posicao) {
    var p = pasta(id);
    if (!p) return;
    if (nome && !pastaFixa(p)) {
      var reservado = nomeReservado(nome);
      if (reservado) throw new Error('O nome "' + reservado + '" é reservado. Escolha outro nome.');
      p.nome = nome;
    }
    if (posicao) reposicionar(pastasDe(p.disciplinaId), p, posicao);
    salvar();
  }

  // As sessões já lançadas continuam valendo nos totais da disciplina. As pastas fixas não podem ser excluídas.
  function excluirPasta(id) {
    var alvo = pasta(id);
    if (!alvo || pastaFixa(alvo)) return;
    remover('cadernos', function (c) { return c.pastaId === id; });
    remover('pastas', function (p) { return p.id === id; });
    salvar();
  }

  // ---------- Cadernos ----------
  function cadernosDe(pastaId) {
    return db.cadernos.filter(function (c) { return c.pastaId === pastaId; }).sort(porOrdem);
  }
  function caderno(id) { return buscar(db.cadernos, id); }

  function cadernosDaDisciplina(disciplinaId) {
    var r = [];
    pastasDe(disciplinaId).forEach(function (p) { r = r.concat(cadernosDe(p.id)); });
    return r;
  }

  function normalizarLink(link) {
    link = (link || '').trim();
    if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
    return link;
  }

  // Cadernos da pasta de teoria guardam também: blocoId (bloco de teoria correspondente)
  // e baterias (divisão das questões por bateria; vazio = divisão igual).
  function criarCaderno(pastaId, campos) {
    var c = {
      id: novoId(), pastaId: pastaId, nome: campos.nome, assunto: campos.assunto || '',
      link: normalizarLink(campos.link), prioridade: campos.prioridade || 'media',
      totalQuestoes: Number(campos.totalQuestoes) || 0, ordem: Math.max(proximaOrdem(cadernosDe(pastaId)), campos.ordem || 0)
    };
    camposTeoria(c, campos);
    db.cadernos.push(c);
    salvar();
    return c;
  }

  function atualizarCaderno(id, campos, posicao) {
    var c = caderno(id);
    if (!c) return;
    ['nome', 'assunto', 'prioridade'].forEach(function (k) { if (campos[k] != null) c[k] = campos[k]; });
    if (campos.link != null) c.link = normalizarLink(campos.link);
    if (campos.totalQuestoes != null) c.totalQuestoes = Number(campos.totalQuestoes) || 0;
    camposTeoria(c, campos);
    if (posicao) reposicionar(cadernosDe(c.pastaId), c, posicao);
    salvar();
  }

  // Cadernos da pasta de erros guardam "par": 1 = blocos 1 e 2, 2 = blocos 3 e 4, …
  function camposTeoria(c, campos) {
    var p = pasta(c.pastaId);
    if (!p || p.tipo !== 'teoria') { delete c.blocoId; delete c.baterias; }
    if (!p || p.tipo !== 'erros') delete c.par;
    if (!p || p.tipo !== 'favoritas') delete c.grupo;
    if (!p || p.tipo !== 'simulado') delete c.tipoSimulado;
    if (!p) return;
    // Simulado "por área": de qual área são as questões (a fila vai da Área Fiscal para Todas as áreas).
    if (p.tipo === 'simulado' && campos.tipoSimulado !== undefined) {
      if (TIPOS_SIMULADO.some(function (t) { return t[0] === campos.tipoSimulado; })) c.tipoSimulado = campos.tipoSimulado; else delete c.tipoSimulado;
    }
    if (p.tipo === 'favoritas' && campos.grupo !== undefined) c.grupo = GRUPOS_FAVORITAS[campos.grupo] ? campos.grupo : null;
    if (p.tipo === 'teoria') {
      if (campos.blocoId !== undefined) c.blocoId = campos.blocoId || null;
      if (campos.baterias !== undefined) c.baterias = campos.baterias && campos.baterias.length ? campos.baterias.map(function (n) { return Math.max(0, Math.round(Number(n) || 0)); }) : null;
    }
    if (p.tipo === 'erros' && campos.par !== undefined) c.par = campos.par === 'final' ? 'final' : Number(campos.par) || null;
  }

  // Pares de blocos para as baterias de erros: [{ par, blocos: [b1, b2?] }]. Com número ímpar, o último fica sozinho.
  function paresDeBlocos(disciplinaId) {
    var bs = blocosDe(disciplinaId), r = [];
    for (var i = 0; i < bs.length; i += 2) r.push({ par: i / 2 + 1, blocos: bs.slice(i, i + 2) });
    return r;
  }
  // "Bloco 01" + "Bloco 02" vira "Blocos 01 e 02"; vários blocos viram "Blocos 05 a 10"; outros nomes ficam "A e B" / "A a B".
  function nomePar(par) {
    var bs = par.blocos;
    if (bs.length === 1) return bs[0].nome;
    var ultimo = bs[bs.length - 1], liga = bs.length === 2 ? ' e ' : ' a ';
    var a = /^bloco\s+(.+)$/i.exec(bs[0].nome), b = /^bloco\s+(.+)$/i.exec(ultimo.nome);
    return a && b ? 'Blocos ' + a[1] + liga + b[1] : bs[0].nome + liga + ultimo.nome;
  }
  function cadernoDoPar(disciplinaId, numero) {
    var pe = pastaErros(disciplinaId);
    return pe ? cadernosDe(pe.id).filter(function (c) { return c.par === numero; })[0] || null : null;
  }

  // Baterias de erros do Modo Leitura. Desde dez/2026 todo par tem a sua bateria de erros, na linha do 2º bloco do par (inclusive o último, que pode
  // ter um bloco só). A bateria "final" (a última etapa do Modo Leitura) tem só os erros dos blocos que ainda não tiveram
  // bateria de erros (dez/2026: antes era o caderno de erros de TODOS os blocos). Só com 2 pares ou mais.
  function gruposDeErros(disciplinaId) {
    if (posEdital(disciplinaId)) return { normais: [], final: null };
    var pares = paresDeBlocos(disciplinaId);
    // A última linha fecha com a bateria final: o último par (com número ímpar de blocos, os 2 últimos pares, ex.: 9 blocos →
    // erros dos Blocos 07 a 09), que não têm bateria própria. O id 'final' continua o mesmo para os cadernos já cadastrados.
    var N = blocosDe(disciplinaId).length;
    if (pares.length < 2 || errosTodosDispensado(disciplinaId)) return { normais: pares, final: null };
    var normais = pares.slice(0, N % 2 ? -2 : -1), resto = pares.slice(normais.length);
    var final = { par: 'final', final: true, pares: resto, blocos: resto.reduce(function (r, p) { return r.concat(p.blocos); }, []) };
    return { normais: normais, final: final };
  }

  // O par (ou a bateria final) a que um caderno de erros pertence.
  function parDoCaderno(disciplinaId, c) {
    if (!c || !c.par) return null;
    if (c.par === 'final') return gruposDeErros(disciplinaId).final;
    return paresDeBlocos(disciplinaId)[c.par - 1] || null;
  }

  // Primeira bateria de erros ainda sem caderno (pares da sequência e, por último, a final).
  function parSemCaderno(disciplinaId, excetoCadernoId) {
    var pe = pastaErros(disciplinaId);
    var usados = pe ? cadernosDe(pe.id).filter(function (c) { return c.id !== excetoCadernoId && c.par; }).map(function (c) { return c.par; }) : [];
    var g = gruposDeErros(disciplinaId);
    return g.normais.concat(g.final ? [g.final] : []).filter(function (p) { return usados.indexOf(p.par) < 0; })[0] || null;
  }

  // Bloco de teoria ainda sem caderno na pasta de teoria (o primeiro, pela ordem).
  function blocoSemCaderno(disciplinaId, excetoCadernoId) {
    var pt = pastaTeoria(disciplinaId);
    var usados = pt ? cadernosDe(pt.id).filter(function (c) { return c.id !== excetoCadernoId && c.blocoId; }).map(function (c) { return c.blocoId; }) : [];
    return blocosDe(disciplinaId).filter(function (b) { return usados.indexOf(b.id) < 0; })[0] || null;
  }

  function moverCaderno(id, pastaId) {
    var c = caderno(id);
    if (!c || c.pastaId === pastaId) return;
    c.pastaId = pastaId;
    c.ordem = proximaOrdem(cadernosDe(pastaId).filter(function (x) { return x !== c; }));
    var p = pasta(pastaId);
    if (p && p.tipo === 'teoria') {
      var livre = blocoSemCaderno(p.disciplinaId, c.id);
      c.blocoId = livre ? livre.id : null;
    } else { delete c.blocoId; delete c.baterias; }
    if (p && p.tipo === 'erros') {
      var parLivre = parSemCaderno(p.disciplinaId, c.id);
      c.par = parLivre ? parLivre.par : null;
    } else delete c.par;
    if (p && p.tipo === 'favoritas') c.grupo = grupoLivre(p.disciplinaId, c.id);
    else delete c.grupo;
    salvar();
  }

  // ---------- Modo Teoria: baterias e sequência de estudo ----------
  // No Pré-Edital, 3 baterias por caderno; no Pós-Edital, só 2 (e sem bateria de erros).
  function numBaterias(disciplinaId) { return posEdital(disciplinaId) ? 2 : 3; }

  // Divisão padrão: com menos de 10 blocos, o caderno em 3 partes iguais. Com 10 ou mais, cada bateria continua com
  // 1/4 do caderno (como quando eram 4 baterias): as quantidades não são redistribuídas e o restante fica fora da sequência.
  // No Pós-Edital, o caderno em 2 metades.
  function divisaoPadrao(disciplinaId, total) {
    if (posEdital(disciplinaId)) return divisaoIgual(total, 2);
    return divisaoIgual(total, blocosDe(disciplinaId).length >= 10 ? 4 : 3).slice(0, 3);
  }

  // Quantidade de questões de cada bateria: a divisão salva no caderno ou, sem ela, a padrão.
  function divisaoBaterias(c, n) {
    if (c.baterias && c.baterias.length >= n) return c.baterias.slice(0, n);
    var p = pasta(c.pastaId);
    return divisaoPadrao(p ? p.disciplinaId : null, c.totalQuestoes || 0);
  }
  function divisaoIgual(total, n) {
    var base = Math.floor(total / n), resto = total % n, r = [];
    for (var i = 0; i < n; i++) r.push(base + (i < resto ? 1 : 0));
    return r;
  }

  function cadernoDoBloco(blocoId) {
    var b = bloco(blocoId);
    var pt = b && pastaTeoria(b.disciplinaId);
    return pt ? cadernosDe(pt.id).filter(function (c) { return c.blocoId === blocoId; })[0] || null : null;
  }

  // Progresso das baterias de um caderno de teoria, pela contagem de questões lançadas nele:
  // a bateria k fica pronta quando o total feito alcança a soma das baterias 1..k.
  function bateriasCaderno(c, n) {
    var partes = divisaoBaterias(c, n);
    var feitas = statsCaderno(c.id).feitas, acumulado = 0;
    return partes.map(function (qtd, i) {
      var inicio = acumulado;
      acumulado += qtd;
      return {
        numero: i + 1, qtd: qtd, ate: acumulado,
        feitas: Math.max(0, Math.min(qtd, feitas - inicio)),
        concluida: qtd > 0 && feitas >= acumulado
      };
    });
  }

  // Sequência do Modo Leitura: no passo n vêm a teoria do bloco n e as baterias 1ª do bloco n, 2ª do n-1 e 3ª do n-3;
  // nos passos pares (e no último), a bateria de erros do par. A sequência termina na linha do último bloco.
  var ATRASO_BATERIA = [0, 1, 3];

  // ---------- Modo Leitura com as questões do próprio PDF ----------
  // No passo n: teoria do bloco n, questões ímpares do bloco n e pares do bloco n-1. As erradas de cada 2 blocos vêm na
  // linha seguinte à do par (blocos 1 e 2 → linha 3), depois de feitas todas as questões deles. Na última linha: teoria,
  // TODAS as questões do último bloco, pares do penúltimo e as erradas que faltam (com número ímpar, dos 3 últimos).
  // O TEC só entra no Modo Revisão.
  var GRUPO_ERRADAS_PDF = 2;
  function questoesPdf(disciplinaId) { var d = disciplina(disciplinaId); return !!(d && d.questoes === 'pdf'); }
  // Linhas de sessão com questões do PDF, por etapa: { chave: { feitas, acertos, erros, ultimo } }.
  function lancamentosPdf() {
    var c = cache();
    if (c.pdf) return c.pdf;
    var m = {};
    db.sessoes.forEach(function (s) {
      (s.cadernos || []).forEach(function (l) {
        if (!l.pdf || !l.pdf.chave) return;
        var k = chavePdfAtual(l.pdf.chave), x = m[k] || (m[k] = { feitas: 0, acertos: 0, erros: 0, ultimo: null, vezes: 0, em: 0, fechou: false });
        var a = Number(l.acertos) || 0, e = Number(l.erros) || 0;
        x.acertos += a; x.erros += e; x.feitas += a + e; x.vezes++;
        if (!x.ultimo || s.data > x.ultimo) x.ultimo = s.data;
        x.em = Math.max(x.em, s.criadoEm || 0);
        // Respondidas no programa (prog): a etapa só fecha quando a última questão dela é lançada (fim).
        if (!l.pdf.prog || l.pdf.fim) x.fechou = true;
      });
    });
    return (c.pdf = m);
  }
  // As questões de uma aula seguem com ela se a aula for para outro bloco: a chave usa sempre o bloco atual.
  function chavePdfAtual(chave) {
    var p = String(chave || '').split('|'); if (p[0] !== 'aula' || !p[2]) return chave;
    var x = aula(p[2]); return 'aula|' + (x ? x.bloco.id : p[1]) + '|' + p[2];
  }
  function nomeParte(parte) { return parte === 'impares' ? 'ímpares' : parte === 'pares' ? 'pares' : parte === 'todas' ? 'todas' : 'erradas'; }
  // Nome da etapa pela chave: "Questões ímpares do Bloco 02", "Questões erradas dos Blocos 01 a 04".
  function tituloPdf(chave) {
    var p = String(chave || '').split('|'), bs = (p[1] || '').split(',').map(bloco).filter(Boolean);
    if (!bs.length) return 'Questões do PDF';
    if (p[0] === 'aula') { var xa = aula(p[2]); return 'Questões ' + (xa ? ordemPdf(xa.aula, xa.bloco) : 'do PDF do ' + bs[0].nome); }
    if (p[0] === 'revisao') return 'Revisão do ' + bs[0].nome;
    if (p[0] === 'bateria') return 'Bateria ' + (bs.length === 1 ? 'do ' + bs[0].nome : 'dos ' + nomePar({ blocos: bs }));
    var nome = bs.length === 1 ? 'do ' + bs[0].nome : 'dos ' + nomePar({ blocos: bs });
    if (p[0] === 'todas') return 'Todas as questões ' + nome;
    return 'Questões ' + nomeParte(p[0]) + ' ' + nome;
  }
  // "do PDF 2 do Bloco 01"; com um PDF só no bloco, "do PDF do Bloco 01".
  function ordemPdf(a, b) {
    var ps = aulasDe(b.id).filter(function (x) { return x.tipo === 'pdf'; }), k = ps.indexOf(a);
    return 'do PDF ' + (ps.length > 1 && k >= 0 ? k + 1 + ' ' : '') + 'do ' + b.nome;
  }

  // ---------- Questões do PDF no programa ----------
  // Ficha das questões reconhecidas na aula: a.questoes = { arq, v, qs: [{ id, h, x }], ineditas, teoria, corta, y, fixacao, mista }.
  // x = anulada; teoria = páginas de teoria; corta/y = a última é dividida com as questões, que começam na altura y.
  function questoesDaAula(a) { return (a && a.tipo === 'pdf' && a.questoes && a.questoes.qs) || []; }
  function definirQuestoesAula(id, f) {
    var x = aula(id); if (!x) return;
    var ant = x.aula.questoes, nova = !ant || ant.arq !== f.arq || !(ant.qs || []).length;
    x.aula.questoes = f;
    if (f.qs.length) { delete x.aula.semQuestoes; if (nova && f.teoria && !x.aula.concluido) x.aula.paginas = f.teoria; }
    salvar();
  }
  // ---------- PDFs a trocar pelo padrão novo (questões comentadas e bateria final) ----------
  // No padrão novo a ficha traz mista (sem bateria) ou fixacao (com ela). pdfAntigo = arquivo já lido que não é do padrão,
  // nas matérias que usam o TEC (nelas a ficha só é gravada quando o PDF é do padrão novo).
  function pdfNoPadrao(a) { var q = a && a.questoes; return !!(q && (q.qs || []).length && (q.mista || q.fixacao != null)); }
  function marcarPdfAntigo(id, arq) { var x = aula(id); if (!x || x.aula.pdfAntigo === arq) return; x.aula.pdfAntigo = arq; salvar(); }
  // Arquivo que ainda não foi lido com o reconhecimento atual: não dá para dizer se é do padrão novo.
  function pdfSemConferir(a) {
    if (!a.arquivo || a.pdfAntigo === arqDaFicha(a.arquivo)) return false;
    var q = a.questoes; return !q || (!(q.qs || []).length && !(q.v >= 2));
  }
  // Matérias do ciclo no Modo Leitura, a partir da vez: [{ d, pdfs: [{ bloco, aula, lido, lidas, total, feitas, qtd, comecou, conferir }] }].
  // Entram as aulas em PDF ainda não lidas ou com as questões por fazer, e os blocos sem nenhuma aula (aula = null).
  function pdfsParaTrocar() {
    var c = db.ciclo, n = c.itens.length, vistos = {}, r = [];
    for (var i = 0; i < n; i++) {
      var id = c.itens[(c.posicaoAtual + i) % n].disciplinaId, d = disciplina(id);
      if (vistos[id] || !d || d.ehGrupo) continue;
      vistos[id] = true;
      if (modoDeEstudo(id).modo !== 'leitura') continue;
      var ja = {}, lista = [];
      planoTeoria(id).pendentes.forEach(function (it) {
        var daAula = it.tipo === 'pdf' && it.parte === 'aula';
        if (it.tipo !== 'teoria' && !daAula) return;
        var as = daAula ? [it.aula] : it.aulas || [];
        if (!as.length) { if (!ja[it.bloco.id]) lista.push({ bloco: it.bloco, aula: null }); ja[it.bloco.id] = true; return; }
        as.forEach(function (a) {
          if (ja[a.id] || a.tipo !== 'pdf' || (!daAula && a.concluido) || pdfNoPadrao(a)) return;
          ja[a.id] = true;
          var l = leituraAula(a), s = daAula && it.prog ? situacaoPdf(it.chave) : null, feitas = s ? s.feitas : daAula ? it.feitas : 0;
          lista.push({ bloco: it.bloco, aula: a, lido: !!a.concluido, lidas: l.lidas, total: l.total, feitas: feitas, qtd: daAula ? it.qtd : 0, comecou: a.concluido ? feitas > 0 : l.lidas > 0, conferir: pdfSemConferir(a) });
        });
      });
      if (lista.length) r.push({ d: d, pdfs: lista });
    }
    return r;
  }

  function definirSemQuestoes(id, sim) { var x = aula(id); if (!x) return; if (sim) x.aula.semQuestoes = true; else delete x.aula.semQuestoes; salvar(); }
  function tentativasPdf(aulaId, q) { var r = db.respostasPdf[aulaId + '|' + q.id]; return r && r.h === q.h ? r.tent || [] : []; }
  // Resposta dada numa etapa (null = ainda não respondida nela).
  function respostaPdf(aulaId, q, etapa) { var t = tentativasPdf(aulaId, q).filter(function (y) { return y.e === etapa; }); return t[t.length - 1] || null; }
  function jaErrouPdf(aulaId, q) { return tentativasPdf(aulaId, q).some(function (t) { return !t.ok; }); }
  function responderPdf(aulaId, q, etapa, resposta, ok, segundos) {
    var k = aulaId + '|' + q.id, r = db.respostasPdf[k], agora = Date.now();
    if (!r || r.h !== q.h) r = db.respostasPdf[k] = { h: q.h, tent: [] };
    if (!r.tent) r.tent = [];
    r.tent.push({ t: agora, e: etapa, r: resposta, ok: !!ok, s: Math.round(Math.min(3600, segundos || 0)) }); r.u = agora;
    salvar();
  }
  function etapaDaChave(chave) { var p = chave.split('|')[0]; return p === 'aula' || p === 'erradas' ? p : chave; }
  // Meta de questões de um PDF: no máximo 20. PDF com mais tem 20 sorteadas; as outras ficam para a bateria. O sorteio sai
  // do próprio texto das questões: é sempre o mesmo, em qualquer aparelho. As já respondidas na etapa continuam nela.
  var QUESTOES_META_PDF = 20;
  function questoesDaMetaPdf(a) {
    var qs = questoesDaAula(a); if (qs.length <= QUESTOES_META_PDF) return qs;
    function ordem(q) { var s = a.id + q.id + q.h, h = 2166136261; for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); return (h ^ (h >>> 13)) >>> 0; }
    var feitas = qs.filter(function (q) { return !!respostaPdf(a.id, q, 'aula'); });
    var resto = qs.filter(function (q) { return feitas.indexOf(q) < 0; }).sort(function (x, y) { return (x.x ? 1 : 0) - (y.x ? 1 : 0) || ordem(x) - ordem(y); });
    var escolhidas = feitas.concat(resto.slice(0, Math.max(0, QUESTOES_META_PDF - feitas.length)));
    return qs.filter(function (q) { return escolhidas.indexOf(q) >= 0; });
  }
  // Questões de uma etapa: [{ aulaId, id, h, x }]. Aula: as do PDF (até 20); erradas: as que errou nas etapas das aulas do bloco;
  // bateria: as sorteadas (null enquanto o sorteio não foi feito).
  function questoesDaEtapaPdf(chave) {
    var p = String(chave).split('|'), r = [];
    function deAula(a, filtro) { questoesDaAula(a).forEach(function (q) { if (!filtro || filtro(q)) r.push({ aulaId: a.id, id: q.id, h: q.h, x: !!q.x }); }); }
    if (p[0] === 'aula') { var x = aula(p[2]); if (x) { var meta = questoesDaMetaPdf(x.aula); deAula(x.aula, function (q) { return meta.indexOf(q) >= 0; }); } return r; }
    var bs = (p[1] || '').split(',');
    if (p[0] === 'erradas') {
      bs.forEach(function (b) { aulasDe(b).forEach(function (a) { deAula(a, function (q) { var t = respostaPdf(a.id, q, 'aula'); return !!t && !t.ok; }); }); });
      return r;
    }
    var sorteio = db.bateriasPdf[chave]; if (!sorteio) return null;
    var por = {}; bs.forEach(function (b) { aulasDe(b).forEach(function (a) { questoesDaAula(a).forEach(function (q) { por[a.id + '|' + q.id] = { aulaId: a.id, id: q.id, h: q.h, x: !!q.x }; }); }); });
    return (sorteio.ids || []).map(function (k) { return por[k]; }).filter(Boolean);
  }
  // Bateria do fim de cada 3 blocos: 40 questões, com todas as que já errou neles (passando de 40, só elas); o resto é
  // sorteado entre as que ainda não apareceram e, se faltar, entre as já respondidas.
  var QUESTOES_BATERIA_PDF = 40;
  function candidatasBateria(blocoIds) {
    var erradas = [], outras = [], ineditas = [];
    blocoIds.forEach(function (b) { aulasDe(b).forEach(function (a) { questoesDaAula(a).forEach(function (q) {
      if (jaErrouPdf(a.id, q)) erradas.push(a.id + '|' + q.id); else if (!q.x) (tentativasPdf(a.id, q).length ? outras : ineditas).push(a.id + '|' + q.id); }); }); });
    return { erradas: erradas, novas: ineditas, outras: outras, qtd: Math.max(erradas.length, Math.min(QUESTOES_BATERIA_PDF, erradas.length + ineditas.length + outras.length)) };
  }
  // Revisão de um bloco, 3 blocos depois dele: 20 questões quaisquer dos PDFs do bloco (menos as anuladas).
  var QUESTOES_REVISAO_PDF = 20, BLOCOS_ATE_REVISAO = 3;
  function candidatasRevisao(blocoId) {
    var r = []; aulasDe(blocoId).forEach(function (a) { questoesDaAula(a).forEach(function (q) { if (!q.x) r.push(a.id + '|' + q.id); }); }); return r;
  }
  function embaralhar(l) { for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; } return l; }
  function sortearBateria(chave) {
    if (db.bateriasPdf[chave]) return;
    if (chave.split('|')[0] === 'revisao') {
      db.bateriasPdf[chave] = { em: Date.now(), ids: embaralhar(candidatasRevisao(chave.split('|')[1])).slice(0, QUESTOES_REVISAO_PDF) };
      salvar(); return;
    }
    var c = candidatasBateria(chave.split('|')[1].split(','));
    db.bateriasPdf[chave] = { em: Date.now(), erradas: c.erradas.length, ids: embaralhar(c.erradas.concat(embaralhar(c.novas).concat(embaralhar(c.outras)).slice(0, Math.max(0, c.qtd - c.erradas.length)))) };
    salvar();
  }
  // Situação das respostas de uma etapa: respondidas (certas/erradas), as que ainda não foram lançadas e o tempo delas.
  function situacaoPdf(chave) {
    var qs = questoesDaEtapaPdf(chave) || [], e = etapaDaChave(chave), l = lancamentosPdf()[chavePdfAtual(chave)] || { acertos: 0, erros: 0, em: 0 };
    var r = { total: qs.length, certas: 0, erradas: 0, segundos: 0 };
    qs.forEach(function (q) { var t = respostaPdf(q.aulaId, q, e); if (!t) return; if (t.ok) r.certas++; else r.erradas++; if (t.t > l.em) r.segundos += t.s || 0; });
    r.feitas = r.certas + r.erradas; r.fim = r.total > 0 && r.feitas >= r.total;
    r.lancarCertas = Math.max(0, r.certas - l.acertos); r.lancarErradas = Math.max(0, r.erradas - l.erros);
    return r;
  }

  var pdfRegraForcada = null; // só durante a verificação de quem já tinha terminado (dispensarAnotacoesAntigas)
  function planoPdf(disciplinaId, semAnotacoes) {
    // Matéria que terminou o Modo Leitura pela sequência antiga continua com ela (não volta para a Leitura).
    var dPdf = disciplina(disciplinaId);
    var regra = pdfRegraForcada || (dPdf && dPdf.pdfRegra);
    if (regra) { var antigo = planoPdfCom(disciplinaId, regra === 'antiga'); if (pdfRegraForcada || antigo.concluido) return antigo; }
    return planoPdfNovo(disciplinaId);
  }

  // Sequência atual, por bloco: cada PDF com a leitura e, logo depois, as questões dele; no fim, as erradas do bloco. No bloco
  // múltiplo de 3, a bateria sorteada dos 3 últimos blocos; no último bloco, a dos que sobraram (com 8 blocos, dos 2 últimos).
  // Aula com as questões reconhecidas (ficha): responde no programa (prog). Sem ela, os totais são lançados à mão.
  function planoPdfNovo(disciplinaId) {
    var blocos = blocosDe(disciplinaId), N = blocos.length, lanc = lancamentosPdf(), itens = [], temQ = {};
    var dTec = disciplina(disciplinaId), feitosTec = {}, etapasTec = {};
    if (dTec && dTec.pdfDesde) {
      (dTec.blocosTec || []).forEach(function (id) { feitosTec[id] = true; });
      // As baterias (e os erros) concluídas no TEC continuam no bloco delas, como feitas.
      planoTec(disciplinaId).itens.forEach(function (it) {
        if (!it.concluido || (it.tipo !== 'bateria' && it.tipo !== 'erros')) return;
        var b = it.tipo === 'erros' ? it.par.blocos[it.par.blocos.length - 1] : it.bloco, n = blocos.indexOf(b) + 1;
        if (n) (etapasTec[b.id] = etapasTec[b.id] || []).push(Object.assign({}, it, { passo: n }));
      });
    }
    var progresso = blocos.map(function (b) {
      var aulas = aulasDe(b.id);
      return { bloco: b, topicos: topicosDe(b.id), aulas: aulas, caderno: null, baterias: null,
        teoriaConcluida: aulas.length ? aulas.every(function (a) { return a.concluido; }) : !!(b.herancaTeoria && b.herancaTeoria.concluida) };
    });
    function etapa(parte, passo, bs, chave, extra) {
      var l = lanc[chave];
      return Object.assign({ tipo: 'pdf', parte: parte, passo: passo, indice: passo, bloco: bs[bs.length - 1], blocos: bs, chave: chave, qtd: 0, prog: false,
        feitas: l ? l.feitas : 0, acertos: l ? l.acertos : 0, erros: l ? l.erros : 0, ultimo: l ? l.ultimo : null, concluido: !!(l && l.fechou) }, extra || {});
    }
    blocos.forEach(function (b, i) {
      var n = i + 1, aulas = progresso[i].aulas, doBloco = [], pdfs = aulas.filter(function (a) { return a.tipo === 'pdf'; });
      function por(it) { doBloco.push(it); itens.push(it); }
      function teoria(a) {
        itens.push({ tipo: 'teoria', passo: n, indice: n, bloco: b, topicos: progresso[i].topicos, aulas: a ? [a] : aulas, aula: a || null, numPdf: a && pdfs.length > 1 ? pdfs.indexOf(a) + 1 : 0,
          concluido: a ? !!a.concluido : progresso[i].teoriaConcluida });
      }
      // Lançamentos da sequência anterior (todas, ímpares e pares do bloco) continuam valendo.
      var todas = lanc['todas|' + b.id], imp = lanc['impares|' + b.id], par = lanc['pares|' + b.id], antigas = todas || imp || par;
      if (feitosTec[b.id]) { // feito no TEC antes da troca: sem questões do PDF, erradas nem revisão
        if (!aulas.length) teoria(null);
        aulas.forEach(function (a) {
          teoria(a);
          var ja = 'aula|' + b.id + '|' + a.id;
          if (lanc[ja] && lanc[ja].fechou) itens.push(etapa('aula', n, [b], ja, { aula: a, numPdf: pdfs.length > 1 ? pdfs.indexOf(a) + 1 : 0, prog: questoesDaAula(a).length > 0, qtd: lanc[ja].feitas, totalPdf: questoesDaAula(a).length }));
        });
        itens = itens.concat(etapasTec[b.id] || []);
        bateria(i, n); revisao(i, n);
        return;
      }
      if (!aulas.length) teoria(null);
      aulas.forEach(function (a) {
        teoria(a);
        if (antigas || a.tipo !== 'pdf' || (a.semQuestoes && !questoesDaAula(a).length)) return;
        var chave = 'aula|' + b.id + '|' + a.id, qs = questoesDaAula(a), nMeta = questoesDaMetaPdf(a).length;
        por(etapa('aula', n, [b], chave, { aula: a, numPdf: pdfs.length > 1 ? pdfs.indexOf(a) + 1 : 0, prog: qs.length > 0, qtd: nMeta, totalPdf: qs.length, ineditas: (a.questoes && a.questoes.ineditas) || 0 }));
      });
      if (antigas) (todas ? ['todas'] : ['impares', 'pares']).forEach(function (p) {
        // Bloco começado pela regra antiga (ímpares e pares): conta como feito, sem voltar para terminar a outra metade.
        var e = etapa(p, n, [b], p + '|' + b.id); e.concluido = true; por(e);
      });
      else if (!aulas.length) por(etapa('todas', n, [b], 'todas|' + b.id));
      temQ[b.id] = doBloco.length > 0;
      if (doBloco.length) {
        // Erradas: as respondidas no programa e, das aulas lançadas à mão, a quantidade de erros.
        var chaveE = 'erradas|' + b.id, noProg = questoesDaEtapaPdf(chaveE).length, aMao = 0;
        doBloco.forEach(function (it) { if (!it.prog) aMao += it.erros; });
        var antes = lanc[chaveE] ? chaveE : Object.keys(lanc).filter(function (k) { var p = k.split('|'); return p[0] === 'erradas' && lanc[k].fechou && p[1].split(',').indexOf(b.id) >= 0; })[0];
        var er = etapa('erradas', n, [b], chaveE, { qtd: noProg + aMao, aMao: aMao, prog: noProg > 0 });
        var semErros = !er.qtd && doBloco.every(function (it) { return it.concluido; }); // nada a refazer: fica concluída sozinha
        if (!er.concluido && ((antes && lanc[antes].fechou) || semErros)) { er.concluido = true; er.semErros = semErros; if (antes) er.ultimo = lanc[antes].ultimo; }
        itens.push(er);
      }
      itens = itens.concat(etapasTec[b.id] || []);
      bateria(i, n); revisao(i, n);
    });
    // Depois das metas do bloco (e da bateria, quando há): a revisão do bloco de 3 atrás. No último bloco não há.
    function revisao(i, n) {
      var rev = blocos[i - BLOCOS_ATE_REVISAO];
      if (!rev || n === N || !temQ[rev.id]) return;
      var chaveR = 'revisao|' + rev.id, sort = questoesDaEtapaPdf(chaveR), tem = candidatasRevisao(rev.id).length;
      itens.push(etapa('revisao', n, [rev], chaveR, { prog: tem > 0, qtd: sort ? sort.length : Math.min(QUESTOES_REVISAO_PDF, tem) || QUESTOES_REVISAO_PDF }));
    }
    function bateria(i, n) {
      if (n % 3 && n !== N) return;
      var grupo = blocos.slice(i - i % 3, n).filter(function (x) { return !feitosTec[x.id]; }); if (!grupo.some(function (x) { return temQ[x.id]; })) return;
      var ids = grupo.map(function (x) { return x.id; }), chaveB = 'bateria|' + ids.join(','), sorteadas = questoesDaEtapaPdf(chaveB), c = candidatasBateria(ids);
      itens.push(etapa('bateria', n, grupo, chaveB, { prog: c.qtd > 0, qtd: sorteadas ? sorteadas.length : c.qtd || QUESTOES_BATERIA_PDF, jaErradas: sorteadas ? db.bateriasPdf[chaveB].erradas || 0 : c.erradas.length, sorteada: !!sorteadas }));
    }
    var pendentes = itens.filter(function (it) { return !it.concluido; });
    return { blocos: N, numBaterias: 0, questoesPdf: true, totalPassos: N, gruposErros: { normais: [], final: null },
      itens: itens, pendentes: pendentes, progresso: progresso, concluido: N > 0 && !pendentes.length };
  }
  function planoPdfCom(disciplinaId, regraAntiga) {
    var blocos = blocosDe(disciplinaId), N = blocos.length, lanc = lancamentosPdf(), itens = [];
    var progresso = blocos.map(function (b) {
      var aulas = aulasDe(b.id);
      return { bloco: b, topicos: topicosDe(b.id), aulas: aulas, caderno: null, baterias: null,
        teoriaConcluida: aulas.length ? aulas.every(function (a) { return a.concluido; }) : !!(b.herancaTeoria && b.herancaTeoria.concluida) };
    });
    function etapa(parte, passo, i) {
      var b = blocos[i - 1], chave = parte + '|' + b.id, l = lanc[chave];
      return { tipo: 'pdf', parte: parte, passo: passo, indice: i, bloco: b, blocos: [b], chave: chave,
        feitas: l ? l.feitas : 0, acertos: l ? l.acertos : 0, erros: l ? l.erros : 0, ultimo: l ? l.ultimo : null, concluido: !!l };
    }
    function erradas(passo, ate, todos) {
      var de = todos ? 1 : Math.floor((ate - 1) / GRUPO_ERRADAS_PDF) * GRUPO_ERRADAS_PDF + 1, bs = blocos.slice(de - 1, ate);
      var chave = 'erradas|' + bs.map(function (b) { return b.id; }).join(','), l = lanc[chave];
      var origem = [], qtd = 0;
      bs.forEach(function (b) { ['impares', 'pares'].forEach(function (p) { var x = lanc[p + '|' + b.id]; origem.push(!!x); if (x) qtd += x.erros; }); });
      // Sem nenhum erro nas ímpares e pares do grupo, não há o que refazer: a etapa fica concluída sozinha.
      var semErros = origem.every(Boolean) && qtd === 0;
      return { tipo: 'pdf', parte: 'erradas', passo: passo, indice: ate, bloco: bs[bs.length - 1], blocos: bs, chave: chave, qtd: qtd,
        feitas: l ? l.feitas : 0, acertos: l ? l.acertos : 0, erros: l ? l.erros : 0, ultimo: l ? l.ultimo : null, concluido: !!l || semErros, semErros: semErros };
    }
    // Erradas dos blocos de..ate. Lançadas antes numa etapa que cobria esses blocos: concluídas.
    function erradasDe(passo, de, ate) {
      var bs = blocos.slice(de - 1, ate), ids = bs.map(function (b) { return b.id; }), propria = 'erradas|' + ids.join(',');
      var chave = lanc[propria] ? propria : Object.keys(lanc).filter(function (k) {
        var p = k.split('|'), outros = (p[1] || '').split(',');
        return p[0] === 'erradas' && ids.every(function (id) { return outros.indexOf(id) >= 0; });
      })[0] || propria;
      var l = lanc[chave], feitas = true, qtd = 0;
      ids.forEach(function (id) {
        var t = lanc['todas|' + id], i = lanc['impares|' + id], p = lanc['pares|' + id];
        if (!t && !(i && p)) feitas = false;
        [t, i, p].forEach(function (x) { if (x) qtd += x.erros; });
      });
      var semErros = feitas && qtd === 0; // nada a refazer: a etapa fica concluída sozinha
      return { tipo: 'pdf', parte: 'erradas', passo: passo, indice: ate, bloco: bs[bs.length - 1], blocos: bs, chave: propria, qtd: qtd,
        feitas: l ? l.feitas : 0, acertos: l ? l.acertos : 0, erros: l ? l.erros : 0, ultimo: l ? l.ultimo : null, concluido: !!l || semErros, semErros: semErros && !l };
    }
    function sequencia() {
      for (var n = 1; n <= N; n++) {
        var b = blocos[n - 1], fez = function (parte, k) { return !!lanc[parte + '|' + blocos[k - 1].id]; };
        itens.push({ tipo: 'teoria', passo: n, indice: n, bloco: b, topicos: progresso[n - 1].topicos, aulas: progresso[n - 1].aulas, concluido: progresso[n - 1].teoriaConcluida });
        // Último bloco: todas as questões numa etapa só. Se as ímpares dele já tinham sido lançadas, faltam só as pares.
        // Bloco que já foi o último (e teve todas as questões lançadas) não volta a pedir ímpares e pares.
        var emPartes = fez('impares', n) && !fez('todas', n);
        itens.push(etapa(fez('todas', n) || (n === N && !emPartes) ? 'todas' : 'impares', n, n));
        if (n > 1 && !fez('todas', n - 1)) itens.push(etapa('pares', n, n - 1));
        if (n === N && emPartes) itens.push(etapa('pares', n, n));
        if (n < N) { if (n % 2 === 1 && n > 2) itens.push(erradasDe(n, n - 2, n - 1)); continue; }
        if (N === 1 || N % 2 === 0) { itens.push(erradasDe(N, Math.max(1, N - 1), N)); continue; }
        // Número ímpar de blocos: as dos 3 últimos juntas; se as do par já foram lançadas, só as do último.
        var par = erradasDe(N, N - 2, N - 1);
        if (par.concluido && !par.semErros) { itens.push(par); itens.push(erradasDe(N, N, N)); }
        else itens.push(erradasDe(N, N - 2, N));
      }
    }
    if (!regraAntiga) sequencia();
    // Sequência antiga (até dez/2026), só para quem já tinha terminado por ela. As pares do último bloco não entravam.
    // Última linha: teoria e ímpares do último bloco e as erradas dos blocos que ainda não tiveram as suas (dez/2026: antes
    // eram as erradas de todos os blocos; quem já lançou essa etapa antiga continua com ela, concluída).
    for (var n = 1; regraAntiga && n <= N; n++) {
      itens.push({ tipo: 'teoria', passo: n, indice: n, bloco: blocos[n - 1], topicos: progresso[n - 1].topicos, aulas: progresso[n - 1].aulas, concluido: progresso[n - 1].teoriaConcluida });
      itens.push(etapa('impares', n, n));
      if (n === N) {
        var todas = N > GRUPO_ERRADAS_PDF ? erradas(N, N, true) : null;
        if (todas && lanc[todas.chave]) itens.push(todas);
        else if (!todas || !errosTodosDispensado(disciplinaId)) itens.push(erradas(n, n));
        continue;
      }
      if (n > 1) itens.push(etapa('pares', n, n - 1));
      if (n % GRUPO_ERRADAS_PDF === 0) itens.push(erradas(n, n));
    }
    var pendentes = itens.filter(function (it) { return !it.concluido; });
    return {
      blocos: N, numBaterias: 0, questoesPdf: true, totalPassos: N, gruposErros: { normais: [], final: null },
      itens: itens, pendentes: pendentes, progresso: progresso, concluido: N > 0 && !pendentes.length
    };
  }
  // Acerto nas questões do PDF de um conjunto de blocos (todas as partes).
  function acertoPdf(blocoIds) {
    var lanc = lancamentosPdf(), n = 0, a = 0;
    Object.keys(lanc).forEach(function (k) {
      var ids = k.split('|')[1].split(',');
      if (!ids.some(function (id) { return blocoIds.indexOf(id) >= 0; })) return;
      n += lanc[k].feitas; a += lanc[k].acertos;
    });
    return { n: n, pct: n ? a / n * 100 : null };
  }

  // Última meta do Modo Leitura: as questões com anotações (caderno da pasta de favoritadas, grupo "anotacoes"),
  // concluída quando uma sessão marca o caderno como finalizado. Matérias que já tinham terminado o Modo Leitura
  // antes desta etapa existir ficam dispensadas (disciplina.anotacoes = 'dispensada').
  function itemAnotacoes(disciplinaId, itens, sem) {
    var d = disciplina(disciplinaId);
    if (sem || !itens.length || (d && d.anotacoes === 'dispensada')) return null;
    var cad = cadernoFavorito(disciplinaId, 'anotacoes'), fim = null, feitas = 0;
    if (cad) db.sessoes.forEach(function (s) { (s.cadernos || []).forEach(function (l) {
      if (l.cadernoId !== cad.id) return;
      feitas += (Number(l.acertos) || 0) + (Number(l.erros) || 0);
      if (l.finalizado && (!fim || s.data > fim)) fim = s.data;
    }); });
    return { tipo: 'anotacoes', passo: itens[itens.length - 1].passo, caderno: cad, feitas: feitas, ultimo: fim, concluido: !!fim };
  }
  // Uma vez por matéria: quem já tinha concluído o Modo Leitura não ganha as metas novas (questões com anotações;
  // desde dez/2026, também o caderno de erros de todos os blocos) e não volta para o Modo Leitura por causa delas.
  var semErrosTodos = false; // só durante a verificação abaixo
  function errosTodosDispensado(disciplinaId) { var d = disciplina(disciplinaId); return semErrosTodos || !!(d && d.errosTodos === 'dispensada'); }
  function dispensarAnotacoesAntigas() {
    var mudou = false;
    db.disciplinas.forEach(function (d) {
      if (d.anotacoesVisto) return;
      d.anotacoesVisto = true; mudou = true;
      if (planoTeoria(d.id, true).concluido) d.anotacoes = 'dispensada';
    });
    db.disciplinas.forEach(function (d) {
      if (d.errosTodosVisto) return;
      d.errosTodosVisto = true; mudou = true;
      semErrosTodos = true;
      try { if (planoTeoria(d.id).concluido) d.errosTodos = 'dispensada'; } finally { semErrosTodos = false; }
    });
    // Questões do PDF (dez/2026: erradas na linha seguinte e todas as questões no último bloco): quem já terminou fica como está.
    db.disciplinas.forEach(function (d) {
      if (d.pdfRegraVisto) return;
      d.pdfRegraVisto = true; mudou = true;
      pdfRegraForcada = 'antiga';
      try { if (questoesPdf(d.id) && planoTeoria(d.id).concluido) d.pdfRegra = 'antiga'; } finally { pdfRegraForcada = null; }
    });
    // Idem para quem terminou pela sequência de antes das questões no programa (26/12/2026).
    db.disciplinas.forEach(function (d) {
      if (d.pdfRegraVisto2) return;
      d.pdfRegraVisto2 = true; mudou = true;
      pdfRegraForcada = 'anterior';
      try { if (!d.pdfRegra && questoesPdf(d.id) && planoTeoria(d.id).concluido) d.pdfRegra = 'anterior'; } finally { pdfRegraForcada = null; }
    });
    return mudou;
  }

  function planoTeoria(disciplinaId, semAnotacoes) {
    var dp = disciplina(disciplinaId);
    if (questoesPdf(disciplinaId) && !(simulando && dp.pdfDesde && simulandoEm < dp.pdfDesde)) return planoPdf(disciplinaId, semAnotacoes);
    return planoTec(disciplinaId);
  }
  function planoTec(disciplinaId) {
    var blocos = blocosDe(disciplinaId);
    var nb = numBaterias(disciplinaId);
    var atrasos = ATRASO_BATERIA.slice(0, nb);
    var N = blocos.length;
    var itens = [];
    var progresso = blocos.map(function (b) {
      var ts = topicosDe(b.id), aulas = aulasDe(b.id);
      var cad = cadernoDoBloco(b.id);
      return {
        bloco: b, topicos: ts, aulas: aulas,
        // A teoria do bloco é concluída pelas aulas; sem aulas cadastradas, segue como estava antes da troca.
        teoriaConcluida: aulas.length ? aulas.every(function (a) { return a.concluido; }) : !!(b.herancaTeoria && b.herancaTeoria.concluida),
        caderno: cad, baterias: cad ? bateriasCaderno(cad, nb) : null
      };
    });
    function itemErros(par, passo) {
      var cad = cadernoDoPar(disciplinaId, par.par);
      var st = cad ? statsCaderno(cad.id) : null;
      return {
        tipo: 'erros', passo: passo, par: par, caderno: cad,
        feitas: st ? Math.min(st.feitas, st.total) : 0, qtd: cad ? cad.totalQuestoes || 0 : 0,
        concluido: !!(st && st.completo)
      };
    }
    var grupos = gruposDeErros(disciplinaId);
    // Linha de cada par de erros: a seguinte à do 2º bloco (par k → linha 2k+1), ou a do 2º bloco se a seguinte for a última.
    function linhaDoPar(k) { var l = 2 * (k + 1) + 1; return l < N ? l : 2 * (k + 1); }
    var linhaComErros = {};
    grupos.normais.forEach(function (par, k) { linhaComErros[linhaDoPar(k)] = true; });
    if (grupos.final || grupos.normais.length === 1) linhaComErros[N] = true;
    // O processo termina na linha do último bloco: só os passos 1..N. As baterias que cairiam depois não entram
    // (as questões delas voltam no Modo Revisão). A bateria de erros de cada par fecha a linha do 2º bloco do par
    // (ou do último bloco, quando ele fica sozinho num par ímpar).
    for (var passo = 1; passo <= N; passo++) {
      if (passo <= N) {
        var pb = progresso[passo - 1];
        // Desde dez/2026 o Modo Leitura não tem mais favoritadas (no lugar, as erradas da tarefa anterior); a regra antiga só
        // vale ao reavaliar metas antigas.
        // Antes de iniciar um novo bloco (do 2º em diante), uma rodada das favoritadas de dúvida. Se a teoria do bloco já
        // começou, a rodada não é mais recomendada (mas continua aparecendo se foi concluída). As erradas 2x+ ficam para o
        // Modo Revisão: no Modo Leitura só aparecem as rodadas concluídas antes dessa regra, para não apagar o que foi feito.
        if (simulando && passo > 1) ORDEM_FAVORITAS.forEach(function (g) {
          var cf = cadernoFavorito(disciplinaId, g);
          var rod = cf ? rodadaFavorita(cf.id, pb.bloco.id) : null;
          // A rodada aparece no fim da linha anterior (passo - 1): só nas linhas sem bateria de erros (dez/2026).
          // Também não entra na linha 1 (começa na linha 2).
          if ((g !== GRUPO_FAVORITAS_LEITURA || passo - 1 < 2 || linhaComErros[passo - 1] || teoriaIniciada(pb.topicos) || aulasIniciadas(pb.aulas) || (pb.bloco.herancaTeoria && pb.bloco.herancaTeoria.iniciada)) && !(rod && rod.concluida)) return;
          itens.push({
            tipo: 'favoritas', passo: passo, indice: passo, bloco: pb.bloco, grupo: g, caderno: cf, rodada: rod,
            feitas: rod ? rod.feitas : 0, qtd: rod ? rod.total : null, concluido: !!(rod && rod.concluida)
          });
        });
        itens.push({ tipo: 'teoria', passo: passo, indice: passo, bloco: pb.bloco, topicos: pb.topicos, aulas: pb.aulas, concluido: pb.teoriaConcluida });
      }
      var ultima = passo === N;
      atrasos.forEach(function (atraso, k) {
        var i = passo - atraso;
        if (i < 1 || i > N) return;
        if (ultima && k > 1) return; // última linha: a 1ª bateria do último bloco e a 2ª do penúltimo
        var p = progresso[i - 1];
        var bat = p.baterias ? p.baterias[k] : null;
        itens.push({
          tipo: 'bateria', passo: passo, indice: i, bloco: p.bloco, numero: k + 1,
          caderno: p.caderno, bateria: bat, concluido: !!(bat && bat.concluida)
        });
      });
      // Erros do par: no fim da linha do 2º bloco do par (ex.: linha 2 = T02, 1ª do B02, 2ª do B01, erros B01 e B02).
      // Fica pronta quando o caderno de erros é todo resolvido. No Pós-Edital não há bateria de erros.
      // Na última linha, a bateria final: os erros dos blocos que ainda não tiveram bateria de erros.
      if (!grupos.normais.length) continue;
      if (ultima) {
        if (grupos.final) { if (!errosTodosDispensado(disciplinaId)) itens.push(itemErros(grupos.final, passo)); }
        else if (grupos.normais.length === 1) itens.push(itemErros(grupos.normais[0], passo));
      } else {
        // Desde dez/2026 os erros do par ficam na linha seguinte à do 2º bloco (par k → linha 2k+1): assim os 2 blocos
        // já têm 2 baterias feitas. Se essa linha for a última (número ímpar de blocos), fica na linha do 2º bloco.
        grupos.normais.forEach(function (par, k) { if (linhaDoPar(k) === passo) itens.push(itemErros(par, passo)); });
      }
    }
    // As questões com anotações saíram do Modo Leitura (dez/2026): o caderno de erros de todos os blocos é o fim.

    var pendentes = itens.filter(function (it) { return !it.concluido; });
    return {
      blocos: N, numBaterias: nb, totalPassos: itens.length ? itens[itens.length - 1].passo : 0, gruposErros: grupos,
      itens: itens, pendentes: pendentes, progresso: progresso,
      concluido: N > 0 && !pendentes.length
    };
  }

  function aulasIniciadas(aulas) {
    if (aulas.some(function (a) { return a.concluido; })) return true;
    var ids = aulas.map(function (a) { return a.id; });
    return !!ids.length && db.sessoes.some(function (s) { return (s.aulaIds || []).some(function (id) { return ids.indexOf(id) >= 0; }); });
  }

  function teoriaIniciada(topicos) {
    if (topicos.some(function (t) { return t.concluido; })) return true;
    var ids = topicos.map(function (t) { return t.id; });
    return db.sessoes.some(function (s) { return (s.topicoIds || []).some(function (id) { return ids.indexOf(id) >= 0; }); });
  }

  // ---------- Rodadas das favoritadas no Modo Leitura ----------
  // Os cadernos de favoritadas mudam sempre, então cada novo bloco tem a sua rodada (identificada pelo bloco), com contagem
  // própria e o total informado ao lançar. As linhas de sessão guardam rodada e totalRodada; o histórico nunca é apagado.
  function rodadaFavorita(cadernoId, blocoId, excetoSessaoId) {
    var r = { blocoId: blocoId, acertos: 0, erros: 0, feitas: 0, total: null, ultimo: null };
    var c = caderno(cadernoId);
    r.vazia = !!(c && (c.rodadasVazias || []).indexOf(blocoId) >= 0);
    db.sessoes.filter(function (s) { return s.id !== excetoSessaoId; }).sort(function (a, b) {
      return a.data === b.data ? (a.criadoEm || 0) - (b.criadoEm || 0) : (a.data < b.data ? -1 : 1);
    }).forEach(function (s) {
      (s.cadernos || []).forEach(function (l) {
        if (l.cadernoId !== cadernoId || l.rodada !== blocoId) return;
        r.acertos += Number(l.acertos) || 0;
        r.erros += Number(l.erros) || 0;
        if (l.totalRodada) r.total = l.totalRodada;
        r.ultimo = s.data;
      });
    });
    r.feitas = r.acertos + r.erros;
    r.concluida = r.vazia || (r.total > 0 && r.feitas >= r.total);
    return r;
  }

  function itensFavoritos(cadernoId) {
    var c = caderno(cadernoId), p = c && pasta(c.pastaId);
    if (!p || p.tipo !== 'favoritas' || c.grupo !== GRUPO_FAVORITAS_LEITURA) return null;
    var m = modoDeEstudo(p.disciplinaId);
    if (m.modo !== 'leitura') return null;
    return { plano: m.plano, itens: m.plano.itens.filter(function (it) { return it.tipo === 'favoritas' && it.grupo === c.grupo; }) };
  }

  // Rodada em que um novo lançamento deste caderno entra (null fora do Modo Leitura ou sem rodada pendente).
  function rodadaAberta(cadernoId) {
    var f = itensFavoritos(cadernoId);
    if (!f) return null;
    var it = f.itens.filter(function (i) { return !i.concluido; })[0];
    return it ? it.rodada : null;
  }

  // Rodada mostrada na aba Questões: a nova começa zerada quando chega a sua vez; até lá fica a última concluída.
  function rodadaExibida(cadernoId) {
    var f = itensFavoritos(cadernoId);
    if (!f || !f.itens.length) return null;
    var aberto = f.itens.filter(function (i) { return !i.concluido; })[0];
    var vez = f.plano.pendentes[0];
    if (aberto && (aberto.feitas || (vez && aberto.passo <= vez.passo))) return aberto;
    var feitos = f.itens.filter(function (i) { return i.concluido; });
    return feitos.length ? feitos[feitos.length - 1] : aberto || null;
  }

  // Sem questões para fazer nesta rodada: não vira sessão (não conta como dia de estudo nem avança o ciclo).
  function marcarRodadaVazia(cadernoId, blocoId, vazia) {
    var c = caderno(cadernoId);
    if (!c) return;
    var lista = (c.rodadasVazias || []).filter(function (id) { return id !== blocoId; });
    if (vazia) lista.push(blocoId);
    if (lista.length) c.rodadasVazias = lista; else delete c.rodadasVazias;
    salvar();
  }

  // O total informado por último vale para todas as linhas da rodada.
  function igualarTotaisRodada(s) {
    (s.cadernos || []).forEach(function (n) {
      if (!n.rodada || !n.totalRodada) return;
      db.sessoes.forEach(function (o) {
        (o.cadernos || []).forEach(function (l) {
          if (l.cadernoId === n.cadernoId && l.rodada === n.rodada) l.totalRodada = n.totalRodada;
        });
      });
    });
  }

  // ---------- Modo Revisão: ciclo simulado → favoritadas (dúvidas, erradas 2x+) → pontos fracos → resumo ----------
  // "anotacoes" virou o Caderno de Resumo (dez/2026): questões antigas com comentários, usadas para complementar o resumo.
  var GRUPOS_FAVORITAS = { duvidas: 'Questões em que fiquei em dúvida', erros2x: 'Questões que errei 2x ou mais', anotacoes: 'Caderno de Resumo' };
  // Regras novas do Modo Revisão, a partir desta data (as voltas anteriores seguem como foram feitas):
  //  - favoritadas: 2 metas de dúvidas e 1 de erradas 2x+, cada sessão lançada com o caderno conta 1 meta;
  //  - simulado por área (fila Área Fiscal → Fiscal e Controle → Todas) ou por prova (várias provas na mesma meta).
  var ATIVACAO_REVISAO2 = '2026-12-02';
  var METAS_FAVORITAS = { duvidas: 2, erros2x: 1 };
  var TIPOS_SIMULADO = [['fiscal', 'Área Fiscal', 'somente questões da área fiscal'], ['controle', 'Fiscal e Controle', 'questões das áreas fiscal e de controle'], ['todas', 'Todas as áreas', 'questões de todas as áreas']];
  function tipoSimulado(chave) { return TIPOS_SIMULADO.filter(function (t) { return t[0] === chave; })[0] || null; }
  // Sistema de simulados da matéria: 'area' (cadernos de N questões por área) ou 'prova' (uma prova por caderno; a meta junta provas até N).
  function simuladosDe(disciplinaId) {
    var d = disciplina(disciplinaId), s = d && d.simulados;
    return { sistema: s && s.sistema === 'prova' ? 'prova' : 'area', questoes: s && Number(s.questoes) > 0 ? Number(s.questoes) : SIMULADO_MINIMO };
  }
  var ORDEM_FAVORITAS = ['duvidas', 'erros2x']; // rodadas do Modo Leitura e etapas do Modo Revisão
  // Todos os grupos de cadernos da pasta de favoritadas; "anotacoes" é a última meta do Modo Leitura.
  var GRUPOS_TODOS = ['duvidas', 'erros2x', 'anotacoes'];
  // Etapa de leitura do resumo no Modo Revisão: vale para as voltas cujos pontos fracos terminaram a partir desta data.
  var ATIVACAO_RESUMO = '2026-11-19';
  var GRUPO_FAVORITAS_LEITURA = 'duvidas'; // no Modo Leitura as rodadas são só de dúvidas; os dois grupos valem no Modo Revisão
  var FRACOS_QUESTOES = 50, FRACOS_ASSUNTOS = 3;
  var SIMULADO_MINIMO = 50; // por volta: soma mínima de questões de simulado antes das favoritadas

  function cadernoFavorito(disciplinaId, grupo) {
    var pf = pastaFavoritas(disciplinaId);
    return pf ? cadernosDe(pf.id).filter(function (c) { return c.grupo === grupo; })[0] || null : null;
  }
  function grupoLivre(disciplinaId, excetoCadernoId) {
    var pf = pastaFavoritas(disciplinaId);
    var usados = pf ? cadernosDe(pf.id).filter(function (c) { return c.id !== excetoCadernoId && c.grupo; }).map(function (c) { return c.grupo; }) : [];
    return GRUPOS_TODOS.filter(function (g) { return usados.indexOf(g) < 0; })[0] || null;
  }

  // O estado é recalculado repassando as sessões em ordem (data e hora de lançamento); assim editar ou
  // excluir uma sessão no Histórico corrige a recomendação sozinho.
  //  - simulado: o caderno da vez fica concluído quando as questões lançadas nele alcançam o total; enquanto os
  //    cadernos concluídos na volta somarem menos de 50 questões, segue para o próximo simulado;
  //  - duvidas / erros2x: concluídas quando uma sessão marca o caderno como finalizado;
  //  - fracos: concluída com 50 questões dos pontos fracos ou 3 assuntos diferentes (ou todos, se houver menos de 3).
  // Matéria sem pontos fracos nas Estatísticas pula a etapa de fracos.
  function planoRevisao(disciplinaId) {
    var ps = pastaSimulado(disciplinaId);
    var cfg = simuladosDe(disciplinaId), minimo = cfg.questoes, porProva = cfg.sistema === 'prova';
    var simulados = ps ? cadernosDe(ps.id) : [];
    // Grupo de matérias: entram também os simulados que as matérias dele já tinham (e as favoritadas, enquanto o grupo não tiver as suas).
    var doGrupo = idsDaUnidade(disciplinaId).slice(1);
    var fontes = fontesRevisao(disciplinaId); // antes de o grupo valer, a matéria usa os cadernos de revisão cadastrados nele
    fontes.forEach(function (id) { var p = pastaSimulado(id); if (p) simulados = simulados.concat(cadernosDe(p.id)); });
    function favoritaDe(g) { return cadernoFavorito(disciplinaId, g) || fontes.map(function (id) { return cadernoFavorito(id, g); }).filter(Boolean)[0] || null; }
    var ORDEM_TIPO = { fiscal: 1, controle: 2, todas: 3 };
    // Fila de simulados: por área, do mais específico para o mais amplo (sem tipo vem antes, como era); por prova, na ordem da lista.
    function fila() {
      return simulados.slice().sort(function (a, b) {
        return (porProva ? 0 : (ORDEM_TIPO[a.tipoSimulado] || 0) - (ORDEM_TIPO[b.tipoSimulado] || 0)) || (a.ordem || 0) - (b.ordem || 0);
      });
    }
    var fav = { duvidas: favoritaDe('duvidas'), erros2x: favoritaDe('erros2x') };
    // Candidatos já ordenados pela prioridade (erro ajustado × relevância); os revistos ficam de fora até o mês seguinte.
    var fracos = (window.Estatisticas ? Estatisticas.pontosFracos(disciplinaId) : []).filter(function (t) { return !t.revisto; });
    var guardada = db.metaFracos[disciplinaId] || null;
    var metaAssuntos = Math.min(FRACOS_ASSUNTOS, fracos.length);
    var sessoes = db.sessoes.filter(function (s) { return s.disciplinaId === disciplinaId; }).sort(function (a, b) {
      return a.data === b.data ? (a.criadoEm || 0) - (b.criadoEm || 0) : (a.data < b.data ? -1 : 1);
    });
    var acum = {}, hoje = UI.hoje(), concluidos = {}, contado = {};
    var est = { etapa: 'simulado', rodada: 1, somaSimulado: 0, metasFav: 0, fracosQuestoes: 0, fracosAssuntos: {}, fracosConcluidos: {}, fracosPorAssunto: {} };
    var sessoesEtapa = []; // ids das sessões lançadas desde que a etapa atual começou
    var historico = []; // etapas já concluídas: { rodada, tipo, caderno?, questoes?, assuntos?, meta? }
    // Cadernos automáticos (pontos fracos, resumo) só para matéria que está de fato no Modo Revisão.
    var podeCriar = !mesclado && !simulando && modoDeEstudo(disciplinaId).modo === 'revisao' && materiaNoCiclo(disciplinaId) === disciplinaId;
    // O que já foi feito dos simulados das matérias antes de elas entrarem no grupo.
    if (doGrupo.length) {
      db.sessoes.forEach(function (s) {
        if (doGrupo.indexOf(s.disciplinaId) >= 0) (s.cadernos || []).forEach(function (l) { if (l.cadernoId) acum[l.cadernoId] = (acum[l.cadernoId] || 0) + (l.acertos || 0) + (l.erros || 0); });
      });
      simulados.forEach(function (c) { if (c.totalQuestoes > 0 && (acum[c.id] || 0) >= c.totalQuestoes) concluidos[c.id] = true; });
    }

    // Simulados que a sessão completou (questões lançadas alcançam o total). Só contam na volta se a etapa for a de simulado.
    function marcarSimulados() {
      simulados.forEach(function (c) {
        if (concluidos[c.id] || !(c.totalQuestoes > 0) || (acum[c.id] || 0) < c.totalQuestoes) return;
        concluidos[c.id] = true;
        if (est.etapa === 'simulado') { historico.push({ rodada: est.rodada, tipo: 'simulado', caderno: c }); est.somaSimulado += c.totalQuestoes; }
      });
    }
    function proximaVolta() { est.etapa = 'simulado'; est.rodada++; est.somaSimulado = 0; }

    function avancar(s) {
      var mudou = true;
      while (mudou) {
        mudou = false;
        if (est.etapa === 'simulado') {
          if (est.somaSimulado >= minimo) { est.etapa = 'duvidas'; est.metasFav = 0; mudou = true; }
        } else if (est.etapa === 'duvidas' || est.etapa === 'erros2x') {
          var cad = fav[est.etapa];
          var linhas = s && cad ? (s.cadernos || []).filter(function (l) { return l.cadernoId === cad.id; }) : [];
          var fim = linhas.some(function (l) { return l.finalizado; });
          var nova = s && s.data >= ATIVACAO_REVISAO2;
          // Regra nova: cada sessão lançada com o caderno conta 1 meta (qualquer quantidade de questões).
          var chaveContado = s ? s.id + '|' + est.etapa + '|' + est.rodada : '';
          if (nova && linhas.length && !contado[chaveContado]) {
            contado[chaveContado] = true; est.metasFav++;
            historico.push({ rodada: est.rodada, tipo: est.etapa, caderno: cad, meta: est.metasFav, de: METAS_FAVORITAS[est.etapa], data: s.data });
          }
          // Regra antiga (antes da data): a etapa terminava ao marcar "Finalizei este caderno".
          var pronto = nova ? est.metasFav >= METAS_FAVORITAS[est.etapa] : fim;
          if (pronto) {
            if (!nova) historico.push({ rodada: est.rodada, tipo: est.etapa, caderno: cad });
            est.etapa = est.etapa === 'duvidas' ? 'erros2x' : 'fracos'; est.metasFav = 0;
            est.fracosQuestoes = 0; est.fracosAssuntos = {}; est.fracosConcluidos = {}; est.fracosPorAssunto = {};
            mudou = true;
          }
        } else if (est.etapa === 'fracos') {
          // Termina quando os 3 assuntos da meta têm o caderno marcado como terminado. Rodada sem meta guardada
          // (antiga): vale terminar 3 assuntos quaisquer.
          var trio = guardada && guardada.rodada === est.rodada ? guardada.assuntos : null;
          var feitos = Object.keys(est.fracosConcluidos);
          var prontoF = trio ? trio.length && trio.every(function (a) { return est.fracosConcluidos[a.chave]; })
            : feitos.length >= Math.max(1, metaAssuntos);
          var semNada = trio ? !trio.length : !fracos.length;
          if (semNada || prontoF) {
            if (!semNada) historico.push({ rodada: est.rodada, tipo: 'fracos', questoes: est.fracosQuestoes, assuntos: feitos.length });
            // Depois dos pontos fracos, o resumo (só nas voltas que chegaram aqui depois da criação desta etapa).
            if ((s ? s.data : hoje) >= ATIVACAO_RESUMO) { est.etapa = 'resumo'; est.resumoDe = s ? s.id : null; }
            else proximaVolta();
            mudou = true;
          }
        } else if (est.etapa === 'resumo') {
          // Concluída por uma sessão de resumo lançada depois (não a mesma que fechou os pontos fracos).
          if (s && s.resumo && s.id !== est.resumoDe) {
            historico.push({ rodada: est.rodada, tipo: 'resumo', data: s.data });
            proximaVolta(); mudou = true;
          }
        }
      }
    }

    sessoes.forEach(function (s) {
      var etapaAntes = est.etapa, voltaAntes = est.rodada;
      (s.cadernos || []).forEach(function (l) {
        var n = (l.acertos || 0) + (l.erros || 0);
        if (l.cadernoId) acum[l.cadernoId] = (acum[l.cadernoId] || 0) + n;
        if (etapaAntes === 'fracos' && l.assunto) {
          if (n > 0) {
            est.fracosQuestoes += n; est.fracosAssuntos[l.assunto.chave] = l.assunto.nome;
            est.fracosPorAssunto[l.assunto.chave] = (est.fracosPorAssunto[l.assunto.chave] || 0) + n;
          }
          if (l.finalizado) est.fracosConcluidos[l.assunto.chave] = true;
        }
      });
      marcarSimulados();
      avancar(s);
      if (est.etapa === etapaAntes && est.rodada === voltaAntes) sessoesEtapa.push(s.id); else sessoesEtapa = [];
    });
    avancar(null);

    // Os 3 assuntos da meta são escolhidos quando a etapa começa e ficam guardados até serem concluídos.
    // Cada um tem o seu caderno na pasta "Cadernos de Pontos Fracos" (criado aqui; o mesmo é reaproveitado se o assunto voltar).
    var trioAtual = [];
    if (est.etapa === 'fracos') {
      if (!(guardada && guardada.rodada === est.rodada)) {
        guardada = { rodada: est.rodada, assuntos: fracos.slice(0, FRACOS_ASSUNTOS).map(function (t) {
          return { chave: t.chave, nome: t.nome, codigo: t.codigo || '', caminho: (t.caminho || []).slice() };
        }) };
        if (guardada.assuntos.length && podeCriar) { db.metaFracos[disciplinaId] = guardada; salvar(); }
      }
      trioAtual = guardada.assuntos.map(function (a) {
        var info = (window.Estatisticas ? Estatisticas.assunto(disciplinaId, a.chave) : null) || {};
        return Object.assign({}, info, a, { concluido: !!est.fracosConcluidos[a.chave], questoes: est.fracosPorAssunto[a.chave] || 0, caderno: cadernoDoFraco(disciplinaId, a, podeCriar) });
      });
    }
    // Resumo: o Caderno de Resumo (grupo "anotacoes" das favoritadas) é criado quando a etapa chega, se não existir.
    var cadResumo = favoritaDe('anotacoes');
    if (est.etapa === 'resumo' && !cadResumo && podeCriar) {
      var pf = pastaFavoritas(disciplinaId);
      if (pf) cadResumo = criarCaderno(pf.id, { nome: GRUPOS_FAVORITAS.anotacoes, grupo: 'anotacoes' });
    }

    // Simulados da meta: por área, o próximo caderno da fila; por prova, as provas que somam o mínimo (todas na mesma meta).
    var pendentes = fila().filter(function (c) { return !concluidos[c.id]; });
    // Fora da etapa de simulado, a conta é a da próxima volta (começa do zero).
    var falta = est.etapa === 'simulado' ? Math.max(0, minimo - est.somaSimulado) : minimo, daMeta = [];
    if (porProva) {
      var somaP = 0;
      for (var ip = 0; ip < pendentes.length && somaP < falta; ip++) { daMeta.push(pendentes[ip]); somaP += pendentes[ip].totalQuestoes || 0; }
    } else if (pendentes[0]) daMeta.push(pendentes[0]);
    function feitasDe(c) { return Math.min(acum[c.id] || 0, c.totalQuestoes || 0); }
    var somaMeta = daMeta.reduce(function (s, c) { return s + (c.totalQuestoes || 0); }, 0);
    // Tipo da vez (por área): o do próximo caderno; sem caderno pendente, o do último concluído (ou Área Fiscal).
    var ultimoTipo = null;
    historico.forEach(function (h) { if (h.tipo === 'simulado' && h.caderno && h.caderno.tipoSimulado) ultimoTipo = h.caderno.tipoSimulado; });
    var tipoDaVez = porProva ? null : (pendentes[0] ? pendentes[0].tipoSimulado || null : ultimoTipo || 'fiscal');

    // O que ainda falta nesta volta, na ordem. A primeira é a etapa atual.
    var faltam = [];
    if (est.etapa === 'simulado') {
      if (porProva) faltam.push({ tipo: 'simulado', caderno: daMeta[0] || null, cadernos: daMeta, feitas: daMeta.reduce(function (s, c) { return s + feitasDe(c); }, 0), total: somaMeta, porProva: true });
      else {
        var soma = est.somaSimulado, ind = 0;
        while (soma < minimo) {
          var prox = pendentes[ind] || null;
          faltam.push({ tipo: 'simulado', caderno: prox, cadernos: prox ? [prox] : [], feitas: prox ? feitasDe(prox) : 0, total: prox ? prox.totalQuestoes || 0 : 0 });
          if (!prox || !prox.totalQuestoes) break;
          soma += prox.totalQuestoes; ind++;
        }
      }
    }
    function metasFav(tipo) {
      var n = METAS_FAVORITAS[tipo], ja = est.etapa === tipo ? est.metasFav : 0;
      for (var k = ja + 1; k <= n; k++) faltam.push({ tipo: tipo, caderno: fav[tipo], meta: k, de: n });
    }
    if (est.etapa === 'simulado' || est.etapa === 'duvidas') metasFav('duvidas');
    if (est.etapa === 'simulado' || est.etapa === 'duvidas' || est.etapa === 'erros2x') metasFav('erros2x');
    if (est.etapa === 'fracos' ? trioAtual.length : fracos.length && est.etapa !== 'resumo') faltam.push({ tipo: 'fracos', trio: est.etapa === 'fracos' ? trioAtual : null });
    faltam.push({ tipo: 'resumo', caderno: cadResumo });
    return {
      historico: historico, faltam: faltam, sessoesEtapa: sessoesEtapa,
      etapa: est.etapa, rodada: est.rodada,
      sistemaSimulado: cfg.sistema, simuladosMeta: daMeta, simuladosMetaTotal: somaMeta, tipoSimulado: tipoDaVez,
      simulado: daMeta[0] || null, simuladoFeitas: daMeta[0] ? feitasDe(daMeta[0]) : 0, feitasDe: feitasDe,
      simuladosConcluidos: Object.keys(concluidos).length, simulados: simulados, simuladosPendentes: pendentes, simuladoConcluido: function (c) { return !!concluidos[c.id]; },
      somaSimulado: est.somaSimulado, minimoSimulado: minimo,
      favoritas: fav, metasFav: est.metasFav, metasFavMeta: METAS_FAVORITAS[est.etapa] || 0,
      fracos: fracos, cadernoResumo: cadResumo,
      fracosQuestoes: est.fracosQuestoes, fracosAssuntos: est.fracosAssuntos,
      metaQuestoes: FRACOS_QUESTOES, metaAssuntos: metaAssuntos,
      trio: trioAtual // assuntos da meta de pontos fracos (etapa atual): { chave, nome, caminho, concluido, questoes, caderno, ... }
    };
  }

  // ---------- Andamento da meta atual (quadradinhos, tempo e assuntos) ----------
  // { unidade, qtd (0 = total desconhecido), feitas, certas, erradas, segundos, assuntos: [{ nome, sub }] }. Tudo sai das sessões lançadas.
  function andamentoMeta(disciplinaId) {
    var m = modoDeEstudo(disciplinaId), r = { unidade: 'questoes', qtd: 0, feitas: 0, certas: 0, erradas: 0, segundos: 0, assuntos: [] };
    var unidade = idsDaUnidade(disciplinaId);
    function ordenadas() {
      return db.sessoes.filter(function (s) { return unidade.indexOf(s.disciplinaId) >= 0; }).sort(function (a, b) {
        return a.data === b.data ? (a.criadoEm || 0) - (b.criadoEm || 0) : (a.data < b.data ? -1 : 1);
      });
    }
    function n(l) { return (Number(l.acertos) || 0) + (Number(l.erros) || 0); }
    // Soma as linhas que são da meta. inicio/qtd: o pedaço do caderno (bateria); sessão que passa de uma bateria para
    // outra é dividida na proporção. O tempo da sessão também é dividido pelas questões, quando ela tem outros cadernos.
    function somar(ehDaMeta, inicio, qtd) {
      var ate = 0, certas = 0, feitas = 0, seg = 0, fim = qtd ? inicio + qtd : Infinity;
      ordenadas().forEach(function (s) {
        var ls = s.cadernos || [], totalS = ls.reduce(function (x, l) { return x + n(l); }, 0);
        ls.forEach(function (l) {
          var q = n(l);
          if (!q || !ehDaMeta(l, s)) return;
          var dentro = Math.max(0, Math.min(ate + q, fim) - Math.max(ate, inicio));
          ate += q;
          certas += (Number(l.acertos) || 0) * dentro / q; feitas += dentro; seg += (Number(s.segundos) || 0) * dentro / totalS;
        });
      });
      r.certas += Math.round(certas); r.feitas += feitas; r.erradas = r.feitas - r.certas; r.segundos += Math.round(seg);
    }
    function incluir(nome, sub) {
      nome = String(nome || '').trim().replace(/\.\s*$/, '');
      if (nome && !r.assuntos.some(function (a) { return a.nome === nome; })) r.assuntos.push({ nome: nome, sub: !!sub });
    }
    function doCaderno(c) { if (c) String(c.assunto || '').split(/\s*;\s*/).forEach(function (x) { incluir(x); }); }
    // Os assuntos cadastrados na Teoria, sem os subtópicos do último nível de cada um: 1, 1.1, 1.2 → só o 1;
    // 2, 2.1, 2.1.1, 2.2 → 2, 2.1 e 2.2. Bloco sem assuntos cadastrados: os nomes das aulas.
    function dosBlocos(bs, so) { // so: etapa de um PDF só — sem assuntos no bloco, vale o nome dele

      var arv = arvoreIncidencia(disciplinaId), idsMeta = bs.map(function (b) { return b.id; }), deOutro = {};
      blocosDe(disciplinaId).forEach(function (b) {
        if (idsMeta.indexOf(b.id) < 0) topicosDe(b.id).forEach(function (t) { if (t.tec) deOutro[t.tec.chave] = true; });
      });
      function niveis(no) { return no.filhos.reduce(function (n, f) { return Math.max(n, 1 + niveis(f)); }, 0); }
      function descer(no, prof, ultimo) {
        incluir(no.nome, prof > 0);
        if (prof + 1 < ultimo) no.filhos.forEach(function (f) { if (!deOutro[f.chave]) descer(f, prof + 1, ultimo); });
      }
      bs.forEach(function (b) {
        var ts = topicosDe(b.id), chaves = ts.filter(function (t) { return t.tec; }).map(function (t) { return t.tec.chave; });
        ts.forEach(function (t) {
          // Subtópico cadastrado junto com o tópico dele: quem decide se ele aparece é o tópico.
          if (t.tec && chaves.some(function (c) { return t.tec.chave.indexOf(c + ' > ') === 0; })) return;
          var no = arv && t.tec && arv.nos[t.tec.chave];
          if (no) descer(no, 0, niveis(no)); else incluir(t.nome);
        });
        // "Aula 02 - Balanço patrimonial" → "Balanço patrimonial"; nome genérico ("Aula 02") fica como está.
        if (!ts.length) (so ? [so] : aulasDe(b.id)).forEach(function (a) {
          incluir(String(a.nome || '').replace(/^\s*aula\s*\d+\s*[-–—:.]\s*(?=\S)/i, '').replace(/(\S)\s*[-–—]\s*aula\s*\d+\s*\.?\s*$/i, '$1'));
        });
      });
    }
    if (m.modo === 'revisao') {
      var p = planoRevisao(disciplinaId);
      if (p.etapa === 'simulado') {
        p.simuladosMeta.forEach(function (c) {
          if (c.totalQuestoes) { r.qtd += c.totalQuestoes; somar(function (l) { return l.cadernoId === c.id; }, 0, c.totalQuestoes); }
        });
        if (p.simuladosMeta.length) incluir('Todos os assuntos');
      } else if (p.etapa === 'fracos') {
        var chaves = p.trio.map(function (a) { return a.chave; });
        somar(function (l, s) { return !!l.assunto && chaves.indexOf(l.assunto.chave) >= 0 && p.sessoesEtapa.indexOf(s.id) >= 0; }, 0, 0);
        p.trio.forEach(function (a) { incluir(a.nome); });
      } else if (p.favoritas[p.etapa]) doCaderno(p.favoritas[p.etapa]); // cada sessão é 1 meta: começa sempre do zero
      return r;
    }

    var it = m.plano && m.plano.pendentes[0];
    if (!it) return r;
    // As favoritadas antes de um bloco são dos blocos já estudados, não dele: vale o assunto do caderno.
    if (it.tipo !== 'favoritas') dosBlocos(it.tipo === 'erros' ? it.par.blocos : it.blocos || (it.bloco ? [it.bloco] : []), it.aula);
    if (it.tipo === 'teoria') {
      var ids = it.aulas.map(function (a) { return a.id; }), comPag = it.aulas.filter(totalPaginas);
      if (comPag.length) {
        r.unidade = 'paginas';
        comPag.forEach(function (a) { var l = leituraAula(a); r.qtd += l.total; r.feitas += a.concluido ? l.total : l.lidas; });
      } else if (it.aulas.length > 1) {
        r.unidade = 'aulas'; r.qtd = it.aulas.length; r.feitas = it.aulas.filter(function (a) { return a.concluido; }).length;
      }
      db.sessoes.forEach(function (s) {
        if (s.tipo !== 'teoria' || !(s.aulaIds || []).length) return;
        var k = s.aulaIds.filter(function (id) { return ids.indexOf(id) >= 0; }).length;
        r.segundos += Math.round((Number(s.segundos) || 0) * k / s.aulaIds.length);
      });
    } else if (it.tipo === 'pdf') {
      r.qtd = it.prog || it.parte === 'erradas' ? it.qtd : 0;
      somar(function (l) { return !!l.pdf && chavePdfAtual(l.pdf.chave) === it.chave; }, 0, 0);
      // No programa, os quadradinhos seguem as respostas na hora, mesmo antes de lançar.
      if (it.prog) { var sp = situacaoPdf(it.chave); r.certas = Math.max(r.certas, sp.certas); r.erradas = Math.max(r.erradas, sp.erradas); r.feitas = r.certas + r.erradas; }
    } else if (it.caderno) {
      var ca = it.caderno, b = it.tipo === 'bateria' ? it.bateria : null;
      if (!r.assuntos.length) doCaderno(ca);
      r.qtd = b ? b.qtd || 0 : it.tipo === 'anotacoes' ? ca.totalQuestoes || 0 : it.qtd || 0;
      if (b && !b.qtd) return r;
      somar(function (l) { return l.cadernoId === ca.id && (it.tipo !== 'favoritas' || l.rodada === it.bloco.id); }, b ? b.ate - b.qtd : 0, r.qtd);
    }
    return r;
  }

  // Caderno do ponto fraco na pasta "Cadernos de Pontos Fracos" (um por assunto; criar = cria se ainda não existir).
  function cadernoDoFraco(disciplinaId, a, criar) {
    var pf = pastaFracos(disciplinaId);
    if (!pf) return null;
    var c = null;
    [disciplinaId].concat(fontesRevisao(disciplinaId)).forEach(function (id) {
      var p = pastaFracos(id);
      if (p && !c) c = cadernosDe(p.id).filter(function (x) { return x.fraco && x.fraco.chave === a.chave; })[0] || null;
    });
    if (!c && criar) {
      c = criarCaderno(pf.id, { nome: a.nome, assunto: (a.caminho || []).join(' › ') });
      c.fraco = { chave: a.chave, nome: a.nome };
      salvar();
    }
    return c;
  }

  function metaFracosDe(disciplinaId) { return db.metaFracos[disciplinaId] || null; }

  function excluirCaderno(id) {
    remover('cadernos', function (c) { return c.id === id; });
    salvar();
  }

  // ---------- Sessões de estudo ----------
  function sessao(id) { return buscar(db.sessoes, id); }

  // tipo: 'teoria' | 'questoes' | 'revisao' (revisão = questões dos pontos fracos; conta como questões normais)
  //       | 'anki' (só tempo, sem matéria: soma nas horas e na meta semanal, mas não dá XP nem conta como dia estudado)
  function limparCamposSessao(campos) {
    var tipo = ['teoria', 'questoes', 'revisao', 'anki'].indexOf(campos.tipo) >= 0 ? campos.tipo : 'questoes';
    var teoria = tipo === 'teoria';
    return {
      data: campos.data,
      disciplinaId: tipo === 'anki' ? null : campos.disciplinaId,
      segundos: Math.max(0, Math.round(Number(campos.segundos) || 0)),
      tipo: tipo,
      topicoIds: teoria ? (campos.topicoIds || []).slice() : [],
      aulaIds: teoria ? (campos.aulaIds || []).slice() : [],
      // Leitura do resumo da matéria (etapa do Modo Revisão).
      resumo: teoria && !!campos.resumo,
      // Leitura na aba Lei Seca: o nome da lei (só tempo; as respostas ficam na própria aba).
      lei: teoria && campos.lei ? String(campos.lei) : '',
      // Páginas lidas de cada aula (PDF) nesta sessão: { aulaId: n }.
      paginas: teoria ? (function () {
        var p = {}, o = campos.paginas || {};
        for (var id in o) if (Number(o[id]) > 0 && (campos.aulaIds || []).indexOf(id) >= 0) p[id] = Math.round(Number(o[id]));
        return p;
      })() : {},
      // finalizado: caderno de favoritadas terminado nesta sessão; assunto: questões avulsas de um ponto fraco (Revisão).
      cadernos: teoria ? [] : (campos.cadernos || []).map(function (c) {
        var l = { cadernoId: c.cadernoId || null, acertos: Number(c.acertos) || 0, erros: Number(c.erros) || 0 };
        if (c.finalizado && (c.cadernoId || c.assunto)) l.finalizado = true; // caderno de favoritadas ou de ponto fraco terminado
        if (c.rodada && c.cadernoId) { l.rodada = c.rodada; l.totalRodada = Number(c.totalRodada) || 0; }
        if (c.assunto && !c.cadernoId) l.assunto = { chave: c.assunto.chave, nome: c.assunto.nome };
        // Questões do próprio PDF (Modo Leitura sem TEC): a etapa que a linha conclui.
        // prog = respondidas no programa; fim = com elas, a etapa fechou.
        if (c.pdf && c.pdf.chave && !c.cadernoId) { l.pdf = { chave: c.pdf.chave, parte: c.pdf.parte || '' }; if (c.pdf.prog) l.pdf.prog = true; if (c.pdf.fim) l.pdf.fim = true; }
        return l;
      }),
      revisados: tipo === 'revisao' ? (campos.revisados || []).slice() : [], // [{ chave, nome }] dos assuntos marcados como revistos
      anotacao: (campos.anotacao || '').trim()
    };
  }

  // ---------- Pontos fracos revistos ----------
  // Um assunto revisto no mês M fica fora das recomendações até chegar o histórico do mês M (importado no mês
  // seguinte). Aí volta a ser avaliado: se continuar fraco, pode ser recomendado de novo.
  function revisto(disciplinaId, chave) {
    var m = registroRevisto(disciplinaId, chave);
    if (!m) return null;
    var mes = String(m.data || '').slice(0, 7);
    return db.importacoes.some(function (i) { return mesImportacao(i) >= mes; }) ? null : m;
  }
  // Marca guardada (mesmo vencida): para avaliar o assunto só com o histórico de depois da revisão.
  // Matéria de um grupo: vale também a marca feita no grupo, que é quem lança as revisões.
  function registroRevisto(disciplinaId, chave) {
    var d = disciplina(disciplinaId);
    return db.revistos[disciplinaId + '|' + chave] || (d && d.grupoId && db.revistos[d.grupoId + '|' + chave]) || null;
  }

  function marcarRevisto(disciplinaId, chave, marcado, data) {
    var k = disciplinaId + '|' + chave;
    if (marcado) {
      if (!revisto(disciplinaId, chave)) db.revistos[k] = { data: data || UI.hoje(), ate: fimUltimaImportacao() };
    } else {
      delete db.revistos[k];
    }
    salvar();
  }

  // Lançar um estudo da matéria que está "na vez" do ciclo avança o ciclo.
  function criarSessao(campos) {
    var s = limparCamposSessao(campos);
    s.id = novoId();
    s.criadoEm = Date.now();
    // Só o lançamento feito pela meta avança o ciclo; o "+ Estudo extra" e os botões das abas não.
    var atual = campos.daMeta ? itemAtualCiclo() : null;
    var daVez = !!(atual && atual.disciplinaId === s.disciplinaId);
    var foto = daVez ? fotoMeta(s.disciplinaId, s.aulaIds) : null; // o plano como estava antes do lançamento
    db.sessoes.push(s);
    igualarTotaisRodada(s);
    if (daVez) {
      // Guarda em que posição do ciclo a sessão foi lançada (para mostrar o que foi feito em cada matéria do ciclo).
      s.ciclo = { itemId: atual.id, volta: db.ciclo.voltas || 0, posicao: db.ciclo.posicaoAtual, modo: foto.modo, regra: REGRA_META };
      metaEmAberto = { sessaoId: s.id, foto: foto };
      s.ciclo.concluida = avaliarFoto(s, foto);
      // Sessão com mais de uma meta (leitura e, na sequência, as questões do PDF): o ciclo só anda no último lançamento.
      if (!campos.continua) avancarCiclo(1);
    }
    salvar();
    return s;
  }

  // ---------- Erradas da tarefa anterior (Modo Revisão e, desde dez/2026, Modo Leitura) ----------
  // Os links das questões erradas numa tarefa do Modo Revisão (simulado, favoritadas, pontos fracos) são refeitos antes da
  // tarefa seguinte da matéria. Errou de novo: volta antes da próxima. Comum a todas as fases (ids de matéria são únicos).
  // db.refazer.itens: 'disciplinaId|numero' -> { d, num, link, sessaoId, criadoEm, u, tent: [{ t, ok }], fora }
  // db.refazer.dispensadas: sessaoId -> quando (tarefa com erros cujos links você decidiu não colar)
  function numerosTec(texto) {
    var r = [], m, re = /tecconcursos\.com\.br\/questoes\/(\d+)|(?:^|[\s,;])(\d{5,9})(?=$|[\s,;])/g;
    texto = String(texto || '');
    while ((m = re.exec(texto))) { var n = m[1] || m[2]; if (r.indexOf(n) < 0) r.push(n); }
    return r;
  }
  function linkQuestaoTec(num) { return 'https://www.tecconcursos.com.br/questoes/' + num; }
  // Última tarefa de questões lançada da matéria (o que separa uma "rodada" de erradas da seguinte).
  function ultimaTarefaQuestoes(disciplinaId) {
    var u = null, ids = idsDaUnidade(disciplinaId);
    db.sessoes.forEach(function (s) {
      if (ids.indexOf(s.disciplinaId) < 0 || s.tipo === 'teoria' || s.tipo === 'anki' || !(s.cadernos || []).some(function (l) { return !l.pdf; })) return;
      if (!u || (s.criadoEm || 0) > (u.criadoEm || 0)) u = s;
    });
    return u;
  }
  // Questões do PDF não têm link no TEC: elas são refeitas na etapa "Erradas do PDF".
  function errosDaSessao(s) { return (s && s.cadernos || []).reduce(function (n, l) { return n + (l.pdf ? 0 : Number(l.erros) || 0); }, 0); }
  function adicionarErradas(disciplinaId, sessaoId, texto) {
    var nums = numerosTec(texto), agora = Date.now(), novas = 0;
    nums.forEach(function (n) {
      var k = disciplinaId + '|' + n, x = db.refazer.itens[k];
      if (x && !x.fora) {
        // Já estava na lista: se tinha acertado, volta a ficar pendente (errou de novo numa tarefa).
        var ult = x.tent[x.tent.length - 1];
        if (ult && ult.ok) { x.tent.push({ t: agora, ok: false, nova: true }); x.u = agora; novas++; }
        return;
      }
      db.refazer.itens[k] = { d: disciplinaId, num: n, link: linkQuestaoTec(n), sessaoId: sessaoId || null, criadoEm: agora, u: agora, tent: [] };
      novas++;
    });
    if (sessaoId) delete db.refazer.dispensadas[sessaoId];
    salvar();
    return { lidas: nums.length, novas: novas };
  }
  // Situação de cada questão desde a última tarefa de questões da matéria:
  //  pendente = ainda não refeita nesta rodada (nova, ou errada de novo numa rodada anterior);
  //  feita = refeita nesta rodada (ok = acertou). As acertadas em rodadas anteriores saem da lista.
  function erradasParaRefazer(disciplinaId) {
    var ult = ultimaTarefaQuestoes(disciplinaId), corte = ult ? ult.criadoEm || 0 : 0, lista = [], ids = idsDaUnidade(disciplinaId);
    Object.keys(db.refazer.itens).forEach(function (k) {
      var x = db.refazer.itens[k];
      if (ids.indexOf(x.d) < 0 || x.fora) return;
      var reais = x.tent.filter(function (t) { return !t.nova; }), u = reais[reais.length - 1];
      var nestaRodada = u && u.t > corte;
      if (u && u.ok && !nestaRodada && x.tent[x.tent.length - 1] === u) return; // acertou antes desta rodada: resolvida
      lista.push({ chave: k, num: x.num, link: x.link, criadoEm: x.criadoEm, sessaoId: x.sessaoId, feita: !!nestaRodada, ok: nestaRodada ? u.ok : null, vezes: reais.filter(function (t) { return !t.ok; }).length });
    });
    return lista.sort(function (a, b) { return a.criadoEm - b.criadoEm || (a.num < b.num ? -1 : 1); });
  }
  function marcarErrada(chave, ok) {
    var x = db.refazer.itens[chave]; if (!x) return;
    x.tent.push({ t: Date.now(), ok: !!ok }); x.u = Date.now(); salvar();
  }
  function desfazerErrada(chave) {
    var x = db.refazer.itens[chave]; if (!x || !x.tent.length) return;
    x.tent.pop(); x.u = Date.now(); salvar();
  }
  function tirarErrada(chave) { var x = db.refazer.itens[chave]; if (!x) return; x.fora = true; x.u = Date.now(); salvar(); }
  function dispensarErradas(sessaoId) { db.refazer.dispensadas[sessaoId] = Date.now(); salvar(); }
  // A última tarefa teve erros e ainda não há links dela (nem a decisão de não colar): pede os links.
  function erradasSemLinks(disciplinaId) {
    var s = ultimaTarefaQuestoes(disciplinaId), n = errosDaSessao(s), ids = idsDaUnidade(disciplinaId);
    if (!s || !n || db.refazer.dispensadas[s.id]) return null;
    var tem = Object.keys(db.refazer.itens).some(function (k) { var x = db.refazer.itens[k]; return x.sessaoId === s.id || (ids.indexOf(x.d) >= 0 && (x.criadoEm || 0) >= (s.criadoEm || 0)); });
    return tem ? null : { sessao: s, erros: n };
  }

  // ---------- Meta batida ----------  // Conta como meta batida o lançamento pela meta da vez (o que avança o ciclo) de matéria no Modo Leitura que
  // concluiu uma etapa rumo ao fim da teoria: na teoria, terminar uma aula/PDF; nas questões, concluir a bateria
  // (ou rodada de favoritadas, caderno de erros etc.). Leitura parcial, bateria incompleta e matéria no Modo
  // Revisão avançam o ciclo, mas não contam.
  var REGRA_META = 2;
  var metaEmAberto = null, simulando = false, simulandoEm = 0, memoMeta = { em: null, r: {} };
  function chaveEtapa(it) {
    return [it.tipo, it.bloco ? it.bloco.id : '', it.numero || '', it.grupo || '', it.parte || '', it.chave || '', it.par ? it.par.par : '', it.passo || ''].join('|');
  }
  // Etapas de questões do plano de leitura já concluídas (a teoria é avaliada pelas aulas).
  function etapasConcluidas(disciplinaId) {
    var r = {};
    planoTeoria(disciplinaId).itens.forEach(function (it) { if (it.tipo !== 'teoria' && it.concluido) r[chaveEtapa(it)] = true; });
    return r;
  }
  function novaEtapaConcluida(antes, depois) { return Object.keys(depois).some(function (k) { return !antes[k]; }); }
  function fotoMeta(disciplinaId, aulaIds) {
    var modo = modoDeEstudo(disciplinaId).modo;
    if (modo !== 'leitura') return { modo: modo };
    return {
      modo: modo, etapas: etapasConcluidas(disciplinaId),
      aulas: (aulaIds || []).filter(function (id) { var x = aula(id); return x && !x.aula.concluido; })
    };
  }
  function avaliarFoto(s, foto) {
    if (!foto || foto.modo !== 'leitura') return false;
    if (s.tipo === 'teoria') return foto.aulas.some(function (id) { var x = aula(id); return !!(x && x.aula.concluido); });
    return novaEtapaConcluida(foto.etapas, etapasConcluidas(s.disciplinaId));
  }
  // Chamado depois dos passos que vêm após gravar a sessão (concluir aulas, marcar assuntos revistos).
  function fecharMeta() {
    var m = metaEmAberto;
    metaEmAberto = null;
    if (!m) return;
    var s = sessao(m.sessaoId);
    if (!s || !s.ciclo) return;
    var c = avaliarFoto(s, m.foto);
    if (c !== s.ciclo.concluida) { s.ciclo.concluida = c; salvar(); }
  }
  function lancadaAntes(x, s) {
    if (x.criadoEm && s.criadoEm) return x.criadoEm < s.criadoEm;
    return x.data < s.data;
  }
  // Lançamentos de antes desta regra: refaz o plano só com os estudos lançados antes deles (sem gravar nada).
  function avaliarMetaAntiga(s) {
    var todas = db.sessoes;
    var anteriores = todas.filter(function (x) { return x !== s && lancadaAntes(x, s); });
    simulando = true; simulandoEm = s.criadoEm || Date.parse(s.data) || 0;
    try {
      db.sessoes = anteriores;
      var modo = modoDeEstudo(s.disciplinaId).modo;
      if (modo !== 'leitura') return { modo: modo, concluida: false };
      if (s.tipo === 'teoria') {
        // Aula concluída na data do lançamento e sem nenhum estudo dela lançado depois.
        var fechou = (s.aulaIds || []).some(function (id) {
          var x = aula(id);
          if (!x || !x.aula.concluido || x.aula.dataConclusao !== s.data) return false;
          return !todas.some(function (o) { return o !== s && !lancadaAntes(o, s) && (o.aulaIds || []).indexOf(id) >= 0; });
        });
        return { modo: modo, concluida: fechou };
      }
      var antes = etapasConcluidas(s.disciplinaId);
      db.sessoes = anteriores.concat([s]);
      return { modo: modo, concluida: novaEtapaConcluida(antes, etapasConcluidas(s.disciplinaId)) };
    } finally {
      db.sessoes = todas;
      simulando = false;
    }
  }
  // { modo, concluida, conta } da sessão que avançou o ciclo (null se ela não veio da meta).
  function metaDaSessao(s) {
    if (!s || !s.ciclo) return null;
    var r;
    if (s.ciclo.regra === REGRA_META) {
      r = { modo: s.ciclo.modo, concluida: !!s.ciclo.concluida };
    } else {
      if (memoMeta.em !== db.atualizadoEm) memoMeta = { em: db.atualizadoEm, r: {} };
      r = memoMeta.r[s.id] || (memoMeta.r[s.id] = avaliarMetaAntiga(s));
    }
    return { modo: r.modo, concluida: r.concluida, conta: r.modo === 'leitura' && r.concluida, reavaliada: s.ciclo.regra !== REGRA_META };
  }

  // O que foi estudado numa posição do ciclo, na volta atual: a sessão que avançou o ciclo naquela posição e as
  // outras da mesma matéria lançadas logo depois (antes do ciclo avançar de novo). Sessões antigas, de antes deste
  // registro existir, não têm posição: aí devolve a última sessão da matéria e marca o resultado como aproximado.
  function sessoesDaPosicaoCiclo(indice) {
    var c = db.ciclo, item = c.itens[indice];
    if (!item) return { sessoes: [], aproximado: false };
    var porOrdem = db.sessoes.slice().sort(function (a, b) { return (a.criadoEm || 0) - (b.criadoEm || 0); });
    // Pode haver mais de uma: metas lançadas na mesma sessão de estudo.
    var iguais = porOrdem.filter(function (s) { return s.ciclo && s.ciclo.itemId === item.id && s.ciclo.volta === (c.voltas || 0); }), base = iguais[iguais.length - 1];
    if (base) {
      var lista = iguais.slice(), depois = false;
      for (var i = 0; i < porOrdem.length; i++) {
        var s = porOrdem[i];
        if (s === base) { depois = true; continue; }
        if (!depois) continue;
        if (s.ciclo) break; // o ciclo avançou de novo
        if (s.disciplinaId === base.disciplinaId) lista.push(s);
      }
      return { sessoes: lista, aproximado: false };
    }
    // Aproximação só na volta em que o registro começou (em voltas seguintes, sem registro = posição pulada).
    var registroAntigo = db.sessoes.some(function (s) { return s.ciclo && s.ciclo.volta < (c.voltas || 0); });
    var semRegistro = sessoesDe(item.disciplinaId).filter(function (s) { return !s.ciclo; });
    if (registroAntigo || !semRegistro.length) return { sessoes: [], aproximado: false };
    return { sessoes: [semRegistro[0]], aproximado: true };
  }

  // ---------- Ciclo de estudos ----------
  // ciclo.itens: [{ id, disciplinaId, minutosPlanejados }] em ordem; a mesma matéria pode repetir.
  function itemAtualCiclo() {
    var c = db.ciclo;
    if (!c.itens.length) return null;
    if (c.posicaoAtual >= c.itens.length || c.posicaoAtual < 0) c.posicaoAtual = 0;
    return c.itens[c.posicaoAtual];
  }

  function avancarCiclo(passo) {
    var c = db.ciclo, n = c.itens.length;
    if (!n) return;
    var p = c.posicaoAtual + (passo || 1);
    if (p >= n) { p = 0; c.voltas = (c.voltas || 0) + 1; }
    if (p < 0) p = n - 1;
    c.posicaoAtual = p;
    salvar();
  }

  function irParaPosicaoCiclo(i) {
    if (i >= 0 && i < db.ciclo.itens.length) { db.ciclo.posicaoAtual = i; salvar(); }
  }

  // extras (opcional): { materias: [ids escolhidos], ordem: 'equilibrada' | 'manual' }. Guarda também o modo de cada
  // matéria no momento (ciclo.modos), para avisar quando uma delas passar de Leitura para Revisão ou o contrário.
  function definirCiclo(itens, extras) {
    var c = db.ciclo, vez = c.itens[c.posicaoAtual];
    c.itens = reaproveitarIds(c.itens, itens).map(function (x) {
      return { id: x.id || novoId(), disciplinaId: x.disciplinaId, minutosPlanejados: Math.max(0, Number(x.minutosPlanejados) || 0) };
    });
    if (extras) {
      if (extras.materias) c.materias = extras.materias.slice();
      if (extras.ordem) c.ordem = extras.ordem;
    }
    c.modos = retratoModos(c.itens);
    // A matéria da vez continua a vez: a mesma vaga, se ficou; senão, a 1ª vaga da mesma matéria.
    var i = -1;
    if (vez) {
      c.itens.forEach(function (x, k) { if (i < 0 && x.id === vez.id) i = k; });
      if (i < 0) c.itens.forEach(function (x, k) { if (i < 0 && x.disciplinaId === vez.disciplinaId) i = k; });
    }
    if (i >= 0) c.posicaoAtual = i;
    else if (c.posicaoAtual >= c.itens.length) c.posicaoAtual = 0;
    salvar();
  }

  // Posições sem id herdam, por matéria e na ordem, os ids das antigas: o registro "o que foi estudado nesta volta"
  // continua apontando para uma vaga da mesma matéria.
  function reaproveitarIds(antigos, novos) {
    var livres = {};
    var usados = {};
    novos.forEach(function (x) { if (x.id) usados[x.id] = true; });
    antigos.forEach(function (x) { if (!usados[x.id]) (livres[x.disciplinaId] = livres[x.disciplinaId] || []).push(x.id); });
    return novos.map(function (x) {
      if (x.id) return x;
      var l = livres[x.disciplinaId];
      return { id: l && l.length ? l.shift() : null, disciplinaId: x.disciplinaId, minutosPlanejados: x.minutosPlanejados };
    });
  }

  function retratoModos(itens) {
    var r = {};
    itens.forEach(function (x) { if (!r[x.disciplinaId] && disciplina(x.disciplinaId)) r[x.disciplinaId] = modoDeEstudo(x.disciplinaId).modo; });
    return r;
  }

  // Grupo de afinidade pelo nome, para não pôr matérias parecidas em sequência no ciclo: [grupo, família].
  function grupoAfinidade(nome) {
    var n = String(nome || '').toLowerCase();
    if (/tribut|legisla/.test(n)) return ['tributario', 'direito'];
    if (/constitu|administra|financeiro|\bafo\b/.test(n)) return ['publico', 'direito'];
    if (/civil|penal|empresarial|comercial|trabalh|previd/.test(n)) return ['privado', 'direito'];
    if (/direito/.test(n)) return ['direito', 'direito'];
    if (/contab|custo|auditor/.test(n)) return ['contabil', 'contabil'];
    if (/exata|flu[eê]ncia|dados|econ|estat|matem|racioc|finan|inform|tecnolog/.test(n)) return ['quantitativo', 'quantitativo'];
    if (/portugu|ingl|espanh|reda[cç]/.test(n)) return ['lingua', 'lingua'];
    return ['outra:' + n, 'outra:' + n];
  }

  // Vagas por matéria no ciclo: 2 no Modo Leitura, 1 no Modo Revisão.
  function vagasNoCiclo(disciplinaId) { return modoDeEstudo(disciplinaId).modo === 'revisao' ? 1 : 2; }

  // ---------- Proporção teoria × revisão no ciclo ----------
  // As matérias em teoria (Modo Leitura) somam no mínimo o dobro das vagas das matérias em revisão. Cada uma em
  // teoria tem 2 vagas e sobe para 3 (no máximo), pela ordem de importância (a ordem da aba Teoria: "Estou vendo"
  // antes de "Ainda não comecei"), até atingir o dobro; se todas estiverem com 3 e ainda faltar, o mínimo é quebrado.
  // O ciclo procura ter sempre MATERIAS_TEORIA_CICLO matérias em teoria (quando uma vai para a revisão, entra a próxima).
  var MATERIAS_TEORIA_CICLO = 6, VAGAS_MAX_TEORIA = 3, PROPORCAO_TEORIA = 2;
  function comecouTeoria(id) { var p = progressoTeoria(id); return p.feitos > 0 || !!ultimoEstudo(id, 'teoria'); }
  // Posição na fila de importância das matérias em teoria (menor = mais importante).
  function ordemImportancia(ids) {
    var pos = {};
    disciplinas().forEach(function (d, i) { pos[d.id] = i; });
    return ids.slice().sort(function (a, b) { return (comecouTeoria(b) - comecouTeoria(a)) || (pos[a] - pos[b]); });
  }
  // { id: vagas } das matérias do ciclo. vagasRevisao (opcional): { id: n } das matérias em revisão (padrão 1).
  function contagensCiclo(ids, vagasRevisao) {
    var c = {}, teoria = [], r = 0;
    ids.forEach(function (id) {
      if (!disciplina(id)) return;
      if (modoDeEstudo(id).modo === 'revisao') { c[id] = Math.max(1, (vagasRevisao && vagasRevisao[id]) || 1); r += c[id]; }
      else { c[id] = 2; teoria.push(id); }
    });
    var soma = teoria.length * 2;
    ordemImportancia(teoria).some(function (id) {
      if (soma >= PROPORCAO_TEORIA * r) return true;
      c[id] = VAGAS_MAX_TEORIA; soma++;
    });
    return c;
  }
  // Próximas matérias em teoria fora do ciclo, pela importância ("Estou vendo" antes de "Ainda não comecei").
  function proximasDaTeoria(ids, quantas) {
    var fora = materias().filter(function (d) { return ids.indexOf(d.id) < 0 && modoDeEstudo(d.id).modo === 'leitura' && !bloqueio(d.id); }).map(function (d) { return d.id; });
    return ordemImportancia(fora).slice(0, Math.max(0, quantas));
  }

  // Ajuste automático: quando uma matéria do ciclo muda de modo, entra a próxima matéria em teoria (até ter 6) e as
  // vagas são recalculadas pela proporção. Guarda o resumo (ciclo.ajuste) para o aviso na tela. Devolve true se ajustou.
  function ajustarCicloAuto() {
    var c = db.ciclo;
    if (!c || !c.itens || !c.itens.length) return false;
    var antes = {}, ids = [];
    c.itens.forEach(function (x) { if (disciplina(x.disciplinaId)) antes[x.disciplinaId] = (antes[x.disciplinaId] || 0) + 1; });
    var enc = encaixarNoCiclo(), mud = mudancasDeModo();
    if (!mud.length && !enc) return false;
    enc = enc || { fundidas: [], sairam: [] };
    c.itens.forEach(function (x) { if (disciplina(x.disciplinaId) && ids.indexOf(x.disciplinaId) < 0) ids.push(x.disciplinaId); });
    var emTeoria = ids.filter(function (id) { return modoDeEstudo(id).modo === 'leitura'; }).length;
    var entram = mud.length || enc.sairam.length ? proximasDaTeoria(ids, MATERIAS_TEORIA_CICLO - emTeoria) : [];
    atualizarCicloPorModo(entram);
    var depois = {};
    c.itens.forEach(function (x) { depois[x.disciplinaId] = (depois[x.disciplinaId] || 0) + 1; });
    function item(id, de) {
      var r = { id: id, nome: disciplina(id).nome, de: de || 0, vezes: depois[id] || 0 }, g = materiaNoCiclo(id);
      if (g !== id) r.grupo = disciplina(g).nome;
      return r;
    }
    c.ajuste = {
      em: Date.now(),
      fundidas: enc.fundidas.map(function (id) { var r = item(id, antes[id]); r.membros = membrosFundidos(id).map(function (d) { return d.nome; }); return r; }),
      sairam: enc.sairam.map(function (x) { var r = item(x.id, antes[x.id]); r.espera = x.espera; return r; }),
      finalizadas: mud.filter(function (x) { return x.para === 'revisao'; }).map(function (x) { return item(x.id, antes[x.id]); }),
      voltaram: mud.filter(function (x) { return x.para !== 'revisao'; }).map(function (x) { return item(x.id, antes[x.id]); }),
      entram: entram.map(function (id) { return item(id, 0); }),
      mudaram: Object.keys(depois).filter(function (id) { return antes[id] && antes[id] !== depois[id] && !mud.some(function (x) { return x.id === id; }); }).map(function (id) { return item(id, antes[id]); }),
      vagas: c.itens.length, vagasAntes: Object.keys(antes).reduce(function (s, id) { return s + antes[id]; }, 0)
    };
    salvar();
    return true;
  }
  // Troca no ciclo as matérias que já estão num grupo pela vaga do grupo e tira as que esperam outra matéria. Grupo que
  // deixou de valer dá lugar às matérias dele. Devolve { fundidas: [grupos], sairam: [{ id, espera }] } ou null.
  function encaixarNoCiclo() {
    var c = db.ciclo, r = { fundidas: [], sairam: [] }, novos = [], pos = null, mudou = false;
    function tem(id) { return novos.some(function (x) { return x.disciplinaId === id; }) || c.itens.some(function (x) { return x.disciplinaId === id; }); }
    c.itens.forEach(function (x, i) {
      if (i === c.posicaoAtual) pos = novos.length;
      var id = x.disciplinaId, alvos = [id], b = bloqueio(id);
      if (!disciplina(id)) { novos.push(x); return; }
      if (b) {
        alvos = [];
        if (!r.sairam.some(function (y) { return y.id === id; })) r.sairam.push({ id: id, espera: b.nome });
      } else if (ehGrupo(id) && !grupoAtivo(id)) alvos = membrosFundidos(id).map(function (d) { return d.id; }).filter(function (m) { return !tem(m); });
      else if (materiaNoCiclo(id) !== id) {
        alvos = [materiaNoCiclo(id)];
        if (r.fundidas.indexOf(alvos[0]) < 0) r.fundidas.push(alvos[0]);
        if (tem(alvos[0])) alvos = [];
      }
      if (alvos.length === 1 && alvos[0] === id) { novos.push(x); return; }
      mudou = true;
      alvos.forEach(function (a, k) { novos.push({ id: k ? novoId() : x.id, disciplinaId: a, minutosPlanejados: x.minutosPlanejados || 0 }); });
    });
    if (!mudou) return null;
    c.itens = novos;
    c.posicaoAtual = novos.length ? (pos || 0) % novos.length : 0;
    if (c.materias) {
      var ms = [];
      c.materias.forEach(function (id) { id = materiaNoCiclo(id); if (!bloqueio(id) && ms.indexOf(id) < 0) ms.push(id); });
      c.materias = ms;
    }
    salvar();
    return r;
  }
  function dispensarAjusteCiclo() { if (db.ciclo.ajuste) { delete db.ciclo.ajuste; salvar(); } }

  // Ordem equilibrada (determinística): as vagas da mesma matéria ficam espaçadas (~meio ciclo) e matérias do mesmo
  // grupo não ficam lado a lado. Guloso pela vaga mais "atrasada", com penalidades por vizinhança; testa várias
  // rotações iniciais e fica com a de menor custo, contando a emenda do fim com o começo (o ciclo se repete).
  // contagens (opcional): { id: vagas } para o ciclo manual (qualquer número de vagas por matéria).
  function gerarOrdemCiclo(ids, contagens) {
    if (!contagens) contagens = contagensCiclo(ids);
    var ms = ids.map(function (id) { return disciplina(id); }).filter(Boolean).map(function (d) {
      var g = grupoAfinidade(d.nome);
      var n = contagens && contagens[d.id] != null ? Math.max(0, Math.floor(contagens[d.id])) : vagasNoCiclo(d.id);
      return { id: d.id, grupo: g[0], familia: g[1], n: n };
    }).filter(function (m) { return m.n > 0; });
    if (!ms.length) return [];
    var N = ms.reduce(function (s, m) { return s + m.n; }, 0);
    if (!N) return [];

    function montar(rot) {
      var usados = {}, seq = [];
      ms.forEach(function (m, i) {
        usados[m.id] = 0;
        m.gap = N / m.n;
        m.devida = (((i + rot) % ms.length) * N / ms.length) % m.gap;
      });
      for (var k = 0; k < N; k++) {
        var melhor = null, nota = -Infinity;
        ms.forEach(function (m) {
          if (usados[m.id] >= m.n) return;
          var s = -(m.devida + usados[m.id] * m.gap - k) * 3; // quanto mais atrasada, melhor
          s -= vizinhanca(seq, k, m);
          if (s > nota) { nota = s; melhor = m; }
        });
        usados[melhor.id]++;
        seq.push(melhor);
      }
      return seq;
    }
    function vizinhanca(seq, k, m) {
      var p = 0, a = seq[k - 1], b = seq[k - 2], c = seq[k - 3];
      if (a) { if (a.id === m.id) p += ms.length > 1 ? 1000 : 0; else if (a.grupo === m.grupo) p += 60; else if (a.familia === m.familia) p += 25; }
      if (b) { if (b.id === m.id) p += 200; else if (b.grupo === m.grupo) p += 15; }
      if (c && c.id === m.id) p += 80;
      return p;
    }
    function custo(seq) {
      var t = 0;
      seq.forEach(function (m, k) {
        var a = seq[(k + 1) % N], b = seq[(k + 2) % N];
        if (N > 1 && a.id === m.id) t += 1000; else if (a.grupo === m.grupo) t += 60; else if (a.familia === m.familia) t += 25;
        if (N > 2 && b.id === m.id) t += 200; else if (b.grupo === m.grupo) t += 15;
      });
      // Espaçamento: a menor distância entre vagas seguidas da mesma matéria (com a volta), comparada com a ideal N/n.
      ms.forEach(function (m) {
        if (m.n < 2) return;
        var pos = [];
        seq.forEach(function (x, k) { if (x.id === m.id) pos.push(k); });
        var menor = N;
        pos.forEach(function (p, j) { var q = j + 1 < pos.length ? pos[j + 1] : pos[0] + N; menor = Math.min(menor, q - p); });
        t += Math.max(0, Math.floor(N / m.n) - menor) * 4;
      });
      return t;
    }
    var melhorSeq = null, melhorCusto = Infinity;
    for (var rot = 0; rot < ms.length; rot++) {
      var seq = montar(rot), c = custo(seq);
      if (c < melhorCusto) { melhorCusto = c; melhorSeq = seq; }
    }
    return melhorSeq.map(function (m) { return m.id; });
  }

  // Na ordem da lista: cada matéria nas vagas dela, a 2ª vaga a meio ciclo da 1ª (para depois ajustar à mão).
  function ordemDaLista(ids) {
    var primeiras = ids.filter(function (id) { return disciplina(id); });
    var cont = contagensCiclo(primeiras);
    var segundas = primeiras.filter(function (id) { return cont[id] >= 2; });
    var terceiras = primeiras.filter(function (id) { return cont[id] >= 3; });
    return primeiras.concat(segundas, terceiras);
  }

  // Matérias cujo modo mudou desde que o ciclo foi salvo: [{ id, de, para }].
  function mudancasDeModo() {
    var c = db.ciclo, r = [];
    if (!c.itens.length) return r;
    if (!c.modos) { c.modos = retratoModos(c.itens); return r; } // ciclo de antes deste registro: o retrato começa agora
    Object.keys(c.modos).forEach(function (id) {
      if (!disciplina(id)) return;
      var agora = modoDeEstudo(id).modo;
      if (agora !== c.modos[id]) r.push({ id: id, de: c.modos[id], para: agora });
    });
    return r;
  }

  // Matérias que ficaram fora do ciclo, na ordem do cadastro (só as que ainda têm teoria).
  function materiasForaDoCiclo() {
    var dentro = {};
    db.ciclo.itens.forEach(function (x) { dentro[x.disciplinaId] = true; });
    return materias().filter(function (d) { return !dentro[d.id] && modoDeEstudo(d.id).modo === 'leitura' && !bloqueio(d.id); });
  }

  // Ajusta o ciclo aos modos atuais (e inclui matérias, se pedido), mantendo a matéria da vez na posição atual.
  function atualizarCicloPorModo(incluir) {
    var c = db.ciclo, atual = c.itens[c.posicaoAtual];
    var ids = [];
    c.itens.forEach(function (x) { if (ids.indexOf(x.disciplinaId) < 0 && disciplina(x.disciplinaId)) ids.push(x.disciplinaId); });
    (incluir || []).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    var minutos = {};
    c.itens.forEach(function (x) { if (minutos[x.disciplinaId] == null) minutos[x.disciplinaId] = x.minutosPlanejados || 0; });
    var novos;
    if (c.ordem === 'equilibrada') {
      novos = gerarOrdemCiclo(ids).map(function (id) { return { disciplinaId: id, minutosPlanejados: minutos[id] || 0 }; });
    } else {
      // Ordem manual: quem passou para Revisão fica com 1 vaga; as outras em revisão mantêm as vagas que têm; as em
      // teoria seguem a proporção (2× ou 3×, contagensCiclo). As vagas novas entram no maior intervalo da matéria.
      novos = c.itens.map(function (x) { return { id: x.id, disciplinaId: x.disciplinaId, minutosPlanejados: x.minutosPlanejados }; });
      var mud = {}, vagasRev = {};
      mudancasDeModo().forEach(function (x) { mud[x.id] = x.para; });
      ids.forEach(function (id) { vagasRev[id] = mud[id] === 'revisao' ? 1 : novos.filter(function (x) { return x.disciplinaId === id; }).length; });
      var alvo = contagensCiclo(ids, vagasRev);
      ids.forEach(function (id) {
        var tem = novos.filter(function (x) { return x.disciplinaId === id; }).length;
        var quer = alvo[id] || vagasNoCiclo(id);
        while (tem > quer) {
          for (var k = novos.length - 1; k >= 0; k--) if (novos[k].disciplinaId === id && !(atual && novos[k].id === atual.id)) { novos.splice(k, 1); break; }
          tem--;
        }
        while (tem < quer) {
          novos.splice(lugarMaisLonge(novos, id), 0, { disciplinaId: id, minutosPlanejados: minutos[id] || 0 });
          tem++;
        }
      });
    }
    var materias = (c.materias || []).slice();
    ids.forEach(function (id) { if (materias.indexOf(id) < 0) materias.push(id); });
    definirCiclo(novos, { materias: materias }); // mantém a matéria da vez
  }

  // Onde inserir mais uma vaga da matéria: no meio do maior intervalo entre as vagas que ela já tem (contando a volta).
  function lugarMaisLonge(itens, id) {
    var pos = [];
    itens.forEach(function (x, k) { if (x.disciplinaId === id) pos.push(k); });
    if (!pos.length) return itens.length;
    var onde = itens.length, maior = -1;
    pos.forEach(function (p, j) {
      var q = j + 1 < pos.length ? pos[j + 1] : pos[0] + itens.length;
      if (q - p > maior) { maior = q - p; onde = (p + Math.ceil((q - p) / 2)) % (itens.length + 1); }
    });
    return onde;
  }

  // "Agora não": o ciclo fica como está e o aviso some (até o próximo modo mudar).
  function aceitarModosAtuais() { db.ciclo.modos = retratoModos(db.ciclo.itens); salvar(); }

  function recomecarCiclo() { db.ciclo.posicaoAtual = 0; salvar(); }

  function atualizarSessao(id, campos) {
    var s = sessao(id);
    if (!s) return;
    var novos = limparCamposSessao(campos);
    for (var k in novos) s[k] = novos[k];
    igualarTotaisRodada(s);
    salvar();
  }

  function excluirSessao(id) {
    remover('sessoes', function (s) { return s.id === id; });
    db.excluidas = db.excluidas || {};
    db.excluidas[id] = Date.now();
    salvar();
  }

  // ---------- Juntar com a nuvem (dois aparelhos alterados ao mesmo tempo) ----------
  // Parte da versão da nuvem e acrescenta as sessões criadas neste aparelho depois da última sincronização
  // (base) que a nuvem ainda não tem; tira as que foram excluídas aqui depois da base. Nenhuma sessão lançada se perde.
  function sessoesDaFase(d, fase) {
    if (!d.fases || d.fases.atual === fase || (!d.fases && fase === 'pre')) return d.sessoes || (d.sessoes = []);
    var e = (d.espacos || {})[fase];
    return e ? (e.sessoes || (e.sessoes = [])) : null;
  }
  function fasesDe(d) { return [(d.fases && d.fases.atual) || 'pre'].concat(Object.keys(d.espacos || {})); }
  function mesclarComRemoto(remoto, localDb, base) {
    var r = JSON.parse(JSON.stringify(remoto)), l = localDb, add = 0, rem = 0;
    var exc = Object.assign({}, r.excluidas || {}, l.excluidas || {});
    // Poda: exclusões com mais de 120 dias não precisam mais ser lembradas.
    var limite = Date.now() - 120 * 86400000;
    Object.keys(exc).forEach(function (id) { if (exc[id] < limite) delete exc[id]; });
    r.excluidas = exc;
    fasesDe(l).forEach(function (fase) {
      var ls = sessoesDaFase(l, fase), rs = sessoesDaFase(r, fase);
      if (!ls || !rs) return;
      var ids = {}; rs.forEach(function (s) { ids[s.id] = true; });
      ls.forEach(function (s) { if (!ids[s.id] && !exc[s.id] && (s.criadoEm || 0) > base) { rs.push(JSON.parse(JSON.stringify(s))); add++; } });
    });
    fasesDe(r).forEach(function (fase) {
      var rs = sessoesDaFase(r, fase); if (!rs) return;
      for (var i = rs.length - 1; i >= 0; i--) if ((l.excluidas || {})[rs[i].id] > base) { rs.splice(i, 1); rem++; }
    });
    // Aba Anki: de cada card fica a agenda com mais revisões (a mais recente, se empatar); dos dias, a maior contagem.
    if (l.anki) {
      var ra = r.anki || (r.anki = {}), la = l.anki;
      ['cards', 'materias', 'dias', 'importacoes', 'excluidos'].forEach(function (k) { if (!ra[k]) ra[k] = {}; });
      // Cards excluídos/restaurados: vale a mudança mais recente.
      Object.keys(la.excluidos || {}).forEach(function (id) { var a = la.excluidos[id], b = ra.excluidos[id]; if (!b || (a.em || 0) > (b.em || 0)) ra.excluidos[id] = a; });
      Object.keys(la.cards || {}).forEach(function (id) {
        var a = la.cards[id], b = ra.cards[id];
        if (!b || (a.r || 0) > (b.r || 0) || ((a.r || 0) === (b.r || 0) && (a.u || '') > (b.u || ''))) ra.cards[id] = a;
      });
      Object.keys(la.dias || {}).forEach(function (d) { ra.dias[d] = Math.max(ra.dias[d] || 0, la.dias[d] || 0); });
      Object.keys(la.materias || {}).forEach(function (k) { if (!(k in ra.materias)) ra.materias[k] = la.materias[k]; });
      // Importações: a exclusão vence; de resto, a que tem o arquivo no Drive.
      Object.keys(la.importacoes || {}).forEach(function (k) {
        var a = la.importacoes[k], b = ra.importacoes[k];
        if (!b || a.excluida || (!b.excluida && !b.driveId && a.driveId)) ra.importacoes[k] = a;
      });
    }
    // Erradas para refazer: de cada questão fica a mudança mais recente; das dispensas, a soma.
    if (l.refazer) {
      var rr = r.refazer || (r.refazer = {}), lr = l.refazer;
      if (!rr.itens) rr.itens = {};
      if (!rr.dispensadas) rr.dispensadas = {};
      Object.keys(lr.itens || {}).forEach(function (k) { var a = lr.itens[k], b = rr.itens[k]; if (!b || (a.u || 0) > (b.u || 0)) rr.itens[k] = a; });
      Object.keys(lr.dispensadas || {}).forEach(function (k) { if (!rr.dispensadas[k]) rr.dispensadas[k] = lr.dispensadas[k]; });
    }
    // Respostas das questões do PDF: juntam-se as tentativas dos dois aparelhos; do sorteio das baterias fica o da nuvem.
    if (l.respostasPdf) {
      var rp = r.respostasPdf || (r.respostasPdf = {});
      Object.keys(l.respostasPdf).forEach(function (k) {
        var a = l.respostasPdf[k], b = rp[k];
        if (!b || (a.h !== b.h && (a.u || 0) > (b.u || 0))) { rp[k] = a; return; }
        if (a.h !== b.h) return;
        b.tent = (b.tent || []).concat((a.tent || []).filter(function (t) { return !(b.tent || []).some(function (y) { return y.t === t.t && y.e === t.e; }); })).sort(function (x, y) { return x.t - y.t; });
        b.u = Math.max(a.u || 0, b.u || 0);
      });
    }
    if (l.bateriasPdf) { if (!r.bateriasPdf) r.bateriasPdf = {}; Object.keys(l.bateriasPdf).forEach(function (k) { if (!r.bateriasPdf[k]) r.bateriasPdf[k] = l.bateriasPdf[k]; }); }
    return { dados: r, adicionadas: add, removidas: rem };
  }

  // ---------- Consultas calculadas ----------
  function somarQuestoes(itens) {
    var r = { feitas: 0, acertos: 0, erros: 0, pct: 0 };
    itens.forEach(function (i) { r.acertos += Number(i.acertos) || 0; r.erros += Number(i.erros) || 0; });
    r.feitas = r.acertos + r.erros;
    r.pct = r.feitas ? (r.acertos / r.feitas) * 100 : 0;
    return r;
  }

  // Totais de questões da disciplina (inclui sessões de cadernos já excluídos).
  // junto: no grupo de matérias, soma também as das matérias que estão nele (ou uma lista de ids).
  function statsQuestoes(disciplinaId, junto) {
    var itens = [];
    (Array.isArray(junto) ? junto : junto ? idsDaUnidade(disciplinaId) : [disciplinaId]).forEach(function (id) {
      sessoesDe(id, 'questoes').forEach(function (s) { itens = itens.concat(s.cadernos || []); });
    });
    return somarQuestoes(itens);
  }

  function statsCaderno(cadernoId) {
    var itens = [], ultimo = null;
    db.sessoes.forEach(function (s) {
      (s.cadernos || []).forEach(function (c) {
        if (c.cadernoId !== cadernoId) return;
        itens.push(c);
        if (!ultimo || s.data > ultimo) ultimo = s.data;
      });
    });
    var r = somarQuestoes(itens);
    r.ultimo = ultimo;
    var cad = caderno(cadernoId);
    r.total = cad ? cad.totalQuestoes : 0;
    r.faltam = Math.max(0, r.total - r.feitas);
    r.completo = r.total > 0 && r.feitas >= r.total;
    return r;
  }

  function statsPasta(pastaId) {
    var itens = [];
    var ids = cadernosDe(pastaId).map(function (c) { return c.id; });
    db.sessoes.forEach(function (s) {
      (s.cadernos || []).forEach(function (c) { if (ids.indexOf(c.cadernoId) >= 0) itens.push(c); });
    });
    return somarQuestoes(itens);
  }

  // Progresso da teoria: pelas aulas concluídas.
  function progressoTeoria(disciplinaId) {
    var as = [], ms = ehGrupo(disciplinaId) ? membrosFundidos(disciplinaId) : []; // grupo: a teoria das matérias dele
    (ms.length ? ms.map(function (d) { return d.id; }) : [disciplinaId]).forEach(function (id) {
      blocosDe(id).forEach(function (b) { as = as.concat(aulasDe(b.id)); });
    });
    var feitos = as.filter(function (a) { return a.concluido; }).length;
    return { feitos: feitos, total: as.length, pct: as.length ? (feitos / as.length) * 100 : 0 };
  }

  function progressoBloco(blocoId) {
    var as = aulasDe(blocoId);
    var feitos = as.filter(function (a) { return a.concluido; }).length;
    return { feitos: feitos, total: as.length, pct: as.length ? (feitos / as.length) * 100 : 0 };
  }

  // Sessões de uma disciplina (opcionalmente de um tipo), da mais recente para a mais antiga.
  // tipo 'questoes' inclui as revisões, que também são baterias de questões.
  function sessoesDe(disciplinaId, tipo) {
    return db.sessoes.filter(function (s) {
      return s.disciplinaId === disciplinaId && (!tipo || s.tipo === tipo || (tipo === 'questoes' && s.tipo === 'revisao'));
    }).sort(function (a, b) {
      return a.data === b.data ? (b.criadoEm || 0) - (a.criadoEm || 0) : (a.data < b.data ? 1 : -1);
    });
  }

  function ultimoEstudo(disciplinaId, tipo) {
    var s = sessoesDe(disciplinaId, tipo)[0];
    var data = s ? s.data : null;
    if (tipo !== 'questoes') {
      // Sem sessões lançadas, usa a data em que algum tópico foi marcado como concluído.
      topicosHistoricos(disciplinaId).concat(aulasHistoricas(disciplinaId)).forEach(function (t) {
        if (t.dataConclusao && (!data || t.dataConclusao > data)) data = t.dataConclusao;
      });
    }
    return data;
  }

  function tempoAcumulado(disciplinaId, tipo) {
    return sessoesDe(disciplinaId, tipo).reduce(function (soma, s) { return soma + (s.segundos || 0); }, 0);
  }

  // Anotação da sessão mais recente: se a última sessão não deixou anotação,
  // a anterior já foi "cumprida" e não aparece mais.
  function ultimaAnotacao(disciplinaId, tipo) {
    var s = sessoesDe(disciplinaId, tipo)[0];
    return s && s.anotacao ? s : null;
  }

  function ultimoEstudoTopico(topicoId) {
    var data = null;
    db.sessoes.forEach(function (s) {
      if (s.topicoIds && s.topicoIds.indexOf(topicoId) >= 0 && (!data || s.data > data)) data = s.data;
    });
    var t = topico(topicoId);
    if (t && t.dataConclusao && (!data || t.dataConclusao > data)) data = t.dataConclusao;
    return data;
  }

  function revisoesPendentes(disciplinaId) {
    return topicosDaDisciplina(disciplinaId).filter(function (t) { return !!t.revisaoAgendada; });
  }

  // ---------- Importações do TecConcursos (Estatísticas) ----------
  function importacoes() {
    return db.importacoes.slice().sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; });
  }

  // Maior data final já importada: um novo arquivo precisa começar depois dela.
  function fimUltimaImportacao() {
    return db.importacoes.reduce(function (m, i) { return !m || i.fim > m ? i.fim : m; }, null);
  }

  // ---------- Histórico mensal ----------
  // Cada importação é um mês inteiro ('AAAA-MM'); ficam só os 5 meses mais recentes. As antigas (por período) valem
  // pelo mês da data inicial. Eram 3 meses: a janela cresce a partir de setembro/2026, sem pedir meses anteriores a ele
  // (4 meses em janeiro/2027, 5 em fevereiro; em março, entra fevereiro e sai setembro).
  var MESES_HISTORICO = 5, PRIMEIRO_MES = '2026-09';
  function mesImportacao(i) { return i.mes || String(i.inicio || '').slice(0, 7); }
  function ultimoDiaMes(mes) { var p = mes.split('-'); return mes + '-' + String(new Date(Number(p[0]), Number(p[1]), 0).getDate()).padStart(2, '0'); }
  function somarMeses(mes, n) {
    var p = mes.split('-'), d = new Date(Number(p[0]), Number(p[1]) - 1 + n, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function importacaoDoMes(mes) { return db.importacoes.filter(function (i) { return mesImportacao(i) === mes; })[0] || null; }
  // Mês inteiro: do dia 1 ao último dia.
  function importacaoCompleta(i) { var m = mesImportacao(i); return i.inicio === m + '-01' && i.fim >= ultimoDiaMes(m); }
  // Situação dos meses: o pendente é o mês anterior ao atual (ou outro mês da janela que falta / está incompleto).
  function situacaoHistorico() {
    var atual = UI.hoje().slice(0, 7), janela = [];
    for (var k = MESES_HISTORICO; k >= 1; k--) if (somarMeses(atual, -k) >= PRIMEIRO_MES) janela.push(somarMeses(atual, -k));
    var pendentes = janela.filter(function (m) { var i = importacaoDoMes(m); return !i || !importacaoCompleta(i); });
    return { janela: janela, pendentes: pendentes, anterior: somarMeses(atual, -1) };
  }

  // Importa (ou substitui) um mês e apaga os meses fora da janela dos 5 mais recentes. Devolve os meses apagados.
  function adicionarImportacao(imp) {
    imp.id = novoId();
    imp.importadoEm = Date.now();
    if (imp.mes) remover('importacoes', function (i) { return mesImportacao(i) === imp.mes; });
    db.importacoes.push(imp);
    var maisRecente = db.importacoes.reduce(function (m, i) { var x = mesImportacao(i); return x > m ? x : m; }, '');
    var corte = somarMeses(maisRecente, -(MESES_HISTORICO - 1)), apagados = [];
    if (corte < PRIMEIRO_MES && maisRecente >= PRIMEIRO_MES) corte = PRIMEIRO_MES;
    db.importacoes.forEach(function (i) { if (mesImportacao(i) < corte) apagados.push(mesImportacao(i)); });
    if (apagados.length) remover('importacoes', function (i) { return mesImportacao(i) < corte; });
    salvar();
    imp.apagados = apagados;
    return imp;
  }

  function excluirImportacao(id) {
    remover('importacoes', function (i) { return i.id === id; });
    salvar();
  }

  // ---------- Incidência dos assuntos nas provas (planilha do TEC) ----------
  var BANCAS = [['todas', 'Todas as bancas'], ['cebraspe', 'Cebraspe'], ['fcc', 'FCC'], ['fgv', 'FGV']];
  var NOME_BANCA = {}; BANCAS.forEach(function (b) { NOME_BANCA[b[0]] = b[1]; });
  var cacheRel = null; // árvores e relevâncias calculadas; zera a cada gravação

  function incidenciasDe(disciplinaId) {
    return db.incidencias.filter(function (i) { return !disciplinaId || i.disciplinaId === disciplinaId; }).sort(function (a, b) {
      var da = disciplina(a.disciplinaId), dbb = disciplina(b.disciplinaId);
      return (da ? da.ordem || 0 : 0) - (dbb ? dbb.ordem || 0 : 0) || ordemBanca(a.banca) - ordemBanca(b.banca);
    });
  }
  function ordemBanca(id) { for (var i = 0; i < BANCAS.length; i++) if (BANCAS[i][0] === id) return i; return 99; }
  function incidencia(disciplinaId, banca) {
    return db.incidencias.filter(function (i) { return i.disciplinaId === disciplinaId && i.banca === banca; })[0] || null;
  }

  // Uma por disciplina e banca: a nova substitui a anterior.
  function salvarIncidencia(imp) {
    remover('incidencias', function (i) { return i.disciplinaId === imp.disciplinaId && i.banca === imp.banca; });
    db.incidencias.push({
      id: novoId(), disciplinaId: imp.disciplinaId, banca: imp.banca, nomeArquivo: imp.nomeArquivo || '', importadoEm: Date.now(),
      total: Number(imp.total) || 0, assuntos: imp.assuntos.map(function (a) {
        return { chave: a.chave, pai: a.pai || '', codigo: a.codigo || '', nome: a.nome, caminho: (a.caminho || []).slice(), qtd: Number(a.qtd) || 0 };
      })
    });
    salvar();
  }
  function excluirIncidencia(id) { remover('incidencias', function (i) { return i.id === id; }); salvar(); }

  function compararCodigo(a, b) { return String(a.codigo || '').localeCompare(String(b.codigo || ''), 'pt-BR', { numeric: true }) || a.nome.localeCompare(b.nome, 'pt-BR'); }

  function cache() { return cacheRel || (cacheRel = { arvores: {}, rel: {} }); }

  // Árvore dos assuntos de uma disciplina, juntando as bancas importadas:
  // { nos: { chave: { chave, pai, codigo, nome, caminho, bancas: { banca: { qtd, pct } }, filhos } }, raizes, totais: { banca: total } }
  function arvoreIncidencia(disciplinaId) {
    var c = cache();
    if (c.arvores[disciplinaId] !== undefined) return c.arvores[disciplinaId];
    var incs = incidenciasDe(disciplinaId);
    // No Pós-Edital vale só a banca do edital, que faz o papel de referência (guardada como 'todas' na árvore).
    var ref = posEdital(disciplinaId) ? bancaReferencia() : 'todas';
    if (ref !== 'todas') incs = incs.filter(function (i) { return i.banca === ref; }).map(function (i) { return Object.assign({}, i, { banca: 'todas' }); });
    else if (posEdital(disciplinaId)) incs = incs.filter(function (i) { return i.banca === 'todas'; });
    if (!incs.length) return (c.arvores[disciplinaId] = null);
    var nos = {}, totais = {};
    incs.forEach(function (inc) {
      totais[inc.banca] = inc.total;
      inc.assuntos.forEach(function (a) {
        var n = nos[a.chave] || (nos[a.chave] = { chave: a.chave, pai: a.pai, codigo: a.codigo, nome: a.nome, caminho: a.caminho, bancas: {}, filhos: [] });
        if (inc.banca === 'todas') { n.codigo = a.codigo; n.nome = a.nome; }
        n.bancas[inc.banca] = { qtd: a.qtd, pct: inc.total ? a.qtd / inc.total * 100 : 0 };
      });
    });
    var raizes = [];
    Object.keys(nos).forEach(function (k) { var n = nos[k], p = n.pai && nos[n.pai]; (p ? p.filhos : raizes).push(n); });
    Object.keys(nos).forEach(function (k) { nos[k].filhos.sort(compararCodigo); });
    raizes.sort(compararCodigo);
    return (c.arvores[disciplinaId] = { nos: nos, raizes: raizes, totais: totais, referencia: ref });
  }

  // Assuntos descendentes (todos os níveis) de um nó da árvore.
  function descendentes(no) {
    var r = [];
    (no.filhos || []).forEach(function (f) { r.push(f); r = r.concat(descendentes(f)); });
    return r;
  }

  // Soma a incidência de um conjunto de chaves sem contar duas vezes um assunto cujo pai também está no conjunto.
  function somarIncidencia(arv, chaves) {
    var raiz = chaves.filter(function (c) { return arv.nos[c] && !chaves.some(function (o) { return o !== c && c.indexOf(o + ' > ') === 0; }); });
    var pct = {}, qtd = {};
    Object.keys(arv.totais).forEach(function (banca) {
      var q = 0;
      raiz.forEach(function (c) { var x = arv.nos[c].bancas[banca]; if (x) q += x.qtd; });
      qtd[banca] = q;
      pct[banca] = arv.totais[banca] ? q / arv.totais[banca] * 100 : 0;
    });
    return { pct: pct, qtd: qtd };
  }

  // Estrelas pela razão entre a incidência do bloco e a média dos blocos da matéria que têm assuntos do TEC.
  function estrelasPorRazao(r) { return r >= 1.75 ? 5 : r >= 1.25 ? 4 : r >= 0.75 ? 3 : r >= 0.4 ? 2 : 1; }

  // Incidência de cada bloco de uma disciplina: { blocoId: { pct, qtd, razao, estrelas, auto } }
  function relevanciasDaDisciplina(disciplinaId) {
    var c = cache();
    if (c.rel[disciplinaId]) return c.rel[disciplinaId];
    var arv = arvoreIncidencia(disciplinaId), r = {};
    if (arv) {
      blocosDe(disciplinaId).forEach(function (b) {
        var chaves = topicosDe(b.id).filter(function (t) { return t.tec && arv.nos[t.tec.chave]; }).map(function (t) { return t.tec.chave; });
        if (chaves.length) r[b.id] = somarIncidencia(arv, chaves);
      });
      var comTodas = Object.keys(r).filter(function () { return arv.totais.todas != null; });
      var media = comTodas.length ? comTodas.reduce(function (s, id) { return s + r[id].pct.todas; }, 0) / comTodas.length : 0;
      Object.keys(r).forEach(function (id) {
        r[id].auto = arv.totais.todas != null && media > 0;
        r[id].razao = media > 0 ? r[id].pct.todas / media : null;
        r[id].estrelas = r[id].auto ? estrelasPorRazao(r[id].razao) : null;
      });
    }
    return (c.rel[disciplinaId] = r);
  }
  function incidenciaBloco(b) { return b ? relevanciasDaDisciplina(b.disciplinaId)[b.id] || null : null; }

  function usadoEmSessao(topicoId) {
    return db.sessoes.some(function (s) { return (s.topicoIds || []).indexOf(topicoId) >= 0; });
  }

  // Assuntos do TEC de um bloco: cria os novos (na ordem do código) e tira os desmarcados. Desmarcado que já tem
  // estudo, conclusão ou revisão é arquivado, não apagado. Os novos herdam a teoria concluída do bloco.
  function definirAssuntosTec(blocoId, chaves) {
    var b = bloco(blocoId), arv = b && arvoreIncidencia(b.disciplinaId);
    if (!b || !arv) return;
    var atuais = topicosDe(blocoId).filter(function (t) { return t.tec; });
    var tirar = atuais.filter(function (t) { return chaves.indexOf(t.tec.chave) < 0; });
    tirar.forEach(function (t) {
      if ((t.concluido && !t.herdado) || t.revisaoAgendada || t.ultimaRevisao || usadoEmSessao(t.id)) t.arquivado = true;
      else remover('topicos', function (x) { return x.id === t.id; });
    });
    var ja = atuais.map(function (t) { return t.tec.chave; });
    var h = b.herancaTeoria, herda = !!(h && h.concluida);
    chaves.forEach(function (c) {
      var n = arv.nos[c];
      if (!n || ja.indexOf(c) >= 0) return;
      var t = { id: novoId(), blocoId: blocoId, nome: n.nome, tec: { chave: c, codigo: n.codigo }, ordem: 0,
        concluido: herda, dataConclusao: herda ? (h.data || UI.hoje()) : null, revisaoAgendada: null, ultimaRevisao: null };
      if (herda) t.herdado = true;
      db.topicos.push(t);
    });
    // Ordem: assuntos do TEC pelo código; depois os tópicos manuais, na ordem em que estavam.
    var lista = topicosDe(blocoId);
    var tec = lista.filter(function (t) { return t.tec; }).sort(function (x, y) { return compararCodigo({ codigo: x.tec.codigo, nome: x.nome }, { codigo: y.tec.codigo, nome: y.nome }); });
    tec.concat(lista.filter(function (t) { return !t.tec; })).forEach(function (t, i) { t.ordem = i + 1; });
    salvar();
  }

  // ---------- Aulas do bloco (guardadas em bloco.materiais; uma aula pode cobrir vários assuntos) ----------
  // Todos os blocos de teoria, menos os antigos de matéria que virou grupo (a teoria está nas matérias dele).
  function blocosDeTeoria() { return db.blocos.filter(function (b) { return !ehGrupo(b.disciplinaId); }); }
  function aulasDe(blocoId) { var b = bloco(blocoId); return b ? (b.materiais || []) : []; }
  // { aula, bloco } de uma aula pelo id.
  function aula(id) {
    for (var i = 0; i < db.blocos.length; i++) {
      var a = buscar(db.blocos[i].materiais || [], id);
      if (a) return { aula: a, bloco: db.blocos[i] };
    }
    return null;
  }
  // Aulas concluídas que contam para o histórico (XP, ritmo): menos as concluídas por herança.
  function aulasHistoricas(disciplinaId) {
    var r = [];
    db.blocos.forEach(function (b) {
      if (disciplinaId && b.disciplinaId !== disciplinaId) return;
      (b.materiais || []).forEach(function (a) { if (a.concluido && !a.herdado) r.push(a); });
    });
    return r;
  }
  function definirAulaConcluida(id, concluido, data) {
    var x = aula(id);
    if (!x) return;
    var a = x.aula;
    if (a.herdado) { delete a.herdado; a.dataConclusao = null; } // marcada por você: passa a valer como estudo seu
    a.concluido = !!concluido;
    a.dataConclusao = concluido ? (a.dataConclusao || data || UI.hoje()) : null;
    salvar();
  }
  function ultimoEstudoAula(id) {
    var data = null;
    db.sessoes.forEach(function (s) { if ((s.aulaIds || []).indexOf(id) >= 0 && (!data || s.data > data)) data = s.data; });
    var x = aula(id);
    if (x && x.aula.dataConclusao && !x.aula.herdado && (!data || x.aula.dataConclusao > data)) data = x.aula.dataConclusao;
    return data;
  }
  function nomeAula(a) { var t = TIPOS_MATERIAL.filter(function (x) { return x[0] === a.tipo; })[0]; return (t ? t[1] : 'Aula') + ' ' + a.nome; }

  // ---------- Páginas dos PDFs ----------
  // Páginas lidas, em média, numa meta de teoria (Configurações). 0 = sem estimativa por páginas.
  function paginasPorMeta() { return Math.max(0, Math.round(Number((db.leitura || {}).paginasPorMeta) || 0)); }
  function definirPaginasPorMeta(n) { db.leitura = Object.assign({}, db.leitura, { paginasPorMeta: Math.max(0, Math.round(Number(n) || 0)) }); salvar(); }
  // Total de páginas da aula (só PDF com páginas informadas).
  function totalPaginas(a) { return a && a.tipo === 'pdf' && Number(a.paginas) > 0 ? Math.round(Number(a.paginas)) : 0; }
  // Páginas lidas de cada aula, somando as sessões (guardado no cache até a próxima gravação).
  function mapaPaginas() {
    var c = cache();
    if (c.paginas) return c.paginas;
    var m = {};
    db.sessoes.forEach(function (s) { var p = s.paginas || {}; for (var id in p) m[id] = (m[id] || 0) + (Number(p[id]) || 0); });
    return (c.paginas = m);
  }
  // Com leituraBase ({ em, paginas }) na aula — PDF trocado ou contagem ajustada pelo marcador —, valem as páginas
  // da base mais as lançadas em sessões criadas depois dela.
  function paginasLidas(aulaId, excetoSessaoId) {
    var x = aula(aulaId), base = x && x.aula.leituraBase;
    if (!excetoSessaoId && !base) return mapaPaginas()[aulaId] || 0;
    var n = base ? Number(base.paginas) || 0 : 0;
    db.sessoes.forEach(function (s) {
      if (s.id === excetoSessaoId || !s.paginas || !s.paginas[aulaId]) return;
      if (base && !((s.criadoEm || 0) > base.em)) return;
      n += Number(s.paginas[aulaId]) || 0;
    });
    return n;
  }
  // Recomeça a contagem de páginas da aula: n páginas já lidas a partir de agora (ex.: pela página do marcador).
  function ajustarLeituraAula(aulaId, n) {
    var x = aula(aulaId); if (!x) return;
    x.aula.leituraBase = { em: Date.now(), paginas: Math.max(0, Math.round(Number(n) || 0)) };
    salvar();
  }
  // { total, lidas, faltam, inicio }: inicio = primeira página que falta. Aula concluída não tem páginas pendentes.
  function leituraAula(a, excetoSessaoId) {
    var total = totalPaginas(a);
    if (!total) return { total: 0, lidas: 0, faltam: 0, inicio: 1 };
    var lidas = Math.min(total, paginasLidas(a.id, excetoSessaoId));
    if (a.concluido) return { total: total, lidas: lidas, faltam: 0, inicio: total + 1 };
    return { total: total, lidas: lidas, faltam: total - lidas, inicio: lidas + 1 };
  }
  // Metas que ainda faltam para a teoria de um bloco, em ordem. Com páginas por meta: cada PDF com páginas vira
  // pedaços de N páginas e cada outra aula pendente é uma meta. Sem páginas por meta: o bloco inteiro é uma meta (como antes).
  // Cada meta: { aulas: [{ aula, de, ate }] } (de/ate = páginas, só nos PDFs com páginas).
  // PDF com todas as páginas já lançadas mas ainda não concluído (conclusão desmarcada, total de páginas alterado
  // depois…): vira uma meta sem páginas com lido = true, para concluir a aula, em vez de sumir da lista.
  function metasDaTeoria(aulas) {
    var pend = (aulas || []).filter(function (a) { return !a.concluido; });
    var ppm = paginasPorMeta();
    if (!pend.length) return [];
    function pedacoTodo(a) { var l = leituraAula(a); return !l.total ? { aula: a } : l.faltam ? { aula: a, de: l.inicio, ate: l.total } : { aula: a, lido: true }; }
    if (!ppm) return [{ aulas: pend.map(pedacoTodo) }];
    var r = [];
    pend.forEach(function (a) {
      var l = leituraAula(a);
      if (!l.total) { r.push({ aulas: [{ aula: a }] }); return; }
      if (!l.faltam) { r.push({ aulas: [{ aula: a, lido: true }] }); return; }
      for (var p = l.inicio; p <= l.total; p += ppm) r.push({ aulas: [{ aula: a, de: p, ate: Math.min(l.total, p + ppm - 1) }] });
    });
    return r;
  }
  // Depois de lançar páginas: o PDF que chegou ao total fica concluído.
  function concluirLidas(aulaIds, data) {
    var mudou = false;
    cacheRel = null; cacheGrupos = null;
    (aulaIds || []).forEach(function (id) {
      var x = aula(id); if (!x || x.aula.concluido) return;
      var l = leituraAula(x.aula);
      if (l.total && l.lidas >= l.total) {
        if (x.aula.herdado) delete x.aula.herdado;
        x.aula.concluido = true; x.aula.dataConclusao = data || UI.hoje(); mudou = true;
      }
    });
    if (mudou) salvar();
  }

  // ---------- Tópicos antigos como aulas ----------
  // Matérias sem nenhuma aula cujos blocos têm tópicos antigos (arquivados na troca para o TEC): cada tópico pode
  // virar uma aula PDF. Devolve [{ disciplina, blocos: [{ bloco, topicos }], total, concluidos }].
  function topicosParaAulas() {
    var r = [];
    disciplinas().forEach(function (d) {
      var bs = blocosDe(d.id);
      if (bs.some(function (b) { return (b.materiais || []).length; })) return;
      var lista = [], total = 0, concluidos = 0;
      bs.forEach(function (b) {
        var ts = db.topicos.filter(function (t) { return t.blocoId === b.id && t.arquivado && !t.tec && !t.herdado; }).sort(porOrdem);
        if (!ts.length) return;
        lista.push({ bloco: b, topicos: ts });
        total += ts.length;
        concluidos += ts.filter(function (t) { return t.concluido; }).length;
      });
      if (total) r.push({ disciplina: d, blocos: lista, total: total, concluidos: concluidos });
    });
    return r;
  }
  // Cria as aulas (PDF, curso e páginas informados). O tópico concluído vira aula concluída na mesma data, marcada
  // como herdada: o XP já foi ganho no tópico. Os tópicos continuam arquivados (Histórico e XP intactos).
  function converterTopicosEmAulas(disciplinaIds, campos) {
    var n = 0;
    topicosParaAulas().forEach(function (x) {
      if (disciplinaIds.indexOf(x.disciplina.id) < 0) return;
      x.blocos.forEach(function (y) {
        y.bloco.materiais = y.bloco.materiais || [];
        y.topicos.forEach(function (t) {
          var a = Object.assign({ id: novoId(), concluido: !!t.concluido, dataConclusao: t.concluido ? (t.dataConclusao || null) : null, origemTopico: t.id },
            camposMaterial({ tipo: 'pdf', nome: t.nome, curso: campos.curso, paginas: campos.paginas, link: '' }));
          if (a.concluido) a.herdado = true;
          y.bloco.materiais.push(a);
          n++;
        });
      });
    });
    if (n) salvar();
    return n;
  }

  var TIPOS_MATERIAL = [['pdf', 'PDF'], ['video', 'Videoaula'], ['resumo', 'Resumo'], ['lei', 'Lei Seca']];
  function camposMaterial(campos) {
    var tipo = TIPOS_MATERIAL.some(function (x) { return x[0] === campos.tipo; }) ? campos.tipo : 'pdf';
    var r = { tipo: tipo, nome: (campos.nome || '').trim(), curso: (campos.curso || '').trim(), link: normalizarLink(campos.link) };
    r.paginas = tipo === 'pdf' && Number(campos.paginas) > 0 ? Math.round(Number(campos.paginas)) : null;
    return r;
  }
  function criarMaterial(blocoId, campos) {
    var b = bloco(blocoId); if (!b) return;
    b.materiais = b.materiais || [];
    var a = Object.assign({ id: novoId(), concluido: false, dataConclusao: null }, camposMaterial(campos));
    // Bloco cuja teoria já estava concluída antes da troca: a aula nova entra concluída (sem XP de novo).
    var h = b.herancaTeoria;
    if (h && h.concluida && (b.materiais || []).every(function (x) { return x.concluido; })) { a.concluido = true; a.dataConclusao = h.data || UI.hoje(); a.herdado = true; }
    b.materiais.push(a);
    salvar();
    return a;
  }
  function atualizarMaterial(blocoId, id, campos) {
    var b = bloco(blocoId), m = b && buscar(b.materiais || [], id); if (!m) return;
    Object.assign(m, camposMaterial(campos));
    salvar();
  }
  // Passa a aula para outro bloco (vai para o fim da lista dele). O id não muda: estudos lançados, PDF e grifos continuam com ela.
  function moverMaterial(deBlocoId, id, paraBlocoId) {
    var de = bloco(deBlocoId), para = bloco(paraBlocoId), m = de && buscar(de.materiais || [], id);
    if (!m || !para || de === para) return;
    de.materiais = de.materiais.filter(function (x) { return x.id !== id; });
    para.materiais = para.materiais || [];
    para.materiais.push(m);
    salvar();
  }
  function excluirMaterial(blocoId, id) {
    var b = bloco(blocoId); if (!b) return;
    if (window.PdfsDados) { PdfsDados.apagarAula(id).catch(function (e) { console.error(e); }); PdfsDados.apagarAula('questoes-' + id).catch(function (e) { console.error(e); }); }
    Object.keys(db.respostasPdf).forEach(function (k) { if (k.indexOf(id + '|') === 0) delete db.respostasPdf[k]; });
    var am = buscar(b.materiais || [], id);
    if (am && am.arquivo && am.arquivo.driveId && window.Drive) Drive.apagar(am.arquivo.driveId);
    b.materiais = (b.materiais || []).filter(function (m) { return m.id !== id; });
    salvar();
  }
  // Ficha do PDF enviado (o arquivo fica em PdfsDados, só no aparelho): { nome, tamanho, paginas } ou null.
  function definirArquivoAula(id, ficha) {
    var x = aula(id); if (!x) return;
    // Trocou ou removeu o PDF: o arquivo antigo do Google Drive vai para a lixeira de lá.
    var antigo = x.aula.arquivo && x.aula.arquivo.driveId;
    if (antigo && (!ficha || ficha.driveId !== antigo) && window.Drive) Drive.apagar(antigo);
    // Trocou por outro arquivo: as páginas lançadas no PDF antigo não valem para o novo (a contagem recomeça;
    // o marcador do leitor mostra onde continuar). Só a ficha do Drive atualizada (mesmo arquivo) não conta como troca.
    var anterior = x.aula.arquivo;
    if (ficha && anterior && (anterior.nome !== (ficha.nome || 'aula.pdf') || (Number(anterior.tamanho) || 0) !== (Number(ficha.tamanho) || 0))) {
      x.aula.leituraBase = { em: Date.now(), paginas: 0 };
    }
    if (ficha) { x.aula.arquivo = { nome: ficha.nome || 'aula.pdf', tamanho: Number(ficha.tamanho) || 0, paginas: Number(ficha.paginas) || 0 }; if (ficha.driveId) x.aula.arquivo.driveId = ficha.driveId; }
    else delete x.aula.arquivo;
    // Outro arquivo: as questões são reconhecidas de novo (as respostas valem para as que tiverem o mesmo texto).
    if (!ficha || (x.aula.questoes && x.aula.questoes.arq !== arqDaFicha(x.aula.arquivo))) delete x.aula.questoes;
    salvar();
  }
  function arqDaFicha(f) { return f ? f.nome + '|' + f.tamanho : ''; }
  function cursosUsados() {
    var r = {};
    db.blocos.forEach(function (b) { (b.materiais || []).forEach(function (m) { if (m.curso) r[m.curso] = true; }); });
    return Object.keys(r).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
  }

  function definirApelido(nomeNormalizado, valor) {
    db.apelidos[nomeNormalizado] = valor;
    salvar();
  }

  // ---------- Backup ----------
  function exportar() { return JSON.stringify(db, null, 2); }

  function importar(texto) {
    var d = JSON.parse(texto);
    if (!d || !Array.isArray(d.disciplinas)) throw new Error('Arquivo não parece ser um backup deste programa.');
    db = normalizar(d);
    dispensarAnotacoesAntigas();
    salvar();
  }

  function limpar() { db = vazio(); salvar(); }

  // Ao abrir: marca só em memória (sem mudar a data dos dados, para não passar na frente da nuvem); vai junto na próxima gravação.
  // Fica aqui no fim porque precisa das constantes do plano de teoria já definidas.
  dispensarAnotacoesAntigas();

  function estaVazio() { return db.disciplinas.length === 0; }
  // Sem nenhuma matéria em fase alguma (para a sincronização: dados vazios nunca vencem dados preenchidos).
  function semDados(d) {
    d = d || db;
    if (!d || (Array.isArray(d.disciplinas) && d.disciplinas.length)) return !d;
    var e = d.espacos || {};
    return !Object.keys(e).some(function (k) { return e[k] && Array.isArray(e[k].disciplinas) && e[k].disciplinas.length; });
  }

  function carregarExemplo() {
    var trib = criarDisciplina({ nome: 'Direito Tributário', cor: '#4f7cff', peso: 10 });
    var b1 = criarBloco(trib.id, 'Bloco 01');
    criarTopicos(b1.id, ['Introdução ao Direito Tributário.', 'Tributos (arts. 03º ao 08º, 16 a 18, 76 a 82 - CTN).']);
    var b2 = criarBloco(trib.id, 'Bloco 02');
    criarTopicos(b2.id, ['Limitações Constitucionais ao Poder de Tributar (arts. 150 a 152 - CF/88).', 'Princípios Tributários e Imunidades Tributárias.']);
    var b3 = criarBloco(trib.id, 'Bloco 03');
    criarTopicos(b3.id, ['Competência Tributária.', 'Repartição de Receitas Tributárias.', 'Impostos de Competência dos Municípios (art. 156 - CF/88).']);
    topicosDe(b1.id).concat(topicosDe(b2.id)).forEach(function (t, i) {
      definirConcluido(t.id, true, UI.somarDias(UI.hoje(), -(i + 2)));
    });
    agendarRevisao(topicosDe(b2.id)[0].id, UI.somarDias(UI.hoje(), 3));

    var bancas = criarPasta(trib.id, 'Bancas CEBRASPE, FCC e FGV');
    var c1 = criarCaderno(bancas.id, { nome: 'Bloco 01', assunto: 'Introdução e Tributos', link: 'https://www.tecconcursos.com.br/', prioridade: 'alta', totalQuestoes: 115 });
    var c2 = criarCaderno(bancas.id, { nome: 'Bloco 02', assunto: 'Limitações Constitucionais ao Poder de Tributar', link: 'https://www.tecconcursos.com.br/', prioridade: 'alta', totalQuestoes: 110 });
    criarCaderno(bancas.id, { nome: 'Bloco 03', assunto: 'Competência Trib. e Repartição de Receitas', prioridade: 'media', totalQuestoes: 110 });
    criarPasta(trib.id, 'Revisão ERRADAS');
    db.sessoes.push(
      { id: novoId(), data: UI.somarDias(UI.hoje(), -5), disciplinaId: trib.id, segundos: 5400, tipo: 'questoes', topicoIds: [],
        cadernos: [{ cadernoId: c1.id, acertos: 94, erros: 21 }], anotacao: '', criadoEm: Date.now() },
      { id: novoId(), data: UI.somarDias(UI.hoje(), -2), disciplinaId: trib.id, segundos: 4200, tipo: 'questoes', topicoIds: [],
        cadernos: [{ cadernoId: c2.id, acertos: 81, erros: 27 }], anotacao: 'Fazer as 2 questões que faltam do Bloco 02 e começar o Bloco 03.', criadoEm: Date.now() }
    );
    salvar();

    var adm = criarDisciplina({ nome: 'Direito Administrativo', cor: '#e5534b', peso: 8 });
    var a1 = criarBloco(adm.id, 'Bloco 01');
    criarTopicos(a1.id, ['Princípios da Administração Pública.', 'Organização Administrativa.', 'Atos Administrativos.', 'Poderes Administrativos.']);
    definirConcluido(topicosDe(a1.id)[0].id, true, UI.somarDias(UI.hoje(), -3));

    var port = criarDisciplina({ nome: 'Português', cor: '#2bb5a0', peso: 6 });
    var p1 = criarBloco(port.id, 'Bloco 01');
    criarTopicos(p1.id, ['Interpretação de Textos.', 'Classes de Palavras.', 'Concordância Verbal e Nominal.']);

    definirCiclo([
      { disciplinaId: trib.id, minutosPlanejados: 120 },
      { disciplinaId: adm.id, minutosPlanejados: 90 },
      { disciplinaId: port.id, minutosPlanejados: 60 },
      { disciplinaId: trib.id, minutosPlanejados: 60 }
    ]);
  }

  return {
    get db() { return db; },
    numerosTec: numerosTec, adicionarErradas: adicionarErradas, erradasParaRefazer: erradasParaRefazer, marcarErrada: marcarErrada,
    desfazerErrada: desfazerErrada, tirarErrada: tirarErrada, dispensarErradas: dispensarErradas, erradasSemLinks: erradasSemLinks, errosDaSessao: errosDaSessao,
    salvar: salvar, substituir: substituir,
    novoId: novoId,
    porOrdem: porOrdem,
    disciplinas: disciplinas, disciplina: disciplina, materias: materias, ordemImportancia: ordemImportancia,
    TI_BLOCOS: TI_BLOCOS, fluenciaParaTI: fluenciaParaTI, dispensarTI: dispensarTI, adicionarTI: adicionarTI,
    ehGrupo: ehGrupo, grupos: grupos, grupoAtivo: grupoAtivo, membrosDoGrupo: membrosDoGrupo, membrosFundidos: membrosFundidos, materiaNoCiclo: materiaNoCiclo,
    idsDaUnidade: idsDaUnidade, unidadeQuestoes: unidadeQuestoes, unidadesQuestoes: unidadesQuestoes, idsQuestoes: idsQuestoes, donaRevisao: donaRevisao, fontesRevisao: fontesRevisao, bloqueio: bloqueio, possiveisAntes: possiveisAntes, definirDependencia: definirDependencia, criarGrupo: criarGrupo, definirGrupo: definirGrupo,
    EXATAS_GUIA: EXATAS_GUIA, acharMateria: acharMateria, exatasParaSeparar: exatasParaSeparar, separarExatas: separarExatas, dispensarSeparacaoExatas: dispensarSeparacaoExatas, blocosDeTeoria: blocosDeTeoria,
    criarDisciplina: criarDisciplina, atualizarDisciplina: atualizarDisciplina, excluirDisciplina: excluirDisciplina, moverDisciplina: moverDisciplina,
    modoDeEstudo: modoDeEstudo, comOrigemQuestoes: comOrigemQuestoes,
    blocosDe: blocosDe, bloco: bloco, criarBloco: criarBloco, atualizarBloco: atualizarBloco, excluirBloco: excluirBloco,
    relevancia: relevancia, definirRelevancia: definirRelevancia,
    topicosDe: topicosDe, topico: topico, topicosDaDisciplina: topicosDaDisciplina,
    criarTopicos: criarTopicos, atualizarTopico: atualizarTopico, excluirTopico: excluirTopico,
    definirConcluido: definirConcluido, agendarRevisao: agendarRevisao, concluirRevisao: concluirRevisao,
    pastasDe: pastasDe, pasta: pasta, pastaTeoria: pastaTeoria, pastaErros: pastaErros, pastaFixa: pastaFixa,
    pastaSimulado: pastaSimulado, pastaFavoritas: pastaFavoritas,
    NOME_PASTA_TEORIA: NOME_PASTA_TEORIA, NOME_PASTA_ERROS: NOME_PASTA_ERROS,
    NOME_PASTA_SIMULADO: NOME_PASTA_SIMULADO, NOME_PASTA_FAVORITAS: NOME_PASTA_FAVORITAS, NOME_PASTA_FRACOS: NOME_PASTA_FRACOS, pastaFracos: pastaFracos,
    simuladosDe: simuladosDe, TIPOS_SIMULADO: TIPOS_SIMULADO, tipoSimulado: tipoSimulado, METAS_FAVORITAS: METAS_FAVORITAS, criarPasta: criarPasta,
    GRUPOS_FAVORITAS: GRUPOS_FAVORITAS, ORDEM_FAVORITAS: ORDEM_FAVORITAS, GRUPOS_TODOS: GRUPOS_TODOS, GRUPO_FAVORITAS_LEITURA: GRUPO_FAVORITAS_LEITURA, cadernoFavorito: cadernoFavorito, grupoLivre: grupoLivre,
    planoRevisao: planoRevisao,
    rodadaFavorita: rodadaFavorita, rodadaAberta: rodadaAberta, rodadaExibida: rodadaExibida, marcarRodadaVazia: marcarRodadaVazia,
    paresDeBlocos: paresDeBlocos, nomePar: nomePar, cadernoDoPar: cadernoDoPar, parSemCaderno: parSemCaderno,
    gruposDeErros: gruposDeErros, parDoCaderno: parDoCaderno, atualizarPasta: atualizarPasta, excluirPasta: excluirPasta,
    cadernosDe: cadernosDe, caderno: caderno, cadernosDaDisciplina: cadernosDaDisciplina,
    criarCaderno: criarCaderno, atualizarCaderno: atualizarCaderno, moverCaderno: moverCaderno, excluirCaderno: excluirCaderno,
    blocoSemCaderno: blocoSemCaderno, cadernoDoBloco: cadernoDoBloco,
    numBaterias: numBaterias, divisaoBaterias: divisaoBaterias, divisaoIgual: divisaoIgual, divisaoPadrao: divisaoPadrao,
    bateriasCaderno: bateriasCaderno, planoTeoria: planoTeoria,
    proximaDoCiclo: itemAtualCiclo, avancarCiclo: avancarCiclo, irParaPosicaoCiclo: irParaPosicaoCiclo,
    sessoesDaPosicaoCiclo: sessoesDaPosicaoCiclo,
    definirCiclo: definirCiclo, recomecarCiclo: recomecarCiclo,
    grupoAfinidade: grupoAfinidade, vagasNoCiclo: vagasNoCiclo, contagensCiclo: contagensCiclo,
    ajustarCicloAuto: ajustarCicloAuto, dispensarAjusteCiclo: dispensarAjusteCiclo, MATERIAS_TEORIA_CICLO: MATERIAS_TEORIA_CICLO, gerarOrdemCiclo: gerarOrdemCiclo, ordemDaLista: ordemDaLista,
    mudancasDeModo: mudancasDeModo, materiasForaDoCiclo: materiasForaDoCiclo, atualizarCicloPorModo: atualizarCicloPorModo,
    aceitarModosAtuais: aceitarModosAtuais, lugarMaisLonge: lugarMaisLonge,
    revisto: revisto, marcarRevisto: marcarRevisto, registroRevisto: registroRevisto,
    mesImportacao: mesImportacao, ultimoDiaMes: ultimoDiaMes, somarMeses: somarMeses, importacaoDoMes: importacaoDoMes,
    importacaoCompleta: importacaoCompleta, situacaoHistorico: situacaoHistorico, MESES_HISTORICO: MESES_HISTORICO,
    metaFracosDe: metaFracosDe, FRACOS_ASSUNTOS: FRACOS_ASSUNTOS,
    sessao: sessao, criarSessao: criarSessao, fecharMeta: fecharMeta, metaDaSessao: metaDaSessao, atualizarSessao: atualizarSessao, excluirSessao: excluirSessao,
    statsQuestoes: statsQuestoes, statsCaderno: statsCaderno, statsPasta: statsPasta,
    progressoTeoria: progressoTeoria, progressoBloco: progressoBloco,
    sessoesDe: sessoesDe, ultimoEstudo: ultimoEstudo, tempoAcumulado: tempoAcumulado,
    ultimaAnotacao: ultimaAnotacao, ultimoEstudoTopico: ultimoEstudoTopico, revisoesPendentes: revisoesPendentes,
    importacoes: importacoes, fimUltimaImportacao: fimUltimaImportacao, adicionarImportacao: adicionarImportacao,
    excluirImportacao: excluirImportacao, definirApelido: definirApelido,
    BANCAS: BANCAS, NOME_BANCA: NOME_BANCA, incidenciasDe: incidenciasDe, incidencia: incidencia, salvarIncidencia: salvarIncidencia,
    excluirIncidencia: excluirIncidencia, arvoreIncidencia: arvoreIncidencia, descendentes: descendentes, somarIncidencia: somarIncidencia,
    estrelasPorRazao: estrelasPorRazao, mesclarComRemoto: mesclarComRemoto, relevanciasDaDisciplina: relevanciasDaDisciplina, incidenciaBloco: incidenciaBloco,
    definirAssuntosTec: definirAssuntosTec, topicosHistoricos: topicosHistoricos,
    aulasDe: aulasDe, aula: aula, aulasHistoricas: aulasHistoricas, definirAulaConcluida: definirAulaConcluida, ultimoEstudoAula: ultimoEstudoAula, nomeAula: nomeAula,
    paginasPorMeta: paginasPorMeta, definirPaginasPorMeta: definirPaginasPorMeta, totalPaginas: totalPaginas, paginasLidas: paginasLidas,
    leituraAula: leituraAula, metasDaTeoria: metasDaTeoria, concluirLidas: concluirLidas,
    andamentoMeta: andamentoMeta, questoesPdf: questoesPdf, acertoPdf: acertoPdf, tituloPdf: tituloPdf, ordemPdf: ordemPdf, questoesDaAula: questoesDaAula, questoesDaMetaPdf: questoesDaMetaPdf, QUESTOES_META_PDF: QUESTOES_META_PDF, definirQuestoesAula: definirQuestoesAula, definirSemQuestoes: definirSemQuestoes, pdfsParaTrocar: pdfsParaTrocar, pdfNoPadrao: pdfNoPadrao, marcarPdfAntigo: marcarPdfAntigo, arqDaFicha: arqDaFicha,
    respostaPdf: respostaPdf, responderPdf: responderPdf, etapaDaChave: etapaDaChave, questoesDaEtapaPdf: questoesDaEtapaPdf, sortearBateria: sortearBateria, situacaoPdf: situacaoPdf, chavePdfAtual: chavePdfAtual, nomeParte: nomeParte, GRUPO_ERRADAS_PDF: GRUPO_ERRADAS_PDF,
    topicosParaAulas: topicosParaAulas, definirArquivoAula: definirArquivoAula, ajustarLeituraAula: ajustarLeituraAula, converterTopicosEmAulas: converterTopicosEmAulas,
    TIPOS_MATERIAL: TIPOS_MATERIAL, criarMaterial: criarMaterial, atualizarMaterial: atualizarMaterial, excluirMaterial: excluirMaterial, moverMaterial: moverMaterial, cursosUsados: cursosUsados,
    atualizarPerfil: atualizarPerfil, criarPausa: criarPausa, encerrarPausa: encerrarPausa,
    ESFERAS: ESFERAS, BANCAS_EDITAL: BANCAS_EDITAL, concurso: concurso, concursos: concursos, faseAtual: faseAtual, infoFase: infoFase,
    posEdital: posEdital, bancaReferencia: bancaReferencia, nomeBancaEdital: nomeBancaEdital, diasParaProva: diasParaProva,
    criarConcurso: criarConcurso, atualizarConcurso: atualizarConcurso, excluirConcurso: excluirConcurso, trocarFase: trocarFase,
    espacoDe: espacoDe, idsDasFases: idsDasFases, comTodosOsEspacos: comTodosOsEspacos, estaMesclado: estaMesclado, faseDe: faseDe,
    exportar: exportar, importar: importar, limpar: limpar, estaVazio: estaVazio, semDados: semDados, carregarExemplo: carregarExemplo
  };
})();
