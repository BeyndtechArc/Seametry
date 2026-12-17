import { test, expect } from "@playwright/test";

test("research links to a dated, editable basket with local exports", async ({ page }) => {
  await page.goto("/research");
  await page.getByRole("link", { name: /Basket capacity/ }).first().click();
  await expect(page).toHaveURL(/research\/basket-capacity$/);
  await expect(page.getByRole("heading", { name: "Basket capacity" })).toBeVisible();
  for (const [name, coverage] of [["Pre-market","40%"],["Regular","100%"],["Post-market","80%"],["Overnight","80%"]]) {
    await page.getByRole("button", { name: new RegExp("^"+name) }).click();
    await expect(page.getByTestId("coverage")).toHaveText(coverage);
  }
  await page.getByText("Order heatmap").click();
  await page.getByLabel("Simulated block").selectOption("AALon");
  await expect(page.getByTestId("coverage")).toHaveText("0%");
  await page.getByLabel("Simulated block").selectOption("");
  await page.getByRole("button", {name:"Edit basket"}).click();
  await page.getByLabel("AALon weight").fill("9");
  await page.getByRole("button",{name:"Apply weights"}).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("100%");
  await page.getByRole("button",{name:"Cancel"}).click();
  for (const name of ["Save CSV","Chart PNG","Heatmap PNG"]) {
    const download = page.waitForEvent("download");
    await page.getByRole("button",{name,exact:true}).click();
    expect(await (await download).failure()).toBeNull();
  }
});

test("mobile chart fits and renders the original ribbons with one acid green", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/research/basket-capacity");
  await expect.poll(()=>page.locator("canvas").first().evaluate(node=>{
    const canvas=node as HTMLCanvasElement;
    const pixels=canvas.getContext("2d")!.getImageData(0,0,canvas.width,canvas.height).data;
    const colors=new Set<number>();
    for(let i=0;i<pixels.length;i+=4) colors.add(pixels[i]*65536+pixels[i+1]*256+pixels[i+2]);
    return [0xb4d923,0x5a467c,0x006058,0xa33713,0x343761].every(c=>colors.has(c));
  })).toBe(true);
  const frame=()=>page.locator("main canvas").evaluate(node=>(node as HTMLCanvasElement).toDataURL());
  const initial=await frame();
  await expect.poll(async()=>await frame()!==initial).toBe(true);
  expect(await page.locator("main").evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.getByLabel("Next session").click();
  await expect(page.getByTestId("coverage")).toHaveText("40%");
});
