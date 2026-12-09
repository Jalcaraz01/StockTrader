"""
get_data.py - downloads daily price + volume history for a set of stocks
from Yahoo Finance and saves it as one CSV that index.html can load.

Copied from Assignment 2. Changed: START/END (2018-2023, because the FNSPID news headlines in
get_fnspid.py end in December 2023) and the stock list (see TICKERS).

Run once (on your own computer, it needs internet):
    pip install yfinance pandas
    python get_data.py

Output: prices.csv with columns Date, Ticker, Close, Volume
(one row per stock per trading day). Then open index.html and load it.
"""

import time

import pandas as pd
import yfinance as yf

# ---- settings: change these if you want different stocks or dates -------
# 30 large companies from different sectors (tech, banks, health, consumer, energy, industrial, telecom).
# Changed from Assignment 2: every stock here has FNSPID news headlines in every year 2018-2023
# (checked with  python3 get_fnspid.py --survey ...). Ten are kept from Assignment 2; the others replaced
# stocks FNSPID has no news for (BAC, CSCO, HD, JNJ, JPM, MCD, META, PFE, PG, UNH, VZ), or news for only
# part of 2018-2023 (AAPL, AMZN, MSFT, NVDA, GOOGL, DIS, WMT, XOM, BA).
# NOTE: these are well-known companies picked today, so they are "survivors" - that can make results look
# better than they would have in real time.
TICKERS = [
    "INTC", "ORCL", "ADBE", "CRM", "TXN", "AMD", "MU", "ACN",          # tech
    "WFC", "GS", "MS",                                                 # banks
    "MRK", "ABBV", "AMGN", "GILD",                                     # health
    "KO", "PEP", "COST", "NKE", "SBUX", "CL", "KMB",                   # consumer
    "CVX", "COP", "SLB",                                               # energy
    "CAT", "GE", "UNP",                                                # industrial
    "T", "CMCSA",                                                      # telecom / media
]
START = "2018-01-01"   # 6 full years: roughly train 2018-2021, validate 2022, test 2023
END = "2024-01-01"     # yfinance's end date is exclusive; FNSPID news ends in Dec 2023
OUT_FILE = "prices.csv"


def download_one(ticker):
    """Daily history for one stock. auto_adjust=True gives prices adjusted
    for splits and dividends, so a 4-for-1 split doesn't look like a crash."""
    hist = yf.Ticker(ticker).history(start=START, end=END, auto_adjust=True)
    if hist.empty:
        return None
    df = pd.DataFrame({
        "Date": hist.index.strftime("%Y-%m-%d"),
        "Ticker": ticker,
        "Close": hist["Close"].round(4).values,
        "Volume": hist["Volume"].astype("int64").values,
    })
    return df[df["Volume"] > 0]   # drop any day with no trading


def main():
    frames, failed = [], []
    for i, t in enumerate(TICKERS, 1):
        print(f"[{i}/{len(TICKERS)}] {t} ...", end=" ", flush=True)
        try:
            df = download_one(t)
        except Exception as e:          # network hiccup, rate limit, etc.
            df = None
            print(f"error: {e}")
        if df is None or df.empty:
            failed.append(t)
            print("no data, skipped")
        else:
            frames.append(df)
            print(f"{len(df)} days")
        time.sleep(0.5)                 # be polite to Yahoo, avoids rate limits

    if not frames:
        print("Nothing downloaded. Check your internet connection and try again.")
        return

    data = pd.concat(frames, ignore_index=True).sort_values(["Date", "Ticker"])
    data.to_csv(OUT_FILE, index=False)

    print()
    print(f"Saved {OUT_FILE}")
    print(f"  stocks:     {data['Ticker'].nunique()}")
    print(f"  date range: {data['Date'].min()} to {data['Date'].max()}")
    print(f"  rows:       {len(data)}")
    if failed:
        print(f"  skipped:    {', '.join(failed)}")


if __name__ == "__main__":
    main()
