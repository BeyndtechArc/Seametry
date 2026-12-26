// The first run, walked as a visitor would. Export the browser preview, serve it, then run this:
//   npx expo export --platform web && npx serve dist --single -l 8081
//   CHROMIUM_PATH=/path/to/chromium node tests/first-run.mjs [width height]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)("playwright-core");
const app = process.env.APP_URL ?? "http://127.0.0.1:8081";
const sizes = process.argv[2] ? [[Number(process.argv[2]), Number(process.argv[3])]] : [[320, 568], [375, 667], [393, 852], [430, 932]];
const scenes = [
  ["Someone still has a hand on it.", "Check the price"],
  ["Two prices agree. The third is stale.", "Check the depth"],
  [undefined, "Pour a basket"],
  ["One is frozen. Four still move.", "Get it level"],
  ["Get it dead level before you sign it.", "Open Seametry"],
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const open = async (width, height, options = {}) => {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const calls = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", (route) => {
    calls.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 503, json: { error: "Offline fixture" }, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await page.goto(app);
  return { context, page, calls, errors };
};
const heading = (page) => page.getByRole("heading").first();
const spoken = async (page) => (await heading(page).innerText()).replace(/\s+/g, " ").trim();

/** Lines of the title and of the text under it, and the space down to the button. */
const measure = (page, action) => page.evaluate((action) => {
  const right = (node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
  const title = document.querySelector('[data-testid="title"]');
  const button = [...document.querySelectorAll('[role="button"], button')].find((node) => node.textContent === action);
  const under = title.nextElementSibling;
  const range = document.createRange();
  range.selectNodeContents(under);
  const lines = new Map();
  for (const box of range.getClientRects()) if (box.width) lines.set(Math.round(box.top), Math.max(lines.get(Math.round(box.top)) ?? 0, box.width));
  return { title: [...title.children].map((line) => right(line).width), under: [...lines.values()], gap: Math.round(button.getBoundingClientRect().top - under.getBoundingClientRect().bottom), wide: document.documentElement.scrollWidth };
}, action);
const onTitle = (page, title) => page.waitForFunction((title) => document.querySelector('[data-testid="title"]')?.getAttribute("aria-label") === title, title);

/** The water has no title: one figure, what it takes, and a meter. */
async function readWater(page, width) {
  const says = (text) => page.getByText(text, { exact: true }).waitFor();
  await says("$60,000");
  await says("Takes 3 orders overnight.");
  await says("One order in market hours."); // the tide comes in by itself
  await page.getByRole("button", { name: "One order in market hours." }).tap();
  await says("Takes 3 orders overnight.");
  const meter = await page.getByTestId("meter").boundingBox();
  await page.touchscreen.tap(meter.x + 24 + (meter.width - 48) * 0.5, meter.y + 30);
  await says("One order overnight.");
  await page.touchscreen.tap(width - 12, meter.y + 30);
  await says("$500,000");
  const figure = await heading(page).evaluate((node) => [node.scrollWidth, node.clientWidth]);
  assert.ok(figure[0] <= figure[1] + 1, `${width}: the largest figure is cut off`);
}

try {
  for (const [width, height] of sizes) {
    const { context, page, calls, errors } = await open(width, height);
    const gaps = new Set();
    for (const [title, action] of scenes) {
      const button = page.getByRole("button", { name: action });
      await button.waitFor();
      if (title) {
        await onTitle(page, title);
        await page.waitForTimeout(700);
        const m = await measure(page, action);
        assert.equal(m.title.length, 2, `${width}: "${title}" is on ${m.title.length} lines`);
        assert.ok(m.title[1] > m.title[0] && m.title[1] < m.title[0] * 1.22, `${width}: the second line of "${title}" should run a little past the first: ${m.title}`);
        assert.ok(m.title[1] <= width - 48, `${width}: "${title}" is wider than the text margin`);
        assert.equal(m.under.length, 2, `${width}: the text under "${title}" is on ${m.under.length} lines`);
        assert.ok(m.under[1] < m.under[0], `${width}: the text under "${title}" should end on its shorter line: ${m.under}`);
        assert.equal(m.wide, width, `${width}: the page is wider than the phone`);
        gaps.add(m.gap);
      }
      if (process.env.PROOF_DIR) { await page.waitForTimeout(3600); await page.screenshot({ path: `${process.env.PROOF_DIR}/${width}-${scenes.findIndex((scene) => scene[1] === action) + 1}.png` }); }
      if (!title) await readWater(page, width);
      await page.waitForTimeout(1200);
      await button.tap();
    }
    assert.equal(gaps.size, 1, `${width}: the space above the button changes between scenes: ${[...gaps]}`);
    await page.getByText(/^Sample water/).waitFor();
    assert.match(await spoken(page), /water|Rising|Falling/);
    assert.deepEqual(calls, [], "the first run or Today called the network");
    if (process.env.PROOF_DIR) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.PROOF_DIR}/${width}-today.png` }); }

    await page.getByRole("button", { name: "Check a stock" }).tap();
    await page.getByText(/Offline fixture/).waitFor();
    assert.deepEqual(calls, ["/api/allocation/offer"]);
    await page.goto(app);
    await page.getByText(/^Sample water/).waitFor();
    assert.deepEqual(errors, []);
    console.log(width, "walked without touching a picture, returned to Today");
    await context.close();
  }

  const calm = await open(390, 844, { reducedMotion: "reduce" });
  for (const [, action] of scenes) await calm.page.getByRole("button", { name: action }).tap();
  await calm.page.getByText(/^Sample water/).waitFor();
  assert.deepEqual(calm.errors, []);
  console.log("reduced motion walked");
  await calm.context.close();

  const skipping = await open(390, 844);
  await skipping.page.waitForTimeout(8000); // long enough for the finger to tap before anyone has touched the page
  assert.deepEqual(skipping.errors, []);
  await skipping.page.getByRole("button", { name: "Skip" }).tap();
  await skipping.page.getByText(/^Sample water/).waitFor();
  console.log("skip reaches Today");
  await skipping.context.close();
} finally {
  await browser.close();
}
