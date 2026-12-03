"use client";
import { createContext, useContext, type ReactNode } from "react";
import { useBurnerWallet, type BurnerWallet } from "@/lib/useBurnerWallet";

const Ctx = createContext<BurnerWallet | null>(null);

export function BurnerProvider({ children }: { children: ReactNode }) {
  const wallet = useBurnerWallet();
  return <Ctx.Provider value={wallet}>{children}</Ctx.Provider>;
}

export function useBurner(): BurnerWallet {
  const w = useContext(Ctx);
  if (!w) throw new Error("useBurner must be used inside BurnerProvider");
  return w;
}
