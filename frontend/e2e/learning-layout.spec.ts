import { expect, test, type Page } from "@playwright/test";
import type {
  KnowledgeSearchResult,
  LearningQuestion,
  LearningResource,
} from "../src/api/learning";

// Synthetic fixtures only. Intercept every API request; never create a real learning record.
const manual: LearningResource = {
  id: "layout-manual",
  title: "任务前协作核对手册：职责边界、信息核验与现场沟通的长标题示例",
  summary: "布局验收合成资料，用于检查阅读层级和返回路径。",
  content:
    "# 开始前核对\n仅为界面验收文本，不是现场指令。\n# 记录与沟通\n按已授权流程核对信息。",
  resource_type: "manual",
  tags: ["协作"],
  category: { id: "legacy-category", name: "协作", status: "enabled" },
  source_name: "合成手册来源",
  source_url: "https://example.invalid/manual",
  version: 2,
  effective_at: "2026-11-08T08:00:00Z",
};
const caseStudy: LearningResource = {
  ...manual,
  id: "layout-case",
  resource_type: "case_study",
  title: "案例复盘：信息交接过程中的核验",
  content:
    "# 原始场景\n合成案例。\n# 关键行动\n记录交接。\n# 复盘\n核对信息来源。",
};
const knowledge: KnowledgeSearchResult = {
  knowledge_item_id: "layout-knowledge",
  knowledge_base_id: "learning-materials",
  title: "学习资料中的信息来源辨识",
  summary: "知识库合成条目，与旧手册分类分开。",
  content: "# 来源辨识\n请对照原始资料。\n# 使用边界\n学习资料不代替现场规范。",
  category: "资料辨识",
  category_id: "knowledge-category",
  keywords: ["来源"],
  score: 1,
  version: 3,
  source_name: "合成知识来源",
  source_url: null,
  images: [],
  attachments: [],
  status: "published",
  matched_fields: ["title"],
};
const questions: LearningQuestion[] = [1, 2].map((n) => ({
  id: `layout-question-${n}`,
  prompt: `合成练习 ${n}：应如何核对学习内容？`,
  question_type: "single_choice",
  difficulty: "basic",
  tags: ["协作"],
  options: [
    { id: "a", text: "查阅原始来源与适用范围" },
    { id: "b", text: "直接将建议作为现场事实" },
  ],
  definition: {
    options: [
      { id: "a", text: "查阅原始来源与适用范围" },
      { id: "b", text: "直接将建议作为现场事实" },
    ],
  },
  source_resource_id: manual.id,
  version: 1,
}));

async function mockLearning(
  page: Page,
  options: { knowledgeForbidden?: boolean; withdrawn?: boolean } = {},
) {
  let attempts = 0;
  const unexpected: string[] = [];
  const requests: string[] = [];
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "angui.session.token",
      "synthetic-learning-layout-token",
    ),
  );
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname.replace(/^\/api/, "");
      requests.push(path);
      if (path === "/auth/me")
        return route.fulfill({
          json: {
            id: "synthetic-learning-user",
            display_name: "布局验收合成账号",
            email: "learning-layout@example.invalid",
            account_type: "learner",
            global_capabilities: [],
          },
        });
      if (path === "/health")
        return route.fulfill({
          json: {
            status: "ok",
            service: "layout-fixture",
            version: "synthetic",
          },
        });
      if (path === "/learning/resources")
        return route.fulfill({ json: [manual, caseStudy] });
      if (path === "/learning/resources/search") {
        if (options.knowledgeForbidden)
          return route.fulfill({
            status: 403,
            json: {
              error: { code: "forbidden", message: "synthetic-private-detail" },
            },
          });
        const query = url.searchParams.get("query") ?? "";
        return route.fulfill({
          json: {
            results:
              !query || knowledge.title.includes(query) ? [knowledge] : [],
          },
        });
      }
      if (path === `/learning/resources/${knowledge.knowledge_item_id}`)
        return options.withdrawn
          ? route.fulfill({
              status: 404,
              json: {
                error: {
                  code: "not_found",
                  message: "synthetic-private-detail",
                },
              },
            })
          : route.fulfill({ json: knowledge });
      if (path === "/learning/categories")
        return route.fulfill({ json: [manual.category] });
      if (path === "/learning/questions")
        return route.fulfill({ json: questions });
      if (path === "/learning/progress")
        return route.fulfill({
          json: {
            answered_questions: attempts ? 1 : 0,
            total_answers: attempts,
            correct_answers: attempts ? 1 : 0,
            accuracy: attempts ? 1 : 0,
            latest_answered_at: attempts ? "2026-11-08T08:00:00Z" : null,
          },
        });
      if (path === "/learning/answers" || path === "/learning/wrong-answers")
        return route.fulfill({ json: [] });
      if (path === "/learning/public/prevention-card")
        return route.fulfill({
          json: {
            ...manual,
            id: "layout-card",
            resource_type: "prevention",
            title: "合成防走失知识卡",
          },
        });
      if (path.endsWith("/answers") && route.request().method() === "POST") {
        attempts++;
        expect(route.request().postDataJSON()).toEqual({
          answer_payload: { selected_option_id: "a" },
        });
        return route.fulfill({
          json: {
            question_id: questions[0].id,
            is_correct: true,
            score: 1,
            max_score: 1,
            explanation: "合成服务端解析：对照原始来源，不将建议等同于事实。",
            source: {
              resource_id: manual.id,
              title: manual.title,
              version: manual.version,
            },
          },
        });
      }
      if (path === "/knowledge-bases/learning-materials/chat")
        return route.fulfill({
          json: {
            certainty: "rule_based",
            answer: "合成资料原文拼接。",
            sources: [
              {
                knowledge_item_id: knowledge.knowledge_item_id,
                title: knowledge.title,
                version: 3,
                score: 1,
                images: [],
              },
            ],
            human_review_notice: "请核实原始资料。",
          },
        });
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
  return { unexpected, requests, attempts: () => attempts };
}

async function expectUsableLearningLayout(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const violations = await page
    .locator(".learning-center")
    .evaluateAll((roots) =>
      roots.flatMap((root) => {
        const controls = root.querySelectorAll<HTMLElement>(
          'button, a, summary, input:not([type="radio"]), select, textarea',
        );
        return Array.from(controls).flatMap((element) => {
          const rect = element.getBoundingClientRect();
          if (!rect.width || !rect.height) return [];
          const label =
            element.getAttribute("aria-label") ||
            element.textContent?.trim().slice(0, 40) ||
            element.tagName;
          const problems: string[] = [];
          if (rect.height < 43.5 || rect.width < 43.5)
            problems.push(
              `${label}: touch target ${rect.width}×${rect.height}`,
            );
          if (
            element.matches("input, select, textarea") &&
            parseFloat(getComputedStyle(element).fontSize) < 16
          )
            problems.push(`${label}: input font below 16px`);
          return problems;
        });
      }),
    );
  expect(violations).toEqual([]);
}

for (const width of [1440, 1024, 768, 390]) {
  test(`learning search, reader, practice and Q&A at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    const fixture = await mockLearning(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto("/learning", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { level: 1, name: "学习中心" }),
    ).toBeVisible();
    await expect(page.locator(".learning-resource-card")).toHaveCount(3);
    await expect(page.getByText("正在加载学习记录")).toHaveCount(0);
    await expectUsableLearningLayout(page);
    const columnBoxes = await page
      .locator(".learning-categories, .learning-main, .learning-summary")
      .evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            x: rect.x,
            y: rect.y,
            right: rect.right,
            bottom: rect.bottom,
          };
        }),
      );
    const [categories, main, summary] = columnBoxes;
    if (width >= 1280) {
      expect(categories.right).toBeLessThan(main.x);
      expect(main.right).toBeLessThan(summary.x);
      expect(Math.abs(main.y - summary.y)).toBeLessThan(2);
    } else if (width >= 768) {
      expect(categories.right).toBeLessThan(main.x);
      expect(summary.y).toBeGreaterThanOrEqual(main.bottom);
    } else {
      expect(main.y).toBeGreaterThanOrEqual(categories.bottom);
      expect(summary.y).toBeGreaterThanOrEqual(main.bottom);
      expect(Math.abs(main.x - summary.x)).toBeLessThan(2);
    }
    await page.screenshot({
      path: testInfo.outputPath(`learning-${width}.png`),
      fullPage: true,
    });
    // Keyboard focus is visible and the search retains an explicit label.
    await page.getByRole("textbox", { name: "搜索学习内容" }).focus();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "搜索", exact: true }),
    ).toBeFocused();
    await expect(
      page.getByRole("button", { name: "搜索", exact: true }),
    ).toHaveCSS("outline-style", "solid");
    await page.getByRole("textbox", { name: "搜索学习内容" }).fill("核验");
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await expect(page.locator(".learning-resource-card")).toHaveCount(2);
    await page.getByRole("button", { name: "典型案例", exact: true }).click();
    await expect(page.locator(".learning-resource-card")).toHaveCount(1);
    await page.getByRole("button", { name: "阅读案例" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: caseStudy.title }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "章节目录" }),
    ).toBeVisible();
    await page
      .getByRole("navigation", { name: "章节目录" })
      .getByRole("link", { name: "复盘" })
      .click();
    await expect(
      page.getByRole("heading", { name: "复盘", exact: true }),
    ).toBeInViewport();
    await expectUsableLearningLayout(page);
    await page.getByRole("button", { name: "返回学习列表" }).first().click();
    await expect(page.locator("#learning-list-title")).toBeFocused();
    await expect(
      page.getByRole("textbox", { name: "搜索学习内容" }),
    ).toHaveValue("核验");
    await page.getByRole("button", { name: "清除筛选", exact: true }).click();
    await page.getByRole("button", { name: "理论题库", exact: true }).click();
    await page.getByRole("button", { name: "开始练习" }).click();
    await expect(page.getByRole("button", { name: "提交答案" })).toBeDisabled();
    await page.getByRole("radio", { name: "查阅原始来源与适用范围" }).check();
    expect(fixture.attempts()).toBe(0);
    await page.getByRole("button", { name: "提交答案" }).click();
    await expect(
      page.getByRole("heading", { name: "回答正确。" }),
    ).toBeVisible();
    expect(fixture.attempts()).toBe(1);
    await expectUsableLearningLayout(page);
    await page.screenshot({
      path: testInfo.outputPath(`practice-${width}.png`),
      fullPage: true,
    });
    await page.getByRole("button", { name: /阅读关联资料/ }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: manual.title }),
    ).toBeVisible();
    await page.getByRole("button", { name: "返回练习" }).first().click();
    await expect(
      page.getByRole("heading", { name: "回答正确。" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /阅读关联资料/ }),
    ).toBeFocused();
    await page.getByRole("button", { name: "下一题" }).click();
    await expect(
      page.getByText(questions[1].prompt, { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "返回学习列表" }).click();
    await page.getByRole("button", { name: "展开问答" }).click();
    await page
      .getByRole("textbox", { name: "学习问题" })
      .fill("如何辨识资料来源？");
    await page.getByRole("button", { name: "基于资料问答" }).click();
    await expect(
      page.getByText("合成资料原文拼接。", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: `${knowledge.title} · v3` }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: knowledge.title }),
    ).toBeVisible();
    expect(fixture.requests).toContain(
      `/learning/resources/${knowledge.knowledge_item_id}`,
    );
    await expectUsableLearningLayout(page);
    await page.screenshot({
      path: testInfo.outputPath(`reader-${width}.png`),
      fullPage: true,
    });
    expect(fixture.unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("knowledge permission failure does not hide legacy manuals or expose raw errors", async ({
  page,
}) => {
  await mockLearning(page, { knowledgeForbidden: true });
  await page.goto("/learning", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: manual.title })).toBeVisible();
  await expect(
    page.getByText("知识库：当前账号无权访问这部分学习内容。"),
  ).toBeVisible();
  await expect(page.getByText("synthetic-private-detail")).toHaveCount(0);
});

test("withdrawn knowledge detail shows a return path without rendering stale body", async ({
  page,
}) => {
  await mockLearning(page, { withdrawn: true });
  await page.goto("/learning", { waitUntil: "domcontentloaded" });
  await page
    .locator(".learning-resource-card")
    .filter({ has: page.getByRole("heading", { name: knowledge.title }) })
    .getByRole("button", { name: "阅读资料" })
    .click();
  await expect(
    page.getByText("内容未发布、已下架或不再可访问。"),
  ).toBeVisible();
  await expect(
    page.getByText("学习资料不代替现场规范。", { exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "返回学习列表" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "学习中心" }),
  ).toBeVisible();
});
