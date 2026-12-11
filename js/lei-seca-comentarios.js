// Lei Seca: comentário do artigo (fica entre o artigo e as questões), com a formatação dos Resumos.
// LeiSecaComentarios.criar({ html, aoMudar(html) }) devolve o bloco pronto: "+ Comentário", a leitura ou o editor.
// Reaproveita dos Resumos a limpeza do texto colado, a redução de imagens, os ícones e as cores.
var LeiSecaComentarios = (function () {
  var el = UI.el, ICONES = Resumos.ICONES, svg = Resumos.svg;
  var CORES_CELULA = [['Sem cor', ''], ['Amarelo', '#fff4b3'], ['Verde', '#d9f0dd'], ['Azul', '#dbe8fb'], ['Vermelho', '#fadcdc'], ['Cinza', '#e8ebf0']];
  var CORES_GRIFO = [['Sem marca-texto', '']].concat(Leitor.CORES.map(function (c) { return [c[0].charAt(0).toUpperCase() + c[0].slice(1).replace('ilas', 'ilás'), c[1]]; }));

  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function vazio(doc) { return !doc.textContent.trim() && !doc.querySelector('img, table, hr'); }

  function criar(op) {
    var html = op.html || '', editando = false, timer = null, doc = null;
    var caixa = el('div', { class: 'ls-com' });

    function gravar() {
      clearTimeout(timer); timer = null;
      if (!doc) return;
      var novo = vazio(doc) ? '' : doc.innerHTML.replace(/ class="ls-com-sel"/g, '');
      if (novo !== html) { html = novo; op.aoMudar(html); }
    }
    function alterou() { clearTimeout(timer); timer = setTimeout(gravar, 1000); }
    caixa.gravarJa = gravar;

    function desenhar() {
      caixa.innerHTML = '';
      caixa.classList.toggle('editando', editando);
      if (editando) { editor(); return; }
      doc = null;
      if (!html) {
        caixa.appendChild(el('button', { type: 'button', class: 'ls-com-novo', onclick: editar }, [UI.icone('nota'), 'Adicionar comentário']));
        return;
      }
      var texto = el('div', { class: 'ls-com-doc', html: html });
      texto.querySelectorAll('a[href]').forEach(function (a) { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
      caixa.appendChild(el('div', { class: 'ls-com-topo' }, [UI.icone('nota'), el('strong', { text: 'Meu comentário' }), el('button', { type: 'button', class: 'ls-mini', text: 'Editar', onclick: editar })]));
      caixa.appendChild(texto);
    }
    function editar() { editando = true; desenhar(); doc.focus(); cursorNoFim(); }
    function concluir() { gravar(); editando = false; desenhar(); }
    function excluir() {
      function tirar() { html = ''; clearTimeout(timer); doc = null; editando = false; op.aoMudar(''); desenhar(); }
      if (vazio(doc)) tirar(); else UI.confirmar('Excluir este comentário? Não dá para desfazer.', tirar);
    }
    function cursorNoFim() { var r = document.createRange(), s = window.getSelection(); r.selectNodeContents(doc); r.collapse(false); s.removeAllRanges(); s.addRange(r); }

    // ---------- Editor ----------
    function editor() {
      doc = el('div', { class: 'ls-com-doc', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Comentário do artigo', 'data-vazio': 'Escreva, cole um texto ou uma imagem…', html: html || '<p><br></p>' });
      var contexto = el('div', { class: 'rb-grupo rb-tabela', hidden: true }), guardada = null, menuAberto = null;

      function focar() { if (document.activeElement !== doc) { doc.focus(); if (guardada) { var s = window.getSelection(); s.removeAllRanges(); s.addRange(guardada); } } }
      function selecaoAtual() { var s = window.getSelection(); return s.rangeCount && doc.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : guardada; }
      function cursorEm(no) { var r = document.createRange(), s = window.getSelection(); r.selectNodeContents(no); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
      function cmd(nome, valor) {
        focar();
        document.execCommand('styleWithCSS', false, true);
        document.execCommand(nome, false, valor == null ? null : valor);
        alterou();
      }
      function inserir(h) { focar(); document.execCommand('insertHTML', false, h); alterou(); }
      function naSelecao(seletor) {
        var s = window.getSelection(), n = s && s.rangeCount ? s.anchorNode : null, e = n && (n.nodeType === 1 ? n : n.parentElement);
        e = e && doc.contains(e) ? e.closest(seletor) : null;
        return e && doc.contains(e) && e !== doc ? e : null;
      }
      function bloco(tag) {
        // Dentro do quadro, "Texto" desfaz o quadro (o navegador sozinho só trocaria o parágrafo interno).
        var q = naSelecao('blockquote');
        if (q) { while (q.firstChild) { var f = q.firstChild; if (f.nodeType === 3 || /^(B|I|U|S|SPAN|A|BR)$/.test(f.nodeName)) { var p = document.createElement('p'); while (q.firstChild && (q.firstChild.nodeType === 3 || /^(B|I|U|S|SPAN|A|BR)$/.test(q.firstChild.nodeName))) p.appendChild(q.firstChild); q.parentNode.insertBefore(p, q); } else q.parentNode.insertBefore(f, q); } q.remove(); alterou(); if (tag === 'blockquote' || tag === 'p') return; }
        cmd('formatBlock', '<' + tag + '>');
      }

      // ---------- Barra ----------
      function botao(conteudo, titulo, acao, classe) {
        return el('button', { type: 'button', class: 'rb ' + (classe || ''), title: titulo, 'aria-label': titulo, onmousedown: function (e) { e.preventDefault(); }, onclick: acao }, conteudo);
      }
      function grupo(itens) { return el('div', { class: 'rb-grupo' }, itens); }
      function fecharMenu() { if (menuAberto) { menuAberto.hidden = true; menuAberto = null; } }
      function paleta(cores, titulo, aplicar, rotulo) {
        var menu = el('div', { class: 'rb-paleta', hidden: true }, cores.map(function (c) {
          return el('button', { type: 'button', class: 'rb-cor' + (c[1] ? '' : ' sem'), title: c[0], 'aria-label': c[0], style: { background: c[1] || 'transparent' }, onmousedown: function (e) { e.preventDefault(); }, onclick: function () { fecharMenu(); aplicar(c[1]); } });
        }));
        return el('div', { class: 'rb-menu' }, [botao(rotulo, titulo, function () { var abrir = menu.hidden; fecharMenu(); if (abrir) { menu.hidden = false; menuAberto = menu; } }, 'rb-com-menu'), menu]);
      }
      var arquivo = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: function () { imagens(arquivo.files); arquivo.value = ''; } });
      var barra = el('div', { class: 'ls-com-barra' }, [
        grupo([
          botao('Texto', 'Texto normal (Ctrl+Alt+0)', function () { bloco('p'); }, 'rb-texto'),
          botao('Título', 'Título (Ctrl+Alt+1)', function () { bloco('h1'); }, 'rb-texto rb-h1'),
          botao('Subtítulo', 'Subtítulo (Ctrl+Alt+2)', function () { bloco('h2'); }, 'rb-texto rb-h2'),
          botao('Quadro', 'Quadro de destaque (bizu, atenção)', function () { bloco('blockquote'); }, 'rb-texto')
        ]),
        grupo([
          botao(el('b', { text: 'N' }), 'Negrito (Ctrl+B)', function () { cmd('bold'); }),
          botao(el('i', { text: 'I' }), 'Itálico (Ctrl+I)', function () { cmd('italic'); }),
          botao(el('u', { text: 'S' }), 'Sublinhado (Ctrl+U)', function () { cmd('underline'); }),
          botao(el('s', { text: 'T' }), 'Tachado', function () { cmd('strikeThrough'); }),
          paleta(Resumos.CORES_TEXTO, 'Cor do texto', function (c) { cmd('foreColor', c || '#1f2330'); }, el('span', { class: 'rb-a' }, ['A', el('i', { class: 'rb-a-cor' })])),
          paleta(CORES_GRIFO, 'Marca-texto', function (c) { cmd('hiliteColor', c || 'transparent'); }, UI.icone('grifo'))
        ]),
        grupo([
          botao(svg(ICONES.marcadores), 'Lista com marcadores', function () { cmd('insertUnorderedList'); }),
          botao(svg(ICONES.numerada), 'Lista numerada', function () { cmd('insertOrderedList'); })
        ]),
        grupo([
          botao(svg(ICONES.esquerda), 'Alinhar à esquerda', function () { cmd('justifyLeft'); }),
          botao(svg(ICONES.centro), 'Centralizar', function () { cmd('justifyCenter'); }),
          botao(svg(ICONES.direita), 'Alinhar à direita', function () { cmd('justifyRight'); }),
          botao(svg(ICONES.justificar), 'Justificar', function () { cmd('justifyFull'); })
        ]),
        grupo([
          botao(svg(ICONES.imagem), 'Imagem (também dá para colar ou arrastar)', function () { arquivo.click(); }),
          botao(svg(ICONES.tabela), 'Tabela', novaTabela),
          botao(svg(ICONES.linha), 'Linha horizontal', function () { inserir('<hr><p><br></p>'); }),
          botao(svg(ICONES.link), 'Link (selecione o texto antes)', function () { editarLink(null); })
        ]),
        grupo([
          botao(svg(ICONES.desfazer), 'Desfazer (Ctrl+Z)', function () { cmd('undo'); }),
          botao(svg(ICONES.refazer), 'Refazer (Ctrl+Y)', function () { cmd('redo'); }),
          botao('Limpar', 'Tirar a formatação do trecho', function () { cmd('removeFormat'); }, 'rb-texto')
        ]),
        arquivo, contexto
      ]);

      // ---------- Imagens ----------
      function imagens(lista) {
        var fs = Array.prototype.filter.call(lista || [], function (f) { return /^image\//.test(f.type); });
        if (!fs.length) return;
        Promise.all(fs.map(Resumos.lerImagem)).then(function (srcs) {
          if (!doc || !doc.isConnected) return;
          inserir(srcs.map(function (s) { return '<img src="' + s + '" alt="">'; }).join(''));
          gravar();
        }).catch(function (e) { UI.aviso('Não foi possível inserir a imagem: ' + e.message); });
      }
      function reduzirColadas() {
        doc.querySelectorAll('img[src^="data:"]').forEach(function (img) {
          if (img.src.length < 300000 || img.reduzida) return;
          img.reduzida = true;
          Resumos.reduzirImagem(img.src).then(function (s) { img.src = s; alterou(); });
        });
      }

      // ---------- Links ----------
      function editarLink(a) {
        var r = selecaoAtual(), comTexto = r && !r.collapsed && !a;
        var endereco = el('input', { type: 'url', value: a ? a.getAttribute('href') : '', placeholder: 'https://…' }), texto = el('input', { type: 'text', value: a ? a.textContent : '' }), erro = el('div', { class: 'erro-form', hidden: true });
        UI.modal(a ? 'Editar link' : 'Inserir link', [UI.campo('Endereço', endereco), comTexto ? null : UI.campo('Texto do link', texto), erro], [
          { texto: 'Cancelar', classe: 'btn-secundario' },
          { texto: a ? 'Salvar' : 'Inserir', classe: 'btn-primario', acao: function () {
            var h = endereco.value.trim(); if (h && !/^[a-z]+:/i.test(h)) h = 'https://' + h;
            if (!/^https?:\/\/\S+$/i.test(h)) { erro.textContent = 'Informe um endereço que comece com http:// ou https://.'; erro.hidden = false; return false; }
            if (a) { a.setAttribute('href', h); if (texto.value.trim()) a.textContent = texto.value.trim(); alterou(); return; }
            guardada = r; focar();
            if (comTexto) { document.execCommand('createLink', false, h); alterou(); }
            else inserir('<a href="' + esc(h) + '">' + esc(texto.value.trim() || h) + '</a>&nbsp;');
          } }
        ]);
      }

      // ---------- Tabelas ----------
      function novaTabela() {
        var l = el('input', { type: 'number', min: 1, max: 30, value: 3 }), c = el('input', { type: 'number', min: 1, max: 10, value: 3 }), r = selecaoAtual();
        UI.modal('Inserir tabela', el('div', { class: 'campos-linha' }, [UI.campo('Linhas', l), UI.campo('Colunas', c)]), [{ texto: 'Cancelar', classe: 'btn-secundario' }, { texto: 'Inserir', classe: 'btn-primario', acao: function () {
          var nl = Math.min(30, Math.max(1, +l.value || 1)), nc = Math.min(10, Math.max(1, +c.value || 1)), h = '<table><tbody>';
          for (var i = 0; i < nl; i++) { h += '<tr>'; for (var j = 0; j < nc; j++) h += i ? '<td><br></td>' : '<th><br></th>'; h += '</tr>'; }
          guardada = r; focar(); inserir(h + '</tbody></table><p><br></p>');
        } }]);
      }
      function celula(tag) { return el(tag || 'td', { html: '<br>' }); }
      function tabela(acao, c) {
        var tr = c.parentNode, t = c.closest('table'), k = c.cellIndex, linhas = Array.prototype.slice.call(t.rows);
        if (acao === 'linha') { var n = document.createElement('tr'); Array.prototype.forEach.call(tr.cells, function () { n.appendChild(celula()); }); tr.parentNode.insertBefore(n, tr.nextSibling); }
        else if (acao === 'coluna') linhas.forEach(function (l) { var x = l.cells[Math.min(k, l.cells.length - 1)]; if (x) l.insertBefore(celula(x.tagName.toLowerCase()), x.nextSibling); });
        else if (acao === '-linha') { if (linhas.length > 1) tr.remove(); else t.remove(); }
        else if (acao === '-coluna') { linhas.forEach(function (l) { if (l.cells[k]) l.cells[k].remove(); }); if (!t.rows[0] || !t.rows[0].cells.length) t.remove(); }
        else t.remove();
        if (!c.isConnected && t.isConnected) { var viz = t.rows[Math.min(linhas.indexOf(tr), t.rows.length - 1)]; cursorEm(viz.cells[Math.min(k, viz.cells.length - 1)]); }
        alterou(); verContexto();
      }

      // ---------- Linha de opções da imagem, tabela ou link onde está o cursor ----------
      function opcao(texto, acao, classe) { return botao(texto, texto, acao, 'rb-texto ' + (classe || '')); }
      function verContexto(alvo) {
        var img = alvo && alvo.tagName === 'IMG' ? alvo : null, c = !img && naSelecao('td, th'), a = !img && !c && naSelecao('a');
        contexto.innerHTML = ''; contexto.hidden = !(img || c || a);
        doc.querySelectorAll('img.ls-com-sel').forEach(function (i) { i.classList.remove('ls-com-sel'); if (!i.className) i.removeAttribute('class'); });
        if (img) {
          img.classList.add('ls-com-sel');
          var largura = function (w) { return function () { img.style.width = w; alterou(); }; };
          [el('span', { class: 'rb-rotulo', text: 'Imagem' }), opcao('Pequena', largura('30%')), opcao('Média', largura('60%')), opcao('Inteira', largura('')), opcao('Remover', function () { img.remove(); alterou(); verContexto(); }, 'rb-perigo')].forEach(function (n) { contexto.appendChild(n); });
        } else if (c) {
          [el('span', { class: 'rb-rotulo', text: 'Tabela' }), opcao('+ Linha', function () { tabela('linha', c); }), opcao('+ Coluna', function () { tabela('coluna', c); }), opcao('− Linha', function () { tabela('-linha', c); }), opcao('− Coluna', function () { tabela('-coluna', c); }),
            paleta(CORES_CELULA, 'Cor da célula', function (cor) { c.style.backgroundColor = cor; alterou(); }, el('span', { class: 'rb-preench' }, [el('i'), 'Cor da célula'])), opcao('Excluir tabela', function () { tabela('excluir', c); }, 'rb-perigo')].forEach(function (n) { contexto.appendChild(n); });
        } else if (a) {
          [el('span', { class: 'rb-rotulo', text: 'Link' }), opcao('Abrir', function () { window.open(a.href, '_blank', 'noopener'); }), opcao('Editar', function () { editarLink(a); }), opcao('Remover link', function () { while (a.firstChild) a.parentNode.insertBefore(a.firstChild, a); a.remove(); alterou(); verContexto(); }, 'rb-perigo')].forEach(function (n) { contexto.appendChild(n); });
        }
      }

      doc.addEventListener('input', alterou);
      doc.addEventListener('keyup', function () { verContexto(); });
      doc.addEventListener('click', function (e) { fecharMenu(); verContexto(e.target); });
      doc.addEventListener('blur', function () { var s = window.getSelection(); if (s.rangeCount && doc && doc.contains(s.anchorNode)) guardada = s.getRangeAt(0).cloneRange(); gravar(); });
      doc.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.altKey && /^[0-2]$/.test(e.key)) { e.preventDefault(); bloco(e.key === '0' ? 'p' : 'h' + e.key); }
        // Tab recua o item da lista; nas tabelas, passa para a próxima célula.
        if (e.key === 'Tab') {
          var c = naSelecao('td, th');
          if (c) { e.preventDefault(); var cs = Array.prototype.slice.call(c.closest('table').querySelectorAll('td, th')), p = cs[cs.indexOf(c) + (e.shiftKey ? -1 : 1)]; if (p) { cursorEm(p); verContexto(); } }
          else if (naSelecao('li')) { e.preventDefault(); cmd(e.shiftKey ? 'outdent' : 'indent'); }
        }
      });
      doc.addEventListener('paste', function (e) {
        var cd = e.clipboardData; if (!cd) return;
        var h = cd.getData('text/html');
        e.preventDefault();
        if (!h && cd.files && cd.files.length) { imagens(cd.files); return; }
        if (h) { inserir(Resumos.htmlLimpo(h)); setTimeout(reduzirColadas, 0); return; }
        document.execCommand('insertText', false, cd.getData('text/plain')); alterou();
      });
      doc.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); imagens(e.dataTransfer.files); } });
      try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* opcional */ }

      caixa.appendChild(barra);
      caixa.appendChild(doc);
      caixa.appendChild(el('div', { class: 'ls-com-pe' }, [el('button', { type: 'button', class: 'ls-mini perigo', text: 'Excluir', onclick: excluir }), el('span', { class: 'data-fraca', text: 'Salva sozinho.' }), UI.botao('Concluir', concluir, 'btn-primario')]));
    }

    desenhar();
    return caixa;
  }

  return { criar: criar };
})();
