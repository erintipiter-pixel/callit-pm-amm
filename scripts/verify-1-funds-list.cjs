// Step 1: fund the builder wallet from the devnet faucet and list markets.
const { makeClient, ensureFunds, marketState, writeEvidence } = require("./common.cjs");

async function main() {
  const { conn, kp, client } = makeClient();
  console.log(`builder wallet ${kp.publicKey.toBase58()}`);
  await ensureFunds(conn, kp);

  const all = await client.fetchAllMarkets(443);
  const now = Math.floor(Date.now() / 1000);
  let live = 0;
  for (const { account } of all) {
    const s = marketState(account, now);
    if (!account.resolved && s.secondsLeft > 0) live++;
  }
  console.log(`fetchAllMarkets(443): ${all.length} markets total, ${live} live`);
  for (const { publicKey, account } of all.slice(0, 3)) {
    const s = marketState(account, now);
    const name = Buffer.from(account.name).toString("utf8").replace(/\0+$/, "");
    console.log(`  ${publicKey.toBase58()} "${name}" YES ${(s.price * 100).toFixed(1)}% left ${s.secondsLeft}s`);
  }
  writeEvidence({ builderWallet: kp.publicKey.toBase58(), marketsSeen: all.length, marketsLive: live });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
