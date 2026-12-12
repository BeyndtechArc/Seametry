import { expect, test } from "@playwright/test";

// lib/base-stocks.ts is server-only, so its list is not imported here.
const FIXTURE = "http://127.0.0.1:3846";
const LISTED = 10;
const sandisk = { address: "0xb200000000000000000000397293Cb8cda9a10c5" };
const tesla = { address: "0xb2000000000000000000001e800a7f5189430cD0" };
const meta = { address: "0xb2000000000000000000008bC8786B856E61707C" };

test("Base stocks shows each listed stock's issuer powers in force at one block, and a stock that failed is listed with its reason", async ({ page, request }) => {
  await request.post(`${FIXTURE}/fixture/b20`, { data: { address: sandisk.address, name: "Sandisk Corporation", uiMultiplier: "8000000000000000000", paused: [0, 3], policy: "129" } });
  await request.post(`${FIXTURE}/fixture/b20`, { data: { address: tesla.address, newUIMultiplier: "2000000000000000000", effectiveAt: String(Math.floor(Date.parse("2026-12-20T14:30:00Z") / 1000)), supplyCap: "500000000000" } });
  await request.post(`${FIXTURE}/fixture/b20`, { data: { address: meta.address, fails: "execution reverted" } });
  try {
    await page.goto("/app/instruments");
    await page.getByRole("link", { name: "Base stocks" }).first().click();
    await expect(page).toHaveURL(/\/app\/base$/);
    await expect(page.getByText("Read through 127.0.0.1:3846 at block 69,529,763, 2026-12-12 17:00:00 UTC.")).toBeVisible();
    await expect(page.getByText("Role holders: no observation.", { exact: false })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(LISTED - 1);

    const sndk = page.getByRole("article", { name: "SNDKc" });
    await expect(sndk).toContainText("Sandisk Corporation");
    await expect(sndk).toContainText("PausedTransfer, Seize");
    await expect(sndk).toContainText("SeizurePaused");
    await expect(sndk).toContainText("Display multiplier8");
    await expect(sndk).toContainText("Who may sendPolicy 129");

    const tsla = page.getByRole("article", { name: "TSLAc" });
    await expect(tsla).toContainText("PausedNothing paused");
    await expect(tsla).toContainText("SeizureAvailable to the issuer");
    await expect(tsla).toContainText("Supply cap5,000 TSLAc");
    await expect(tsla).toContainText("Scheduled: 2 from 2026-12-20 14:30:00 UTC");
    await expect(page.getByRole("article", { name: "NVDAc" })).toContainText("Who may receive seized tokensPolicy 5");

    await expect(page.getByText("METAc could not be read")).toBeVisible();
    await expect(page.getByText(/execution reverted/)).toBeVisible();
  } finally {
    for (const stock of [sandisk, tesla, meta]) await request.post(`${FIXTURE}/fixture/b20`, { data: { address: stock.address } });
  }
});
