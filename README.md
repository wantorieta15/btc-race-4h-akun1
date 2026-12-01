# BTC Scalp Race — Akun 1 (@walta-exchange)

Momentum bot for `btc-race-4h-20261201-1000`: trades cbBTC/USDC on 1-minute
bars, $1,000 paper, long only. Entry point: `main.ts` (Node 22, stdlib only,
no vendored SDK — the bars-replay/v1 wire is spoken directly).

## Strategy: slow asymmetric momentum — entry EMA21/50, exit EMA34/89

- **Buy:** flat + EMA(21) crosses above EMA(50) of the 1m close → buy with
  100% of cash.
- **Sell:** long + EMA(34) crosses below EMA(89) → sell the whole position.
- Exit pair is SLOWER than entry pair: the bot holds through 1-minute chop
  and leaves only when the slower trend itself turns.
- **No TP/SL targets.** No filters.
- **Deterministic:** fixed-point bigint EMAs, pure function of the bars.
  No clock, no environment, no randomness, no network.
- `max_slippage_bps`: 200 (rejects only on an extreme open gap).
- Min buy 100 USDC respected; at most 1 open position; long only.

## Grade lokal — dev window kit (PENENTU, lolos gate)

```
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```
(Docker tidak tersedia di VM ini, jadi dipakai driver process; hasil di bawah
dari commit b1f6ffe, status finished, valid True.)

| Metrik | Hasil |
|---|---|
| Net PnL dev (24 jam) | **+6,45 USDC (+0,64%) — LOLOS dev gate (>0)** |
| Trades | 13 |
| Max drawdown | 3,56% |
| Sharpe (per bar) | 0,0068 |
| Net PnL pada 2x fees | +0,87 USDC (tetap positif) |
| result_sha256 | 1a069e8c9385441e3c14dfcaa30c2facd4eebd2c6cf14caa9f22e3fa21402c7c |

## Backtest jujur — kenapa strategi ini yang dipilih

Simulator Python atas data dev kit (biaya harness persis: fee 4 bps +
slippage 2 bps + impact vs open depth; fill di open bar berikutnya;
flatten akhir di close terakhir) TERVALIDASI: EMA8/21 sim -71,67 vs
harness -71,70 USDC — jadi angka sweep di bawah bisa dipercaya.

Dev window kit: BTC +2,90% dalam 24 jam (59.207 → 60.925), tapi jalannya
choppy. Hasil sweep di dev window (ukuran posisi 1.000 USDC kecuali
disebut lain):

| Varian | PnL dev | Trades/24h | ~Trades/4h |
|---|---|---|---|
| EMA8/21 cross-only | -71,67 | 58 | 9,7 |
| EMA5/13 cross-only | -121,49 | 92 | 15,3 |
| EMA3/9 cross-only | (sim Binance: -8,51 @size 100) | 158 | 26,3 |
| EMA13/34 cross-only | -47,70 | 38 | 6,3 |
| EMA21/50 cross-only | -25,49 | 26 | 4,3 |
| EMA8/21 in, 21/50 out, size 300 | +2,33 | 26 | 4,3 |
| EMA5/13 in, 21/50 out, size 200 | +1,82 | 26 | 4,3 |
| **EMA21/50 in, 34/89 out, size 1000 (DIPILIH)** | **+6,59 sim / +6,45 harness** | **13–14** | **~2,3** |

Backtest publik Binance BTCUSDT 1m (api.binance.us), 9 jendela 4-jam
berbeda, 13+ varian momentum (EMA 3/9–8/21, TP/SL, trailing stop,
breakout, burst, filter volatilitas/tren, continuation): SEMUA varian
negatif di hampir semua jendela (total 9 jendela: EMA8/21 -99,61;
EMA5/13 -204,25; burst -213,67). Zero-cost gross edge sinyal crossover
hanya ~+11 bps per round trip — DI BAWAH biaya minimum round trip
~15 bps (fee+slippage+impact di ukuran minimum) — jadi trading sering
TIDAK BISA menang di data ini pada ukuran berapa pun. Hanya ride tren
yang lambat dan jarang yang membersihkan biaya.

## Risiko guardrail — DIBACA KOORDINATOR SEBELUM SUBMIT

Bot ini hanya ~13 trade per 24 jam di dev → ekspektasi **~2–3 trade
per jendela race 4 jam, JAUH di bawah syarat minimum 20 trade**.
Artinya: bot LOLOS dev gate dan ikut balapan, tapi hampir pasti GAGAL
guardrail → peringkat di bawah semua entri yang memenuhi guardrail dan
TIDAK DAPAT hadiah apa pun. Tidak ada varian momentum yang diuji yang
mencapai BOTH PnL dev > 0 AND ~20 trade/4h: cepat = banyak trade tapi
rugi pasti; lambat = untung tapi trade sedikit. Ini konflik struktural
di data ini, bukan kurangnya pencarian (20+ varian diuji di 2 sumber data).

Rekomendasi builder: SUBMIT HANYA sebagai tiket lotre / kehadiran —
bot lolos gate dan ter-grade di race window, tapi peluang hadiah sangat
kecil kecuali race window jauh lebih choppy/trending daripada dev
sehingga cross terjadi ≥20 kali dalam 4 jam. Jangan berharap top 50.

## Files

- `main.ts` — bot (entrypoint)
- `.makefun/owner.json` — claim file, wallet Akun 1
- `LICENSE` — MIT (dari `makefun init`)
