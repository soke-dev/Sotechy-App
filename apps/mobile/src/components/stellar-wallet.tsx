// The shopper's own Stellar wallet, on the wallet screen: made with a passkey on Sotechy's website (Face ID, a
// fingerprint or the phone's screen lock; no seed phrase, and Sotechy pays the fee). Their store tokens live on it.
import Ionicons from "@expo/vector-icons/Ionicons";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Illo } from "@/components/illustrations";
import { useToast } from "@/components/toast";
import { Button, Divider, Txt, ui } from "@/components/ui";
import { api } from "@/lib/api";
import { formatTokens, shortAddress } from "@/lib/marketplace";
import { useStoreConfig } from "@/lib/store-config";
import { colors, space } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

export function StellarWalletCard() {
  const on = !!useStoreConfig().config?.stellar;
  const toast = useToast();
  const [opening, setOpening] = useState(false);
  const { data, reload } = useAsync(() => (on ? api.stellarWallet() : Promise.resolve(null)), [on]);
  if (!on || !data?.available) return null;
  const w = data.wallet;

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

  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="heading">Stellar wallet</Txt>
      <View style={[ui.card, { gap: space.md }]}>
        {!w ? (
          <>
            <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
              <Illo name="wallet" size={44} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="label">Your tokens, in your own wallet</Txt>
                <Txt variant="caption">A Stellar wallet only your face, fingerprint or phone lock can open. No seed phrase, and Sotechy pays the fee.</Txt>
              </View>
            </View>
            <Button title={opening ? "Opening…" : "Create it with a passkey"} icon="finger-print-outline" disabled={opening} onPress={create} />
          </>
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
              <Illo name="wallet" size={44} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="label">{shortAddress(w.address)}</Txt>
                <Txt variant="caption">{w.ready ? "Your store tokens are on it" : "Moving your tokens onto it…"}</Txt>
              </View>
              <Ionicons name="shield-checkmark" size={20} color={colors.success} />
            </View>
            {w.tokens.filter((t) => t.amount > 0).map((t) => (
              <View key={t.ticker}>
                <Divider />
                <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: space.sm }}>
                  <Txt variant="label" color={colors.brandPressed}>${t.ticker}</Txt>
                  <Txt variant="label">{formatTokens(t.amount)}</Txt>
                </View>
              </View>
            ))}
            <Pressable onPress={() => Linking.openURL(w.explorer)} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center", paddingTop: space.xs }}>
              <Ionicons name="open-outline" size={15} color={colors.brandPressed} />
              <Txt variant="label" color={colors.brandPressed}>See it on Stellar</Txt>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}
