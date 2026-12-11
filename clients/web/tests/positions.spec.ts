import { expect, test } from "@playwright/test";
import bs58 from "bs58";
import { admissions } from "../src/lib/allocation/admissions";
import { USDC_MINT } from "../src/lib/allocation/rules";
import { registerTestWallet } from "./test-wallet";
import { acceptSubmits, answerChain, preparedLeg, TEST_WALLET } from "./execution-fixture";

const wallet = TEST_WALLET;

test("a bought Allocation kept from before the engine is sold whole with one review and one approval", async ({ page }) => {
  await registerTestWallet(page, { trusted: true, signs: true });
  const lots = ["AAPLx", "NVDAx"].map((symbol) => admissions.instruments.find((entry) => entry.instrument.symbol === symbol)!);
  const fakeSignature = (fill: number) => bs58.encode(new Uint8Array(64).fill(fill));

  // A settled two-leg purchase in the trade list this browser kept before
  // the engine: Holdings migrates it once into a record, and Sell All only
  // offers Allocations bought here.
  const bought = lots.map((lot, index) => ({
    signature: fakeSignature(200 + index), wallet, mint: lot.instrument.mint, symbol: lot.instrument.symbol!, direction: "buy",
    inputAtoms: "1000000", inputScale: 6, submittedAt: new Date(Date.now() - 60_000).toISOString(),
    allocationId: "demo-allocation", allocationName: "Prime Seven", allocationTemplateId: "prime-seven",
    settled: true, settledAtoms: index === 0 ? "400000" : "250000", settledScale: lot.decimals,
  }));
  await page.addInitScript((trades) => {
    if (!localStorage.getItem("seametry:executions:v1")) localStorage.setItem("seametry:mainnet-allocation-activity:v1", JSON.stringify(trades));
  }, bought);

  await page.route("**/api/allocation/positions?**", (route) => route.fulfill({ json: {
    wallet, network: "mainnet", source: "Solana mainnet RPC", observedAt: new Date().toISOString(), outsideRegister: 0,
    positions: lots.map((lot) => ({ mint: lot.instrument.mint, symbol: lot.instrument.symbol, atoms: "900000", sellableAtoms: "900000", scale: lot.decimals, tokenProgram: lot.token_program })),
  } }));
  const prepares: { wallet: string; legs: { mint: string; atoms: string }[] }[] = [];
  await page.route("**/api/allocation/sell/prepare", async (route) => {
    const body = route.request().postDataJSON() as { wallet: string; legs: { mint: string; atoms: string }[] };
    prepares.push(body);
    await route.fulfill({ json: body.legs.map((leg) => preparedLeg({ inAtoms: leg.atoms, inScale: 8, outAtoms: "1000000", floorAtoms: "990000" })) });
  });
  const submits = await acceptSubmits(page);
  await answerChain(page, () => ({ phase: "landed", changes: [{ mint: USDC_MINT, atoms: "995000", scale: 6 }] }));

  await page.goto("/app/positions");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("tab", { name: /^Allocations/ }).click();
  await page.getByRole("button", { name: "Sell Prime Seven" }).click();
  const sheet = page.getByRole("dialog", { name: "Sell Prime Seven" });
  await sheet.getByRole("button", { name: "Review sell all" }).click();
  await sheet.getByRole("button", { name: "Approve sell all" }).click();

  // The sheet closes on approval and the toast follows the sales to the end.
  await expect(sheet).toHaveCount(0);
  const toasts = page.getByRole("region", { name: "Requests in progress" });
  await expect(toasts).toContainText("Sold Prime Seven", { timeout: 10_000 });
  await expect(toasts).toContainText("All 2 sales landed.");
  // One request for every leg, so one server paces their Jupiter calls, asking
  // exactly the quantities this Allocation bought, capped by what the wallet holds.
  expect(prepares).toHaveLength(1);
  expect(prepares[0].wallet).toBe(wallet);
  expect(prepares[0].legs.sort((a, b) => a.mint.localeCompare(b.mint))).toEqual(
    lots.map((lot, index) => ({ mint: lot.instrument.mint, atoms: index === 0 ? "400000" : "250000" })).sort((a, b) => a.mint.localeCompare(b.mint)),
  );
  expect(submits()).toBe(2);
  // Sold whole, so the Allocation has nothing left to sell.
  await expect(page.getByRole("button", { name: "Sell Prime Seven" })).toHaveCount(0);
  await page.getByRole("tab", { name: /^Activity/ }).click();
  await expect(page.getByRole("tabpanel", { name: "Activity" })).toContainText("0.995000 USDC");
});

test("a sale steps from amount to review in the sheet, then hands over to the toast on approval", async ({ page }) => {
  await registerTestWallet(page, { trusted: true, signs: true });
  const lot = admissions.instruments.find((entry) => entry.instrument.symbol === "AMZNx")!;
  await page.route("**/api/allocation/positions?**", (route) => route.fulfill({ json: {
    wallet, network: "mainnet", source: "Solana mainnet RPC", observedAt: new Date().toISOString(), outsideRegister: 0,
    positions: [{ mint: lot.instrument.mint, symbol: "AMZNx", atoms: "10000000", sellableAtoms: "10000000", scale: lot.decimals, tokenProgram: lot.token_program }],
  } }));
  await page.route("**/api/allocation/sell/prepare", (route) => route.fulfill({ json: [preparedLeg({
    inAtoms: "5000000", inScale: lot.decimals, outAtoms: "1000000", floorAtoms: "990000", routingFeeBps: 17, tipOffsetBps: 8, routingFeeAtoms: "1700", priorityFeeLamports: "215264",
    simulated: [{ atoms: "1000000", scale: 6, unit: "USDC" }], landing: "sender", tipLamports: "5000",
  })] }));
  await acceptSubmits(page);
  await answerChain(page, () => ({ phase: "landed", changes: [{ mint: USDC_MINT, atoms: "1000000", scale: 6 }] }));

  await page.goto("/app/positions");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("button", { name: "Trade AMZNx" }).click();
  const sheet = page.getByRole("dialog", { name: "Trade AMZNx" });
  await expect(sheet.getByRole("list", { name: "Sale steps" })).toContainText("Amount");
  await sheet.getByRole("button", { name: "50%" }).click();
  // The quote waits for the review step; the amount step holds only the amount.
  await expect(sheet.getByText("You receive no less than", { exact: false })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Review sale" }).click();
  await expect(sheet.getByLabel("Amount of AMZNx to sell")).toHaveCount(0);
  await expect(sheet.getByText("Simulated on mainnet for this wallet: +1.000000 USDC.")).toBeVisible();
  // A Sender leg names its tip, and how far the routing fee came down to cover it.
  await expect(sheet.getByText("Seametry routing fee, 0.17%, 0.08% lower to cover the landing tip")).toBeVisible();
  await expect(sheet.getByText("Landing tip to Helius Sender")).toBeVisible();
  await expect(sheet.getByText("0.000005000 SOL")).toBeVisible();
  await sheet.getByRole("button", { name: "Sign sale" }).click();

  await expect(sheet).toHaveCount(0);
  const toasts = page.getByRole("region", { name: "Requests in progress" });
  await expect(toasts).toContainText("Sold AMZNx", { timeout: 10_000 });
  await expect(toasts.getByRole("link", { name: "View holdings" })).toBeVisible();
  await toasts.getByRole("button", { name: "Dismiss Sold AMZNx" }).click();
  // Its only toast gone, the corner empties and leaves the page.
  await expect(toasts).toHaveCount(0);
});

test("a sale mainnet's check refuses ends at once as not sent, in a plain sentence with the raw text kept aside", async ({ page }) => {
  await registerTestWallet(page, { trusted: true, signs: true });
  const lot = admissions.instruments.find((entry) => entry.instrument.symbol === "AMZNx")!;
  await page.route("**/api/allocation/positions?**", (route) => route.fulfill({ json: {
    wallet, network: "mainnet", source: "Solana mainnet RPC", observedAt: new Date().toISOString(), outsideRegister: 0,
    positions: [{ mint: lot.instrument.mint, symbol: "AMZNx", atoms: "10000000", sellableAtoms: "10000000", scale: lot.decimals, tokenProgram: lot.token_program }],
  } }));
  await page.route("**/api/allocation/sell/prepare", (route) => route.fulfill({ json: [preparedLeg({ inAtoms: "5000000", inScale: lot.decimals })] }));
  // What the submit route answers for a preflight refusal: a plain reason, sent:false, and web3.js's own text aside.
  const raw = "Simulation failed. \nMessage: Transaction simulation failed: Error processing Instruction 3: custom program error: 0x1771. \nCatch the `SendTransactionError` and call `getLogs()` on it for full details.";
  await page.route("**/api/allocation/submit", (route) => route.fulfill({ status: 422, json: {
    error: "The price moved more than the 0.50% slippage limit between the quote and sending, so mainnet's check stopped it. A fresh quote usually goes through.",
    sent: false, technical: raw,
  } }));
  const asked = await answerChain(page, () => ({ phase: "sent" }));

  await page.goto("/app/positions");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("button", { name: "Trade AMZNx" }).click();
  const sheet = page.getByRole("dialog", { name: "Trade AMZNx" });
  await sheet.getByRole("button", { name: "50%" }).click();
  await sheet.getByRole("button", { name: "Review sale" }).click();
  await sheet.getByRole("button", { name: "Sign sale" }).click();

  const toasts = page.getByRole("region", { name: "Requests in progress" });
  await expect(toasts).toContainText("Nothing sold: AMZNx");
  // Ended by the refusal itself, not by waiting out a deadline.
  expect(asked).toHaveLength(0);
  await page.getByRole("tab", { name: /^Activity/ }).click();
  const activity = page.getByRole("tabpanel", { name: "Activity" });
  await expect(activity.getByText("Not sent", { exact: true })).toBeVisible();
  await expect(activity).toContainText("The price moved more than the 0.50% slippage limit between the quote and sending");
  await expect(activity.getByText("Catch the `SendTransactionError`", { exact: false })).toBeHidden();
  await activity.getByText("Technical detail").click();
  await expect(activity.getByText("custom program error: 0x1771", { exact: false })).toBeVisible();
});

test("a finished toast leaves when its countdown runs out, and pointing at it holds it", async ({ page }) => {
  // A sale that landed a moment ago, as the engine records it.
  await page.addInitScript((owner) => {
    const now = new Date().toISOString();
    localStorage.setItem("seametry:executions:v1", JSON.stringify([{
      id: "landed", kind: "sell", wallet: owner, network: "mainnet", subject: "AMZNx", createdAt: now, seen: false,
      legs: [{ signature: "5".repeat(30) + "Kq".repeat(28), mint: "m", symbol: "AMZNx", spend: { atoms: "5000000", scale: 8, unit: "AMZNx" }, phase: "landed", signedAt: now, endedAt: now, received: { atoms: "1000000", scale: 6, unit: "USDC" } }],
    }]));
  }, wallet);
  await page.goto("/app/baskets");
  const toast = page.getByRole("region", { name: "Requests in progress" }).getByRole("status").filter({ hasText: "Sold AMZNx" });
  await expect(toast).toBeVisible();
  await toast.hover();
  // Held for longer than the countdown (motion.duration.linger, 6 seconds).
  await page.waitForTimeout(7_000);
  await expect(toast).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(toast).toHaveCount(0, { timeout: 8_000 });
});

test("a sheet plays its exit before it closes", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  const lot = admissions.instruments.find((entry) => entry.instrument.symbol === "AMZNx")!;
  await page.route("**/api/allocation/positions?**", (route) => route.fulfill({ json: {
    wallet, network: "mainnet", source: "Solana mainnet RPC", observedAt: new Date().toISOString(), outsideRegister: 0,
    positions: [{ mint: lot.instrument.mint, symbol: "AMZNx", atoms: "10000000", sellableAtoms: "10000000", scale: lot.decimals, tokenProgram: lot.token_program }],
  } }));
  await page.goto("/app/positions");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("button", { name: "Trade AMZNx" }).click();
  const sheet = page.getByRole("dialog", { name: "Trade AMZNx" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Hide trade sheet" }).click();
  // Still on screen, sliding out, before it closes.
  await expect(page.locator("dialog[data-closing]")).toHaveCount(1);
  await expect(sheet).toHaveCount(0);
  await expect(page.locator("dialog[data-closing]")).toHaveCount(0);
});

test("a sale the network dropped says nothing moved and offers to sell again", async ({ page }) => {
  await registerTestWallet(page, { trusted: true, signs: true });
  const lot = admissions.instruments.find((entry) => entry.instrument.symbol === "AMZNx")!;
  await page.route("**/api/allocation/positions?**", (route) => route.fulfill({ json: {
    wallet, network: "mainnet", source: "Solana mainnet RPC", observedAt: new Date().toISOString(), outsideRegister: 0,
    positions: [{ mint: lot.instrument.mint, symbol: "AMZNx", atoms: "10000000", sellableAtoms: "10000000", scale: lot.decimals, tokenProgram: lot.token_program }],
  } }));
  await page.route("**/api/allocation/sell/prepare", (route) => route.fulfill({ json: [preparedLeg({ inAtoms: "5000000", inScale: lot.decimals })] }));
  await acceptSubmits(page);
  await answerChain(page, () => ({ phase: "dropped" }));

  await page.goto("/app/positions");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("button", { name: "Trade AMZNx" }).click();
  const sheet = page.getByRole("dialog", { name: "Trade AMZNx" });
  await sheet.getByRole("button", { name: "50%" }).click();
  await sheet.getByRole("button", { name: "Review sale" }).click();
  await sheet.getByRole("button", { name: "Sign sale" }).click();
  const toasts = page.getByRole("region", { name: "Requests in progress" });
  await expect(toasts).toContainText("Nothing sold: AMZNx", { timeout: 10_000 });
  await expect(toasts).toContainText("Nothing changed hands. Its deadline passed before mainnet included it");
  await expect(toasts.getByRole("link", { name: "Sell again" })).toHaveAttribute("href", "/app/positions");
  await page.getByRole("tab", { name: /^Activity/ }).click();
  await expect(page.getByRole("tabpanel", { name: "Activity" })).toContainText("Its deadline passed before mainnet included it");
});

test("a wallet that declines leaves the sheet open, saying nothing was sent", async ({ page }) => {
  await registerTestWallet(page, { trusted: true, signs: true, declines: true });
  const lot = admissions.instruments.find((entry) => entry.instrument.symbol === "AMZNx")!;
  await page.route("**/api/allocation/positions?**", (route) => route.fulfill({ json: {
    wallet, network: "mainnet", source: "Solana mainnet RPC", observedAt: new Date().toISOString(), outsideRegister: 0,
    positions: [{ mint: lot.instrument.mint, symbol: "AMZNx", atoms: "10000000", sellableAtoms: "10000000", scale: lot.decimals, tokenProgram: lot.token_program }],
  } }));
  await page.route("**/api/allocation/sell/prepare", (route) => route.fulfill({ json: [preparedLeg({ inAtoms: "5000000", inScale: lot.decimals })] }));
  const submits = await acceptSubmits(page);

  await page.goto("/app/positions");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("button", { name: "Trade AMZNx" }).click();
  const sheet = page.getByRole("dialog", { name: "Trade AMZNx" });
  await sheet.getByRole("button", { name: "50%" }).click();
  await sheet.getByRole("button", { name: "Review sale" }).click();
  await sheet.getByRole("button", { name: "Sign sale" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("You declined in your wallet. Nothing was sent.");
  await expect(sheet.getByRole("button", { name: "Sign sale" })).toBeEnabled();
  expect(submits()).toBe(0);
  await expect(page.getByRole("region", { name: "Requests in progress" })).toHaveCount(0);
});

test("holdings names the exit route without presenting it as redemption", async ({ page }) => {
  await registerTestWallet(page, { trusted: true });
  const lot = admissions.instruments.find((entry) => entry.instrument.symbol === "AMZNx")!;
  await page.route("**/api/allocation/positions?**", (route) => route.fulfill({ json: {
    wallet,
    network: "mainnet", source: "Solana mainnet RPC", observedAt: new Date().toISOString(), outsideRegister: 0,
    positions: [{ mint: lot.instrument.mint, symbol: "AMZNx", name: "Amazon.com", atoms: "15000000", sellableAtoms: "10000000", scale: lot.decimals, tokenProgram: lot.token_program }],
  } }));
  await page.route("**/api/wallet/balances?**", (route) => route.fulfill({ json: {
    network: "mainnet", source: "Solana mainnet RPC", observedAt: new Date().toISOString(),
    holdings: [{ asset: "SOL", atoms: "20000000", scale: 9 }, { asset: "USDC", atoms: "2800000", scale: 6 }],
  } }));
  await page.goto("/app/positions");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  const row = page.getByRole("list", { name: "Instruments in this wallet" }).getByRole("listitem").filter({ hasText: "AMZNx" });
  await expect(row).toContainText("Amazon.com");
  await expect(row).toContainText("0.15");
  await expect(row).toContainText("0.1");
  await page.getByRole("button", { name: "Trade AMZNx" }).click();
  const sheet = page.getByRole("dialog", { name: "Trade AMZNx" });
  await expect(sheet).toBeVisible();
  const send = sheet.getByRole("region", { name: "You send" });
  const receive = sheet.getByRole("region", { name: "You receive" });
  await expect(send).toContainText("AMZNx");
  await expect(send).toContainText("Balance 0.1 AMZNx");
  await expect(receive).toContainText("Balance 2.8 USDC");
  // The receiving side states nothing until the review quotes it (Storm, 11 December 2026).
  await expect(receive).toHaveText(/^You receiveUSDCSolanaBalance 2\.8 USDC, \d\d:\d\d( [AP]M)?$/);
  await expect(sheet.getByText("A market swap into USDC. This is not issuer redemption or an Alloy Melt.")).toBeVisible();
  // Buy works in the sheet itself (Storm, 24 October 2026), it does not send the holder back to choose.
  // The direction cell between the cards switches to it, as on an exchange's swap panel (Storm, 11 December 2026).
  await sheet.getByRole("button", { name: "Switch direction" }).click();
  await expect(sheet.getByRole("link")).toHaveCount(0);
  await expect(sheet.getByText("A market swap from USDC into AMZNx, settled straight to this wallet.")).toBeVisible();
  await expect(send).toContainText("Balance 2.8 USDC");
  await expect(receive).toContainText("Balance 0.15 AMZNx");
  await expect(sheet.getByRole("button", { name: "Review purchase" })).toBeDisabled();
  await sheet.getByLabel("USDC to spend").fill("0.5");
  await expect(sheet.getByText("Spend at least 1 USDC.")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Review purchase" })).toBeDisabled();
  await sheet.getByRole("group", { name: "Spend part of your USDC" }).getByRole("button", { name: "Max" }).click();
  await expect(sheet.getByLabel("USDC to spend")).toHaveValue("2.8");
  await expect(sheet.getByRole("button", { name: "Review purchase" })).toBeEnabled();
  // Neither side's figure carries over a switch.
  await sheet.getByRole("button", { name: "Switch direction" }).click();
  await expect(sheet.getByLabel("Amount of AMZNx to sell")).toHaveValue("");
  await sheet.getByRole("button", { name: "50%" }).click();
  await expect(sheet.getByLabel("Amount of AMZNx to sell")).toHaveValue("0.05");
  await sheet.getByRole("button", { name: "Max" }).click();
  await expect(sheet.getByLabel("Amount of AMZNx to sell")).toHaveValue("0.1");
  await sheet.getByRole("button", { name: "Switch direction" }).click();
  await expect(sheet.getByLabel("USDC to spend")).toHaveValue("");
  await sheet.getByRole("button", { name: "Switch direction" }).click();
  await page.getByLabel("Amount of AMZNx to sell").fill("0.2");
  await expect(page.getByText(/associated token account holds/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Review sale" })).toBeDisabled();
});

test("a purchase steps from amount to review in the sheet, quoted as one stock, then hands over to the toast on approval", async ({ page }) => {
  await registerTestWallet(page, { trusted: true, signs: true });
  const lot = admissions.instruments.find((entry) => entry.instrument.symbol === "AMZNx")!;
  await page.route("**/api/allocation/positions?**", (route) => route.fulfill({ json: {
    wallet, network: "mainnet", source: "Solana mainnet RPC", observedAt: new Date().toISOString(), outsideRegister: 0,
    positions: [{ mint: lot.instrument.mint, symbol: "AMZNx", atoms: "10000000", sellableAtoms: "10000000", scale: lot.decimals, tokenProgram: lot.token_program }],
  } }));
  const asked: { wallet: string; legs: { mint: string; usdcAtoms: string }[]; planMints: string[]; subject: string }[] = [];
  await page.route("**/api/allocation/prepare-batch", async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: [preparedLeg({ inAtoms: "2000000", inScale: 6, outAtoms: "940000", floorAtoms: "935300", outScale: lot.decimals, simulated: [{ atoms: "-2000000", scale: 6, unit: "USDC" }, { atoms: "940000", scale: lot.decimals, unit: "AMZNx" }] })] });
  });
  const submits = await acceptSubmits(page);
  await answerChain(page, () => ({ phase: "landed", changes: [{ mint: lot.instrument.mint, atoms: "940000", scale: lot.decimals }] }));

  await page.goto("/app/positions");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByRole("button", { name: "Connect Test wallet" }).click();
  await page.getByRole("button", { name: "Trade AMZNx" }).click();
  const sheet = page.getByRole("dialog", { name: "Trade AMZNx" });
  await sheet.getByRole("button", { name: "Switch direction" }).click();
  await expect(sheet.getByRole("list", { name: "Purchase steps" })).toContainText("Amount");
  await sheet.getByLabel("USDC to spend").fill("2");
  await sheet.getByRole("button", { name: "Review purchase" }).click();

  expect(asked).toEqual([expect.objectContaining({ wallet, legs: [{ mint: lot.instrument.mint, usdcAtoms: "2000000" }], planMints: [lot.instrument.mint], subject: "AMZNx" })]);
  await expect(sheet.getByText("Simulated on mainnet for this wallet: −2.000000 USDC; +0.00940000 AMZNx.")).toBeVisible();
  await sheet.getByRole("button", { name: "Sign purchase" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Requests in progress" })).toContainText("AMZNx");
  await expect.poll(submits).toBe(1);
});
