import { z } from "zod";

/** Pasted values lose stray spaces and line breaks, and a blank one counts as not set */
const trimmed = <T extends z.ZodTypeAny>(type: T) => z.preprocess((v) => (typeof v === "string" ? v.trim() || undefined : v), type);

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  /** "on" makes admins re-enter their password for money moves and approvals; off for now */
  ADMIN_PASSWORD_CHECKS: z.enum(["on", "off"]).default("off"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  CORS_ORIGINS: z.string().default("http://localhost:3000,http://localhost:3001,http://localhost:8081"),
  /** Comma-separated Google OAuth client IDs (iOS, Android, web) accepted for Google sign-in */
  GOOGLE_CLIENT_IDS: z.string().default(""),
  /** Defaults to https://business.usemoneymoves.xyz/api/v1 (test and live share it) */
  MONEYMOVES_API_URL: z.string().optional(),
  /** sk_test_… or sk_live_… from Money Moves → Developers → API keys */
  MONEYMOVES_SECRET_KEY: z.string().optional(),
  /** whsec_… from Money Moves → Developers → Webhooks (test and live have different secrets) */
  MONEYMOVES_WEBHOOK_SECRET: z.string().optional(),
  /** Direct key from Money Moves → Direct payments: bank-transfer checkouts with no fee */
  MONEYMOVES_DIRECT_KEY: z.string().optional(),
  /** This API's public URL, e.g. https://api.sotechy.shop (Railway sets RAILWAY_PUBLIC_DOMAIN automatically) */
  PUBLIC_API_URL: z.string().optional(),
  RAILWAY_PUBLIC_DOMAIN: z.string().optional(),
  /** The customer app's URL scheme, used to send people back to the app after paying */
  APP_SCHEME: z.string().default("sotechy"),
  /** re_… from Resend → API Keys. Without it, emails are printed to the console instead of sent. */
  RESEND_API_KEY: z.string().optional(),
  /** Address suggestions while typing (geoapify.com); empty = no suggestions */
  GEOAPIFY_API_KEY: z.string().optional(),
  /** Payouts to stores (Flutterwave v3 secret key, FLWSECK-…) and the secret hash set on its webhook */
  /** Which service pays stores */
  /** WhatsApp alerts to admins (Meta WhatsApp Cloud API): a permanent token and the sending number's id */
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  /** The approved template for "a payout needs your approval" and its language */
  WHATSAPP_PAYOUT_TEMPLATE: z.string().default("payout_approval"),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().default("en"),
  /** Extra phone numbers for admin alerts, comma-separated (admins' own phone numbers are used too) */
  ADMIN_ALERT_PHONES: z.string().default(""),
  PAYOUT_PROVIDER: z.enum(["bachs", "flutterwave"]).default("bachs"),
  /** Bachs API key (sk_live_… or sk_sandbox_…) and the signing secret of its webhook endpoint */
  BACHS_SECRET_KEY: z.string().optional(),
  BACHS_WEBHOOK_SECRET: z.string().optional(),
  /** Only to point at another Bachs environment; otherwise chosen from the key */
  BACHS_API_URL: z.string().url().optional(),
  FLUTTERWAVE_SECRET_KEY: z.string().optional(),
  FLUTTERWAVE_WEBHOOK_HASH: z.string().optional(),
  /** Outside production, emails are only printed unless this is "true" (so local runs don't use the Resend quota) */
  EMAIL_SEND_IN_DEV: z.enum(["true", "false"]).default("false"),
  /** Sender for all emails; the domain must be verified in Resend */
  EMAIL_FROM: z.string().default("Sotechy <hello@sotechy.shop>"),
  /** Didit identity checks for merchants (ID document + liveness): Console → API keys / Workflows / Webhooks */
  DIDIT_API_KEY: z.string().optional(),
  DIDIT_WORKFLOW_ID: z.string().optional(),
  DIDIT_WEBHOOK_SECRET: z.string().optional(),
  /** Nomba (developer.nomba.com → API keys): checks the name on a store's payout bank account */
  NOMBA_CLIENT_ID: z.string().optional(),
  NOMBA_CLIENT_SECRET: z.string().optional(),
  /** The parent business account's id, sent as the accountId header */
  NOMBA_ACCOUNT_ID: z.string().optional(),
  /** Only to point at Nomba's sandbox (https://sandbox.nomba.com); otherwise the live API */
  NOMBA_API_URL: z.string().url().optional(),
  /** The signature key set with the webhook on Nomba's dashboard (Developer → Webhook), for checking its events */
  NOMBA_WEBHOOK_SECRET: z.string().optional(),
  /** The operator wallet's private key (0x…): writes token movements and receipts on chain. Never the owner key. */
  CHAIN_OPERATOR_KEY: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/, "CHAIN_OPERATOR_KEY must be a 0x… private key")
    .optional(),
  /** Outside production, nothing is written on chain unless this is "true" (local runs must not spend gas) */
  CHAIN_WRITES_IN_DEV: z.enum(["true", "false"]).default("false"),
  /** Own RPC endpoints, if the public ones get slow or rate-limited */
  MONAD_RPC_URL: z.string().url().optional(),
  BASE_RPC_URL: z.string().url().optional(),
  /** NEAR mirror: every token change and receipt is also written there (off without the operator key) */
  NEAR_NETWORK: z.enum(["mainnet", "testnet"]).default("testnet"),
  NEAR_RPC_URL: trimmed(z.string().url().optional()),
  /** The operator account (e.g. api.sotechy.near) and its key (ed25519:…). Never the owner's key. */
  NEAR_OPERATOR_ACCOUNT: trimmed(z.string().optional()),
  NEAR_OPERATOR_KEY: trimmed(
    z
      .string()
      .regex(/^ed25519:[1-9A-HJ-NP-Za-km-z]+$/, "NEAR_OPERATOR_KEY must be an ed25519:… key")
      .optional(),
  ),
  /** The Sotechy contract on NEAR (store tokens and receipts), e.g. contract.sotechy.near */
  NEAR_CONTRACT: trimmed(z.string().optional()),
  /** Pay with any coin through NEAR Intents: Sotechy's Base address that receives the USDC (off without it) */
  INTENTS_RECIPIENT: trimmed(
    z
      .string()
      .regex(/^0x[0-9a-fA-F]{40}$/, "INTENTS_RECIPIENT must be a 0x… address")
      .optional(),
  ),
  /** 1Click API key from NEAR Intents (optional; without it 1Click adds its unauthenticated fee) */
  ONECLICK_JWT: trimmed(z.string().optional()),
  /** Alchemy key: fast, reliable lookups for spotting crypto payments on Solana, Ethereum, Base and BNB Chain
   *  (free public nodes are used without it, and as a fallback) */
  ALCHEMY_API_KEY: trimmed(z.string().optional()),
  /** Pay with USDT on X Layer: Sotechy's escrow there (github.com/soke-dev/sotechy-xlayer). TapeOut circuits decide
   *  when an order's money is released to Sotechy, for the store's normal payout, or refunded. Off without it.
   *  It's run with CHAIN_OPERATOR_KEY, the escrow's operator. */
  XLAYER_ESCROW: trimmed(
    z
      .string()
      .regex(/^0x[0-9a-fA-F]{40}$/, "XLAYER_ESCROW must be a 0x… address")
      .optional(),
  ),
  XLAYER_RPC_URL: trimmed(z.string().url().optional()),
  /** The page where buyers sign their USDT payment (on the website) */
  XLAYER_PAY_PAGE: z.string().url().default("https://sotechy.shop/pay/usdt"),
  /** Stellar: USDC payments (to the treasury), receipts and store tokens. Off until the operator secret is set. */
  STELLAR_NETWORK: z.enum(["mainnet", "testnet"]).default("mainnet"),
  /** The operator's secret seed (S…): issues store tokens, records receipts, pays for passkey wallets. Never the treasury's. */
  STELLAR_OPERATOR_SECRET: trimmed(
    z
      .string()
      .regex(/^S[A-Z2-7]{55}$/, "STELLAR_OPERATOR_SECRET must be a Stellar secret seed (S…)")
      .optional(),
  ),
  /** Where shoppers' USDC goes (G…); its key is kept off this server */
  STELLAR_TREASURY: trimmed(
    z
      .string()
      .regex(/^G[A-Z2-7]{55}$/, "STELLAR_TREASURY must be a Stellar account (G…)")
      .optional(),
  ),
  /** The receipt NFT contract (C…, stellar/contracts/receipts); without it receipts are fingerprint transactions only */
  STELLAR_RECEIPTS_CONTRACT: trimmed(z.string().regex(/^C[A-Z2-7]{55}$/, "STELLAR_RECEIPTS_CONTRACT must be a Stellar contract (C…)").optional()),
  STELLAR_RPC_URL: trimmed(z.string().url().optional()),
  /** Testnet only: an issuer whose "USDC" stands in for Circle's, for end-to-end tests */
  STELLAR_TEST_USDC_ISSUER: trimmed(z.string().regex(/^G[A-Z2-7]{55}$/).optional()),
  STELLAR_HORIZON_URL: trimmed(z.string().url().optional()),
  /** The pages where shoppers pay with Stellar and make their passkey wallet (on the website) */
  STELLAR_PAY_PAGE: z.string().url().default("https://sotechy.shop/pay/stellar"),
  STELLAR_WALLET_PAGE: z.string().url().default("https://sotechy.shop/wallet/stellar"),
  /** The merchant dashboard, where Didit sends people back after their check */
  MERCHANT_APP_URL: z.string().default("https://merchant.sotechy.shop"),
});

export const env = schema.parse(process.env);
/** The web version of the app is always allowed, on top of CORS_ORIGINS */
const ALWAYS_ALLOWED = ["https://app.sotechy.shop"];
export const corsOrigins = [...new Set([...env.CORS_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean), ...ALWAYS_ALLOWED])];
export const publicApiUrl = (env.PUBLIC_API_URL || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : "")).replace(/\/+$/, "");
