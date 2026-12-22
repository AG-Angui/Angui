import { expect, test } from "@playwright/test";
import { accounts, apiGet, tokenFor, uniqueTestSuffix } from "./support";

test("a profile change made in the browser persists on the server", async ({
  page,
  request,
}, testInfo) => {
  const token = await tokenFor(request, accounts.family);
  const displayName = `E2E family ${uniqueTestSuffix(testInfo)}`;

  await page.goto("/login");
  await page.evaluate((sessionToken) => {
    sessionStorage.setItem("angui.session.token", sessionToken);
  }, token);
  await page.goto("/profile");
  await page.getByRole("button", { name: "编辑基本资料" }).click();
  await page.getByLabel("显示名称").fill(displayName);
  await page.getByRole("button", { name: "保存资料" }).click();
  await expect(
    page.getByText("个人资料已保存。", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "编辑基本资料" }).click();
  await expect(page.getByLabel("显示名称")).toHaveValue(displayName);

  const profile = (await apiGet(request, token, "/api/users/me/profile")) as {
    display_name: string;
  };
  expect(profile.display_name).toBe(displayName);
});
