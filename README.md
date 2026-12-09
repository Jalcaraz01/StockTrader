# Stock Trader (Assignment 3)

One browser application: price history → features → neural network (expected 20-day return) → LLM news sentiment → ranking → goal portfolio → cheapest trade plan (Assignment 1 planner) → written explanation.

## Run it
No install and no server. Unzip, keep the `css` and `js` folders next to `index.html`, and open `index.html` in a browser (needs internet only for the web fonts and, optionally, the LLM).

1. Click **Use demo data (fictional)**, or choose your own price CSV (`date, symbol/ticker/name, close, volume`) and news CSV (`symbol, timestamp, headline`).
2. Adjust the split dates, network size, learning rate, epochs, cash, fee, number of picks and sentiment weight.
3. Click **Run full pipeline**. Every stage appears on the right.

## Headlines
- **News CSV**: any file with a symbol column (`symbol`/`ticker`/`name`/`stock`), a time column (`timestamp`/`date`/`datetime`/`time`/`published`) and a text column (`headline`/`title`/`text`). Symbols are matched to the price file ignoring upper/lower case; headlines for symbols not in the price file are counted and listed in a warning, then ignored.
- **Type / paste headlines**: one per line, `SYMBOL, date, headline` (the headline may contain commas). They are added to any loaded file. Unreadable lines are reported by line number.
- Only headlines published in the 30 days before the decision date are scored; the data panel shows how many fall in that window.

## Data
- `prices.csv`: 30 large US stocks across seven sectors, 2018-01-02 to 2023-12-29, daily adjusted close and volume from Yahoo Finance. Made by `get_data.py` (copied from Assignment 2; needs `pip install yfinance pandas`). The dates and the stock list changed: FNSPID has no news for 11 of the Assignment 2 stocks and only part of 2018-2023 for 9 more, so those 20 were replaced by companies from the same sectors that have headlines in every year (10 Assignment 2 stocks are kept).
- `news.csv`: headlines for the same 30 stocks from the FNSPID dataset (Dong, Fan & Peng 2024, https://huggingface.co/datasets/Zihan1004/FNSPID, CC BY-NC 4.0), at most 3 per stock per day (85,960 headlines). Made by `get_fnspid.py`, which reads only the needed parts of the 23 GB source file (standard-library Python, no account).
- Why 2018-2023: FNSPID ends in December 2023, and the network needs headlines in the training years as well as the test year. Alpaca's free news (`get_news.py`) only reaches back about 6-9 months, so it can supply current headlines but not training history.

## Supply an API key
Tick **Use the LLM**, paste your Anthropic API key into **API key**, and set **Model** if you want a different one. The key stays in the page's memory and is sent only to `api.anthropic.com`; it is never saved. The LLM scores headlines (JSON score and a short reason) and writes the explanation. It is never asked for prices, dates or arithmetic.

## Offline mode
Leave **Use the LLM** unticked (or leave the key empty). Every sentiment becomes 0.00 with reason "offline", the explanation comes from a built-in template, and everything else runs the same. Any LLM failure falls back to this automatically.

## Notes
- Features use bars strictly before each row's date; the scaler is fit on training rows only; the split is chronological with a 20-day embargo at both boundaries; the test block is used once.
- The network starts out predicting the training-average return for every row (output weights zero). That starting point is scored on validation (the dashed line on the loss charts) and can be chosen by early stopping, so the network is never worse on validation than predicting the average. If no epoch beats it, the app says so.
- Headlines are filtered to those published strictly before the decision date, and the app stops if one slips through.
- Sentiment is not part of the network's inputs here; it is combined with the predicted return in the ranking (final score = predicted return + weight × sentiment). It cannot be back-tested without historical scored headlines.
- The demo headlines are fictional and random; they carry no information about returns.
- Reused, unchanged: `js/a1_solver.js` is Assignment 1's `solver.js` (A* with heuristic h2, run in a background worker) and plans every trade sequence; `js/a2_forest.js` is Assignment 2's `forest.js` (random forest, default 100 trees, depth 5) and is the model the network is compared with, on the same 6 features and rows. `js/bridge.js` converts data to and from their formats.
- `js/planner.js` is a backup planner, used only if A* stops at its state limit (Advanced, panel 3); the app says when that happens.
- Other files: `js/features.js` (features and labels), `js/nn.js` (network), `js/llm.js` (LLM calls), `js/data.js` (loading), `js/app.js` (GUI and pipeline).
