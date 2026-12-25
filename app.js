(() => {
  const byId = id => document.getElementById(id);
  const data = window.LOGISTICS_DATA;
  const form = byId('scenario'), customer = byId('customer'), product = byId('product');
  const quantity = byId('quantity'), status = byId('status'), results = byId('results');
  const number = new Intl.NumberFormat('ru-RU', {minimumFractionDigits:2,maximumFractionDigits:2});
  let current;

  function option(value, label) {
    const node = document.createElement('option');
    node.value = value;
    node.textContent = label;
    return node;
  }
  function clearResults() {
    results.hidden = true;
    current = undefined;
    status.textContent = '';
  }
  function updateQuantity() {
    const row = data.customers[customer.value]?.[product.value];
    byId('volumes').replaceChildren(...(row?.volumes ?? []).map(q => option(q, q)));
    quantity.disabled = !row;
    quantity.value = row?.volumes[0] ?? '';
    clearResults();
  }
  function updateProducts() {
    const entries = Object.keys(data.customers[customer.value] ?? {});
    product.replaceChildren(option('', 'Выберите товар'),
      ...entries.map(id => option(id, `${data.products[id]} (${id})`)));
    product.disabled = !entries.length;
    updateQuantity();
  }
  function drawChart(history) {
    const svg = byId('chart');
    svg.replaceChildren();
    const left = 94, right = 738, top = 18, bottom = 175;
    const high = history[0], low = Math.min(...history);
    const y = value => high === low ? (bottom + top) / 2 : bottom - (bottom-top)*(value-low)/(high-low);
    const x = step => left + (right-left)*step/(history.length-1);
    function item(tag, attrs, content) {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.entries(attrs).forEach(([key,value]) => node.setAttribute(key,value));
      if (content) node.textContent = content;
      svg.appendChild(node);
    }
    const ticks = high === low ? [high] : Array.from({length:5}, (_,i) => low+(high-low)*i/4);
    for (const value of ticks) {
      item('line',{x1:left,x2:right,y1:y(value),y2:y(value),stroke:'#d6e1e5'});
      item('text',{x:left-8,y:y(value)+4,'text-anchor':'end',fill:'#526773','font-size':12},number.format(value));
    }
    item('polyline',{points:history.map((v,i) => `${x(i)},${y(v)}`).join(' '),
      stroke:'#086751','stroke-width':3,fill:'none'});
    item('text',{x:left,y:202,fill:'#526773','font-size':12},'0');
    item('text',{x:right,y:202,'text-anchor':'end',fill:'#526773','font-size':12},
      `Поколение ${history.length-1}`);
    svg.setAttribute('aria-label',`Затраты по поколениям: от ${number.format(high)} до ${number.format(low)} ден. ед.`);
  }
  function showRoutes() {
    if (!current) return;
    const {problem:{routes,initial}, result:{best}} = current;
    const activeOnly = byId('active-only').checked;
    const rows = routes.flatMap((r,i) => {
      if (activeOnly && best[i] === 0) return [];
      const tr = document.createElement('tr');
      const amounts = [r.purchase,r.storage,r.freight].map(rate => number.format(rate*best[i]));
      for (const value of [r.supplier,r.warehouse,r.carrier,initial[i],best[i],...amounts]) {
        tr.insertCell().textContent = value;
      }
      return [tr];
    });
    byId('route-rows').replaceChildren(...rows);
  }

  if (!data || !window.LogisticsOptimizer) {
    status.textContent = 'Не удалось загрузить данные приложения.';
    status.className = 'error';
    byId('submit').disabled = true;
    return;
  }
  customer.replaceChildren(option('', 'Выберите покупателя'),...Object.keys(data.customers).map(
    id => option(id, `CUST-${id.padStart(3,'0')}`)
  ));
  customer.addEventListener('change', updateProducts);
  product.addEventListener('change', updateQuantity);
  form.addEventListener('input', clearResults);
  byId('active-only').addEventListener('change', showRoutes);
  form.addEventListener('submit', event => {
    event.preventDefault();
    clearResults();
    status.textContent = 'Выполняется расчёт…';
    status.className = '';
    byId('submit').disabled = true;
    setTimeout(() => {
      try {
        const keys = [customer.value,product.value,quantity.valueAsNumber];
        const settings = Object.fromEntries([...new FormData(form)].map(([key,value]) => [key,Number(value)]));
        const problem = LogisticsOptimizer.prepare(data,...keys);
        const result = LogisticsOptimizer.optimize(problem,settings);
        current = {keys,settings,problem,result};
        const savings = result.initialCost - result.bestCost;
        const stats = [
          ['Начальный план, ден. ед.',number.format(result.initialCost)],
          ['Лучший план, ден. ед.',number.format(result.bestCost)],
          ['Снижение расчётных затрат',result.initialCost > 0
            ? `${number.format(100*savings/result.initialCost)} %` : '—'],
        ];
        byId('metrics').replaceChildren(...stats.map(([label,value]) => {
          const card = document.createElement('div');
          card.className = 'metric';
          const name = document.createElement('span'), figure = document.createElement('strong');
          name.textContent = label;
          figure.textContent = value;
          card.append(name,figure);
          return card;
        }));
        byId('route-count').textContent = `Рассмотрено маршрутов: ${problem.routes.length}. Снижение: ${number.format(savings)} ден. ед.`;
        showRoutes();
        drawChart(result.history);
        results.hidden = false;
        status.textContent = 'Расчёт завершён.';
      } catch (error) {
        status.textContent = error.message;
        status.className = 'error';
      } finally {
        byId('submit').disabled = false;
      }
    }, 25);
  });
  byId('download').addEventListener('click', () => {
    if (!current) return;
    const {keys,settings,problem:{routes,initial},result:{best,history,initialCost,bestCost}} = current;
    const round = n => n.toFixed(2).replace('.',',');
    const lines = [
      ['Покупатель','Товар','Объём'], keys,
      ['Начальные затраты','Лучшие затраты'],[round(initialCost),round(bestCost)],
      Object.keys(settings),Object.values(settings),[],
      ['Поставщик','Склад','Перевозчик','Строка закупки','Строка отгрузки','Было','Стало','Закупка','Хранение','Доставка'],
      ...routes.map((r,i) => [r.supplier,r.warehouse,r.carrier,r.purchaseLine,r.shipmentLine,initial[i],best[i],
        ...[r.purchase,r.storage,r.freight].map(rate => round(rate*best[i]))]),
      [],['Поколение','Лучшие затраты'],...history.map((cost,i) => [i,round(cost)]),
    ];
    const blob = new Blob(['\ufeff',lines.map(row => row.join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url;
    link.download = 'Результаты оптимизации.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  });
})();
