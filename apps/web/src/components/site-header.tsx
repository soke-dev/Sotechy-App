// The site's top bar: logo, section links, Company, Sell on Sotechy, and the app menu (a menu button on phones)
import Image from "next/image";
import Link from "next/link";
import { DownloadMenu } from "./download-menu";
import { MobileMenu } from "./mobile-menu";

export const APP_URL = "https://app.sotechy.shop";
export const MERCHANT_URL = "https://merchant.sotechy.shop";

/** A small shopfront (the Sell section's picture in miniature), for Sell on Sotechy */
export const StoreIcon = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 40 40" aria-hidden className={`shrink-0 ${className}`}>
    <g stroke="#FFF1DF" strokeWidth="2" strokeLinejoin="round">
      <rect x="6" y="17" width="28" height="19" fill="#FFF6EA" />
      <path d="M3 7h34v9H3z" fill="#F7931E" />
      <path d="M11.5 7v9M20 7v9M28.5 7v9" strokeWidth="4" />
      <path d="M3 16c2 3.5 6.5 3.5 8.5 0 2 3.5 6.5 3.5 8.5 0 2 3.5 6.5 3.5 8.5 0 2 3.5 6.5 3.5 8.5 0" fill="#F7931E" />
      <rect x="9.5" y="23" width="10" height="8" rx="1" fill="#3A2914" />
      <rect x="23" y="23" width="8" height="13" fill="#F27405" />
    </g>
  </svg>
);

/** On the home page the section links jump down the page; elsewhere they go back to it */
export function SiteHeader({ home = false, current }: { home?: boolean; current?: "company" }) {
  const base = home ? "" : "/";
  return (
    <header className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-4 py-5 sm:px-8">
      <Link href="/" aria-label="Sotechy home">
        <Image src="/brand/sotechy-logo.png" alt="Sotechy" width={900} height={248} priority className="h-10 w-auto sm:h-12" />
      </Link>
      <nav className="hidden items-center gap-8 text-[15px] font-medium md:flex">
        <a href={`${base}#how`}>How it works</a>
        <a href={`${base}#tokens`}>Tokens</a>
        <a href={`${base}#categories`}>Categories</a>
        <Link href="/company" aria-current={current === "company" ? "page" : undefined} className={current === "company" ? "font-bold text-brand-strong" : ""}>
          Company
        </Link>
      </nav>
      <div className="flex items-center gap-2">
        <a href={MERCHANT_URL} className="pop hidden h-11 items-center gap-2 rounded-full border-2 border-foreground bg-foreground pl-3.5 pr-4 text-[15px] font-bold text-[#FFF1DF] sm:inline-flex">
          <StoreIcon className="h-5 w-5" />
          Sell on Sotechy
        </a>
        {/* Phones get a menu button; larger screens the Get the app menu */}
        <div className="hidden md:block">
          <DownloadMenu />
        </div>
        <div className="md:hidden">
          <MobileMenu shopUrl={APP_URL} sellUrl={MERCHANT_URL} base={base} />
        </div>
      </div>
    </header>
  );
}
