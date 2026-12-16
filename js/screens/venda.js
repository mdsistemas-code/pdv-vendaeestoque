/* screens/venda.js
   Tela Nova venda: busca de produtos, carrinho, desconto, troco, forma de pagamento e fiado. */

/* =========================================================
   NOVA VENDA
   ========================================================= */
// A busca acha também pela forma de venda: "grade" traz os produtos vendidos em grade, com o botão da grade destacado
let vendaHits = {};   // id do produto → formas de venda que a busca achou ('' = unidade)
function vendaFilteredProducts(){
  vendaHits = {};
  return state.products
    .filter(p => (ui.vendaCat === 'Todas' || (p.category || 'Outros') === ui.vendaCat))
    .filter(p => {
      const m = productSearch(p, ui.vendaSearch);
      if (m && m.forms.length) vendaHits[p.id] = m.forms;
      return !!m;
    })
    .sort(byName);
}

function renderVenda(){
  const cats = categoriesInUse();
  if (ui.vendaCat !== 'Todas' && !cats.includes(ui.vendaCat)) ui.vendaCat = 'Todas';
  renderChips('#vendaCatChips', ['Todas', ...cats], ui.vendaCat, v => { ui.vendaCat = v; renderVenda(); });
  renderPickProducts();
  renderCart();
}

// Cartões dos produtos (a comanda é desenhada à parte, em renderCart)
function renderPickProducts(){
  const grid = $('#pickProducts');
  if (!isReady()) grid.innerHTML = '<div class="span-all">' + loadingHTML() + '</div>';
  else if (!state.products.length) grid.innerHTML = '<div class="empty-state span-all">Nenhum produto cadastrado ainda.<br><button class="link-btn" data-goto="produtos">Cadastrar produtos</button></div>';
  else {
    const list = vendaFilteredProducts();
    grid.innerHTML = list.length ? list.map(p => {
      const out = availableStock(p.id) <= 0;
      const inCart = productQtyInCart(p.id);   // em unidades
      const k = lineKey(p.id, productLineMode(p.id, ''), '');   // preço do jeito que o produto vai entrar na comanda
      const forms = productForms(p);
      if (forms.length) {
        // Produto com formas de venda: um botão para cada (clicar fora dos botões adiciona 1 unidade)
        const free = availableStock(p.id) - inCart;
        const btn = (f) => {
          const fk = lineKey(p.id, productLineMode(p.id, f ? f.id : ''), f ? f.id : '');
          const price = cartDiscounts[fk] ? unitNet(fk) : linePrice(fk);
          const hit = (vendaHits[p.id] || []).includes(f ? f.id : '');
          return `<button class="pp-form${hit ? ' is-hit' : ''}" data-add="${p.id}" data-form="${f ? esc(f.id) : ''}" ${free < (f ? f.qty : 1) ? 'disabled' : ''}><span class="ppf-name">${f ? esc(f.name) + ' <small>' + f.qty + ' un.</small>' : 'Unidade'}</span> <b>${fmt(price)}</b></button>`;
        };
        return `<div class="product-pick has-forms ${out ? 'is-out' : ''}" data-add="${p.id}" data-form="">
          ${inCart ? '<span class="in-cart" title="Unidades na comanda">' + inCart + '</span>' : ''}
          ${productThumbHTML(p, 52, 'pp-thumb')}
          <span class="pp-body">
            <span class="pp-name">${esc(p.name)}</span>
            <span class="stock-pill ${out || isLow(p) ? 'low' : ''}" title="${(p.stock || 0) + ' un.'}">${out ? 'Sem estoque' : '<span>' + esc(stockText(p)) + '</span> <span>em estoque</span>'}</span>
          </span>
          <div class="pp-forms">${btn(null)}${forms.map(btn).join('')}</div>
        </div>`;
      }
      return `<button class="product-pick" data-add="${p.id}" ${out ? 'disabled' : ''}>
          ${inCart ? '<span class="in-cart">' + inCart + '</span>' : ''}
          ${productThumbHTML(p, 52, 'pp-thumb')}
          <span class="pp-body">
            <span class="pp-name">${esc(p.name)}</span>
            <span class="pp-price">${cartDiscounts[k] ? '<s class="pp-old">' + fmt(linePrice(k)) + '</s> ' + fmt(unitNet(k)) : fmt(linePrice(k))}</span>
            <span class="stock-pill ${out || isLow(p) ? 'low' : ''}">${out ? 'Sem estoque' : (p.stock || 0) + ' em estoque'}</span>
          </span>
        </button>`;
    }).join('') : '<div class="empty-state span-all">Nenhum produto encontrado para essa busca.</div>';
  }
}

/* ---------- Linhas da comanda ----------
   Cada linha é produto + forma de consumo + forma de venda: "idDoProduto|retirada|" (unidade)
   ou "idDoProduto|local|idDaForma" (ex.: grade). O estoque é conferido sempre em unidades. */
function lineKey(pid, mode, formId){ return pid + '|' + (mode === 'local' ? 'local' : 'retirada') + '|' + (formId || ''); }
function lineProduct(key){ return String(key).split('|')[0]; }
function lineMode(key){ return String(key).split('|')[1] === 'local' ? 'local' : 'retirada'; }
function lineFormId(key){ return String(key).split('|')[2] || ''; }
let cartFormInfo = {};   // na edição: forma de venda gravada no item, caso ela tenha saído do cadastro
// Forma de venda da linha (null = unidade)
function lineForm(key){
  const fid = lineFormId(key);
  if (!fid) return null;
  return findForm(getProduct(lineProduct(key)), fid) || cartFormInfo[key] || null;
}
function lineUnits(key){ const f = lineForm(key); return f ? f.qty : 1; }   // unidades de estoque por item da linha
function productQtyInCart(pid){ return Object.keys(cart).reduce((a, k) => a + (lineProduct(k) === pid ? (cart[k] || 0) * lineUnits(k) : 0), 0); }
function removeProductFromCart(pid){ Object.keys(cart).forEach(k => { if (lineProduct(k) === pid) { delete cart[k]; delete cartDiscounts[k]; delete cartCustomPrices[k]; } }); }
// Clicar num produto soma na linha que ele já tem na comanda (mesma forma de venda), na forma de consumo que ela já está
// (assim uma mesa bebendo no local não ganha uma linha de retirada a cada clique). Produto novo entra como retirada.
let lastLineMode = {};   // "idDoProduto|idDaForma" → última forma de consumo usada (vale quando está nas duas)
function productLineMode(pid, formId){
  const fid = formId || '';
  const modes = Object.keys(cart).filter(k => lineProduct(k) === pid && lineFormId(k) === fid && cart[k] > 0).map(lineMode);
  if (modes.length === 1) return modes[0];
  if (modes.length > 1) return lastLineMode[pid + '|' + fid] === 'local' ? 'local' : 'retirada';
  return 'retirada';
}

// Adiciona 1 item. formId = forma de venda (vazio = unidade); mode = forma de consumo (sem mode: ver productLineMode)
function addToCart(pid, mode, formId){
  const p = getProduct(pid);
  if (!p) return false;
  const form = findForm(p, formId);
  const fid = form ? form.id : '';
  const units = form ? form.qty : 1;
  const stock = availableStock(pid);
  const free = stock - productQtyInCart(pid);
  if (units > free) {
    toast(stock <= 0 ? p.name + ' está sem estoque.'
      : 'Estoque insuficiente' + (form ? ' para ' + form.name.toLowerCase() + ' (' + form.qty + ' un.)' : '') + ': ' + (free > 0 ? 'só há ' + free + ' un. disponíveis' : 'não há mais unidades disponíveis') + ' de ' + p.name + '.', 'error');
    return false;
  }
  const m = mode || productLineMode(pid, fid);
  const k = lineKey(pid, m, fid);
  cart[k] = (cart[k] || 0) + 1;
  lastLineMode[pid + '|' + fid] = m;
  renderVenda();
  return true;
}

// Troca a forma de consumo de uma linha. Se já existir a linha igual na outra forma, junta as duas.
function setLineMode(key, mode){
  const to = lineKey(lineProduct(key), mode, lineFormId(key));
  if (to === key || !cart[key]) return;
  lastLineMode[lineProduct(key) + '|' + lineFormId(key)] = lineMode(to);
  if (cartDiscounts[key] && !cartDiscounts[to]) cartDiscounts[to] = cartDiscounts[key];
  if (cartCustomPrices[key] != null && cartCustomPrices[to] == null) cartCustomPrices[to] = cartCustomPrices[key];   // o valor digitado vai junto
  if (cartFormInfo[key] && !cartFormInfo[to]) cartFormInfo[to] = cartFormInfo[key];
  delete cartDiscounts[key];
  delete cartCustomPrices[key];
  if (cart[to]) { cart[to] += cart[key]; delete cart[key]; return; }
  // Troca a chave mantendo a linha no mesmo lugar do carrinho
  const next = {};
  Object.keys(cart).forEach(k => { next[k === key ? to : k] = cart[k]; });
  cart = next;
}

function cartSubtotal(){
  return round2(Object.keys(cart).reduce((a, k) => a + (getProduct(lineProduct(k)) ? linePrice(k) * cart[k] : 0), 0));
}
// Preço de cada item da linha (1 unidade, ou 1 grade...), conforme a forma de consumo. Na edição de uma venda,
// os itens que já estavam nela mantêm o preço da época enquanto continuarem na mesma forma de consumo.
// Valor alterado no carrinho (botão do valor na linha) vale acima de tudo.
function linePrice(key){
  if (cartCustomPrices[key] != null) return cartCustomPrices[key];
  return basePrice(key);
}
// Valor normal da linha: o do cadastro (retirada ou no local) ou, na edição, o da época da venda
function basePrice(key){
  if (cartPrices[key]) return cartPrices[key].price;
  const p = getProduct(lineProduct(key));
  return p ? formPrice(p, lineForm(key), lineMode(key)) : 0;
}
function hasCustomPrice(key){ return cartCustomPrices[key] != null && Math.abs(cartCustomPrices[key] - basePrice(key)) > 0.004; }
// Custo de cada item da linha = custo da unidade × unidades da forma
function lineCost(key){
  if (cartPrices[key]) return cartPrices[key].cost;
  const pid = lineProduct(key);
  const old = Object.keys(cartPrices).find(k => lineProduct(k) === pid);   // na edição: custo da época
  const p = getProduct(pid);
  const unitCost = old ? cartPrices[old].unitCost : (p ? (p.costPrice || 0) : 0);
  return round2(unitCost * lineUnits(key));
}
// Estoque disponível para esta venda (unidades): na edição, as que já eram dela contam como disponíveis
function availableStock(pid){ const p = getProduct(pid); return (p ? (p.stock || 0) : 0) + (editingSaleId ? (editOriginalQty[pid] || 0) : 0); }
function lineGross(key){ return round2(linePrice(key) * (cart[key] || 0)); }
/* ---------- Desconto por item ---------- */
// O desconto vale para CADA unidade: R$ 10 com R$ 1 de desconto = R$ 9 cada,
// e toda unidade adicionada depois já entra com o desconto.
function unitDiscount(key){
  const d = cartDiscounts[key];
  if (!d || !getProduct(lineProduct(key))) return 0;
  const price = linePrice(key);
  const v = d.type === 'pct' ? price * d.value / 100 : d.value;
  return Math.min(price, Math.max(0, v));
}
function unitNet(key){ return round2(linePrice(key) - unitDiscount(key)); }
function lineDiscount(key){ return round2(Math.min(lineGross(key), unitDiscount(key) * (cart[key] || 0))); }
function cartDiscountTag(key){
  const d = cartDiscounts[key];
  if (!d) return '';
  return d.type === 'pct' ? '− ' + pctText(d.value) + '%' : '− ' + fmt(d.value) + ' cada';
}
function cartItemsDiscount(){ return round2(Object.keys(cart).reduce((a, k) => a + lineDiscount(k), 0)); }

/* ---------- Editar o valor do item no carrinho ----------
   Troca o valor de cada unidade (ou de cada grade, fardo...) só nesta venda; o cadastro do produto não muda.
   O desconto do item, se houver, continua valendo em cima do novo valor. */
function openItemPrice(key){
  if (!can('desconto')) { noPermission('mudar o valor no carrinho'); return; }
  const p = getProduct(lineProduct(key));
  if (!p) return;
  const base = basePrice(key), cur = linePrice(key);
  const qty = cart[key] || 0;
  const form = lineForm(key);
  const each = form ? 'cada ' + form.name.toLowerCase() : 'cada unidade';
  const custom = hasCustomPrice(key);
  const sheet = openModal(`
    <h3>Valor do item</h3>
    <div class="sub"><b>${esc(p.name)}</b>${form ? ' — ' + esc(form.name) + ' ' + form.qty + ' un.' : ''} (${lineMode(key) === 'local' ? 'consumo no local' : 'retirada'}) — ${qty} no carrinho. Valor normal: <b>${fmt(base)}</b> ${form ? 'cada' : 'a unidade'}.</div>
    <label class="field-label" for="ipValue">Valor de ${each} nesta venda (R$)</label>
    <input type="text" inputmode="decimal" id="ipValue" value="${fmtInput(cur)}" placeholder="0,00" autocomplete="off">
    <div class="hint" id="ipHint"></div>
    <div class="modal-actions">
      ${custom ? '<button class="btn btn-outline" id="ipReset">Voltar ao valor normal</button><span class="spacer"></span>' : ''}
      <button class="btn btn-outline" data-close>Cancelar</button>
      <button class="btn btn-primary" data-primary id="ipApply">Salvar valor</button>
    </div>`);
  const input = $('#ipValue', sheet);
  const calc = () => {
    const raw = input.value.trim();
    if (!raw) return { ok: false, msg: '' };
    const v = parseMoney(raw);
    if (isNaN(v) || v < 0) return { ok: false, msg: 'Digite um valor válido.' };
    return { ok: true, v: round2(v) };
  };
  const update = () => {
    const r = calc();
    const hint = $('#ipHint', sheet);
    if (!r.ok) { hint.innerHTML = r.msg ? '<span class="neg">' + r.msg + '</span>' : ''; return; }
    const d = cartDiscounts[key];
    const disc = d ? Math.min(r.v, d.type === 'pct' ? r.v * d.value / 100 : d.value) : 0;
    const net = round2(r.v - disc);
    const parts = [];
    if (Math.abs(r.v - base) > 0.004) parts.push((r.v < base ? 'Sai ' + fmt(base - r.v) + ' mais barato' : 'Sai ' + fmt(r.v - base) + ' mais caro') + ' que o normal' + (form ? ' em cada ' + esc(form.name.toLowerCase()) : '') + '.');
    else parts.push('É o valor normal.');
    if (disc > 0) parts.push('O desconto de ' + fmt(disc) + ' continua: fica ' + fmt(net) + (form ? ' cada' : ' a unidade') + '.');
    if (qty > 1) parts.push('Com ' + qty + ' no carrinho: <b>' + fmt(round2(net * qty)) + '</b>.');
    if (r.v === 0) parts.push('<span class="neg">Valor zero: sai de graça.</span>');
    hint.innerHTML = parts.join(' ');
  };
  input.addEventListener('input', update);
  $('#ipApply', sheet).addEventListener('click', () => {
    const r = calc();
    if (!r.ok) { toast(r.msg || 'Digite o valor.', 'error'); input.focus(); return; }
    if (Math.abs(r.v - base) > 0.004) cartCustomPrices[key] = r.v; else delete cartCustomPrices[key];
    closeModal();
    renderVenda();
  });
  const rs = $('#ipReset', sheet);
  if (rs) rs.addEventListener('click', () => { delete cartCustomPrices[key]; closeModal(); renderVenda(); });
  update();
  focusLater(() => { input.focus(); input.select(); }, 50);
}

// Desconto no item: só em valor (R$), em cada unidade (ou em cada grade, fardo...) da linha
function openItemDiscount(key){
  if (!can('desconto')) { noPermission('dar desconto'); return; }
  const p = getProduct(lineProduct(key));
  if (!p) return;
  const price = linePrice(key);
  const qty = cart[key] || 0;
  const gross = lineGross(key);
  const form = lineForm(key);
  const each = form ? 'cada ' + form.name.toLowerCase() : 'cada unidade';
  const cur = cartDiscounts[key];
  const curValue = cur ? round2(cur.type === 'pct' ? price * cur.value / 100 : cur.value) : 0;
  const quick = [0.5, 1, 2, 5, 10].filter(v => v < price).slice(0, 4);
  const sheet = openModal(`
    <h3>Desconto no item</h3>
    <div class="sub"><b>${esc(p.name)}</b>${form ? ' — ' + esc(form.name) + ' ' + form.qty + ' un.' : ''} (${lineMode(key) === 'local' ? 'consumo no local' : 'retirada'}) — ${fmt(price)} ${form ? 'cada' : 'a unidade'}, ${qty} no carrinho.</div>
    <label class="field-label" for="idValue">Desconto em ${each} (R$)</label>
    <input type="text" inputmode="decimal" id="idValue" value="${curValue ? fmtInput(curValue) : ''}" placeholder="0,00" autocomplete="off">
    ${quick.length ? `<div class="chip-row quick-chips" id="idQuick">${quick.map(v => `<button class="chip" data-v="${v}">${fmt(v)}</button>`).join('')}</div>` : ''}
    <div class="hint" id="idHint"></div>
    <div class="modal-actions">
      ${cur ? '<button class="btn btn-danger-outline" id="idRemove">Tirar desconto</button><span class="spacer"></span>' : ''}
      <button class="btn btn-outline" data-close>Cancelar</button>
      <button class="btn btn-primary" data-primary id="idApply">Aplicar desconto</button>
    </div>`);
  const input = $('#idValue', sheet);
  const calc = () => {
    const raw = input.value.trim();
    if (!raw) return { ok: false, msg: '' };
    const v = parseMoney(raw);
    if (isNaN(v) || v <= 0) return { ok: false, msg: 'Digite um valor maior que zero.' };
    if (v > price) return { ok: false, msg: 'O desconto não pode passar do preço (' + fmt(price) + ').' };
    const d = round2(Math.min(gross, v * qty));
    return { ok: true, v, d, unitNet: round2(price - v) };
  };
  const update = () => {
    const r = calc();
    const hint = $('#idHint', sheet);
    if (r.ok) {
      hint.innerHTML = (form ? 'Cada ' + esc(form.name.toLowerCase()) : 'Cada unidade') + ' fica por <b>' + fmt(r.unitNet) + '</b> (era ' + fmt(price) + ').' +
        (qty > 1 ? ' Com ' + qty + ' no carrinho: ' + fmt(gross - r.d) + ', − ' + fmt(r.d) + '.' : '');
    } else hint.innerHTML = r.msg ? '<span class="neg">' + r.msg + '</span>' : '';
  };
  const qb = $('#idQuick', sheet);
  if (qb) qb.addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    input.value = fmtInput(Number(b.dataset.v)); update(); input.focus();
  });
  input.addEventListener('input', update);
  $('#idApply', sheet).addEventListener('click', () => {
    const r = calc();
    if (!r.ok) { toast(r.msg || 'Digite o desconto.', 'error'); input.focus(); return; }
    cartDiscounts[key] = { type: 'valor', value: r.v };
    closeModal();
    renderVenda();
  });
  const rm = $('#idRemove', sheet);
  if (rm) rm.addEventListener('click', () => { delete cartDiscounts[key]; closeModal(); renderVenda(); });
  update();
  focusLater(() => input, 50);
}

function cartDiscountValue(){
  const v = $('#cartDiscount').value.trim();
  return v ? parseMoney(v) : 0;
}

function renderEditState(){
  const s = editingSaleId ? getSale(editingSaleId) : null;
  $('#editBanner').style.display = editingSaleId ? 'flex' : 'none';
  if (editingSaleId) {
    $('#editBannerText').innerHTML = s
      ? 'Editando a venda <b>' + saleLabel(s) + '</b> de ' + fmtDate(s.date) + ' às ' + fmtTime(s.date) + (isActive(s) ? '' : ' <span class="neg">(cancelada)</span>')
      : '<span class="neg">A venda em edição não existe mais.</span>';
  }
  setText('cartTitle', editingSaleId ? 'Itens da venda' : 'Carrinho');
  if (!savingSale) setText('btnFinalizeSale', finalizeLabel());
  setText('cartEmpty', editingSaleId
    ? 'A venda ficou sem itens. Adicione produtos ou, para desfazer a venda inteira, use Cancelar venda nos detalhes dela.'
    : 'Clique em um produto para adicionar à venda.');
  if (currentScreen === 'venda') setText('screenTitle', editingSaleId ? 'Editar venda' : 'Nova venda');
}

function cartLineTotalHTML(k){ const gross = lineGross(k), disc = lineDiscount(k); return (disc ? '<s>' + fmt(gross) + '</s>' : '') + fmt(gross - disc); }
let restoringQtyFocus = false;
let cartRendering = false;   // o navegador dispara "change" no campo com foco quando a comanda é redesenhada: esse não conta
function renderCart(){
  // Se a comanda for redesenhada enquanto alguém digita uma quantidade (ex.: venda feita em outro aparelho), o campo continua com o que foi digitado
  const ae = document.activeElement;
  const typing = ae && ae.classList && ae.classList.contains('qty-input') && $('#cartList').contains(ae)
    ? { id: ae.dataset.id, value: ae.value, orig: ae.dataset.orig, s: ae.selectionStart, e: ae.selectionEnd } : null;
  renderEditState();
  Object.keys(cart).forEach(k => { if (!getProduct(lineProduct(k)) || cart[k] <= 0 || (lineFormId(k) && !lineForm(k))) delete cart[k]; });
  Object.keys(cartDiscounts).forEach(k => { if (!cart[k]) delete cartDiscounts[k]; });
  Object.keys(cartCustomPrices).forEach(k => { if (!cart[k] || !hasCustomPrice(k)) delete cartCustomPrices[k]; });
  const keys = Object.keys(cart);
  const has = keys.length > 0;
  $('#cartEmpty').style.display = has ? 'none' : 'block';
  $('#cartExtras').style.display = has ? 'block' : 'none';
  $('#btnClearCart').style.display = has ? '' : 'none';
  cartRendering = true;
  $('#cartList').innerHTML = keys.map(k => {
    const p = getProduct(lineProduct(k));
    const mode = lineMode(k);
    const gross = lineGross(k);
    const disc = lineDiscount(k);
    const d = cartDiscounts[k];
    const discBtn = d
      ? `<button class="disc-tag" data-act="disc" data-id="${k}" title="Alterar desconto">${cartDiscountTag(k)}</button>`
      : `<button class="link-btn ci-disc need-desconto" data-act="disc" data-id="${k}">＋ desconto</button>`;
    const form = lineForm(k);
    const each = form ? ' cada' : ' un.';
    // O valor é um botão: toque para editar. Alterado: mostra o normal riscado e fica destacado.
    const custom = hasCustomPrice(k);
    // com valor alterado, o botão mostra normal → alterado (o desconto aparece na etiqueta ao lado e no total)
    const priceTxt = d && !custom ? '<s>' + fmt(linePrice(k)) + '</s> ' + fmt(unitNet(k)) + each : fmt(linePrice(k)) + each;
    const unitTxt = (form ? '<span class="ci-form">' + esc(form.name) + ' ' + form.qty + ' un.</span> · ' : '') +
      `<button class="ci-price${custom ? ' is-custom' : ''}" data-act="price" data-id="${k}" title="Editar o valor nesta venda">` +
      (custom ? '<s>' + fmt(basePrice(k)) + '</s> ' : '') + priceTxt + ' <span class="ci-price-ic" aria-hidden="true">✎</span></button>';
    const lineName = esc(p.name) + (form ? ' (' + esc(form.name) + ')' : '');
    const modeBtns = `<div class="ci-mode" role="group" aria-label="Consumo de ${esc(p.name)}">
          <button data-act="mode" data-id="${k}" data-mode="retirada" class="${mode === 'retirada' ? 'active' : ''}">Retirada</button>
          <button data-act="mode" data-id="${k}" data-mode="local" class="${mode === 'local' ? 'active' : ''}">No local</button>
        </div>`;
    return `<div class="cart-item">
        <div class="ci-info">${productThumbHTML(p, 34, 'ci-thumb')}<div><div class="ci-name">${esc(p.name)}</div><div class="ci-meta">${unitTxt} ${discBtn}</div></div></div>
        <div class="qty-ctrl">
          <button class="qty-btn" data-act="dec" data-id="${k}" aria-label="Diminuir">−</button>
          <input class="qty-input" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" value="${cart[k]}" data-id="${k}" aria-label="Quantidade de ${lineName}" title="Clique e digite a quantidade">
          <button class="qty-btn" data-act="inc" data-id="${k}" aria-label="Aumentar">+</button>
        </div>
        <div class="ci-total" data-total="${k}">${cartLineTotalHTML(k)}</div>
        <button class="icon-btn" data-act="rm" data-id="${k}" aria-label="Remover">✕</button>
        ${modeBtns}
      </div>`;
  }).join('');
  cartRendering = false;
  if (typing) {
    const inp = $$('#cartList .qty-input').find(i => i.dataset.id === typing.id);
    if (inp) {
      inp.value = typing.value;
      if (typing.orig != null) inp.dataset.orig = typing.orig;
      inp.dataset.sel = '1';
      restoringQtyFocus = true;
      inp.focus();
      restoringQtyFocus = false;
      try { inp.setSelectionRange(typing.s, typing.e); } catch (_) {}
    }
  }
  renderCustomerSelect();
  renderCartTotals();
  if (typeof updateMobileCartBar === 'function') updateMobileCartBar();
}

function renderCartTotals(){
  const sub = cartSubtotal();
  const itemDisc = cartItemsDiscount();
  const afterItems = round2(sub - itemDisc);
  const disc = cartDiscountValue();
  const discOk = !isNaN(disc) && disc >= 0 && disc <= afterItems;
  const total = round2(afterItems - (discOk ? disc : 0));
  setText('cartSubtotal', fmt(sub));
  $('#itemsDiscLine').style.display = itemDisc ? '' : 'none';
  setText('cartItemsDiscount', '− ' + fmt(itemDisc));
  setText('cartTotal', fmt(total));
  $('#discountError').style.display = discOk ? 'none' : 'block';
  $('#cartDiscount').classList.toggle('invalid', !discOk);

  const cashStr = $('#cashReceived').value.trim();
  const cash = parseMoney(cashStr);
  const el = $('#cashChange');
  if (!cashStr) { el.textContent = '—'; el.className = ''; }
  else if (isNaN(cash)) { el.textContent = 'Valor inválido'; el.className = 'neg'; }
  else if (cash < total) { el.textContent = 'Faltam ' + fmt(total - cash); el.className = 'neg'; }
  else { el.textContent = fmt(cash - total); el.className = 'pos'; }
}

function applySaleTypeUI(){
  if (currentUser && !currentUser.pendingProfile && ui.saleType === 'fiado' && !can('fiado')) ui.saleType = 'avista';   // sem permissão de fiado
  $$('#saleTypeSeg button').forEach(b => b.classList.toggle('active', b.dataset.type === ui.saleType));
  $$('#paymentSeg button').forEach(b => b.classList.toggle('active', b.dataset.pm === ui.pm));
  $$('#cardTypeSeg button').forEach(b => b.classList.toggle('active', b.dataset.ct === ui.cardType));
  const lock = editLockInfo();
  $$('#saleTypeSeg button').forEach(b => { b.disabled = !!lock; });
  $('#customerSearch').disabled = !!lock;
  $('#btnQuickCustomer').style.display = lock ? 'none' : '';
  const lockHint = $('#editLockHint');
  lockHint.style.display = lock ? '' : 'none';
  if (lock) lockHint.textContent = 'Esta venda fiado já recebeu ' + fmt(lock.paid) + ', então o tipo e o cliente não podem mudar. Itens, quantidades e descontos podem.';
  const fiado = ui.saleType === 'fiado';
  $('#paymentMethodWrap').style.display = fiado ? 'none' : 'block';
  // Cliente: obrigatório no fiado; na venda à vista, opcional (abre pelo link ou quando já tem nome)
  const showPick = fiado || ui.custOptional || !!(ui.custPick.id || ui.custPick.name);
  $('#customerPickWrap').style.display = showPick ? 'block' : 'none';
  $('#btnAddCustomerName').style.display = !fiado && !showPick ? '' : 'none';
  $('#customerLabel').textContent = fiado ? 'Cliente' : 'Nome do cliente (opcional)';
  syncCustomerPicker();
  $('#cardTypeSeg').style.display = (!fiado && ui.pm === 'cartao') ? 'flex' : 'none';
  $('#cashWrap').style.display = (!fiado && ui.pm === 'dinheiro') ? 'block' : 'none';
}

/* ---------- Cliente da venda ----------
   Digite o nome e escolha na lista (setas + Enter, ou toque). Não achou: dá para cadastrar ali mesmo.
   Fiado: o cliente precisa ser cadastrado. À vista: o nome é opcional ("＋ Colocar o nome do cliente") e,
   se não for de um cliente cadastrado, vai só o nome na venda, sem cadastrar. */
function renderCustomerSelect(){
  if (ui.selectCustomerId && getCustomer(ui.selectCustomerId)) {   // cliente acabado de cadastrar ou da venda em edição
    ui.custPick = { id: ui.selectCustomerId, name: '' };
    ui.selectCustomerId = null;
  }
  syncCustomerPicker();
  if (!$('#customerOptions').hidden) renderCustomerOptions();
}
function setCustomerPick(id, name){
  ui.custPick = { id: id || null, name: id ? '' : String(name || '').trim() };
  syncCustomerPicker();
  applySaleTypeUI();
}
function syncCustomerPicker(){
  const inp = $('#customerSearch');
  if (ui.custPick.id && !getCustomer(ui.custPick.id)) ui.custPick = { id: null, name: '' };   // cliente removido
  const c = ui.custPick.id ? getCustomer(ui.custPick.id) : null;
  $('#customerSelect').value = ui.custPick.id || '';
  if (document.activeElement !== inp) inp.value = c ? c.name : ui.custPick.name;
  inp.classList.toggle('is-picked', !!c);
  $('#customerClear').hidden = inp.disabled || !(ui.custPick.id || ui.custPick.name);
  updateCustomerHint();
}
function updateCustomerHint(){
  const fiado = ui.saleType === 'fiado';
  const { id, name } = ui.custPick;
  let h = '';
  if (id) {
    const d = customerDebt(id);
    h = d > 0 ? 'Este cliente já deve ' + fmt(d) + '.' : (fiado ? 'Sem fiado em aberto.' : 'Cliente cadastrado.');
  } else if (name) {
    h = fiado ? 'Escolha o cliente na lista ou cadastre “' + name + '”: o fiado precisa de cliente cadastrado.'
              : 'Só o nome vai na venda (não cadastra o cliente).';
  } else if (fiado) {
    h = state.customers.length ? 'Digite o nome para achar o cliente.' : 'Nenhum cliente cadastrado: digite o nome para cadastrar.';
  }
  setText('customerDebtHint', h);
}
let custActive = 0;   // opção destacada na lista (setas)
function customerMatches(text){
  const q = searchNorm(text), qd = String(text || '').replace(/\D/g, '');
  return state.customers
    .filter(c => !q || searchNorm(c.name).includes(q) || (qd.length >= 3 && String(c.phone || '').replace(/\D/g, '').includes(qd)))
    .sort((a, b) => (searchNorm(b.name).startsWith(q) - searchNorm(a.name).startsWith(q)) || byName(a, b));
}
function renderCustomerOptions(){
  const inp = $('#customerSearch'), box = $('#customerOptions');
  const text = inp.value.trim();
  const fiado = ui.saleType === 'fiado';
  const list = customerMatches(text).slice(0, 8);
  const exact = text && state.customers.some(c => searchNorm(c.name) === searchNorm(text));
  const opts = list.map(c => {
    const d = customerDebt(c.id);
    return { html: '<span class="co-name">' + esc(c.name) + '</span>' + (d > 0 ? '<span class="co-debt">deve ' + fmt(d) + '</span>' : (c.phone ? '<span class="muted">' + esc(c.phone) + '</span>' : '')), attr: 'data-cid="' + c.id + '"', cls: c.id === ui.custPick.id ? ' is-current' : '' };
  });
  if (text && !exact) {
    if (!fiado) opts.push({ html: 'Usar só o nome “' + esc(text) + '” nesta venda', attr: 'data-plain="1"', cls: ' plain' });
    opts.push({ html: '＋ Cadastrar “' + esc(text) + '” como cliente', attr: 'data-newcust="1"', cls: ' new' });
  }
  if (!opts.length) { box.innerHTML = '<div class="co-empty">Nenhum cliente cadastrado ainda. Digite o nome para cadastrar.</div>'; }
  else {
    custActive = Math.min(Math.max(custActive, 0), opts.length - 1);
    box.innerHTML = opts.map((o, i) => `<div class="cust-opt${o.cls}${i === custActive ? ' active' : ''}" role="option" id="custOpt${i}" aria-selected="${i === custActive}" ${o.attr}>${o.html}</div>`).join('');
  }
  box.hidden = false;
  inp.setAttribute('aria-expanded', 'true');
  inp.setAttribute('aria-activedescendant', opts.length ? 'custOpt' + custActive : '');
}
function closeCustomerOptions(){
  $('#customerOptions').hidden = true;
  $('#customerSearch').setAttribute('aria-expanded', 'false');
}
async function chooseCustomerOption(opt){
  const inp = $('#customerSearch');
  const text = inp.value.trim();
  if (opt.dataset.cid) setCustomerPick(opt.dataset.cid);
  else if (opt.dataset.plain) setCustomerPick(null, text);
  else if (opt.dataset.newcust) {
    if (!requireDb() || !text) return;
    if (state.customers.some(c => searchNorm(c.name) === searchNorm(text))) { toast('Já existe um cliente com esse nome.', 'error'); return; }
    try {
      const ref = await withSave(() => db.collection('customers').add({ name: text, phone: '', createdAt: new Date().toISOString() }));
      // o cadastro chega na lista em seguida; até lá o campo segue com o nome, e renderCustomerSelect liga ao cliente
      ui.selectCustomerId = ref.id;
      ui.custPick = { id: null, name: text };
      toast('Cliente ' + text + ' cadastrado.');
      renderCustomerSelect();
    } catch (e) { toast(errMsg(e, 'Não foi possível salvar o cliente.'), 'error'); return; }
  }
  closeCustomerOptions();
  inp.blur();
  inp.value = ui.custPick.id ? customerName(ui.custPick.id) : ui.custPick.name;
  syncCustomerPicker();
  applySaleTypeUI();
}

function getPaymentInfo(){
  if (ui.pm === 'cartao') return ui.cardType === 'credito'
    ? { method: 'cartao_credito', label: 'Cartão crédito' }
    : { method: 'cartao_debito', label: 'Cartão débito' };
  if (ui.pm === 'pix') return { method: 'pix', label: 'Pix' };
  return { method: 'dinheiro', label: 'Dinheiro' };
}

// Valida o carrinho e monta os dados da venda (usado na venda nova e na edição)
function buildSaleDraft(){
  const ids = Object.keys(cart).filter(k => cart[k] > 0);   // chaves das linhas (produto + consumo)
  if (!ids.length) return null;
  const perProduct = {};
  for (const k of ids) {
    const pid = lineProduct(k);
    if (!getProduct(pid)) { delete cart[k]; renderVenda(); toast('Um produto do carrinho foi removido do cadastro. Confira o carrinho.', 'error'); return null; }
    perProduct[pid] = (perProduct[pid] || 0) + cart[k] * lineUnits(k);   // em unidades
  }
  for (const pid of Object.keys(perProduct)) {
    if (perProduct[pid] > availableStock(pid)) { toast('Estoque insuficiente de ' + getProduct(pid).name + ' (disponível: ' + availableStock(pid) + ').', 'error'); return null; }
  }

  const subtotal = cartSubtotal();
  const itemsDiscount = cartItemsDiscount();
  const generalDiscount = cartDiscountValue();
  if (isNaN(generalDiscount) || generalDiscount < 0 || generalDiscount > round2(subtotal - itemsDiscount)) {
    toast('Corrija o valor do desconto geral.', 'error'); $('#cartDiscount').focus(); return null;
  }
  const discount = round2(itemsDiscount + generalDiscount);   // total de descontos da venda
  const total = round2(subtotal - discount);

  let customerId = null, customerNameTxt = null, payment = null, cashReceived = null, change = null;
  if (ui.saleType === 'fiado') {
    customerId = ui.custPick.id;
    if (!customerId) {
      toast(ui.custPick.name ? 'Escolha “' + ui.custPick.name + '” na lista (ou cadastre) para vender fiado.' : 'Escolha o cliente da venda fiado.', 'error');
      $('#customerSearch').focus(); return null;
    }
  } else {
    customerId = ui.custPick.id || null;                          // opcional na venda à vista
    customerNameTxt = customerId ? null : (ui.custPick.name || null);   // ou só o nome digitado
    payment = getPaymentInfo();
    if (payment.method === 'dinheiro') {
      const cashStr = $('#cashReceived').value.trim();
      if (cashStr) {
        cashReceived = parseMoney(cashStr);
        if (isNaN(cashReceived) || cashReceived < total) { toast('O valor recebido em dinheiro é menor que o total.', 'error'); $('#cashReceived').focus(); return null; }
        change = round2(cashReceived - total);
      }
    }
  }

  const items = ids.map(k => {
    const pid = lineProduct(k);
    const p = getProduct(pid);
    const d = cartDiscounts[k];
    const form = lineForm(k);
    return {
      productId: pid, name: p.name, category: p.category || 'Outros', consumo: lineMode(k),
      formId: form ? form.id : null, formName: form ? form.name : null, formQty: form ? form.qty : 1,   // forma de venda (grade...)
      qty: cart[k], price: linePrice(k), cost: lineCost(k),
      priceEdited: hasCustomPrice(k) || null, listPrice: hasCustomPrice(k) ? basePrice(k) : null,   // valor alterado no carrinho
      discount: lineDiscount(k),
      discountPct: d && d.type === 'pct' ? d.value : null,
      discountUnit: d && d.type === 'valor' ? d.value : null
    };
  });
  return {
    type: ui.saleType, consumo: consumoOfItems(items), customerId, customerName: customerNameTxt, items, subtotal, discount, itemsDiscount, generalDiscount, total,
    paymentMethod: payment ? payment.method : null,
    paymentLabel: payment ? payment.label : null,
    cashReceived, change
  };
}

function finalizeLabel(){ return editingSaleId ? 'Salvar alterações' : 'Finalizar venda'; }

async function finalizeSale(){
  if (savingSale || !requireDb()) return;
  if (editingSaleId) return saveEditedSale();
  const draft = buildSaleDraft();
  if (!draft) return;
  const number = nextSaleNumber();
  const seller = sellerInfo();
  const sale = Object.assign({ number, date: new Date().toISOString(), sellerId: seller.id, sellerName: seller.name }, draft, {
    paid: draft.type === 'avista',
    paidAmount: draft.type === 'avista' ? draft.total : 0,
    status: 'ativa'
  });

  const btn = $('#btnFinalizeSale');
  savingSale = true;
  btn.disabled = true;
  btn.textContent = 'Salvando…';
  try {
    let saleId = null;
    await withSave(async () => {
      const ref = await db.collection('sales').add(sale);
      saleId = ref.id;
      for (const it of draft.items) {
        if (getProduct(it.productId)) await db.collection('products').doc(it.productId).update({ stock: db.increment(-itemUnits(it)) });
      }
    });
    const label = '#' + String(number).padStart(4, '0');
    toast('Venda ' + label + ' registrada: ' + fmt(draft.total) + (draft.change ? ' — troco ' + fmt(draft.change) : ''), 'ok',
      [{ label: 'Imprimir', onClick: () => printSale(saleId) }, { label: 'Compartilhar', onClick: () => shareSale(saleId) }]);
    resetSaleForm();
  } catch (e) {
    toast(errMsg(e, 'Não foi possível salvar a venda. Tente de novo.'), 'error');
  } finally {
    savingSale = false;
    btn.disabled = false;
    btn.textContent = finalizeLabel();
  }
}

/* =========================================================
   EDITAR VENDA JÁ REALIZADA
   ========================================================= */
// Venda fiado que já recebeu pagamento: o tipo e o cliente não podem mudar
function editLockInfo(){
  const s = editingSaleId ? getSale(editingSaleId) : null;
  if (!s || s.type !== 'fiado' || !((s.paidAmount || 0) > 0)) return null;
  return { paid: s.paidAmount, customerId: s.customerId };
}

async function startEditSale(id){
  if (!can('editarVendas')) { noPermission('editar vendas'); return; }
  const s = getSale(id);
  if (!s || !isActive(s)) { toast('Só dá para editar vendas que não foram canceladas.', 'error'); return; }
  const missing = (s.items || []).filter(it => !getProduct(it.productId));
  if (missing.length) {
    toast('Não dá para editar: ' + missing.map(i => i.name).join(', ') + ' foi removido do cadastro de produtos.', 'error');
    return;
  }
  if (editingSaleId && editingSaleId !== id) {
    const other = getSale(editingSaleId);
    const ok = await confirmDialog({ title: 'Trocar de venda?', message: 'Você estava editando a venda ' + (other ? saleLabel(other) : '') + '. As alterações não salvas serão descartadas.', okLabel: 'Editar esta venda' });
    if (!ok) return;
  } else if (!editingSaleId && Object.keys(cart).length) {
    const ok = await confirmDialog({ title: 'Descartar o carrinho?', message: 'Há uma venda nova em andamento no carrinho. Ela será descartada para você editar a venda ' + saleLabel(s) + '.', okLabel: 'Descartar e editar' });
    if (!ok) return;
  }

  editingSaleId = id;
  cart = {}; cartDiscounts = {}; cartCustomPrices = {}; cartPrices = {}; editOriginalQty = {}; cartFormInfo = {};
  (s.items || []).forEach(it => {
    const pid = it.productId;
    const fq = it.formQty > 1 ? it.formQty : 1;
    const k = lineKey(pid, itemConsumo(it, s), it.formId || '');
    cart[k] = (cart[k] || 0) + it.qty;
    editOriginalQty[pid] = (editOriginalQty[pid] || 0) + itemUnits(it);
    const p = getProduct(pid);
    const cost = typeof it.cost === 'number' ? it.cost : (p.costPrice || 0) * fq;
    cartPrices[k] = { price: it.priceEdited && typeof it.listPrice === 'number' ? it.listPrice : it.price, cost, unitCost: cost / fq };
    if (it.priceEdited) cartCustomPrices[k] = it.price;   // valor que tinha sido alterado à mão continua alterado
    if (it.formId) cartFormInfo[k] = { id: it.formId, name: it.formName, qty: fq, price: it.price, priceLocal: null };
    // desconto do item sempre em valor por unidade (vendas antigas com % viram o valor equivalente)
    if (it.discountUnit) cartDiscounts[k] = { type: 'valor', value: it.discountUnit };
    else if (it.discount) cartDiscounts[k] = { type: 'valor', value: round2(it.discount / it.qty) };
  });
  const general = saleGeneralDiscount(s);
  $('#cartDiscount').value = general > 0 ? fmtInput(general) : '';
  $('#cashReceived').value = typeof s.cashReceived === 'number' ? fmtInput(s.cashReceived) : '';
  ui.saleType = s.type === 'fiado' ? 'fiado' : 'avista';
  lastLineMode = {};
  const m = s.paymentMethod || 'dinheiro';
  if (m === 'cartao_debito' || m === 'cartao_credito') { ui.pm = 'cartao'; ui.cardType = m === 'cartao_credito' ? 'credito' : 'debito'; }
  else { ui.pm = m === 'pix' ? 'pix' : 'dinheiro'; ui.cardType = 'debito'; }
  ui.selectCustomerId = s.customerId || null;
  ui.custPick = { id: s.customerId || null, name: s.customerId ? '' : (s.customerName || '') };
  ui.custOptional = !!(s.customerId || s.customerName);
  ui.vendaSearch = ''; $('#vendaSearch').value = '';
  closeModal();
  applySaleTypeUI();
  goTo('venda');
  toast('Editando a venda ' + saleLabel(s) + '. Altere o que precisar e clique em Salvar alterações.');
}

async function saveEditedSale(){
  const s = getSale(editingSaleId);
  if (!s || !isActive(s)) {
    toast('Esta venda não existe mais ou foi cancelada. A edição foi encerrada.', 'error');
    resetSaleForm();
    return;
  }
  const draft = buildSaleDraft();
  if (!draft) return;

  const lock = editLockInfo();
  if (lock) {
    if (draft.type !== 'fiado' || draft.customerId !== lock.customerId) { toast('Esta venda já recebeu ' + fmt(lock.paid) + ': o tipo e o cliente não podem mudar.', 'error'); return; }
    if (draft.total < lock.paid - 0.004) { toast('Esta venda já recebeu ' + fmt(lock.paid) + '. O novo total não pode ser menor que isso.', 'error'); return; }
  }

  const now = new Date().toISOString();
  const paidBefore = s.type === 'fiado' ? (s.paidAmount || 0) : 0;
  const patch = Object.assign({}, draft, {
    paid: draft.type === 'avista' ? true : paidBefore >= draft.total - 0.004,
    paidAmount: draft.type === 'avista' ? draft.total : paidBefore,
    editedAt: now,
    edits: (s.edits || []).concat([{ at: now, by: sellerInfo().name, totalAntes: s.total, itensAntes: itemsSummary(s), formaAntes: methodLabel(s), consumoAntes: CONSUMO_LABELS[saleConsumo(s)] }])
  });
  if (draft.type === 'fiado' && patch.paid && !s.paid) patch.paidDate = now;

  // Estoque: devolve o que era da venda e retira o que ficou
  const deltas = {};
  (s.items || []).forEach(it => { deltas[it.productId] = (deltas[it.productId] || 0) + itemUnits(it); });   // em unidades
  draft.items.forEach(it => { deltas[it.productId] = (deltas[it.productId] || 0) - itemUnits(it); });

  const btn = $('#btnFinalizeSale');
  savingSale = true;
  btn.disabled = true;
  btn.textContent = 'Salvando…';
  try {
    await withSave(async () => {
      await db.collection('sales').doc(s.id).update(patch);
      for (const pid of Object.keys(deltas)) {
        if (deltas[pid] !== 0 && getProduct(pid)) await db.collection('products').doc(pid).update({ stock: db.increment(deltas[pid]) });
      }
    });
    const id = s.id;
    toast('Venda ' + saleLabel(s) + ' atualizada: ' + fmt(s.total) + ' → ' + fmt(draft.total) + '.', 'ok',
      { label: 'Ver venda', onClick: () => openSaleDetails(id) });
    resetSaleForm();
    goTo('vendas');
  } catch (e) {
    toast(errMsg(e, 'Não foi possível salvar as alterações. Tente de novo.'), 'error');
  } finally {
    savingSale = false;
    btn.disabled = false;
    btn.textContent = finalizeLabel();
  }
}

function resetSaleForm(){
  cart = {};
  cartDiscounts = {};
  cartCustomPrices = {};
  editingSaleId = null;
  cartPrices = {};
  editOriginalQty = {};
  cartFormInfo = {};
  ui.selectCustomerId = null;
  ui.custPick = { id: null, name: '' };
  ui.custOptional = false;
  $('#cartDiscount').value = '';
  $('#cashReceived').value = '';
  $('#customerSelect').value = '';
  $('#customerSearch').value = '';
  closeCustomerOptions();
  ui.saleType = 'avista'; ui.pm = 'dinheiro'; ui.cardType = 'debito';
  lastLineMode = {};
  ui.vendaSearch = ''; $('#vendaSearch').value = '';
  applySaleTypeUI();
  renderVenda();
  if (canAutoFocus()) $('#vendaSearch').focus();
}

function openQuickCustomer(){
  const sheet = openModal(`
    <h3>Novo cliente</h3>
    <div class="sub">O cliente fica salvo para as próximas vendas.</div>
    <label class="field-label" for="qcName">Nome</label>
    <input type="text" id="qcName" placeholder="Ex: João da Padaria" autocomplete="off" value="${esc(ui.custPick.id ? '' : ui.custPick.name)}">
    <label class="field-label" for="qcPhone">Telefone (opcional)</label>
    <input type="tel" id="qcPhone" placeholder="(00) 00000-0000" autocomplete="off">
    <div class="modal-actions">
      <button class="btn btn-outline" data-close>Cancelar</button>
      <button class="btn btn-primary" data-primary id="qcSave">Salvar cliente</button>
    </div>`);
  $('#qcSave', sheet).addEventListener('click', async () => {
    if (!requireDb()) return;
    const name = $('#qcName', sheet).value.trim();
    const phone = $('#qcPhone', sheet).value.trim();
    if (!name) { toast('Digite o nome do cliente.', 'error'); return; }
    if (state.customers.some(c => c.name.trim().toLowerCase() === name.toLowerCase())) { toast('Já existe um cliente com esse nome.', 'error'); return; }
    try {
      const ref = await withSave(() => db.collection('customers').add({ name, phone, createdAt: new Date().toISOString() }));
      ui.selectCustomerId = ref.id;
      closeModal();
      toast('Cliente ' + name + ' cadastrado.');
      renderCustomerSelect();
    } catch (e) { toast(errMsg(e, 'Não foi possível salvar o cliente.'), 'error'); }
  });
}

/* ---------- Eventos da tela ---------- */
$('#vendaSearch').addEventListener('input', e => { ui.vendaSearch = e.target.value; renderVenda(); });
$('#vendaSearch').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    const first = vendaFilteredProducts().find(p => !isOut(p));
    if (!first) { toast('Nenhum produto disponível para essa busca.', 'error'); return; }
    // Buscou pela forma de venda ("grade", "brahma fardo"): entra 1 dessa forma. Senão, 1 unidade.
    const fid = (vendaHits[first.id] || [])[0] || '';
    if (addToCart(first.id, null, fid)) { ui.vendaSearch = ''; e.target.value = ''; renderVenda(); }
  } else if (e.key === 'Escape') { ui.vendaSearch = ''; e.target.value = ''; renderVenda(); }
});
$('#pickProducts').addEventListener('click', e => {
  if (e.target.closest('button:disabled, .is-out')) return;
  const b = e.target.closest('[data-add]');
  if (b && !b.disabled) addToCart(b.dataset.add, null, b.dataset.form || '');
});
$('#cartList').addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.dataset.id;
  if (b.dataset.act === 'inc') { addToCart(lineProduct(id), lineMode(id), lineFormId(id)); return; }
  if (b.dataset.act === 'mode') { setLineMode(id, b.dataset.mode); renderVenda(); return; }
  if (b.dataset.act === 'disc') { openItemDiscount(id); return; }
  if (b.dataset.act === 'price') { openItemPrice(id); return; }
  if (b.dataset.act === 'dec') cart[id] = Math.max(0, (cart[id] || 0) - 1);
  if (b.dataset.act === 'rm') { delete cart[id]; delete cartDiscounts[id]; }
  renderVenda();
});
/* ---------- Quantidade digitada na comanda ----------
   O número entre o − e o + é um campo: clique (ou toque) e digite. O total muda enquanto digita.
   Ao sair do campo ou apertar Enter, a quantidade é conferida com o estoque: acima do que dá, fica no máximo possível.
   0 tira o item da comanda; campo vazio volta para a quantidade de antes; Esc desfaz. */
function maxLineQty(k){
  const pid = lineProduct(k);
  const free = availableStock(pid) - (productQtyInCart(pid) - (cart[k] || 0) * lineUnits(k));
  return Math.max(0, Math.floor(free / lineUnits(k)));
}
function typedQty(inp){ const v = String(inp.value).replace(/\D/g, ''); return v === '' ? NaN : parseInt(v, 10); }
function selectQtyInput(inp){ try { inp.setSelectionRange(0, inp.value.length); } catch (_) { inp.select(); } }
$('#cartList').addEventListener('focusin', e => {
  const inp = e.target.closest('.qty-input');
  if (!inp || restoringQtyFocus) return;
  inp.dataset.orig = cart[inp.dataset.id] || '';
  selectQtyInput(inp);   // digitar já substitui o número
});
$('#cartList').addEventListener('click', e => {
  const inp = e.target.closest('.qty-input');
  if (inp && inp.dataset.sel !== '1') { inp.dataset.sel = '1'; selectQtyInput(inp); }   // o clique tira a seleção do focusin
});
$('#cartList').addEventListener('focusout', e => { const inp = e.target.closest('.qty-input'); if (inp) delete inp.dataset.sel; });
$('#cartList').addEventListener('input', e => {
  const inp = e.target.closest('.qty-input');
  if (!inp) return;
  const clean = inp.value.replace(/\D/g, '');
  if (clean !== inp.value) inp.value = clean;   // só números
  const k = inp.dataset.id, n = typedQty(inp);
  if (!cart[k] || !(n >= 1) || n > maxLineQty(k)) return;   // vazio, zero ou acima do estoque: confere ao sair do campo
  cart[k] = n;
  const t = $$('#cartList [data-total]').find(el => el.dataset.total === k);
  if (t) t.innerHTML = cartLineTotalHTML(k);
  renderPickProducts();
  renderCartTotals();
  if (typeof updateMobileCartBar === 'function') updateMobileCartBar();
});
function commitQtyInput(inp){
  const k = inp.dataset.id;
  if (!cart[k]) return;
  let n = typedQty(inp);
  if (isNaN(n)) { inp.value = cart[k]; return; }   // apagou e saiu do campo: volta como estava
  if (n === 0) { delete cart[k]; delete cartDiscounts[k]; renderVenda(); return; }
  const max = maxLineQty(k);
  if (n > max) {
    const p = getProduct(lineProduct(k)), form = lineForm(k);
    toast(max > 0
      ? 'Estoque insuficiente: dá para no máximo ' + max + (form ? ' × ' + form.name.toLowerCase() + ' (' + form.qty + ' un.)' : ' un.') + ' de ' + p.name + '. A quantidade ficou em ' + max + '.'
      : p.name + ' está sem estoque.', 'error');
    n = max;
  }
  if (n === cart[k] && inp.value === String(n)) return;   // já estava certo (o total mudou enquanto digitava)
  cart[k] = n;
  inp.value = String(n);   // o campo mostra a quantidade conferida (e é ela que fica se o campo continuar com o foco)
  renderVenda();
}
$('#cartList').addEventListener('change', e => { const inp = e.target.closest('.qty-input'); if (inp && !cartRendering) commitQtyInput(inp); });
$('#cartList').addEventListener('keydown', e => {
  const inp = e.target.closest('.qty-input');
  if (!inp) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    commitQtyInput(inp);
    if (canAutoFocus()) $('#vendaSearch').focus(); else if (document.activeElement) document.activeElement.blur();
  } else if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation();
    const orig = parseInt(inp.dataset.orig, 10);
    if (cart[inp.dataset.id] && orig >= 1) cart[inp.dataset.id] = orig;
    inp.value = cart[inp.dataset.id] || '';
    inp.blur();
    renderVenda();
  }
});
$('#btnClearCart').addEventListener('click', () => { cart = {}; cartDiscounts = {}; cartCustomPrices = {}; lastLineMode = {}; renderVenda(); });
$('#btnCancelEdit').addEventListener('click', async () => {
  const ok = await confirmDialog({ title: 'Cancelar edição?', message: 'As alterações feitas nesta venda serão descartadas. A venda continua como estava.', okLabel: 'Descartar alterações' });
  if (!ok) return;
  const id = editingSaleId;
  resetSaleForm();
  goTo('vendas');
  if (id && getSale(id)) openSaleDetails(id);
});
$('#cartDiscount').addEventListener('input', () => { renderCartTotals(); updateMobileCartBar(); });
$('#cashReceived').addEventListener('input', renderCartTotals);
$('#saleTypeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ui.saleType = b.dataset.type; applySaleTypeUI(); });

$('#paymentSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ui.pm = b.dataset.pm; applySaleTypeUI(); });
$('#cardTypeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ui.cardType = b.dataset.ct; applySaleTypeUI(); });
$('#customerSelect').addEventListener('change', updateCustomerHint);
$('#btnQuickCustomer').addEventListener('click', openQuickCustomer);
$('#btnAddCustomerName').addEventListener('click', () => {
  ui.custOptional = true;
  applySaleTypeUI();
  $('#customerSearch').focus();
});
$('#customerSearch').addEventListener('focus', e => {
  custActive = 0;
  renderCustomerOptions();
  // celular: sobe o campo para a lista caber acima do teclado
  if (window.matchMedia('(max-width: 860px)').matches) setTimeout(() => {
    const r = e.target.getBoundingClientRect();
    if (r.top > 140) window.scrollBy({ top: r.top - 90, behavior: 'smooth' });
  }, 250);
});
$('#customerSearch').addEventListener('input', e => {
  // o que for digitado vale como nome; se for igual ao de um cliente cadastrado, já fica ligado a ele
  const text = e.target.value;
  const exact = state.customers.find(c => searchNorm(c.name) === searchNorm(text));
  ui.custPick = exact ? { id: exact.id, name: '' } : { id: null, name: text.trim() };
  custActive = 0;
  syncCustomerPicker();
  renderCustomerOptions();
});
$('#customerSearch').addEventListener('keydown', e => {
  const box = $('#customerOptions');
  const opts = $$('#customerOptions .cust-opt');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (box.hidden) { renderCustomerOptions(); return; }
    if (!opts.length) return;
    custActive = (custActive + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
    renderCustomerOptions();
    const a = $('#customerOptions .cust-opt.active'); if (a) a.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const a = !box.hidden && $('#customerOptions .cust-opt.active');
    if (a) chooseCustomerOption(a); else { closeCustomerOptions(); e.target.blur(); }
  } else if (e.key === 'Escape') {
    if (!box.hidden) { e.preventDefault(); e.stopPropagation(); closeCustomerOptions(); }
  } else if (e.key === 'Tab') {
    closeCustomerOptions();
  }
});
$('#customerSearch').addEventListener('blur', () => setTimeout(() => {
  if (document.activeElement === $('#customerSearch')) return;
  closeCustomerOptions();
  syncCustomerPicker();
}, 120));
// mousedown (e não click) para escolher antes de o campo perder o foco
$('#customerOptions').addEventListener('mousedown', e => {
  const opt = e.target.closest('.cust-opt');
  e.preventDefault();
  if (opt) chooseCustomerOption(opt);
});
$('#customerClear').addEventListener('click', () => {
  setCustomerPick(null, '');
  $('#customerSearch').value = '';
  $('#customerSearch').focus();
});
$('#btnFinalizeSale').addEventListener('click', finalizeSale);
