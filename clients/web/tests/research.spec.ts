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
  await expect(page.getByRole("alert")).toContainText("100%");
  await page.getByRole("button",{name:"Cancel"}).click();
  for (const name of ["Save CSV","Chart PNG","Heatmap PNG"]) {
    const download = page.waitForEvent("download");
    await page.getByRole("button",{name,exact:true}).click();
    expect(await (await download).failure()).toBeNull();
  }
});
