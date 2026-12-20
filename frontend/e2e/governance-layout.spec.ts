import { expect, test, type Page } from "@playwright/test";
import type {
  ManagedLearningResource,
  ManagedLearningQuestion,
  KnowledgeItem,
} from "../src/api/learning";

const resource: ManagedLearningResource = {
  id: "layout-resource",
  title: "合成搜救规范长标题：信息核验、职责与来源记录".repeat(4),
  summary: "合成治理摘要",
  content: "# 信息核验\n长篇正文保持完整可阅读。".repeat(250),
  resource_type: "manual",
  tags: ["合成"],
  source_name: "合成来源组织名称".repeat(8),
  source_url: null,
  version: 2,
  effective_at: "2026-11-08T08:00:00Z",
  lifecycle: {
    state: "submitted",
    permitted_use: "training",
    submitted_by_user_id: "independent-submitter",
    deidentified_by_user_id: null,
    reviewed_by_user_id: null,
    published_by_user_id: null,
    withdrawn_by_user_id: null,
    events: [],
  },
};
const item: KnowledgeItem = {
  knowledge_item_id: "item",
  knowledge_base_id: "base",
  title: "合成知识条目".repeat(10),
  summary: "合成摘要",
  content: "长篇知识正文。\n".repeat(300),
  category: "协作",
  category_id: null,
  keywords: [],
  source_name: "合成来源",
  source_url: null,
  score: 0,
  version: 1,
  images: [],
  attachments: [],
  status: "draft",
};
const question: ManagedLearningQuestion = {
  id: "layout-question",
  prompt: "合成题干：如何核验来源与交接记录？".repeat(8),
  question_type: "single_choice",
  difficulty: "basic",
  tags: [],
  options: [
    { id: "A", text: "按来源规范核验" },
    { id: "B", text: "跳过核验" },
  ],
  definition: {
    options: [
      { id: "A", text: "按来源规范核验" },
      { id: "B", text: "跳过核验" },
    ],
  },
  source_resource_id: resource.id,
  version: 1,
  answer_key: { correct_option_id: "A" },
  lifecycle: { ...resource.lifecycle, submitted_by_user_id: "admin-layout" },
};
async function mockGovernance(page: Page, admin = true) {
  const writes: { path: string; body: unknown }[] = [];
  const unexpected: string[] = [];
  await page.addInitScript(() =>
    sessionStorage.setItem("angui.session.token", "synthetic-governance-token"),
  );
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname.replace(
        /^\/api/,
        "",
      );
      if (route.request().method() !== "GET") {
        writes.push({ path, body: route.request().postDataJSON() });
        if (path.endsWith("/deidentify"))
          return route.fulfill({
            status: 409,
            json: {
              error: { code: "conflict", message: "synthetic-private-detail" },
            },
          });
        if (path === "/admin/learning/resources")
          return route.fulfill({ json: resource });
        if (path === "/admin/knowledge-items/item")
          return route.fulfill({ json: item });
      }
      if (path === "/auth/me")
        return route.fulfill({
          json: {
            id: "admin-layout",
            email: "governance@example.invalid",
            display_name: "合成治理账号",
            account_type: admin ? "member" : "learner",
            global_capabilities: admin ? ["admin"] : [],
          },
        });
      if (path === "/health")
        return route.fulfill({
          json: { status: "ok", service: "synthetic", version: "fixture" },
        });
      if (path === "/admin/learning/resources")
        return route.fulfill({ json: [resource] });
      if (path === "/admin/learning/questions")
        return route.fulfill({ json: [question] });
      if (path === "/admin/learning/categories" || path.endsWith("/terms"))
        return route.fulfill({ json: [] });
      if (path === "/admin/knowledge-bases")
        return route.fulfill({
          json: [
            {
              id: "base",
              name: "合成资料库",
              status: "enabled",
              description: "合成说明",
            },
          ],
        });
      if (path.endsWith("/overview"))
        return route.fulfill({
          json: {
            total_bases: 1,
            enabled_bases: 1,
            total_items: 1,
            draft_items: 1,
            reviewed_items: 0,
            published_items: 0,
            withdrawn_items: 0,
            image_count: 0,
            bases: [],
          },
        });
      if (path.endsWith("/items")) return route.fulfill({ json: [item] });
      if (path.endsWith("/items/page"))
        return route.fulfill({
          json: { items: [item], page: 1, page_size: 20, total: 1 },
        });
      // Non-admin redirect loads the existing learner page using empty synthetic data.
      if (path.startsWith("/learning/"))
        return route.fulfill({
          json: path.endsWith("search")
            ? { results: [] }
            : path.endsWith("progress")
              ? {
                  answered_questions: 0,
                  total_answers: 0,
                  correct_answers: 0,
                  accuracy: 0,
                  latest_answered_at: null,
                }
              : [],
        });
      unexpected.push(path);
      return route.fulfill({
        status: 404,
        json: {
          error: { code: "not_found", message: "synthetic-unconfigured" },
        },
      });
    },
  );
  return { writes, unexpected };
}
async function usable(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const undersized = await page
    .locator(
      ".governance-page button:visible, .governance-page summary:visible, .governance-page input:not(.sr-only):visible, .governance-page select:visible, .governance-page label:has(input[type=file]):visible",
    )
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => {
          const r = node.getBoundingClientRect();
          return r.width < 43.5 || r.height < 43.5;
        })
        .map((node) => node.outerHTML.slice(0, 100)),
    );
  expect(undersized).toEqual([]);
}
for (const width of [1440, 1024, 768, 390, 375, 320]) {
  test(`governance list, drawer, and editor at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = await mockGovernance(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      const expectedConflict =
        message.text() ===
          "Failed to load resource: the server responded with a status of 409 (Conflict)" &&
        new URL(message.location().url).pathname ===
          "/api/admin/learning/resources/layout-resource/deidentify";
      if (message.type() === "error" && !expectedConflict)
        errors.push(message.text());
    });
    await page.goto("/admin/learning");
    await expect(
      page.getByRole("heading", { name: "学习治理", exact: true }),
    ).toBeVisible();
    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.locator(".governance-table").first()).toBeVisible({
      visible: width >= 768,
    });
    await usable(page);
    if (width === 1440 || width === 390)
      await page.screenshot({
        path: testInfo.outputPath(`governance-list-${width}.png`),
        fullPage: true,
      });
    await page.getByRole("searchbox", { name: "搜索资源" }).fill("无匹配资源");
    await expect(
      page.getByText("没有符合筛选条件的资源。调整状态或清空搜索后重试。"),
    ).toBeVisible();
    await page.getByRole("searchbox", { name: "搜索资源" }).fill("");
    const trigger = page
      .getByRole("button", { name: `查看详情：${resource.title}` })
      .filter({ visible: true });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "关闭详情" }),
    ).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    expect(
      await dialog.evaluate((node) => node.contains(document.activeElement)),
    ).toBe(true);
    await page.keyboard.press("Tab");
    await expect(
      dialog.getByRole("button", { name: "关闭详情" }),
    ).toBeFocused();
    if (width === 1440 || width === 390)
      await page.screenshot({
        path: testInfo.outputPath(`governance-drawer-${width}.png`),
      });
    const bounds = (await dialog.boundingBox())!;
    expect(bounds.width).toBe(width < 640 ? width : 500);
    await expect(dialog.locator(".governance-prose")).toHaveText(
      resource.content,
    );
    await expect(
      dialog.getByRole("button", { name: "确认脱敏" }),
    ).toBeInViewport();
    await dialog
      .getByLabel("操作理由", { exact: true })
      .fill("保留的合成审核理由");
    await dialog.getByRole("button", { name: "确认脱敏" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(dialog.getByLabel("操作理由", { exact: true })).toHaveValue(
      "保留的合成审核理由",
    );
    await dialog
      .locator(".governance-drawer-body")
      .evaluate((node) => (node.scrollTop = node.scrollHeight));
    await expect(
      dialog.getByRole("button", { name: "确认脱敏" }),
    ).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(page.getByRole("searchbox", { name: "搜索资源" })).toHaveValue(
      "",
    );
    await page.getByText("新增学习资源", { selector: "summary" }).click();
    const form = page
      .locator("form")
      .filter({ has: page.getByRole("button", { name: "提交资源" }) });
    await form.getByLabel("标题", { exact: true }).fill("合成新资源");
    await form.getByLabel("来源名称", { exact: true }).fill("合成来源");
    await form.getByLabel("摘要", { exact: true }).fill("摘要");
    await form
      .getByLabel("正文", { exact: true })
      .fill("长篇编辑正文。".repeat(300));
    await expect(form.getByLabel("正文", { exact: true })).toHaveCSS(
      "min-height",
      "360px",
    );
    await form.getByLabel("提交理由", { exact: true }).fill("合成新增理由");
    await usable(page);
    await form.getByRole("button", { name: "提交资源" }).click();
    await expect
      .poll(() =>
        fixture.writes.some(
          (write) => write.path === "/admin/learning/resources",
        ),
      )
      .toBe(true);
    expect(
      fixture.writes.find((write) => write.path === "/admin/learning/resources")
        ?.body,
    ).toMatchObject({
      title: "合成新资源",
      content: "长篇编辑正文。".repeat(300),
      submission_reason: "合成新增理由",
    });
    await page.getByRole("button", { name: "题库", exact: true }).click();
    await usable(page);
    await page.getByRole("searchbox", { name: "搜索题库" }).fill("无匹配题目");
    await expect(
      page.getByText("没有符合搜索条件的题目，请调整或清空搜索。"),
    ).toBeVisible();
    await page.getByRole("searchbox", { name: "搜索题库" }).fill("");
    await page
      .getByRole("button", { name: "查看题目详情", exact: true })
      .filter({ visible: true })
      .click();
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "确认脱敏" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("dialog").getByText("A：按来源规范核验"),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "知识库条目", exact: true }).click();
    await page.getByRole("button", { name: "查看条目", exact: true }).click();
    await page
      .getByRole("button", { name: "查看详情", exact: true })
      .filter({ visible: true })
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "进入完整编辑区" }).click();
    await expect(
      page.getByLabel("知识条目标题", { exact: true }),
    ).toBeFocused();
    await expect(
      page.locator("#knowledge-editor").getByLabel("正文", { exact: true }),
    ).toHaveValue(item.content);
    await usable(page);
    await page.screenshot({
      path: testInfo.outputPath(`governance-${width}.png`),
      fullPage: true,
    });
    await page
      .locator("#knowledge-editor")
      .getByRole("button", { name: "保存草稿修改" })
      .click();
    await expect(
      page.getByText("知识条目已保存，发布状态以治理流程为准。"),
    ).toBeVisible();
    expect(
      fixture.writes.find(
        (write) => write.path === "/admin/knowledge-items/item",
      )?.body,
    ).toMatchObject({
      title: item.title,
      content: item.content,
      source_name: item.source_name,
    });
    expect(fixture.unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}
test("non-admin cannot enter governance or request managed records", async ({
  page,
}) => {
  const requested: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/admin/"))
      requested.push(request.url());
  });
  await mockGovernance(page, false);
  await page.goto("/admin/learning");
  await expect(
    page.getByRole("heading", { name: "学习中心", exact: true }),
  ).toBeVisible();
  expect(requested).toEqual([]);
});
