# Stock Trader (CS 4200 Class Project)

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

### Cost cap
Two limits in panel 4 keep the bill small:
- **Max headlines to score** (default 2,000). Per stock, the app picks the last 8 headlines before the final decision date, then spreads the rest of its share evenly across the months of history. Headlines are scored 25 per call, so 2,000 headlines take about 80 calls.
- **Spending cap** (default $1.00 per run). The app adds up the token counts the API reports and stops calling once the cap is reached. Anything not scored by then counts as neutral (0).

The panel shows an estimate before you run. With 2,000 headlines it is about $0.40 on `claude-sonnet-5-5` and about $0.02 on `claude-haiku-5-5`, plus a few cents for the per-stock summaries. Scores are kept in the browser (localStorage, by model and headline), so running again with the same model costs nothing. Stage 3b has **Download scored headlines**: load that CSV (it has a `score` column) as the headline file, and anyone can rerun with the same sentiment and no key.

## For graders: reproduce the sentiment results without an API key
`scored-headlines.csv` holds the 1,980 headline scores from the LLM run (model `claude-sonnet-5-5`), with columns symbol, timestamp, headline and score.

1. Open `index.html` and load `prices.csv` as the price file.
2. Load **`scored-headlines.csv`** as the headline file, instead of `news.csv`.
3. Leave everything else at the default, with **Current holdings** empty (hidden layers `32,16`, learning rate `0.001`, batch size `256`, as the walkthrough suggests).
4. Leave **Use the LLM** unticked, and click **Run full pipeline**.

The app reads the scores from the file and makes no API calls. Stage 3b should say "Pre-scored in the headline file: 1,980". Stages 3b–6 (sentiment coverage, normalization, both networks and the comparison table) then match the LLM-on run exactly.

Two parts need a live LLM and show their offline versions instead: the per-stock reasons in stage 7 ("offline") and the written plan in stage 10 (template). The file holds only the scored headlines, so the headline counts in stage 7 can be lower than with `news.csv`. The screenshots in `screenshots/LLM on/` show those parts from the real run.

## Offline mode
Leave **Use the LLM** unticked (or leave the key empty). Every sentiment becomes 0.00 with reason "offline", network B (with sentiment) is skipped because its 7th input would be 0 for every row, the explanation comes from a built-in template, and everything else runs the same. Any LLM failure falls back to this automatically.

## Notes
- Features use bars strictly before each row's date; the scaler is fit on training rows only; the split is chronological with a 20-day embargo at both boundaries; the test block is used once.
- The network starts out predicting the training-average return for every row (output weights zero). That starting point is scored on validation (the dashed line on the loss charts) and can be chosen by early stopping, so the network is never worse on validation than predicting the average. If no epoch beats it, the app says so.
- Headlines are filtered to those published strictly before the decision date, both for the final-date prompts and for the sentiment input on every row. The app stops if one slips through.
- Stage 1 lists the headline count for each stock and checks for unadjusted stock splits (any one-day move above 40% is flagged).
- Sentiment is the network's 7th input. Each row's value is the average score of that stock's scored headlines dated in the 31 days before its decision date, not including the decision date itself. Rows with no scored headline get 0. The value is normalized with training statistics, like the other six.
- Two networks are trained with the same seed, settings and rows: A on the 6 price features (sentiment zeroed out) and B on all 7 inputs. Both appear in the comparison table ("ANN, 6 features" and "ANN + LLM sentiment") with the with/without difference. Live predictions use whichever network had the lower validation loss (the test block is never used for this choice). The final score still adds weight × the per-stock summary sentiment.
- The LLM sees only headline text, but it may know how a company did later (look-ahead through its training data), so a gain from sentiment can be partly leakage.
- Stage 4 shows the validation and test means after scaling. They are near 0 but not exactly 0, which shows the training mean and std dev were reused.
- The demo headlines are fictional and random; they carry no information about returns.
- Reused, unchanged: `js/a1_solver.js` is Assignment 1's `solver.js` (A* with heuristic h2, run in a background worker) and plans every trade sequence; `js/a2_forest.js` is Assignment 2's `forest.js` (random forest, default 100 trees, depth 5) and is the model the network is compared with, on the same 6 features and rows. `js/bridge.js` converts data to and from their formats.
- `js/planner.js` is a backup planner, used only if A* stops at its state limit (Advanced, panel 3); the app says when that happens.
- Other files: `js/features.js` (features and labels), `js/nn.js` (network), `js/llm.js` (LLM calls), `js/data.js` (loading), `js/app.js` (GUI and pipeline).
