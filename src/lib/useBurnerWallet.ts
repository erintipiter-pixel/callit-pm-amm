"use client";
/**
 * React hook: a funded devnet burner wallet plus a signing pm-AMM client.
 *
 *   const { client, publicKey, balances, status, refresh } = useBurnerWallet();
 *   await client?.send.swap(market, "usdcToYes", 5_000_000, minOut);
 *   refresh();
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import type { PmAmmClient } from "@pm-amm/sdk";
import {
  createBurnerClient,
  ensureFunded,
  getBalances,
  loadOrCreateBurner,
  resetBurner,
  type Balances,
} from "./burner";
import { RPC_URL } from "./config";

export type BurnerStatus = "loading" | "funding" | "ready" | "error";

export interface BurnerWallet {
  publicKey: PublicKey | null;
  client: PmAmmClient | null;
  connection: Connection;
  balances: Balances | null;
  status: BurnerStatus;
  error: string | null;
  refresh: () => Promise<void>;
  reset: () => void;
}

export function useBurnerWallet(): BurnerWallet {
  const connection = useMemo(() => new Connection(RPC_URL, "confirmed"), []);
  const [keypair, setKeypair] = useState<Keypair | null>(null);
  const [balances, setBalances] = useState<Balances | null>(null);
  const [status, setStatus] = useState<BurnerStatus>("loading");
  const [error, setError] = useState<string | null>(null);

  // localStorage only exists in the browser: create/load after mount.
  useEffect(() => setKeypair(loadOrCreateBurner()), []);

  const client = useMemo(
    () => (keypair ? createBurnerClient(connection, keypair) : null),
    [connection, keypair],
  );

  // Fund on first load (and whenever the wallet changes), if it is low.
  useEffect(() => {
    if (!keypair) return;
    let cancelled = false;
    setStatus("funding");
    ensureFunded(connection, keypair.publicKey)
      .then(({ balances, fund }) => {
        if (cancelled) return;
        setBalances(balances);
        const empty = balances.sol === 0 || balances.usdc === 0;
        if (fund && !fund.funded && empty) {
          setError(fund.reason);
          setStatus("error");
        } else {
          setError(null);
          setStatus("ready");
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setStatus("error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [connection, keypair]);

  const refresh = useCallback(async () => {
    if (keypair) setBalances(await getBalances(connection, keypair.publicKey));
  }, [connection, keypair]);

  // Keypair.publicKey returns a new PublicKey on every access; memoize it so
  // effects depending on it do not re-run on every render.
  const publicKey = useMemo(() => keypair?.publicKey ?? null, [keypair]);

  const reset = useCallback(() => {
    resetBurner();
    setKeypair(loadOrCreateBurner());
  }, []);

  return { publicKey, client, connection, balances, status, error, refresh, reset };
}
