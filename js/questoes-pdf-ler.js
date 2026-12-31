// Lê as questões de uma aula em PDF (texto do PDF.js) e devolve só as do capítulo de questões.
// Não depende do nome do capítulo: procura uma sequência de questões com o gabarito separado, no fim dela.
var QuestoesPdfLer = (function () {
  var VERSAO = 2; // muda quando a leitura melhora: as questões guardadas no aparelho são lidas de novo
  function limpar(s) { return String(s || '').replace(/[\uE000-\uF8FF\u200B-\u200D\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function chave(s) { return limpar(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  // ---------- Linhas ----------
  function linhasDaPagina(tc, n) {
    var its = tc.items.filter(function (i) { return i.str && i.str.trim(); }).map(function (i) { return { s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || i.height || 8, f: i.fontName }; });
    its.sort(function (a, b) { return Math.abs(b.y - a.y) > Math.min(a.h, b.h) * 0.5 ? b.y - a.y : a.x - b.x; });
    var ls = [], a = null;
    its.forEach(function (i) {
      // "Questão 01 ........ FCC - AFRE": o número e a banca ficam na mesma linha, com um vão entre eles.
      var banca = a && Math.abs(a.y - i.y) <= Math.min(a.h, i.h) * 0.5 && i.x - a.fim > i.h * 2.5 && RE_MARCA.test(limpar(a.t));
      if (a && !banca && Math.abs(a.y - i.y) <= Math.min(a.h, i.h) * 0.5) { var vao = i.x - a.fim; if (vao > i.h * 1.6) a.tabela = true; a.t += (vao > i.h * 1.6 ? ' | ' : vao > i.h * 0.15 ? ' ' : '') + i.s; a.fim = i.x + i.w; a.its.push(i); }
      else { a = { t: i.s, x: i.x, y: i.y, h: i.h, fim: i.x + i.w, fontes: {}, banca: !!banca, its: [i] }; ls.push(a); }
      a.fontes[i.f] = (a.fontes[i.f] || 0) + i.s.length;
    });
    ls.forEach(function (l, k) {
      l.t = limpar(l.t); l.p = n; l.borda = k < 3 || k >= ls.length - 3;
      l.fonte = Object.keys(l.fontes).sort(function (x, y) { return l.fontes[y] - l.fontes[x]; })[0];
    });
    return ls.filter(function (l) { return l.t; });
  }
  // Cabeçalho, rodapé e a linha da licença: repetidos no topo ou no pé de muitas páginas.
  function semRepetidas(ls, paginas) {
    var c = {}, k = function (l) { return l.t.replace(/\d+/g, '#'); };
    ls.forEach(function (l) { if (l.borda) c[k(l)] = (c[k(l)] || 0) + 1; });
    return ls.filter(function (l) { return !(l.borda && c[k(l)] >= Math.max(4, paginas * 0.3)); });
  }

  // ---------- Parágrafos ----------
  // Junta as linhas: desfaz a separação de sílabas e mantém as quebras de parágrafo.
  // recuo: os parágrafos começam mais para dentro que as linhas seguintes (formato numerado).
  function criarJuntador(ls, recuo) {
    var vocab = {}, fins = ls.map(function (l) { return l.fim; }).sort(function (a, b) { return a - b; });
    var margem = fins[Math.floor(fins.length * 0.9)] || 550;
    ls.forEach(function (l) { l.t.replace(/-$/, '').toLowerCase().split(/[^a-zà-ÿ-]+/).slice(0, -1).forEach(function (p) { if (p) vocab[p] = 1; }); });
    return function (linhas) {
      var r = '';
      linhas.forEach(function (l, i) {
        if (!i) { r = l.t; return; }
        var ant = linhas[i - 1], m = r.match(/([A-Za-zÀ-ÿ]+(?:-[A-Za-zÀ-ÿ]+)*)-$/), d = l.t.match(/^([A-Za-zÀ-ÿ]+)/);
        if (m && d && /^[a-zà-ÿ]/.test(d[1])) {
          var junto = (m[1] + d[1]).toLowerCase(), comH = (m[1] + '-' + d[1]).toLowerCase();
          var fica = !vocab[junto] && (vocab[comH] || /^(se|lo|la|los|las|lhe|lhes|me|nos|o|a|os|as)$/i.test(d[1]));
          r = (fica ? r : r.slice(0, -1)) + l.t; return;
        }
        var novo = recuo ? l.x > recuo + 12 : (margem - ant.fim > 40 && !/^[a-zà-ÿ]/.test(l.t)) || /^(\(?[IVX]{1,5}\s*[).–-]\s|Assinale\b|Est[áã]o? corret)/.test(l.t) && /[.;:?]$/.test(ant.t);
        r += (novo ? '\n' : ' ') + l.t;
      });
      return r;
    };
  }

  // ---------- Comentário ----------
  // Devolve blocos: { t: 'p', rot: 'Alternativa A (Incorreta):', ok, txt } e { t: 'lei', ls: [linhas do dispositivo] }.
  // A lei transcrita vem com recuo e letra menor; um parágrafo novo tem um espaço maior antes dele.
  var RE_ITEM = /^(Arts?\.|§|Par[áa]grafo [úu]nico|[IVXLC]{1,6}\s*[-–]\s|[a-z]\)|\d{1,2}[.)]\s)/;
  var RE_ROT = /^((?:Demais alternativas|(?:Alternativas?|Itens|Item|Assertivas?|Afirmativas?)\s+[^:.]{1,40}?)\s*(?:\((?:in)?corret[oa]s?\)|\((?:certo|errado)\))?\s*:)\s*/i;
  function entrelinha(ls) {
    var r = []; ls.forEach(function (l, i) { var a = ls[i - 1]; if (a && a.p === l.p && Math.abs(a.x - l.x) < 1 && a.y > l.y) r.push((a.y - l.y) / l.h); });
    r.sort(function (a, b) { return a - b; }); return r[Math.floor(r.length / 2)] || 1.6;
  }
  var RE_ROT2 = /^(?:Alternativa\s+([A-E])\s*[).:–-]*|([A-E])\s*[).])\s*(Corret[oa]|Incorret[oa]|Cert[oa]|Errad[oa])\s*(?:[.:,;–-]\s*|$)/i;
  function blocosDoComentario(ls, juntar, esp, recuo) {
    if (!ls || !ls.length) return [];
    if (recuo) {
      var ps = [];
      ls.forEach(function (l, i) { if (!i || l.x > recuo + 12) ps.push([l]); else ps[ps.length - 1].push(l); });
      return ps.map(function (p) {
        var t = juntar(p).replace(/\n/g, ' ').replace(/^Coment[áa]rios?\s*:?\s*/i, ''), m = t.match(RE_ROT2), n = m ? null : t.match(RE_ROT);
        if (m) return { t: 'p', rot: 'Alternativa ' + (m[1] || m[2]).toUpperCase() + ' (' + m[3].toLowerCase() + '):', ok: !/^(in|err)/i.test(m[3]), txt: t.slice(m[0].length) };
        return n ? { t: 'p', rot: n[1], ok: /\(incorret|\(errad/i.test(n[1]) ? false : /\(corret|\(cert/i.test(n[1]) ? true : null, txt: t.slice(n[0].length) } : { t: 'p', txt: t };
      }).filter(function (b) { return b.txt || b.rot; }).reduce(function (r, b) {
        // "Alternativa A – Errada" sozinha na linha: o rótulo vai para o parágrafo seguinte.
        var u = r[r.length - 1]; if (u && u.rot && !u.txt && !b.rot) u.txt = b.txt; else r.push(b); return r;
      }, []);
    }
    // Fim do quadro da questão: título de capítulo ou despedida (fora da margem do comentário ou com letra maior).
    var c = ls.findIndex(function (l) { return l.x < ls[0].x - 5 || l.h > ls[0].h * 1.04 || /^([A-ZÀ-Ý] ){4}/.test(l.t); }); if (c > 0) ls = ls.slice(0, c);
    var x0 = Math.min.apply(null, ls.map(function (l) { return l.x; })), hs = ls.filter(function (l) { return l.x < x0 + 6; }).map(function (l) { return l.h; }).sort(function (a, b) { return a - b; }), h0 = hs[Math.floor(hs.length / 2)] || 9;
    var pars = [], fim = ls.map(function (l) { return l.fim; }).sort(function (a, b) { return a - b; })[Math.floor(ls.length * 0.9)];
    ls.forEach(function (l, i) {
      var a = ls[i - 1], lei = l.x > x0 + 10 && l.h < h0 - 0.2, u = pars[pars.length - 1], novo = !u || u.lei !== lei;
      if (!novo) novo = a.p === l.p ? (a.y - l.y) / l.h > esp * 1.1 : (lei ? RE_ITEM.test(l.t) : RE_ROT.test(l.t)) || fim - a.fim > 45 && !/^[a-zà-ÿ]/.test(l.t);
      if (novo) pars.push({ lei: lei, ls: [l] }); else u.ls.push(l);
    });
    var r = [];
    pars.forEach(function (p) {
      var t = juntar(p.ls).replace(/\n/g, ' ');
      if (p.lei) { var u = r[r.length - 1]; if (u && u.t === 'lei' && !/^Arts?\.|^ADCT/.test(t)) u.ls.push(t); else r.push({ t: 'lei', ls: [t] }); return; }
      t = t.replace(/^Coment[áa]rios?:\s*/i, ''); if (!t) return;
      var m = t.match(RE_ROT), b = { t: 'p', txt: m ? t.slice(m[0].length) : t };
      if (m) { b.rot = m[1]; b.ok = /\(incorret|\(errad/i.test(m[1]) ? false : /\(corret|\(cert/i.test(m[1]) ? true : null; }
      r.push(b);
    });
    return r;
  }

  // ---------- Questões ----------
  var RE_MARCA = /^(Quest[ãa]o|In[ée]dita)\s+(\d{1,3})\s*[.:–-]?$/i;
  var RE_GAB = /^GABARITO\s*:\s*(?:LETRA\s+)?["“]?(CERTO|ERRADO|ANULAD[AO]|[A-E])\b/i;
  var RE_TAB = /^GABARITO\b(?!\s*:)/i;
  function resposta(s) { s = s.toUpperCase(); return /^ANUL|^X$/.test(s) ? 'X' : s[0]; }

  function lerQuestao(b, juntar) {
    var ls = b.linhas, q = { tipo: b.tipo, n: b.n, banca: '', gabInline: '', p: b.p, y: b.y, trecho: ls };
    var ig = -1; ls.some(function (l, i) { if (RE_GAB.test(l.t)) { ig = i; return true; } return false; });
    var corpo = ig < 0 ? ls : ls.slice(0, ig);
    if (ig >= 0) { q.gabInline = resposta(ls[ig].t.match(RE_GAB)[1]); q.comentLinhas = ls.slice(ig + 1); q.trecho = corpo; }
    // Formato numerado: "Comentários" vem antes do gabarito, que fecha a questão.
    var ic = b.numerada ? corpo.findIndex(function (l) { return /^Coment[áa]rios?\s*(:|$)/i.test(l.t); }) : -1;
    if (ic >= 0) { q.comentLinhas = corpo.slice(ic); corpo = q.trecho = corpo.slice(0, ic); if (/^Coment[áa]rios?\s*:?$/i.test(q.comentLinhas[0].t)) q.comentLinhas.shift(); }
    // A linha logo depois do número é a banca / prova (tem fonte própria).
    if (b.numerada) q.banca = b.banca;
    else if (corpo[0] && corpo[0].banca || corpo.length > 1 && corpo[0].fonte !== corpo[1].fonte || corpo[0] && /\b20\d\d\b|^estilo\b/i.test(corpo[0].t)) { q.banca = corpo[0].t; corpo = corpo.slice(1); }
    // Letras das alternativas: maiúsculas; minúsculas só quando não há maiúsculas (um item "a)" pode ser do enunciado).
    var maius = corpo.filter(function (l) { return /^\(?[AB]\s*[).]\s/.test(l.t); }).length > 1, RE_ALT = maius ? /^\(?([A-E])\s*[).]\s*(?:\|\s*)?(.*)$/ : /^\(?([A-Ea-e])\s*[).]\s*(?:\|\s*)?(.*)$/;
    var enun = [], alts = [];
    corpo.forEach(function (l) {
      var m = l.t.match(RE_ALT);
      if (m && m[1].toUpperCase() === 'ABCDE'[alts.length] && (alts.length || !/^\(/.test(l.t))) alts.push([{ t: m[2], fim: l.fim, y: l.y, p: l.p, fonte: l.fonte, h: l.h }]);
      else if (alts.length) alts[alts.length - 1].push(l);
      else enun.push(l);
    });
    // Título solto depois da última alternativa (outro concurso, outro capítulo): fonte diferente num parágrafo novo.
    if (alts.length) {
      var u = alts[alts.length - 1], f = u[0].fonte;
      if (!b.numerada) for (var i = 1; i < u.length; i++) if (u[i].fonte !== f && /[.;?!)]$/.test(u[i - 1].t)) { q.sobra = u.slice(i).map(function (l) { return l.t; }).join(' '); q.trecho = q.trecho.filter(function (l) { return u.indexOf(l) < i; }); alts[alts.length - 1] = u.slice(0, i); break; }
    }
    q.e = juntar(enun).replace(/^\(\s*\)\s*/, '').replace(/\n\(\s*\)\s*/g, '\n');
    q.alts = alts.map(juntar);
    q.ce = !alts.length; q.tabela = corpo.some(function (l) { return l.tabela; });
    return q;
  }

  // "Impressão digital" do texto: a resposta só vale para a mesma questão, mesmo que o PDF da aula seja trocado.
  function digital(q) {
    var s = chave([q.e].concat(q.alts).join(" ")), h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  // Onde a teoria acaba: o título do capítulo de questões, um pouco antes da primeira. paginas = páginas de teoria;
  // corta = a última delas é dividida com as questões, que começam na altura y (0 a 1, a partir do topo).
  function fimDaTeoria(ls, primeira, alturas) {
    var i0 = ls.findIndex(function (l) { return l.p === primeira.p && Math.abs(l.y + l.h - primeira.y) < 0.01; }), k = i0;
    var hs = ls.slice(Math.max(0, i0 - 60), i0).map(function (l) { return l.h; }).sort(function (a, b) { return a - b; }), corpo = hs[Math.floor(hs.length / 2)] || 10;
    for (var i = i0 - 1; i >= Math.max(0, i0 - 45) && ls[i].p >= primeira.p - 1; i--) {
      var t = ls[i].t; if (t.length < 80 && /exerc[íi]cios|quest[õo]es|bateria|simulado/i.test(t) && (ls[i].h > corpo * 1.15 || t === t.toUpperCase())) { k = i; break; }
    }
    var c = ls[k], antes = ls.some(function (l, i) { return i < k && l.p === c.p && !/^([A-ZÀ-Ý] ){4}/.test(l.t); });
    return { paginas: antes ? c.p : c.p - 1, corta: antes, y: antes ? +Math.max(0, 1 - (c.y + c.h * 1.7) / (alturas[c.p] || 842)).toFixed(4) : 0 };
  }

  // Formato numerado: "01. (FCC – SEFAZ/MA – 2016) Enunciado…". Vira o mesmo do outro: uma linha "Questão 1", com a banca
  // separada, e o enunciado em seguida. As do meio da teoria, sem número, ficam de fora.
  function soBanca(s) {
    s = limpar(s.replace(/ \| /g, ' ')); var a = (s.match(/[(\[]/g) || []).length, f = (s.match(/[)\]]/g) || []).length;
    if (/^[(\[]/.test(s)) { s = s.slice(1); if (a === f) s = s.slice(0, -1); }
    return s.trim();
  }
  function separarNumeradas(ls) {
    var r = [], ultimo = 0;
    for (var i = 0; i < ls.length; i++) {
      var l = ls[i], m = l.t.match(/^(\d{1,3})\s*[.)–-]\s*(\S.*)$/), n = m && Number(m[1]);
      var abre = m && /^[(\[]/.test(m[2]), ano = m && !abre && m[2].match(/^[A-ZÀ-Ý][^.:;?]{1,60}?[-–\/,]\s*(?:19|20)\d\d\b/);
      if (!m || (n !== ultimo + 1 && n !== 1) || !(abre || ano)) { r.push(l); continue; }
      // A banca vai até fechar o parêntese (pode ter outros dentro e passar de uma linha). Há PDFs em que falta abrir ou
      // fechar: aí ela termina no primeiro que fecha ou, sem nenhum, no ano.
      var t = m[2], j = i, fim = -1, primeiroFecha;
      for (;;) {
        var prof = 0; fim = -1;
        if (abre) for (var k = 0; k < t.length && k < 170; k++) { if (/[(\[]/.test(t[k])) prof++; else if (/[)\]]/.test(t[k]) && --prof <= 0) { fim = k; break; } }
        if (fim >= 0 || j - i >= 2 || t.length > 170 || !ls[j + 1]) break;
        t += ' ' + ls[++j].t;
      }
      if (fim < 0) {
        t = m[2]; j = i; primeiroFecha = t.search(/[)\]]/);
        if (primeiroFecha < 0 && ls[i + 1]) { var t2 = t + ' ' + ls[i + 1].t, f2 = t2.search(/[)\]]/); if (f2 > 0 && f2 < 150) { t = t2; j = i + 1; primeiroFecha = f2; } }
        fim = primeiroFecha >= 0 ? primeiroFecha : ano ? ano[0].length - 1 : -1;
      }
      if (fim < 0) { r.push(l); continue; }
      ultimo = n;
      r.push(Object.assign({}, l, { t: 'Questão ' + n, numerada: true, bancaTexto: soBanca(t.slice(0, fim + 1)) }));
      var resto = limpar(t.slice(fim + 1).replace(/^\s*\|/, '')); if (resto) r.push(Object.assign({}, ls[j], { t: resto }));
      i = j;
    }
    return r;
  }

  // ---------- Formato "questão, comentário, gabarito" (os PDFs de teoria da pasta Resumos) ----------
  // "Questão 2 VUNESP · Delegado · 2022", enunciado, alternativas "a." (às vezes em duas colunas), "Comentário" e, na última
  // linha, "Gabarito: A". Com a "Bateria final" no fim do PDF, só as questões dela vão para o programa (as da teoria são de
  // fixação, já lidas com a resposta) e a teoria acaba onde ela começa. Sem ela, vão todas e a leitura é o PDF inteiro.
  var RE_CAB = /^Quest[ãa]o(?:\s+in[ée]dita)?\s+(\d{1,3})(?:\s*[.:–-])?(?:\s+(\S.*))?$/i;
  var RE_GABFIM = /(?:^|\s)Gabarito\s*:\s*(CERTO|ERRADO|CERTA|ERRADA|ANULAD[AO]|[A-E])\s*\.?$/i;
  var RE_COM = /^Coment[áa]rios?\s*(:|$)/i;
  // margem: fim das linhas na página. Se a 1ª palavra da linha seguinte ainda caberia na anterior, a quebra é do texto.
  function juntarLinhas(ls, vocab, paragrafos, margem) {
    var r = '';
    ls.forEach(function (l, i) {
      if (!i) { r = l.t; return; }
      var a = ls[i - 1], m = r.match(/([A-Za-zÀ-ÿ]+)-$/), d = l.t.match(/^([a-zà-ÿ]+)/);
      if (m && d) { r = (vocab[(m[1] + d[1]).toLowerCase()] ? r.slice(0, -1) : r) + l.t; return; }
      var cabia = margem && !l.col && !a.col && a.fim + (l.t.split(' ')[0].length + 1) * (l.fim - l.x) / l.t.length + 14 < margem;
      if (paragrafos && /^[IVX]{1,5}\s*[.)–-]\s/.test(l.t) && /[.;:]$/.test(a.t)) cabia = true;
      r += (cabia || paragrafos && a.p === l.p && (a.y - l.y) / l.h > 1.65 ? '\n' : ' ') + l.t;
    });
    return r;
  }
  // Separa as linhas das alternativas em colunas: cada coluna começa onde há uma letra ("d."), e a da direita vem depois.
  function porColunas(ls, x0) {
    var cols = [x0]; ls.forEach(function (l) { l.its.forEach(function (i) { if (i.x > x0 + 80 && /^[B-Eb-e]\.(\s|$)/.test(i.s) && !cols.some(function (c) { return Math.abs(c - i.x) < 40; })) cols.push(i.x); }); });
    if (cols.length < 2) return ls;
    cols.sort(function (a, b) { return a - b; });
    var r = [];
    ls.forEach(function (l, n) { cols.forEach(function (c, k) {
      var its = l.its.filter(function (i) { return (k === 0 || i.x >= c - 4) && (k === cols.length - 1 || i.x < cols[k + 1] - 4); }); if (!its.length) return;
      var t = '', fim = 0; its.forEach(function (i) { t += (t && i.x - fim > l.h * 0.15 ? ' ' : '') + i.s; fim = i.x + i.w; });
      if (limpar(t)) r.push(Object.assign({}, l, { t: limpar(t), x: its[0].x, fim: fim, col: k, ord: n }));
    }); });
    return r.sort(function (a, b) { return a.p - b.p || a.col - b.col || a.ord - b.ord; });
  }
  function comentarioCinza(ls, vocab) {
    ls = ls.map(function (l) { return l; }); if (!ls.length) return [];
    ls[0] = Object.assign({}, ls[0], { t: ls[0].t.replace(/^Coment[áa]rios?\s*:?\s*/i, '') }); if (!ls[0].t) ls.shift();
    if (!ls.length) return [];
    var x0 = Math.min.apply(null, ls.map(function (l) { return l.x; })), hs = ls.map(function (l) { return l.h; }).sort(function (a, b) { return b - a; }), h0 = hs[Math.floor(hs.length * 0.1)];
    var fim = Math.max.apply(null, ls.map(function (l) { return l.fim; })), pars = [];
    ls.forEach(function (l, i) {
      var a = ls[i - 1], u = pars[pars.length - 1], base = /^Base legal\s*:/i.test(l.t), lei = !base && l.x > x0 + 5 && l.h < h0 - 0.3;
      var novo = !u || u.lei !== lei || base || (!lei && l.x < x0 + 4 && /^[a-e]\)\s/.test(l.t)) || (lei && RE_ITEM.test(l.t));
      if (!novo && !u.base) novo = a.p === l.p ? (a.y - l.y) / l.h > (lei ? 1.9 : 1.68) : /[.:;!?”"]$/.test(a.t) && fim - a.fim > 30 && !/^[a-zà-ÿ]/.test(l.t);
      if (novo) pars.push({ lei: lei, base: base, ls: [l] }); else u.ls.push(l);
    });
    var r = [];
    pars.forEach(function (p) {
      var t = juntarLinhas(p.ls, vocab), u = r[r.length - 1], m;
      if (p.lei) { if (u && u.t === 'lei' && !/^Arts?\.|^ADCT|^S[úu]mula/i.test(t)) u.ls.push(t); else r.push({ t: 'lei', ls: [t] }); return; }
      if (p.base) { r.push({ t: 'p', rot: 'Base legal:', ok: null, txt: t.replace(/^Base legal\s*:\s*/i, '') }); return; }
      if ((m = t.match(/^([a-e])\)\s*(?:(Certa|Correta|Errada|Incorreta)\s*[.:]\s*)?/))) { r.push({ t: 'p', rot: 'Alternativa ' + m[1].toUpperCase() + (m[2] ? ' (' + m[2].toLowerCase() + ')' : '') + ':', ok: m[2] ? /^c/i.test(m[2]) : null, txt: t.slice(m[0].length) }); return; }
      // "A: o padrão é XML. B e C: …" no mesmo parágrafo: um parágrafo por alternativa.
      var ini = [], re = /(^|[.!?;]\s+)([A-E](?:(?:, | e )[A-E])*):\s+/g; while ((m = re.exec(t))) ini.push({ de: m.index + m[1].length, txt: re.lastIndex, rot: m[2] });
      if (ini.length < 2) { r.push({ t: 'p', txt: t }); return; }
      if (ini[0].de) r.push({ t: 'p', txt: t.slice(0, ini[0].de).trim() });
      ini.forEach(function (x, k) { r.push({ t: 'p', rot: (x.rot.length > 1 ? 'Alternativas ' : 'Alternativa ') + x.rot + ':', ok: null, txt: t.slice(x.txt, ini[k + 1] ? ini[k + 1].de : t.length).trim() }); });
    });
    return r;
  }
  function montarComentadas(ls, alturas, paginas) {
    var blocos = [], b = null, vocab = {};
    ls.forEach(function (l, i) {
      l.t.toLowerCase().split(/[^a-zà-ÿ-]+/).slice(0, -1).forEach(function (p) { if (p) vocab[p] = 1; });
      var m = l.t.match(RE_CAB);
      if (m && (!m[2] || /·/.test(m[2]) || /in[ée]dita/i.test(m[2]))) { b = { n: Number(m[1]), banca: limpar(m[2] || (/in[ée]dita/i.test(l.t) ? 'Questão inédita' : '')), i: i, p: l.p, y: l.y + l.h, corpo: [], com: null, g: '' }; blocos.push(b); return; }
      if (!b || b.g) return;
      var g = b.com && l.t.match(RE_GABFIM);
      if (g) { b.g = resposta(g[1]); b.palavra = g[1].length > 1; var resto = limpar(l.t.slice(0, g.index).replace(/\|\s*$/, '')); if (resto) b.com.push(Object.assign({}, l, { t: resto })); return; }
      if (!b.com && RE_COM.test(l.t)) { b.com = [l]; return; }
      (b.com || b.corpo).push(l);
    });
    var prontas = blocos.filter(function (x) { return x.g && x.corpo.length; });
    if (prontas.length < 3 || prontas.length < blocos.length * 0.6) return null;
    // Título da bateria final: letra grande, com questões depois dele.
    var hs = ls.map(function (l) { return l.h; }).sort(function (a, c) { return a - c; }), h0 = hs[Math.floor(hs.length / 2)] || 10, bat = null;
    var margem = 0; prontas.forEach(function (x) { x.corpo.forEach(function (l) { margem = Math.max(margem, l.fim); }); });
    ls.forEach(function (l, i) { if (Math.max.apply(null, l.its.map(function (y) { return y.h; })) > h0 * 1.3 && l.t.length < 90 && /\b(bateria|simulado)\b/i.test(l.t) && prontas.filter(function (x) { return x.i > i; }).length >= 3) bat = { l: l, i: i }; });
    var r = { questoes: [], extras: [], meio: 0, avisos: [], conf: { gabarito: 0, texto: 0 }, mista: !bat };
    blocos.forEach(function (x) {
      if (bat && x.i < bat.i) { r.meio++; return; }
      if (!x.g || !x.corpo.length) { r.avisos.push('Questão ' + x.n + ': sem ' + (x.g ? 'enunciado' : 'gabarito')); return; }
      var x0 = Math.min.apply(null, x.corpo.map(function (l) { return l.x; })), k = x.corpo.findIndex(function (l) { return l.x > x0 + 2 && l.x < x0 + 14 && /^[Aa]\.\s/.test(l.t); });
      if (k >= 0 && !x.corpo.slice(k).some(function (l) { return /(^|\s)[Bb]\.\s/.test(l.t); })) k = -1;
      var enun = k < 0 ? x.corpo : x.corpo.slice(0, k), alts = [];
      var linhasAlt = k >= 0 ? porColunas(x.corpo.slice(k), x.corpo[k].x) : [], duas = linhasAlt.some(function (l) { return l.col > 0; });
      linhasAlt.forEach(function (l) {
        var m = l.t.match(/^([A-Ea-e])\.\s*(.*)$/), cx = l.col ? null : x.corpo[k].x;
        if (m && m[1].toUpperCase() === 'ABCDE'[alts.length] && (cx === null || Math.abs(l.x - cx) < 5)) alts.push([Object.assign({}, l, { t: m[2] })]); else if (alts.length) alts[alts.length - 1].push(l);
      });
      // Alternativas numa tabela ("a) | II | I | IV"): cada célula vai com o título da coluna dela.
      var ia = k < 0 && !x.palavra ? x.corpo.map(function (l) { return /^[Aa]\)\s/.test(l.t); }).lastIndexOf(true) : -1;
      if (ia >= 0 && x.corpo.slice(ia).every(function (l, j) { return l.t[1] === ')' && l.t[0].toUpperCase() === 'ABCDE'[j]; })) {
        var topo = ia ? x.corpo[ia - 1].t.split(' | ') : [], usaTopo = topo.length > 1;
        alts = x.corpo.slice(ia).map(function (l) {
          var c = l.t.slice(2).replace(/^\s*\|?\s*/, '').split(' | '); if (c.length !== topo.length) usaTopo = false;
          return c;
        }).map(function (c, j) { return [Object.assign({}, x.corpo[ia + j], { t: usaTopo ? c.map(function (v, z) { return topo[z] + ': ' + v; }).join(' · ') : c.join(' | ') })]; });
        enun = x.corpo.slice(0, usaTopo ? ia - 1 : ia);
      }
      var q = { id: 'q' + x.n, tipo: 'Questão', n: x.n, banca: x.banca, p: x.p, y: x.y, trecho: x.corpo, g: x.g, e: juntarLinhas(enun, vocab, true, margem), alts: alts.map(function (a) { return juntarLinhas(a, vocab, false, duas ? 0 : margem).trim(); }), coment: comentarioCinza(x.com, vocab) };
      q.ce = !alts.length; q.tabela = enun.some(function (l) { return l.tabela; });
      if (q.ce && !x.palavra && x.g !== 'X') { r.avisos.push('Questão ' + x.n + ': sem alternativas, mas o gabarito é ' + x.g); return; }
      if (!q.ce && (x.palavra && x.g !== 'X' || 'ABCDE'.indexOf(x.g) >= alts.length && x.g !== 'X')) { r.avisos.push('Questão ' + x.n + ': gabarito sem alternativa'); return; }
      r.questoes.push(q);
    });
    var ids = {}; r.questoes.forEach(function (q) { var base = q.id, n = 1; while (ids[q.id]) q.id = base + '-' + (++n); ids[q.id] = true; q.h = digital(q); });
    if (!bat) { r.teoria = { paginas: paginas, corta: false, y: 0 }; return r; }
    var t = bat.l, antes = ls.some(function (l) { return l.p === t.p && l.y > t.y + t.h * 3; });
    r.teoria = { paginas: antes ? t.p : t.p - 1, corta: antes, y: antes ? +Math.max(0, 1 - (t.y + t.h * 2.2) / (alturas[t.p] || 842)).toFixed(4) : 0 };
    return r;
  }

  function montar(ls, alturas, paginas) {
    var c = montarComentadas(ls, alturas, paginas); if (c && c.questoes.length) return c;
    var r = montarFormato(ls, alturas, 0); if (r.questoes.length) return r;
    var xs = {}; ls.forEach(function (l) { var x = Math.round(l.x); xs[x] = (xs[x] || 0) + 1; });
    var recuo = Number(Object.keys(xs).sort(function (a, b) { return xs[b] - xs[a]; }).slice(0, 2).sort(function (a, b) { return a - b; })[0]) || 1;
    var n = montarFormato(separarNumeradas(ls), alturas, recuo); return n.questoes.length ? n : r;
  }
  // recuo: margem esquerda do texto no formato numerado (0 = formato "Questão 01").
  function montarFormato(ls, alturas, recuo) {
    var juntar = criarJuntador(ls, recuo), blocos = [], atual = null, grupos = [], tabela = null;
    ls.forEach(function (l) {
      var m = l.t.match(RE_MARCA);
      if (m) {
        var tipo = /^q/i.test(m[1]) ? 'Questão' : 'Inédita', n = Number(m[2]), g = grupos[grupos.length - 1];
        if (!g || g.tipo !== tipo || n <= g.ultimo) { g = { tipo: tipo, blocos: [], gab: {} }; grupos.push(g); }
        g.ultimo = n; tabela = null;
        atual = { tipo: tipo, n: n, linhas: [], p: l.p, y: l.y + l.h, numerada: !!l.numerada, banca: l.bancaTexto || '' }; g.blocos.push(atual); return;
      }
      if (!atual) return;
      if (RE_TAB.test(l.t) && l.t.length < 90) { tabela = grupos[grupos.length - 1].gab; atual = { linhas: [] }; return; }
      if (tabela) {
        var achou = false;
        l.t.replace(/(\d{1,3})\s*[–—.:)-]?\s*(CERTO|ERRADO|ANULADA|[A-EX])(?![A-Za-zÀ-ÿ])/g, function (_, n, r) { tabela[Number(n)] = resposta(r); achou = true; return ''; });
        if (!achou && Object.keys(tabela).length) tabela = null;
        return;
      }
      atual.linhas.push(l);
    });
    grupos.forEach(function (g) { g.qs = g.blocos.map(function (b) { return lerQuestao(b, juntar); }); g.temTabela = Object.keys(g.gab).length > 0; g.inline = g.qs.filter(function (q) { return q.gabInline; }).length; });

    var coms = []; grupos.forEach(function (g) { g.qs.forEach(function (q) { coms = coms.concat(q.comentLinhas || []); }); });
    var esp = entrelinha(coms), r = { questoes: [], extras: [], meio: 0, avisos: [], conf: { gabarito: 0, texto: 0 } };
    var props = grupos.filter(function (g) { return g.temTabela && !g.inline; }), usados = [];
    props.forEach(function (g) {
      // Versão comentada das mesmas questões: serve de comentário e de segunda leitura, para conferir.
      var com = grupos.filter(function (x) { return x !== g && x.inline && chave(x.qs[0].e) === chave(g.qs[0].e); })[0];
      if (com) usados.push(com);
      g.qs.forEach(function (q, i) {
        q.id = 'q' + q.n; q.g = g.gab[q.n] || '';
        if (i && q.n !== g.qs[i - 1].n + 1) r.avisos.push('A numeração pula da ' + g.qs[i - 1].n + ' para a ' + q.n);
        var c = com && com.qs.filter(function (x) { return x.n === q.n; })[0];
        if (c) {
          q.coment = blocosDoComentario(c.comentLinhas, juntar, esp, recuo);
          // Faltou o título "Comentários": o que sobra depois da última alternativa, comparando com a lista, é o comentário.
          var ua = q.alts[q.alts.length - 1], uc = c.alts[c.alts.length - 1];
          if (recuo && !q.coment.length && ua && uc && uc.length > ua.length && uc.indexOf(ua) === 0) {
            q.coment = uc.slice(ua.length).trim().split('\n').map(function (x) { return { t: 'p', txt: x }; }); c.alts[c.alts.length - 1] = ua;
          }
          if (c.gabInline === q.g) r.conf.gabarito++; else r.avisos.push('Questão ' + q.n + ': gabarito ' + (q.g || '—') + ' na lista e ' + (c.gabInline || '—') + ' no comentário');
          if ([q.e].concat(q.alts).join('\n').replace(/\s+/g, ' ') === [c.e].concat(c.alts).join('\n').replace(/\s+/g, ' ')) r.conf.texto++; else { q.difere = c; r.avisos.push('Questão ' + q.n + ': texto diferente do da versão comentada'); }
        } else r.avisos.push('Questão ' + q.n + ': sem versão comentada');
        r.questoes.push(q);
      });
    });
    var primeiro = grupos.indexOf(props[0]);
    grupos.forEach(function (g, i) {
      if (props.indexOf(g) >= 0 || usados.indexOf(g) >= 0) return;
      if (props.length && i > primeiro) g.qs.forEach(function (q) { q.id = 'i' + q.n; q.g = q.gabInline; q.coment = blocosDoComentario(q.comentLinhas, juntar, esp, recuo); r.extras.push(q); });
      else r.meio += g.qs.length;
    });
    r.teoria = props.length ? fimDaTeoria(ls, props[0].blocos[0], alturas || {}) : null;
    var ids = {};
    r.questoes.concat(r.extras).forEach(function (q) {
      var base = q.id, k = 1; while (ids[q.id]) q.id = base + '-' + (++k); ids[q.id] = true; // capítulos que recomeçam a numeração
      q.h = digital(q);
      var nome = q.tipo + ' ' + q.n;
      if (!q.g) r.avisos.push(nome + ': sem gabarito');
      if (!q.e) r.avisos.push(nome + ': sem enunciado');
      if (!q.ce && q.alts.length < 4) r.avisos.push(nome + ': só ' + q.alts.length + ' alternativas');
      if (!q.ce && 'ABCDEX'.indexOf(q.g) >= q.alts.length && q.g !== 'X') r.avisos.push(nome + ': gabarito sem alternativa');
      if (q.ce && 'CEX'.indexOf(q.g) < 0) r.avisos.push(nome + ': sem alternativas, mas o gabarito é ' + q.g);
    });
    return r;
  }

  function ler(doc, andamento) {
    var ls = [], alturas = {}, p = Promise.resolve();
    for (var i = 1; i <= doc.numPages; i++) (function (n) {
      p = p.then(function () { return doc.getPage(n); }).then(function (pg) { alturas[n] = pg.view[3] - pg.view[1]; return pg.getTextContent(); }).then(function (tc) { ls = ls.concat(linhasDaPagina(tc, n)); if (andamento) andamento(n, doc.numPages); });
    })(i);
    return p.then(function () { return montar(semRepetidas(ls, doc.numPages), alturas, doc.numPages); });
  }
  return { ler: ler, VERSAO: VERSAO };
})();
