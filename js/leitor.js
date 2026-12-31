// Leitor de PDF das aulas (#/leitor/<aulaId>[/<pagina>]): PDF.js, grifos coloridos e anotações.
// O PDF fica só neste aparelho (PdfsDados); grifos, notas e a última página vão para a nuvem.
// "Páginas lidas" ao lançar a tarefa: pelo marcador de continuidade (lido até a página antes dele) ou,
// sem ele, pelas páginas que ficaram na tela por 5 s ou mais.
var Leitor = (function () {
  var el = UI.el;
  var PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  // Marca-texto igual ao da extensão do TEC: faixa reta com pontas redondas, encaixada na linha de texto,
  // nas mesmas cores (mistura "multiply": o texto por baixo continua nítido).
  var CORES = [['amarelo', '#FFE283'], ['verde', '#BFEBB2'], ['azul', '#BFDCFB'], ['vermelho', '#FF9696'], ['lilas', '#DCCDFB']];
  var NOMES_COR = { amarelo: 'Amarelo', verde: 'Verde', azul: 'Azul', vermelho: 'Vermelho', lilas: 'Lilás' };
  var CHAVE_LEITURA = 'controle-estudos.leitura-dia', CHAVE_NOITE = 'controle-estudos.leitor-noturno';
  var SEGUNDOS_LIDA = 5;
  var carregando = null;
  var v = null; // leitor aberto: { aulaId, doc, raiz, paginas: [...], itens, zoom, ... }

  function carregarPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (carregando) return carregando;
    carregando = new Promise(function (ok, erro) {
      var s = document.createElement('script');
      s.src = PDFJS + 'pdf.min.js';
      s.onload = function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
      s.onerror = function () { carregando = null; erro(new Error('Não foi possível carregar o leitor de PDF (sem internet?).')); };
      document.head.appendChild(s);
    });
    return carregando;
  }

  // Quantas páginas tem o arquivo (usado ao enviar o PDF na aula).
  function contarPaginas(arquivo) {
    return carregarPdfJs().then(function (lib) {
      return arquivo.arrayBuffer().then(function (buf) { return lib.getDocument({ data: buf }).promise; });
    }).then(function (doc) { var n = doc.numPages; doc.destroy(); return n; });
  }

  // ---------- Leitura do dia (para "Páginas lidas") ----------
  function lerLeituras() { try { return JSON.parse(localStorage.getItem(CHAVE_LEITURA) || '{}') || {}; } catch (e) { return {}; } }
  function gravarLeituras(x) { try { localStorage.setItem(CHAVE_LEITURA, JSON.stringify(x)); } catch (e) { /* só a sugestão */ } }
  function marcarLida(aulaId, pagina) {
    var x = lerLeituras(), hoje = UI.hoje(), r = x[aulaId];
    if (!r || r.dia !== hoje) r = { dia: hoje, de: pagina, ate: pagina };
    r.de = Math.min(r.de, pagina); r.ate = Math.max(r.ate, pagina);
    x[aulaId] = r;
    gravarLeituras(x);
  }
  function leituraDoDia(aulaId) { var r = lerLeituras()[aulaId]; return r && r.dia === UI.hoje() ? r : null; }
  // Leitura feita hoje em outro aparelho (vem com os grifos da aula, pela nuvem): junta com a deste aparelho.
  function trazerLeitura(aulaId) {
    return PdfsDados.sincronizarGrifos(aulaId).then(function (rec) {
      if (rec && rec.itens) guardarMarcador(aulaId, marcadorDosItens(rec.itens));
      var r = rec && rec.leituraDia;
      if (!r || r.dia !== UI.hoje()) return leituraDoDia(aulaId);
      var x = lerLeituras(), l = x[aulaId];
      x[aulaId] = l && l.dia === r.dia ? { dia: r.dia, de: Math.min(l.de, r.de), ate: Math.max(l.ate, r.ate) } : r;
      gravarLeituras(x);
      return x[aulaId];
    }).catch(function () { return leituraDoDia(aulaId); });
  }
  // ---------- Marcador de continuidade ----------
  // Um por aula: a linha onde a leitura parou. Marcado na linha 3 da página 20 = lido até a página 19;
  // a próxima leitura começa ali. Vai para a nuvem junto com os grifos (item tipo 'marcador'); aqui fica uma
  // cópia para o formulário da tarefa ler sem abrir o PDF.
  var CHAVE_MARCADORES = 'controle-estudos.leitor-marcadores';
  function lerMarcadores() { try { return JSON.parse(localStorage.getItem(CHAVE_MARCADORES) || '{}') || {}; } catch (e) { return {}; } }
  function marcadorDe(aulaId) { return lerMarcadores()[aulaId] || null; }
  function marcadorDosItens(itens) { return (itens || []).filter(function (i) { return i.tipo === 'marcador'; })[0] || null; }
  function guardarMarcador(aulaId, m) {
    var x = lerMarcadores();
    if (m) x[aulaId] = { pagina: m.pagina, y: m.y, dia: m.dia, em: m.em }; else delete x[aulaId];
    try { localStorage.setItem(CHAVE_MARCADORES, JSON.stringify(x)); } catch (e) { /* só a cópia */ }
  }
  function limparLeituraNaNuvem(aulaId) { PdfsDados.obterGrifos(aulaId).then(function (rec) { if (rec.leituraDia) PdfsDados.salvarGrifos(aulaId, rec.itens, rec.ultimaPagina, null); }).catch(function () {}); }
  function limparLeitura(aulaId) { var x = lerLeituras(); delete x[aulaId]; gravarLeituras(x); limparLeituraNaNuvem(aulaId); }

  // ---------- Abertura ----------
  function render(raiz, partes) {
    var aulaId = partes[0], x = aulaId && Dados.aula(aulaId);
    if (!x) { raiz.appendChild(el('div', { class: 'vazio' }, [el('p', { class: 'vazio-destaque', text: 'Aula não encontrada.' }), el('a', { class: 'btn btn-secundario', href: '#/teoria', text: 'Ir para a Teoria' })])); return; }
    var pagina = Number(partes[1]) || 0;
    // A tela é redesenhada a cada atualização do programa: o leitor aberto é reaproveitado (não recarrega o PDF).
    if (v && v.aulaId === aulaId) {
      raiz.appendChild(v.raiz);
      if (pagina && pagina !== v.paginaPedida) { v.paginaPedida = pagina; irParaPagina(pagina); }
      atualizarInfo();
      return;
    }
    fechar();
    var caixa = el('div', { class: 'leitor' });
    raiz.appendChild(caixa);
    if (!PdfsDados.temPdf(aulaId)) { semPdf(caixa, x); return; }
    caixa.appendChild(el('div', { class: 'leitor-carregando', text: 'Abrindo o PDF…' }));
    Promise.all([carregarPdfJs(), PdfsDados.obterPdf(aulaId), PdfsDados.sincronizarGrifos(aulaId)]).then(function (r) {
      if (!r[1]) { caixa.innerHTML = ''; semPdf(caixa, x); return; }
      return r[1].blob.arrayBuffer().then(function (buf) { return r[0].getDocument({ data: buf }).promise; }).then(function (doc) {
        if (!document.body.contains(caixa)) { doc.destroy(); return; }
        montar(caixa, x, doc, r[2], pagina);
      });
    }).catch(function (e) {
      console.error(e);
      caixa.innerHTML = '';
      caixa.appendChild(el('div', { class: 'vazio' }, [el('p', { class: 'vazio-destaque', text: 'Não foi possível abrir o PDF.' }), el('p', { text: e.message || '' })]));
    });
  }

  // A aula tem (ou não) PDF cadastrado, mas o arquivo não está neste aparelho.
  function semPdf(caixa, x) {
    var a = x.aula;
    var entrada = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true, onchange: function () {
      var f = entrada.files[0]; if (!f) return;
      enviarPdf(a, f).then(function () { v = null; App.atualizar(); });
    } });
    // O PDF está no Google Drive (enviado de outro aparelho): baixa e guarda aqui.
    var noDrive = a.arquivo && a.arquivo.driveId && window.Drive && Drive.configurado();
    var barra = el('div', { class: 'leitor-download', hidden: true }, [el('span', { class: 'leitor-download-texto', text: 'Baixando do Google Drive…' }), UI.barra(0)]);
    function baixar() {
      barra.hidden = false;
      Drive.baixarPdf(a.id, function (p) { var b = barra.querySelector('.barra-preenchida'); if (b) b.style.width = Math.round(p * 100) + '%'; barra.querySelector('.leitor-download-texto').textContent = 'Baixando do Google Drive… ' + Math.round(p * 100) + '%'; })
        .then(function () { v = null; App.atualizar(); })
        .catch(function (e) { barra.querySelector('.leitor-download-texto').textContent = e.message; });
    }
    if (noDrive && Drive.temToken()) setTimeout(baixar, 0);
    caixa.appendChild(el('div', { class: 'vazio' }, [
      el('p', { class: 'vazio-destaque', text: Dados.nomeAula(a) }),
      el('p', { text: noDrive ? 'O PDF desta aula está no seu Google Drive. ' + (Drive.temToken() ? 'Baixando para este aparelho (só na primeira vez).' : 'Clique em "Baixar do Google Drive" para trazê-lo a este aparelho (só na primeira vez).')
        : a.arquivo ? 'O PDF desta aula (' + a.arquivo.nome + ') foi enviado em outro aparelho e não está neste. Envie o arquivo aqui para ler.' : 'Esta aula ainda não tem PDF. Envie o arquivo para ler, grifar e anotar aqui.' }),
      noDrive ? barra : null,
      noDrive && !Drive.temToken() ? el('div', { class: 'vazio-acoes' }, [UI.botao('Baixar do Google Drive', baixar, 'btn-primario')]) : null,
      el('div', { class: 'vazio-acoes' }, [UI.botao(noDrive ? 'Enviar outro PDF…' : 'Enviar PDF…', function () { entrada.click(); }, noDrive ? 'btn-secundario' : 'btn-primario'), voltarBotao(x)]),
      entrada
    ]));
  }

  // Guarda o PDF neste aparelho e a ficha dele na aula. As páginas da aula (só as de teoria) não são trocadas.
  function enviarPdf(a, arquivo) {
    if (!/\.pdf$/i.test(arquivo.name) && arquivo.type !== 'application/pdf') { UI.aviso('Escolha um arquivo PDF'); return Promise.reject(new Error('não é PDF')); }
    return contarPaginas(arquivo).then(function (n) {
      return PdfsDados.guardarPdf(a.id, arquivo, n).then(function () {
        Dados.definirArquivoAula(a.id, { nome: arquivo.name, tamanho: arquivo.size, paginas: n });
        // Vai também para o Google Drive (fila: se estiver sem internet ou sem permissão, sobe depois).
        if (window.Drive && Drive.configurado()) Drive.enviarPdf(a.id);
        var noDrive = window.Drive && Drive.configurado() && Drive.ligado() ? ' · enviando para o Google Drive' : '', x = Dados.aula(a.id);
        var tec = !x || !Dados.questoesPdf(x.bloco.disciplinaId);
        if (tec) UI.aviso(noDrive ? 'PDF guardado (' + n + ' páginas)' + noDrive : 'PDF guardado neste aparelho (' + n + ' páginas)');
        if (!x) return n;
        // Questões do PDF: separa a teoria das questões, que passam a ser respondidas no programa.
        // Matéria que usa o TEC: lê só para contar as páginas de teoria dos PDFs do padrão novo.
        if (!tec) UI.aviso('Lendo as questões do PDF…');
        return QuestoesPdf.processar(a.id, tec).then(function (g) {
          if (tec) { if (g.questoes.length) UI.aviso('PDF guardado: ' + Dados.aula(a.id).aula.questoes.teoria + ' páginas de teoria' + noDrive); return n; }
          var f = Dados.aula(a.id).aula.questoes || {};
          UI.aviso(g.questoes.length ? (f.mista ? f.teoria + ' páginas de leitura, com ' + g.questoes.length + ' questões ao longo delas' : f.teoria + ' páginas de teoria e ' + g.questoes.length + ' questões' + (f.fixacao ? ' na bateria final' : '')) + noDrive : 'PDF guardado, mas nenhuma questão foi reconhecida nele' + noDrive); return n;
        }, function (e) { console.error(e); if (!tec) UI.aviso('PDF guardado, mas não foi possível ler as questões'); return n; });
      });
    }).catch(function (e) { if (e && e.message !== 'não é PDF') { console.error(e); UI.aviso('Não foi possível ler esse PDF'); } throw e; });
  }

  function voltarBotao(x) {
    return el('a', { class: 'btn btn-secundario', href: '#/teoria/' + x.bloco.disciplinaId, text: 'Voltar para a matéria' });
  }

  function fechar() {
    if (!v) return;
    salvarAgora();
    clearInterval(v.relogio);
    if (v.observador) v.observador.disconnect();
    try { v.doc.destroy(); } catch (e) { /* já fechado */ }
    if (mira) { mira.remove(); mira = null; }
    v = null;
  }

  // ---------- Montagem ----------
  function montar(caixa, x, doc, rec, pagina) {
    caixa.innerHTML = '';
    // A caneta no estilo OneNote chega em seguida; os traços já desenhados são refeitos com ela.
    carregarCaneta().then(function (ok) { if (ok && v && v.doc === doc) v.paginas.forEach(function (p) { if (p.desenhada) desenharItens(p.n); }); });
    var noite = false;
    try { noite = localStorage.getItem(CHAVE_NOITE) === '1'; } catch (e) { /* preferência */ }
    var lei = Dados.leituraAula(x.aula), fq = Dados.questoesPdf(x.bloco.disciplinaId) && Dados.questoesDaAula(x.aula).length && !pdfInteiro[x.aula.id] ? x.aula.questoes : null;
    if (fq && !(fq.teoria > 0 && fq.teoria <= doc.numPages)) fq = null;
    v = {
      aulaId: x.aula.id, x: x, doc: doc, raiz: caixa, total: fq ? fq.teoria : doc.numPages, corte: fq && fq.corta ? fq.y : 0, itens: rec.itens.slice(), ultima: rec.ultimaPagina || 0,
      zoom: 1, base: 1, paginas: [], visiveis: {}, ocupado: false, atual: 1, desdeAtual: Date.now(), notaModo: false, textos: {}, busca: { termo: '', pos: 0 },
      paginaPedida: pagina, noite: noite
    };
    guardarMarcador(v.aulaId, marcadorDosItens(v.itens));
    var marca = marcadorDosItens(v.itens);
    var inicial = pagina || (marca && marca.pagina) || v.ultima || (lei.total && !x.aula.concluido ? lei.inicio : 1);
    inicial = Math.max(1, Math.min(v.total, inicial));

    v.area = el('div', { class: 'leitor-area' + (noite ? ' noite' : '') });
    v.barra = barra();
    v.area.classList.toggle('modo-grifo', v.marcaTexto);
    caixa.appendChild(v.barra);
    caixa.appendChild(el('div', { class: 'leitor-corpo' }, [v.area]));
    v.area.addEventListener('scroll', aoRolar);
    v.area.addEventListener('click', aoClicar);

    doc.getPage(1).then(function (p1) {
      var vp = p1.getViewport({ scale: 1 });
      v.larguraPdf = vp.width; v.alturaPdf = vp.height;
      v.base = Math.min(2.2, Math.max(0.5, (v.area.clientWidth - 48) / vp.width));
      for (var i = 1; i <= v.total; i++) {
        var pg = el('div', { class: 'pdf-pagina', 'data-pagina': i });
        v.paginas.push({ n: i, el: pg, desenhada: false, escala: 0 });
        v.area.appendChild(pg);
      }
      if (fq) v.area.appendChild(fimTeoria(x));
      v.observador = new IntersectionObserver(function (es) {
        es.forEach(function (e) { var n = Number(e.target.getAttribute('data-pagina')); if (e.isIntersecting) v.visiveis[n] = true; else delete v.visiveis[n]; });
        processarFila();
      }, { root: v.area, rootMargin: '600px 0px' });
      v.paginas.forEach(function (p) { v.observador.observe(p.el); });
      dimensionar();
      irParaPagina(inicial, true);
      desenharPainel();
      atualizarInfo();
    });
    // A página que fica na tela por 5 s conta como lida; a posição é guardada a cada mudança.
    v.relogio = setInterval(function () {
      if (!v || !document.body.contains(v.raiz)) return;
      if (Date.now() - v.desdeAtual >= SEGUNDOS_LIDA * 1000) marcarLida(v.aulaId, v.atual);
    }, 1000);
  }

  // Matéria com as questões do PDF: o leitor mostra só a teoria e termina com o convite para as questões.
  var pdfInteiro = {};
  function fimTeoria(x) {
    var todas = Dados.questoesDaAula(x.aula).length, n = Dados.questoesDaMetaPdf(x.aula).length, st = Dados.situacaoPdf('aula|' + x.bloco.id + '|' + x.aula.id);
    return el('div', { class: 'leitor-fim' }, [
      el('strong', { text: 'Fim da teoria' }),
      el('span', { text: st.feitas ? st.feitas + ' de ' + n + ' questões deste PDF respondidas.' : 'Este PDF tem ' + todas + ' questões' + (todas > n ? ': ' + n + ' foram sorteadas para agora e as outras ficam para a bateria.' : ' para responder no programa.') }),
      UI.botao(st.feitas ? 'Ir para as questões' : 'Começar as questões', function () { QuestoesPdf.depoisDaTeoria(x.aula.id); }, 'btn-primario', 'play'),
      el('button', { type: 'button', class: 'link', text: 'Mostrar o PDF inteiro', onclick: function () { pdfInteiro[x.aula.id] = true; fechar(); App.atualizar(); } })
    ]);
  }

  function escala() { return v.base * v.zoom; }

  // Tamanho de todas as páginas pela 1ª (ajustado quando cada uma é desenhada) e redesenho do que está à vista.
  function dimensionar() {
    var s = escala();
    v.paginas.forEach(function (p) {
      var w = (p.largura || v.larguraPdf) * s, h = (p.altura || v.alturaPdf) * s;
      p.el.style.width = Math.round(w) + 'px'; p.el.style.height = Math.round(h) + 'px';
      if (p.desenhada && p.escala !== s) { p.desenhada = false; p.el.innerHTML = ''; }
    });
    var visiveis = v.paginas.filter(function (p) { var r = p.el.getBoundingClientRect(), a = v.area.getBoundingClientRect(); return r.bottom > a.top - 600 && r.top < a.bottom + 600; });
    visiveis.forEach(function (p) { v.visiveis[p.n] = true; });
    processarFila();
  }

  // Uma página por vez, começando pela mais perto da que está na tela (com o PDF grande, a página lida aparece primeiro).
  function processarFila() {
    if (!v || v.ocupado) return;
    var atual = v.atual, n = Object.keys(v.visiveis).map(Number).filter(function (k) { var p = v.paginas[k - 1]; return p && !p.desenhada && !p.desenhando; })
      .sort(function (a, b) { return Math.abs(a - atual) - Math.abs(b - atual); })[0];
    if (!n) return;
    var doc = v.doc;
    v.ocupado = true;
    desenhar(n).then(function () { if (v && v.doc === doc) { v.ocupado = false; processarFila(); } });
  }

  function desenhar(n) {
    var p = v && v.paginas[n - 1];
    if (!p || p.desenhada || p.desenhando) return Promise.resolve();
    var s = escala(), doc = v.doc;
    p.desenhando = true;
    // Se o zoom mudou enquanto a página era desenhada, o desenho é descartado e refeito na escala nova.
    function velho() { if (!v || v.doc !== doc) return true; if (escala() !== s) { p.desenhando = false; p.desenhada = false; return true; } return false; }
    return doc.getPage(n).then(function (page) {
      if (velho()) return;
      var vp1 = page.getViewport({ scale: 1 });
      p.largura = vp1.width; p.altura = vp1.height;
      // Desenha em pelo menos o dobro da resolução da tela: com zoom baixo, as letras pequenas ficam nítidas.
      var vp = page.getViewport({ scale: s }), dpr = Math.max(2, window.devicePixelRatio || 1);
      var MAX_PIXELS = 16e6; if (vp.width * vp.height * dpr * dpr > MAX_PIXELS) dpr = Math.max(1, Math.sqrt(MAX_PIXELS / (vp.width * vp.height)));
      p.el.style.width = Math.round(vp.width) + 'px'; p.el.style.height = Math.round(vp.height) + 'px';
      var canvas = el('canvas', { class: 'pdf-canvas' });
      canvas.width = Math.floor(vp.width * dpr); canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = Math.round(vp.width) + 'px'; canvas.style.height = Math.round(vp.height) + 'px';
      var grifos = el('div', { class: 'pdf-grifos' });
      var texto = el('div', { class: 'textLayer' });
      texto.style.setProperty('--scale-factor', s);
      var notas = el('div', { class: 'pdf-notas' });
      var links = el('div', { class: 'pdf-links' });
      var tinta = criarTinta(p, vp1);
      p.el.innerHTML = '';
      p.el.appendChild(canvas); p.el.appendChild(grifos); p.el.appendChild(texto); p.el.appendChild(links); p.el.appendChild(tinta); p.el.appendChild(notas);
      if (v.corte && n === v.total) p.el.appendChild(el('div', { class: 'pdf-corte', style: { top: v.corte * 100 + '%' } }, el('span', { text: 'As questões começam aqui' })));
      p.grifos = grifos; p.notas = notas; p.texto = texto; p.links = links; p.tinta = tinta;
      var ctx = canvas.getContext('2d');
      return page.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise.then(function () {
        return page.getTextContent();
      }).then(function (tc) {
        if (velho()) return null;
        v.textos[n] = tc.items.map(function (i) { return i.str; }).join(' ');
        return window.pdfjsLib.renderTextLayer({ textContentSource: tc, container: texto, viewport: vp, textDivs: [] }).promise;
      }).then(function () {
        if (velho()) return;
        p.desenhada = true; p.escala = s; p.desenhando = false;
        desenharItens(n);
        marcarBusca(n);
        return desenharLinks(page, vp, links);
      });
    }).catch(function (e) { p.desenhando = false; console.error('Página não desenhada', n, e); });
  }

  // ---------- Navegação ----------
  function topoDa(n) { var p = v.paginas[n - 1]; return p ? p.el.offsetTop - 12 : 0; }
  function irPara(n, semAnimar) {
    if (!v || !v.paginas.length) return;
    n = Math.max(1, Math.min(v.total, n));
    v.area.scrollTo({ top: topoDa(n), behavior: semAnimar ? 'auto' : 'smooth' });
    definirAtual(n);
  }
  // Abrir numa página: se o marcador de continuidade está nela ou mais à frente, vai direto para a linha dele
  // (a página pedida costuma ser "onde a leitura começa", e o marcador diz isso com exatidão).
  function irParaPagina(n, semAnimar) {
    var m = marcadorDosItens(v.itens), p = m && v.paginas[m.pagina - 1];
    if (!p || m.pagina < n) { irPara(n, semAnimar); return; }
    v.area.scrollTo({ top: Math.max(0, p.el.offsetTop + m.y * p.el.offsetHeight - v.area.clientHeight * 0.3), behavior: semAnimar ? 'auto' : 'smooth' });
    definirAtual(m.pagina);
    v.piscarAte = Date.now() + 2500;
    var f = p.el.querySelector('.pdf-continuar'); if (f) piscar(f);
  }
  function piscar(f) { f.classList.remove('piscando'); void f.offsetWidth; f.classList.add('piscando'); }
  function colocarMarcador(alvo, e) {
    var p = alvo.p, r = alvo.r, l = linhaDeTexto(p, r.left, r.right, e.clientY);
    var topo = l ? l.top - Math.max(2, l.h * 0.25) : e.clientY - 8;
    var antigo = marcadorDosItens(v.itens);
    var m = { id: Dados.novoId(), tipo: 'marcador', pagina: p.n, y: +Math.max(0, (topo - r.top) / r.height).toFixed(4), dia: UI.hoje(), em: Date.now() };
    v.itens = v.itens.filter(function (i) { return i.tipo !== 'marcador'; });
    v.itens.push(m);
    guardarMarcador(v.aulaId, m);
    ferramenta('');
    if (antigo && antigo.pagina !== p.n) desenharItens(antigo.pagina);
    desenharItens(p.n);
    salvarAgora(); atualizarInfo();
    UI.aviso(p.n > 1 ? 'Marcador na p. ' + p.n + ': lido até a p. ' + (p.n - 1) : 'Marcador na p. 1');
  }
  function removerMarcador() {
    var m = marcadorDosItens(v.itens); if (!m) return;
    v.itens = v.itens.filter(function (i) { return i !== m; });
    guardarMarcador(v.aulaId, null);
    desenharItens(m.pagina); salvarAgora(); atualizarInfo();
  }
  // Modelo A: fita na margem, linha tracejada acima da linha marcada e a etiqueta "Continuar daqui".
  function fitaMarcador(it) {
    var quando = new Date(it.em || Date.now());
    var f = el('div', { class: 'pdf-continuar', style: { top: it.y * 100 + '%' } }, [
      el('span', { class: 'pdf-continuar-fita' }),
      el('button', { type: 'button', class: 'pdf-continuar-rotulo', text: 'Continuar daqui',
        title: 'Marcado em ' + quando.toLocaleDateString('pt-BR') + ' às ' + quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '. Clique para remover.',
        onclick: function (e) { e.stopPropagation(); UI.confirmar('Remover o marcador de continuidade desta aula?', removerMarcador, 'Remover'); } })
    ]);
    if (v.piscarAte && Date.now() < v.piscarAte) piscar(f);
    return f;
  }
  function definirAtual(n) {
    if (v.atual === n) return;
    v.atual = n; v.desdeAtual = Date.now();
    agendarSalvar();
    atualizarInfo();
  }
  function aoRolar() {
    var meio = v.area.scrollTop + v.area.clientHeight / 3, n = 1;
    for (var i = 0; i < v.paginas.length; i++) { if (v.paginas[i].el.offsetTop <= meio) n = i + 1; else break; }
    definirAtual(n);
    fecharFlutuantes();
    esconderMira();
  }

  var timerSalvar = null;
  function agendarSalvar() { clearTimeout(timerSalvar); timerSalvar = setTimeout(salvarAgora, 1500); }
  function salvarAgora() { clearTimeout(timerSalvar); if (v) PdfsDados.salvarGrifos(v.aulaId, v.itens, v.atual, leituraDoDia(v.aulaId)).catch(function (e) { console.error(e); }); }

  // ---------- Barra (modelo A): tudo numa linha só, sem painel lateral ----------
  var CHAVE_MARCA = 'controle-estudos.leitor-marca-texto';
  function barra() {
    var x = v.x, a = x.aula;
    try { var mt = JSON.parse(localStorage.getItem(CHAVE_MARCA) || '{}'); v.marcaTexto = !!mt.ligado; if (mt.cor === 'rosa') mt.cor = 'vermelho'; v.corAtual = CORES.some(function (c) { return c[0] === mt.cor; }) ? mt.cor : CORES[0][0]; } catch (e) { v.marcaTexto = false; v.corAtual = CORES[0][0]; }
    v.campoPagina = el('input', { type: 'number', min: 1, class: 'leitor-pagina', 'aria-label': 'Página', onchange: function () { irPara(Number(v.campoPagina.value) || 1); } });
    v.infoTotal = el('span', { class: 'leitor-total' });
    v.infoLeitura = el('span', { class: 'leitor-leitura' });
    v.infoZoom = el('span', { class: 'leitor-zoom-valor' });
    v.campoBusca = el('input', { type: 'search', class: 'leitor-busca', placeholder: 'Buscar no PDF', onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); buscar(v.campoBusca.value, e.shiftKey); } if (e.key === 'Escape') { alternarBusca(false); } } });
    v.infoBusca = el('span', { class: 'leitor-busca-info' });
    v.caixaBusca = el('div', { class: 'leitor-caixa-busca' }, [v.campoBusca, v.infoBusca]);
    function bt(icone, titulo, acao, classe, texto) {
      var b = el('button', { type: 'button', class: 'leitor-bt ' + (classe || ''), title: titulo, 'aria-label': titulo, onclick: acao });
      b.appendChild(icone.length > 2 ? UI.icone(icone) : document.createTextNode(icone));
      if (texto) b.appendChild(el('span', { class: 'leitor-bt-texto', text: texto }));
      return b;
    }
    v.btBusca = bt('lupa', 'Buscar no PDF (Ctrl+F)', function () { alternarBusca(); });
    // Marca-texto: ligado, arrastar sobre uma linha faz a faixa (como na extensão do TEC). A bolinha abre as cores.
    v.btGrifar = bt('grifo', 'Marca-texto: arraste sobre a linha para grifar', function () { definirMarca(!v.marcaTexto); });
    v.bolaCor = el('button', { type: 'button', class: 'leitor-cor-atual', title: 'Escolher a cor (teclas 1 a 5)', 'aria-label': 'Escolher a cor do marca-texto', onclick: function (e) { e.stopPropagation(); menuCores(v.bolaCor); } });
    v.btNota = bt('nota', 'Nota: clique no botão e depois no ponto da página', function () { ferramenta(v.notaModo ? '' : 'nota'); });
    v.btMarcador = bt('fita', 'Marcador de continuidade: clique no botão e depois na linha onde parou', function () { ferramenta(v.marcadorModo ? '' : 'marcador'); });
    try { v.corCaneta = localStorage.getItem('controle-estudos.leitor-caneta') || 'azul'; } catch (e) { v.corCaneta = 'azul'; }
    try { v.grossuraCaneta = localStorage.getItem('controle-estudos.leitor-grossura') || 'media'; } catch (e) { v.grossuraCaneta = 'media'; }
    v.btCaneta = bt('lapis', 'Caneta: escrever à mão livre no PDF', function () { ferramenta(v.caneta ? '' : 'caneta'); });
    v.bolaCaneta = el('button', { type: 'button', class: 'leitor-cor-atual', title: 'Cor e grossura da caneta', 'aria-label': 'Escolher a cor e a grossura da caneta', style: { background: corCaneta(v.corCaneta) }, onclick: function (e) { e.stopPropagation(); menuCaneta(v.bolaCaneta); } });
    v.btBorracha = bt('borracha', 'Borracha: clique num traço da caneta para apagar', function () { ferramenta(v.borracha ? '' : 'borracha'); });
    v.btNoite = bt('lua', 'Modo noturno', function () { v.noite = !v.noite; v.area.classList.toggle('noite', v.noite); v.btNoite.classList.toggle('ativo', v.noite); try { localStorage.setItem(CHAVE_NOITE, v.noite ? '1' : '0'); } catch (e) { /* preferência */ } }, v.noite ? 'ativo' : '');
    var navegacao = el('div', { class: 'leitor-grupo' }, [bt('‹', 'Página anterior', function () { irPara(v.atual - 1); }), v.campoPagina, v.infoTotal, bt('›', 'Próxima página', function () { irPara(v.atual + 1); })]);
    var zoom = el('div', { class: 'leitor-grupo' }, [bt('−', 'Diminuir', function () { mudarZoom(v.zoom / 1.15); }), v.infoZoom, bt('+', 'Aumentar', function () { mudarZoom(v.zoom * 1.15); }), bt('↔', 'Ajustar à largura', function () { mudarZoom(1); })]);
    var b = el('div', { class: 'leitor-barra' }, [
      el('a', { class: 'leitor-bt', href: '#/teoria/' + x.bloco.disciplinaId, title: 'Voltar para a matéria', 'aria-label': 'Voltar para a matéria' }, UI.icone('voltar')),
      el('div', { class: 'leitor-titulo' }, [el('strong', { text: Dados.nomeAula(a), title: Dados.nomeAula(a) }), v.infoLeitura]),
      navegacao, el('span', { class: 'leitor-sep' }), zoom, el('span', { class: 'leitor-sep' }),
      v.caixaBusca,
      el('div', { class: 'leitor-ferramentas' }, [v.btBusca, el('span', { class: 'leitor-sep' }), el('span', { class: 'leitor-grifar' }, [v.btGrifar, v.bolaCor]), el('span', { class: 'leitor-grifar' }, [v.btCaneta, v.bolaCaneta]), v.btBorracha, v.btNota, v.btMarcador, v.btNoite])
    ]);
    definirMarca(v.marcaTexto, true);
    return b;
  }
  function alternarBusca(mostrar) {
    var ver = mostrar == null ? !v.caixaBusca.classList.contains('aberta') : mostrar;
    v.caixaBusca.classList.toggle('aberta', ver); v.btBusca.classList.toggle('ativo', ver);
    if (ver) { v.campoBusca.focus(); v.campoBusca.select(); } else { v.busca = { termo: '', pos: 0 }; v.infoBusca.textContent = ''; limparBusca(); }
  }
  function definirMarca(ligado, semGravar) {
    if (ligado && (v.caneta || v.borracha || v.notaModo || v.marcadorModo)) ferramenta('');
    v.marcaTexto = ligado;
    if (!ligado) esconderMira();
    v.btGrifar.classList.toggle('ativo', ligado);
    v.bolaCor.style.background = corHex(v.corAtual);
    if (v.area) v.area.classList.toggle('modo-grifo', ligado);
    if (!semGravar) try { localStorage.setItem(CHAVE_MARCA, JSON.stringify({ ligado: ligado, cor: v.corAtual })); } catch (e) { /* preferência */ }
  }
  function definirCor(cor) { v.corAtual = cor; definirMarca(true); }
  function menuCores(ancora) {
    fecharFlutuantes();
    var r = ancora.getBoundingClientRect();
    flutuante = el('div', { class: 'leitor-flutuante leitor-cores' }, CORES.map(function (c, i) {
      return el('button', { type: 'button', class: 'leitor-cor' + (v.corAtual === c[0] ? ' ativa' : ''), title: NOMES_COR[c[0]] + ' (' + (i + 1) + ')', style: { background: c[1] }, onclick: function () { fecharFlutuantes(); definirCor(c[0]); } });
    }));
    posicionar(flutuante, r.left + r.width / 2, r.bottom - 8);
  }
  function atualizarInfo() {
    if (!v || !v.campoPagina) return;
    if (document.activeElement !== v.campoPagina) v.campoPagina.value = v.atual;
    v.campoPagina.max = v.total;
    v.infoTotal.textContent = '/ ' + v.total;
    v.infoZoom.textContent = Math.round(escala() * 100) + '%';
    var a = (Dados.aula(v.aulaId) || v.x).aula || v.x.aula, l = Dados.leituraAula(a), hoje = leituraDoDia(v.aulaId);
    v.infoLeitura.textContent = (l.total ? 'Teoria: ' + l.total + ' págs.' + (a.concluido ? ' · concluída' : ' · lidas ' + l.lidas) : '') +
      (hoje ? (l.total ? ' · ' : '') + 'hoje: da ' + hoje.de + 'ª à ' + hoje.ate + 'ª' : '');
    var mc = marcadorDosItens(v.itens);
    if (mc) v.infoLeitura.textContent += (v.infoLeitura.textContent ? ' · ' : '') + 'marcador na p. ' + mc.pagina;
  }
  function mudarZoom(z) {
    var n = v.atual;
    v.zoom = Math.max(0.4, Math.min(4, z));
    dimensionar();
    irPara(n, true);
    atualizarInfo();
  }

  // ---------- Busca ----------
  function normalizar(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function textoDa(n) {
    if (v.textos[n] != null) return Promise.resolve(v.textos[n]);
    return v.doc.getPage(n).then(function (pg) { return pg.getTextContent(); }).then(function (tc) { return (v.textos[n] = tc.items.map(function (i) { return i.str; }).join(' ')); });
  }
  function buscar(termo, voltar) {
    termo = normalizar(termo).trim();
    if (!termo) { v.busca = { termo: '', pos: 0 }; v.infoBusca.textContent = ''; limparBusca(); return; }
    var inicio = v.busca.termo === termo ? v.atual + (voltar ? -1 : 1) : v.atual;
    v.busca.termo = termo;
    v.infoBusca.textContent = 'buscando…';
    var tentativas = 0;
    (function passo(n) {
      if (tentativas++ >= v.total) { v.infoBusca.textContent = 'não encontrado'; return; }
      if (n > v.total) n = 1; if (n < 1) n = v.total;
      textoDa(n).then(function (t) {
        if (normalizar(t).indexOf(termo) >= 0) { v.infoBusca.textContent = 'p. ' + n; limparBusca(); irPara(n); marcarBusca(n); }
        else passo(n + (voltar ? -1 : 1));
      });
    })(inicio);
  }
  function limparBusca() { if (v) v.area.querySelectorAll('.pdf-achado').forEach(function (s) { s.classList.remove('pdf-achado'); }); }
  function marcarBusca(n) {
    var p = v.paginas[n - 1]; if (!v.busca.termo || !p || !p.texto) return;
    p.texto.querySelectorAll('span').forEach(function (s) { if (normalizar(s.textContent).indexOf(v.busca.termo) >= 0) s.classList.add('pdf-achado'); });
  }

  // ---------- Grifos e notas ----------
  function corHex(c) { if (c === 'rosa') c = 'vermelho'; var x = CORES.filter(function (k) { return k[0] === c; })[0]; return x ? x[1] : CORES[0][1]; }
  function desenharItens(n) {
    var p = v.paginas[n - 1]; if (!p || !p.grifos) return;
    p.grifos.innerHTML = ''; p.notas.innerHTML = '';
    if (p.tinta) Array.prototype.slice.call(p.tinta.querySelectorAll('.pdf-traco')).forEach(function (x) { x.remove(); });
    v.itens.filter(function (it) { return it.pagina === n; }).forEach(function (it) {
      if (it.tipo === 'grifo') {
        it.rects.forEach(function (r) {
          p.grifos.appendChild(el('div', { class: 'pdf-grifo', 'data-id': it.id, style: { left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%', background: corHex(it.cor) } }));
        });
        if (it.nota) { var r0 = it.rects[it.rects.length - 1]; p.notas.appendChild(marcador(it, r0.x + r0.w, r0.y)); }
      } else if (it.tipo === 'marcador') {
        p.notas.appendChild(fitaMarcador(it));
      } else if (it.tipo === 'nota') {
        p.notas.appendChild(marcador(it, it.x, it.y));
      } else if (it.tipo === 'tinta' && p.tinta) {
        p.tinta.appendChild(caminho(it));
      }
    });
  }
  // ---------- Links do PDF (ex.: imagem que abre a videoaula) ----------
  // Links externos abrem em outra aba; links internos (sumário) levam à página.
  function desenharLinks(page, vp, camada) {
    return page.getAnnotations({ intent: 'display' }).then(function (anots) {
      camada.innerHTML = '';
      anots.forEach(function (a) {
        if (a.subtype !== 'Link' || !a.rect) return;
        var url = a.url || a.unsafeUrl;
        if (!url && !a.dest) return;
        var r = vp.convertToViewportRectangle(a.rect);
        var x = Math.min(r[0], r[2]), y = Math.min(r[1], r[3]), w = Math.abs(r[2] - r[0]), h = Math.abs(r[3] - r[1]);
        var estilo = { left: x / vp.width * 100 + '%', top: y / vp.height * 100 + '%', width: w / vp.width * 100 + '%', height: h / vp.height * 100 + '%' };
        if (url) {
          if (!/^(https?:|mailto:)/i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
          camada.appendChild(el('a', { class: 'pdf-link', href: url, target: '_blank', rel: 'noopener noreferrer', title: 'Abrir em outra aba: ' + url, style: estilo }));
        } else {
          camada.appendChild(el('a', { class: 'pdf-link interno', href: '#', title: 'Ir para a página indicada', style: estilo, onclick: function (e) { e.preventDefault(); irParaDestino(a.dest); } }));
        }
      });
    }).catch(function (e) { console.warn('Links do PDF não lidos', e); });
  }
  function irParaDestino(dest) {
    var doc = v.doc;
    (typeof dest === 'string' ? doc.getDestination(dest) : Promise.resolve(dest)).then(function (d) {
      if (!d || !d[0]) return null;
      return typeof d[0] === 'number' ? d[0] : doc.getPageIndex(d[0]);
    }).then(function (i) { if (i != null) irPara(i + 1); }).catch(function () { /* destino inválido */ });
  }

  // ---------- Escrita à mão livre (caneta) ----------
  // Cada traço é guardado em proporção da página (0–1000 na largura), então acompanha o zoom.
  var SVG = 'http://www.w3.org/2000/svg';
  var CORES_CANETA = [['azul', '#1f4fd8'], ['vermelho', '#d62828'], ['preto', '#1b1b1b'], ['verde', '#1f8a4c']];
  function corCaneta(c) { var x = CORES_CANETA.filter(function (k) { return k[0] === c; })[0]; return x ? x[1] : CORES_CANETA[0][1]; }
  function alturaVB(p) { return 1000 * (p.altura || v.alturaPdf) / (p.largura || v.larguraPdf); }
  // Grossuras da caneta (em milésimos da largura da página; acompanham o zoom).
  var GROSSURAS = [['fina', 'Fina', 2], ['media', 'Média', 3.5], ['grossa', 'Grossa', 6]];
  function grossura(g) { var x = GROSSURAS.filter(function (k) { return k[0] === g; })[0]; return x ? x[2] : 3.5; }
  function r1(n) { return Math.round(n * 10) / 10; }
  // Traço no estilo OneNote / Epic Pen: biblioteca perfect-freehand (estabiliza o traço, largura pela pressão
  // e pontas afinadas). Carregada uma vez; sem internet, vale o desenho de reserva abaixo.
  var URL_CANETA = 'https://cdn.jsdelivr.net/npm/perfect-freehand@1.2.2/dist/esm/index.mjs';
  var getStroke = null, carregandoCaneta = null;
  function carregarCaneta() {
    if (getStroke) return Promise.resolve(getStroke);
    if (!carregandoCaneta) carregandoCaneta = import(URL_CANETA).then(function (m) { getStroke = m.getStroke; return getStroke; }).catch(function (e) { console.warn('Caneta: usando o desenho simples', e); return null; });
    return carregandoCaneta;
  }
  function temPressao(it) { return it.pontos.some(function (p) { return p[2] != null; }); }
  // Contorno do traço como caminho SVG preenchido (curvas pelos pontos médios do contorno).
  function caminhoDoContorno(c) {
    if (!c.length) return '';
    var d = 'M' + r1(c[0][0]) + ' ' + r1(c[0][1]) + 'Q';
    for (var i = 0; i < c.length; i++) {
      var a = c[i], b = c[(i + 1) % c.length];
      d += r1(a[0]) + ' ' + r1(a[1]) + ' ' + r1((a[0] + b[0]) / 2) + ' ' + r1((a[1] + b[1]) / 2) + ' ';
    }
    return d + 'Z';
  }
  function contorno(it, previstos, emAndamento) {
    var base = it.larg || 2.4, pressao = temPressao(it);
    var pts = it.pontos.map(function (p) { return [p[0], p[1], p[2] != null ? p[2] : 0.5]; }).concat(previstos || []);
    if (getStroke) {
      return caminhoDoContorno(getStroke(pts, {
        size: base * 1.6, thinning: pressao ? 0.55 : 0, smoothing: 0.6, streamline: 0.45, simulatePressure: false,
        start: { taper: base * 2.5, cap: true }, end: { taper: base * 5, cap: true }, last: !emAndamento
      }));
    }
    return contornoSimples(pts, base, pressao);
  }
  // Reserva (sem a biblioteca): suaviza os pontos, largura pela pressão e afina as pontas, sem bolinha no fim.
  function contornoSimples(pts, base, pressao) {
    var n = pts.length;
    if (n < 2) { var c = pts[0], rr = base * 0.6; return 'M' + r1(c[0] - rr) + ' ' + r1(c[1]) + 'a' + rr + ' ' + rr + ' 0 1 0 ' + 2 * rr + ' 0a' + rr + ' ' + rr + ' 0 1 0 ' + -2 * rr + ' 0Z'; }
    var s = pts.map(function (p, i) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, p[2]]; });
    var esq = [], dir = [];
    for (var i = 0; i < n; i++) {
      var a = s[Math.max(0, i - 1)], b = s[Math.min(n - 1, i + 1)];
      var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
      var afina = Math.min(1, (i + 1) / 4, (n - i) / 7);
      var h = base * (pressao ? 0.3 + 1.4 * s[i][2] : 1) / 2 * Math.max(0.15, afina);
      esq.push([s[i][0] - dy / len * h, s[i][1] + dx / len * h]); dir.push([s[i][0] + dy / len * h, s[i][1] - dx / len * h]);
    }
    return caminhoDoContorno(esq.concat(dir.reverse()));
  }
  function desenharTraco(g, it, previstos, emAndamento) {
    var p = g.firstChild;
    if (!p) { p = document.createElementNS(SVG, 'path'); g.appendChild(p); }
    p.setAttribute('d', contorno(it, previstos, emAndamento)); p.setAttribute('fill', corCaneta(it.cor));
  }
  function caminho(it) {
    var g = document.createElementNS(SVG, 'g');
    g.setAttribute('class', 'pdf-traco'); g.setAttribute('data-id', it.id);
    desenharTraco(g, it);
    return g;
  }
  // Mesa digitalizadora: a caneta parada ou o botão lateral dela chegam como clique direito. Com uma ferramenta ligada, ou
  // com a caneta sobre o PDF, as questões ou o resumo, o menu do navegador não abre (com o mouse e sem ferramenta, abre).
  var ultimaPena = -1e9;
  ['pointerdown', 'pointermove', 'pointerup'].forEach(function (n) { document.addEventListener(n, function (e) { if (e.pointerType === 'pen') ultimaPena = Date.now(); }, { capture: true, passive: true }); });
  document.addEventListener('contextmenu', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var ferramenta = t.closest('.modo-caneta, .leitor-area.modo-borracha, .leitor-area.modo-grifo, .leitor-area.modo-nota, .qp-modo-caneta .qp-folha, .qp-modo-borracha .qp-folha, .qp-modo-grifo .qp-folha');
    var pena = (e.pointerType === 'pen' || Date.now() - ultimaPena < 1500) && t.closest('.leitor-area, .qp-folha, .resumo-doc');
    if (ferramenta || pena) e.preventDefault();
  }, true);

  function criarTinta(p, vp1) {
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'pdf-tinta');
    svg.setAttribute('viewBox', '0 0 1000 ' + (1000 * vp1.height / vp1.width).toFixed(2));
    svg.setAttribute('preserveAspectRatio', 'none');
    var atual = null, traco = null, apagando = false, quadro = null, previstos = [], ultimaPressao = 0.5;
    // Borracha: apaga o traço que passa perto do ponto (os traços são finos demais para acertar o clique).
    function apagarPerto(q) {
      var raio = 10, alvo = v.itens.filter(function (it) {
        return it.tipo === 'tinta' && it.pagina === p.n && it.pontos.some(function (k) { return Math.abs(k[0] - q[0]) < raio && Math.abs(k[1] - q[1]) < raio; });
      });
      if (!alvo.length) return;
      v.itens = v.itens.filter(function (it) { return alvo.indexOf(it) < 0; });
      alvo.forEach(function (it) { var c = svg.querySelector('[data-id="' + it.id + '"]'); if (c) c.remove(); });
      salvarAgora();
    }
    var caixa = null;
    function prender(e) { try { svg.setPointerCapture(e.pointerId); } catch (x) { /* ponteiro já solto */ } }
    function ponto(e) { var r = caixa || svg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 1000, (e.clientY - r.top) / r.height * alturaVB(p)]; }
    // Pressão só vem de caneta (mesa digitalizadora ou tela com caneta); mouse e dedo ficam com a grossura fixa.
    // Pressão 0 (a caneta saindo da mesa) repete a anterior: é ela que fazia a "bolinha" no fim do traço.
    function pressao(e) {
      if (e.pointerType !== 'pen') return null;
      if (e.pressure > 0.02) ultimaPressao = Math.round(e.pressure * 100) / 100;
      return ultimaPressao;
    }
    function novoPonto(e) { var q = ponto(e), pt = [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10], pr = pressao(e); if (pr != null) pt.push(pr); return pt; }
    function acrescentar(e) {
      var pt = novoPonto(e), u = atual.pontos[atual.pontos.length - 1];
      if (Math.abs(pt[0] - u[0]) + Math.abs(pt[1] - u[1]) < 0.2) return;
      atual.pontos.push(pt);
    }
    function redesenhar() {
      if (quadro) return;
      quadro = requestAnimationFrame(function () { quadro = null; if (traco && atual) desenharTraco(traco, atual, previstos, true); });
    }
    var grifo = null;
    svg.addEventListener('pointerdown', function (e) {
      caixa = svg.getBoundingClientRect();
      var toque = e.button <= 0 || (e.button === 2 && e.pointerType === 'pen'); // o botão lateral da caneta não interrompe o uso
      if (v.marcaTexto && toque) { e.preventDefault(); fecharFlutuantes(); prender(e); grifo = iniciarGrifo(p, e); return; }
      if (v.borracha && toque) { e.preventDefault(); prender(e); apagando = true; apagarPerto(ponto(e)); return; }
      if (!v.caneta || !toque) return;
      e.preventDefault(); prender(e);
      ultimaPressao = e.pressure > 0.02 ? e.pressure : 0.5;
      atual = { id: Dados.novoId(), tipo: 'tinta', pagina: p.n, cor: v.corCaneta, larg: grossura(v.grossuraCaneta), pontos: [novoPonto(e)], criadoEm: Date.now() };
      previstos = [];
      traco = caminho(atual); svg.appendChild(traco);
    });
    svg.addEventListener('pointermove', function (e) {
      if (grifo) { moverGrifo(grifo, e); return; }
      if (v.marcaTexto) { if (e.pointerType !== 'touch') pairarMira(p, e); return; }
      if (apagando) { apagarPerto(ponto(e)); return; }
      if (!atual) return;
      // Todos os pontos que o navegador juntou entre um quadro e outro (a caneta manda mais de 100 por segundo).
      var lista = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      (lista && lista.length ? lista : [e]).forEach(acrescentar);
      // Pontos previstos (só na prévia): a tinta acompanha a ponta da caneta sem atraso.
      var prev = e.getPredictedEvents ? e.getPredictedEvents() : [];
      previstos = prev.slice(0, 2).map(function (x) { var q = novoPonto(x); return [q[0], q[1], q[2] != null ? q[2] : 0.5]; });
      redesenhar();
    });
    function fim(e) {
      apagando = false; caixa = null;
      if (grifo) {
        var g = grifo; grifo = null;
        if (e && e.type === 'pointercancel') g.no.remove(); else fecharGrifo(g);
        if (!e || e.pointerType === 'touch') esconderMira();
        return;
      }
      if (!atual) return;
      if (quadro) { cancelAnimationFrame(quadro); quadro = null; }
      previstos = [];
      desenharTraco(traco, atual, null, false);
      v.itens.push(atual); atual = null; traco = null; salvarAgora();
    }
    svg.addEventListener('pointerup', fim); svg.addEventListener('pointercancel', fim);
    svg.addEventListener('pointerleave', function () { if (!grifo) esconderMira(); });
    return svg;
  }
  // Só uma ferramenta por vez: marca-texto, nota, caneta ou borracha.
  function ferramenta(nome) {
    if (nome && v.marcaTexto) definirMarca(false);
    v.notaModo = nome === 'nota'; v.caneta = nome === 'caneta'; v.borracha = nome === 'borracha'; v.marcadorModo = nome === 'marcador';
    v.btNota.classList.toggle('ativo', v.notaModo); v.btCaneta.classList.toggle('ativo', v.caneta); v.btBorracha.classList.toggle('ativo', v.borracha); v.btMarcador.classList.toggle('ativo', v.marcadorModo);
    v.area.classList.toggle('modo-nota', v.notaModo); v.area.classList.toggle('modo-caneta', v.caneta); v.area.classList.toggle('modo-borracha', v.borracha); v.area.classList.toggle('modo-marcador', v.marcadorModo);
  }
  function menuCaneta(ancora) {
    fecharFlutuantes();
    var r = ancora.getBoundingClientRect();
    var cores = el('div', { class: 'leitor-cores-linha' }, CORES_CANETA.map(function (c) {
      return el('button', { type: 'button', class: 'leitor-cor' + (v.corCaneta === c[0] ? ' ativa' : ''), title: 'Caneta ' + c[0], style: { background: c[1] }, onclick: function () {
        fecharFlutuantes(); v.corCaneta = c[0]; v.bolaCaneta.style.background = c[1]; ferramenta('caneta');
        try { localStorage.setItem('controle-estudos.leitor-caneta', c[0]); } catch (e) { /* preferência */ }
      } });
    }));
    var grossuras = el('div', { class: 'leitor-grossuras' }, GROSSURAS.map(function (g) {
      return el('button', { type: 'button', class: 'leitor-grossura' + (v.grossuraCaneta === g[0] ? ' ativa' : ''), title: 'Traço ' + g[1].toLowerCase(), onclick: function () {
        fecharFlutuantes(); v.grossuraCaneta = g[0]; ferramenta('caneta');
        try { localStorage.setItem('controle-estudos.leitor-grossura', g[0]); } catch (e) { /* preferência */ }
      } }, [el('span', { class: 'leitor-grossura-traco', style: { height: Math.round(g[2] * 0.9) + 'px', background: corCaneta(v.corCaneta) } }), el('span', { text: g[1] })]);
    }));
    flutuante = el('div', { class: 'leitor-flutuante leitor-menu-caneta' }, [cores, grossuras]);
    posicionar(flutuante, r.left + r.width / 2, r.bottom - 8);
  }

  function marcador(it, x, y) {
    return el('button', { type: 'button', class: 'pdf-marcador' + (it.tipo === 'nota' ? ' solta' : ''), title: it.nota || it.texto || 'Nota', style: { left: x * 100 + '%', top: y * 100 + '%' },
      onclick: function (e) { e.stopPropagation(); abrirBalao(it, e.clientX, e.clientY); } }, UI.icone('nota'));
  }
  function redesenharItens(n) { if (n) desenharItens(n); else v.paginas.forEach(function (p) { if (p.desenhada) desenharItens(p.n); }); desenharPainel(); }

  function paginaDoPonto(cx, cy) {
    for (var i = 0; i < v.paginas.length; i++) {
      var r = v.paginas[i].el.getBoundingClientRect();
      if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return { p: v.paginas[i], r: r };
    }
    return null;
  }

  // ---------- Marca-texto no estilo da extensão do TEC ----------
  // Faixa reta e horizontal do ponto inicial até onde o ponteiro estiver, na altura da linha de texto embaixo
  // (a altura da linha, com folga em cima e embaixo das letras), com pontas redondas. Um toque sem arrastar vira um círculo;
  // um toque em cima de um grifo abre o balão dele (cor, nota, excluir).
  var GRIFO_SEM_LINHA = 0.02;  // altura da faixa fora do texto, em proporção da largura da página
  function spansDoTexto(p) {
    return p.texto ? Array.prototype.filter.call(p.texto.querySelectorAll('span'), function (s) { return !s.firstElementChild && s.textContent.trim(); }) : [];
  }
  // Linha de texto da página sob o trecho [x0, x1] na altura cy (coordenadas da tela).
  function linhaDeTexto(p, x0, x1, cy) {
    var melhor = null;
    spansDoTexto(p).forEach(function (s) {
      var b = s.getBoundingClientRect();
      if (!b.height || b.width < 1) return;
      if (cy < b.top - b.height * 0.5 || cy > b.bottom + b.height * 0.5) return;
      if (b.right < x0 - 30 || b.left > x1 + 30) return;
      var d = Math.abs(b.top + b.height / 2 - cy);
      if (!melhor || d < melhor.d - 0.5) melhor = { top: b.top, h: b.height, d: d };
    });
    return melhor;
  }
  function faixaDaLinha(l) { return { y: l.top + l.h * 0.01, h: l.h * 1.02 }; }
  // Retângulo da faixa em proporção da página (meio marcador antes do início e meio depois do fim).
  function retanguloDaFaixa(g) {
    var c = g.caixa, x0 = Math.min(g.x0, g.x1) - g.h / 2, w = Math.abs(g.x1 - g.x0) + g.h;
    return { x: +((x0 - c.left) / c.width).toFixed(4), y: +((g.y - c.top) / c.height).toFixed(4), w: +(w / c.width).toFixed(4), h: +(g.h / c.height).toFixed(4) };
  }
  function posicionarFaixa(no, r) { no.style.left = r.x * 100 + '%'; no.style.top = r.y * 100 + '%'; no.style.width = r.w * 100 + '%'; no.style.height = r.h * 100 + '%'; }
  function iniciarGrifo(p, e) {
    var caixa = p.el.getBoundingClientRect(), linha = linhaDeTexto(p, e.clientX - 6, e.clientX + 6, e.clientY);
    var fx = linha ? faixaDaLinha(linha) : { h: caixa.width * GRIFO_SEM_LINHA, y: e.clientY - caixa.width * GRIFO_SEM_LINHA / 2 };
    var g = { p: p, caixa: caixa, x0: e.clientX, x1: e.clientX, y: fx.y, h: fx.h, linha: !!linha, cor: v.corAtual, no: el('div', { class: 'pdf-grifo', style: { background: corHex(v.corAtual) } }) };
    p.grifos.appendChild(g.no);
    posicionarFaixa(g.no, retanguloDaFaixa(g));
    mostrarMira(e.clientX, g.y + g.h / 2, g.h);
    return g;
  }
  function moverGrifo(g, e) {
    g.x1 = e.clientX;
    posicionarFaixa(g.no, retanguloDaFaixa(g));
    mostrarMira(e.clientX, g.y + g.h / 2, g.h);
  }
  function fecharGrifo(g) {
    g.no.remove();
    var x0 = Math.min(g.x0, g.x1), x1 = Math.max(g.x0, g.x1), c = g.caixa;
    // Toque sem arrastar em cima de um grifo: abre o balão dele em vez de fazer um círculo.
    if (x1 - x0 < 3) {
      var px = (g.x0 - c.left) / c.width, py = (g.y + g.h / 2 - c.top) / c.height;
      var achado = v.itens.filter(function (it) {
        return it.tipo === 'grifo' && it.pagina === g.p.n && it.rects.some(function (r) { return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h; });
      })[0];
      if (achado) { abrirBalao(achado, g.x0, g.y + g.h); return; }
    }
    // Começou num espaço sem texto: procura a linha ao longo do trecho grifado.
    if (!g.linha) { var l = linhaDeTexto(g.p, x0 - g.h / 2, x1 + g.h / 2, g.y + g.h / 2); if (l) { var fx = faixaDaLinha(l); g.y = fx.y; g.h = fx.h; } }
    var meio = g.y + g.h / 2, texto = spansDoTexto(g.p).filter(function (s) {
      var b = s.getBoundingClientRect();
      return meio >= b.top && meio <= b.bottom && b.right > x0 && b.left < x1;
    }).map(function (s) { return s.textContent; }).join(' ').replace(/\s+/g, ' ').trim();
    var it = { id: Dados.novoId(), tipo: 'grifo', pagina: g.p.n, rects: [retanguloDaFaixa(g)], cor: g.cor, texto: texto, nota: '', criadoEm: Date.now() };
    v.itens.push(it);
    desenharItens(it.pagina);
    salvarAgora();
  }
  // Mira: círculo translúcido do tamanho exato da faixa que vai ser marcada (substitui o cursor).
  var mira = null, quadroMira = null, ultimoPairar = null;
  function mostrarMira(cx, cy, d) {
    if (!mira) { mira = el('div', { class: 'pdf-mira' }); document.body.appendChild(mira); }
    mira.style.background = corHex(v.corAtual);
    mira.style.width = mira.style.height = d + 'px';
    mira.style.left = cx - d / 2 + 'px'; mira.style.top = cy - d / 2 + 'px';
    mira.style.display = '';
  }
  function esconderMira() { if (mira) mira.style.display = 'none'; }
  // Passando o ponteiro: a mira segue na hora; o tamanho se ajusta à linha embaixo (uma vez por quadro).
  function pairarMira(p, e) {
    var d = mira && mira.style.display !== 'none' ? parseFloat(mira.style.width) : p.el.getBoundingClientRect().width * GRIFO_SEM_LINHA;
    mostrarMira(e.clientX, e.clientY, d);
    ultimoPairar = { p: p, x: e.clientX, y: e.clientY };
    if (quadroMira) return;
    quadroMira = requestAnimationFrame(function () {
      quadroMira = null;
      var u = ultimoPairar;
      if (!v || !v.marcaTexto || !u || !mira || mira.style.display === 'none') return;
      var l = linhaDeTexto(u.p, u.x, u.x, u.y);
      mostrarMira(u.x, u.y, l ? faixaDaLinha(l).h : u.p.el.getBoundingClientRect().width * GRIFO_SEM_LINHA);
    });
  }

  function aoClicar(e) {
    if (e.target.closest('.pdf-marcador') || v.marcaTexto) return;
    var alvo = paginaDoPonto(e.clientX, e.clientY); if (!alvo) return;
    var px = (e.clientX - alvo.r.left) / alvo.r.width, py = (e.clientY - alvo.r.top) / alvo.r.height;
    if (v.marcadorModo) { colocarMarcador(alvo, e); return; }
    if (v.notaModo) {
      var it = { id: Dados.novoId(), tipo: 'nota', pagina: alvo.p.n, x: +px.toFixed(4), y: +py.toFixed(4), nota: '', texto: '', criadoEm: Date.now() };
      v.itens.push(it);
      ferramenta('');
      desenharItens(it.pagina); desenharPainel(); salvarAgora();
      abrirBalao(it, e.clientX, e.clientY);
      return;
    }
    var sel = window.getSelection(); if (sel && !sel.isCollapsed) return;
    // Clique em cima de um grifo (a camada de texto fica por cima dele).
    var achado = v.itens.filter(function (it) {
      return it.tipo === 'grifo' && it.pagina === alvo.p.n && it.rects.some(function (r) { return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h; });
    })[0];
    if (achado) abrirBalao(achado, e.clientX, e.clientY);
  }

  // ---------- Flutuantes (cores ao grifar e balão do grifo/nota) ----------
  var flutuante = null;
  function fecharFlutuantes() { if (flutuante) { flutuante.remove(); flutuante = null; } }
  function posicionar(no, cx, cy) {
    document.body.appendChild(no);
    var w = no.offsetWidth, h = no.offsetHeight;
    no.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2)) + 'px';
    no.style.top = (cy + 14 + h > window.innerHeight ? Math.max(8, cy - h - 14) : cy + 14) + 'px';
  }
  function abrirBalao(it, cx, cy) {
    fecharFlutuantes();
    var nota = el('textarea', { rows: 3, value: it.nota || '', placeholder: it.tipo === 'nota' ? 'Escreva a anotação' : 'Anotação sobre o trecho (opcional)' });
    function gravar() { it.nota = nota.value.trim(); redesenharItens(it.pagina); salvarAgora(); }
    nota.addEventListener('change', gravar);
    var cores = it.tipo === 'grifo' ? el('div', { class: 'leitor-cores-linha' }, CORES.map(function (c) {
      return el('button', { type: 'button', class: 'leitor-cor' + (it.cor === c[0] ? ' ativa' : ''), style: { background: c[1] }, title: 'Trocar a cor', onclick: function () { it.cor = c[0]; gravar(); abrirBalao(it, cx, cy); } });
    })) : null;
    flutuante = el('div', { class: 'leitor-flutuante leitor-balao' }, [
      it.texto ? el('div', { class: 'leitor-balao-trecho', text: '“' + (it.texto.length > 160 ? it.texto.slice(0, 160) + '…' : it.texto) + '”' }) : null,
      cores, nota,
      el('div', { class: 'leitor-balao-acoes' }, [
        el('button', { type: 'button', class: 'link link-perigo', text: 'Excluir', onclick: function () {
          v.itens = v.itens.filter(function (x) { return x !== it; }); fecharFlutuantes(); redesenharItens(it.pagina); salvarAgora();
        } }),
        el('button', { type: 'button', class: 'btn btn-primario', text: 'OK', onclick: function () { gravar(); fecharFlutuantes(); } })
      ])
    ]);
    posicionar(flutuante, cx, cy);
    nota.focus();
  }
  document.addEventListener('mousedown', function (e) { if (flutuante && !flutuante.contains(e.target)) fecharFlutuantes(); });

  function desenharPainel() { /* o painel lateral saiu (modelo C): grifos e notas ficam só na página */ }

  // ---------- Teclado ----------
  document.addEventListener('keydown', function (e) {
    if (!v || !document.body.contains(v.raiz) || document.querySelector('.modal-fundo')) return;
    var digitando = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || ''));
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); alternarBusca(true); return; }
    if (e.key === 'Escape') { fecharFlutuantes(); ferramenta(''); return; }
    if (digitando) return;
    if (/^[1-5]$/.test(e.key)) { e.preventDefault(); fecharFlutuantes(); definirCor(CORES[Number(e.key) - 1][0]); return; }
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); irPara(v.atual + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); irPara(v.atual - 1); }
  });
  window.addEventListener('hashchange', function () { if (v && !/^#\/leitor\//.test(location.hash)) fechar(); });
  window.addEventListener('resize', function () {
    if (!v || !v.larguraPdf || !document.body.contains(v.raiz)) return;
    clearTimeout(v.timerTam);
    v.timerTam = setTimeout(function () { var n = v.atual; v.base = Math.min(2.2, Math.max(0.5, (v.area.clientWidth - 48) / v.larguraPdf)); dimensionar(); irPara(n, true); atualizarInfo(); }, 250);
  });

  return { render: render, carregarPdfJs: carregarPdfJs, CORES: CORES, enviarPdf: enviarPdf, contarPaginas: contarPaginas, leituraDoDia: leituraDoDia, trazerLeitura: trazerLeitura, limparLeitura: limparLeitura, marcador: marcadorDe };
})();
