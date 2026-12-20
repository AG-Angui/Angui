import { expect, test, type Page } from "@playwright/test";
import type { UserProfile, UpdateUserProfilePayload } from "../src/api/auth";

// Synthetic boundary fixtures only: no real sessions, accounts or changes.
function fixture(): UserProfile {
  return {
    id: "synthetic-profile-user",
    email: "profile-layout-with-a-long-address@example.invalid",
    display_name: "个人中心布局验收专用合成账号与超长显示名称".repeat(3),
    account_type: "member",
    global_capabilities: ["commander", "volunteer", "admin"],
    team_name:
      "合成布局测试团队（仅检验未来接口提供团队名称时的长文本布局）".repeat(4),
    avatar_reference: "https://avatar.example.invalid/not-an-image-contract",
    preferences: { locale: "zh-CN", reduced_motion: false },
  };
}
async function mockProfile(
  page: Page,
  options: {
    status?: number;
    failSave?: boolean;
    profile?: UserProfile;
    delaySave?: Promise<void>;
  } = {},
) {
  let profile = options.profile || fixture();
  let status = options.status || 200;
  let failSave = Boolean(options.failSave);
  const patches: UpdateUserProfilePayload[] = [];
  const unexpected: string[] = [];
  const externalAvatar: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("avatar.example.invalid"))
      externalAvatar.push(request.url());
  });
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "angui.session.token",
      "synthetic-profile-layout-token",
    ),
  );
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname.replace(
        /^\/api/,
        "",
      );
      if (path === "/auth/me") return route.fulfill({ json: profile });
      if (path === "/health")
        return route.fulfill({
          json: {
            status: "ok",
            service: "synthetic-profile-service",
            version: "fixture",
          },
        });
      if (path === "/users/me/profile") {
        if (route.request().method() === "PATCH") {
          const payload = route
            .request()
            .postDataJSON() as UpdateUserProfilePayload;
          patches.push(payload);
          if (options.delaySave) await options.delaySave;
          if (failSave)
            return route.fulfill({
              status: 409,
              json: {
                error: {
                  code: "conflict",
                  message: "synthetic-private-detail",
                },
              },
            });
          profile = {
            ...profile,
            ...payload,
            avatar_reference:
              payload.avatar_reference === undefined
                ? profile.avatar_reference
                : payload.avatar_reference || null,
          };
          return route.fulfill({ json: profile });
        }
        if (status !== 200)
          return route.fulfill({
            status,
            json: {
              error: { code: "forbidden", message: "synthetic-private-detail" },
            },
          });
        return route.fulfill({ json: profile });
      }
      unexpected.push(path);
      return route.fulfill({
        status: 404,
        json: {
          error: {
            code: "not_found",
            message: "Unconfigured synthetic fixture",
          },
        },
      });
    },
  );
  return {
    patches,
    unexpected,
    externalAvatar,
    recover: () => {
      status = 200;
      failSave = false;
    },
  };
}
async function openGroup(page: Page, title: string) {
  const toggle = page.getByRole("button", { name: new RegExp(`^${title}`) });
  if (
    (await toggle.count()) &&
    (await toggle.getAttribute("aria-expanded")) === "false"
  )
    await toggle.click();
}
async function assertLayout(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const bad = await page
    .locator(
      ".profile-page button, .profile-page a, .profile-page input:not([type=checkbox]), .profile-page select",
    )
    .evaluateAll((elements) =>
      elements
        .filter((element) => {
          const bounds = element.getBoundingClientRect();
          return (
            bounds.width &&
            bounds.height &&
            (bounds.width < 43.5 || bounds.height < 43.5)
          );
        })
        .map((element) => element.outerHTML),
    );
  expect(bad).toEqual([]);
  for (const field of await page
    .locator(".profile-page input:not([type=checkbox]), .profile-page select")
    .all()) {
    if (await field.isVisible())
      expect(
        await field.evaluate((element) =>
          parseFloat(getComputedStyle(element).fontSize),
        ),
      ).toBeGreaterThanOrEqual(16);
  }
}

for (const width of [1440, 1024, 768, 390, 375, 320]) {
  test(`profile layout, editing and keyboard focus at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 });
    const mocks = await mockProfile(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto("/profile");
    await expect(
      page.getByRole("heading", { name: "个人资料", exact: true }),
    ).toBeVisible();
    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.getByRole("img", { name: "默认人物头像" })).toHaveCSS(
      "width",
      "88px",
    );
    await expect(page.locator(".profile-identity")).toContainText(
      "指挥人员 / 志愿者 / 管理员",
    );
    await expect(page.locator(".profile-identity")).toContainText(
      "接口未提供状态信息",
    );
    const identity = (await page.locator(".profile-sidebar").boundingBox())!;
    const settings = (await page.locator(".profile-settings").boundingBox())!;
    if (width >= 1024) {
      expect(identity.width).toBe(310);
      expect(settings.x - identity.x - identity.width).toBe(24);
      expect(settings.y).toBe(identity.y);
      await expect(
        page.getByRole("button", { name: "编辑基本资料" }),
      ).toBeVisible();
    } else {
      expect(settings.y).toBeGreaterThanOrEqual(
        identity.y + identity.height + 23,
      );
      const toggle = page.getByRole("button", { name: /^基本资料/ });
      await toggle.focus();
      await page.keyboard.press("Enter");
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
    }
    await assertLayout(page);
    await page.getByRole("button", { name: "编辑基本资料" }).click();
    const name = page.getByLabel("显示名称", { exact: true });
    await expect(name).toBeFocused();
    await name.fill("   ");
    await page.getByRole("button", { name: "保存资料" }).click();
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(name).toBeFocused();
    expect(mocks.patches).toEqual([]);
    await name.fill("合成验收修改名称");
    await page.getByLabel("头像引用", { exact: true }).fill("");
    await assertLayout(page);
    await page.getByRole("button", { name: "保存资料" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "个人资料已保存。" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "编辑基本资料" }),
    ).toBeFocused();
    expect(mocks.patches[0]).toEqual({
      display_name: "合成验收修改名称",
      avatar_reference: "",
    });
    await page.getByRole("button", { name: "编辑基本资料" }).click();
    await name.fill("不会保存的草稿");
    await page.getByRole("button", { name: "取消编辑" }).click();
    await expect(
      page.getByRole("button", { name: "编辑基本资料" }),
    ).toBeFocused();
    await expect(page.locator(".profile-identity h2")).toHaveText(
      "合成验收修改名称",
    );
    await openGroup(page, "偏好与相关设置");
    await page.getByRole("button", { name: "编辑偏好", exact: true }).click();
    await expect(page.getByLabel("界面语言", { exact: true })).toBeFocused();
    await page.getByLabel("界面语言", { exact: true }).selectOption("en-US");
    await page.getByLabel("减少界面动画", { exact: true }).check();
    await page.getByRole("button", { name: "保存偏好" }).click();
    await expect(
      page.getByText("偏好设置已保存。", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "编辑偏好", exact: true }),
    ).toBeFocused();
    expect(mocks.patches[1]).toEqual({
      preferences: { locale: "en-US", reduced_motion: true },
    });
    await openGroup(page, "账号安全");
    await page
      .locator(".profile-page")
      .getByRole("button", { name: "退出登录", exact: true })
      .click();
    await expect(page.getByRole("button", { name: "暂不退出" })).toBeFocused();
    await page.getByRole("button", { name: "暂不退出" }).click();
    await expect(
      page
        .locator(".profile-page")
        .getByRole("button", { name: "退出登录", exact: true }),
    ).toBeFocused();
    await assertLayout(page);
    await page.screenshot({
      path: testInfo.outputPath(`profile-${width}.png`),
      fullPage: true,
    });
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    if (width < 1024) {
      const last = (await page.locator(".profile-reload").boundingBox())!;
      const navigation = (await page
        .locator(".app-shell-sidebar")
        .boundingBox())!;
      expect(last.y + last.height).toBeLessThanOrEqual(navigation.y);
    }
    expect(mocks.unexpected).toEqual([]);
    expect(mocks.externalAvatar).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("mobile keyboard order follows the visible setting groups and links", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockProfile(page);
  await page.goto("/profile");
  const controls = page.locator(
    ".profile-group-toggle, .profile-setting-link, .profile-reload button",
  );
  await expect(controls).toHaveCount(7);
  await controls.first().focus();
  let previousTop = -Infinity;
  for (let index = 0; index < 7; index += 1) {
    const control = controls.nth(index);
    await expect(control).toBeFocused();
    const top = await control.evaluate(
      (element) => element.getBoundingClientRect().top + window.scrollY,
    );
    expect(top).toBeGreaterThan(previousTop);
    previousTop = top;
    if (index < 6) await page.keyboard.press("Tab");
  }
});

test("editing retains focus and draft when crossing the mobile breakpoint", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const mocks = await mockProfile(page);
  await page.goto("/profile");
  await page.getByRole("button", { name: "编辑基本资料" }).click();
  const name = page.getByLabel("显示名称", { exact: true });
  await name.fill("断点切换保留草稿");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: /^基本资料/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(name).toBeVisible();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("断点切换保留草稿");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("断点切换保留草稿");
  expect(mocks.patches).toEqual([]);
});

test("save conflict preserves draft, focuses error and allows retry", async ({
  page,
}) => {
  const mocks = await mockProfile(page, { failSave: true });
  await page.goto("/profile");
  await page.getByRole("button", { name: "编辑基本资料" }).click();
  await page.getByLabel("显示名称", { exact: true }).fill("保留的草稿");
  await page.getByRole("button", { name: "保存资料" }).click();
  const error = page
    .getByRole("alert")
    .filter({ hasText: "资料已被其他操作更新" });
  await expect(error).toBeVisible();
  await expect(error).toBeFocused();
  await expect(page.getByLabel("显示名称", { exact: true })).toHaveValue(
    "保留的草稿",
  );
  await expect(page.getByText("synthetic-private-detail")).toHaveCount(0);
  mocks.recover();
  await page.getByRole("button", { name: "保存资料" }).click();
  await expect(
    page.getByText("个人资料已保存。", { exact: true }),
  ).toBeVisible();
});

test("profile access failure is distinct and recoverable without raw details", async ({
  page,
}) => {
  const mocks = await mockProfile(page, { status: 403 });
  await page.goto("/profile");
  await expect(
    page.getByText("当前账号无权访问个人资料。", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("synthetic-private-detail")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "编辑基本资料" })).toHaveCount(
    0,
  );
  mocks.recover();
  await page.getByRole("button", { name: "重试" }).click();
  await expect(
    page.getByRole("heading", { name: "个人资料", exact: true }),
  ).toBeVisible();
});

test("commander-only account gets no unauthorized learning or task shortcut", async ({
  page,
}) => {
  await mockProfile(page, {
    profile: {
      ...fixture(),
      global_capabilities: ["commander"],
      team_name: null,
      avatar_reference: null,
    },
  });
  await page.goto("/profile");
  await expect(page.locator(".profile-identity")).toContainText(
    "未提供团队信息",
  );
  await expect(page.locator(".profile-page").getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "默认人物头像" })).toBeVisible();
});

test("pending save prevents repeated PATCH requests", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const mocks = await mockProfile(page, { delaySave: pending });
  await page.goto("/profile");
  await page.getByRole("button", { name: "编辑基本资料" }).click();
  await page.getByLabel("显示名称", { exact: true }).fill("单次保存");
  await page.getByRole("button", { name: "保存资料" }).click();
  await expect(page.getByRole("button", { name: "正在保存" })).toBeDisabled();
  await page.getByLabel("显示名称", { exact: true }).press("Enter");
  expect(mocks.patches).toHaveLength(1);
  release();
  await expect(
    page.getByText("个人资料已保存。", { exact: true }),
  ).toBeVisible();
});
