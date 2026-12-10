// Captures the Delora responses the Fund step's tests read, from the public
// API with no key (docs.delora.build/api-reference/rate-limits: routing works
// unauthenticated at 200 requests per two hours). Rerun to refresh them:
//
//   node shared/fixtures/delora/capture.mjs
//
// Slippage is sent as 0.005, the 50 bps the Fund step asks for
// (clients/web/src/lib/fund/config.ts), so the spread a test checks is the
// one production asks for.
//
// Each file is the response body exactly as it arrived, wrapped with the
// request that produced it and when, so a test can say what it is reading.
// The EVM sender is a public address chosen only because it held USDC on
// these chains when captured; no transaction was signed or sent for it. The
// Solana receiver is the Playwright test wallet's key (32 bytes of 1), so a
// browser test can be answered with a quote naming the wallet it connects.
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const API = "https://api.delora.build/v1";
const here = path.dirname(fileURLToPath(import.meta.url));
const SENDER = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const RECEIVER = "4vJ9JU1bJJE96FWSJKvHsmmFZjwQXW8UTQpLzMAnX1d";
const SOLANA = 1000000001;
const SOLANA_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOLANA_NATIVE = "11111111111111111111111111111111";

const quotes = {
  "base-usdc-to-solana-usdc": { originChainId: 8453, originCurrency: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", destinationCurrency: SOLANA_USDC, amount: "25000000" },
  "base-usdc-to-solana-usdc-fee-skipped": { originChainId: 8453, originCurrency: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", destinationCurrency: SOLANA_USDC, amount: "25000000", integrator: "seametry-fixture-unregistered", fee: "0.0005" },
  "base-usdc-to-solana-sol": { originChainId: 8453, originCurrency: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", destinationCurrency: SOLANA_NATIVE, amount: "2000000" },
  "arbitrum-usdc-to-solana-usdc": { originChainId: 42161, originCurrency: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", destinationCurrency: SOLANA_USDC, amount: "25000000" },
  "ethereum-usdc-to-solana-usdc": { originChainId: 1, originCurrency: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", destinationCurrency: SOLANA_USDC, amount: "25000000" },
  "optimism-usdc-to-solana-usdc": { originChainId: 10, originCurrency: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", destinationCurrency: SOLANA_USDC, amount: "25000000" },
  "polygon-usdc-to-solana-usdc": { originChainId: 137, originCurrency: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", destinationCurrency: SOLANA_USDC, amount: "25000000" },
  "base-usdt-to-solana-usdc": { originChainId: 8453, originCurrency: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2", destinationCurrency: SOLANA_USDC, amount: "25000000" },
};

async function capture(name, url) {
  const response = await fetch(url, { redirect: "error" });
  const body = await response.json();
  const record = { request: url, status: response.status, capturedAt: new Date().toISOString(), body };
  await writeFile(path.join(here, `${name}.json`), JSON.stringify(record, null, 2) + "\n");
  console.log(name, response.status, body.adapter ?? body.code ?? "");
}

await capture("chains", `${API}/chains`);
for (const [name, params] of Object.entries(quotes)) {
  const query = new URLSearchParams({ senderAddress: SENDER, receiverAddress: RECEIVER, destinationChainId: String(SOLANA), slippage: "0.005", ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
  await capture(name, `${API}/quotes?${query}`);
}
// A pair no adapter routes, for the refusal path: Solana to Solana between
// the same token.
await capture("no-route", `${API}/quotes?${new URLSearchParams({ senderAddress: RECEIVER, receiverAddress: RECEIVER, originChainId: String(SOLANA), destinationChainId: String(SOLANA), originCurrency: SOLANA_USDC, destinationCurrency: SOLANA_USDC, amount: "1000000" })}`);
