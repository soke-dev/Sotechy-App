"use client";

// Stellar on the Tokens page: who sees it, the operator's XLM, what's written and waiting, and putting the receipts
// from before it was switched on onto Stellar too.
import { ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { usePasswordPrompt } from "@/components/password-prompt";
import { RelTime } from "@/components/rel-time";
import { Card, Pill, primaryButtonClass, secondaryButtonClass } from "@/components/ui";
import { queueOldStellarReceipts, retryStellar, setStellarMode } from "./actions";

type Mode = "off" | "staff" | "everyone";

export interface StellarStatus {
  setUp: boolean;
  network: string;
  operator: string | null;
  treasury: string | null;
  xlm: number | null;
  wallets: number;
  mode: Mode;
  explorer: string;
  receiptsContract?: string | null;
  nfts?: number | null;
  queue: { done: number; waiting: number; stuck: number; receipts: number; oldReceipts: number; last: string | null; lastError: string | null };
}

const LOW_XLM = 3;
/** A receipt's fingerprint transaction */
const RECEIPT_XLM = 0.00001;
const MODES: { id: Mode; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "staff", label: "Staff only" },
  { id: "everyone", label: "Everyone" },
];

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const count = (n: number) => n.toLocaleString("en-NG");

function Account({ label, address, explorer }: { label: string; address: string; explorer: string }) {
  return (
    <a href={`${explorer}/account/${address}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted hover:text-ink">
      {label} {short(address)} <ExternalLink size={12} />
    </a>
  );
}

export function StellarCard({ s }: { s: StellarStatus }) {
  const router = useRouter();
  const { ask, prompt } = usePasswordPrompt();
  const [busy, start] = useTransition();
  const [note, setNote] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const low = s.xlm !== null && s.xlm < LOW_XLM;
  const q = s.queue;

  const setMode = (mode: Mode) =>
    start(async () => {
      setNote(null);
      const r = await setStellarMode(mode);
      if ("error" in r) return setNote({ tone: "bad", text: r.error });
      setNote({ tone: "good", text: mode === "off" ? "Stellar is off: nobody sees it in the app." : mode === "staff" ? "Only Sotechy staff see Pay with Stellar and the Stellar wallet." : "Everyone sees Pay with Stellar and the Stellar wallet." });
      router.refresh();
    });

  const oldReceipts = () =>
    start(async () => {
      setNote(null);
      const password = await ask(
        `Put ${count(q.oldReceipts)} old receipts on Stellar?`,
        `Each gets a Stellar transaction carrying its fingerprint, like new receipts do: about ${(q.oldReceipts * RECEIPT_XLM).toFixed(4)} XLM in all, from the operator. They're written a few at a time over the next while.`,
      );
      if (!password) return;
      const r = await queueOldStellarReceipts(password);
      if ("error" in r) return setNote({ tone: "bad", text: r.error });
      setNote({ tone: "good", text: `${count(r.queued)} receipts queued for Stellar.` });
      router.refresh();
    });

  const retry = () =>
    start(async () => {
      const r = await retryStellar();
      setNote("error" in r ? { tone: "bad", text: r.error } : { tone: "good", text: `${r.retried} Stellar writes will be tried again.` });
      router.refresh();
    });

  return (
    <Card
      title={`Stellar (${s.network})`}
      description="Pay with USDC or any Stellar asset, every receipt recorded on Stellar, and store tokens on shoppers' passkey wallets. Sotechy pays every fee in XLM."
    >
      {prompt}
      {note && <p className={`mb-3 rounded-2xl px-4 py-3 text-sm ${note.tone === "good" ? "bg-good-soft text-good" : "bg-bad-soft text-bad"}`}>{note.text}</p>}
      {!s.setUp && <p className="mb-3 rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn">Not set up on this server: STELLAR_OPERATOR_SECRET and STELLAR_TREASURY are needed.</p>}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold">Show it to</span>
        <div className="flex rounded-full bg-surface-alt p-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={busy || !s.setUp || m.id === s.mode}
              onClick={() => setMode(m.id)}
              className={`rounded-full px-5 py-2 text-sm font-semibold transition disabled:cursor-default ${m.id === s.mode ? "bg-surface shadow-sm" : "text-muted hover:text-ink disabled:opacity-50"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <Pill tone={s.mode === "off" ? "warn" : "good"}>{s.mode === "off" ? "Hidden in the app" : s.mode === "staff" ? "Staff can try it" : "Live for everyone"}</Pill>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`rounded-2xl p-4 ${low ? "bg-bad-soft" : "bg-surface-alt"}`}>
          <p className="text-sm text-muted">Operator XLM</p>
          <p className={`font-display text-2xl font-extrabold ${low ? "text-bad" : ""}`}>{s.xlm === null ? "—" : `${s.xlm.toLocaleString("en-NG", { maximumFractionDigits: 2 })} XLM`}</p>
          <p className="mt-1 text-xs text-muted">{low ? `Under ${LOW_XLM} XLM: top it up. ` : "Pays every fee and new wallet. "}</p>
          {s.operator && <Account label="" address={s.operator} explorer={s.explorer} />}
        </div>
        <div className="rounded-2xl bg-surface-alt p-4">
          <p className="text-sm text-muted">Receipts on Stellar</p>
          <p className="font-display text-2xl font-extrabold">{count(q.receipts)}</p>
          <p className="mt-1 text-xs text-muted">
            {count(q.waiting)} waiting{q.last && (
              <>
                , last <RelTime iso={q.last} />
              </>
            )}
          </p>
          {s.treasury && <Account label="USDC to" address={s.treasury} explorer={s.explorer} />}
        </div>
        <div className="rounded-2xl bg-surface-alt p-4">
          <p className="text-sm text-muted">Passkey wallets</p>
          <p className="font-display text-2xl font-extrabold">{count(s.wallets)}</p>
          <p className="mt-1 text-xs text-muted">Store tokens go onto these as shoppers earn them.</p>
        </div>
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
        {s.receiptsContract ? (
          <>
            <span>
              <strong className="text-ink">{count(s.nfts ?? 0)}</strong> receipt NFTs on shoppers&apos; passkey wallets
            </span>
            <a href={`${s.explorer}/contract/${s.receiptsContract}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs hover:text-ink">
              {short(s.receiptsContract)} <ExternalLink size={12} />
            </a>
          </>
        ) : (
          <span>Receipt NFTs are off (no STELLAR_RECEIPTS_CONTRACT): receipts are fingerprint transactions only.</span>
        )}
      </p>

      {q.stuck > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">
          <span className="min-w-0 flex-1">
            {count(q.stuck)} Stellar writes failed{q.lastError ? ` (${q.lastError})` : ""}. The ledger is right; only Stellar is behind.
          </span>
          <button disabled={busy} onClick={retry} className={secondaryButtonClass}>
            Try again
          </button>
        </div>
      )}

      {q.oldReceipts > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-surface-alt px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">
            {count(q.oldReceipts)} receipts are from before Stellar was switched on. Put them on Stellar too, for about {(q.oldReceipts * RECEIPT_XLM).toFixed(4)} XLM.
          </span>
          <button disabled={busy || !s.setUp} onClick={oldReceipts} className={primaryButtonClass}>
            {busy ? "Queuing…" : "Put old receipts on Stellar"}
          </button>
        </div>
      )}
    </Card>
  );
}
