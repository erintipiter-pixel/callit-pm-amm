"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useBurner } from "@/components/BurnerProvider";
import { explorerTx } from "@/lib/config";

export default function CreatePage() {
  const { client, balances, refresh } = useBurner();
  const router = useRouter();
  const [name, setName] = useState("");
  const [durationMins, setDurationMins] = useState("1440");
  const [pricePct, setPricePct] = useState("50");
  const [deposit, setDeposit] = useState("100");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ pda: string; sig: string } | null>(null);

  const nameBytes = new TextEncoder().encode(name).length;
  const durationSecs = Math.floor(Number(durationMins) * 60);
  const priceBps = Math.round(Number(pricePct) * 100);
  const depositNum = Number(deposit);

  const problems: string[] = [];
  if (nameBytes < 1 || nameBytes > 64) problems.push("Question must be 1–64 bytes.");
  if (!Number.isFinite(durationSecs) || durationSecs < 300)
    problems.push("Duration must be at least 5 minutes (300 seconds on-chain).");
  if (!Number.isFinite(priceBps) || priceBps < 100 || priceBps > 9900)
    problems.push("Starting YES price must be between 1% and 99%.");
  if (!Number.isFinite(depositNum) || depositNum < 0)
    problems.push("Seed liquidity must be 0 or more.");
  if (balances && depositNum > balances.usdc)
    problems.push(`You only have ${balances.usdc.toFixed(2)} mUSDC in the burner wallet.`);

  async function submit() {
    if (!client || problems.length > 0) return;
    setBusy(true);
    setError(null);
    try {
      const { marketPda, signature } = await client.send.createMarket({
        name,
        durationSecs,
        initialPriceBps: priceBps,
        depositUsdc: depositNum,
      });
      setCreated({ pda: marketPda, sig: signature });
      await refresh();
      router.push(`/market/${marketPda}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-bold text-zinc-50">Create a market</h1>
      <p className="mt-1 text-sm text-zinc-400">
        Your question becomes a YES/NO market priced by the pm-AMM curve. The seed
        liquidity you deposit is what traders trade against; you earn half of the 2% swap
        fee. When the market ends, you (the creator) resolve it — pick the side that
        actually happened, honestly, because winners claim against the pool.
      </p>

      <div className="mt-6 space-y-4">
        <div>
          <label className="text-sm text-zinc-300">Question ({nameBytes}/64 bytes)</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Will SOL close above $150 on Dec 9?"
            className="mt-1 w-full rounded bg-zinc-900 px-3 py-2 text-zinc-100 outline-none ring-emerald-700 focus:ring"
          />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-sm text-zinc-300">Duration (minutes)</label>
            <input
              value={durationMins}
              onChange={(e) => setDurationMins(e.target.value)}
              inputMode="numeric"
              className="mt-1 w-full rounded bg-zinc-900 px-3 py-2 text-zinc-100 outline-none ring-emerald-700 focus:ring"
            />
          </div>
          <div>
            <label className="text-sm text-zinc-300">Starting YES price (%)</label>
            <input
              value={pricePct}
              onChange={(e) => setPricePct(e.target.value)}
              inputMode="decimal"
              className="mt-1 w-full rounded bg-zinc-900 px-3 py-2 text-zinc-100 outline-none ring-emerald-700 focus:ring"
            />
          </div>
          <div>
            <label className="text-sm text-zinc-300">Seed liquidity (mUSDC)</label>
            <input
              value={deposit}
              onChange={(e) => setDeposit(e.target.value)}
              inputMode="decimal"
              className="mt-1 w-full rounded bg-zinc-900 px-3 py-2 text-zinc-100 outline-none ring-emerald-700 focus:ring"
            />
          </div>
        </div>

        {problems.length > 0 && (
          <ul className="list-inside list-disc text-sm text-amber-400">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        {error && <p className="text-sm text-red-300">{error}</p>}
        {created && (
          <p className="text-sm text-emerald-300">
            Market created:{" "}
            <a className="underline" href={explorerTx(created.sig)} target="_blank" rel="noreferrer">
              transaction
            </a>
          </p>
        )}

        <button
          onClick={submit}
          disabled={busy || !client || problems.length > 0}
          className="rounded bg-emerald-600 px-5 py-2.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {busy ? "Creating…" : "Create market"}
        </button>
        <p className="text-xs text-zinc-500">
          Creating a market costs a little devnet SOL in account rent (about 0.04 SOL),
          refunded in part when accounts close. The burner wallet pays it automatically.
        </p>
      </div>
    </div>
  );
}
