// The 404 page (built into out/404.html, which scripts/serve.mjs sends for any unknown address)
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { APP_URL, SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Sotechy: Page not found",
  description: "We couldn't find that page. Head back home or keep shopping on Sotechy.",
};

const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

/** An empty shopping bag that's lost its way, with a question mark and a dotted trail */
function LostBag() {
  return (
    <svg viewBox="0 0 260 260" className="floaty h-auto w-[180px] sm:w-[240px]" aria-hidden>
      <path d="M30 222c30-14 50 10 80-4s40-26 70-14" fill="none" stroke="#FFF1DF" strokeOpacity="0.35" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 14" />
      <g transform="rotate(-8 130 130)">
        <path d="M98 86c0-40 64-40 64 0" fill="none" stroke="#FFF1DF" strokeWidth="10" strokeLinecap="round" />
        <path d="M62 86h136l-12 120H74z" fill="#F7931E" stroke="#17120E" strokeWidth="7" strokeLinejoin="round" />
        <path d="M62 86h136l-4 30H66z" fill="#FDB913" stroke="#17120E" strokeWidth="7" strokeLinejoin="round" />
        {/* worried face */}
        <circle cx="106" cy="146" r="7" fill="#17120E" />
        <circle cx="154" cy="146" r="7" fill="#17120E" />
        <path d="M112 180c10-9 26-9 36 0" fill="none" stroke="#17120E" strokeWidth="7" strokeLinecap="round" />
      </g>
      <g>
        <circle cx="214" cy="56" r="30" fill="#FFF6EA" stroke="#17120E" strokeWidth="6" />
        <path d="M204 48c0-14 22-14 22 0 0 9-11 9-11 18" fill="none" stroke="#17120E" strokeWidth="6" strokeLinecap="round" />
        <circle cx="215" cy="76" r="3.6" fill="#17120E" />
      </g>
    </svg>
  );
}

export default function NotFound() {
  return (
    <div className="overflow-hidden bg-[#FFF6EA]">
      <SiteHeader />
      <main>
        <section className="relative mx-2.5 overflow-hidden rounded-[28px] bg-foreground text-[#FFF1DF] sm:mx-4 sm:rounded-[36px]">
          <svg aria-hidden width="100%" height="100%" className="absolute inset-0 opacity-[0.07]">
            <pattern id="nf-dots" width="26" height="26" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.6" fill="#FFF1DF" />
            </pattern>
            <rect width="100%" height="100%" fill="url(#nf-dots)" />
          </svg>
          {/* the sunrise, sitting behind the 0 */}
          <svg aria-hidden viewBox="0 0 400 200" className="absolute bottom-[-1px] left-1/2 w-[360px] -translate-x-1/2 sm:w-[560px]">
            <defs>
              <clipPath id="nf-sun">
                <circle cx="200" cy="200" r="190" />
              </clipPath>
            </defs>
            <g clipPath="url(#nf-sun)">
              <rect width="400" height="200" fill="#F7931E" />
              {[0, 1, 2, 3, 4].map((i) => (
                <rect key={i} y={96 + i * 22} width="400" height={4 + i * 2} fill="#17120E" />
              ))}
            </g>
          </svg>

          <div className="relative flex flex-col items-center px-6 pb-[210px] pt-14 text-center sm:pb-[310px] sm:pt-16">
            <p className="mono text-xs text-[#FDB913]">Error 404</p>
            <div className="mt-4 flex items-center justify-center gap-2 sm:gap-4">
              <span className="display text-[120px] leading-none sm:text-[220px]">4</span>
              <LostBag />
              <span className="display text-[120px] leading-none sm:text-[220px]">4</span>
            </div>
            <h1 className="display mt-6 text-[34px] leading-tight sm:text-[56px]">
              This page wandered <span className="text-brand">off the shelf.</span>
            </h1>
            <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-[#FFF1DF]/75 sm:text-[18px]">
              The link may be old, or the address has a typo. Everything else is right where you left it.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/" className="pop inline-flex h-12 items-center gap-2 rounded-full border-2 border-brand bg-brand pl-5 pr-4 text-[15px] font-bold text-foreground">
                Back to home <Arrow />
              </Link>
              <a href={APP_URL} className="pop inline-flex h-12 items-center rounded-full border-2 border-[#FFF1DF] bg-foreground px-5 text-[15px] font-bold">
                Keep shopping
              </a>
            </div>
          </div>
        </section>

        <section className="mx-auto my-12 grid max-w-[1240px] gap-3 px-4 sm:my-16 sm:grid-cols-3 sm:gap-5 sm:px-8">
          {[
            { href: `${APP_URL}/shop`, title: "Browse categories", text: "Phones, fashion, beauty, groceries and more.", ext: true },
            { href: "/company", title: "About Sotechy", text: "Our story, the team and how to reach us." },
            { href: "/support", title: "Help and support", text: "Orders, payments, delivery and your account." },
          ].map((c) => {
            const inner = (
              <>
                <span className="display block text-[22px]">{c.title}</span>
                <span className="mt-1 block text-[15px] text-ink-2">{c.text}</span>
                <span className="mt-4 inline-flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-[#FFF1DF]">
                  <Arrow />
                </span>
              </>
            );
            const cls = "pop block rounded-[22px] border-[3px] border-foreground bg-white p-5 shadow-[5px_5px_0_#17120e]";
            return c.ext ? (
              <a key={c.title} href={c.href} className={cls}>
                {inner}
              </a>
            ) : (
              <Link key={c.title} href={c.href} className={cls}>
                {inner}
              </Link>
            );
          })}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
