"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import type { MarketAccount } from "@pm-amm/sdk";
import { useBurner } from "@/components/BurnerProvider";
import { createReadClient } from "@/lib/burner";
import { marketName, marketState } from "@/lib/quote";
import { fmtPct, fmtTokens } from "@/lib/format";

/** SPL token account amount (u64 at byte offset 64) from raw account data. */
function tokenAmount(data: Buffer | Uint8Array): number {
  if (data.length < 72) return 0;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return Number(view.getBigUint64(64, true));
}

interface Position {
  pda: string;
  name: string;
  yes: number;
  no: number;
  resolved: boolean;
  winner: "yes" | "no" | null;
  claimable: number;
}

export default function PortfolioPage() {
  const { connection, publicKey, balances } = useBurner();
  const readClient = useMemo(() => createReadClient(connection), [connection]);
  const [positions, setPositions] = useState<Position[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!publicKey) return;
    try {
      const all = await readClient.fetchAllMarkets(443);
      // One batched RPC call for every YES/NO token account of this wallet.
      const atas = all.flatMap(({ publicKey: pda }) => [
        getAssociatedTokenAddressSync(readClient.yesMint(pda), publicKey),
        getAssociatedTokenAddressSync(readClient.noMint(pda), publicKey),
      ]);
      // Batched RPC calls of at most 100 accounts each — the public devnet
      // RPC rejects a single getMultipleAccountsInfo for all ~886 ATAs
      // (HTTP 413 "Request body too large").
      const infos: (import("@solana/web3.js").AccountInfo<Buffer> | null)[] = [];
      for (let i = 0; i < atas.length; i += 100) {
        const chunk = await connection.getMultipleAccountsInfo(atas.slice(i, i + 100));
        infos.push(...chunk);
      }
      const out: Position[] = [];
      all.forEach(({ publicKey: pda, account }: { publicKey: import("@solana/web3.js").PublicKey; account: MarketAccount }, i) => {
        const yes = infos[2 * i]?.data ? tokenAmount(infos[2 * i]!.data) : 0;
        const no = infos[2 * i + 1]?.data ? tokenAmount(infos[2 * i + 1]!.data) : 0;
        if (yes === 0 && no === 0) return;
        const s = marketState(account);
        out.push({
          pda: pda.toBase58(),
          name: marketName(account) || `Market #${account.marketId.toString()}`,
          yes,
          no,
          resolved: account.resolved,
          winner: s.winner,
          claimable: s.winner === "yes" ? yes : s.winner === "no" ? no : 0,
        });
      });
      setPositions(out);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [connection, publicKey, readClient]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <h1 className="text-2xl font-bold text-zinc-50">My positions</h1>
      <p className="mt-1 text-sm text-zinc-400">
        Burner wallet balances:{" "}
        {balances
          ? `${balances.usdc.toLocaleString("en-US", { maximumFractionDigits: 2 })} mUSDC · ${balances.sol.toFixed(3)} devnet SOL`
          : "loading…"}
      </p>

      {error && <p className="mt-4 text-sm text-red-300">{error}</p>}
      {positions === null && !error && (
        <p className="mt-6 text-sm text-zinc-500">Scanning your token accounts…</p>
      )}
      {positions !== null && positions.length === 0 && (
        <p className="mt-6 text-sm text-zinc-500">
          No outcome tokens yet. <Link className="text-emerald-400 hover:underline" href="/">Pick a market</Link> and take a side.
        </p>
      )}

      <div className="mt-6 grid gap-3">
        {positions?.map((p) => (
          <Link
            key={p.pda}
            href={`/market/${p.pda}`}
            className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-5 py-4 transition hover:border-emerald-700"
          >
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-medium text-zinc-100">{p.name}</span>
              <span className="text-xs text-zinc-500">
                {p.resolved ? `resolved ${p.winner?.toUpperCase()}` : "open"}
              </span>
            </div>
            <div className="mt-2 flex gap-6 text-sm text-zinc-300">
              <span>YES: <b className="text-emerald-400">{fmtTokens(p.yes)}</b></span>
              <span>NO: <b className="text-rose-400">{fmtTokens(p.no)}</b></span>
              {p.claimable > 0 && (
                <span className="text-emerald-300">
                  Claimable: {fmtTokens(p.claimable)} mUSDC — open the market to claim
                </span>
              )}
              {!p.resolved && p.yes > 0 && p.no > 0 && (
                <span className="text-zinc-400">
                  {fmtTokens(Math.min(p.yes, p.no))} pairs redeemable now at {fmtPct(1)} of face
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
