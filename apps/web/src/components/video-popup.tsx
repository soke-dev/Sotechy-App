"use client";
// The Sotechy video in a pop-up: a "Watch the video" button or a poster card opens it, and YouTube only
// loads once someone presses play (so the page stays fast and nothing is fetched from YouTube before that).
import Image from "next/image";
import { type ReactNode, useEffect, useState } from "react";

const VIDEO_ID = "1UxTDx41J-8";
const VIDEO_TITLE = "Sotechy: shop stores you can trust";
const embed = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;

const PlayIcon = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" />
  </svg>
);

function Popup({ onClose, videoId = VIDEO_ID, title = VIDEO_TITLE }: { onClose: () => void; videoId?: string; title?: string }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100] flex items-center justify-center bg-[#17120E]/85 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="relative w-full max-w-[1000px]" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close video"
          className="absolute -top-14 right-0 flex h-11 w-11 items-center justify-center rounded-full border-2 border-foreground bg-brand text-foreground shadow-[3px_3px_0_#FFF1DF]"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <div className="aspect-video overflow-hidden rounded-[20px] border-[3px] border-[#FFF1DF] bg-black shadow-[8px_8px_0_#F7931E]">
          <iframe
            src={embed(videoId)}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            className="h-full w-full"
          />
        </div>
      </div>
    </div>
  );
}

/** Any button that opens a YouTube video in the pop-up (children are the button's insides) */
export function VideoLink({ videoId, title, className = "", children }: { videoId: string; title: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {children}
      </button>
      {open && <Popup onClose={() => setOpen(false)} videoId={videoId} title={title} />}
    </>
  );
}

/** A section with the video's poster: press it to watch */
export function VideoFeature({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={`mx-auto max-w-[1240px] px-4 sm:px-8 ${className}`}>
      <div className="grid items-center gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-12">
        <div>
          <p className="mono text-xs text-brand-strong">The video</p>
          <h2 className="display mt-3 text-[40px] leading-[1.02] sm:text-[60px]">
            See Sotechy in <span className="text-brand">60 seconds.</span>
          </h2>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-2">Verified stores, paying your way, rewards on every order, and selling on Sotechy, in one minute.</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Play the Sotechy video"
          className="group relative block w-full overflow-hidden rounded-[26px] border-[3px] border-foreground bg-white shadow-[8px_8px_0_#17120e] transition hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[10px_10px_0_#17120e]"
        >
          <Image src="/video/sotechy-poster.webp" alt="" width={1280} height={720} className="block aspect-video h-auto w-full object-cover" />
          <span className="absolute inset-0 flex items-center justify-center bg-[#17120E]/10 transition group-hover:bg-[#17120E]/20">
            <span className="flex h-20 w-20 items-center justify-center rounded-full border-[3px] border-foreground bg-brand text-foreground shadow-[4px_4px_0_#17120e] transition group-hover:scale-105 sm:h-24 sm:w-24">
              <PlayIcon className="ml-1 h-9 w-9 sm:h-11 sm:w-11" />
            </span>
          </span>
          <span className="absolute bottom-3 left-3 rounded-full bg-foreground px-3 py-1 text-[13px] font-bold text-[#FFF1DF]">1:01</span>
        </button>
      </div>
      {open && <Popup onClose={() => setOpen(false)} />}
    </section>
  );
}
