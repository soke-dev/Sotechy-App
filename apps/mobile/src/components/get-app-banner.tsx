// On the mobile web, a bar inviting people to the app. Android, and iPhone browsers other than Safari, get this
// one; iPhone Safari gets Apple's own Smart App Banner instead (the web server adds it), which shows GET or OPEN
// by itself. On Android the button opens the app when it's installed and Google Play when it isn't.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Image, Platform, Pressable, View } from "react-native";
import { Txt } from "@/components/ui";
import { colors, fonts, radius, space } from "@/lib/theme";

const APP_STORE = "https://apps.apple.com/ng/app/sotechy/id6829889326";
const PLAY_STORE = "https://play.google.com/store/apps/details?id=shop.sotechy.app";
const DISMISS_KEY = "sotechy.appBanner.dismissedAt";
const HIDE_FOR_MS = 7 * 24 * 60 * 60 * 1000;

type Kind = "android" | "ios" | null;

/** Which banner this browser should get, if any */
function bannerKind(): Kind {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return null;
  // Opened as an installed web app: no banner
  if (typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches) return null;
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!ios) return null;
  // Safari shows Apple's banner; other browsers and in-app browsers don't, so they get ours
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|Twitter|TikTok|Snapchat|Line\/|LinkedInApp/i.test(ua);
  return otherBrowser ? "ios" : null;
}

function dismissedRecently() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return at > 0 && Date.now() - at < HIDE_FOR_MS;
  } catch {
    return false;
  }
}

/** Android: open this same page in the app if it's installed, otherwise Google Play */
function androidLink() {
  const path = `${location.pathname.replace(/^\//, "")}${location.search}`;
  return `intent://${path}#Intent;scheme=sotechy;package=shop.sotechy.app;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE)};end`;
}

export function GetAppBanner() {
  const [kind, setKind] = useState<Kind>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const k = bannerKind();
    if (!k || dismissedRecently()) return;
    setKind(k);
    // Chrome on Android can say whether the app is installed, when the site and app are linked
    const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
    if (k === "android" && nav.getInstalledRelatedApps) nav.getInstalledRelatedApps().then((apps) => setInstalled(apps.length > 0), () => {});
  }, []);

  if (!kind) return null;

  const close = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setKind(null);
  };
  const go = () => {
    window.location.href = kind === "android" ? androidLink() : APP_STORE;
  };

  return (
    <View
      accessibilityRole="banner"
      style={{ flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: 10, paddingLeft: space.sm, paddingRight: space.md, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line }}
    >
      <Pressable onPress={close} hitSlop={10} accessibilityLabel="Close">
        <Ionicons name="close" size={18} color={colors.muted} />
      </Pressable>
      <Image source={require("../../assets/icon.png")} style={{ width: 40, height: 40, borderRadius: 10 }} accessibilityIgnoresInvertColors />
      <View style={{ flex: 1, gap: 1 }}>
        <Txt variant="label" numberOfLines={1} style={{ fontFamily: fonts.semibold }}>
          Sotechy
        </Txt>
        <Txt variant="caption" numberOfLines={1}>
          {installed ? "Open in the Sotechy app" : kind === "android" ? "Free on Google Play" : "Free on the App Store"}
        </Txt>
      </View>
      <Pressable
        onPress={go}
        accessibilityRole="link"
        style={{ paddingHorizontal: 18, height: 34, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" }}
      >
        <Txt variant="label" color="#17120E" style={{ fontFamily: fonts.bold }}>
          {installed ? "Open" : "Download"}
        </Txt>
      </Pressable>
    </View>
  );
}
