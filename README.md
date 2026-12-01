# BTC Scalp Race — Akun 1 (@walta-exchange)

Momentum bot for `btc-race-4h-20261201-1000`: trades cbBTC/USDC on 1-minute
bars, $1,000 paper, long only. Entry point: `main.ts` (Node 22, stdlib only,
no vendored SDK — the bars-replay/v1 wire is spoken directly).

## Strategy: EMA 8/21 crossover, cross-only exits

- **Buy:** flat + EMA(8) crosses above EMA(21) of the 1m close → buy with
  100% of cash.
- **Sell:** long + EMA(8) crosses below EMA(21) → sell the whole position.
- **No TP/SL targets.** Exits happen only on the cross back, so the bot rides
  a trend instead of paying the ~26 bps round-trip cost (4 bps fee + 2 bps
  slippage + ~7 bps impact per side) on every small wiggle.
- **Deterministic:** fixed-point bigint EMAs, pure function of the bars.
  No clock, no environment, no randomness, no network.
- `max_slippage_bps`: 200 (rejects only on an extreme open gap).
- Min buy 100 USDC respected; at most 1 open position; long only.

## Honest backtest (public Binance BTCUSDT 1m, api.binance.us)

Cost model in the backtest: 13 bps per side (26 bps round trip), 1-bar fill
latency (signal on bar k close fills at bar k+1 open), 100% equity per trade.

9 different 4-hour windows (28–30 Nov 2026), 13+ momentum variants tested
(EMA 3/9, 5/13, 6/15, 7/18, 8/21; TP/SL 10–50 bps; trailing stops; breakout;
burst entries; volatility filter; trend filter; pullback-continuation entries):

| Varian | Total PnL 9 jendela | Rata-rata trade / 4h | Jendela positif |
|---|---|---|---|
| EMA 8/21 cross-only (**dipilih**) | **-99,61 USDC** | 10,9 | 1/9 |
| EMA 7/18 cross-only | -135,64 USDC | 14,0 | 1/9 |
| EMA 6/15 cross-only | -180,52 USDC | 17,6 | 1/9 |
| EMA 5/13 cross-only | -204,25 USDC | 19,3 | 1/9 |
| EMA 5/13 TP12/SL8 | -212,37 USDC | 19,3 | 0/9 |
| Burst 5-bar +8/-8 bps | -213,67 USDC | 18,9 | 0/9 |
| Breakout 20 TP30/SL20 | -47,71 USDC (3 jendela) | 14,0 | 0/3 |

**Kesimpulan jujur:** di data Binance 1-menit, SEMUA varian momentum kalah —
pasar 1-menit ini noise + biaya round trip 26 bps membunuh scalping. EMA 8/21
cross-only adalah yang paling tidak buruk (kerugian terkecil per trade) dan
paling sederhana (paling kecil risiko overfit). Dev window kit sendiri
berbeda: trending naik +2,90% dalam 24 jam (59.207 → 60.925), jadi bot
trend-following seperti ini punya peluang nyata lolos dev gate di data
Orca — hasil grade-local pada dev window adalah penentunya (lihat bawah).

Per jendela (EMA 8/21 cross-only, 3 jendela utama):
| Jendela | PnL | Trade | Max DD | Win rate |
|---|---|---|---|---|
| W1 28 Nov 10:44–14:44 UTC | -33,90 USDC | 20 | 3,54% | 10% |
| W2 29 Nov 10:44–14:44 UTC | +8,69 USDC | 10 | 0,65% | 60% |
| W3 30 Nov 10:44–14:44 UTC | -0,83 USDC | 6 | 0,50% | 67% |

**Risiko guardrail:** EMA 8/21 rata-rata hanya ~11 trade per jendela 4 jam —
di bawah syarat minimum 20 trade pada race window. Kalau race window
choppy, bot bisa gagal guardrail meski PnL positif. Ini trade-off sadar:
varian yang lebih cepat (EMA 5/13, ~19 trade/4h) memenuhi guardrail lebih
sering tapi merugi jauh lebih besar. Koordinator memutuskan submit/tidak.

## Grade lokal (dev window kit)

```
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

(Docker tidak tersedia di VM ini, jadi dipakai driver process.)

## Files

- `main.ts` — bot (entrypoint)
- `.makefun/owner.json` — claim file, wallet Akun 1
- `LICENSE` — MIT (dari `makefun init`)
