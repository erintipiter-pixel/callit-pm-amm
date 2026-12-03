import { Buffer } from "buffer";

// @solana/web3.js and @anchor-lang/core expect a global Buffer in the browser.
if (typeof globalThis !== "undefined" && !(globalThis as unknown as { Buffer?: unknown }).Buffer) {
  (globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}
