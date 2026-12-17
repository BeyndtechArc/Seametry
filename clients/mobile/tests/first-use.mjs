// Run after expo export --platform web. Serve dist on localhost:8081.
import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [320, 390, 430]) {
    const page = await browser.newPage({ viewport: { width, height: width === 320 ? 568 : 844 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(5000);
    const calls = [];
    await page.route("**/api/**", async (route) => {
      calls.push(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 503, json: { error: "Offline fixture" }, headers: { "Access-Control-Allow-Origin": "*" } });
    });
    await page.goto(process.env.APP_URL || "http://127.0.0.1:8081");
    await page.getByText("Inside a basket").waitFor();
    assert.deepEqual(calls, []);
    if (process.env.PROOF_DIR) await page.screenshot({path: process.env.PROOF_DIR + "/start-" + width + ".png"});
    await page.getByRole("button", { name: /AALon/ }).click();
    await page.getByText(/10% is frozen/).waitFor();
    if (process.env.PROOF_DIR) await page.screenshot({path: process.env.PROOF_DIR + "/inspect-" + width + ".png"});
    await page.getByRole("button", { name: /AAPLon/ }).click();
    await page.getByText(/50% is frozen/).waitFor();
    await page.getByRole("button", { name: /AAPLon/ }).click();
    assert.deepEqual(calls, []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
    await page.getByRole("button", { name: "Open allocation" }).click();
    await page.getByText("Offline fixture").waitFor();
    assert.deepEqual(calls, ["/api/allocation/offer"]);
    await page.reload();
    await page.getByText("Offline fixture").waitFor();
    assert.equal(calls.length, 2);
    console.log(width, "first use and return passed");
    await page.close();
  }
} finally {
  await browser.close();
}
