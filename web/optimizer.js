/* Расчёт для одной пары покупатель–товар, как в настольном интерфейсе. */
(() => {
  function makeRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let n = Math.imul(state ^ (state >>> 15), state | 1);
      n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }

  function prepare(data, customer, product, quantity) {
    const observed = data.customers[customer]?.[product];
    if (!observed || !Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new Error('Выберите покупателя, товар и положительный целый объём.');
    }
    const purchases = [...data.purchases[product]].sort(
      (a, b) => Number(b[2] >= quantity) - Number(a[2] >= quantity)
    );
    const seen = new Set();
    const routes = [], initial = [], caps = [];
    let remaining = quantity;
    for (const [supplier, purchaseLine, capacity, purchase] of purchases) {
      if (seen.has(supplier)) continue;
      seen.add(supplier);
      const allocation = Math.min(remaining, capacity);
      remaining -= allocation;
      const supplierIndex = caps.push(capacity) - 1;
      for (const [index, [warehouse, carrier, shipmentLine, storage, freight]] of observed.outbound.entries()) {
        routes.push({supplier, supplierIndex, warehouse, carrier, purchaseLine, shipmentLine,
          purchase, storage, freight, rate: purchase + storage + freight});
        initial.push(index === 0 ? allocation : 0);
      }
    }
    if (remaining > 0) throw new Error('Объём превышает суммарный сценарный лимит поставщиков.');
    return {routes, initial, caps};
  }

  function optimize(problem, settings) {
    const {routes, initial, caps} = problem;
    const {seed, population, generations, patience, crossover, mutation} = settings;
    const random = makeRandom(seed);
    const pick = (n) => Math.floor(random() * n);
    const routeIds = routes.map((_, i) => i);

    function shuffle(list) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = pick(i + 1);
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    }

    function mutate(plan) {
      if (routes.length < 2) return;
      const used = caps.map(() => 0);
      for (let i = 0; i < plan.length; i++) used[routes[i].supplierIndex] += plan[i];
      for (const i of shuffle(routeIds.filter(index => plan[index] > 0))) {
        for (const j of shuffle(routeIds.filter(index => index !== i))) {
          const supplier = routes[j].supplierIndex;
          const spare = supplier === routes[i].supplierIndex ? plan[i] : caps[supplier] - used[supplier];
          const limit = Math.min(plan[i], spare);
          if (limit > 0) {
            const amount = 1 + pick(limit);
            plan[i] -= amount;
            plan[j] += amount;
            return;
          }
        }
      }
    }

    const cost = plan => plan.reduce((value, amount, i) => value + routes[i].rate * amount, 0);
    let pool = Array.from({length: population}, (_, i) => {
      const plan = initial.slice();
      if (i) mutate(plan);
      return plan;
    });
    let best = initial.slice();
    const initialCost = cost(initial);
    let bestCost = initialCost, idle = 0;
    const history = [initialCost];
    for (let generation = 1; generation <= generations; generation++) {
      const scores = pool.map(cost);
      const winner = scores.reduce((bestIndex, score, i) => score < scores[bestIndex] ? i : bestIndex, 0);
      if (scores[winner] < bestCost - 1e-9) {
        best = pool[winner];
        bestCost = scores[winner];
        idle = 0;
      } else {
        idle++;
      }
      history.push(bestCost);
      if (idle >= patience || generation === generations) break;
      const tournament = () => {
        let index = pick(population);
        for (let i = 0; i < 2; i++) {
          const other = pick(population);
          if (scores[other] < scores[index]) index = other;
        }
        return index;
      };
      const next = [best];
      while (next.length < population) {
        const first = tournament(), second = tournament();
        // Здесь один блок «покупатель — товар», поэтому наследуется один из двух планов.
        const parent = random() < crossover && random() < 0.5 ? second : first;
        const child = pool[parent].slice();
        if (random() < mutation) mutate(child);
        next.push(child);
      }
      pool = next;
    }
    return {best, initialCost, bestCost, history};
  }

  const api = {prepare, optimize, makeRandom};
  if (typeof module !== 'undefined') module.exports = api;
  else window.LogisticsOptimizer = api;
})();
