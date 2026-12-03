// Devnet-only configuration for the pm-AMM program (PREDICT).
// The program ID is identical on devnet and mainnet, so the collateral mint
// and RPC below are what keep this app on devnet. There is deliberately no
// mainnet option anywhere in this codebase.
import { PublicKey } from "@solana/web3.js";

export const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";

export const PROGRAM_ID = new PublicKey(
  "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
);

// Mock USDC on devnet (6 decimals). NOT the real USDC mint.
export const MUSDC_MINT = new PublicKey(
  "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
);

export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";

export const BURNER_STORAGE_KEY = "callit-pmamm-burner-v1";

export const POLL_MS = 20_000;

/** The market list reads every market account (~4,260 on devnet), so poll it less often. */
export const LIST_POLL_MS = 60_000;

export function explorerTx(sig: string): string {
  return `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
}

export function explorerAccount(addr: string): string {
  return `https://explorer.solana.com/address/${addr}?cluster=devnet`;
}
