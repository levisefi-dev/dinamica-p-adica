import {test,expect} from "@playwright/test";

test("module worker, linked graph, rejected input, inversion and SVG",async({page})=>{
  await page.route("https://cdn.jsdelivr.net/**",route=>route.abort());
  const ready=page.locator("#status");
  await page.goto("/webapp/");
  await expect(ready).toHaveText("Buena reducción");
  await expect(page.locator("#graph [data-point]")).toHaveCount(4);
  await page.locator("#graph [data-point='2']").click();
  await expect(page.locator("#selection-label")).toContainText("Clase 2");
  await expect(page.locator("#orbit-step-label")).toContainText("2");
  const download=page.waitForEvent("download");
  await page.locator("#graph-export").click();
  expect((await download).suggestedFilename()).toBe("grafo-p-adico.svg");
  await page.locator("#formula").fill(String.raw`\pi`);
  await page.getByRole("button",{name:"Calcular",exact:true}).click();
  await expect(ready).toContainText("ambiguo");
  await expect(page.locator("#graph [data-point]")).toHaveCount(4);
  await page.locator("#formula").fill("1/(p*z)");
  await page.getByRole("button",{name:"Calcular",exact:true}).click();
  await expect(ready).toHaveText("Mala reducción");
  await page.getByRole("tab",{name:"Buena reducción"}).click();
  await expect(ready).toHaveText("Mala reducción");
  await page.getByRole("button",{name:"Invertir carta"}).click();
  await expect(page.locator("#matrix-value")).toContainText("[ 0   1 ;  1   0 ]");
  await page.getByRole("button",{name:"Calcular imagen"}).click();
  await expect(page.locator("#domain-result")).toContainText("Complemento de un disco abierto");
});

test("fallback without Workers, URL state and quadratic Hensel status",async({page})=>{
  await page.addInitScript(()=>{globalThis.Worker=undefined;});
  await page.route("https://cdn.jsdelivr.net/**",route=>route.abort());
  await page.goto("/webapp/");
  await expect(page.locator("#status")).toHaveText("Buena reducción");
  await page.getByRole("tab",{name:"Ciclos z²+c mod pᵏ"}).click();
  await page.locator("#quadratic-p").fill("2");
  await page.locator("#parameter").fill("1");
  await page.getByRole("button",{name:"Calcular ciclo"}).click();
  await expect(page.locator("#quadratic-summary")).toContainText("Período 2");
  await expect(page.locator("#hensel-state")).toContainText("certifica");
  await expect(page).toHaveURL(/lab=/);
  await page.reload();
  await expect(page.locator("#quadratic-panel")).toBeVisible();
  await expect(page.locator("#quadratic-p")).toHaveValue("2");
});
