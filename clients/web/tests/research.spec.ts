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

test("mobile chart fits and renders brand green", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/research/basket-capacity");
  await expect.poll(()=>page.locator("canvas").first().evaluate(node=>{
    const canvas=node as HTMLCanvasElement;
    const pixels=canvas.getContext("2d")!.getImageData(0,0,canvas.width,canvas.height).data;
    let green=0;
    for(let i=0;i<pixels.length;i+=4) if(pixels[i]===152&&pixels[i+1]===173&&pixels[i+2]===57)green++;
    return green;
  })).toBeGreaterThan(100);
  expect(await page.locator("main").evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.getByLabel("Next session").click();
  await expect(page.getByTestId("coverage")).toHaveText("40%");
});
