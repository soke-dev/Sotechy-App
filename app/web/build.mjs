// Bundles the two pages' scripts for the browser (Sotechy serves them at sotechy.shop/pay/stellar and
// sotechy.shop/wallet/stellar): npm install, then node build.mjs
import { build } from "esbuild";
for (const [entry, out] of [["pay.ts", "dist/pay/stellar.js"], ["wallet.ts", "dist/wallet/stellar.js"]]) {
  await build({ entryPoints: [entry], outfile: out, bundle: true, minify: true, format: "esm", platform: "browser", target: "es2020", define: { global: "globalThis", "process.env.NODE_ENV": '"production"' }, legalComments: "none", logLevel: "warning" });
}
console.log("built");
