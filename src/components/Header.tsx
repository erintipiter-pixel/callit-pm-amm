"use client";
import Link from "next/link";
import { useBurner } from "./BurnerProvider";
import { shortAddr } from "@/lib/format";
import { explorerAccount } from "@/lib/config";

export function Header() {
  const { publicKey, balances, status, error } = useBurner();
  return (
    <header className="border-b border-zinc-800 bg-zinc-950/80 backdrop-blur sticky top-0 z-10">
      <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3">
        <Link href="/" className="text-lg font-bold tracking-tight text-zinc-50">
          Call<span className="text-emerald-400">It</span>
        </Link>
        <nav className="flex gap-4 text-sm text-zinc-300">
          <Link href="/" className="hover:text-white">Markets</Link>
          <Link href="/create" className="hover:text-white">Create market</Link>
          <Link href="/portfolio" className="hover:text-white">My positions</Link>
        </nav>
        <div className="ml-auto text-right text-xs leading-tight text-zinc-400">
          {status === "loading" || status === "funding" ? (
            <span>Setting up your devnet wallet…</span>
          ) : publicKey ? (
            <>
              <div>
                Burner wallet{" "}
                <a
                  className="text-emerald-400 hover:underline"
                  href={explorerAccount(publicKey.toBase58())}
                  target="_blank"
                  rel="noreferrer"
                >
                  {shortAddr(publicKey.toBase58())}
                </a>{" "}
                · devnet
              </div>
              <div>
                {balances
                  ? `${balances.usdc.toLocaleString("en-US", { maximumFractionDigits: 2 })} mUSDC · ${balances.sol.toFixed(3)} SOL`
                  : "…"}
              </div>
              {status === "error" && error ? (
                <div className="text-amber-400">Faucet: {error}</div>
              ) : null}
            </>
          ) : (
            <span>Wallet unavailable</span>
          )}
        </div>
      </div>
    </header>
  );
}
