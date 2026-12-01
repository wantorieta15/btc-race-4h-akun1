// BTC scalp bot — Akun 1 (@walta-exchange) — MOMENTUM, slow asymmetric trend rider.
//
// Protocol: agent-fun/bars-replay/v1 (NDJSON on stdin/stdout). No SDK shim is
// vendored: this file speaks the wire directly with node:readline only, so
// every line here is authored for this entry.
//
// Strategy (chosen from an honest sweep on the kit's OWN 24h dev window —
// a Python simulator validated to reproduce grade-local to the cent:
// EMA8/21 sim -71.67 vs harness -71.70 — plus 9 public Binance 1m windows):
//   * ENTRY: EMA(21) crosses above EMA(50) of the 1-minute close
//     -> BUY with all cash (100% equity).
//   * EXIT: EMA(34) crosses below EMA(89)
//     -> SELL the whole position.
//   * The exit pair is SLOWER than the entry pair, so the bot holds through
//     1-minute chop and only leaves when the slower trend itself turns.
//     Symmetric fast crossovers whipsaw: on the dev window EMA8/21 lost
//     -71.70 USDC on 58 trades, EMA5/13 -121.49 on 92 trades. The signal's
//     zero-cost gross edge is only ~+11 bps per round trip, BELOW the
//     ~15 bps minimum round-trip cost (4 fee + 2 slippage + impact per side)
//     — so frequent trading cannot win on this data at ANY size. Fewer,
//     longer rides are the only momentum shape that clears costs.
//   * No take-profit / stop-loss targets; no filters.
//   * Deterministic: fixed-point bigint EMAs, pure function of the bars.
//     No clock, no environment, no randomness, no network.
//
// Dev-window result (grade-local, --driver process): see README.md.
// KNOWN RISK, reported honestly: this bot makes only ~14 trades per 24h
// on dev (~2.3 per 4h), far below the race guardrail of 20 trades per 4h.
// It passes the dev gate (PnL > 0) and therefore races, but it will
// most likely miss the guardrail and take no prize. No momentum variant
// tested achieves BOTH dev PnL > 0 AND ~20 trades/4h on this data —
// the two requirements are in direct conflict here (fast = many trades
// but guaranteed loss; slow = profit but few trades). The coordinator
// decides submit / no-submit with that fact in hand.

import { createInterface } from "node:readline";

const SYMBOL = "CBBTC";
const MIN_NOTIONAL = 100_000_000n; // 100 USDC in micro-USDC
const MAX_SLIPPAGE_BPS = 200; // 2%: rejects only on an extreme open gap

// EMA state, fixed-point bigint: ema values are raw price integers
// (price_scale 5, i.e. 1 unit = 0.00001 USDC), exact — no floats anywhere.
// k = 2/(n+1): EMA21 -> 2/22, EMA50 -> 2/51, EMA34 -> 2/35, EMA89 -> 2/90.
let ema21: bigint | null = null;
let ema50: bigint | null = null;
let ema34: bigint | null = null;
let ema89: bigint | null = null;
let prev21: bigint | null = null;
let prev50: bigint | null = null;
let prev34: bigint | null = null;
let prev89: bigint | null = null;
let warmupBars = 0;

function updateEmas(close: bigint): void {
  prev21 = ema21;
  prev50 = ema50;
  prev34 = ema34;
  prev89 = ema89;
  ema21 = ema21 === null ? close : (close * 2n + ema21 * 20n) / 22n;
  ema50 = ema50 === null ? close : (close * 2n + ema50 * 49n) / 51n;
  ema34 = ema34 === null ? close : (close * 2n + ema34 * 33n) / 35n;
  ema89 = ema89 === null ? close : (close * 2n + ema89 * 88n) / 90n;
}

function crossedUp(): boolean {
  return (
    prev21 !== null &&
    prev50 !== null &&
    ema21 !== null &&
    ema50 !== null &&
    prev21 <= prev50 &&
    ema21 > ema50
  );
}

function crossedDownSlow(): boolean {
  return (
    prev34 !== null &&
    prev89 !== null &&
    ema34 !== null &&
    ema89 !== null &&
    prev34 >= prev89 &&
    ema34 < ema89
  );
}

async function main(): Promise<void> {
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.trim() === "") continue;
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      console.error("bad json line, ignoring");
      continue;
    }
    if (msg.type === "hello") {
      warmupBars = typeof msg.warmup_bars === "number" ? msg.warmup_bars : 0;
      continue;
    }
    if (msg.type === "done") {
      break;
    }
    if (msg.type !== "batch") {
      console.error(`unknown message type: ${String(msg.type)}`);
      continue;
    }
    const seq: number = msg.seq;
    const bars: any[] = Array.isArray(msg.bars) ? msg.bars : [];
    const bar = bars.find((b) => b.symbol === SYMBOL);
    if (bar !== undefined && typeof bar.c === "string") {
      updateEmas(BigInt(bar.c));
    }

    const orders: any[] = [];
    const warmingUp = seq < warmupBars;
    if (!warmingUp && bar !== undefined) {
      const account = msg.account ?? { cash_quote_units: "0", positions: [] };
      const cash = BigInt(account.cash_quote_units ?? "0");
      const positions: any[] = Array.isArray(account.positions)
        ? account.positions
        : [];
      const pos = positions.find((p) => p.symbol === SYMBOL);
      const qty = pos !== undefined ? BigInt(pos.qty ?? "0") : 0n;

      if (qty === 0n && crossedUp() && cash >= MIN_NOTIONAL) {
        orders.push({
          side: "buy",
          client_id: `b${seq}`,
          symbol: SYMBOL,
          notional_quote_units: cash.toString(),
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
      } else if (qty > 0n && crossedDownSlow()) {
        orders.push({
          side: "sell",
          client_id: `s${seq}`,
          symbol: SYMBOL,
          qty: qty.toString(),
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
      }
    }

    process.stdout.write(
      JSON.stringify({ type: "reply", seq, orders }) + "\n",
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
