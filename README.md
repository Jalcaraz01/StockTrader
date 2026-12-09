# Stock Trader (CS 4200 Class Project)

**Team:** Allison Nguyen, Justin Alcaraz, Alexandria Aguila

A browser app that predicts 20-day stock returns with a neural network, adds LLM news sentiment, picks a portfolio, plans the trades with the Assignment 1 A* planner, and explains the plan in plain English. Results are in `SUMMARY.txt`; screenshots of a full run are in `screenshots/`.

## Run it
No install and no server. Keep the `css` and `js` folders next to `index.html` and open `index.html` in a browser.

1. Load `prices.csv` as the price file and `news.csv` as the headline file (or click **Use demo data**).
2. Leave the settings at their defaults, or change cash, fee, number of picks and network settings.
3. Click **Run full pipeline**. Each stage appears on the right.

## Supply an API key
Tick **Use the LLM** and paste your Anthropic API key into **API key** (model defaults to `claude-sonnet-5-5`). The key stays in the page's memory, is sent only to `api.anthropic.com`, and is never saved.

Two limits keep the cost low: **Max headlines to score** (default 2,000) and **Spending cap** (default $1.00 per run). The panel shows an estimate before you run, about $0.40 with the defaults. Scores are cached in the browser, so rerunning costs nothing.

## Offline mode
Leave **Use the LLM** unticked (or leave the key empty). Every sentiment becomes 0.00 with reason "offline", the sentiment network is skipped, the explanation comes from a built-in template, and everything else runs the same. Any failed LLM call falls back to this automatically.

## For graders: reproduce the sentiment results without a key
`scored-headlines.csv` holds the 1,980 headline scores from our LLM run.

1. Load `prices.csv` and **`scored-headlines.csv`** (instead of `news.csv`).
2. Keep all defaults, with **Current holdings** empty and **Use the LLM** unticked.
3. Click **Run full pipeline**.

Stage 3b should say "Pre-scored in the headline file: 1,980", and stages 3b–6 match the LLM-on run exactly. The stage 7 reasons and the stage 10 explanation need a live LLM; `screenshots/LLM on/` shows them from the real run.

## Files
- `js/a1_solver.js`: Assignment 1's A* planner (heuristic h2), unchanged.
- `js/a2_forest.js`: Assignment 2's random forest, unchanged; the network is compared against it.
- `js/features.js`, `js/nn.js`, `js/llm.js`, `js/data.js`, `js/bridge.js`, `js/util.js`, `js/app.js`: features, network, LLM calls, loading, format conversion, helpers, GUI.
- `js/planner.js`: backup planner, used only if A* hits its state limit.
- `prices.csv`: 30 US stocks, 2018–2023, from Yahoo Finance (`get_data.py`).
- `news.csv`: 85,960 headlines for the same stocks from the FNSPID dataset (Dong, Fan & Peng 2024, CC BY-NC 4.0; `get_fnspid.py`).
