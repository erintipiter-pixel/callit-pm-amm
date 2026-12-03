// Shared helpers for the devnet verification scripts (CommonJS on purpose:
// @anchor-lang/core is CJS, so the SDK's ESM build fails under raw Node).
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const { capitalPhi, phi, i80f48ToNumber } = require("@pm-amm/sdk/math");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"); // devnet mUSDC
const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";
const EVIDENCE_FILE = path.join(__dirname, "evidence.json");

function loadBuilder() {
  const envPath = path.join(__dirname, "..", ".env.local");
  const text = fs.readFileSync(envPath, "utf8");
  const line = text.split("\n").find((l) => l.startsWith("BUILDER_SECRET_KEY="));
  if (!line) throw new Error("BUILDER_SECRET_KEY missing in .env.local");
  const secret = JSON.parse(line.slice("BUILDER_SECRET_KEY=".length));
  return Keypair.fromSecretKey(Uint8Array.from(secret));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Confirm a signature by polling getSignatureStatuses over HTTP.
 * Needed in this sandbox: the proxy breaks wss, so web3.js's websocket-based
 * confirmTransaction times out even for transactions that land fine.
 */
async function confirmSig(conn, sig, timeoutMs = 90_000) {
  const start = Date.now();
  for (;;) {
    const st = await conn.getSignatureStatuses([sig]);
    const v = st.value[0];
    if (v) {
      if (v.err) throw new Error(`tx ${sig} failed on-chain: ${JSON.stringify(v.err)}`);
      if (v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized") return v;
    }
    if (Date.now() - start > timeoutMs) throw new Error(`confirm timeout for ${sig}`);
    await sleep(2000);
  }
}

function makeClient() {
  const conn = new Connection(RPC, "confirmed");
  // Route all confirmation (ours + Anchor's internals) through HTTP polling.
  conn.confirmTransaction = async (strategy) => {
    const sig = typeof strategy === "string" ? strategy : strategy.signature;
    await confirmSig(conn, sig);
    return { context: { slot: 0 }, value: { err: null } };
  };
  const kp = loadBuilder();
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
  return { conn, kp, client };
}

async function usdcBalance(conn, owner) {
  const ata = getAssociatedTokenAddressSync(USDC_MINT, owner);
  try {
    return Number((await conn.getTokenAccountBalance(ata)).value.uiAmount);
  } catch {
    return 0;
  }
}

async function tokenBalance(conn, mint, owner) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    return Number((await conn.getTokenAccountBalance(ata)).value.amount);
  } catch {
    return 0;
  }
}

async function ensureFunds(conn, kp) {
  let usdc = await usdcBalance(conn, kp.publicKey);
  if (usdc < 500) {
    console.log("claiming 1,000 mUSDC from the faucet…");
    const res = await fetch(FAUCET, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: kp.publicKey.toBase58() }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(`faucet ${res.status}: ${body.error}`);
    await confirmSig(conn, body.signature);
    console.log(`faucet tx ${body.signature} (sol drip: ${body.sol ?? 0})`);
    usdc = await usdcBalance(conn, kp.publicKey);
  }
  let sol = (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
  if (sol < 0.2) {
    console.log(`SOL low (${sol}), requesting airdrop…`);
    const sig = await conn.requestAirdrop(kp.publicKey, 2 * LAMPORTS_PER_SOL);
    await confirmSig(conn, sig);
    sol = (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
  }
  console.log(`funds: ${sol.toFixed(3)} SOL · ${usdc} mUSDC`);
  return { sol, usdc };
}

// ---- pm-AMM curve math (same equations as src/lib/quote.ts) ----
const FEE_BPS = 200;
const Z_CLAMP = 5.9;

function marketState(m, now = Math.floor(Date.now() / 1000)) {
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const secondsLeft = Math.max(endTs - now, 0);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const lLast = lZero * Math.sqrt(Math.max(endTs - m.lastAccrualTs.toNumber(), 1));
  const scale = lLast > 0 ? lEff / lLast : 0;
  const x = i80f48ToNumber(m.reserveYes) * scale;
  const y = i80f48ToNumber(m.reserveNo) * scale;
  const winner = m.winningSide === 1 ? "yes" : m.winningSide === 2 ? "no" : null;
  const price = winner ? (winner === "yes" ? 1 : 0) : lEff > 0 ? capitalPhi((y - x) / lEff) : 0.5;
  return { x, y, lEff, price, secondsLeft, expired: secondsLeft === 0, resolved: m.resolved, winner };
}

const base = (u) => u * capitalPhi(u) + phi(u);
function solveU(f, target, increasing) {
  let lo = -40, hi = 40;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (increasing ? f(mid) < target : f(mid) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
const xFromY = (y, L) => y - L * solveU(base, y / L, true);
const yFromX = (x, L) => x + solveU((v) => base(v) - v, x / L, false) * L;

function curveOut(s, dir, dIn) {
  const { x, y, lEff: L } = s;
  const clampZ = (z) => Math.max(-Z_CLAMP, Math.min(Z_CLAMP, z));
  switch (dir) {
    case "usdcToYes": return dIn + (x - xFromY(y + dIn, L));
    case "usdcToNo": return dIn + (y - yFromX(x + dIn, L));
    case "yesToUsdc": return y - L * base(clampZ((y - x - dIn) / L));
    case "noToUsdc": { const z = clampZ((y - x + dIn) / L); return x - L * (base(z) - z); }
    case "yesToNo": return y - yFromX(x + dIn, L);
    case "noToYes": return x - xFromY(y + dIn, L);
  }
}

function quoteSwap(m, direction, amountIn, now) {
  const s = marketState(m, now);
  if (s.resolved || s.expired) throw new Error("market resolved/expired");
  const usdcIn = direction === "usdcToYes" || direction === "usdcToNo";
  const usdcOut = direction === "yesToUsdc" || direction === "noToUsdc";
  const feeIn = usdcIn ? Math.floor((amountIn * FEE_BPS) / 10_000) : 0;
  const gross = Math.max(Math.floor(curveOut(s, direction, amountIn - feeIn)), 0);
  const feeOut = usdcOut ? Math.floor((gross * FEE_BPS) / 10_000) : 0;
  return { out: gross - feeOut, fee: feeIn + feeOut };
}

const minOutput = (q, bps = 100) => Math.floor((q.out * (10_000 - bps)) / 10_000);

function readEvidence() {
  try {
    return JSON.parse(fs.readFileSync(EVIDENCE_FILE, "utf8"));
  } catch {
    return {};
  }
}
function writeEvidence(patch) {
  const all = { ...readEvidence(), ...patch };
  fs.writeFileSync(EVIDENCE_FILE, JSON.stringify(all, null, 2));
  return all;
}

module.exports = {
  RPC, PROGRAM_ID, USDC_MINT,
  makeClient, ensureFunds, usdcBalance, tokenBalance, confirmSig,
  marketState, quoteSwap, minOutput, readEvidence, writeEvidence,
};
