import { expect, test, type Page } from "@playwright/test";

// Completely synthetic records. This spec mocks every /api request; no backend is used.
const stamp = "2026-11-08T08:00:00Z";
const pending = {
  id: "synthetic-clue",
  case_id: "synthetic-command",
  status: "pending_review",
  source: "合成现场来源",
  source_type: "field_report",
  content: "合成待核验线索。".repeat(60),
  raw_record_reference: null,
  occurred_at: stamp,
  reported_at: stamp,
  confirmed_at: null,
  location_text: "合成入口",
  location_precision: "unknown",
  next_action: null,
  linked_task_reference: null,
  related_clue_id: null,
  relationship_type: null,
  review_reason: null,
  attachment_ids: [],
  created_at: stamp,
  updated_at: stamp,
  reviewed_at: null,
  is_own_submission: false,
};
const related = {
  ...pending,
  id: "synthetic-related",
  status: "confirmed",
  content: "合成公交站旁的已核验记录",
};
const task = {
  id: "synthetic-task",
  case_id: "synthetic-command",
  title: "合成入口核验任务",
  task_type: "search",
  status: "accepted",
  objective: "人工核验并反馈",
  location_text: "合成入口",
  area_name: "合成入口",
  area_description: "合成任务范围",
  assigned_volunteer_user_id: "synthetic-volunteer",
  collaborators: [],
  due_at: stamp,
  risk_level: "high",
  risk_notes: "禁止进入危险区",
  safety_briefing: "保持人工联络",
  source_clue_id: related.id,
  created_at: stamp,
  updated_at: stamp,
};
async function mockCommand(page: Page, failReview = false) {
  const reads: string[] = [],
    writes: { path: string; body: Record<string, unknown> }[] = [],
    unexpected: string[] = [];
  let clue = { ...pending };
  const detail = () => ({
    id: "synthetic-command",
    case_code: "SYNTHETIC-COMMAND",
    status: "active",
    access_role: "commander",
    elder_profile: {
      id: "synthetic-profile",
      display_name: "合成指挥案件",
      age: 70,
      gender: null,
      physical_description: "合成体貌",
      clothing_description: "合成绿色外套",
      health_notes: null,
      last_seen_at: stamp,
      last_seen_location: "合成入口",
      mobility_notes: null,
      transportation_ability: null,
      frequent_locations: null,
      behavior_habits: null,
      suspicious_motive: null,
    },
    clues: [clue, related],
    places: [],
    attachments: [],
    created_at: stamp,
    updated_at: stamp,
  });
  await page.addInitScript(() =>
    sessionStorage.setItem("angui.session.token", "synthetic-command-token"),
  );
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname.replace(/^\/api/, "");
      const json = (body: unknown) => route.fulfill({ json: body });
      if (route.request().method() !== "GET") {
        const body = route.request().postDataJSON();
        writes.push({ path, body });
        if (path === "/clues/synthetic-clue/review") {
          if (failReview)
            return route.fulfill({
              status: 409,
              json: {
                error: {
                  code: "conflict",
                  message: "合成审核冲突，请刷新核实",
                },
              },
            });
          clue = { ...clue, status: body.status, review_reason: body.reason };
          return json(clue);
        }
        unexpected.push(path);
        return route.fulfill({ status: 400, json: {} });
      }
      reads.push(path);
      if (path === "/auth/me")
        return json({
          id: "synthetic-commander",
          email: "command@example.invalid",
          display_name: "合成指挥",
          account_type: "member",
          global_capabilities: ["commander"],
        });
      if (path === "/health")
        return json({ status: "ok", service: "synthetic", version: "fixture" });
      if (path === "/cases")
        return json([
          {
            ...detail(),
            display_name: "合成指挥案件",
            last_seen_at: stamp,
            last_seen_location: "合成入口",
          },
        ]);
      if (path === "/cases/command-intake") return json([]);
      if (path === "/cases/synthetic-command") return json(detail());
      if (path.endsWith("/resource-configuration"))
        return json({
          attachment_max_image_bytes: 5242880,
          attachment_max_per_case: 12,
          case_place_types: ["frequent"],
        });
      if (path.endsWith("/map-view"))
        return json({
          items: [
            {
              id: clue.id,
              object_type: "clue",
              display_name: "合成线索点",
              longitude: null,
              latitude: null,
              location_text: "合成入口",
              location_precision: "unknown",
              source: "field_report",
              occurred_at: stamp,
              reported_at: stamp,
              review_status: clue.status,
              related_task_id: null,
              updated_at: stamp,
            },
          ],
          areas: [],
        });
      if (path.endsWith("/summary"))
        return json({
          case_id: "synthetic-command",
          access_role: "commander",
          generated_at: stamp,
          source_scope: [],
          last_confirmed_information: { content: "合成最后确认事实" },
          confirmed_clues: [{ content: related.content }],
          pending_verification: [{ content: clue.content }],
          excluded_directions: [],
          current_focus: [{ label: "人工核验", detail: "合成入口" }],
          task_status: [],
          safety_reminders: [],
        });
      if (path.endsWith("/tasks"))
        return json({ items: [task], page: 1, page_size: 25, total: 26 });
      if (path.endsWith("/members"))
        return json([
          {
            user_id: "synthetic-volunteer",
            display_name: "合成任务成员",
            account_type: "member",
            global_capabilities: [],
            case_role: "volunteer",
          },
        ]);
      if (path.endsWith("/collaboration-locations"))
        return json([
          {
            volunteer_user_id: "synthetic-volunteer",
            captured_at: stamp,
            accuracy_meters: 40,
          },
        ]);
      if (path.endsWith("/clues"))
        return json({
          items: [clue],
          total: 26,
          page: Number(url.searchParams.get("page") ?? 1),
          page_size: 25,
        });
      if (path.endsWith("/summary-drafts")) return json(null);
      if (path.endsWith("/summary-drafts/versions")) return json({ items: [] });
      if (
        [
          "/locations",
          "/source-records",
          "/clue-drafts",
          "/collaboration-spaces",
        ].some((suffix) => path.endsWith(suffix))
      )
        return json([]);
      unexpected.push(path);
      return route.fulfill({
        status: 404,
        json: {
          error: { code: "not_found", message: "synthetic-unconfigured" },
        },
      });
    },
  );
  return { reads, writes, unexpected };
}

for (const width of [1440, 1024, 768, 390, 375, 320]) {
  test(`command map-centered layout and review at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const fixture = await mockCommand(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto("/command/cases/synthetic-command");
    await expect(
      page.getByRole("heading", { name: "合成指挥案件", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/已加载任务 1 \/ 26/)).toBeVisible();
    await expect(
      page.getByText(/不能据此判断全案任务或人员安全/),
    ).toBeVisible();
    await expect(
      page.getByText(/电量、信号与自动告警尚无服务端数据/),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width >= 1200) {
      const columns = await page
        .locator(".command-map-row")
        .evaluate((node) =>
          getComputedStyle(node)
            .gridTemplateColumns.split(" ")
            .map(Number.parseFloat),
        );
      expect(columns[0]).toBe(240);
      expect(columns[2]).toBe(290);
      expect(columns[1]).toBeGreaterThan(290);
      expect(
        (await page.locator(".command-bottom").boundingBox())!.height,
      ).toBe(240);
    } else if (width >= 768) {
      await expect(page.getByLabel("搜索线索", { exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "打开线索栏" }).click();
    } else {
      await expect(page.getByLabel("地图对象筛选")).toHaveCount(0);
      const bounds = await Promise.all(
        [
          ".command-safety",
          ".command-clues",
          ".command-tasks",
          ".command-mobile-map-entry",
        ].map((selector) => page.locator(selector).boundingBox()),
      );
      expect(bounds.every(Boolean)).toBe(true);
      expect(bounds[0]!.y).toBeLessThan(bounds[1]!.y);
      expect(bounds[1]!.y).toBeLessThan(bounds[2]!.y);
      expect(bounds[2]!.y).toBeLessThan(bounds[3]!.y);
    }
    await expect(page.getByLabel("来源类型筛选")).toHaveCount(1);
    await page.getByLabel("来源类型筛选").selectOption("field_report");
    await page.getByRole("button", { name: "下一页" }).click();
    await expect(page.getByText("第 2 页")).toBeVisible();
    await page.getByRole("button", { name: "查看详情与审核" }).click();
    const review = page.getByRole("dialog", {
      name: "线索详情与审核",
      exact: true,
    });
    await expect(review).toBeVisible();
    await expect(
      review.getByText(pending.content, { exact: true }),
    ).toBeVisible();
    await review
      .getByLabel("审核理由", { exact: true })
      .fill("合成重复记录核验理由");
    await review.getByLabel("搜索关联线索").fill("公交站");
    await review.getByLabel("选择关联线索").selectOption(related.id);
    await review.getByRole("button", { name: "重复", exact: true }).click();
    const confirm = page.getByRole("dialog", {
      name: "确认审核操作",
      exact: true,
    });
    await expect(confirm).toBeVisible();
    expect(fixture.writes).toEqual([]);
    const box = (await confirm.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    await page.keyboard.press("Escape");
    await expect(confirm).toHaveCount(0);
    await expect(review).toBeVisible();
    await expect(
      review.getByRole("button", { name: "重复", exact: true }),
    ).toBeFocused();
    await review.getByRole("button", { name: "重复", exact: true }).click();
    await confirm.getByRole("button", { name: "确认提交" }).click();
    await expect(review).toHaveCount(0);
    expect(fixture.writes[0]).toEqual({
      path: "/clues/synthetic-clue/review",
      body: {
        status: "duplicate",
        reason: "合成重复记录核验理由",
        related_clue_id: related.id,
        relationship_type: "duplicate_of",
      },
    });
    if (width >= 768 && width < 1200) await page.keyboard.press("Escape");
    if (width < 768) {
      await page
        .getByRole("button", { name: "打开案件地图与位置列表" })
        .click();
      await expect(page.getByLabel("地图对象筛选")).toHaveCount(1);
      await page.keyboard.press("Escape");
    }
    await page.screenshot({
      path: testInfo.outputPath(`command-${width}.png`),
      fullPage: true,
    });
    expect(fixture.unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("command review conflict keeps the review and relationship draft open", async ({
  page,
}) => {
  const fixture = await mockCommand(page, true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/command/cases/synthetic-command");
  await page.getByRole("button", { name: "查看详情与审核" }).click();
  const review = page.getByRole("dialog", {
    name: "线索详情与审核",
    exact: true,
  });
  await review
    .getByLabel("审核理由", { exact: true })
    .fill("合成审核冲突时保留的理由");
  await review.getByLabel("搜索关联线索").fill("公交站");
  await review.getByLabel("选择关联线索").selectOption(related.id);
  await review.getByRole("button", { name: "重复", exact: true }).click();
  await page
    .getByRole("dialog", { name: "确认审核操作", exact: true })
    .getByRole("button", { name: "确认提交" })
    .click();
  await expect(review).toBeVisible();
  await expect(review.getByRole("alert")).toContainText(
    "当前数据状态已变化，请刷新后再试。",
  );
  await expect(review.getByLabel("审核理由", { exact: true })).toHaveValue(
    "合成审核冲突时保留的理由",
  );
  await expect(review.getByLabel("搜索关联线索")).toHaveValue("公交站");
  await expect(review.getByLabel("选择关联线索")).toHaveValue(related.id);
  expect(fixture.writes).toHaveLength(1);
  expect(fixture.unexpected).toEqual([]);
});

test("command tools do not mount duplicate maps and legacy portal confirmation remains usable", async ({
  page,
}) => {
  const fixture = await mockCommand(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/command/cases/synthetic-command");
  await expect(
    page.getByRole("button", { name: "查看详情与审核" }),
  ).toBeVisible();
  const mapReads = fixture.reads.filter((path) =>
    path.endsWith("/map-view"),
  ).length;
  await page.getByRole("button", { name: "案件操作", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "案件操作与完整资料" }),
  ).toBeVisible();
  await expect(page.locator("#case-map")).toHaveCount(0);
  await expect(page.getByLabel("地图态势与文字降级")).toHaveCount(0);
  await page
    .getByLabel("审核理由", { exact: true })
    .fill("合成工具区人工核验理由");
  await page.getByRole("button", { name: "确认", exact: true }).click();
  const confirm = page.getByRole("dialog", {
    name: "确认审核操作",
    exact: true,
  });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "确认提交" }).click();
  await expect(confirm).toHaveCount(0);
  expect(fixture.writes[0]?.body).toMatchObject({
    status: "confirmed",
    reason: "合成工具区人工核验理由",
  });
  expect(
    fixture.reads.filter((path) => path.endsWith("/map-view")).length,
  ).toBe(mapReads);
  expect(fixture.unexpected).toEqual([]);
});
