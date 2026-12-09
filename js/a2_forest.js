// =====================================================================
// forest.js - the learning part of Assignment 2. No GUI code here
// (same split as solver.js / app.js in Assignment 1).
//
//   1. parseCSV / basicInfo   load price history, basic info
//   2. buildFeatures          features from PAST days only + 20-day label
//   3. splitByDate            train before the split date, test after,
//                             with a 20-day gap at the boundary
//   4. trainForest            random forest of decision trees (and one
//                             unlimited tree, to compare)
//   5. evaluate               accuracy next to the majority-class baseline
//   6. rankStocks             forest confidence on the final date
//   7. buildPortfolio         equal-dollar goal portfolio within the cash
//
// Works in the browser (window.Forest) and in Node (require) for test.js.
// =====================================================================
(function (root) {
  'use strict';

  const HORIZON = 20;        // the label looks 20 trading days ahead
  const N_BINS = 64;         // split points tried per feature (see makeBins)
  const ALL_FEATURES = ['ret_5', 'ret_10', 'ret_20', 'price_vs_ma50', 'price_vs_ma20', 'ma20_vs_ma50', 'volatility_20', 'volatility_ratio', 'volume_ratio'];

  // ---------------------------------------------------------------- 1. load
  const pad = n => String(n).padStart(2, '0');

  // Dates can be "2023-03-15", "3/15/2023", or Excel serial numbers (44999).
  // Everything is turned into "YYYY-MM-DD", which sorts correctly as text.
  function parseDate(s) {
    s = String(s).trim();
    if (/^\d+(\.\d+)?$/.test(s)) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(parseFloat(s)) * 86400000);
      return d.toISOString().slice(0, 10);
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const d = new Date(s);
    if (isNaN(d)) return null;
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  // One CSV -> rows {date, ticker, close, volume}.
  // Needs Date and Close (or Adj Close). Volume and Ticker/Symbol are optional;
  // without a ticker column the file name is the ticker (trailing digits dropped).
  function parseCSV(text, fileName = 'STOCK.csv') {
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim() !== '');
    if (lines.length < 2) throw new Error(`${fileName}: file is empty`);
    const clean = s => s.trim().replace(/^"|"$/g, '');
    const head = lines[0].split(',').map(h => clean(h).toLowerCase());
    const find = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };

    const iDate = find('date');
    const iClose = find('adj close', 'adj_close', 'adjclose', 'close');
    const iVol = find('volume');
    const iTick = find('ticker', 'symbol');
    if (iDate < 0) throw new Error(`${fileName}: needs a Date column`);
    if (iClose < 0) throw new Error(`${fileName}: needs a Close or Adj Close column`);

    const stem = fileName.replace(/\.[^.]+$/, '').toUpperCase();
    const fallback = stem.replace(/\d+$/, '') || stem;   // e.g. AAPL1.csv -> AAPL
    const rows = [];
    for (let k = 1; k < lines.length; k++) {
      const c = lines[k].split(',').map(clean);
      const date = parseDate(c[iDate]);
      const close = parseFloat(c[iClose]);
      if (!date || !(close > 0)) continue;           // skip blank / bad rows
      rows.push({
        date,
        ticker: iTick >= 0 ? c[iTick].toUpperCase() : fallback,
        close,
        volume: iVol >= 0 ? parseFloat(c[iVol]) : NaN,
      });
    }
    return rows;
  }

  // Map ticker -> its rows sorted by date (duplicate dates dropped).
  function groupByTicker(rows) {
    const groups = new Map();
    for (const r of rows) {
      if (!groups.has(r.ticker)) groups.set(r.ticker, []);
      groups.get(r.ticker).push(r);
    }
    for (const [t, g] of groups) {
      g.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      groups.set(t, g.filter((r, i) => i === 0 || r.date !== g[i - 1].date));
    }
    return groups;
  }

  function basicInfo(rows) {
    // Get the list of unique tickers and find the earliest and latest dates.
    const tickers = [...new Set(rows.map(r => r.ticker))].sort();
    let start = rows[0].date, end = rows[0].date;
    for (const r of rows) { if (r.date < start) start = r.date; if (r.date > end) end = r.date; }
    return { stocks: tickers.length, tickers, start, end, rows: rows.length, hasVolume: hasVolume(rows) };
  }
  // Volume is only used if every row has a valid positive number — missing values skip the feature.
  const hasVolume = rows => rows.length > 0 && rows.every(r => isFinite(r.volume) && r.volume > 0);

  // ------------------------------------------------------------ 2. features
  const mean = (a, from, to) => { let s = 0; for (let i = from; i < to; i++) s += a[i]; return s / (to - from); };
  function stdev(a) { // sample standard deviation (same as pandas .std())
    const m = a.reduce((s, x) => s + x, 0) / a.length;
    return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1));
  }

  // Every feature is built from past prices only — never today's or tomorrow's.
  // Using future prices by accident is the most common mistake in time-series ML.
  function buildFeatures(rows) {
    // Check if the data has usable volume numbers; if not, skip the volume feature.
    const useVolume = hasVolume(rows);
    // Use all 9 features if volume data exists, otherwise drop volume_ratio (last item).
    const feats = useVolume ? ALL_FEATURES.slice() : ALL_FEATURES.slice(0, 8);
    const table = [];

    // Loop through each stock one at a time (grouped by ticker).
    for (const [ticker, g] of groupByTicker(rows)) {
      const c = g.map(r => r.close), v = g.map(r => r.volume), n = g.length;
      // Start at day 50 so we always have 50 past days to calculate averages from.
      for (let t = 50; t < n; t++) {
        // Average closing price over the last 50 days (not including today).
        const ma50 = mean(c, t - 50, t);
        // Average closing price over the last 20 days (not including today).
        const ma20 = mean(c, t - 20, t);
        // Daily returns for the last 20 days — used to measure how volatile the stock is.
        const rets20 = [];
        for (let k = t - 20; k < t; k++) rets20.push(c[k] / c[k - 1] - 1);
        // Daily returns for the last 5 days — used to measure short-term volatility.
        const rets5 = [];
        for (let k = t - 5; k < t; k++) rets5.push(c[k] / c[k - 1] - 1);
        // All of these look back from t-1 (yesterday) — c[t] is never touched here.
        const f = {
          // Momentum: how much has the price moved over different time windows?
          // Comparing 5, 10, and 20 days lets the forest see if momentum is
          // building (5 > 10 > 20) or fading (5 < 10 < 20).
          ret_5:  c[t - 1] / c[t - 6]  - 1,
          ret_10: c[t - 1] / c[t - 11] - 1,
          ret_20: c[t - 1] / c[t - 21] - 1,

          // Trend position: is the price above or below its moving average?
          // price_vs_ma50 shows the long-term trend; price_vs_ma20 shows the
          // short-term trend. Together they let the model distinguish a
          // short-term dip in an uptrend from a genuine breakdown.
          price_vs_ma50: c[t - 1] / ma50,
          price_vs_ma20: c[t - 1] / ma20,
          ma20_vs_ma50:  ma20 / ma50,

          // Volatility: how much is the stock moving day to day?
          // volatility_20 is the baseline level; volatility_ratio compares
          // the last 5 days to the last 20. A ratio above 1 means the stock
          // is getting more volatile — often a signal that a bigger move is coming.
          volatility_20:    stdev(rets20),
          volatility_ratio: stdev(rets5) / (stdev(rets20) || 1),

          volume_ratio: useVolume ? v[t - 1] / mean(v, t - 20, t) : NaN,
        };
        const x = feats.map(k => f[k]);
        if (!x.every(isFinite)) continue;
        // Label: 1 if the stock is higher 20 trading days from now, 0 if lower.
        // null means we don't know yet (the future hasn't happened).
        const label = t + HORIZON < n ? (c[t + HORIZON] > c[t] ? 1 : 0) : null;
        table.push({ date: g[t].date, ticker, close: c[t], x, label });
      }
    }
    table.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ticker < b.ticker ? -1 : 1));
    return { table, feats };
  }

  // --------------------------------------------------------- 3. date split
  function splitByDate(table, splitDate) {
    // Only use rows that have a label — unlabeled rows can't be trained or tested on.
    const labeled = table.filter(r => r.label !== null);
    // Everything before the split date goes into training.
    let train = labeled.filter(r => r.date < splitDate);
    // Everything on or after the split date goes into testing.
    const test = labeled.filter(r => r.date >= splitDate);

    // Get a sorted list of all unique training dates.
    const trainDates = [...new Set(train.map(r => r.date))].sort();
    // Drop the last 20 training days — their labels look 20 days ahead,
    // which would peek into the test period and make results dishonest.
    const gapStart = trainDates.length > HORIZON ? trainDates[trainDates.length - HORIZON] : trainDates[0];
    const dropped = trainDates.length > HORIZON ? HORIZON : trainDates.length;
    train = trainDates.length > HORIZON ? train.filter(r => r.date < gapStart) : [];

    return { train, test, gapStart, gapEnd: trainDates[trainDates.length - 1], droppedDays: dropped };
  }

  // ------------------------------------------------------- 4. decision tree
  // Seeded random numbers so the same settings give the same forest.
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Trying every value as a split point is slow on big data, so for each
  // feature we only try N_BINS split points spread evenly through the
  // training values (the quantiles). Each value is replaced by its bin.
  function makeBins(X, nFeat) {
    const thr = [];
    for (let f = 0; f < nFeat; f++) {
      const vals = X.map(x => x[f]).sort((a, b) => a - b);
      const t = [];
      for (let q = 1; q < N_BINS; q++) {
        const v = vals[Math.floor((q / N_BINS) * (vals.length - 1))];
        if (t.length === 0 || v > t[t.length - 1]) t.push(v);
      }
      thr.push(t);
    }
    return thr;
  }
  function binIndex(t, v) { // first j with v <= t[j]  (so  v <= t[j]  <=>  bin <= j)
    let lo = 0, hi = t.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (v <= t[m]) hi = m; else lo = m + 1; }
    return lo;
  }

  const gini = (pos, n) => { const p = pos / n; return 2 * p * (1 - p); };

  // Grow one classification tree on the rows in `idx` (row numbers; a row
  // can appear more than once when it came from a bootstrap sample).
  // At each node: try `mtry` randomly chosen features, pick the split that
  // lowers Gini impurity the most. Stop at maxDepth or when the node is pure.
  function growTree(B, y, nFeat, thr, idx, opts, rand, importance) {
    function pickFeatures() {
      const all = [...Array(nFeat).keys()];
      for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
      return all.slice(0, opts.mtry);
    }

    function grow(idx, depth) {
      const n = idx.length;
      let pos = 0;
      for (const i of idx) pos += y[i];
      const node = { p: pos / n };                       // leaf answer: fraction of "up"
      if (n < 2 || pos === 0 || pos === n || depth >= opts.maxDepth) return node;

      const parent = gini(pos, n);
      let best = null;
      for (const f of pickFeatures()) {
        const nb = thr[f].length + 1;
        const cnt = new Int32Array(nb), cntPos = new Int32Array(nb);
        for (const i of idx) { const b = B[i * nFeat + f]; cnt[b]++; cntPos[b] += y[i]; }
        let ln = 0, lp = 0;
        for (let j = 0; j < nb - 1; j++) {                // split: bin <= j goes left
          ln += cnt[j]; lp += cntPos[j];
          if (ln === 0 || ln === n) continue;
          const score = (ln * gini(lp, ln) + (n - ln) * gini(pos - lp, n - ln)) / n;
          if (!best || score < best.score) best = { score, f, j };
        }
      }
      if (!best || best.score >= parent - 1e-12) return node; // no split helps

      importance[best.f] += n * (parent - best.score);
      const left = [], right = [];
      for (const i of idx) (B[i * nFeat + best.f] <= best.j ? left : right).push(i);
      node.f = best.f;
      node.thr = thr[best.f][best.j];
      node.left = grow(left, depth + 1);
      node.right = grow(right, depth + 1);
      return node;
    }
    return grow(idx, 0);
  }

  function treeProba(node, x) {
    while (node.left) node = x[node.f] <= node.thr ? node.left : node.right;
    return node.p;
  }

  // ------------------------------------------------------- 4. random forest
  // Each tree gets (a) a bootstrap sample: n rows drawn WITH replacement, and
  // (b) only a random sqrt(#features) features to choose from at each split.
  // So the trees make different mistakes, and the vote averages them out.
  async function trainForest(train, opts, onProgress) {
    const X = train.map(r => r.x), y = Int8Array.from(train.map(r => r.label));
    const nFeat = X[0].length, n = X.length;
    const thr = makeBins(X, nFeat);
    const B = new Uint8Array(n * nFeat);
    for (let i = 0; i < n; i++) for (let f = 0; f < nFeat; f++) B[i * nFeat + f] = binIndex(thr[f], X[i][f]);

    const rand = rng(opts.seed ?? 42);
    const importance = new Float64Array(nFeat);
    const trees = [];
    const settings = { maxDepth: opts.maxDepth, mtry: Math.max(1, Math.round(Math.sqrt(nFeat))) };
    for (let t = 0; t < opts.nTrees; t++) {
      const idx = new Array(n);
      for (let i = 0; i < n; i++) idx[i] = Math.floor(rand() * n);   // bootstrap sample
      trees.push(growTree(B, y, nFeat, thr, idx, settings, rand, importance));
      if (onProgress && (t % 5 === 4 || t === opts.nTrees - 1)) {
        onProgress(t + 1, opts.nTrees);
        await new Promise(r => setTimeout(r, 0));                  // let the page repaint
      }
    }
    // One fully grown tree on all the training rows, all features at every
    // split: no randomness, no depth limit. This is the one that memorizes.
    const single = growTree(B, y, nFeat, thr, [...Array(n).keys()],
      { maxDepth: Infinity, mtry: nFeat }, rand, new Float64Array(nFeat));

    const total = importance.reduce((s, v) => s + v, 0) || 1;
    return {
      trees,
      single,
      importance: Array.from(importance, v => v / total),
      proba: x => trees.reduce((s, tr) => s + treeProba(tr, x), 0) / trees.length,  // the vote
      singleProba: x => treeProba(single, x),
    };
  }

  // Computes how accurate "always guess UP (or DOWN)" is — before any training.
  // Shown first so you can see what number the forest has to beat.
  function computeBaseline(train, test) {
    const upShare = train.reduce((s, r) => s + r.label, 0) / train.length;
    const majority = upShare >= 0.5 ? 1 : 0;
    const score = rows => rows.reduce((s, r) => s + (majority === r.label ? 1 : 0), 0) / rows.length;
    return {
      majority: majority ? 'UP' : 'DOWN',
      upShareTrain: upShare,
      upShareTest: test.reduce((s, r) => s + r.label, 0) / test.length,
      train: score(train),
      test:  score(test),
    };
  }

  // ------------------------------------------------------------ 5b. evaluate
  function evaluate(model, train, test) {
    // Counts what fraction of predictions are correct for any given model.
    const acc = (rows, predict) => rows.reduce((s, r) => s + (predict(r.x) === r.label ? 1 : 0), 0) / rows.length;
    const upShare = train.reduce((s, r) => s + r.label, 0) / train.length;
    // Majority class: whichever label (UP or DOWN) appeared more in training.
    const majority = upShare >= 0.5 ? 1 : 0;
    const always = () => majority;                               // baseline: always guess the majority class
    const forest = x => (model.proba(x) > 0.5 ? 1 : 0);        // forest: average vote across all trees
    const tree   = x => (model.singleProba(x) > 0.5 ? 1 : 0);  // single tree: one unlimited tree
    return {
      majority: majority ? 'UP' : 'DOWN',
      upShareTrain: upShare,
      upShareTest: test.reduce((s, r) => s + r.label, 0) / test.length,
      baseline: { train: acc(train, always), test: acc(test, always) },
      forest: { train: acc(train, forest), test: acc(test, forest) },
      tree: { train: acc(train, tree), test: acc(test, tree) },
    };
  }

  // -------------------------------------------------------------- 6. rank
  // Score every stock on the last date in the data. Its features only use
  // earlier days, so it can be scored even though its label isn't known yet.
  function rankStocks(model, table) {
    const last = table.reduce((m, r) => (r.date > m ? r.date : m), table[0].date);
    const ranking = table.filter(r => r.date === last)
      .map(r => ({ ticker: r.ticker, price: r.close, confidence: model.proba(r.x) }))
      .sort((a, b) => b.confidence - a.confidence);
    return { date: last, ranking };
  }

  // --------------------------------------------------------- 7. portfolio
  // Trades Assignment 1 needs to BUY k shares in lots of 1/10/100 when
  // buying only: hundreds + tens + ones (e.g. 137 = 1 + 3 + 7 = 11 trades).
  // The planner may find fewer, never more, so this is a safe fee reserve.
  const buyTrades = k => Math.floor(k / 100) + Math.floor((k % 100) / 10) + (k % 10);

  // Equal dollars in each of the top N stocks the forest thinks will go up
  // (confidence > 0.5). Whole shares only, and each stock's shares + its
  // trade fees must fit inside its equal share of the cash. So the goal can
  // always be bought with the cash available.
  function buildPortfolio(ranking, cash, topN, fee = 0) {
    const picks = ranking.filter(r => r.confidence > 0.5).slice(0, topN);
    const budget = picks.length ? cash / picks.length : 0;
    const rows = [], skipped = [];
    for (const p of picks) {
      let shares = Math.floor(budget / p.price);
      while (shares > 0 && shares * p.price + fee * buyTrades(shares) > budget) shares--;
      if (shares === 0) { skipped.push(p.ticker); continue; }
      rows.push({ ...p, shares, value: shares * p.price, fees: fee * buyTrades(shares) });
    }
    const invested = rows.reduce((s, r) => s + r.value, 0);
    const fees = rows.reduce((s, r) => s + r.fees, 0);
    return { rows, skipped, budget, invested, fees, cashLeft: cash - invested - fees, nAbove: ranking.filter(r => r.confidence > 0.5).length };
  }

  // Assignment 1 enters a target portfolio as rows of symbol, price, shares
  // (its SCENARIOS use {cash, fee, cur, goal: [[symbol, price, shares]]}).
  function toAssignment1(portfolio, cash, fee) {
    return {
      name: 'Goal from Assignment 2',
      note: 'Goal portfolio picked by the random forest. Start from cash only.',
      cash: +cash.toFixed(2),
      fee: +fee.toFixed(2),
      cur: [],
      goal: portfolio.rows.map(r => [r.ticker, +r.price.toFixed(2), r.shares]),
    };
  }
  function toCSV(portfolio) {
    return 'Symbol,Price,Shares\n' + portfolio.rows.map(r => `${r.ticker},${r.price.toFixed(2)},${r.shares}`).join('\n') + '\n';
  }

  const api = { HORIZON, parseCSV, parseDate, basicInfo, buildFeatures, splitByDate, computeBaseline,
                trainForest, evaluate, rankStocks, buildPortfolio, buyTrades, toAssignment1, toCSV };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Forest = api;
})(typeof window !== 'undefined' ? window : globalThis);
