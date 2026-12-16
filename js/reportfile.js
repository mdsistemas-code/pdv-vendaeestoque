/* reportfile.js
   Baixar o relatório: resumido ou completo (detalhado), em PDF ou planilha (.xlsx),
   de um período pronto (hoje, 7 dias...), de um dia ou entre duas datas.
   O PDF e a planilha são montados aqui mesmo, sem bibliotecas de fora. */

/* =========================================================
   Período escolhido
   ========================================================= */
// sel = { kind: 'preset', key } | { kind: 'dia', day: 'AAAA-MM-DD' } | { kind: 'intervalo', from, to }
function resolveReportPeriod(sel){
  const lastDay = r => { const d = new Date(r.end); d.setDate(d.getDate() - 1); return d; };
  const span = r => fmtDate(r.start.toISOString()) + (dayKey(r.start) === dayKey(lastDay(r)) ? '' : ' a ' + fmtDate(lastDay(r).toISOString()));
  const slugOf = r => dayKey(r.start) + (dayKey(r.start) === dayKey(lastDay(r)) ? '' : '_a_' + dayKey(lastDay(r)));
  if (sel.kind === 'dia') {
    if (!sel.day) return { error: 'Escolha o dia.' };
    const r = { start: keyToDate(sel.day), end: keyToDate(sel.day) };
    r.end.setDate(r.end.getDate() + 1);
    const wd = r.start.toLocaleDateString('pt-BR', { weekday: 'long' });
    return { r, label: fmtDate(r.start.toISOString()) + ' (' + wd + ')', slug: slugOf(r) };
  }
  if (sel.kind === 'intervalo') {
    if (!sel.from || !sel.to) return { error: 'Escolha as duas datas.' };
    if (sel.from > sel.to) return { error: 'A data inicial é depois da final.' };
    const r = { start: keyToDate(sel.from), end: keyToDate(sel.to) };
    r.end.setDate(r.end.getDate() + 1);
    return { r, label: 'De ' + fmtDate(r.start.toISOString()) + ' a ' + fmtDate(lastDay(r).toISOString()), slug: slugOf(r) };
  }
  const name = (PERIODS.find(p => p[0] === sel.key) || ['', sel.key])[1];
  const r = periodRange(sel.key);
  if (!r) return { r: null, label: 'Todo o período', slug: 'tudo' };
  return { r, label: name + ' — ' + span(r), slug: slugOf(r) };
}

/* =========================================================
   Conteúdo do relatório (o mesmo para o PDF e a planilha)
   Tipos de coluna: t texto, m dinheiro, i inteiro, q quantidade, p porcentagem (0 a 1), d data, h hora
   ========================================================= */
function buildReportModel(sel, detailed){
  const per = resolveReportPeriod(sel);
  if (per.error) return { error: per.error };
  const r = per.r;
  const d = reportDataFor(r);
  const brand = brandInfo();
  const gastosList = paidExpensesIn(r).slice().sort((a, b) => a.date.localeCompare(b.date));
  const gastos = sumBy(gastosList, e => e.amount);
  const fiadoVendido = d.fs.filter(s => s.type === 'fiado');
  const nFiado = fiadoVendido.length;
  const kpis = [
    { label: 'Faturamento', v: d.fat, t: 'm', sub: d.fiadoRecebido > 0 ? 'Inclui ' + fmt(d.fiadoRecebido) + ' de fiado recebido' : '' },
    { label: 'Lucro bruto', v: round2(d.lucro), t: 'm', lucro: true },
    { label: 'Margem sobre vendas', v: d.fat > 0 ? d.lucro / d.fat : null, t: 'p', lucro: true },
    { label: 'Custo dos produtos', v: round2(d.fat - d.lucro), t: 'm', lucro: true },
    { label: 'Nº de vendas', v: d.fs.length, t: 'i', sub: nFiado ? 'Inclui ' + nFiado + ' no fiado' : '' },
    { label: 'Ticket médio', v: d.fs.length ? round2(sumBy(d.fs, s => s.total) / d.fs.length) : 0, t: 'm' },
    { label: 'Descontos dados', v: d.descontos, t: 'm' },
    { label: 'Gastos pagos', v: gastos, t: 'm' },
    { label: 'Lucro líquido', v: round2(d.lucro - gastos), t: 'm', lucro: true },
    { label: 'Vendido no fiado', v: sumBy(fiadoVendido, s => s.total), t: 'm', sub: 'Conta no faturamento ao receber' },
    { label: 'Fiado recebido', v: d.fiadoRecebido, t: 'm' },
    { label: 'Fiado em aberto (hoje)', v: totalFiadoAberto(), t: 'm' }
  ];
  const sections = [];

  // Formas de pagamento (faturamento do período)
  const meth = {};
  d.entries.forEach(e => {
    const m = meth[e.method] || (meth[e.method] = { n: 0, v: 0 });
    m.n++; m.v += e.total;
  });
  const methKeys = Object.keys(meth).sort((a, b) => meth[b].v - meth[a].v);
  sections.push({
    title: 'Formas de pagamento', sheet: 'Resumo',
    cols: [{ h: 'Forma', t: 't', w: 3, xw: 24 }, { h: 'Lançamentos', t: 'i', w: 1.3, xw: 13 }, { h: 'Valor', t: 'm', w: 1.6, xw: 15 }, { h: '% do faturamento', t: 'p', w: 1.5, xw: 16 }],
    rows: methKeys.map(k => [revenueMethodLabel(k), meth[k].n, round2(meth[k].v), d.fat > 0 ? meth[k].v / d.fat : null]),
    foot: methKeys.length ? ['Total', d.entries.length, d.fat, d.fat > 0 ? 1 : null] : null,
    note: 'Fiado recebido = vendas fiado pagas no período (entram no dia do pagamento).'
  });

  // Retirada e consumo no local
  const modeSum = k => ({ u: d.prods.reduce((a, p) => a + (p.modes[k] ? p.modes[k].qty : 0), 0), v: sumBy(d.prods, p => p.modes[k] ? p.modes[k].revenue : 0) });
  const ret = modeSum('retirada'), loc = modeSum('local'), mtot = round2(ret.v + loc.v);
  sections.push({
    title: 'Retirada e consumo no local', sheet: 'Resumo',
    cols: [{ h: 'Tipo', t: 't', w: 3, xw: 24 }, { h: 'Unidades', t: 'q', w: 1.3, xw: 13 }, { h: 'Faturamento', t: 'm', w: 1.6, xw: 15 }, { h: '% do total', t: 'p', w: 1.5, xw: 16 }],
    rows: (ret.v || loc.v || ret.u || loc.u) ? [['Retirada', ret.u, ret.v, mtot > 0 ? ret.v / mtot : null], ['Consumo no local', loc.u, loc.v, mtot > 0 ? loc.v / mtot : null]] : [],
    foot: (ret.v || loc.v) ? ['Total', ret.u + loc.u, mtot, mtot > 0 ? 1 : null] : null,
    note: 'Valores dos itens, antes do desconto geral da venda.'
  });

  // Por categoria
  const cats = {};
  d.prods.forEach(p => {
    const c = cats[p.category] || (cats[p.category] = { u: 0, v: 0, l: 0 });
    c.u += p.qty; c.v += p.revenue; c.l += p.profit;
  });
  const catTot = sumBy(Object.values(cats), c => c.v);
  sections.push({
    title: 'Por categoria', sheet: 'Resumo',
    cols: [{ h: 'Categoria', t: 't', w: 2.4, xw: 24 }, { h: 'Unidades', t: 'q', w: 1.1, xw: 13 }, { h: 'Faturamento', t: 'm', w: 1.4, xw: 15 }, { h: 'Lucro', t: 'm', w: 1.4, xw: 15, lucro: true }, { h: '% do total', t: 'p', w: 1.1, xw: 13 }],
    rows: Object.keys(cats).sort((a, b) => cats[b].v - cats[a].v).map(k => [k, cats[k].u, round2(cats[k].v), round2(cats[k].l), catTot > 0 ? cats[k].v / catTot : null])
  });

  // Por dia (ou por mês, em períodos longos)
  const first = r ? r.start : (state.sales.length ? new Date(Math.min(...state.sales.map(s => new Date(s.date).getTime()))) : new Date());
  const last = r ? new Date(r.end.getTime() - 1) : new Date();
  const byMonth = (last - first) / 86400000 > 62;
  const keyOf = dt => byMonth ? dayKey(dt).slice(0, 7) : dayKey(dt);
  const days = {};
  const day = k => days[k] || (days[k] = { vendas: 0, rec: 0, fat: 0, luc: 0, gas: 0 });
  d.entries.forEach(e => {
    const x = day(keyOf(new Date(e.date)));
    if (e.kind === 'venda') x.vendas++; else x.rec += e.total;
    x.fat += e.total; x.luc += e.profit;
  });
  d.fs.filter(s => s.type === 'fiado').forEach(s => { day(keyOf(new Date(s.date))).vendas++; });
  gastosList.forEach(g => { day(byMonth ? g.date.slice(0, 7) : g.date).gas += g.amount; });
  const dayKeys = Object.keys(days).sort();
  const monthName = k => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); };
  sections.push({
    title: byMonth ? 'Por mês' : 'Por dia', sheet: byMonth ? 'Por mês' : 'Por dia',
    cols: [{ h: byMonth ? 'Mês' : 'Dia', t: byMonth ? 't' : 'd', w: 1.5, xw: 16 }, { h: 'Vendas', t: 'i', w: 0.9, xw: 9 }, { h: 'Fiado recebido', t: 'm', w: 1.3, xw: 15 },
           { h: 'Faturamento', t: 'm', w: 1.3, xw: 15 }, { h: 'Lucro bruto', t: 'm', w: 1.3, xw: 15, lucro: true }, { h: 'Gastos pagos', t: 'm', w: 1.3, xw: 15 }, { h: 'Lucro líquido', t: 'm', w: 1.3, xw: 15, lucro: true }],
    rows: dayKeys.map(k => { const x = days[k]; return [byMonth ? monthName(k) : keyToDate(k).toISOString(), x.vendas, round2(x.rec), round2(x.fat), round2(x.luc), round2(x.gas), round2(x.luc - x.gas)]; }),
    foot: dayKeys.length > 1 ? ['Total', d.fs.length, d.fiadoRecebido, d.fat, round2(d.lucro), gastos, round2(d.lucro - gastos)] : null,
    note: 'Vendas = vendas feitas no dia (à vista e fiado). O faturamento conta o fiado quando ele é recebido.'
  });

  // Produtos: os 10 mais vendidos (resumido) ou todos (completo)
  const prods = detailed ? d.prods : d.prods.slice().sort((a, b) => b.qty - a.qty).slice(0, 10);
  const modeTxt = m => m ? formsShortText(m.forms) : '';
  const prodCols = [
    { h: 'Produto', t: 't', w: 2.3, xw: 28 },
    { h: 'Categoria', t: 't', w: 1.2, xw: 14, pdf: false },
    { h: 'Vendido como', t: 't', w: 2.2, xw: 26 },
    { h: 'Retirada (como)', t: 't', xw: 22, pdf: false },
    { h: 'Retirada (un.)', t: 'q', xw: 13, pdf: false },
    { h: 'Retirada', t: 'm', w: 1.15, xw: 14 },
    { h: 'No local (como)', t: 't', xw: 22, pdf: false },
    { h: 'No local (un.)', t: 'q', xw: 13, pdf: false },
    { h: 'No local', t: 'm', w: 1.15, xw: 14 },
    { h: 'Total (un.)', t: 'q', w: 0.8, xw: 11 },
    { h: 'Faturamento', t: 'm', w: 1.25, xw: 15 },
    { h: 'Lucro', t: 'm', w: 1.15, xw: 14, lucro: true },
    { h: 'Lucro %', t: 'p', w: 0.75, xw: 10, pdf: detailed, lucro: true }
  ];
  sections.push({
    title: detailed ? 'Desempenho por produto' : 'Os 10 produtos mais vendidos', sheet: 'Produtos', pageBreak: detailed,
    cols: prodCols,
    rows: prods.map(p => {
      const cost = p.revenue - p.profit;
      return [p.name, p.category, formsShortText(p.forms),
        modeTxt(p.modes.retirada), p.modes.retirada ? p.modes.retirada.qty : 0, p.modes.retirada ? p.modes.retirada.revenue : 0,
        modeTxt(p.modes.local), p.modes.local ? p.modes.local.qty : 0, p.modes.local ? p.modes.local.revenue : 0,
        p.qty, p.revenue, p.profit, cost > 0 ? p.profit / cost : null];
    }),
    foot: detailed && prods.length ? ['Total (antes do desconto geral)', '', '', '', ret.u, ret.v, '', loc.u, loc.v, ret.u + loc.u, sumBy(prods, p => p.revenue), sumBy(prods, p => p.profit), ''] : null,
    note: 'Lucro % = lucro sobre o custo. Retirada e No local mostram o faturamento de cada um.'
  });

  if (detailed) {
    // Vendas feitas no período
    const sales = d.fs.slice().sort((a, b) => new Date(a.date) - new Date(b.date));
    const situ = s => s.type !== 'fiado' ? 'Paga' : (s.paid ? 'Quitada' : ((s.paidAmount || 0) > 0 ? 'Em aberto (pago ' + fmt(s.paidAmount) + ')' : 'Em aberto'));
    sections.push({
      title: 'Vendas do período', sheet: 'Vendas', pageBreak: true,
      cols: [{ h: 'Nº', t: 't', w: 0.65, xw: 8 }, { h: 'Data', t: 'd', w: 0.95, xw: 11 }, { h: 'Hora', t: 'h', w: 0.55, xw: 7 },
             { h: 'Cliente', t: 't', w: 1.4, xw: 22 }, { h: 'Itens', t: 't', w: 3.1, xw: 50 }, { h: 'Consumo', t: 't', xw: 12, pdf: false },
             { h: 'Pagamento', t: 't', w: 1.15, xw: 16 }, { h: 'Desconto', t: 'm', xw: 12, pdf: false }, { h: 'Total', t: 'm', w: 1.05, xw: 13 },
             { h: 'Situação', t: 't', w: 1.15, xw: 22 }, { h: 'Atendido por', t: 't', xw: 16, pdf: false }],
      rows: sales.map(s => [saleLabel(s), s.date, s.date, saleCustomer(s) || 'Balcão', itemsSummary(s), CONSUMO_LABELS[saleConsumo(s)] || '',
        methodLabel(s), s.discount || 0, s.total, situ(s), s.sellerName || '']),
      foot: sales.length ? ['Total', '', '', plural(sales.length, 'venda', 'vendas'), '', '', '', sumBy(sales, s => s.discount || 0), sumBy(sales, s => s.total), '', ''] : null
    });
    // Itens vendidos, um por linha (só na planilha)
    const itemRows = [];
    sales.forEach(s => (s.items || []).forEach(it => {
      const net = itemNet(it), cost = round2(itemCost(it) * it.qty);
      itemRows.push([saleLabel(s), s.date, it.name, it.formName ? it.formName + ' (' + it.formQty + ' un.)' : 'Unidade',
        itemConsumo(it, s) === 'local' ? 'No local' : 'Retirada', it.qty, itemUnits(it), it.price, it.discount || 0, net, cost, round2(net - cost),
        it.priceEdited && typeof it.listPrice === 'number' ? it.listPrice : null]);
    }));
    sections.push({
      title: 'Itens vendidos', sheet: 'Itens vendidos', pdf: false,
      cols: [{ h: 'Venda', t: 't', xw: 8 }, { h: 'Data', t: 'd', xw: 11 }, { h: 'Produto', t: 't', xw: 28 }, { h: 'Forma de venda', t: 't', xw: 18 },
             { h: 'Consumo', t: 't', xw: 11 }, { h: 'Qtd', t: 'q', xw: 7 }, { h: 'Unidades', t: 'q', xw: 10 }, { h: 'Preço', t: 'm', xw: 12 },
             { h: 'Desconto', t: 'm', xw: 12 }, { h: 'Total', t: 'm', xw: 12 }, { h: 'Custo', t: 'm', xw: 12, lucro: true }, { h: 'Lucro', t: 'm', xw: 12, lucro: true },
             { h: 'Valor normal (se alterado)', t: 'm', xw: 16 }],
      rows: itemRows,
      note: 'Lucro dos itens antes do desconto geral da venda.'
    });
    // Recebimentos de fiado
    const pays = state.payments.filter(p => inRange(p.date, r)).sort((a, b) => new Date(a.date) - new Date(b.date));
    sections.push({
      title: 'Recebimentos de fiado', sheet: 'Recebimentos',
      cols: [{ h: 'Data', t: 'd', w: 1, xw: 11 }, { h: 'Hora', t: 'h', w: 0.6, xw: 7 }, { h: 'Cliente', t: 't', w: 2.6, xw: 28 }, { h: 'Forma', t: 't', w: 1.4, xw: 16 }, { h: 'Valor', t: 'm', w: 1.2, xw: 14 }],
      rows: pays.map(p => [p.date, p.date, customerName(p.customerId) || p.customerName || '', METHOD_LABELS[p.method] || p.label || '', p.amount]),
      foot: pays.length ? ['Total', '', plural(pays.length, 'recebimento', 'recebimentos'), '', sumBy(pays, p => p.amount)] : null
    });
    // Gastos pagos
    sections.push({
      title: 'Gastos pagos', sheet: 'Gastos',
      cols: [{ h: 'Data', t: 'd', w: 1, xw: 11 }, { h: 'Descrição', t: 't', w: 2.8, xw: 32 }, { h: 'Categoria', t: 't', w: 1.4, xw: 16 }, { h: 'Forma', t: 't', w: 1.2, xw: 15 }, { h: 'Valor', t: 'm', w: 1.1, xw: 13 }],
      rows: gastosList.map(g => [keyToDate(g.date).toISOString(), g.description || '', g.category || 'Outros', g.method ? (EXPENSE_METHODS[g.method] || g.method) : '', g.amount]),
      foot: gastosList.length ? ['Total', '', '', '', gastos] : null
    });
    // Fiado em aberto hoje, por cliente
    const owe = {};
    openFiadoSales().forEach(s => { const o = owe[s.customerId] || (owe[s.customerId] = { n: 0, v: 0, oldest: s.date }); o.n++; o.v += saleRemaining(s); if (s.date < o.oldest) o.oldest = s.date; });
    const oweKeys = Object.keys(owe).sort((a, b) => owe[b].v - owe[a].v);
    sections.push({
      title: 'Fiado em aberto (hoje)', sheet: 'Fiado em aberto',
      cols: [{ h: 'Cliente', t: 't', w: 2.8, xw: 30 }, { h: 'Compras em aberto', t: 'i', w: 1.3, xw: 17 }, { h: 'Compra mais antiga', t: 'd', w: 1.4, xw: 18 }, { h: 'Valor em aberto', t: 'm', w: 1.4, xw: 16 }],
      rows: oweKeys.map(k => [customerName(k), owe[k].n, owe[k].oldest, round2(owe[k].v)]),
      foot: oweKeys.length ? ['Total', sumBy(oweKeys, k => owe[k].n), '', totalFiadoAberto()] : null
    });
    // Canceladas
    const canc = state.sales.filter(s => !isActive(s) && inRange(s.date, r)).sort((a, b) => new Date(a.date) - new Date(b.date));
    sections.push({
      title: 'Vendas canceladas', sheet: 'Canceladas',
      cols: [{ h: 'Nº', t: 't', w: 0.7, xw: 8 }, { h: 'Data', t: 'd', w: 1, xw: 11 }, { h: 'Cliente', t: 't', w: 1.6, xw: 22 }, { h: 'Itens', t: 't', w: 3, xw: 50 }, { h: 'Total', t: 'm', w: 1.1, xw: 13 }, { h: 'Cancelada em', t: 'd', w: 1, xw: 13 }],
      rows: canc.map(s => [saleLabel(s), s.date, saleCustomer(s) || 'Balcão', itemsSummary(s), s.total, s.canceledAt || null]),
      foot: canc.length ? ['Total', '', plural(canc.length, 'venda', 'vendas'), '', sumBy(canc, s => s.total), ''] : null
    });
  }

  // Sem a permissão "Ver lucros e custos": tira os indicadores e as colunas de lucro e custo
  let kpiList = kpis;
  if (!can('lucro')) {
    kpiList = kpis.filter(k => !k.lucro);
    sections.forEach(sec => {
      const keep = sec.cols.map(c => !c.lucro);
      sec.cols = sec.cols.filter((c, i) => keep[i]);
      sec.rows = sec.rows.map(r => r.filter((v, i) => keep[i]));
      if (sec.foot) sec.foot = sec.foot.filter((v, i) => keep[i]);
      if (sec.note) sec.note = sec.note.replace(/Lucro % = lucro sobre o custo\. ?/, '').replace('Lucro dos itens antes do desconto geral da venda.', '');
    });
  }
  return {
    store: brand.name,
    title: detailed ? 'Relatório completo' : 'Relatório resumido',
    period: per.label,
    slug: per.slug,
    generated: 'Gerado em ' + fmtDate(new Date().toISOString()) + ' às ' + fmtTime(new Date().toISOString()) + (typeof sellerInfo === 'function' && sellerInfo().name ? ' por ' + sellerInfo().name : ''),
    note: can('lucro') ? 'Vendas fiado entram no faturamento e no lucro só quando são recebidas, na data do recebimento.' : 'Vendas fiado entram no faturamento só quando são recebidas, na data do recebimento.',
    kpis: kpiList, sections, detailed
  };
}

// Texto de uma célula (PDF e prévia)
const isDateLike = v => v instanceof Date || (typeof v === 'string' && !isNaN(Date.parse(v)) && /^\d{4}-/.test(v));
function reportCellText(v, t){
  if (v === '' || v === undefined) return '';
  if (v === null) return t === 'p' ? '—' : '';
  if ((t === 'd' || t === 'h') && !isDateLike(v)) return String(v);   // ex.: "Total" na coluna da data
  if (typeof v !== 'number' && t !== 't' && t !== 'd' && t !== 'h') return String(v);
  switch (t) {
    case 'm': return fmt(v);
    case 'i': return String(Math.round(v));
    case 'q': return fmtQty(v);
    case 'p': return Math.round(v * 100) + '%';
    case 'd': return fmtDate(v);
    case 'h': return fmtTime(v);
    default: return String(v);
  }
}

/* =========================================================
   PDF (A4, Helvetica, sem bibliotecas)
   ========================================================= */
// Largura de cada caractere (WinAnsi 32 a 255) nas fontes Helvetica e Helvetica-Bold, em milésimos do tamanho
const PDF_HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const PDF_HELV_B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
const PDF_WIN = { '€':128, '‚':130, 'ƒ':131, '„':132, '…':133, '†':134, '‡':135, 'ˆ':136, '‰':137, 'Š':138, '‹':139, 'Œ':140, 'Ž':142,
  '‘':145, '’':146, '“':147, '”':148, '•':149, '–':150, '—':151, '˜':152, '™':153, 'š':154, '›':155, 'œ':156, 'ž':158, 'Ÿ':159,
  '−':45, '＋':43, ' ':160, ' ':32, '→':45 };
// Texto → códigos WinAnsi (um caractere por byte)
function pdfCodes(s){
  const out = [];
  for (const ch of String(s)) {
    const c = ch.codePointAt(0);
    if (PDF_WIN[ch] !== undefined) out.push(PDF_WIN[ch]);
    else if (c >= 32 && c < 127) out.push(c);
    else if (c >= 160 && c <= 255) out.push(c);
    else if (c === 10 || c === 9) out.push(32);
    else if (c >= 0x2700 || c === 0x270E) continue;   // símbolos (✎ etc.) ficam de fora
    else out.push(63);   // ?
  }
  return out;
}
function pdfStr(s){ return pdfCodes(s).map(c => (c === 40 || c === 41 || c === 92 ? '\\' : '') + String.fromCharCode(c)).join(''); }
function pdfWidth(s, size, bold){
  const W = bold ? PDF_HELV_B : PDF_HELV;
  return pdfCodes(s).reduce((a, c) => a + (W[c - 32] || 556), 0) * size / 1000;
}
// Quebra o texto em linhas que caibam na largura
function pdfWrap(s, maxW, size, bold){
  const lines = [];
  String(s || '').split('\n').forEach(par => {
    let line = '';
    par.split(/\s+/).filter(Boolean).forEach(word => {
      const tryLine = line ? line + ' ' + word : word;
      if (pdfWidth(tryLine, size, bold) <= maxW) { line = tryLine; return; }
      if (line) lines.push(line);
      line = '';
      // palavra maior que a coluna: quebra no meio
      let w = word;
      while (pdfWidth(w, size, bold) > maxW && w.length > 1) {
        let k = w.length - 1;
        while (k > 1 && pdfWidth(w.slice(0, k), size, bold) > maxW) k--;
        lines.push(w.slice(0, k)); w = w.slice(k);
      }
      line = w;
    });
    lines.push(line);
  });
  return lines.length ? lines : [''];
}

function buildReportPDF(model){
  const PW = 595.28, PH = 841.89, M = 36, CW = PW - 2 * M, BOTTOM = M + 22;
  const C = { ink: '0.13 0.13 0.12', muted: '0.45 0.44 0.41', amber: '0.78 0.53 0.18', line: '0.86 0.84 0.80',
              head: '0.96 0.93 0.87', zebra: '0.985 0.975 0.96', red: '0.69 0.29 0.20', box: '0.975 0.965 0.945' };
  const pages = [];
  let ops = null, y = 0;
  const f = n => (Math.round(n * 100) / 100).toString();
  const text = (x, yy, s, size, bold, color) => ops.push('BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + (color || C.ink) + ' rg ' + f(x) + ' ' + f(yy) + ' Td (' + pdfStr(s) + ') Tj ET');
  const textR = (xr, yy, s, size, bold, color) => text(xr - pdfWidth(s, size, bold), yy, s, size, bold, color);
  const fillRect = (x, yy, w, h, color) => ops.push(color + ' rg ' + f(x) + ' ' + f(yy) + ' ' + f(w) + ' ' + f(h) + ' re f');
  const strokeRect = (x, yy, w, h, color) => ops.push(color + ' RG 0.6 w ' + f(x) + ' ' + f(yy) + ' ' + f(w) + ' ' + f(h) + ' re S');
  const hline = (x1, x2, yy, color, lw) => ops.push((color || C.line) + ' RG ' + (lw || 0.6) + ' w ' + f(x1) + ' ' + f(yy) + ' m ' + f(x2) + ' ' + f(yy) + ' l S');
  const newPage = () => {
    ops = []; pages.push(ops); y = PH - M;
    if (pages.length > 1) {   // cabeçalho curto nas páginas seguintes
      text(M, y - 8, model.store + ' — ' + model.title, 8.5, true, C.muted);
      textR(PW - M, y - 8, model.period, 8.5, false, C.muted);
      hline(M, PW - M, y - 13, C.line);
      y -= 26;
    }
  };
  const ensure = h => { if (y - h < BOTTOM) newPage(); };

  // Título
  newPage();
  text(M, y - 16, model.store, 18, true);
  textR(PW - M, y - 16, model.title, 12, true, C.amber);
  y -= 32;
  text(M, y - 10, 'Período: ' + model.period, 10.5, true);
  y -= 15;
  text(M, y - 9, model.generated, 8.5, false, C.muted);
  y -= 13;
  pdfWrap(model.note, CW, 8.5, false).forEach(l => { text(M, y - 9, l, 8.5, false, C.muted); y -= 11; });
  y -= 8;

  // Indicadores em caixas (4 por linha)
  const perRow = 4, gap = 8, bw = (CW - gap * (perRow - 1)) / perRow, bh = 50;
  model.kpis.forEach((k, i) => {
    const col = i % perRow;
    if (col === 0) { ensure(bh + gap); }
    const x = M + col * (bw + gap), top = y;
    fillRect(x, top - bh, bw, bh, C.box);
    strokeRect(x, top - bh, bw, bh, C.line);
    text(x + 8, top - 14, k.label, 7.8, false, C.muted);
    const val = reportCellText(k.v, k.t) || '—';
    text(x + 8, top - 31, val, 13, true, k.t === 'm' && k.v < 0 ? C.red : C.ink);
    if (k.sub) pdfWrap(k.sub, bw - 14, 6.8, false).slice(0, 1).forEach(l => text(x + 8, top - 43, l, 6.8, false, C.muted));
    if (col === perRow - 1 || i === model.kpis.length - 1) y -= bh + gap;
  });
  y -= 6;

  // Seções em tabela
  model.sections.filter(s => s.pdf !== false).forEach(sec => {
    const cols = sec.cols.map((c, i) => Object.assign({ i }, c)).filter(c => c.pdf !== false && c.w);
    const totalW = cols.reduce((a, c) => a + c.w, 0);
    cols.forEach(c => { c.width = CW * c.w / totalW; });
    let x = M; cols.forEach(c => { c.x = x; x += c.width; });
    const FS = 8.2, LH = 10.2, PAD = 4;
    const right = t => t === 'm' || t === 'i' || t === 'q' || t === 'p';   // números à direita
    const cellLines = (v, c, bold) => right(c.t) ? [reportCellText(v, c.t)] : pdfWrap(reportCellText(v, c.t), c.width - PAD * 2, FS, bold);
    const headLines = cols.map(c => pdfWrap(c.h, c.width - PAD * 2, 7.6, true));
    const headH = Math.max(...headLines.map(l => l.length)) * 9.4 + 7;
    const drawHead = () => {
      fillRect(M, y - headH, CW, headH, C.head);
      cols.forEach((c, j) => headLines[j].forEach((l, li) => {
        const yy = y - 10 - li * 9.4;
        if (right(c.t)) textR(c.x + c.width - PAD, yy, l, 7.6, true, C.ink); else text(c.x + PAD, yy, l, 7.6, true, C.ink);
      }));
      y -= headH;
    };
    const drawRow = (row, bold, zebra) => {
      const lines = cols.map(c => cellLines(row[c.i], c, bold));
      const h = Math.max(...lines.map(l => l.length)) * LH + 5;
      if (y - h < BOTTOM) { newPage(); text(M, y - 10, sec.title + ' (continuação)', 10, true); y -= 18; drawHead(); }
      if (zebra) fillRect(M, y - h, CW, h, C.zebra);
      if (bold) hline(M, PW - M, y, C.ink, 0.8);
      cols.forEach((c, j) => lines[j].forEach((l, li) => {
        const yy = y - 9.5 - li * LH;
        const v = row[c.i];
        const color = c.t === 'm' && typeof v === 'number' && v < -0.004 ? C.red : C.ink;
        if (right(c.t)) textR(c.x + c.width - PAD, yy, l, FS, bold, color); else text(c.x + PAD, yy, l, FS, bold, color);
      }));
      y -= h;
    };
    if (sec.pageBreak && y < PH * 0.45) newPage();
    ensure(24 + headH + LH * 2 + 10);
    y -= 6;
    fillRect(M, y - 13, 3, 13, C.amber);
    text(M + 9, y - 11, sec.title, 11.5, true);
    y -= 20;
    if (!sec.rows.length) {
      text(M, y - 9, 'Nada no período.', 8.5, false, C.muted);
      y -= 22;
      return;
    }
    drawHead();
    sec.rows.forEach((row, ri) => drawRow(row, false, ri % 2 === 1));
    if (sec.foot) drawRow(sec.foot, true, false);
    hline(M, PW - M, y, C.line);
    if (sec.note) { y -= 3; pdfWrap(sec.note, CW, 7.4, false).forEach(l => { ensure(10); text(M, y - 8, l, 7.4, false, C.muted); y -= 9.5; }); }
    y -= 12;
  });

  // Rodapé: página X de Y
  pages.forEach((p, i) => {
    ops = p;
    hline(M, PW - M, M + 10, C.line);
    text(M, M - 2, model.store + ' — ' + model.title + ' — ' + model.period, 7.4, false, C.muted);
    textR(PW - M, M - 2, 'Página ' + (i + 1) + ' de ' + pages.length, 7.4, false, C.muted);
  });

  // Montagem do arquivo
  const objs = [];
  const add = body => { objs.push(body); return objs.length; };
  const catalogId = add(null), pagesId = add(null);
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const now = new Date();
  const pdfDate = 'D:' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + pad2(now.getHours()) + pad2(now.getMinutes()) + pad2(now.getSeconds());
  const infoStr = s => pdfStr(String(s).replace(/[—–]/g, '-'));   // nas propriedades do arquivo o travessão vira hífen
  const info = add('<< /Title (' + infoStr(model.title + ' - ' + model.period) + ') /Author (' + infoStr(model.store) + ') /Producer (Sistema do deposito) /CreationDate (' + pdfDate + ') >>');
  const kids = pages.map(p => {
    const stream = p.join('\n');
    const content = add('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
    return add('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << /Font << /F1 ' + f1 + ' 0 R /F2 ' + f2 + ' 0 R >> >> /Contents ' + content + ' 0 R >>');
  });
  objs[catalogId - 1] = '<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>';
  objs[pagesId - 1] = '<< /Type /Pages /Kids [' + kids.map(k => k + ' 0 R').join(' ') + '] /Count ' + kids.length + ' >>';
  let out = '%PDF-1.4\n%âãÏÓ\n';
  const offsets = [];
  objs.forEach((body, i) => { offsets.push(out.length); out += (i + 1) + ' 0 obj\n' + body + '\nendobj\n'; });
  const xref = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + catalogId + ' 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xFF;
  return { bytes, pages: pages.length };
}

/* =========================================================
   Planilha .xlsx (abre no Excel, Google Planilhas, LibreOffice e WPS)
   ========================================================= */
function crc32(bytes){
  let t = crc32.t;
  if (!t) { t = crc32.t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
// Zip sem compressão (o .xlsx é um zip de arquivos XML)
function zipStore(files){
  const enc = new TextEncoder();
  const now = new Date();
  const dtime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const ddate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const chunks = [], central = [];
  let offset = 0;
  files.forEach(fl => {
    const name = enc.encode(fl.name), data = typeof fl.data === 'string' ? enc.encode(fl.data) : fl.data;
    const crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dtime, true); h.setUint16(12, ddate, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    chunks.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dtime, true); c.setUint16(14, ddate, true); c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + data.length;
  });
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
  const all = chunks.concat(central, [new Uint8Array(e.buffer)]);
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0; all.forEach(b => { out.set(b, p); p += b.length; });
  return out;
}
function xmlEsc(s){ return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
function colLetter(n){ let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
// Estilos: 0 normal, 1 negrito, 2 R$, 3 R$ negrito, 4 título, 5 inteiro, 6 %, 7 cabeçalho, 8 data, 9 observação, 10 inteiro negrito, 11 % negrito, 12 quantidade negrito
const XLSX_STYLE = { t: [0, 1], m: [2, 3], i: [5, 10], q: [0, 12], p: [6, 11], d: [8, 1], h: [0, 1] };
function excelSerial(iso){ const d = new Date(iso); return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000; }

function buildReportXLSX(model){
  const sheets = [];
  const sheetFor = name => { let s = sheets.find(x => x.name === name); if (!s) { s = { name, rows: [], widths: [], freeze: 0 }; sheets.push(s); } return s; };
  const cell = (v, t, bold) => {
    if (v === null || v === undefined || v === '') return null;
    if ((t === 'd' || t === 'h') && !isDateLike(v)) return { str: String(v), s: bold ? 1 : 0 };
    if (t === 'd') return { n: excelSerial(v), s: bold ? 1 : 8 };
    if (t === 'h') return { str: fmtTime(v), s: bold ? 1 : 0 };
    if (t === 't' || typeof v !== 'number') return { str: String(v), s: bold ? 1 : 0 };
    if (!isFinite(v)) return null;
    return { n: Math.round(v * 10000) / 10000, s: XLSX_STYLE[t][bold ? 1 : 0] };
  };
  const setWidths = (sh, ws) => ws.forEach((w, i) => { sh.widths[i] = Math.max(sh.widths[i] || 0, w); });
  const head = sh => {
    sh.rows.push([{ str: model.store + ' — ' + model.title, s: 4 }]);
    sh.rows.push([{ str: 'Período: ' + model.period, s: 1 }]);
    sh.rows.push([{ str: model.generated, s: 9 }]);
    sh.rows.push([]);
  };
  // Resumo: indicadores e as tabelas pequenas
  const res = sheetFor('Resumo');
  head(res);
  res.rows.push([{ str: model.note, s: 9 }]);
  res.rows.push([]);
  res.rows.push([{ str: 'Indicador', s: 7 }, { str: 'Valor', s: 7 }, { str: 'Observação', s: 7 }]);
  model.kpis.forEach(k => res.rows.push([{ str: k.label, s: 0 }, cell(k.v, k.t, false), k.sub ? { str: k.sub, s: 9 } : null]));
  setWidths(res, [30, 16, 16]);   // a observação passa por cima das colunas vazias ao lado
  res.rows.push([]);
  model.sections.forEach(sec => {
    const cols = sec.cols.map((c, i) => Object.assign({ i }, c)).filter(c => c.xlsx !== false);
    const sh = sheetFor(sec.sheet);
    if (sh !== res && !sh.rows.length) head(sh);
    sh.rows.push([{ str: sec.title, s: 4 }]);
    if (sec.note) sh.rows.push([{ str: sec.note, s: 9 }]);
    sh.rows.push(cols.map(c => ({ str: c.h, s: 7 })));
    if (sh !== res && !sh.freeze) sh.freeze = sh.rows.length;
    if (!sec.rows.length) sh.rows.push([{ str: 'Nada no período.', s: 9 }]);
    sec.rows.forEach(row => sh.rows.push(cols.map(c => cell(row[c.i], c.t, false))));
    if (sec.foot) sh.rows.push(cols.map(c => cell(sec.foot[c.i], c.t, true)));
    sh.rows.push([]);
    setWidths(sh, cols.map(c => c.xw || 12));
  });

  const sheetXML = sh => {
    const rows = sh.rows.map((r, ri) => {
      const cells = r.map((c, ci) => {
        if (!c) return '';
        const ref = colLetter(ci) + (ri + 1);
        if (c.str !== undefined) return '<c r="' + ref + '" t="inlineStr"' + (c.s ? ' s="' + c.s + '"' : '') + '><is><t xml:space="preserve">' + xmlEsc(c.str) + '</t></is></c>';
        return '<c r="' + ref + '"' + (c.s ? ' s="' + c.s + '"' : '') + '><v>' + c.n + '</v></c>';
      }).join('');
      return '<row r="' + (ri + 1) + '">' + cells + '</row>';
    }).join('');
    const pane = sh.freeze ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + sh.freeze + '" topLeftCell="A' + (sh.freeze + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                           : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
    const cols = sh.widths.length ? '<cols>' + sh.widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (w || 12) + '" customWidth="1"/>').join('') + '</cols>' : '';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + pane + '<sheetFormatPr defaultRowHeight="15"/>' + cols + '<sheetData>' + rows + '</sheetData><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/></worksheet>';
  };
  const safeName = (n, i) => (String(n).replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31) || 'Planilha' + (i + 1));
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00;[Red]-&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>'
    + '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF6B6B6B"/><name val="Calibri"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF5EDE0"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFC8872E"/></bottom><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="13">'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>'
    + '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
    + '<xf numFmtId="9" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      + sheets.map((s, i) => '<sheet name="' + xmlEsc(safeName(s.name, i)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('')
      + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: styles }
  ].concat(sheets.map((s, i) => ({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXML(s) })));
  return { bytes: zipStore(files), sheets: sheets.map(s => s.name) };
}

/* =========================================================
   Janela "Baixar relatório"
   ========================================================= */
const REPORT_DL_PERIODS = PERIODS.concat([['__dia', 'Um dia'], ['__intervalo', 'Entre datas']]);
function openReportDownload(){
  const today = dayKey(new Date());
  const monthStart = dayKey(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const st = ui.reportDl || (ui.reportDl = { period: ui.reportPeriod, day: today, from: monthStart, to: today, type: 'resumido', format: 'pdf' });
  if (!st.period) st.period = ui.reportPeriod;
  const sheet = openModal(`
    <h3>Baixar relatório</h3>
    <div class="sub">Escolha o período, se quer o relatório resumido ou completo, e o formato do arquivo.</div>
    <label class="field-label">Período</label>
    <div class="chip-row rd-chips" id="rdPeriods">${REPORT_DL_PERIODS.map(p => `<button class="chip" data-p="${p[0]}">${esc(p[1])}</button>`).join('')}</div>
    <div class="rd-dates" id="rdDay"><label class="field-label" for="rdDayInput">Dia</label><input type="date" id="rdDayInput" value="${st.day}" max="${today}"></div>
    <div class="rd-dates two" id="rdRange">
      <div><label class="field-label" for="rdFrom">De</label><input type="date" id="rdFrom" value="${st.from}" max="${today}"></div>
      <div><label class="field-label" for="rdTo">Até</label><input type="date" id="rdTo" value="${st.to}" max="${today}"></div>
    </div>
    <label class="field-label">Tipo</label>
    <div class="rd-types" id="rdType">
      <button class="rd-type" data-t="resumido"><b>Resumido</b><span>Totais, formas de pagamento, retirada e no local, categorias, dia a dia e os 10 produtos mais vendidos.</span></button>
      <button class="rd-type" data-t="completo"><b>Completo (detalhado)</b><span>Tudo do resumido, mais todos os produtos, cada venda com os itens, recebimentos de fiado, gastos, fiado em aberto e vendas canceladas.</span></button>
    </div>
    <label class="field-label">Formato</label>
    <div class="segmented" id="rdFormat">
      <button data-f="pdf">PDF</button>
      <button data-f="xlsx">Planilha (Excel)</button>
    </div>
    <div class="hint" id="rdHint"></div>
    <div class="modal-actions">
      <button class="btn btn-outline" data-close>Cancelar</button>
      <button class="btn btn-primary" data-primary id="rdGo">Baixar</button>
    </div>`);
  const sel = () => st.period === '__dia' ? { kind: 'dia', day: st.day } : st.period === '__intervalo' ? { kind: 'intervalo', from: st.from, to: st.to } : { kind: 'preset', key: st.period };
  const refresh = () => {
    $$('#rdPeriods .chip', sheet).forEach(b => b.classList.toggle('active', b.dataset.p === st.period));
    $('#rdDay', sheet).hidden = st.period !== '__dia';
    $('#rdRange', sheet).hidden = st.period !== '__intervalo';
    $$('#rdType .rd-type', sheet).forEach(b => { b.classList.toggle('active', b.dataset.t === st.type); b.setAttribute('aria-pressed', b.dataset.t === st.type); });
    $$('#rdFormat button', sheet).forEach(b => b.classList.toggle('active', b.dataset.f === st.format));
    const per = resolveReportPeriod(sel());
    const hint = $('#rdHint', sheet);
    if (per.error) { hint.innerHTML = '<span class="neg">' + esc(per.error) + '</span>'; return; }
    const d = reportDataFor(per.r);
    hint.innerHTML = '<b>' + esc(per.label) + '</b> — ' + plural(d.fs.length, 'venda', 'vendas') + ', faturamento ' + fmt(d.fat) + '.'
      + (st.format === 'xlsx' ? ' A planilha tem uma aba para cada parte' + (st.type === 'completo' ? ', inclusive os itens vendidos um por linha.' : '.') : ' O PDF abre no celular e no computador e pode ser impresso ou enviado.');
  };
  $('#rdPeriods', sheet).addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { st.period = b.dataset.p; refresh(); } });
  $('#rdType', sheet).addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { st.type = b.dataset.t; refresh(); } });
  $('#rdFormat', sheet).addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { st.format = b.dataset.f; refresh(); } });
  $('#rdDayInput', sheet).addEventListener('change', e => { st.day = e.target.value; refresh(); });
  $('#rdFrom', sheet).addEventListener('change', e => { st.from = e.target.value; refresh(); });
  $('#rdTo', sheet).addEventListener('change', e => { st.to = e.target.value; refresh(); });
  $('#rdGo', sheet).addEventListener('click', async () => {
    const model = buildReportModel(sel(), st.type === 'completo');
    if (model.error) { toast(model.error, 'error'); return; }
    const btn = $('#rdGo', sheet);
    btn.disabled = true; btn.textContent = 'Gerando…';
    try {
      const pdf = st.format === 'pdf';
      const file = pdf ? buildReportPDF(model) : buildReportXLSX(model);
      const name = 'relatorio-' + st.type + '-' + model.slug + (pdf ? '.pdf' : '.xlsx');
      const mime = pdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const ok = await downloadFile(name, new Blob([file.bytes], { type: mime }), mime);
      if (ok) { closeModal(); toast('Relatório baixado: ' + name + (pdf ? ' (' + plural(file.pages, 'página', 'páginas') + ')' : '') + '.'); }
      else { btn.disabled = false; btn.textContent = 'Baixar'; }
    } catch (e) {
      console.error(e);
      toast('Não foi possível gerar o relatório.', 'error');
      btn.disabled = false; btn.textContent = 'Baixar';
    }
  });
  refresh();
}
$('#btnDownloadReport').addEventListener('click', openReportDownload);
