"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { MarketAccount } from "@pm-amm/sdk";
import { useBurner } from "@/components/BurnerProvider";
import { createReadClient } from "@/lib/burner";
import { LIST_POLL_MS } from "@/lib/config";
import { marketName, marketState } from "@/lib/quote";
import { fmtPct, fmtTimeLeft, fmtUsdc } from "@/lib/format";
import { poolValue } from "@pm-amm/sdk/math";

interface Row {
  pda: string;
  account: MarketAccount;
  name: string;
  price: number;
  secondsLeft: number;
  pool: number;
}

export default function HomePage() {
  const { connection } = useBurner();
  const readClient = useMemo(() => createReadClient(connection), [connection]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [ended, setEnded] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const all = await readClient.fetchAllMarkets(443);
        if (cancelled) return;
        const now = Math.floor(Date.now() / 1000);
        const live: Row[] = [];
        const done: Row[] = [];
        for (const { publicKey, account } of all) {
          const s = marketState(account, now);
          const row: Row = {
            pda: publicKey.toBase58(),
            account,
            name: marketName(account) || `Market #${account.marketId.toString()}`,
            price: s.price,
            secondsLeft: s.secondsLeft,
            pool: poolValue(s.price, s.lEff),
          };
          if (account.resolved) done.push(row);
          else if (s.secondsLeft > 0) live.push(row);
          else done.push(row);
        }
        live.sort((a, b) => a.secondsLeft - b.secondsLeft);
        setRows(live);
        setEnded(done.slice(0, 10));
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    };
    load();
    const id = setInterval(() => {
      if (!document.hidden) load();
    }, LIST_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [readClient]);

  return (
    <div>
      <h1 className="text-2xl font-bold text-zinc-50">Prediction markets</h1>
      <p className="mt-1 max-w-2xl text-sm text-zinc-400">
        Every price below comes straight from the pm-AMM curve on Solana devnet. Pick a
        market, take a side, and trade against the curve — no order book, no counterparty
        to wait for. Your browser wallet already holds test mUSDC.
      </p>

      {error && (
        <div className="mt-4 rounded-lg border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-300">
          Could not load markets: {error}
        </div>
      )}
      {rows === null && !error && <p className="mt-6 text-sm text-zinc-500">Loading markets from devnet…</p>}
      {rows !== null && rows.length === 0 && (
        <p className="mt-6 text-sm text-zinc-500">
          No live markets right now. <Link className="text-emerald-400 hover:underline" href="/create">Create the first one</Link>.
        </p>
      )}

      <div className="mt-6 grid gap-3">
        {rows?.map((r) => (
          <Link
            key={r.pda}
            href={`/market/${r.pda}`}
            className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-5 py-4 transition hover:border-emerald-700"
          >
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-medium text-zinc-100">{r.name}</span>
              <span className="shrink-0 text-xs text-zinc-500">{fmtTimeLeft(r.secondsLeft)}</span>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded bg-zinc-800">
                <div className="h-full bg-emerald-500" style={{ width: `${(r.price * 100).toFixed(1)}%` }} />
              </div>
              <span className="w-20 text-right text-sm font-semibold text-emerald-400">
                YES {fmtPct(r.price)}
              </span>
            </div>
            <div className="mt-2 text-xs text-zinc-500">
              Pool ≈ {fmtUsdc(r.pool)} mUSDC · Market #{r.account.marketId.toString()}
            </div>
          </Link>
        ))}
      </div>

      {ended.length > 0 && (
        <>
          <h2 className="mt-10 text-lg font-semibold text-zinc-200">Ended &amp; resolved</h2>
          <div className="mt-3 grid gap-2">
            {ended.map((r) => (
              <Link
                key={r.pda}
                href={`/market/${r.pda}`}
                className="rounded-lg border border-zinc-900 bg-zinc-950 px-4 py-3 text-sm text-zinc-400 transition hover:border-zinc-700"
              >
                <span className="text-zinc-300">{r.name}</span>
                <span className="float-right">
                  {r.account.resolved
                    ? `Resolved ${r.account.winningSide === 1 ? "YES" : "NO"}`
                    : "Ended, awaiting resolution"}
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
