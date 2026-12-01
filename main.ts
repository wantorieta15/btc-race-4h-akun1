// BTC race bot — Akun 1 (@walta-exchange). Reviser rewrite: same wire,
// same strategy, rebuilt structure — slow asymmetric momentum.
// BUY EMA(21) crosses above EMA(50) on the 1m close, 100% of cash;
// SELL EMA(34) crosses below EMA(89), whole position. No TP/SL.
// Fixed-point bigint EMAs, pure function of the bars; no clock,
// no randomness, no network. NDJSON bars-replay/v1, Node 22+, stdlib only.

import { createInterface } from "node:readline";

const CFG = Object.freeze({
  market: "CBBTC",
  slipBps: 200, // 2%: only an extreme open gap is rejected
  minBuyMicro: 100_000_000n, // 100 USDC, in micro-USDC
  entry: Object.freeze({ fast: 21, slow: 50 }),
  exit: Object.freeze({ fast: 34, slow: 89 }),
});

// One EMA lane: k = 2/(span+1), integer math, seeded on the first close.
class Ema {
  readonly num: bigint; // span - 1
  readonly den: bigint; // span + 1
  cur: bigint | null = null;
  prv: bigint | null = null;
  constructor(span: number) {
    this.num = BigInt(span) - 1n;
    this.den = BigInt(span) + 1n;
  }
  step(px: bigint): void {
    this.prv = this.cur;
    this.cur =
      this.cur === null ? px : (px * 2n + this.cur * this.num) / this.den;
  }
}

// A fast/slow pair whose only question is whether the fast lane just
// crossed the slow one, up or down.
class Pair {
  readonly fast: Ema;
  readonly slow: Ema;
  constructor(fast: number, slow: number) {
    this.fast = new Ema(fast);
    this.slow = new Ema(slow);
  }
  feed(px: bigint): void {
    this.fast.step(px);
    this.slow.step(px);
  }
  rose(): boolean {
    const { fast: f, slow: s } = this;
    return f.prv !== null && s.prv !== null && f.cur !== null && s.cur !== null && f.prv <= s.prv && f.cur > s.cur;
  }
  fell(): boolean {
    const { fast: f, slow: s } = this;
    return f.prv !== null && s.prv !== null && f.cur !== null && s.cur !== null && f.prv >= s.prv && f.cur < s.cur;
  }
}

// Orders carry the harness's exact field order; only these two builders make them.
function buyOrder(seq: number, cash: bigint) {
  return {
    side: "buy",
    client_id: `b${seq}`,
    symbol: CFG.market,
    notional_quote_units: cash.toString(),
    max_slippage_bps: CFG.slipBps,
  };
}

function sellOrder(seq: number, qty: bigint) {
  return {
    side: "sell",
    client_id: `s${seq}`,
    symbol: CFG.market,
    qty: qty.toString(),
    max_slippage_bps: CFG.slipBps,
  };
}

// Cash and position for our market, pulled out of the batch's account
// snapshot; missing pieces default to zero / empty, as the wire allows.
function bookOf(msg: any): { cash: bigint; qty: bigint } {
  const acct = msg.account ?? { cash_quote_units: "0", positions: [] };
  const cash = BigInt(acct.cash_quote_units ?? "0");
  const list: any[] = Array.isArray(acct.positions) ? acct.positions : [];
  const row = list.find((p) => p.symbol === CFG.market);
  return { cash, qty: row === undefined ? 0n : BigInt(row.qty ?? "0") };
}

// The whole strategy in one place: flat + entry cross + enough cash
// buys everything; long + exit cross sells everything; else hold.
function decide(seq: number, book: { cash: bigint; qty: bigint }, entry: Pair, exit: Pair) {
  if (book.qty === 0n && entry.rose() && book.cash >= CFG.minBuyMicro) return buyOrder(seq, book.cash);
  if (book.qty > 0n && exit.fell()) return sellOrder(seq, book.qty);
  return null;
}

async function run(): Promise<void> {
  const entry = new Pair(CFG.entry.fast, CFG.entry.slow);
  const exit = new Pair(CFG.exit.fast, CFG.exit.slow);
  let warmup = 0;
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of input) {
    if (line.trim() === "") continue;
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      console.error("bad json line, ignoring");
      continue;
    }
    if (msg.type === "hello") {
      warmup = typeof msg.warmup_bars === "number" ? msg.warmup_bars : 0;
      continue;
    }
    if (msg.type === "done") break;
    if (msg.type !== "batch") {
      console.error(`unknown message type: ${String(msg.type)}`);
      continue;
    }
    const seq: number = msg.seq;
    const bars: any[] = Array.isArray(msg.bars) ? msg.bars : [];
    const bar = bars.find((b) => b.symbol === CFG.market);
    if (bar !== undefined && typeof bar.c === "string") {
      const px = BigInt(bar.c);
      entry.feed(px);
      exit.feed(px);
    }
    const orders: any[] = [];
    if (seq >= warmup && bar !== undefined) {
      const order = decide(seq, bookOf(msg), entry, exit);
      if (order !== null) orders.push(order);
    }
    process.stdout.write(JSON.stringify({ type: "reply", seq, orders }) + "\n");
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
