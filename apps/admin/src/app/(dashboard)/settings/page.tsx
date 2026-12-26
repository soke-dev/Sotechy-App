import type { CryptoAsset, PaymentMethodConfig } from "@sotechy/shared";
import { CircleAlert, CircleCheck, Settings as SettingsIcon } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { SwitchField } from "@/components/switch";
import { Card, ErrorNote, Field, inputClass, PageHeader } from "@/components/ui";
import { load } from "@/lib/api";
import { saveFx, saveSetting, updatePaymentMethod } from "../actions";

interface MoneyMovesStatus {
  configured: boolean;
  mode: "test" | "live" | null;
  webhookSecretSet: boolean;
  webhookUrl: string;
  returnUrl: string;
  publicUrlSet: boolean;
  rate: { rate: number; source: string; updatedAt: string };
  account: { name: string; mode: string; verified: boolean } | null;
  error: string | null;
  bank: {
    provider: "moneymoves" | "nomba" | "bachs";
    moneymovesReady: boolean;
    bachsReady: boolean;
    bachsWebhookSecretSet: boolean;
    bachsWebhookUrl: string;
    nombaReady?: boolean;
    nombaWebhookSecretSet?: boolean;
    nombaWebhookUrl?: string;
  };
}

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? <CircleCheck size={16} className="mt-0.5 shrink-0 text-good" /> : <CircleAlert size={16} className="mt-0.5 shrink-0 text-warn" />}
      <span className="text-ink-2">{children}</span>
    </li>
  );
}

interface SettingsResponse {
  paymentMethods: PaymentMethodConfig[];
  cryptoAssets: CryptoAsset[];
  settings: Record<string, Record<string, string | number | null>>;
  intents?: { setUp: boolean; recipient: string | null; keySet: boolean };
  near?: { on: boolean; network: string; explorer: string; contract: string | null; waiting: number; stuck: number; done: number; last: string | null };
  xlayer?: { setUp: boolean; escrow: string | null; operator: string | null; gas: number | null; mode: "off" | "staff" | "everyone"; checker?: string };
  stellar?: { setUp: boolean; network: string; operator: string | null; treasury: string | null; xlm: number | null; wallets: number; mode: "off" | "staff" | "everyone"; explorer: string };
}

const XLAYER_EXPLORER = "https://www.oklink.com/xlayer/address/";

export default async function SettingsPage() {
  const [{ data, error }, mm] = await Promise.all([load<SettingsResponse>("/admin/settings"), load<MoneyMovesStatus>("/admin/integrations/moneymoves")]);
  if (!data) return <ErrorNote error={error} />;
  const s = data.settings;
  const m = mm.data;

  return (
    <>
      <PageHeader title="Settings" description="Payments, exchange rate, delivery and contact details (admins)" icon={SettingsIcon} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Money Moves (stablecoin)" className="xl:col-span-2">
          <ErrorNote error={mm.error} />
          {m && (
            <div className="flex flex-col gap-3 text-sm">
              <div
                className={`flex flex-wrap items-center gap-3 rounded-xl px-4 py-3 ${m.account ? "bg-good-soft text-good" : m.configured ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}
              >
                {m.account ? <CircleCheck size={20} /> : <CircleAlert size={20} />}
                <span className="font-semibold">{m.account ? `Connected to ${m.account.name}` : m.configured ? `Can't connect: ${m.error}` : "Not connected yet"}</span>
                {m.mode && (
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${m.mode === "live" ? "bg-good text-white" : "bg-sun text-white"}`}>{m.mode} mode</span>
                )}
                {m.account && !m.account.verified && m.mode === "live" && <span className="text-xs">Business not verified yet</span>}
              </div>
              <ul className="flex flex-col gap-1">
                <Check ok={m.configured}>API key set on the server (<code>MONEYMOVES_SECRET_KEY</code>: sk_test_… while testing, sk_live_… to take real money)</Check>
                <Check ok={m.webhookSecretSet}>Webhook secret set (<code>MONEYMOVES_WEBHOOK_SECRET</code>, starts with whsec_)</Check>
                <Check ok={m.publicUrlSet}>Public API address known, so customers return to the app after paying</Check>
              </ul>
              <div className="rounded-xl border border-line bg-canvas p-3">
                <p className="text-xs text-muted">In Money Moves → Developers → Webhooks, add this endpoint:</p>
                <code className="mt-1 block select-all break-all text-sm">{m.webhookUrl}</code>
              </div>
              <p className="text-xs text-muted">&quot;Pay with stablecoin&quot; in the app. Keep &quot;Money Moves&quot; below enabled and set to Online.</p>
            </div>
          )}
        </Card>

        {m && (
          <Card title="Bank transfer in the app" className="xl:col-span-2" description="Who takes “Pay with bank transfer”. Stablecoin always goes through Money Moves.">
            <ActionForm action={saveSetting} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="key" value="bank_provider" />
              <Field label="Provider">
                <select name="provider" defaultValue={m.bank.provider} className={inputClass}>
                  <option value="moneymoves">Money Moves (direct, no fee)</option>
                  <option value="nomba">Nomba (its checkout page: transfer or card)</option>
                  <option value="bachs">Bachs</option>
                </select>
              </Field>
            </ActionForm>
            <ul className="mt-3 flex flex-col gap-1 text-sm">
              <Check ok={m.bank.moneymovesReady}>Money Moves direct key set (<code>MONEYMOVES_DIRECT_KEY</code>)</Check>
              <Check ok={!!m.bank.nombaReady}>Nomba keys set (<code>NOMBA_CLIENT_ID</code>, <code>NOMBA_CLIENT_SECRET</code>, <code>NOMBA_ACCOUNT_ID</code>)</Check>
              <Check ok={!!m.bank.nombaWebhookSecretSet}>Optional: Nomba webhook signature key (<code>NOMBA_WEBHOOK_SECRET</code>). Payments are checked with Nomba either way</Check>
              <Check ok={m.bank.bachsReady}>Bachs key set (<code>BACHS_SECRET_KEY</code>)</Check>
              <Check ok={m.bank.bachsWebhookSecretSet}>Bachs webhook secret set (<code>BACHS_WEBHOOK_SECRET</code>)</Check>
              <Check ok={!!data.paymentMethods.find((p) => p.code === "bank_transfer" && p.isEnabled && p.online)}>&quot;Bank transfer&quot; below is enabled and set to Online</Check>
            </ul>
            {m.bank.provider === "nomba" && m.bank.nombaWebhookUrl && (
              <div className="mt-3 rounded-xl border border-line bg-canvas p-3">
                <p className="text-xs text-muted">In Nomba → Developer → Webhook (Live), create a webhook with this URL and pick the payment success event (if Nomba gives you a signature key, add it as NOMBA_WEBHOOK_SECRET):</p>
                <code className="mt-1 block select-all break-all text-sm">{m.bank.nombaWebhookUrl}</code>
              </div>
            )}
            {m.bank.provider === "bachs" && (
              <div className="mt-3 rounded-xl border border-line bg-canvas p-3">
                <p className="text-xs text-muted">In Bachs → Developer Portal → Webhooks, send checkout.completed, collection.succeeded and collection.underpaid to:</p>
                <code className="mt-1 block select-all break-all text-sm">{m.bank.bachsWebhookUrl}</code>
              </div>
            )}
          </Card>
        )}

        {m && (
          <Card title="Store payout account checks" description="When a store adds its payout bank account, the bank confirms the name on it. Nothing to switch: Nomba is used as soon as its keys are on the API service.">
            <ul className="flex flex-col gap-1 text-sm">
              <Check ok={!!m.bank.nombaReady}>
                Nomba keys set (<code>NOMBA_CLIENT_ID</code>, <code>NOMBA_CLIENT_SECRET</code>, <code>NOMBA_ACCOUNT_ID</code>)
              </Check>
            </ul>
            <p className="mt-2 text-sm font-semibold">{m.bank.nombaReady ? "Checked with Nomba" : "Stores can't add payout accounts until all three Nomba keys are set on the API service"}</p>
          </Card>
        )}

        <Card title="Dollar exchange rate">
          {m && (
            <p className="mb-3 text-sm">
              Now: <span className="font-medium">₦{m.rate.rate.toLocaleString("en-NG")} = $1</span>{" "}
              <span className="text-muted">({m.rate.source === "moneymoves" ? "live from Money Moves" : m.rate.source === "manual" ? "your manual rate" : "placeholder until Money Moves is connected"})</span>
            </p>
          )}
          <ActionForm action={saveFx}>
            <Field label="Use">
              <select name="source" defaultValue={(s.fx?.source as string) ?? "moneymoves"} className={inputClass}>
                <option value="moneymoves">Money Moves live rate</option>
                <option value="manual">My own rate</option>
              </select>
            </Field>
            <Field label="Own rate (₦ per $1)"><input name="manualRate" type="number" min={1} step="0.01" defaultValue={s.fx?.manualRate ?? ""} className={inputClass} /></Field>
          </ActionForm>
        </Card>

        {data.intents && (
          <Card title="Pay with crypto" className="xl:col-span-2" description="NEAR Intents: customers pay with USDT or USDC on 15 networks, or SOL, BTC, ETH, BNB, NEAR, MON and more (45 coins), and Sotechy receives the order's total as USDC on Base.">
            <ActionForm action={saveSetting} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="key" value="intents" />
              <SwitchField name="enabled" label="Show “Pay with crypto” in the app" defaultChecked={!s.intents || s.intents.enabled === "on"} />
            </ActionForm>
            <ul className="mt-3 flex flex-col gap-1 text-sm">
              <Check ok={data.intents.setUp}>
                USDC arrives at {data.intents.recipient ? <code className="break-all">{data.intents.recipient}</code> : "an address not set yet"} (<code>INTENTS_RECIPIENT</code>, on Base)
              </Check>
              <Check ok={data.intents.keySet}>1Click key set (<code>ONECLICK_JWT</code>; without it NEAR Intents adds a small fee)</Check>
            </ul>
            {data.near && (
              <p className="mt-3 text-xs text-muted">
                NEAR mirror: {data.near.on ? `on, writing to ${data.near.contract} (${data.near.network})` : "off"} · {data.near.done} written, {data.near.waiting} waiting
                {data.near.stuck > 0 ? `, ${data.near.stuck} stuck (Tokens → retry)` : ""}
              </p>
            )}
          </Card>
        )}

        {data.xlayer && (
          <Card
            title="Pay with USDT on X Layer"
            className="xl:col-span-2"
            description="The buyer's USDT waits in Sotechy's escrow on X Layer, and TapeOut circuits decide when it moves: to Sotechy once the order is delivered (the store's payouts stay held until then), or back to the buyer. Buyers only sign; Sotechy pays the gas."
          >
            <ActionForm action={saveSetting} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="key" value="xlayer" />
              <Field label="Show it to">
                <select name="mode" defaultValue={data.xlayer.mode} className={inputClass}>
                  <option value="off">Nobody (off)</option>
                  <option value="staff">Sotechy staff only, to try it</option>
                  <option value="everyone">Everyone</option>
                </select>
              </Field>
            </ActionForm>
            <ul className="mt-3 flex flex-col gap-1 text-sm">
              <Check ok={data.xlayer.setUp}>
                Escrow{" "}
                {data.xlayer.escrow ? (
                  <a className="font-mono underline" href={`${XLAYER_EXPLORER}${data.xlayer.escrow}`} target="_blank" rel="noreferrer">
                    {data.xlayer.escrow}
                  </a>
                ) : (
                  "not set"
                )}{" "}
                (<code>XLAYER_ESCROW</code>, run with <code>CHAIN_OPERATOR_KEY</code>)
              </Check>
              {data.xlayer.operator && (
                <Check ok={(data.xlayer.gas ?? 0) >= 0.001}>
                  Operator gas: {data.xlayer.gas === null ? "unknown" : `${data.xlayer.gas.toFixed(4)} OKB`} ({data.xlayer.gas !== null && data.xlayer.gas < 0.001 ? "top it up: it pays every buyer's gas" : "about 0.00003 OKB an order"}) ·{" "}
                  <a className="font-mono underline" href={`${XLAYER_EXPLORER}${data.xlayer.operator}`} target="_blank" rel="noreferrer">
                    {data.xlayer.operator}
                  </a>
                </Check>
              )}
            </ul>
            {data.xlayer.checker && (
              <p className="mt-3 text-xs text-muted">
                Anyone can check an order&apos;s money on the public order checker:{" "}
                <a className="underline" href={data.xlayer.checker} target="_blank" rel="noreferrer">
                  {data.xlayer.checker.replace("https://", "")}
                </a>
              </p>
            )}
          </Card>
        )}

        {data.stellar && (
          <Card
            title="Stellar"
            className="xl:col-span-2"
            description="Pay with USDC on Stellar, or with XLM or any Stellar asset converted to the exact USDC in the same payment. Every order's receipt is recorded on Stellar, and shoppers can make their own passkey wallet (Sotechy pays the fee) that holds their store tokens."
          >
            <ActionForm action={saveSetting} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="key" value="stellar" />
              <Field label="Show it to">
                <select name="mode" defaultValue={data.stellar.mode} className={inputClass}>
                  <option value="off">Nobody (off)</option>
                  <option value="staff">Sotechy staff only, to try it</option>
                  <option value="everyone">Everyone</option>
                </select>
              </Field>
            </ActionForm>
            <ul className="mt-3 flex flex-col gap-1 text-sm">
              <Check ok={data.stellar.setUp}>
                Set up on {data.stellar.network} (<code>STELLAR_OPERATOR_SECRET</code>, <code>STELLAR_TREASURY</code>)
              </Check>
              {data.stellar.treasury && (
                <Check ok>
                  USDC goes to the treasury ·{" "}
                  <a className="font-mono underline" href={`${data.stellar.explorer}/account/${data.stellar.treasury}`} target="_blank" rel="noreferrer">
                    {data.stellar.treasury}
                  </a>
                </Check>
              )}
              {data.stellar.operator && (
                <Check ok={(data.stellar.xlm ?? 0) >= 3}>
                  Operator XLM: {data.stellar.xlm === null ? "unknown" : data.stellar.xlm.toFixed(2)} ({data.stellar.xlm !== null && data.stellar.xlm < 3 ? "top it up: it pays every fee and new wallet" : "receipts cost about 0.00001 XLM, a new wallet a little more"}) ·{" "}
                  <a className="font-mono underline" href={`${data.stellar.explorer}/account/${data.stellar.operator}`} target="_blank" rel="noreferrer">
                    {data.stellar.operator}
                  </a>
                </Check>
              )}
              <Check ok>{data.stellar.wallets} passkey wallet{data.stellar.wallets === 1 ? "" : "s"}</Check>
            </ul>
          </Card>
        )}

        <Card className="xl:col-span-2" title="Payment methods" description="Online = shown in the app: “Money Moves” is Pay with stablecoin, “Bank transfer” is Pay with bank transfer. In store = offered at the POS.">
          <div className="flex flex-col divide-y divide-line">
            {data.paymentMethods.map((m) => (
              <ActionForm
                key={m.code}
                action={updatePaymentMethod}
                className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[170px_minmax(0,auto)_minmax(0,1fr)_auto] md:items-center"
              >
                <input type="hidden" name="code" value={m.code} />
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className={`h-2 w-2 rounded-full ${m.isEnabled ? "bg-good" : "bg-line"}`} />
                  {m.label}
                </span>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  <SwitchField name="isEnabled" label="Enabled" defaultChecked={m.isEnabled} />
                  <SwitchField name="online" label="Online" defaultChecked={m.online} />
                  <SwitchField name="inStore" label="In store" defaultChecked={m.inStore} />
                </div>
                <input name="instructions" defaultValue={m.instructions ?? ""} placeholder="What customers see" className={`${inputClass} w-full`} />
              </ActionForm>
            ))}
          </div>
        </Card>

        <Card title="Bank transfer details (shown to customers)">
          <ActionForm action={saveSetting}>
            <input type="hidden" name="key" value="bank_transfer" />
            <Field label="Bank"><input name="bankName" defaultValue={s.bank_transfer?.bankName ?? ""} className={inputClass} /></Field>
            <Field label="Account name"><input name="accountName" defaultValue={s.bank_transfer?.accountName ?? ""} className={inputClass} /></Field>
            <Field label="Account number"><input name="accountNumber" defaultValue={s.bank_transfer?.accountNumber ?? ""} className={inputClass} /></Field>
          </ActionForm>
        </Card>

        <Card title="Delivery">
          <ActionForm action={saveSetting}>
            <input type="hidden" name="key" value="delivery" />
            <input type="hidden" name="$num_flatFee" value="1" />
            <input type="hidden" name="$num_freeOver" value="1" />
            <Field label="Flat fee (₦)"><input name="flatFee" type="number" defaultValue={s.delivery?.flatFee ?? 0} className={inputClass} /></Field>
            <Field label="Free over (₦)"><input name="freeOver" type="number" defaultValue={s.delivery?.freeOver ?? ""} className={inputClass} /></Field>
            <Field label="Note"><input name="note" defaultValue={s.delivery?.note ?? ""} className={`${inputClass} min-w-80`} /></Field>
          </ActionForm>
        </Card>

        <Card title="Stock hold for unpaid walk-in sales" description="Unpaid app orders are cancelled after 24 hours.">
          <ActionForm action={saveSetting}>
            <input type="hidden" name="key" value="reservation_hold" />
            <input type="hidden" name="$num_minutes" value="1" />
            <Field label="Minutes"><input name="minutes" type="number" min={5} defaultValue={s.reservation_hold?.minutes ?? 30} className={inputClass} /></Field>
          </ActionForm>
        </Card>

        <Card title="Customer support contacts">
          <ActionForm action={saveSetting}>
            <input type="hidden" name="key" value="support" />
            <Field label="Phone"><input name="phone" defaultValue={s.support?.phone ?? ""} className={inputClass} /></Field>
            <Field label="Email"><input name="email" defaultValue={s.support?.email ?? ""} className={inputClass} /></Field>
            <Field label="WhatsApp"><input name="whatsapp" defaultValue={s.support?.whatsapp ?? ""} className={inputClass} /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
