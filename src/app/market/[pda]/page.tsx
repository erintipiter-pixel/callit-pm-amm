"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import type { MarketAccount, SwapDirection } from "@pm-amm/sdk";
import { useBurner } from "@/components/BurnerProvider";
import { createReadClient } from "@/lib/burner";
import { explorerTx, POLL_MS } from "@/lib/config";
import { marketName, marketState, minOutput, quoteSwap, type SwapQuote } from "@/lib/quote";
import { fmtPct, fmtTimeLeft, fmtTokens, fmtUsdc, parseAmount } from "@/lib/format";

type Mode = "buyYes" | "buyNo" | "sellYes" | "sellNo";
const DIRECTION: Record<Mode, SwapDirection> = {
  buyYes: "usdcToYes",
  buyNo: "usdcToNo",
  sellYes: "yesToUsdc",
  sellNo: "noToUsdc",
};

async function tokenBalance(
  connection: import("@solana/web3.js").Connection,
  mint: PublicKey,
  owner: PublicKey,
): Promise<number> {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    const b = await connection.getTokenAccountBalance(ata);
    return Number(b.value.amount);
  } catch {
    return 0;
  }
}

export default function MarketPage() {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading market…</p>}>
      <MarketInner />
    </Suspense>
  );
}

function MarketInner() {
  const params = useParams<{ pda: string }>();
  const pda = useMemo(() => {
    try {
      return new PublicKey(params.pda);
    } catch {
      return null;
    }
  }, [params.pda]);

  const { connection, client, publicKey, refresh } = useBurner();
  const readClient = useMemo(() => createReadClient(connection), [connection]);

  const [market, setMarket] = useState<MarketAccount | null>(null);
  const [history, setHistory] = useState<{ t: number; p: number }[]>([]);
  const [yesBal, setYesBal] = useState(0);
  const [noBal, setNoBal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<Mode>("buyYes");
  const [amount, setAmount] = useState("10");
  const [busy, setBusy] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<string | null>(null);
  const [redeemAmt, setRedeemAmt] = useState("");
  const lastPrice = useRef<number | null>(null);

  const load = useCallback(async () => {
    if (!pda) return;
    try {
      const m = await readClient.fetchMarket(pda);
      if (!m) {
        setError("Market not found on devnet.");
        return;
      }
      setMarket(m);
      const s = marketState(m);
      if (lastPrice.current !== s.price) {
        lastPrice.current = s.price;
        setHistory((h) => [...h.slice(-199), { t: Date.now(), p: s.price }]);
      }
      if (publicKey) {
        const [y, n] = await Promise.all([
          tokenBalance(connection, readClient.yesMint(pda), publicKey),
          tokenBalance(connection, readClient.noMint(pda), publicKey),
        ]);
        setYesBal(y);
        setNoBal(n);
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [pda, readClient, connection, publicKey]);

  useEffect(() => {
    load();
    const id = setInterval(() => {
      if (!document.hidden) load();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  const state = market ? marketState(market) : null;
  const amountRaw = parseAmount(amount);
  let quote: SwapQuote | null = null;
  let quoteError: string | null = null;
  if (market && state && !state.expired && !state.resolved && amountRaw) {
    try {
      quote = quoteSwap(market, DIRECTION[mode], amountRaw);
    } catch (e) {
      quoteError = e instanceof Error ? e.message : String(e);
    }
  }

  const isBuy = mode === "buyYes" || mode === "buyNo";
  const maxSell = mode === "sellYes" ? yesBal : noBal;

  async function doSwap() {
    if (!client || !pda || !quote || !amountRaw) return;
    setBusy("swap");
    setLastTx(null);
    try {
      const sig = await client.send.swap(pda, DIRECTION[mode], amountRaw, minOutput(quote));
      setLastTx(sig);
      await load();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function doRedeem() {
    if (!client || !pda) return;
    const raw = parseAmount(redeemAmt);
    if (!raw) return;
    setBusy("redeem");
    setLastTx(null);
    try {
      const sig = await client.send.redeemPair(pda, raw);
      setLastTx(sig);
      await load();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function doResolve(side: "yes" | "no") {
    if (!client || !pda) return;
    setBusy("resolve");
    setLastTx(null);
    try {
      const sig = await client.send.resolveMarket(pda, side);
      setLastTx(sig);
      await load();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function doClaim() {
    if (!client || !pda) return;
    setBusy("claim");
    setLastTx(null);
    try {
      const sig = await client.send.claimWinnings(pda);
      setLastTx(sig);
      await load();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  if (!pda) return <p className="text-red-300">Invalid market address.</p>;
  if (!market || !state)
    return <p className="text-sm text-zinc-500">{error ?? "Loading market…"}</p>;

  const isAuthority = publicKey && market.authority.equals(publicKey);
  const winnerBal = state.winner === "yes" ? yesBal : state.winner === "no" ? noBal : 0;
  const pairMax = Math.min(yesBal, noBal);

  // Simple SVG price chart from this session's polling history.
  const chart = (() => {
    if (history.length < 2) return null;
    const w = 640;
    const h = 120;
    const pts = history
      .map((pt, i) => `${((i / (history.length - 1)) * w).toFixed(1)},${(h - pt.p * h).toFixed(1)}`)
      .join(" ");
    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full" preserveAspectRatio="none">
        <polyline points={pts} fill="none" stroke="#34d399" strokeWidth="2" />
      </svg>
    );
  })();

  return (
    <div>
      <Link href="/" className="text-sm text-zinc-400 hover:text-white">← All markets</Link>
      <h1 className="mt-2 text-2xl font-bold text-zinc-50">{marketName(market)}</h1>
      <div className="mt-1 text-sm text-zinc-400">
        Market #{market.marketId.toString()} ·{" "}
        {state.resolved
          ? `Resolved ${state.winner?.toUpperCase()}`
          : state.expired
            ? "Ended, awaiting resolution"
            : fmtTimeLeft(state.secondsLeft)}
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}
      {lastTx && (
        <div className="mt-4 rounded-lg border border-emerald-900 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-300">
          Transaction confirmed:{" "}
          <a className="underline" href={explorerTx(lastTx)} target="_blank" rel="noreferrer">
            view on Solana Explorer (devnet)
          </a>
        </div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-[1fr_340px]">
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
          <div className="flex items-baseline gap-3">
            <span className="text-4xl font-bold text-emerald-400">{fmtPct(state.price)}</span>
            <span className="text-sm text-zinc-400">chance of YES</span>
          </div>
          <div className="mt-4 rounded-lg bg-zinc-950 p-2">
            {chart ?? <p className="p-3 text-xs text-zinc-500">Collecting price history…</p>}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-zinc-500">YES reserve</dt>
              <dd className="text-zinc-200">{fmtTokens(state.x)} tokens</dd>
            </div>
            <div>
              <dt className="text-zinc-500">NO reserve</dt>
              <dd className="text-zinc-200">{fmtTokens(state.y)} tokens</dd>
            </div>
            <div>
              <dt className="text-zinc-500">Ends</dt>
              <dd className="text-zinc-200">
                {new Date(market.endTs.toNumber() * 1000).toLocaleString()}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500">Creator</dt>
              <dd className="font-mono text-xs text-zinc-300">{market.authority.toBase58()}</dd>
            </div>
          </dl>

          <h2 className="mt-6 text-base font-semibold text-zinc-100">Your position</h2>
          <div className="mt-2 flex gap-6 text-sm text-zinc-300">
            <span>YES: <b className="text-emerald-400">{fmtTokens(yesBal)}</b></span>
            <span>NO: <b className="text-rose-400">{fmtTokens(noBal)}</b></span>
          </div>

          {pairMax > 0 && !state.resolved && (
            <div className="mt-4 rounded-lg border border-zinc-800 p-3">
              <p className="text-sm text-zinc-300">
                A YES + NO pair always redeems for exactly 1 mUSDC, whatever happens.
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  value={redeemAmt}
                  onChange={(e) => setRedeemAmt(e.target.value)}
                  placeholder={`pairs (max ${fmtTokens(pairMax)})`}
                  className="w-44 rounded bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none ring-emerald-700 focus:ring"
                />
                <button
                  onClick={doRedeem}
                  disabled={busy !== null}
                  className="rounded bg-zinc-700 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-600 disabled:opacity-50"
                >
                  {busy === "redeem" ? "Redeeming…" : "Redeem pairs"}
                </button>
              </div>
            </div>
          )}

          {state.resolved && winnerBal > 0 && (
            <button
              onClick={doClaim}
              disabled={busy !== null}
              className="mt-4 rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busy === "claim" ? "Claiming…" : `Claim ${fmtTokens(winnerBal)} mUSDC in winnings`}
            </button>
          )}

          {state.expired && !state.resolved && isAuthority && (
            <div className="mt-4 rounded-lg border border-amber-900 bg-amber-950/30 p-3">
              <p className="text-sm text-amber-200">
                You created this market, so you resolve it. Pick the side that actually
                happened:
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  onClick={() => doResolve("yes")}
                  disabled={busy !== null}
                  className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  Resolve YES
                </button>
                <button
                  onClick={() => doResolve("no")}
                  disabled={busy !== null}
                  className="rounded bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  Resolve NO
                </button>
              </div>
            </div>
          )}
        </section>

        <aside className="h-fit rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
          <h2 className="text-base font-semibold text-zinc-100">Trade against the pm-AMM</h2>
          {state.resolved || state.expired ? (
            <p className="mt-3 text-sm text-zinc-400">Trading is closed for this market.</p>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-4 gap-1 text-xs">
                {(Object.keys(DIRECTION) as Mode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={`rounded px-2 py-2 font-medium ${
                      mode === m
                        ? m.includes("Yes")
                          ? "bg-emerald-600 text-white"
                          : "bg-rose-600 text-white"
                        : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                    }`}
                  >
                    {m === "buyYes" ? "Buy YES" : m === "buyNo" ? "Buy NO" : m === "sellYes" ? "Sell YES" : "Sell NO"}
                  </button>
                ))}
              </div>
              <label className="mt-4 block text-xs text-zinc-400">
                Amount ({isBuy ? "mUSDC" : "tokens"})
                {!isBuy && (
                  <button
                    className="float-right text-emerald-400 hover:underline"
                    onClick={() => setAmount(String(maxSell / 1_000_000))}
                  >
                    max {fmtTokens(maxSell)}
                  </button>
                )}
              </label>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                inputMode="decimal"
                className="mt-1 w-full rounded bg-zinc-950 px-3 py-2 text-zinc-100 outline-none ring-emerald-700 focus:ring"
              />
              {quote ? (
                <dl className="mt-3 space-y-1 text-sm text-zinc-300">
                  <div className="flex justify-between">
                    <dt>You receive ≈</dt>
                    <dd className="font-medium text-zinc-100">
                      {fmtTokens(quote.out)} {isBuy ? "tokens" : "mUSDC"}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Swap fee (2%)</dt>
                    <dd>{fmtUsdc(quote.fee)} mUSDC</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Average price</dt>
                    <dd>{fmtPct(quote.avgPrice)}</dd>
                  </div>
                  <p className="pt-1 text-xs text-zinc-500">
                    Quote is computed from the live curve with a 1% slippage bound. Half the
                    fee goes to the market creator, half to the protocol.
                  </p>
                </dl>
              ) : (
                <p className="mt-3 text-sm text-zinc-500">{quoteError ?? "Enter an amount to see a quote."}</p>
              )}
              <button
                onClick={doSwap}
                disabled={busy !== null || !quote || !client}
                className="mt-4 w-full rounded bg-emerald-600 px-4 py-2.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {busy === "swap" ? "Swapping…" : client ? "Swap" : "Wallet loading…"}
              </button>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
