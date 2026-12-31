"use client";
// The header's menu button on phones: the page's sections, shopping and selling, and the app stores
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { APP_STORE_URL, AppleLogo, PLAY_STORE_URL, PlayLogo } from "./store-logos";

const SECTIONS = [
  { href: "#how", label: "How it works" },
  { href: "#tokens", label: "Tokens" },
  { href: "#categories", label: "Categories" },
];

/** `base` is "" on the home page (the links jump down it) and "/" elsewhere (they go back to it) */
export function MobileMenu({ shopUrl, sellUrl, base = "" }: { shopUrl: string; sellUrl: string; base?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={open ? "Close menu" : "Open menu"}
        className="pop flex h-11 w-11 items-center justify-center rounded-full border-2 border-foreground bg-brand text-foreground"
      >
        {open ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h10" />
          </svg>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(86vw,320px)] rounded-2xl border border-line bg-white p-2 shadow-[0_24px_50px_-20px_rgba(23,18,14,0.35)]">
          <nav aria-label="Sections" className="flex flex-col">
            {SECTIONS.map((s) => (
              <a key={s.href} href={base + s.href} onClick={close} className="rounded-xl px-4 py-3 text-[16px] font-semibold transition hover:bg-brand-soft">
                {s.label}
              </a>
            ))}
            <Link href="/company" onClick={close} className="rounded-xl px-4 py-3 text-[16px] font-semibold transition hover:bg-brand-soft">
              Company
            </Link>
          </nav>
          <div className="my-2 h-px bg-line" />
          <div className="flex flex-col gap-1.5 p-1">
            <a href={shopUrl} onClick={close} className="flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-bold text-foreground">
              Shop on the web
            </a>
            <a href={sellUrl} onClick={close} className="flex h-12 items-center justify-center rounded-xl border-2 border-foreground text-[15px] font-bold">
              Sell on Sotechy
            </a>
          </div>
          <div className="my-2 h-px bg-line" />
          <div className="grid grid-cols-2 gap-1.5 p-1">
            <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" onClick={close} className="flex items-center gap-2 rounded-xl bg-foreground px-3 py-2.5 text-white">
              <AppleLogo size={20} />
              <span className="leading-tight">
                <span className="block text-[10px] opacity-75">Download on the</span>
                <span className="block text-[14px] font-bold">App Store</span>
              </span>
            </a>
            <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" onClick={close} className="flex items-center gap-2 rounded-xl bg-foreground px-3 py-2.5 text-white">
              <PlayLogo size={18} />
              <span className="leading-tight">
                <span className="block text-[10px] opacity-75">Get it on</span>
                <span className="block text-[14px] font-bold">Google Play</span>
              </span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
