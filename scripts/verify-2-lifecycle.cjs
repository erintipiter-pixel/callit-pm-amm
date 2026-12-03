// Step 2: create markets and trade against the pm-AMM on devnet.
// - 1 short "lifecycle" market (expires in ~6 minutes) for resolve+claim proof
// - 2 longer example markets for the app listing
// - buy YES, buy NO (quotes from the curve math), redeem a YES+NO pair
const { PublicKey } = require("@solana/web3.js");
const {
  makeClient, ensureFunds, usdcBalance, tokenBalance,
  marketState, quoteSwap, minOutput, writeEvidence,
} = require("./common.cjs");

async function buy(client, conn, market, m, direction, usdc) {
  const q = quoteSwap(m, direction, usdc * 1_000_000);
  const minOut = minOutput(q);
  const sig = await client.send.swap(market, direction, usdc * 1_000_000, minOut);
  console.log(`${direction} ${usdc} mUSDC -> quote out ${(q.out / 1e6).toFixed(4)} (fee ${(q.fee / 1e6).toFixed(4)}) tx ${sig}`);
  return { sig, quotedOut: q.out, fee: q.fee };
}

async function main() {
  const { conn, kp, client } = makeClient();
  await ensureFunds(conn, kp);
  const ev = { builderWallet: kp.publicKey.toBase58(), txs: {} };

  // --- lifecycle demo market (short) ---
  const demo = await client.send.createMarket({
    name: "Demo lifecycle: this market resolves YES",
    durationSecs: 360,
    initialPriceBps: 5000,
    depositUsdc: 100,
  });
  console.log(`demo market #${demo.marketId} ${demo.marketPda} tx ${demo.signature}`);
  ev.demoMarket = { id: demo.marketId, pda: demo.marketPda };
  ev.txs.createDemoMarket = demo.signature;

  // --- two longer example markets ---
  for (const [key, name, deposit] of [
    ["solMarket", "Will SOL close above $150 on Dec 9?", 150],
    ["btcMarket", "Will BTC close above $100,000 on Dec 9?", 150],
  ]) {
    const r = await client.send.createMarket({
      name, durationSecs: 5 * 24 * 3600, initialPriceBps: 5000, depositUsdc: deposit,
    });
    console.log(`${key} #${r.marketId} ${r.marketPda} tx ${r.signature}`);
    ev[key] = { id: r.marketId, pda: r.marketPda };
    ev.txs[`create_${key}`] = r.signature;
  }

  // --- trades on the demo market ---
  const market = new PublicKey(demo.marketPda);
  let m = await client.fetchMarket(market);
  console.log(`demo price before trades: ${(marketState(m).price * 100).toFixed(2)}% YES`);
  ev.txs.buyYes = (await buy(client, conn, market, m, "usdcToYes", 10)).sig;
  m = await client.fetchMarket(market);
  ev.txs.buyNo = (await buy(client, conn, market, m, "usdcToNo", 10)).sig;
  m = await client.fetchMarket(market);
  console.log(`demo price after trades: ${(marketState(m).price * 100).toFixed(2)}% YES`);

  const yesBal = await tokenBalance(conn, client.yesMint(market), kp.publicKey);
  const noBal = await tokenBalance(conn, client.noMint(market), kp.publicKey);
  console.log(`positions: YES ${yesBal / 1e6} · NO ${noBal / 1e6}`);
  ev.positionsAfterBuys = { yes: yesBal, no: noBal };
  ev.demoEndTs = m.endTs.toNumber();

  // --- redeem 5 YES+NO pairs for 5 mUSDC ---
  const before = await usdcBalance(conn, kp.publicKey);
  ev.txs.redeemPair = await client.send.redeemPair(market, 5_000_000);
  const after = await usdcBalance(conn, kp.publicKey);
  console.log(`redeemPair 5 pairs tx ${ev.txs.redeemPair} · mUSDC ${before} -> ${after}`);
  ev.redeemDelta = after - before;

  writeEvidence(ev);
  console.log("evidence written. Run verify-3 after the demo market ends:", new Date(ev.demoEndTs * 1000).toISOString());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
