import "@/lib/polyfills";
import type { Metadata } from "next";
import "./globals.css";
import { BurnerProvider } from "@/components/BurnerProvider";
import { Header } from "@/components/Header";

export const metadata: Metadata = {
  title: "CallIt — prediction markets on pm-AMM (Solana devnet)",
  description:
    "Create a market, trade YES/NO against the pm-AMM curve, and settle on-chain. Live on Solana devnet with test funds.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <BurnerProvider>
          <Header />
          <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
          <footer className="mx-auto max-w-5xl px-4 pb-10 pt-4 text-xs text-zinc-500">
            <p>
              CallIt runs on Solana devnet. Prices and trades are powered entirely by the
              pm-AMM program from PREDICT (program{" "}
              <span className="font-mono">GV1FMG…TwN16y</span>); the collateral is mock USDC
              with no real value. Markets are resolved manually by their creator — there is
              no oracle yet.
            </p>
          </footer>
        </BurnerProvider>
      </body>
    </html>
  );
}
