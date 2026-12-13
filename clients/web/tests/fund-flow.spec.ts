import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { Keypair } from "@solana/web3.js";
import { readFileSync, readdirSync } from "node:fs";
import { registerTestWallet } from "./test-wallet";

// The Fund step's routes against Delora's captured answers in the fixture
// (tests/terminal-api-fixture.mjs), and its dialog against a scripted EIP-1193
// wallet. Each route test uses its own Solana wallet, so the balances the
// fixture answers for it are its own.

const FIXTURE = "http://127.0.0.1:3846";
const SENDER = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

type Report = { kind: string; secret: string | null; body: Record<string, unknown> };
const reports = async (request: APIRequestContext): Promise<Report[]> => (await request.get(`${FIXTURE}/fixture/activity`)).json();
const freshWallet = () => Keypair.generate().publicKey.toBase58();

async function holds(request: APIRequestContext, owner: string, usdc: string, lamports = "0") {
  await request.post(`${FIXTURE}/fixture/mainnet-balance`, { data: { owner, usdc, lamports } });
}

const quoteBody = (wallet: string, extra: Record<string, unknown> = {}) => ({
  wallet, purpose: "settlement", sourceChain: "base", sourceToken: BASE_USDC, sourceAddress: SENDER, targetAtoms: "25000000", ...extra,
});

test.describe.configure({ mode: "serial" });

test("a quote covers the shortfall, comes back signed, is recorded, and never carries the key", async ({ request }) => {
  const wallet = freshWallet();
  await holds(request, wallet, "1000000");
  const response = await request.post("/api/fund/quote", { data: quoteBody(wallet) });
  expect(response.status(), await response.text()).toBe(200);
  const text = await response.text();
  expect(text).not.toContain("fixture-delora-key-not-real");
  expect(text).not.toContain("api.delora.build");
  const quote = JSON.parse(text);
  expect(quote.approval).toMatch(/^fund1\./);
  expect(BigInt(quote.minOut)).toBeGreaterThanOrEqual(25_000_000n);
  expect(quote.spender).toBe("0x12B797D9d7947c4cb97e87178182835e31530597");
  expect(quote.call.to).toBe(quote.spender);
  expect(quote.feeBps).toBe(10);
  // The Fees line comes from Delora's captured Base quote, scaled by the fixture
  // with the amount: what is sent minus the expected output, in USDC.
  const sent = BigInt(quote.amount);
  const cost = sent - BigInt(quote.expectedOut);
  expect(quote.cost).toEqual({ basis: "difference", atoms: cost.toString(), scale: 6, symbol: "USDC", percentHundredths: ((2n * cost * 10_000n + sent) / (2n * sent)).toString() });

  const asked = (await (await request.get(`${FIXTURE}/fixture/delora-requests`)).json()) as { path: string; query: Record<string, string>; apiKey: string | null }[];
  const mine = asked.filter((entry) => entry.path === "/delora/v1/quotes" && entry.query.receiverAddress === wallet);
  expect(mine.length).toBeGreaterThanOrEqual(2);
  for (const entry of mine) {
    expect(entry.apiKey).toBe("fixture-delora-key-not-real");
    expect(entry.query).toMatchObject({ integrator: "seametry-fixture", fee: "0.001", slippage: "0.005", destinationChainId: "1000000001" });
  }
  expect(mine.at(-1)!.query.amount).toBe(quote.amount);

  await expect.poll(async () => (await reports(request)).filter((r) => r.kind === "fundings" && r.body.destination_wallet === wallet)).toHaveLength(1);
  const [report] = (await reports(request)).filter((r) => r.kind === "fundings" && r.body.destination_wallet === wallet);
  expect(report.secret).toBe("fixture-activity-secret");
  expect(report.body).toMatchObject({
    id: quote.fundingId, purpose: "settlement", source_family: "evm", source_chain: "base", dest_chain: "solana",
    in: { atoms: quote.amount, scale: 6 }, min_out: { atoms: quote.minOut, scale: 6 }, baseline: { atoms: "1000000", scale: 6 },
    adapter: "RELAY", integrator_fee_bps: 10, quote_warnings: [], deployment: "development",
  });
});

test("a quote whose route delivers to another wallet than the connected one is refused", async ({ request }) => {
  const wallet = freshWallet();
  await holds(request, wallet, "0");
  await request.post(`${FIXTURE}/fixture/delora-misroute`, { data: { receiver: wallet } });
  const response = await request.post("/api/fund/quote", { data: quoteBody(wallet) });
  expect(response.status()).toBe(422);
  expect((await response.json()).error).toContain("receiver");
});

test("a quote Delora answers with the fee-skipped warning is still offered and recorded with the warning", async ({ request }) => {
  const wallet = freshWallet();
  await holds(request, wallet, "0");
  await request.post(`${FIXTURE}/fixture/delora-fee-skipped`, { data: { receiver: wallet } });
  const response = await request.post("/api/fund/quote", { data: quoteBody(wallet) });
  expect(response.status(), await response.text()).toBe(200);
  await expect.poll(async () => (await reports(request)).filter((r) => r.kind === "fundings" && r.body.destination_wallet === wallet)).toHaveLength(1);
  const [report] = (await reports(request)).filter((r) => r.kind === "fundings" && r.body.destination_wallet === wallet);
  expect(report.body.quote_warnings).toEqual([expect.objectContaining({ code: "INTEGRATOR_WALLET_NOT_CONFIGURED_FEE_SKIPPED" })]);
});

test("the quote route refuses what it does not offer, naming what it expected", async ({ request }) => {
  const wallet = freshWallet();
  const cases: [Record<string, unknown>, number, string][] = [
    [{ wallet: "not-an-address" }, 400, "Solana address"],
    [{ purpose: "redeem" }, 400, "purpose"],
    [{ sourceAddress: "0x1234" }, 400, "sourceAddress"],
    [{ targetAtoms: "0" }, 400, "targetAtoms"],
    [{ sourceChain: "robinhood", sourceToken: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" }, 400, "not a funding source"],
    [{ targetAtoms: "600000000" }, 422, "cap"],
    [{ sourceAtoms: "25000000" }, 400, "exactly one of targetAtoms"],
    [{ targetAtoms: undefined }, 400, "exactly one of targetAtoms"],
    [{ targetAtoms: undefined, sourceAtoms: "0" }, 400, "sourceAtoms"],
    [{ targetAtoms: undefined, sourceAtoms: "600000000" }, 422, "cap"],
  ];
  await holds(request, wallet, "0");
  for (const [change, status, words] of cases) {
    const response = await request.post("/api/fund/quote", { data: quoteBody(wallet, change) });
    expect(response.status(), JSON.stringify(change)).toBe(status);
    expect((await response.json()).error, JSON.stringify(change)).toContain(words);
  }
});

test("an amount to send is quoted as it stands, without sizing toward an arrival", async ({ request }) => {
  const wallet = freshWallet();
  await holds(request, wallet, "0");
  const response = await request.post("/api/fund/quote", { data: quoteBody(wallet, { targetAtoms: undefined, sourceAtoms: "2800000" }) });
  expect(response.status()).toBe(200);
  const quote = await response.json();
  expect(quote.amount).toBe("2800000");
  expect(BigInt(quote.minOut)).toBeGreaterThan(0n);
  expect(BigInt(quote.minOut)).toBeLessThan(2_800_000n);
});

test("source balances are read for every offered chain, and a chain that could not be read is listed with its reason", async ({ request }) => {
  await request.post(`${FIXTURE}/fixture/evm-balance`, { data: { chain: "base", address: SENDER, native: "0", tokens: { [BASE_USDC]: "2800000" } } });
  await request.post(`${FIXTURE}/fixture/evm-down`, { data: { chain: "polygon" } });
  try {
    const response = await request.get(`/api/fund/sources?address=${SENDER}`);
    expect(response.status()).toBe(200);
    const body = await response.json() as { observedAt: string; chains: { chain: string; source: string; native?: string; tokens?: Record<string, string>; unavailable?: string }[] };
    expect(body.chains.map((entry) => entry.chain)).toEqual(["base", "ethereum", "arbitrum", "optimism", "polygon"]);
    expect(body.chains[0]).toMatchObject({ chain: "base", source: "127.0.0.1:3846", native: "0", tokens: { [BASE_USDC]: "2800000", "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2": "0" } });
    expect(body.chains[4]!.unavailable).toContain("503");
    expect(Date.parse(body.observedAt)).not.toBeNaN();
    expect((await request.get("/api/fund/sources?address=0x1234")).status()).toBe(400);
  } finally {
    await request.post(`${FIXTURE}/fixture/evm-down`, { data: { chain: "polygon", down: false } });
  }
});

test("a sent funding is recorded once with its hash, and arrives only when the wallet's balance rose", async ({ request }) => {
  const wallet = freshWallet();
  await holds(request, wallet, "1000000");
  const quote = await (await request.post("/api/fund/quote", { data: quoteBody(wallet) })).json();
  const txHash = "0x" + "ab".repeat(32);
  expect((await request.post("/api/fund/submitted", { data: { approval: quote.approval, txHash } })).status()).toBe(200);
  expect((await request.post("/api/fund/submitted", { data: { approval: quote.approval.slice(0, -2) + "xx", txHash } })).status()).toBe(403);
  await expect.poll(async () => (await reports(request)).filter((r) => r.kind === "fundings/submissions" && r.body.id === quote.fundingId)).toHaveLength(1);

  // Delora says success; the wallet shows nothing new, so it is not arrived.
  await request.post(`${FIXTURE}/fixture/delora-tracking`, { data: { status: "success" } });
  const early = await (await request.post("/api/fund/status", { data: { approval: quote.approval, txHash, askVendor: true } })).json();
  expect(early).toMatchObject({ state: "arriving", vendorStatus: "success" });
  await expect.poll(async () => (await reports(request)).filter((r) => r.kind === "fundings/observations" && r.body.id === quote.fundingId)).toHaveLength(1);
  const [vendorOnly] = (await reports(request)).filter((r) => r.kind === "fundings/observations" && r.body.id === quote.fundingId);
  expect(vendorOnly.body).toMatchObject({ vendor_status: "success" });
  expect(vendorOnly.body.arrived).toBeUndefined();

  await holds(request, wallet, (1_000_000n + BigInt(quote.minOut)).toString());
  const arrived = await (await request.post("/api/fund/status", { data: { approval: quote.approval, txHash } })).json();
  expect(arrived).toMatchObject({ state: "arrived", arrived: quote.minOut });
  await expect.poll(async () => (await reports(request)).filter((r) => r.kind === "fundings/observations" && r.body.id === quote.fundingId && r.body.arrived)).toHaveLength(1);
  await request.post(`${FIXTURE}/fixture/delora-tracking`, { data: { status: "bridge_pending" } });
});

test("a SOL shortfall is quoted as native SOL into the wallet", async ({ request }) => {
  const wallet = freshWallet();
  await holds(request, wallet, "0", "1000");
  const response = await request.post("/api/fund/quote", { data: quoteBody(wallet, { purpose: "gas", targetAtoms: "5000000" }) });
  expect(response.status(), await response.text()).toBe(200);
  const quote = await response.json();
  expect(quote.dest).toMatchObject({ symbol: "SOL", decimals: 9, wallet });
  expect(BigInt(quote.minOut)).toBeGreaterThanOrEqual(5_000_000n);
  expect(quote.adapter).toBe("MAYAN_SWIFT");
});

test("the built browser code names neither Delora's key variable nor its API origin", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(`${dir}/${entry.name}`);
      else if (entry.name.endsWith(".js")) files.push(`${dir}/${entry.name}`);
    }
  };
  walk(".next/static");
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    expect(text.includes("DELORA_API_KEY"), file).toBe(false);
    expect(text.includes("api.delora.build"), file).toBe(false);
  }
});

/**
 * An EIP-6963 wallet that answers as an EVM wallet would: one account, Base
 * after a switch, no allowance until an approval, receipts at once. Every
 * request is kept on window.__evmRequests for the test to read.
 */
async function registerEvmWallet(page: Page, { declineSend = false, tokenAtoms = "1000000000", nativeWei = "1000000000000000", shared = false }: { declineSend?: boolean; tokenAtoms?: string; nativeWei?: string; shared?: boolean } = {}) {
  await page.addInitScript(({ sender, declines, token, native, sharing }) => {
    const requests: { method: string; params?: unknown[] }[] = [];
    (window as unknown as { __evmRequests: typeof requests }).__evmRequests = requests;
    let chain = "0x1";
    let allowed = 0n;
    const provider = {
      async request({ method, params }: { method: string; params?: unknown[] }) {
        requests.push({ method, params });
        switch (method) {
          case "eth_requestAccounts": return [sender];
          // A wallet shares accounts without a prompt only with a site it connected to before.
          case "eth_accounts": return sharing ? [sender] : [];
          case "eth_chainId": return chain;
          case "wallet_switchEthereumChain": chain = (params![0] as { chainId: string }).chainId; return null;
          // balanceOf answers the token balance; the only other call is allowance.
          case "eth_call": return "0x" + ((params![0] as { data: string }).data.startsWith("0x70a08231") ? BigInt(token) : allowed).toString(16).padStart(64, "0");
          case "eth_getBalance": return "0x" + BigInt(native).toString(16);
          // As Phantom answered the Fund step's estimate on Base (11 December 2026).
          case "eth_estimateGas": throw Object.assign(new Error("Missing or invalid parameters."), { code: -32000 });
          case "eth_getTransactionReceipt": return { status: "0x1" };
          case "eth_sendTransaction": {
            const tx = params![0] as { data: string; value: string };
            // A strict wallet refuses a quantity with a leading zero, such as the "0x00" Delora's calldata carries.
            if (/^0x(0[0-9a-fA-F]|$)/.test(tx.value)) throw Object.assign(new Error("Missing or invalid parameters."), { code: -32000 });
            if (tx.data.startsWith("0x095ea7b3")) { allowed = BigInt("0x" + tx.data.slice(74)); return "0x" + "11".repeat(32); }
            if (declines) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
            return "0x" + "22".repeat(32);
          }
          default: throw new Error("unexpected " + method);
        }
      },
    };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "fixture-evm", name: "Fixture EVM", icon: "", rdns: "test.fixture" }, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
  }, { sender: SENDER, declines: declineSend, token: tokenAtoms, native: nativeWei, sharing: shared });
}

const fixtureQuote = {
  fundingId: "7b1e2a3c-4d5e-4f60-8a1b-2c3d4e5f6a7b",
  approval: "fund1.fixture.fixture",
  expiresAt: "2099-01-01T00:00:00.000Z",
  purpose: "settlement",
  source: { chain: "base", name: "Base", evmChainId: 8453, explorerTx: "https://basescan.org/tx/", token: { symbol: "USDC", address: BASE_USDC, decimals: 6 }, address: SENDER },
  dest: { symbol: "USDC", address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6, wallet: "4vJ9JU1bJJE96FWSJKvHsmmFZjwQXW8UTQpLzMAnX1d" },
  amount: "4040000",
  expectedOut: "4020000",
  minOut: "4000000",
  adapter: "RELAY",
  estimatedTimeSec: 30,
  feeBps: 5,
  // 4.040000 USDC sent minus 4.020000 expected: 0.020000 USDC, 0.495% rounded half up.
  cost: { basis: "difference", atoms: "20000", scale: 6, symbol: "USDC", percentHundredths: "50" },
  spender: "0x12B797D9d7947c4cb97e87178182835e31530597",
  call: { to: "0x12B797D9d7947c4cb97e87178182835e31530597", value: "0x00", data: "0xa3443faa00" },
  bridgeScan: "https://www.relay.link/transaction/{txHash}",
};

async function openShortfall(page: Page) {
  await page.goto("/app/baskets/prime-seven?amount=7");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("region", { name: "Buy Prime Seven" }).getByRole("button", { name: "Buy basket" }).click();
  const dialog = page.getByRole("dialog", { name: "Fund the wallet or lower the amount" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("the shortfall dialog funds from an EVM wallet, then buys again once the funds arrived", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page);
  let prepares = 0;
  await page.route("**/api/allocation/prepare-batch", (route) => {
    prepares += 1;
    return route.fulfill({ status: 402, json: { error: "This wallet holds 3.000000 USDC; the Allocation requires 7.000000 USDC.", shortfall: { asset: "USDC", atoms: "4000000" } } });
  });
  let asked: Record<string, unknown> | undefined;
  await page.route("**/api/fund/quote", (route) => { asked = route.request().postDataJSON(); return route.fulfill({ json: fixtureQuote }); });
  let submitted: Record<string, unknown> | undefined;
  await page.route("**/api/fund/submitted", (route) => { submitted = route.request().postDataJSON(); return route.fulfill({ json: { recorded: true } }); });
  await page.route("**/api/fund/status", (route) => route.fulfill({ json: { state: "arrived", arrived: "4010000", balance: "7.010000" } }));
  await page.clock.install();

  const dialog = await openShortfall(page);
  await dialog.getByRole("button", { name: "Fund from another chain" }).click();
  await page.clock.runFor(500);
  await dialog.getByRole("button", { name: "Connect Fixture EVM" }).click();
  await dialog.getByRole("button", { name: "Pay with, USDC on Base" }).click();
  await dialog.getByRole("option", { name: "USDC on Base" }).click();
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  expect(asked).toMatchObject({ wallet: "4vJ9JU1bJJE96FWSJKvHsmmFZjwQXW8UTQpLzMAnX1d", purpose: "settlement", sourceChain: "base", sourceAddress: SENDER, targetAtoms: "4000000" });
  await expect(dialog.getByRole("region", { name: "You send" })).toContainText("4.040000");
  await expect(dialog).toContainText("4.000000 USDC");
  await expect(dialog.locator("dt", { hasText: /^Fees$/ }).locator("xpath=following-sibling::dd[1]")).toHaveText("0.020000 USDC (0.50%)");
  await expect(dialog.locator("dt", { hasText: "Seametry funding fee" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Approve and send" }).click();
  await expect(dialog.getByRole("status")).toContainText("Sent. Waiting for it to arrive");
  expect(submitted).toEqual({ approval: fixtureQuote.approval, txHash: "0x" + "22".repeat(32) });

  const requests = await page.evaluate(() => (window as unknown as { __evmRequests: { method: string; params?: unknown[] }[] }).__evmRequests);
  const sends = requests.filter((entry) => entry.method === "eth_sendTransaction").map((entry) => entry.params![0] as { to: string; data: string });
  expect(requests.some((entry) => entry.method === "wallet_switchEthereumChain")).toBe(true);
  // The approval is for exactly the amount sent, to the pinned contract; then the quoted call, unchanged.
  expect(sends[0]).toMatchObject({ to: BASE_USDC, data: "0x095ea7b3" + "0".repeat(24) + fixtureQuote.spender.slice(2).toLowerCase() + (4_040_000n).toString(16).padStart(64, "0") });
  expect(sends[1]).toMatchObject({ to: fixtureQuote.call.to, data: fixtureQuote.call.data });

  await page.clock.runFor(16_000);
  await expect(dialog).toContainText("4.010000 USDC arrived in your Solana wallet");
  await expect(dialog.getByRole("link", { name: "Bridge tracker (RELAY)" })).toHaveAttribute("href", "https://www.relay.link/transaction/0x" + "22".repeat(32));
  const before = prepares;
  await dialog.getByRole("button", { name: "Continue to buy" }).click();
  await expect.poll(() => prepares).toBe(before + 1);
});

test("declining the transfer in the EVM wallet says nothing was sent, and Adjust amount still works", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page, { declineSend: true });
  await page.route("**/api/allocation/prepare-batch", (route) =>
    route.fulfill({ status: 402, json: { error: "Add at least 0.005000000 SOL.", shortfall: { asset: "SOL", atoms: "5000000" } } }));
  let asked: Record<string, unknown> | undefined;
  await page.route("**/api/fund/quote", (route) => {
    asked = route.request().postDataJSON();
    return route.fulfill({ json: { ...fixtureQuote, purpose: "gas", dest: { ...fixtureQuote.dest, symbol: "SOL", decimals: 9 }, minOut: "5000000", expectedOut: "5100000" } });
  });
  await page.clock.install();
  const dialog = await openShortfall(page);
  await dialog.getByRole("button", { name: "Fund from another chain" }).click();
  await expect(dialog.getByRole("region", { name: "You receive" })).toContainText(/SOL\s*Solana\s*0\.005000000/);
  await page.clock.runFor(500);
  await dialog.getByRole("button", { name: "Connect Fixture EVM" }).click();
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  expect(asked).toMatchObject({ purpose: "gas", targetAtoms: "5000000" });
  await dialog.getByRole("button", { name: "Approve and send" }).click();
  await expect(dialog.getByRole("alert")).toContainText("You declined in your wallet. Nothing was sent.");
  await dialog.getByRole("button", { name: "Adjust amount" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Buy Prime Seven" }).getByLabel("USDC to spend")).toBeFocused();
});

test("the order sheet's Receiving wallet opens Fund wallet, which quotes the typed USDC amount and closes once it arrived, without buying", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page);
  let prepares = 0;
  page.on("request", (request) => { if (request.url().includes("/api/allocation/prepare")) prepares += 1; });
  const funnelKinds: string[] = [];
  await page.route("**/api/activity/funnel", (route) => {
    for (const event of (route.request().postDataJSON() as { events: { kind: string }[] }).events) funnelKinds.push(event.kind);
    return route.fulfill({ status: 204 });
  });
  let asked: Record<string, unknown> | undefined;
  await page.route("**/api/fund/quote", (route) => { asked = route.request().postDataJSON(); return route.fulfill({ json: { ...fixtureQuote, minOut: "24900000", expectedOut: "24950000", amount: "25100000",
      // 25.100000 sent minus 24.950000 expected: 0.150000 USDC, 0.5976% rounded half up.
      cost: { basis: "difference", atoms: "150000", scale: 6, symbol: "USDC", percentHundredths: "60" } } }); });
  await page.route("**/api/fund/submitted", (route) => route.fulfill({ json: { recorded: true } }));
  await page.route("**/api/fund/status", (route) => route.fulfill({ json: { state: "arrived", arrived: "25000000", balance: "25.000000" } }));
  await page.clock.install();

  await page.goto("/app/allocation");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  const sheet = page.getByRole("region", { name: "Receiving wallet" }).filter({ visible: true });
  const fundWallet = sheet.getByRole("button", { name: "Fund wallet" });
  await expect(fundWallet).toBeVisible();
  await fundWallet.click();

  const dialog = page.getByRole("dialog", { name: "Fund wallet" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Amount to send").fill("25.1");
  await page.clock.runFor(500);
  await dialog.getByRole("button", { name: "Connect Fixture EVM" }).click();
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  expect(asked).toMatchObject({ wallet: "4vJ9JU1bJJE96FWSJKvHsmmFZjwQXW8UTQpLzMAnX1d", purpose: "settlement", sourceChain: "base", sourceToken: BASE_USDC, sourceAddress: SENDER, sourceAtoms: "25100000" });
  await expect(dialog).toContainText("24.900000 USDC");
  await expect(dialog.getByRole("region", { name: "You receive" })).toContainText("4vJ9JU");
  await expect(dialog.locator("dt", { hasText: /^Fees$/ }).locator("xpath=following-sibling::dd[1]")).toHaveText("0.150000 USDC (0.60%)");
  await dialog.getByRole("button", { name: "Approve and send" }).click();
  await expect(dialog.getByRole("status")).toContainText("Sent. Waiting for it to arrive");
  await page.clock.runFor(16_000);
  await expect(dialog).toContainText("25.000000 USDC arrived in your Solana wallet");
  await expect(dialog.getByRole("button", { name: "Continue to buy" })).toHaveCount(0);

  const funding = page.getByRole("region", { name: "Funding" });
  await expect(funding.getByRole("status")).toHaveCount(0);

  const balanceReads = page.waitForRequest((request) => request.url().includes("/api/wallet/balances"));
  await dialog.getByRole("button", { name: "Close Fund wallet" }).click();
  await expect(dialog).toHaveCount(0);
  await balanceReads;
  // Once the holder has moved on, the arrival is said once more in the corner, and pressing it reads the transfer.
  const toast = funding.getByRole("status");
  await expect(toast).toContainText("Funds arrived");
  await expect(toast).toContainText("25.000000 USDC arrived in your Solana wallet from Base.");
  const transfer = page.waitForEvent("popup");
  await toast.getByRole("button", { name: "Funds arrived, read the transfer on Base" }).click();
  expect((await transfer).url()).toBe(`https://basescan.org/tx/0x${"22".repeat(32)}`);
  expect(prepares).toBe(0);
  expect(funnelKinds).toContain("fund_opened");
});

test("Fund wallet reads as one transfer panel: the source chosen from marked tokens by pointer or keyboard, nothing stated before the quote, Delora named", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page);
  let asked: Record<string, unknown> | undefined;
  await page.route("**/api/fund/quote", (route) => { asked = route.request().postDataJSON(); return route.fulfill({ json: fixtureQuote }); });
  await page.goto("/app/allocation");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("region", { name: "Receiving wallet" }).filter({ visible: true }).getByRole("button", { name: "Fund wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Fund wallet" });

  await expect(dialog.getByLabel("How funding works")).toBeVisible();
  await expect(dialog.getByText("Powered by Delora")).toBeVisible();
  // What arrives is the quote's answer, so its card waits for the quote (Storm, 12 December 2026).
  await expect(dialog.getByRole("region", { name: "You receive" })).toHaveCount(0);
  await expect(dialog.getByLabel("Amount to send")).toHaveValue("");
  await dialog.getByRole("button", { name: "Connect Fixture EVM" }).click();
  const sendCard = dialog.getByRole("region", { name: "You send" });
  await expect(sendCard).toContainText("0xd8dA");
  // The card is a well one tone into the raised sheet, not more of the sheet.
  const tone = (element: Element) => getComputedStyle(element).backgroundColor;
  expect(await sendCard.evaluate(tone)).not.toBe(await dialog.evaluate(tone));
  expect(await sendCard.locator("code").evaluate((element) => getComputedStyle(element).fontSize)).toBe("12px");

  const payWith = dialog.getByRole("button", { name: "Pay with, USDC on Base" });
  await payWith.click();
  const options = dialog.getByRole("listbox", { name: "Pay with" }).getByRole("option");
  await expect(options).toHaveText([/USDC\s*Base/, /USDT\s*Base/, /USDC\s*Ethereum/, /USDC\s*Arbitrum/, /USDC\s*Optimism/, /USDC\s*Polygon/]);
  const usdt = dialog.getByRole("option", { name: "USDT on Base" });
  // The marks are files this site serves; each must have drawn, not fallen back to its lettered tile.
  for (const [src, mark] of [["/fund/tokens/usdt.png", usdt.getByTestId("lot-mark")], ["/fund/chains/base.svg", usdt.locator("img:not([data-testid])")]] as const) {
    await expect.poll(() => mark.evaluate((element) => element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0 ? element.getAttribute("src") : `nothing drawn (${element.tagName.toLowerCase()} "${element.textContent}")`), { message: `${src} draws` }).toBe(src);
  }
  await expect(dialog.getByRole("option", { name: "USDC on Base" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "Pay with, USDT on Base" })).toBeFocused();

  await dialog.getByRole("button", { name: "Pay with, USDT on Base" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("listbox", { name: "Pay with" })).toHaveCount(0);
  // Visible alone would pass while the sheet plays its exit, so read whether it is open and not closing.
  await expect.poll(() => dialog.evaluate((sheet: HTMLDialogElement) => sheet.open && !sheet.hasAttribute("data-closing")), { message: "Escape closes the list, not the sheet" }).toBe(true);

  await dialog.getByLabel("Amount to send").fill("4.04");
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  expect(asked).toMatchObject({ sourceChain: "base", sourceToken: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2", sourceAtoms: "4040000" });
  await expect(dialog.getByRole("button", { name: "Approve and send" })).toBeVisible();
  const receiveCard = dialog.getByRole("region", { name: "You receive" });
  await expect(receiveCard).toContainText("4vJ9JU");
  await expect(receiveCard).toContainText("4.000000");
  // Editing what is sent withdraws the answer until it is asked again.
  await dialog.getByLabel("Amount to send").fill("5");
  await expect(receiveCard).toHaveCount(0);
});

/** Opens Fund wallet from the order sheet with the scripted EVM wallet connected. */
async function openFundWallet(page: Page) {
  await page.goto("/app/allocation");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("region", { name: "Receiving wallet" }).filter({ visible: true }).getByRole("button", { name: "Fund wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Fund wallet" });
  await dialog.getByRole("button", { name: "Connect Fixture EVM" }).click();
  return dialog;
}

test("with 2.8 USDC and no ETH on Base: Max sends the whole balance, and the stop says the network fee is what is missing, in red, and Start again clears the amount and withdraws the answer", async ({ page, request }) => {
  const RECEIVER = "4vJ9JU1bJJE96FWSJKvHsmmFZjwQXW8UTQpLzMAnX1d";
  await request.post(`${FIXTURE}/fixture/evm-balance`, { data: { chain: "base", address: SENDER, native: "0", tokens: { [BASE_USDC]: "2800000" } } });
  await holds(request, RECEIVER, "1500000");
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page, { tokenAtoms: "2800000", nativeWei: "0" });
  let asked: Record<string, unknown> | undefined;
  await page.route("**/api/fund/quote", (route) => { asked = route.request().postDataJSON(); return route.fulfill({ json: { ...fixtureQuote, amount: "2800000", expectedOut: "2730000", minOut: "2720000" } }); });
  const dialog = await openFundWallet(page);

  const sendCard = dialog.getByRole("region", { name: "You send" });
  await expect(sendCard).toContainText("Balance 2.8 USDC");
  await sendCard.getByRole("button", { name: "Max" }).click();
  await expect(dialog.getByLabel("Amount to send")).toHaveValue("2.8");
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  expect(asked).toMatchObject({ sourceChain: "base", sourceToken: BASE_USDC, sourceAtoms: "2800000" });
  expect(asked).not.toHaveProperty("targetAtoms");
  const receiveCard = dialog.getByRole("region", { name: "You receive" });
  await expect(receiveCard).toContainText("2.720000");
  await expect(receiveCard).toContainText("Balance 1.5 USDC");

  await dialog.getByRole("button", { name: "Approve and send" }).click();
  const stop = dialog.getByRole("alert");
  await expect(stop).toContainText("Your wallet holds no ETH on Base to pay the network fee. Add a little ETH on Base, then try again. No funds left your wallet.");
  const requests = await page.evaluate(() => (window as unknown as { __evmRequests: { method: string }[] }).__evmRequests);
  expect(requests.filter((entry) => entry.method === "eth_sendTransaction")).toHaveLength(0);
  const red = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--sm-status-error").trim());
  const mark = await stop.locator("span").first().evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(red).not.toBe("");
  expect(mark).toBe(await page.evaluate((colour) => { const probe = document.createElement("span"); probe.style.color = colour; document.body.append(probe); const read = getComputedStyle(probe).color; probe.remove(); return read; }, red));

  await dialog.getByRole("button", { name: "Start again" }).click();
  await expect(dialog.getByLabel("Amount to send")).toHaveValue("");
  await expect(receiveCard).toHaveCount(0);
});

test("a transfer larger than what the EVM wallet holds is stopped before any approval, naming both amounts", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page, { tokenAtoms: "3000000" });
  await page.route("**/api/fund/quote", (route) => route.fulfill({ json: fixtureQuote }));
  const dialog = await openFundWallet(page);
  await dialog.getByLabel("Amount to send").fill("4.04");
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  await dialog.getByRole("button", { name: "Approve and send" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Your wallet holds 3.000000 USDC on Base, and this transfer sends 4.040000 USDC. Lower the amount or choose another source.");
  const requests = await page.evaluate(() => (window as unknown as { __evmRequests: { method: string }[] }).__evmRequests);
  expect(requests.filter((entry) => entry.method === "eth_sendTransaction")).toHaveLength(0);
});

test("a transfer the chain would refuse is not offered to the wallet, the chain is asked on the server, and the wallet is never asked to estimate", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page);
  await page.route("**/api/fund/quote", (route) => route.fulfill({ json: fixtureQuote }));
  const asked: unknown[] = [];
  await page.route("**/api/fund/preflight", async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { refused: "execution reverted: ERC20: transfer amount exceeds balance", source: "mainnet.base.org" } });
  });
  const dialog = await openFundWallet(page);
  await dialog.getByLabel("Amount to send").fill("4.04");
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  await dialog.getByRole("button", { name: "Approve and send" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Base would refuse this transfer as quoted, so your wallet was not asked to sign it: execution reverted: ERC20: transfer amount exceeds balance (asked through mainnet.base.org). No funds left your wallet.");
  expect(asked).toEqual([{ approval: fixtureQuote.approval, call: fixtureQuote.call }]);
  const requests = await page.evaluate(() => (window as unknown as { __evmRequests: { method: string; params?: unknown[] }[] }).__evmRequests);
  expect(requests.map((entry) => entry.method)).not.toContain("eth_estimateGas");
  // The approval went out; the transfer the node refused did not.
  expect(requests.filter((entry) => entry.method === "eth_sendTransaction").map((entry) => (entry.params![0] as { data: string }).data.slice(0, 10))).toEqual(["0x095ea7b3"]);
});

test("the preflight asks the source chain about the call this server quoted, from the address it was quoted for, and nothing else", async ({ request }) => {
  const wallet = freshWallet();
  await holds(request, wallet, "0");
  const quote = await (await request.post("/api/fund/quote", { data: quoteBody(wallet) })).json();
  // Delora's calldata carries value as "0x00"; the fixture node refuses that form, so a run proves it was rewritten.
  expect(quote.call.value).toBe("0x00");
  expect(await (await request.post("/api/fund/preflight", { data: { approval: quote.approval, call: quote.call } })).json()).toEqual({ runs: true, source: "127.0.0.1:3846" });
  await request.post(`${FIXTURE}/fixture/evm-refuse`, { data: { chain: "base", reason: "execution reverted: ERC20: transfer amount exceeds allowance" } });
  try {
    expect(await (await request.post("/api/fund/preflight", { data: { approval: quote.approval, call: quote.call } })).json()).toEqual({ refused: "execution reverted: ERC20: transfer amount exceeds allowance", source: "127.0.0.1:3846" });
  } finally {
    await request.post(`${FIXTURE}/fixture/evm-refuse`, { data: { chain: "base" } });
  }
  const other = await request.post("/api/fund/preflight", { data: { approval: quote.approval, call: { ...quote.call, to: SENDER } } });
  expect(other.status()).toBe(403);
  expect((await other.json()).error).toBe("This call is not the one the quote's approval was signed for.");
  expect((await request.post("/api/fund/preflight", { data: { approval: quote.approval.slice(0, -2) + "xx", call: quote.call } })).status()).toBe(403);
  expect((await request.post("/api/fund/preflight", { data: { approval: quote.approval } })).status()).toBe(400);
});

test("the header's wallet menu offers Fund wallet on mainnet, opening the same sheet, and closing it reads the balances again", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await page.goto("/app/allocation");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  const actions = page.getByRole("list", { name: "Wallet actions" });
  if (!(await actions.isVisible())) await page.locator("#app-wallet").click();
  await expect(actions).toContainText("Bring USDC or SOL from Base, Ethereum, Arbitrum, Optimism or Polygon, routed by Delora.");
  await actions.getByRole("button", { name: "Fund wallet" }).click();

  const dialog = page.getByRole("dialog", { name: "Fund wallet" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Amount to send")).toBeVisible();
  await expect(page.getByTestId("wallet-state")).not.toHaveAttribute("open", /.*/);

  const balanceReads = page.waitForRequest((request) => request.url().includes("/api/wallet/balances"));
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await balanceReads;
});

test("a devnet page's wallet menu offers no Fund wallet, since funding arrives on mainnet only", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await page.goto("/app/compose");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  const actions = page.getByRole("list", { name: "Wallet actions" });
  if (!(await actions.isVisible())) await page.locator("#app-wallet").click();
  await expect(actions.getByRole("button", { name: "Switch wallet" })).toBeVisible();
  await expect(actions.getByRole("button", { name: "Fund wallet" })).toHaveCount(0);
});

test("Fund wallet can top up SOL for fees by choosing what arrives on the quote, and a missing or zero amount is refused before any quote", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page);
  const asked: Record<string, unknown>[] = [];
  await page.route("**/api/fund/quote", (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    asked.push(body);
    return route.fulfill({ json: body.purpose === "gas"
      ? { ...fixtureQuote, purpose: "gas", dest: { ...fixtureQuote.dest, symbol: "SOL", decimals: 9 }, minOut: "5000000", expectedOut: "5100000" }
      : fixtureQuote });
  });
  const dialog = await openFundWallet(page);
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  await expect(dialog.getByText("Type how much USDC to send.")).toBeVisible();
  await dialog.getByLabel("Amount to send").fill("0");
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  await expect(dialog.getByText("The amount to send must be more than zero.")).toBeVisible();
  expect(asked).toHaveLength(0);

  await dialog.getByLabel("Amount to send").fill("4.04");
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  await expect(dialog.getByRole("region", { name: "You receive" })).toContainText("4.000000");
  await dialog.getByRole("button", { name: "Arrives as, USDC on Solana" }).click();
  await dialog.getByRole("option", { name: "SOL on Solana" }).click();
  await expect(dialog.getByRole("region", { name: "You receive" })).toContainText("0.005000000");
  expect(asked.map((body) => [body.purpose, body.sourceAtoms])).toEqual([["settlement", "4040000"], ["gas", "4040000"]]);
  await expect(dialog.getByRole("region", { name: "You receive" })).toContainText("SOL pays network fees");
});

test("a busy Key keeps its fill while the request runs, so its turning mark is drawn in the on-touch colour, not as unavailable", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page);
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => { answer = resolve; });
  await page.route("**/api/fund/quote", async (route) => { await answered; await route.fulfill({ json: fixtureQuote }); });
  const dialog = await openFundWallet(page);
  await dialog.getByLabel("Amount to send").fill("4.04");
  await dialog.getByRole("button", { name: "Get a quote" }).click();
  const busy = dialog.getByRole("button", { name: "Getting a quote" });
  await expect(busy).toHaveAttribute("aria-busy", "true");
  const resolved = (name: string) => page.evaluate((variable) => { const probe = document.createElement("span"); probe.style.color = `var(${variable})`; document.body.append(probe); const read = getComputedStyle(probe).color; probe.remove(); return read; }, name);
  const drawn = await busy.evaluate((key) => ({ fill: getComputedStyle(key).backgroundColor, mark: getComputedStyle(key.querySelector("svg")!).color }));
  expect(drawn).toEqual({ fill: await resolved("--sm-accent-touch"), mark: await resolved("--sm-text-onTouch") });
  answer();
  await expect(dialog.getByRole("button", { name: "Approve and send" })).toBeVisible();
});

test("an EVM wallet already connected to this site is taken up as the sheet opens, without a prompt, so its balance and quick amounts show at once", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  await registerEvmWallet(page, { shared: true, tokenAtoms: "2800000" });
  await page.goto("/app/allocation");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("region", { name: "Receiving wallet" }).filter({ visible: true }).getByRole("button", { name: "Fund wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Fund wallet" });
  const sendCard = dialog.getByRole("region", { name: "You send" });
  await expect(sendCard).toContainText("0xd8dA");
  await expect(sendCard.getByRole("button", { name: "Max" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Connect Fixture EVM" })).toHaveCount(0);
  await sendCard.getByRole("button", { name: "50%" }).click();
  await expect(dialog.getByLabel("Amount to send")).toHaveValue("1.4");
  const requests = await page.evaluate(() => (window as unknown as { __evmRequests: { method: string }[] }).__evmRequests);
  expect(requests.map((entry) => entry.method)).toContain("eth_accounts");
  expect(requests.map((entry) => entry.method)).not.toContain("eth_requestAccounts");
});
