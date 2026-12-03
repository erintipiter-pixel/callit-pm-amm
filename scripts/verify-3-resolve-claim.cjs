// Step 3: after the demo market expires, resolve it (as its authority) to YES
// and claim winnings for the YES tokens the builder still holds.
const { PublicKey } = require("@solana/web3.js");
const {
  makeClient, usdcBalance, tokenBalance, marketState, readEvidence, writeEvidence,
} = require("./common.cjs");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const ev = readEvidence();
  if (!ev.demoMarket) throw new Error("no demo market in evidence.json — run verify-2 first");
  const { conn, kp, client } = makeClient();
  const market = new PublicKey(ev.demoMarket.pda);

  let m = await client.fetchMarket(market);
  const waitS = m.endTs.toNumber() - Math.floor(Date.now() / 1000) + 5;
  if (waitS > 0) {
    console.log(`waiting ${waitS}s for the demo market to end…`);
    await sleep(waitS * 1000);
  }
  m = await client.fetchMarket(market);
  console.log(`expired: ${marketState(m).expired}, resolved: ${m.resolved}`);

  const txs = { ...(ev.txs || {}) };
  if (!m.resolved) {
    txs.resolveDemo = await client.send.resolveMarket(market, "yes");
    console.log(`resolveMarket(YES) tx ${txs.resolveDemo}`);
  }
  const yesBal = await tokenBalance(conn, client.yesMint(market), kp.publicKey);
  const before = await usdcBalance(conn, kp.publicKey);
  console.log(`YES balance ${yesBal / 1e6} · mUSDC before claim ${before}`);
  if (yesBal > 0) {
    txs.claimDemo = await client.send.claimWinnings(market);
    const after = await usdcBalance(conn, kp.publicKey);
    console.log(`claimWinnings tx ${txs.claimDemo} · mUSDC ${before} -> ${after}`);
    writeEvidence({ txs, claimDelta: after - before, resolvedAs: "yes" });
  } else {
    writeEvidence({ txs, resolvedAs: "yes" });
    console.log("no YES tokens left to claim (all redeemed?)");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
