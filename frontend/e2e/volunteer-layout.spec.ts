import { expect, test, type Page } from "@playwright/test";
import type { CaseDetail, CaseTask } from "../src/api/cases";

// Frontend-only, synthetic fixtures. Use the existing Vite with a no-webServer config.
const task: CaseTask = {
  id: "synthetic-task",
  case_id: "synthetic-case",
  title: "合成区域核查任务",
  objective: "在授权区域核对公开信息，观察后向指挥报告。".repeat(4),
  source_clue_id: null,
  area_text: "合成测试区域的文字位置说明".repeat(4),
  latitude: null,
  longitude: null,
  due_at: "2026-11-10T12:00:00Z",
  background: "仅用于验收的合成任务背景",
  risk_level: "medium",
  risk_notes: "注意道路与环境风险",
  safety_briefing: "行动前先核实现场条件，不独自进入危险区域。",
  expected_feedback: "反馈已核对事实和未核实观察",
  status: "active",
  result_summary: null,
  assigned_volunteer_user_id: "synthetic-volunteer",
  assigned_at: "2026-11-09T08:00:00Z",
  collaborators: [],
  created_at: "2026-11-09T08:00:00Z",
  updated_at: "2026-11-09T08:00:00Z",
};
const detail: CaseDetail = {
  id: task.case_id,
  case_code: "AG-SYNTHETIC-VOL",
  status: "active",
  access_role: "volunteer",
  elder_profile: {
    id: "synthetic-profile",
    display_name: "合成求助对象",
    age: null,
    gender: null,
    physical_description: null,
    clothing_description: null,
    health_notes: null,
    last_seen_at: null,
    last_seen_location: null,
    mobility_notes: null,
    transportation_ability: null,
    frequent_locations: null,
    behavior_habits: null,
    suspicious_motive: null,
  },
  clues: [],
  places: [],
  attachments: [],
  created_at: task.created_at,
  updated_at: task.updated_at,
};
async function mockVolunteer(page: Page, empty = false) {
  const unexpected: string[] = [];
  const errors: string[] = [];
  const reports: unknown[] = [];
  const mapCalls: string[] = [];
  let failReport = true;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !/responded with a status of [45]\d\d/.test(message.text())
    )
      errors.push(message.text());
  });
  await page.addInitScript(() =>
    sessionStorage.setItem("angui.session.token", "synthetic-volunteer-token"),
  );
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname.replace(
        /^\/api/,
        "",
      );
      const method = route.request().method();
      const user = {
        id: "synthetic-volunteer",
        email: "volunteer@example.invalid",
        display_name: "合成志愿者",
        account_type: "member",
        global_capabilities: ["volunteer"],
        team_name: null,
        avatar_reference: null,
        preferences: { locale: "zh-CN", reduced_motion: false },
      };
      if (path === "/auth/me" || path === "/users/me/profile")
        return route.fulfill({ json: user });
      if (path === "/health") return route.fulfill({ json: { status: "ok" } });
      if (path === "/cases")
        return route.fulfill({
          json: [
            {
              id: detail.id,
              case_code: detail.case_code,
              display_name: detail.elder_profile.display_name,
              status: "active",
              access_role: "volunteer",
              created_at: task.created_at,
              updated_at: task.updated_at,
            },
          ],
        });
      if (path === "/tasks/mine")
        return route.fulfill({
          json: empty
            ? []
            : [
                task,
                {
                  ...task,
                  id: "synthetic-waiting",
                  title: "合成待执行任务",
                  status: "assigned",
                },
              ],
        });
      if (path === `/cases/${detail.id}`)
        return route.fulfill({ json: detail });
      if (path === `/cases/${detail.id}/map-view`) {
        mapCalls.push(path);
        return route.fulfill({
          json: {
            items: [
              {
                id: task.id,
                object_type: "task",
                display_name: task.title,
                longitude: null,
                latitude: null,
                location_text: task.area_text,
                location_precision: "unknown",
                source: "task",
                occurred_at: null,
                reported_at: task.created_at,
                review_status: "active",
                related_task_id: task.id,
                updated_at: task.updated_at,
              },
            ],
            areas: [],
          },
        });
      }
      if (path === `/tasks/${task.id}/navigation`)
        return route.fulfill({
          json: {
            task_id: task.id,
            area_text: task.area_text,
            navigation_url: null,
            route_summary: "仅提供真实文字任务，无可用外部导航路线。",
            source: "task_area_text",
            degradation_status: "text_fallback",
            fallback_message: "请联系指挥核实路径",
            updated_at: task.updated_at,
          },
        });
      if (path === `/tasks/${task.id}/safety-briefing`)
        return route.fulfill({
          json: {
            task_id: task.id,
            risk_level: "medium",
            notices: ["规则安全提醒：请核实现场条件。"],
            emergency_stop_message: "现场不安全时请停止行动",
            source: "rule_based",
            degradation_status: "rule_based_fallback",
            updated_at: task.updated_at,
          },
        });
      if (path === `/cases/${detail.id}/resource-configuration`)
        return route.fulfill({
          json: {
            attachment_max_image_bytes: 5242880,
            attachment_max_per_case: 10,
            case_place_types: ["frequent"],
          },
        });
      if (path === `/cases/${detail.id}/locations` && method === "GET")
        return route.fulfill({ json: [] });
      if (path === `/cases/${detail.id}/clues` && method === "POST") {
        reports.push(route.request().postDataJSON());
        if (failReport) {
          failReport = false;
          return route.fulfill({
            status: 503,
            json: { error: { code: "unavailable", message: "合成提交失败" } },
          });
        }
        return route.fulfill({ json: { id: "synthetic-new-clue" } });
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
  return { unexpected, errors, reports, mapCalls };
}
const widths = [1440, 1200, 1024, 768, 390, 375, 320];
for (const width of widths) {
  test(`volunteer four-view responsive layout at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = await mockVolunteer(page);
    await page.goto("/volunteer");
    await expect(page.getByTestId("volunteer-task-card")).toHaveCount(2);
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByTestId("volunteer-task-card").first()).toContainText(
      task.title,
    );
    expect(fixture.mapCalls).toHaveLength(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const nav = page.getByRole("navigation", { name: "志愿者工作视图" });
    if (width <= 767) {
      await expect(page.locator(".app-shell-sidebar")).toBeHidden();
      await expect(nav).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".volunteer-assistance")).toBeHidden();
      const undersized = await page
        .locator(
          ".volunteer-workbench button:visible, .volunteer-workbench a:visible",
        )
        .evaluateAll((elements) =>
          elements
            .filter((element) => element.getBoundingClientRect().height < 43.5)
            .map((element) => element.textContent),
        );
      expect(undersized).toEqual([]);
    } else {
      await expect(page.locator(".volunteer-assistance")).toBeVisible();
      const bounds = (await page
        .locator(".volunteer-assistance")
        .boundingBox())!;
      expect(bounds.width).toBeGreaterThanOrEqual(260);
      expect(bounds.width).toBeLessThanOrEqual(300);
    }
    if (width === 1440 || width === 390)
      await page.screenshot({
        path: testInfo.outputPath(`volunteer-tasks-${width}.png`),
        fullPage: true,
      });
    await nav.getByRole("button", { name: "地图", exact: true }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "任务地图" }),
    ).toBeVisible();
    await expect(page.locator(".volunteer-map-main")).toBeVisible();
    expect(
      (await page.locator(".volunteer-map-main").boundingBox())!.height,
    ).toBeGreaterThanOrEqual(340);
    await expect(
      page.getByText("当前未提供可用导航路线", { exact: false }),
    ).toBeVisible();
    expect(page.url()).toContain("task=synthetic-task");
    if (width === 390)
      await page.screenshot({
        path: testInfo.outputPath("volunteer-map-390.png"),
      });
    await nav.getByRole("button", { name: "上报", exact: true }).click();
    const input = page.getByRole("textbox", { name: "线索描述" });
    await expect(input).toBeVisible();
    expect(
      await input.evaluate((element) => getComputedStyle(element).fontSize),
    ).toBe("16px");
    await input.fill("合成现场观察草稿");
    await input.blur();
    if (width === 390)
      await page.screenshot({
        path: testInfo.outputPath("volunteer-report-390.png"),
        fullPage: true,
      });
    await nav.getByRole("button", { name: "我的", exact: true }).click();
    await expect(page.getByText("组织信息未提供")).toBeVisible();
    expect(page.url()).toContain("task=synthetic-task");
    if (width === 390)
      await page.screenshot({
        path: testInfo.outputPath("volunteer-profile-390.png"),
      });
    await nav.getByRole("button", { name: "上报", exact: true }).click();
    await expect(input).toHaveValue("合成现场观察草稿");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(fixture.unexpected).toEqual([]);
    expect(fixture.errors).toEqual([]);
  });
}
test("volunteer report retry preserves input and submits the authorized context", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockVolunteer(page);
  await page.goto("/volunteer?view=report&task=synthetic-task");
  const input = page.getByRole("textbox", { name: "线索描述" });
  await input.fill("合成可复核观察");
  const submit = page.getByRole("button", { name: "提交线索，等待审核" });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("服务暂时不可用");
  await expect(input).toHaveValue("合成可复核观察");
  await submit.click();
  await expect(
    page.getByText("线索已提交，等待人工审核；尚未成为已确认事实。"),
  ).toBeVisible();
  expect(fixture.reports).toHaveLength(2);
  expect(fixture.reports[1]).toMatchObject({
    source: "volunteer",
    source_type: "field_report",
    content: "合成可复核观察",
    attachment_ids: [],
  });
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});
test("volunteer without tasks sees standby instead of a large empty map", async ({
  page,
}) => {
  const fixture = await mockVolunteer(page, true);
  await page.goto("/volunteer");
  await expect(
    page.getByRole("heading", { name: "暂无本人任务" }),
  ).toBeVisible();
  await expect(page.locator(".workspace-map")).toHaveCount(0);
  expect(fixture.mapCalls).toHaveLength(0);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});
