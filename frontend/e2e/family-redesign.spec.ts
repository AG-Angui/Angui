import { expect, test, type Page } from "@playwright/test";
import { openFamilyLogin } from "./helpers";

const password = "e2e-demo-password";

async function loginAsFamily(page: Page) {
  const loginDialog = await openFamilyLogin(page);
  await loginDialog
    .getByRole("textbox", { name: "邮箱" })
    .fill("family@demo.invalid");
  await loginDialog.getByRole("textbox", { name: "密码" }).fill(password);
  await loginDialog.getByRole("button", { name: "登录" }).click();
  await expect(
    page.getByRole("heading", { name: "老人走失了？" }),
  ).toBeVisible();
}

test.describe("family redesign", () => {
  test("family can open the request entry and desktop intake shell", async ({
    page,
  }) => {
    await loginAsFamily(page);
    await page.goto("/family");
    await expect(
      page.getByRole("heading", { name: "老人走失了？" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /开始求助/ }).click();
    await expect(page).toHaveURL(/\/family\/intake$/);
    await expect(
      page.getByRole("navigation", { name: "建案步骤" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "老人画像预览" }).first(),
    ).toBeVisible();
  });
});
