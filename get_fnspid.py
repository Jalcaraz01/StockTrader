"""Extract dated news headlines for every ticker in prices.csv from the FNSPID dataset, and save news.csv.

FNSPID (Dong, Fan & Peng, 2024): 15.7M financial news records for S&P 500 companies, 1999-2023.
  Data:  https://huggingface.co/datasets/Zihan1004/FNSPID   (CC BY-NC 4.0: free for coursework/research)
  Paper: https://arxiv.org/abs/2402.06698

The file used, Stock_news/nasdaq_exteral_data.csv, is 23 GB because it also holds full article text.
This script does NOT download it. Its first part is sorted by ticker, so for each ticker the script
  1. binary-searches the file with small byte-range requests to find where that ticker's rows start,
  2. streams only that ticker's rows, keeping date + headline (article text is read past and dropped),
  3. stops at the next ticker, or once the dates are older than the price file.

Run (standard-library Python only, no API key, no account):
    python3 get_fnspid.py                          # reads prices.csv, writes news.csv
    python3 get_fnspid.py prices.csv news.csv
    python3 get_fnspid.py --tickers AAPL,KO        # just a few tickers (quick test)
    python3 get_fnspid.py --survey ORCL,IBM,T      # coverage report for candidate tickers; no news.csv written

Each ticker's headlines are cached in fnspid_cache/ the first time, so reruns (or a run that was cut off
by a dropped connection) pick up where they stopped. Delete the folder to download again.

Output columns: symbol, timestamp, headline  (the format the app's "News CSV" box loads). Times are UTC.
At most PER_DAY headlines are kept per stock per day.
"""
import csv, datetime as dt, http.client, io, os, re, sys, time, urllib.error, urllib.request
from collections import defaultdict

URL = "https://huggingface.co/datasets/Zihan1004/FNSPID/resolve/main/Stock_news/nasdaq_exteral_data.csv"
PER_DAY = 3                      # keep at most this many headlines per stock per day
WINDOW = 2_000_000               # bytes read per binary-search probe
ALIASES = {"META": ["FB", "META"], "GOOGL": ["GOOG", "GOOGL"]}   # renamed / dual tickers -> price ticker
# A row in the sorted part: "<row number>,<YYYY-MM-DD HH:MM:SS UTC>,<title>,<SYMBOL>,"
ROW = re.compile(rb'\n([0-9]+\.[0-9]+),(\d{4}-\d{2}-\d{2}) \d\d:\d\d:\d\d UTC,(?:"(?:[^"]|"")*"|[^,\n]*),([A-Za-z.\-]{1,8}),')
csv.field_size_limit(1 << 30)
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fnspid_cache")
NET_ERRORS = (OSError, http.client.HTTPException)     # dropped connections, timeouts, resets


def retry(fn, *a, tries=5):
    for k in range(tries):
        try:
            return fn(*a)
        except NET_ERRORS as e:
            if k == tries - 1:
                raise
            print(f"    network error ({e.__class__.__name__}), retrying in {5 * (k + 1)}s", flush=True)
            time.sleep(5 * (k + 1))


def get(start, length=None):
    rng = f"bytes={start}-" + ("" if length is None else str(start + length - 1))
    req = urllib.request.Request(URL, headers={"Range": rng, "User-Agent": "fnspid-extract"})
    for attempt in range(5):
        try:
            return urllib.request.urlopen(req, timeout=120)
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt == 4:
                raise
            time.sleep(3 * (attempt + 1))


def file_size():
    cr = get(0, 1).headers.get("Content-Range", "")
    return int(cr.split("/")[-1])


def first_row(offset):
    """(byte offset of the first sorted-part row at/after offset, its symbol), or None if none in the window."""
    m = ROW.search(retry(lambda: get(offset, WINDOW).read()))
    return None if not m else (offset + m.start() + 1, m.group(3).decode())


def find_start(sym, size):
    """Byte offset of a row at or before the first row of `sym` (binary search over the sorted part)."""
    lo, hi = 0, size
    while hi - lo > WINDOW:
        mid = (lo + hi) // 2
        r = first_row(mid)
        if r is None or r[1] >= sym:      # None = unsorted tail (or a very long article): treat as "after"
            hi = mid
        else:
            lo = mid
    r = first_row(lo)
    return r[0] if r else lo


def extract(sym, size, lo_date, hi_date, keep):
    """Rows of `sym` within [lo_date, hi_date] as (date, timestamp, headline), added to keep. Cached per symbol;
    a dropped connection restarts that symbol."""
    path = os.path.join(CACHE, f"{sym}_{lo_date}_{hi_date}.csv")
    if os.path.exists(path):
        with open(path, newline="") as f:
            r = list(csv.reader(f))
        keep.extend(tuple(x) for x in r[1:])
        return int(r[0][1])
    got = []
    seen = retry(lambda: (got.clear(), extract_net(sym, size, lo_date, hi_date, got))[1], tries=4)
    os.makedirs(CACHE, exist_ok=True)
    with open(path + ".tmp", "w", newline="") as f:
        w = csv.writer(f); w.writerow(["rows_read", seen]); w.writerows(got)
    os.replace(path + ".tmp", path)
    keep.extend(got)
    return seen


def extract_net(sym, size, lo_date, hi_date, keep):
    start = find_start(sym, size)
    text = io.TextIOWrapper(get(start), encoding="utf-8", errors="replace", newline="")
    seen = old = 0
    try:
        for row in csv.reader(text):
            if len(row) < 4 or not row[0].strip():     # left the sorted part
                break
            s = row[3].strip()
            if s < sym:
                continue
            if s > sym:
                break
            seen += 1
            ts, head = row[1].strip(), " ".join(row[2].split())
            d = ts[:10]
            if d < lo_date:                         # rows run newest -> oldest within a ticker
                old += 1
                if old > 300:
                    break
                continue
            old = 0
            if d <= hi_date and head:
                keep.append((d, ts.replace(" UTC", "").replace(" ", "T") + "Z", head))
    finally:
        text.close()
    return seen


def tickers_and_range(path):
    syms, lo, hi = set(), "9999", "0000"
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            row = {k.strip().lower(): v for k, v in row.items()}
            s, d = (row.get("ticker") or row.get("symbol") or "").strip(), (row.get("date") or "")[:10]
            if s and d:
                syms.add(s.upper()); lo = min(lo, d); hi = max(hi, d)
    return sorted(syms), lo, hi


def opt(name):
    return next((sys.argv[i + 1] for i, a in enumerate(sys.argv) if a == name and i + 1 < len(sys.argv)), None)


def main():
    only, survey = opt("--tickers"), opt("--survey")
    args = [a for a in sys.argv[1:] if not a.startswith("--") and a not in (only, survey)]
    src = args[0] if args else "prices.csv"
    out = args[1] if len(args) > 1 else "news.csv"
    syms, lo, hi = tickers_and_range(src)
    if only or survey:
        syms = [s.strip().upper() for s in (only or survey).split(",") if s.strip()]
    # headlines from a month before the first price date, so the earliest rows have news to look back on
    lo_date = (dt.date.fromisoformat(lo) - dt.timedelta(days=31)).isoformat()
    size = file_size()
    print(f"{len(syms)} tickers, headlines {lo_date} to {hi} | FNSPID file {size / 1e9:.1f} GB (only the needed parts are read)")
    rows, empty = [], []
    for s in syms:
        t0, keep, seen = time.time(), [], 0
        for name in ALIASES.get(s, [s]):
            seen += extract(name, size, lo_date, hi, keep)
        keep.sort(key=lambda r: r[1])
        per_day, kept = defaultdict(int), 0
        for d, ts, head in keep:
            if per_day[d] < PER_DAY:
                per_day[d] += 1; kept += 1
                rows.append((s, ts, head))
        span = f"{keep[0][0]} to {keep[-1][0]}" if keep else "-"
        if survey:
            yrs = defaultdict(int)
            for d, _, _ in keep:
                yrs[d[:4]] += 1
            full = bool(keep) and keep[0][0] <= lo[:4] + "-03-01" and keep[-1][0] >= hi[:4] + "-11-01"
            print(f"  {s:6s} {'FULL ' if full else 'gaps '} {span:24s} per year: " + " ".join(f"{y}:{yrs[y]}" for y in sorted(yrs)), flush=True)
            continue
        print(f"  {s:6s} {seen:6d} rows read, kept {kept:5d}  ({span})  {time.time() - t0:5.1f}s", flush=True)
        if not kept:
            empty.append(s)
    if survey:
        return
    rows.sort(key=lambda r: (r[1], r[0]))
    with open(out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["symbol", "timestamp", "headline"])
        w.writerows(rows)
    print(f"Saved {len(rows):,} headlines to {out}")
    if empty:
        print("No headlines found for: " + ", ".join(empty))


if __name__ == "__main__":
    main()
