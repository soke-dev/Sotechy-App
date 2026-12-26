"use server";

// The chain buttons on the Tokens page: send a batch to Base, and retry changes Monad refused.
import { revalidatePath } from "next/cache";
import { api, errorMessage, withPassword } from "@/lib/api";

export async function sendBaseBatch(password: string): Promise<{ sent: number; left: number } | { error: string }> {
  try {
    const result = await withPassword<{ sent: number; left: number }>("POST", "/admin/chain/base-batch", {}, password);
    revalidatePath("/tokens");
    return result;
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function copyToNewContract(contract: "tokens" | "receipts", chain: "monad" | "base" | "xlayer", password: string): Promise<{ version: number; queued: number } | { error: string }> {
  try {
    const result = await withPassword<{ version: number; queued: number }>("POST", "/admin/chain/copy", { contract, chain }, password);
    revalidatePath("/tokens");
    return result;
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function retryStuck(): Promise<{ retried: number } | { error: string }> {
  try {
    const result = await api.post<{ retried: number }>("/admin/chain/retry", {});
    revalidatePath("/tokens");
    return result;
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

/** Makes Monad, Base or NEAR the main chain */
export async function setPrimaryChain(chain: "monad" | "base" | "xlayer" | "near", password: string): Promise<{ primary: string } | { error: string }> {
  try {
    const result = await withPassword<{ primary: string }>("PUT", "/admin/chain/primary", { chain }, password);
    revalidatePath("/tokens");
    return result;
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

/** Stellar: who sees it (off, staff, everyone) */
export async function setStellarMode(mode: "off" | "staff" | "everyone"): Promise<{ ok: true } | { error: string }> {
  try {
    await api.put("/admin/settings/stellar", { mode });
    revalidatePath("/tokens");
    revalidatePath("/settings");
    return { ok: true };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

/** Stellar: queue the receipts from before it was switched on */
export async function queueOldStellarReceipts(password: string): Promise<{ queued: number } | { error: string }> {
  try {
    const result = await withPassword<{ queued: number }>("POST", "/admin/chain/stellar/old-receipts", {}, password);
    revalidatePath("/tokens");
    return result;
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function retryStellar(): Promise<{ retried: number } | { error: string }> {
  try {
    const result = await api.post<{ retried: number }>("/admin/chain/stellar/retry", {});
    revalidatePath("/tokens");
    return result;
  } catch (err) {
    return { error: errorMessage(err) };
  }
}
