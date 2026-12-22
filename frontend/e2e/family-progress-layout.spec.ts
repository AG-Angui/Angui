import { expect, test, type Page } from "@playwright/test";
import type { CaseDetail, CasePublicProgress } from "../src/api/cases";

// Synthetic fixtures only. Run against the existing Vite using a config without webServer.
const detail: CaseDetail = {
  id: "synthetic-progress-case",
  case_code: "AG-TEST-PROGRESS",
  status: "active",
  access_role: "family",
  elder_profile: {
    id: "synthetic-profile",
    display_name: "合成求助对象",
    age: 80,
    gender: null,
    physical_description: null,
    clothing_description: null,
    health_notes: null,
    last_seen_at: "2026-11-08T08:00:00Z",
    last_seen_location: "合成长地点说明".repeat(18),
    mobility_notes: null,
    transportation_ability: null,
    frequent_locations: null,
    behavior_habits: null,
    suspicious_motive: null,
  },
  clues: [],
  places: [],
  attachments: [],
  created_at: "2026-11-08T08:00:00Z",
  updated_at: "2026-11-08T08:00:00Z",
};
const progress: CasePublicProgress = {
  case_id: detail.id,
  status: "active",
  publication_status: "reviewed_public",
  generated_at: "2026-11-09T12:00:00Z",
  confirmed_progress: [
    {
      clue_id: "old",
      progress_type: "confirmed_update",
      review_status: "confirmed",
      updated_at: "2026-11-08T08:00:00Z",
    },
    {
      clue_id: "new",
      progress_type: "confirmed_update",
      review_status: "confirmed",
      updated_at: "2026-11-09T08:00:00Z",
    },
  ],
  requested_family_information: [
    {
      clue_id: "own-pending",
      progress_type: "family_follow_up",
      review_status: "pending_review",
      updated_at: "2026-11-08T10:00:00Z",
    },
  ],
  safety_and_contact_reminders: [
    "合成公开安全提醒：" + "请联系案件负责人核对后再对外分享。".repeat(18),
  ],
};

async function mockProgress(page: Page, initialFailure = false) {
  const unexpected: string[] = [];
  const errors: string[] = [];
  let failing = initialFailure;
  let failClue = true;
  let submissions = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !/responded with a status of [45]\d\d/.test(message.text())
    )
      errors.push(message.text());
  });
  await page.addInitScript(() =>
    sessionStorage.setItem("angui.session.token", "synthetic-progress-token"),
  );
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname.replace(
        /^\/api/,
        "",
      );
      const method = route.request().method();
      if (path === "/auth/me")
        return route.fulfill({
          json: {
            id: "synthetic-family",
            email: "progress@example.invalid",
            display_name: "合成验收账号",
            account_type: "member",
            global_capabilities: [],
            team_name: null,
            avatar_reference: null,
            preferences: { locale: "zh-CN", reduced_motion: false },
          },
        });
      if (path === "/health")
        return route.fulfill({
          json: { status: "ok", service: "synthetic", version: "fixture" },
        });
      if (path === `/cases/${detail.id}` && method === "GET")
        return route.fulfill({ json: detail });
      if (path === `/cases/${detail.id}/public-progress`) {
        if (failing)
          return route.fulfill({
            status: 503,
            json: {
              error: { code: "unavailable", message: "synthetic failure" },
            },
          });
        return route.fulfill({ json: progress });
      }
      if (path === `/cases/${detail.id}/locations` && method === "GET")
        return route.fulfill({ json: [] });
      if (path === `/cases/${detail.id}/resource-configuration`)
        return route.fulfill({
          json: {
            attachment_max_image_bytes: 5242880,
            attachment_max_per_case: 10,
            case_place_types: ["frequent"],
          },
        });
      if (path === `/cases/${detail.id}/clues` && method === "POST") {
        submissions++;
        if (failClue) {
          failClue = false;
          return route.fulfill({
            status: 503,
            json: {
              error: { code: "unavailable", message: "synthetic failure" },
            },
          });
        }
        return route.fulfill({ json: { id: "synthetic-created" } });
      }
      unexpected.push(`${method} ${path}`);
      return route.fulfill({
        status: 404,
        json: {
          error: { code: "not_found", message: "unconfigured synthetic API" },
        },
      });
    },
  );
  return {
    unexpected,
    errors,
    recover: () => {
      failing = false;
    },
    submissions: () => submissions,
  };
}

for (const width of [1440, 1200, 1024, 768, 390, 375, 320]) {
  test(`family progress truthful responsive layout at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = await mockProgress(page);
    await page.goto(`/family/cases/${detail.id}`);
    const timeline = page.getByRole("list", { name: "已审核公开进展时间线" });
    await expect(timeline).toBeVisible();
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(timeline.locator("li")).toHaveCount(2);
    await expect(timeline.locator("time").first()).toHaveAttribute(
      "datetime",
      "2026-11-09T08:00:00Z",
    );
    expect(
      await timeline
        .locator("li")
        .last()
        .evaluate((element) => getComputedStyle(element, "::before").content),
    ).toBe("none");
    const nodes = await page
      .locator(".family-progress-node")
      .evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().x),
      );
    expect(nodes[0]).toBe(nodes[1]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const container = (await page
      .locator(".family-progress-container")
      .boundingBox())!;
    expect(container.width).toBeLessThanOrEqual(1180);
    const primary = (await page
      .locator(".family-progress-primary")
      .boundingBox())!;
    const secondary = (await page
      .locator(".family-progress-secondary")
      .boundingBox())!;
    if (width >= 1200) {
      expect(secondary.x - primary.x - primary.width).toBeCloseTo(24, 0);
      expect(primary.width / (primary.width + secondary.width)).toBeCloseTo(
        0.65,
        2,
      );
    } else expect(secondary.y).toBeGreaterThan(primary.y + primary.height - 1);
    if (width === 1440 || width === 390)
      await page.screenshot({
        path: testInfo.outputPath(`family-progress-${width}-initial.png`),
      });
    if (width <= 767) {
      const action = page.locator(".family-progress-mobile-action");
      await expect(action).toBeInViewport({ ratio: 1 });
      const actionBounds = (await action.boundingBox())!;
      const navBounds = (await page
        .locator(".app-shell-sidebar")
        .boundingBox())!;
      expect(actionBounds.y + actionBounds.height).toBeLessThanOrEqual(
        navBounds.y,
      );
      const followUpBounds = (await page
        .getByRole("heading", { name: "待补充与审核" })
        .boundingBox())!;
      expect(followUpBounds.y).toBeGreaterThan(
        (await timeline.boundingBox())!.y,
      );
      await action.getByRole("button", { name: "补充线索或资料" }).click();
      await expect(
        page.getByRole("textbox", { name: "新线索内容" }),
      ).toBeFocused();
      expect(
        await page
          .getByRole("textbox", { name: "新线索内容" })
          .evaluate((element) => getComputedStyle(element).fontSize),
      ).toBe("16px");
    }
    const undersized = await page
      .locator(".family-progress button:visible, .family-progress a:visible")
      .evaluateAll((elements) =>
        elements
          .filter((element) => element.getBoundingClientRect().height < 43.5)
          .map((element) => element.textContent),
      );
    expect(undersized).toEqual([]);
    if (width === 1440 || width === 390)
      await page.screenshot({
        path: testInfo.outputPath(`family-progress-${width}.png`),
        fullPage: true,
      });
    expect(fixture.errors).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
  });
}

test("family progress read retry and failed submission preserve the draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockProgress(page, true);
  await page.goto(`/family/cases/${detail.id}?section=clue`);
  await expect(page.getByRole("alert")).toContainText("暂时无法读取");
  fixture.recover();
  await page.getByRole("button", { name: "重试加载" }).click();
  const input = page.getByRole("textbox", { name: "新线索内容" });
  await expect(input).toBeFocused();
  await input.fill("合成可核对的补充观察".repeat(40));
  await page.getByRole("button", { name: "提交线索", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("线索暂时没有提交成功");
  await expect(input).toHaveValue("合成可核对的补充观察".repeat(40));
  await page.getByRole("button", { name: "提交线索", exact: true }).click();
  await expect(
    page.getByText("线索已提交，正在等待人工审核。", { exact: true }),
  ).toHaveAttribute("role", "status");
  await expect(input).toHaveValue("");
  expect(fixture.submissions()).toBe(2);
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});
