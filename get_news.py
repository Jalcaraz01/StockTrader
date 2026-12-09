"""Download dated news headlines for every ticker in prices.csv and save them as news.csv.

Source: Alpaca News API (Benzinga headlines, history back to 2015). Needs a FREE Alpaca account:
  1. Sign up at https://alpaca.markets  ->  dashboard  ->  "API Keys"  ->  generate a key pair.
  2. In Terminal, from this folder:
       export ALPACA_KEY_ID="your key id"
       export ALPACA_SECRET="your secret key"
       python3 get_news.py                       # reads prices.csv, writes news.csv
       python3 get_news.py "../Assignment 2/prices.csv" news.csv
       python3 get_news.py --check               # one test request; prints what Alpaca sends back

Output columns: symbol, timestamp, headline  (the format the app's "News CSV" box loads).
Timestamps are UTC, ISO format. Only standard-library Python is used; nothing to install.

To keep the file a sensible size (and LLM scoring affordable), it
  - skips round-up articles tagged with more than MAX_SYMBOLS tickers (they are rarely about one company),
  - keeps at most PER_DAY headlines per stock per day (the earliest ones).
"""
import csv, json, os, sys, time, urllib.error, urllib.parse, urllib.request
from collections import defaultdict

MAX_SYMBOLS = 3      # drop articles tagged with more tickers than this
PER_DAY = 3          # keep at most this many headlines per stock per day
URL = "https://data.alpaca.markets/v1beta1/news"


def tickers_and_range(path):
    syms, lo, hi = set(), "9999", "0000"
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            row = {k.strip().lower(): v for k, v in row.items()}
            s = (row.get("ticker") or row.get("symbol") or "").strip()
            d = (row.get("date") or "")[:10]
            if s and d:
                syms.add(s); lo = min(lo, d); hi = max(hi, d)
    return sorted(syms), lo, hi


def fetch(params, key, secret):
    req = urllib.request.Request(URL + "?" + urllib.parse.urlencode(params),
                                 headers={"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:                      # rate limited: wait and retry
                time.sleep(5 * (attempt + 1)); continue
            if e.code in (401, 403):
                sys.exit("Alpaca rejected the key (HTTP %d). Check ALPACA_KEY_ID and ALPACA_SECRET." % e.code)
            raise
        except urllib.error.URLError:
            time.sleep(3 * (attempt + 1))
    raise RuntimeError("Gave up after 5 attempts")


def check(key, secret):
    """Probe how far back this account's news history reaches: a 3-day window of AAPL news at several points in the past."""
    import datetime as dt
    today = dt.date.today()
    print("How far back does this account's news go? (AAPL, 3-day windows)")
    for months in [0, 1, 3, 6, 9, 12, 18, 24, 36, 48, 60, 72]:
        d = today - dt.timedelta(days=round(months * 30.44) + 3)
        p = {"symbols": "AAPL", "start": d.isoformat(), "end": (d + dt.timedelta(days=3)).isoformat(), "limit": 50, "sort": "asc"}
        try:
            n = len(fetch(p, key, secret).get("news", []))
        except Exception as e:
            n = "error: %s" % e
        print(f"   {months:3d} months ago ({d}): {n} articles")
    print("The oldest window with articles is roughly how far back you can download.")


def main():
    key0, sec0 = os.environ.get("ALPACA_KEY_ID"), os.environ.get("ALPACA_SECRET")
    if "--check" in sys.argv:
        if not key0 or not sec0:
            sys.exit("Set ALPACA_KEY_ID and ALPACA_SECRET first (see the top of this file).")
        return check(key0, sec0)
    src = sys.argv[1] if len(sys.argv) > 1 else "prices.csv"
    out = sys.argv[2] if len(sys.argv) > 2 else "news.csv"
    key, secret = os.environ.get("ALPACA_KEY_ID"), os.environ.get("ALPACA_SECRET")
    if not key or not secret:
        sys.exit("Set ALPACA_KEY_ID and ALPACA_SECRET first (see the top of this file).")
    if not os.path.exists(src):
        sys.exit("Price file not found: " + src)
    syms, lo, hi = tickers_and_range(src)
    print(f"{len(syms)} tickers, {lo} to {hi}")

    rows, empty = [], []
    for s in syms:
        per_day, kept, seen, token = defaultdict(int), 0, 0, None
        drop = {'many tickers': 0, 'daily cap': 0, 'no headline/time': 0}
        while True:
            p = {"symbols": s, "start": lo + "T00:00:00Z", "end": hi + "T23:59:59Z",
                 "limit": 50, "sort": "asc", "include_content": "false"}
            if token:
                p["page_token"] = token
            data = fetch(p, key, secret)
            for a in data.get("news", []):
                seen += 1
                head = " ".join((a.get("headline") or "").split())
                ts = a.get("created_at") or ""
                if not head or not ts:
                    drop['no headline/time'] += 1; continue
                if len(a.get("symbols") or []) > MAX_SYMBOLS:
                    drop['many tickers'] += 1; continue
                if per_day[ts[:10]] >= PER_DAY:
                    drop['daily cap'] += 1; continue
                per_day[ts[:10]] += 1; kept += 1
                rows.append((s, ts, head))
            token = data.get("next_page_token")
            if not token:
                break
            time.sleep(0.35)                       # stay under the free plan's rate limit
        print(f"  {s:6s} {seen:6d} articles, kept {kept}" + ("" if not seen else "  (dropped: " + ", ".join(f"{k} {v}" for k, v in drop.items() if v) + ")"))
        if not kept:
            empty.append(s)

    rows.sort(key=lambda r: (r[1], r[0]))
    with open(out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["symbol", "timestamp", "headline"])
        w.writerows(rows)
    print(f"Saved {len(rows):,} headlines to {out}")
    if rows:
        print(f"First headline {rows[0][1][:10]}, last {rows[-1][1][:10]}. "
              f"If the first date is much later than {lo}, the free plan does not reach that far back.")
    if empty:
        print("No headlines for: " + ", ".join(empty))
    if not rows:
        print("Nothing saved. Run  python3 get_news.py --check  and look at what Alpaca sends back.")


if __name__ == "__main__":
    main()
