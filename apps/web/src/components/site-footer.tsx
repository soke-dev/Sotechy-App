// The site's footer: the motto, contact, head office and the link columns
import Link from "next/link";
import { anyCategory, BUSINESS, MARKET_DEPARTMENTS } from "@sotechy/shared";
import { APP_URL, MERCHANT_URL } from "./site-header";

export const X_URL = "https://x.com/sotechyshop";
export const TIKTOK_URL = "https://www.tiktok.com/@sotechyshop";
export const EMAIL = "hello@sotechy.shop";

export function shopLink(name: string) {
  const d = MARKET_DEPARTMENTS.find((x) => x.name === name);
  if (!d) return `${APP_URL}/shop`;
  return `${APP_URL}/shop?category=${encodeURIComponent(anyCategory(...d.sections.flatMap((s) => s.items), ...(d.sotechy ?? [])))}&label=${encodeURIComponent(d.name)}`;
}

const FOOTER_LINKS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Shop",
    links: [
      { label: "Shop on the web", href: APP_URL },
      { label: "Phones & tablets", href: shopLink("Phones & tablets") },
      { label: "Fashion", href: shopLink("Fashion") },
      { label: "Home appliances", href: shopLink("Home appliances") },
      { label: "All categories", href: `${APP_URL}/shop` },
    ],
  },
  {
    title: "Sotechy",
    links: [
      { label: "Sell on Sotechy", href: MERCHANT_URL },
      { label: "Company and team", href: "/company" },
      { label: "Our pitch", href: "/pitch" },
      { label: "Store tokens", href: "/rewards" },
      { label: "Help & support", href: "/support" },
    ],
  },
  {
    title: "Policies",
    links: [
      { label: "Terms", href: "/terms" },
      { label: "Privacy", href: "/privacy" },
      { label: "Payments", href: "/payments" },
      { label: "Delivery", href: "/delivery" },
      { label: "Returns & refunds", href: "/returns" },
    ],
  },
];

export function XLogo({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function TikTokLogo({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48Z" />
    </svg>
  );
}

export function SiteFooter() {
  return (
  <footer className="overflow-hidden bg-foreground pt-16 text-[#FFF1DF]">
    <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
      <div className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-[1.2fr_repeat(3,minmax(0,1fr))] lg:gap-12">
        <div className="col-span-2 lg:col-span-1">
          <div className="display text-4xl">
            Shop stores you can <span className="text-brand">trust.</span>
          </div>
          <div className="mt-6 flex items-center gap-2">
            <a href={`mailto:${EMAIL}`} className="mr-2 text-[#FFF1DF]/70 transition hover:text-white">
              {EMAIL}
            </a>
            <a href={X_URL} target="_blank" rel="noopener noreferrer" aria-label="Sotechy on X" className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 transition hover:border-white/50">
              <XLogo size={14} />
            </a>
            <a href={TIKTOK_URL} target="_blank" rel="noopener noreferrer" aria-label="Sotechy on TikTok" className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 transition hover:border-white/50">
              <TikTokLogo size={15} />
            </a>
          </div>
          <a
            href={`https://maps.google.com/?q=${encodeURIComponent(`Sotechy, ${BUSINESS.headOffice}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="group mt-6 flex max-w-sm items-start gap-3"
          >
            <span aria-hidden className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 transition group-hover:border-white/50">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 21h18M5 21V7l7-4 7 4v14" />
                <path d="M9 21v-5h6v5M9 9h.01M15 9h.01M9 13h.01M15 13h.01" />
              </svg>
            </span>
            <span>
              <span className="mono block text-xs text-[#FDB913]">Head office</span>
              <span className="mt-1 block text-[15px] leading-snug text-[#FFF1DF]/70 transition group-hover:text-white">{BUSINESS.headOffice}</span>
            </span>
          </a>
        </div>
        {FOOTER_LINKS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h3 className="mono text-xs text-[#FDB913]">{col.title}</h3>
            <ul className="mt-4 space-y-3">
              {col.links.map((l) => (
                <li key={l.label}>
                  {l.href.startsWith("/") && l.href !== "/pitch" ? (
                    <Link href={l.href} className="text-[15px] text-[#FFF1DF]/75 transition hover:text-white">
                      {l.label}
                    </Link>
                  ) : (
                    <a href={l.href} className="text-[15px] text-[#FFF1DF]/75 transition hover:text-white">
                      {l.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <p className="mt-14 border-t border-white/10 pt-6 text-sm text-[#FFF1DF]/50">
        © {BUSINESS.name}
      </p>
    </div>
    <div aria-hidden className="wordmark mt-10 translate-y-[14%] bg-gradient-to-r from-[#F27405] via-[#F7931E] to-[#FDB913] bg-clip-text text-center text-[22vw] leading-[0.8] tracking-[-0.04em] text-transparent">
      SoTechy
    </div>
  </footer>
  );
}
