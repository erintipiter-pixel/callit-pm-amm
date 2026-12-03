# CallIt — prediction markets on pm-AMM

CallIt is a working prediction-market app on Solana devnet. Anyone can open it,
create a YES/NO market, and trade against the pm-AMM curve in one tap — no
wallet install, no signup. A burner wallet is created in your browser and
funded with test mUSDC from the pm-AMM faucet, so the first trade is seconds
away.

Everything price-related runs through the pm-AMM program built by PREDICT
(program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`, the same ID on devnet
and mainnet). CallIt has no pricing logic of its own and no backend database:
market state, quotes, trades, and settlement all happen on-chain via the
official `@pm-amm/sdk`. The collateral on devnet is mock USDC
(`3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`), which has no real value.

## What you can do

- Browse live markets with prices read straight from on-chain reserves.
- Trade YES or NO against the curve. The trade box shows an exact quote
  (computed the way the program computes it, 2% fee included) before you sign.
- Create your own market: a question, a duration, a starting price, and seed
  liquidity. Market creators earn half of the 2% swap fee.
- Redeem YES+NO pairs for exactly 1 mUSDC at any time, and claim winnings
  after a market resolves.
- Watch a market you created resolve: creators resolve their own markets
  after expiry, and winners claim from the pool.

## Why pm-AMM

Prediction markets need a market maker that is always there, quotes a fair
price near 50%, and does not get wiped out when the market expires. pm-AMM
(Moallemi & Robinson, Paradigm 2024) is designed around exactly those three
problems:

- Against an **order book**, a fresh market has no makers and no liquidity, so
  early users get terrible prices or nobody to trade with. pm-AMM quotes from
  the first second, seeded by a single liquidity deposit.
- Against **LMSR**, liquidity is spread evenly across all prices, so most of
  it sits where nobody trades. pm-AMM concentrates liquidity around the
  current price and lets it decay as expiry approaches (uniform LVR), which
  keeps spreads tight where trading actually happens.
- Against a **constant-product AMM**, the pool can end a market holding a
  large pile of the worthless side. pm-AMM's time-decaying liquidity is built
  so LPs are not left holding the bag at expiry.
- Against **parimutuel** pools, there is no tradable price at all until the
  end — you cannot exit a position. On pm-AMM every position is a token you
  can sell back to the curve whenever you want.

Because the AMM is the product's only pricing engine, the SPARK bounty
requirement (pm-AMM as a core part, not a side feature) is satisfied by
construction: remove pm-AMM and CallIt has no prices, no trades, and no
settlement.

## How it works

- `src/lib/quote.ts` — current market state and exact swap quotes. On-chain
  reserves are stored as of the last accrual, so they are rescaled to "now"
  before quoting; quoting stale reserves over-promises output and the swap
  fails on slippage.
- `src/lib/burner.ts` — the browser burner wallet and faucet funding.
- `src/app/market/[pda]` — market detail, price chart, trade box, positions,
  pair redemption, resolution, and claims.
- `scripts/` — Node scripts (CommonJS, because `@anchor-lang/core` is CJS)
  that run the full market lifecycle against devnet with a throwaway builder
  wallet and record the transaction signatures.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

Optional: set `NEXT_PUBLIC_RPC_URL` to your own devnet RPC. The public devnet
RPC rate-limits hard, so the market page polls every 20 seconds and the market
list every 60 seconds, and polling pauses when the tab is hidden.

## Honest limitations

- Markets are resolved manually by their creator. There is no oracle yet; an
  oracle adapter (Pyth or Switchboard) is the obvious next step, and the
  description field of every market says who resolves it.
- This runs on devnet with test funds. The pm-AMM program itself is unaudited
  and its mainnet deployment is described by its authors as a trust-based
  proof of concept, so nothing here should be pointed at real money as-is.
- Price history in the UI is collected in your browser session; there is no
  indexer behind this app yet.

## Credits

Built on the pm-AMM by PREDICT / Spark — program, SDK, faucet, and docs at
https://predict-pm-amm.dev and https://github.com/sparkfun-labs/pm-amm
(MIT). Theory: Moallemi & Robinson, "pm-AMM: A Uniform AMM for Prediction
Markets", Paradigm, 2024. This app is an independent project that uses pm-AMM
as a dependency; it is not a fork of the reference app.
