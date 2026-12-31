// sotechy.shop/company: who we are, where we came from, the team, how to reach us, and the pitch
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BUSINESS } from "@sotechy/shared";
import { EMAIL, SiteFooter, TIKTOK_URL, TikTokLogo, X_URL, XLogo } from "@/components/site-footer";
import { APP_URL, MERCHANT_URL, SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Sotechy: Company and team",
  description:
    "Sotechy started in August 2022 as a gadget shop in Benin City. After 5,000+ orders it became a marketplace of verified stores. Meet the team and get in touch.",
};

const STATS = [
  { big: "2022", small: "Our first shop opened, in Benin City" },
  { big: "5,000+", small: "Orders served in store and online" },
  { big: "Low", small: "Fees for stores, paid only when they sell" },
  { big: "3", small: "Ways to shop: iPhone, Android and the web" },
];

const TIMELINE = [
  { when: "August 2022", what: "First shop opens", text: "A gadget shop in Benin City, selling in store and online." },
  { when: "2022 to 2026", what: "5,000+ orders served", text: "Phones, TVs, fridges and more, delivered and picked up." },
  { when: "2026", what: "Marketplace live", text: "Other stores join. Every one is verified before it can sell." },
  { when: "December 2026", what: "On both app stores", text: "Sotechy is live on the App Store and Google Play." },
];

type Person = { name: string; role: string; text: string; photo?: string; initials?: string; x?: string };
const TEAM: Person[] = [
  {
    name: "Okotete Collins",
    role: "Co-founder & CEO",
    text: "Leads the company, the product and the technology behind the app and the store tools.",
    photo: "/team/okotete-collins.jpg",
    x: "soke_decentra",
  },
  { name: "Okotete Chris", role: "Co-founder & Manager", text: "Co-founded Sotechy in 2022 and manages the day-to-day running of the business.", initials: "OC" },
  { name: "Bryan Isaac", role: "Head of Marketing", text: "Runs marketing and the Sotechy brand.", photo: "/team/bryan-isaac.jpg" },
  { name: "Whedo Stanley", role: "Head of Sales", text: "Brings stores and shoppers to Sotechy.", photo: "/team/whedo-stanley.jpg" },
  {
    name: "Okotete Destiny",
    role: "Head of Commerce (Logistics)",
    text: "Runs orders, pickup and delivery, so what you buy gets to you.",
    photo: "/team/okotete-destiny.jpg",
  },
];

const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

function TeamCard({ p }: { p: Person }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-[26px] border-[3px] border-foreground bg-white shadow-[6px_6px_0_#17120e]">
      <div className="relative aspect-[4/5] overflow-hidden border-b-[3px] border-foreground bg-[#FFF1DC] grayscale">
        {p.photo ? (
          <Image src={p.photo} alt={p.name} width={640} height={800} className="h-full w-full object-cover object-[center_20%]" />
        ) : (
          <div className="flex h-full w-full items-end justify-center bg-[#FDB913]">
            {/* A drawn stand-in until we have a photo */}
            <svg viewBox="0 0 200 200" className="h-[88%] w-auto" aria-hidden>
              <circle cx="100" cy="78" r="44" fill="#F7931E" stroke="#17120E" strokeWidth="5" />
              <path d="M24 200c4-50 36-74 76-74s72 24 76 74z" fill="#17120E" />
              <text x="100" y="92" textAnchor="middle" fontFamily="sans-serif" fontWeight="800" fontSize="38" fill="#17120E">
                {p.initials}
              </text>
            </svg>
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="display text-[22px] leading-tight">{p.name}</h3>
        <span className="mt-2 inline-flex w-fit rounded-full bg-foreground px-3 py-1 text-[13px] font-bold text-[#FDB913]">{p.role}</span>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{p.text}</p>
        {p.x && (
          <a href={`https://x.com/${p.x}`} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex items-center gap-1.5 pt-3 text-[14px] font-semibold text-brand-strong hover:underline">
            <XLogo size={12} />@{p.x}
          </a>
        )}
      </div>
    </article>
  );
}

export default function CompanyPage() {
  return (
    <div className="overflow-hidden bg-[#FFF6EA]">
      <SiteHeader current="company" />

      <main>
        {/* Who we are */}
        <section className="relative mx-2.5 overflow-hidden rounded-[28px] bg-foreground text-[#FFF1DF] sm:mx-4 sm:rounded-[36px]">
          <svg aria-hidden width="100%" height="100%" className="absolute inset-0 opacity-[0.07]">
            <pattern id="co-dots" width="26" height="26" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.6" fill="#FFF1DF" />
            </pattern>
            <rect width="100%" height="100%" fill="url(#co-dots)" />
          </svg>
          {/* the sunrise */}
          <svg aria-hidden viewBox="0 0 400 200" className="absolute -bottom-1 right-[-60px] w-[420px] sm:right-10 sm:w-[520px]">
            <defs>
              <clipPath id="co-sun">
                <circle cx="200" cy="200" r="190" />
              </clipPath>
            </defs>
            <g clipPath="url(#co-sun)">
              <rect width="400" height="200" fill="#F7931E" />
              {[0, 1, 2, 3, 4].map((i) => (
                <rect key={i} y={96 + i * 22} width="400" height={4 + i * 2} fill="#17120E" />
              ))}
            </g>
          </svg>
          <div className="relative max-w-[1240px] px-6 pb-56 pt-14 sm:px-14 sm:pb-24 sm:pt-20">
            <p className="mono text-xs text-[#FDB913]">Company</p>
            <h1 className="display mt-4 max-w-3xl text-[44px] leading-[0.98] sm:text-[76px]">
              The marketplace Nigerians <span className="text-brand">can trust.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-[#FFF1DF]/80 sm:text-[19px]">
              Sotechy started in August 2022 as a gadget shop in Benin City, selling in store and online. After 5,000+ orders, we opened it to other stores: a marketplace where every store
              is verified, every order earns rewards and every buyer gets a receipt they can check.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="/pitch" className="pop inline-flex h-12 items-center gap-2 rounded-full border-2 border-brand bg-brand pl-5 pr-4 text-[15px] font-bold text-foreground">
                Read our pitch <Arrow />
              </a>
              <a href="#contact" className="pop inline-flex h-12 items-center rounded-full border-2 border-[#FFF1DF] px-5 text-[15px] font-bold">
                Contact us
              </a>
            </div>
          </div>
        </section>

        {/* Numbers */}
        <section className="mx-auto mt-10 grid max-w-[1240px] grid-cols-2 gap-3 px-4 sm:mt-14 sm:gap-5 sm:px-8 lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.big} className="rounded-[22px] border-[3px] border-foreground bg-white p-5 shadow-[5px_5px_0_#17120e] sm:p-6">
              <div className="display text-[40px] leading-none text-brand-strong sm:text-[54px]">{s.big}</div>
              <p className="mt-3 text-[14px] leading-snug text-ink-2 sm:text-[15px]">{s.small}</p>
            </div>
          ))}
        </section>

        {/* Our story */}
        <section className="mx-auto mt-20 max-w-[1240px] px-4 sm:px-8">
          <p className="mono text-xs text-brand-strong">Our story</p>
          <h2 className="display mt-3 text-[36px] leading-tight sm:text-[52px]">It started with a real shop.</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-4">
            {TIMELINE.map((t, i) => (
              <li key={t.when} className="relative rounded-[22px] border-[3px] border-foreground bg-[#FFF1DC] p-5">
                <span className="display flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-foreground bg-[#FDB913] text-[17px]">{i + 1}</span>
                <p className="mono mt-4 text-[12px] text-brand-strong">{t.when}</p>
                <h3 className="display mt-1 text-[22px]">{t.what}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{t.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Team */}
        <section className="mx-auto mt-20 max-w-[1240px] px-4 sm:px-8">
          <p className="mono text-xs text-brand-strong">The team</p>
          <h2 className="display mt-3 text-[36px] leading-tight sm:text-[52px]">The people who built and run it.</h2>
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {TEAM.map((p) => (
              <TeamCard key={p.name} p={p} />
            ))}
            <article className="flex flex-col justify-center rounded-[26px] border-[3px] border-foreground bg-brand p-7 shadow-[6px_6px_0_#17120e]">
              <div className="display text-[72px] leading-none">5+</div>
              <h3 className="display mt-3 text-[24px]">more staff</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-foreground/80">Keeping the shop, the stores and the orders running, every day from our head office in Benin City.</p>
            </article>
          </div>
        </section>

        {/* Contact */}
        <section id="contact" className="mx-auto mt-20 max-w-[1240px] scroll-mt-6 px-4 sm:px-8">
          <p className="mono text-xs text-brand-strong">Contact</p>
          <h2 className="display mt-3 text-[36px] leading-tight sm:text-[52px]">Talk to us.</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            <a
              href={`https://maps.google.com/?q=${encodeURIComponent(`Sotechy, ${BUSINESS.headOffice}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="pop flex gap-4 rounded-[22px] border-[3px] border-foreground bg-white p-5"
            >
              <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[3px] border-foreground bg-[#FDB913]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#17120E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 21h18M5 21V7l7-4 7 4v14" />
                  <path d="M9 21v-5h6v5M9 9h.01M15 9h.01M9 13h.01M15 13h.01" />
                </svg>
              </span>
              <span>
                <span className="mono block text-[12px] text-brand-strong">Head office</span>
                <span className="mt-1 block text-[15px] font-semibold leading-snug">{BUSINESS.headOffice}</span>
                <span className="mt-1 block text-[13px] text-muted">Monday to Saturday</span>
              </span>
            </a>
            <a href={`mailto:${EMAIL}`} className="pop flex gap-4 rounded-[22px] border-[3px] border-foreground bg-white p-5">
              <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[3px] border-foreground bg-[#FDB913]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#17120E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="m3 7 9 6 9-6" />
                </svg>
              </span>
              <span>
                <span className="mono block text-[12px] text-brand-strong">Email</span>
                <span className="mt-1 block text-[15px] font-semibold">{EMAIL}</span>
                <span className="mt-1 block text-[13px] text-muted">We usually reply within one working day</span>
              </span>
            </a>
            <div className="flex gap-4 rounded-[22px] border-[3px] border-foreground bg-white p-5">
              <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[3px] border-foreground bg-[#FDB913]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#17120E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
                </svg>
              </span>
              <span>
                <span className="mono block text-[12px] text-brand-strong">Follow and chat</span>
                <span className="mt-2 flex flex-wrap gap-2">
                  <a href={X_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border-2 border-foreground px-3 py-1 text-[14px] font-semibold hover:bg-brand-soft">
                    <XLogo size={12} />
                    @sotechyshop
                  </a>
                  <a href={TIKTOK_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border-2 border-foreground px-3 py-1 text-[14px] font-semibold hover:bg-brand-soft">
                    <TikTokLogo size={13} />
                    @sotechyshop
                  </a>
                </span>
                <Link href="/support" className="mt-2 block text-[13px] font-semibold text-brand-strong hover:underline">
                  Live chat and help in the app →
                </Link>
              </span>
            </div>
          </div>
        </section>

        {/* Pitch */}
        <section className="mx-auto my-20 max-w-[1240px] px-4 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-[28px] border-[3px] border-foreground bg-[#FDB913] p-7 shadow-[6px_6px_0_#17120e] sm:p-10 md:flex-row md:items-center">
            <div>
              <p className="mono text-xs text-foreground/70">For partners and investors</p>
              <h2 className="display mt-2 text-[32px] leading-tight sm:text-[44px]">See the whole plan in 18 slides.</h2>
              <p className="mt-2 max-w-xl text-[16px] text-foreground/80">The problem, how Sotechy works, what stores pay, where we are and where we&apos;re going.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a href="/pitch" className="pop inline-flex h-12 items-center gap-2 rounded-full border-2 border-foreground bg-foreground pl-5 pr-4 text-[15px] font-bold text-[#FFF1DF]">
                Open the pitch <Arrow />
              </a>
              <a href={MERCHANT_URL} className="pop inline-flex h-12 items-center rounded-full border-2 border-foreground bg-white px-5 text-[15px] font-bold">
                Sell on Sotechy
              </a>
              <a href={APP_URL} className="pop inline-flex h-12 items-center rounded-full border-2 border-foreground bg-white px-5 text-[15px] font-bold">
                Shop now
              </a>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
