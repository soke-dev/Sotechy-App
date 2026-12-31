// "A real shop you can walk into": photos of the Benin City shop, what you can do there, and directions
import Image from "next/image";
import { BUSINESS } from "@sotechy/shared";

const MAPS_URL = `https://maps.google.com/?q=${encodeURIComponent(`Sotechy, ${BUSINESS.headOffice}`)}`;

const ICONS = {
  // an eye over a box: see it before you buy
  see: (
    <svg viewBox="0 0 48 48" className="h-12 w-12 shrink-0" aria-hidden>
      <rect x="9" y="22" width="30" height="20" rx="3" fill="#FFF6EA" stroke="#17120E" strokeWidth="2.5" />
      <path d="M9 28h30" stroke="#17120E" strokeWidth="2.5" />
      <path d="M6 13c10-11 26-11 36 0-10 11-26 11-36 0z" fill="#FDB913" stroke="#17120E" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="24" cy="13" r="4.5" fill="#17120E" />
    </svg>
  ),
  // a coin dropping into a till: pay in store, earn tokens
  till: (
    <svg viewBox="0 0 48 48" className="h-12 w-12 shrink-0" aria-hidden>
      <rect x="7" y="24" width="34" height="18" rx="3" fill="#F7931E" stroke="#17120E" strokeWidth="2.5" />
      <rect x="13" y="28" width="22" height="5" rx="1.5" fill="#FFF6EA" stroke="#17120E" strokeWidth="2" />
      <path d="M18 24v-4h12v4" fill="none" stroke="#17120E" strokeWidth="2.5" />
      <circle cx="24" cy="10" r="7" fill="#FDB913" stroke="#17120E" strokeWidth="2.5" />
      <path d="M24 6.5v7" stroke="#17120E" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  ),
  // a bag with a pin: pick up your online order
  pickup: (
    <svg viewBox="0 0 48 48" className="h-12 w-12 shrink-0" aria-hidden>
      <path d="M15 20c0-8 12-8 12 0" fill="none" stroke="#17120E" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M8 20h26l-2 22H10z" fill="#F7931E" stroke="#17120E" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M38 4c-4.4 0-7 3-7 6.6C31 15 38 22 38 22s7-7 7-11.4C45 7 42.4 4 38 4z" fill="#FFF6EA" stroke="#17120E" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="38" cy="10.5" r="2.4" fill="#17120E" />
    </svg>
  ),
  // a shield with a wrench: warranty and after-sales help
  care: (
    <svg viewBox="0 0 48 48" className="h-12 w-12 shrink-0" aria-hidden>
      <path d="M24 4l16 6v11c0 11-7 19-16 23C15 40 8 32 8 21V10z" fill="#FDB913" stroke="#17120E" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M29 17a5 5 0 0 0-6.6 6.2L16 29.6l2.4 2.4 6.4-6.4A5 5 0 0 0 31 19l-3 3-2.4-2.4z" fill="#FFF6EA" stroke="#17120E" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  ),
};

const POINTS = [
  { icon: ICONS.see, title: "See it before you buy", text: "Try the TV, feel the fridge, test the phone." },
  { icon: ICONS.till, title: "Pay at the till, earn tokens", text: "Walk-in buys earn Sotechy rewards too." },
  { icon: ICONS.pickup, title: "Pick up online orders", text: "Choose pickup at checkout and collect in person." },
  { icon: ICONS.care, title: "Help after you buy", text: "Bring it back to us for warranty and after-sales help." },
];

export function ShopVisit({ id }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-[1240px] scroll-mt-6 px-4 pt-20 sm:px-8 sm:pt-24">
      <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.05fr]">
        <div>
          <p className="mono text-xs text-brand-strong">Our shop · Since 2022</p>
          <h2 className="display mt-3 text-[40px] leading-[1.02] sm:text-[64px]">
            A real shop you can <span className="text-brand">walk into.</span>
          </h2>
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-2">
            Sotechy started as a shop in Benin City, and it&apos;s still open. Online or in person, it&apos;s the same Sotechy: same prices, same rewards, same people.
          </p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-3.5">
                {p.icon}
                <span>
                  <span className="display block text-[18px] leading-tight">{p.title}</span>
                  <span className="mt-1 block text-[14.5px] leading-snug text-ink-2">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
          <a href={MAPS_URL} target="_blank" rel="noopener noreferrer" className="pop mt-8 flex max-w-xl items-center gap-4 rounded-[22px] border-[3px] border-foreground bg-white p-4 pr-5">
            <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[3px] border-foreground bg-[#FDB913]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#17120E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 21h18M5 21V7l7-4 7 4v14" />
                <path d="M9 21v-5h6v5M9 9h.01M15 9h.01M9 13h.01M15 13h.01" />
              </svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold leading-snug">{BUSINESS.headOffice}</span>
              <span className="mt-0.5 block text-[13px] text-muted">Open Monday to Saturday</span>
            </span>
            <span className="hidden shrink-0 rounded-full bg-foreground px-4 py-2 text-[14px] font-bold text-[#FFF1DF] sm:inline">Directions</span>
          </a>
        </div>

        {/* Photos: the storefront, with the shop floor pinned on */}
        <div className="relative mx-auto h-[400px] w-full max-w-[560px] sm:h-[520px]">
          <div className="absolute left-[2%] top-[4%] w-[60%] -rotate-3 overflow-hidden rounded-[24px] border-[3px] border-foreground bg-white shadow-[8px_8px_0_#17120e]">
            <Image src="/shop/storefront.webp" alt="The Sotechy shop in Benin City" width={675} height={900} className="block aspect-[3/4] h-auto w-full object-cover" />
          </div>
          <div className="absolute bottom-0 right-[2%] w-[50%] rotate-3 overflow-hidden rounded-[22px] border-[3px] border-foreground bg-white shadow-[8px_8px_0_#17120e]">
            <Image src="/shop/inside.webp" alt="Inside the shop: TVs, air conditioners and sound systems" width={675} height={900} className="block aspect-[3/4] h-auto w-full object-cover" />
          </div>
          <span className="absolute right-[4%] top-[2%] rotate-6 rounded-full border-[3px] border-foreground bg-brand px-4 py-1.5 text-[14px] font-bold shadow-[4px_4px_0_#17120e]">Open since 2022</span>
        </div>
      </div>
    </section>
  );
}
