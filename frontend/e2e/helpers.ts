import { expect, type Page } from "@playwright/test";

/** Wait until the unauthenticated login shell is interactive. */
export async function openLoginShell(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "安归 · 统一身份入口" }),
  ).toBeVisible();
  await expect(page.getByRole("group", { name: "身份入口" })).toBeVisible();
}

export async function openFamilyLogin(page: Page) {
  await openLoginShell(page);
  const familyEntry = page.getByRole("button", { name: /家属 \/ 知情人/ });
  await expect(familyEntry).toBeVisible();
  await familyEntry.click();
  const loginDialog = page.getByRole("dialog", { name: "家属 / 知情人登录" });
  await expect(loginDialog).toBeVisible();
  return loginDialog;
}
