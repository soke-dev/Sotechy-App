// The shopper's own Stellar wallet: made with a passkey on Sotechy's website (Face ID, a fingerprint or the phone's
// screen lock; no seed phrase, and Sotechy pays the fee). Once they have one it's their wallet: their store tokens
// live on it, and the wallet screen's Receive opens it on Stellar.
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { api } from "@/lib/api";
import { useStoreConfig } from "@/lib/store-config";
import { useAsync } from "@/lib/use-async";

export function useStellarWallet() {
  const on = !!useStoreConfig().config?.stellar;
  const toast = useToast();
  const [opening, setOpening] = useState(false);
  const { data, reload } = useAsync(() => (on ? api.stellarWallet() : Promise.resolve(null)), [on]);

  const create = async () => {
    setOpening(true);
    try {
      const { url } = await api.stellarWalletLink();
      // The passkey is made on Sotechy's website, so it works the same on every phone
      await WebBrowser.openAuthSessionAsync(url, "sotechy://");
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't open the wallet page");
    } finally {
      setOpening(false);
    }
  };

  return { available: on && !!data?.available, wallet: data?.wallet ?? null, create, opening };
}
