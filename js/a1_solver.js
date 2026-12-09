// =====================================================================
// solver.js - finds the cheapest list of trades (no screen code).
//
//   State   shares of each stock + cash      Goal    every stock in range
//   Action  buy/sell one lot (1, 10, 100)    Cost    same fee per trade
//
// Sections: 1 lot counting, 2 problem + heuristic h2, 3 diagnose,
//           4 BFS (comparison only), 5 A* (main algorithm), 6 solve().
// Terms: g = trades so far, h = estimate of trades left, A* picks the
// smallest f = g + h. Admissible = h never overestimates.
// All code is inside SolverCore() because the page copies it into a
// background worker.
// =====================================================================
function SolverCore(){
  const LOTS = [1, 10, 100];

  // ---- 1. Lot counting -----------------------------------------------
  // twoWayCost(d): fewest trades to change a holding by d shares when you
  // can buy and sell. Overshooting can be cheaper: 99 = buy 100, sell 1.
  // Tries q or q+1 lots of 100 (d = 100q + r), then the same with 10s.
  function tensCost(r){           // r = 0..100, using lots of 10 and 1
    const t = Math.floor(r / 10), u = r % 10;
    return Math.min(t + u, t + 1 + (10 - u));
  }
  function twoWayCost(d){
    d = Math.abs(d);
    const q = Math.floor(d / 100), r = d % 100;
    return Math.min(q + tensCost(r), q + 1 + tensCost(100 - r));
  }
  // sellOnlyCost(d): same for a sell-only stock: no overshoot possible,
  // so just use 100s, then 10s, then 1s.
  function sellOnlyCost(d){
    let t = Math.floor(d / 100); d %= 100;
    t += Math.floor(d / 10); d %= 10;
    return t + d;
  }

  // ---- 2. The search problem -----------------------------------------
  // Each stock: { symbol, priceCents, curQty, lo, hi, sellOnly }, where
  // lo..hi is the target range (lo = hi for an exact target). Money is in
  // cents to avoid rounding errors.
  //
  // States the search skips, and why the best plan is never lost:
  //  (1) Holdings already seen: the earlier route used fewer trades and
  //      has more cash (prices are fixed), so it is always at least as good.
  //  (2) Goal unreachable: a sell-only stock below target, or even the
  //      best case ends with negative cash (see viable()).
  //  (3) A* tie-break: can't end with more cash than the plan found.
  //  (4) Buying a stock with target 0 that you hold none of: deleting
  //      those trades gives a plan with fewer trades and more cash.
  // Rejected: "never buy 100+ past the target" (no proof it's safe),
  // "never trade a stock already on target" and "never buy a stock you're
  // selling off" (tests found counterexamples).
  function makeProblem(stocks, cash0, fee, prune){
    prune = prune || {};
    const n = stocks.length;
    const key = h => h.join(',');

    // Visited states are looked up by holdings only (rule (1)): with fixed
    // prices, cash depends only on holdings and the number of trades.

    function isGoal(h){
      for (let i = 0; i < n; i++) if (h[i] < stocks[i].lo || h[i] > stocks[i].hi) return false;
      return true;
    }

    // stockH(i, x): fewest trades stock i still needs when holding x
    // (cheapest amount within its target range). Results are cached.
    const memo = stocks.map(() => new Map());
    const BAND_SCAN_LIMIT = 4000;
    function stockH(i, x){
      const m = memo[i];
      let v = m.get(x);
      if (v !== undefined) return v;
      const s = stocks[i];
      if (x >= s.lo && x <= s.hi) v = 0;
      else if (s.sellOnly && x < s.lo) v = Infinity;            // can't buy it: impossible
      else if (s.hi - s.lo > BAND_SCAN_LIMIT) v = 1;             // huge range: 1 is still safe
      else {
        v = Infinity;
        for (let t = s.lo; t <= s.hi; t++){
          const c = s.sellOnly ? sellOnlyCost(x - t) : twoWayCost(t - x);
          if (c < v) v = c;
          if (v === 1) break;
        }
      }
      m.set(x, v);
      return v;
    }

    // HEURISTIC h2 (relaxed per-symbol minimum): sum of stockH over all
    // stocks, ignoring cash. Never overestimates, because ignoring rules
    // only makes the problem easier. One trade changes h2 by at most 1
    // (consistent), so A* never needs to revisit a finished state.
    function heuristic(h){
      let s = 0;
      for (let i = 0; i < n; i++){ s += stockH(i, h[i]); if (s === Infinity) return s; }
      return s;
    }

    // cashCeiling(): the most cash you could end with from here (sell to
    // the bottom of every range, pay the fewest fees).
    function cashCeiling(h, cash, hval){
      let c = cash;
      for (let i = 0; i < n; i++) c += stocks[i].priceCents * (h[i] - stocks[i].lo);
      return c - fee * hval;
    }

    // successors(): all legal states one trade away (buy or sell 1, 10 or
    // 100 of one stock; no buying sell-only stocks, no going negative).
    function successors(state){
      const out = [];
      const h = state.h, cash = state.cash;
      for (let i = 0; i < n; i++){
        const p = stocks[i].priceCents;
        const dead = prune.dead && stocks[i].hi === 0 && h[i] === 0;
        if (!stocks[i].sellOnly && !dead){
          for (const lot of LOTS){
            const nc = cash - p * lot - fee;
            if (nc < 0) break;                    // can't afford (larger lots cost more)
            const nh = h.slice(); nh[i] += lot;
            out.push({ h: nh, cash: nc, i, lot, side: 1 });
          }
        }
        for (const lot of LOTS){
          if (h[i] < lot) break;
          const nc = cash + p * lot - fee;
          if (nc < 0) continue;                   // fee exceeds the sale
          const nh = h.slice(); nh[i] -= lot;
          out.push({ h: nh, cash: nc, i, lot, side: -1 });
        }
      }
      return out;
    }

    // viable(): keep a state only if the goal is still reachable (rule
    // (2)). Also returns h2 so it isn't computed twice.
    function viable(h, cash){
      const hv = heuristic(h);
      if (hv === Infinity) return { ok: false, hv };
      return { ok: cashCeiling(h, cash, hv) >= 0, hv };
    }

    return {
      stocks, fee, key, isGoal, heuristic, successors, viable, cashCeiling,
      start: { h: stocks.map(s => s.curQty), cash: cash0 },
    };
  }

  // ---- 3. diagnose(): explain impossible goals before searching -------
  function diagnose(problem){
    const reasons = [];
    problem.stocks.forEach(s => {
      if (s.sellOnly && s.curQty < s.lo)
        reasons.push(`${s.symbol} is sell-only but the goal needs at least ${s.lo} shares and you hold ${s.curQty}.`);
    });
    if (reasons.length) return reasons;
    const { h, cash } = problem.start;
    const hv = problem.heuristic(h);
    let best = cash;
    problem.stocks.forEach(s => { best += s.priceCents * (s.curQty - s.lo); });
    best -= problem.fee * hv;
    if (best < 0)
      reasons.push(`Not enough money: even the cheapest goal portfolio plus at least ${hv} trade fee${hv === 1 ? '' : 's'} leaves you ${fmtCents(-best)} short.`);
    return reasons;
  }
  function fmtCents(c){ return '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  // ---- Helpers ---------------------------------------------------------
  // rebuild(): follow each state's parent back from the goal to list the
  // trades in order.
  function rebuild(parent, goalKey){
    const steps = [];
    let k = goalKey;
    while (parent.has(k)){
      const p = parent.get(k);
      if (p.from === null) break;
      steps.push({ i: p.i, lot: p.lot, side: p.side });
      k = p.from;
    }
    return steps.reverse();
  }
  // makeTrace(): optional record of the states a search looks at, for the
  // maps on the page (capped by traceCap).
  function makeTrace(problem, opts){
    if (!opts.traceCap) return null;
    return { n: problem.stocks.length, cap: opts.traceCap, count: 0, data: [] };
  }
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // ---- 4. Breadth-first search (comparison only) ----------------------
  // Tries all 1-trade plans, then all 2-trade plans, and so on, so the
  // first goal found uses the fewest trades. With tieBreak, it finishes
  // that level and keeps the goal with the most cash.
  function bfs(problem, opts){
    const t0 = now();
    const { limit, tieBreak, onProgress } = opts;
    const trace = makeTrace(problem, opts);
    const startKey = problem.key(problem.start.h);
    const parent = new Map([[startKey, { from: null }]]);
    let generated = 1, expansions = 0;

    if (problem.isGoal(problem.start.h))
      return { found: true, steps: [], finalCash: problem.start.cash, expansions, generated, timeMs: now() - t0, trace };

    let frontier = [problem.start];
    let depth = 0;
    while (frontier.length){
      depth++;
      const next = [];
      let bestGoal = null;
      for (const s of frontier){
        expansions++;
        if (expansions > limit) return { found: false, reason: 'limit', expansions, generated, timeMs: now() - t0, trace };
        if (onProgress && (expansions & 0x3fff) === 0) onProgress(expansions);
        if (trace && trace.count < trace.cap){ trace.data.push(...s.h, depth - 1); trace.count++; }
        const sk = problem.key(s.h);
        for (const c of problem.successors(s)){
          const ck = problem.key(c.h);
          if (parent.has(ck)) continue;
          if (!problem.viable(c.h, c.cash).ok) continue;
          parent.set(ck, { from: sk, i: c.i, lot: c.lot, side: c.side });
          generated++;
          // check for the goal when a state is created: saves a level
          if (problem.isGoal(c.h)){
            if (!bestGoal || c.cash > bestGoal.cash) bestGoal = { key: ck, cash: c.cash };
            if (!tieBreak) break;
            continue;
          }
          next.push(c);
        }
        if (bestGoal && !tieBreak) break;
      }
      if (bestGoal)
        return { found: true, steps: rebuild(parent, bestGoal.key), finalCash: bestGoal.cash, expansions, generated, timeMs: now() - t0, trace };
      frontier = next;
    }
    return { found: false, reason: 'exhausted', expansions, generated, timeMs: now() - t0, trace };
  }

  // ---- Priority queue for A*: smallest f first; ties go to smaller h,
  // then more cash.
  class Heap {
    constructor(){ this.a = []; }
    get size(){ return this.a.length; }
    less(x, y){ return x.f !== y.f ? x.f < y.f : x.hv !== y.hv ? x.hv < y.hv : x.cash > y.cash; }
    push(x){
      const a = this.a; a.push(x);
      let i = a.length - 1;
      while (i > 0){ const p = (i - 1) >> 1; if (!this.less(a[i], a[p])) break; [a[i], a[p]] = [a[p], a[i]]; i = p; }
    }
    peek(){ return this.a[0]; }
    pop(){
      const a = this.a, top = a[0], last = a.pop();
      if (a.length){
        a[0] = last; let i = 0;
        for (;;){
          const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < a.length && this.less(a[l], a[m])) m = l;
          if (r < a.length && this.less(a[r], a[m])) m = r;
          if (m === i) break;
          [a[i], a[m]] = [a[m], a[i]]; i = m;
        }
      }
      return top;
    }
  }

  // ---- 5. A* search with h2 (main algorithm) --------------------------
  // Always works on the state with the smallest f = g + h. Because h2
  // never overestimates, the first goal taken off the queue is optimal.
  // open = states to look at, closed = finished states, g = fewest
  // trades found to each state, parent = breadcrumbs for the plan.
  function astar(problem, opts){
    const t0 = now();
    const { limit, tieBreak, onProgress } = opts;
    const trace = makeTrace(problem, opts);
    const startKey = problem.key(problem.start.h);
    const parent = new Map([[startKey, { from: null }]]);
    const g = new Map([[startKey, 0]]);
    const closed = new Set();
    const open = new Heap();
    const h0 = problem.heuristic(problem.start.h);
    open.push({ f: h0, hv: h0, g: 0, ...problem.start });
    let expansions = 0, generated = 1;
    let best = null;                 // cheapest goal found so far

    while (open.size){
      const node = open.peek();
      // Stop when nothing left can match the plan found.
      if (best && (!tieBreak || node.f > best.g)) break;
      open.pop();
      const k = problem.key(node.h);
      if (closed.has(k) || node.g > g.get(k)) continue;
      // Tie-break (rule (3)): skip if this state can't end with more cash
      // than the plan already found.
      if (best && problem.cashCeiling(node.h, node.cash, best.g - node.g) <= best.cash) continue;
      closed.add(k);
      expansions++;
      if (expansions > limit) return { found: false, reason: 'limit', expansions, generated, timeMs: now() - t0, trace };
      if (onProgress && (expansions & 0x3fff) === 0) onProgress(expansions);
      if (trace && trace.count < trace.cap){ trace.data.push(...node.h, node.g); trace.count++; }

      if (problem.isGoal(node.h)){
        if (!best || node.cash > best.cash) best = { key: k, g: node.g, cash: node.cash };
        continue;
      }
      for (const c of problem.successors(node)){
        const ck = problem.key(c.h);
        const ng = node.g + 1;
        if (closed.has(ck) || ng >= (g.get(ck) ?? Infinity)) continue;
        const v = problem.viable(c.h, c.cash);
        if (!v.ok) continue;
        g.set(ck, ng);
        parent.set(ck, { from: k, i: c.i, lot: c.lot, side: c.side });
        generated++;
        open.push({ f: ng + v.hv, hv: v.hv, g: ng, h: c.h, cash: c.cash });
      }
    }
    if (best)
      return { found: true, steps: rebuild(parent, best.key), finalCash: best.cash, expansions, generated, timeMs: now() - t0, trace };
    return { found: false, reason: 'exhausted', expansions, generated, timeMs: now() - t0, trace };
  }

  // ---- 6. solve(): called by the page and the tests -------------------
  // job = { stocks, cashCents, feeCents, algorithms: [{id:'astar'|'bfs'}],
  //         limit, tieBreak, prune }
  // Returns reasons the goal is impossible (if any), h2's first estimate,
  // and per algorithm: the trades, states looked at, and time.
  function solve(job, onProgress){
    const problem = makeProblem(job.stocks, job.cashCents, job.feeCents, job.prune);
    const h0 = problem.heuristic(problem.start.h);
    const infeasible = diagnose(problem);
    if (infeasible.length) return { infeasible, h0, results: [] };
    const results = [];
    for (const alg of job.algorithms){
      const opts = {
        limit: job.limit, tieBreak: job.tieBreak, traceCap: job.traceCap || 0,
        onProgress: onProgress ? n => onProgress(alg.id, n) : null,
      };
      const r = alg.id === 'bfs' ? bfs(problem, opts) : astar(problem, opts);
      results.push({ id: alg.id, ...r });
    }
    return { infeasible: [], h0, results };
  }

  return { solve, twoWayCost, sellOnlyCost, makeProblem, bfs, astar };
}

// Runs the search in a background worker so the page stays responsive.
function workerMain(){
  const core = SolverCore();
  self.onmessage = e => {
    try {
      const out = core.solve(e.data, (id, n) => self.postMessage({ type: 'progress', id, n }));
      self.postMessage({ type: 'done', out });
    } catch (err) {
      self.postMessage({ type: 'error', message: String(err && err.message || err) });
    }
  };
}

if (typeof module !== 'undefined') module.exports = { SolverCore };
