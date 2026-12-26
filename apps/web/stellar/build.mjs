// Bundles the Stellar pages' scripts for the browser: public/pay/stellar.js and public/wallet/stellar.js.
// Run from apps/web: node stellar/build.mjs
import { build } from "esbuild";
for (const [entry, out] of [["stellar/pay.ts", "public/pay/stellar.js"], ["stellar/wallet.ts", "public/wallet/stellar.js"]]) {
  await build({ entryPoints: [entry], outfile: out, bundle: true, minify: true, format: "esm", platform: "browser", target: "es2020", define: { global: "globalThis", "process.env.NODE_ENV": '"production"' }, legalComments: "none", logLevel: "warning" });
}
console.log("built");
