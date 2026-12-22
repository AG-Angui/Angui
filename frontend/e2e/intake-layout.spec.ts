import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type {
  IntakeSession,
  IntakeDraft,
  IntakePhoto,
} from "../src/api/intake";

const fields = [
  "basic_information",
  "last_seen",
  "suspicious_motive",
  "police_report_status",
  "family_phone",
  "health_status",
  "behavior_habits",
  "frequent_locations",
  "belongings",
  "transport_ability",
  "follow_up_clues",
];
const png = readFileSync(
  new URL("../../assets/brand/angui-mark-128.png", import.meta.url),
);
function session(index = 0): IntakeSession {
  return {
    id: "synthetic-intake",
    question_set_version: 3,
    status: index >= fields.length ? "ready_for_confirmation" : "collecting",
    phase: index >= 5 ? "phase_two" : "phase_one",
    completed_phase_one_fields: fields.slice(0, Math.min(index, 5)),
    missing_phase_one_fields: fields.slice(Math.min(index, 5), 5),
    phase_transition_ready: index >= 5,
    missing_fields: fields.slice(index),
    next_question:
      index < fields.length
        ? {
            field: fields[index],
            prompt: `请填写合成验收问题：${fields[index]}`,
            required: index < 5,
          }
        : null,
    guidance_mode: "rule_based",
    ai_initial_review_status: "not_started",
    privacy_notice: "合成验收，仅用于测试。",
  };
}
const draft: IntakeDraft = {
  id: "synthetic-draft",
  status: "draft",
  source_scope: "family_provided",
  generated_at: "2026-11-08T08:00:00Z",
  requires_human_confirmation: true,
  profile: {
    physical_description: "合成外观描述",
    clothing_description: "合成衣着",
    health_notes: null,
    mobility_notes: null,
    transportation_ability: null,
    frequent_locations: null,
    last_seen_information: "合成地点甲",
    behavior_habits: null,
    suspicious_motive: null,
  },
  field_metadata: [],
  missing_fields: [],
  assessments: [],
  confirmation_blocked_reasons: [],
  direction_hypotheses: [],
  provider_model: null,
  template_version: "synthetic",
  degradation_status: "rule_based_fallback",
  version: 1,
};
async function setup(
  page: Page,
  options: {
    ready?: boolean;
    answerFailure?: boolean;
    photoFailure?: boolean;
    resume?: boolean;
  } = {},
) {
  let index = options.ready ? fields.length : 0;
  let answerFailure = options.answerFailure ?? false;
  let photoFailure = options.photoFailure ?? false;
  let photos: IntakePhoto[] = [];
  const writes: Array<{ path: string; body: unknown }> = [];
  const unexpected: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !/responded with a status of (4|5)\d\d/.test(message.text())
    )
      errors.push(message.text());
  });
  await page.addInitScript(
    ({ ready, resume }) => {
      sessionStorage.setItem("angui.session.token", "synthetic-intake-token");
      if (ready && !resume)
        sessionStorage.setItem(
          "angui:intake-tab-draft:synthetic-family-intake",
          JSON.stringify({
            session: {
              id: "synthetic-intake",
              question_set_version: 3,
              status: "ready_for_confirmation",
              phase: "phase_two",
              completed_phase_one_fields: [
                "basic_information",
                "last_seen",
                "suspicious_motive",
                "police_report_status",
                "family_phone",
              ],
              missing_phase_one_fields: [],
              phase_transition_ready: true,
              missing_fields: [],
              next_question: null,
              guidance_mode: "rule_based",
              ai_initial_review_status: "not_started",
              privacy_notice: "合成测试",
            },
            answer: "",
            basicInformation: {
              name: "合成求助对象",
              age: "",
              gender: "",
              height: "168",
              appearance: "合成外观",
            },
          }),
        );
    },
    { ready: options.ready, resume: options.resume },
  );
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(/^\/api/, "");
      const method = request.method();
      if (path === "/auth/me")
        return route.fulfill({
          json: {
            id: "synthetic-family-intake",
            email: "intake@example.invalid",
            display_name: "合成填写验收账号",
            account_type: "member",
            global_capabilities: [],
            team_name: null,
            avatar_reference: null,
            preferences: { locale: "zh-CN", reduced_motion: false },
          },
        });
      if (path === "/health")
        return route.fulfill({ json: { status: "ok", service: "synthetic" } });
      if (method !== "GET")
        writes.push({
          path,
          body: request.headers()["content-type"]?.includes("application/json")
            ? request.postDataJSON()
            : "synthetic multipart",
        });
      if (path === "/intake-sessions" && method === "POST")
        return route.fulfill({ json: session(index) });
      if (path === "/intake-sessions/synthetic-intake" && method === "GET")
        return route.fulfill({
          json: {
            ...session(index),
            initial_answers: {
              basic_information:
                "姓名或称呼：合成远程对象\n身高：168 厘米\n外观特征：合成外观",
            },
          },
        });
      if (path.endsWith("/answers") && method === "POST") {
        if (answerFailure) {
          answerFailure = false;
          return route.fulfill({
            status: 503,
            json: {
              error: {
                code: "unavailable",
                message: "当前回答暂时无法保存，请重试。",
              },
            },
          });
        }
        const body = request.postDataJSON();
        if (!body.replace) index += 1;
        const { id, ...next } = session(index);
        return route.fulfill({
          json: {
            ...next,
            session_id: id,
            raw_answer: body.answer,
            candidate_fields: [],
            assessments: [],
          },
        });
      }
      if (path.endsWith("/ai-follow-up"))
        return route.fulfill({
          json: {
            question: null,
            degradation_status: "rule_based_fallback",
            generated_at: "2026-11-08T08:00:00Z",
          },
        });
      if (path.endsWith("/photos") && method === "GET")
        return route.fulfill({ json: photos });
      if (path.endsWith("/photos") && method === "POST") {
        if (photoFailure) {
          photoFailure = false;
          return route.fulfill({
            status: 503,
            json: { error: { code: "unavailable", message: "合成上传失败" } },
          });
        }
        const photo: IntakePhoto = {
          id: `photo-${photos.length}`,
          original_filename: "synthetic.png",
          content_type: "image/png",
          byte_size: png.length,
          created_at: "2026-11-08T08:00:00Z",
          is_primary: photos.length === 0,
        };
        photos.push(photo);
        return route.fulfill({ json: photo });
      }
      if (/\/photos\/photo-\d+$/.test(path) && method === "GET")
        return route.fulfill({ contentType: "image/png", body: png });
      if (/\/photos\/photo-\d+$/.test(path) && method === "DELETE") {
        photos = photos.filter((photo) => !path.endsWith(photo.id));
        return route.fulfill({ status: 204 });
      }
      if (path.endsWith("/profile-draft"))
        return route.fulfill({ json: draft });
      if (path.endsWith("/profile-draft/versions"))
        return route.fulfill({ json: { items: [] } });
      if (path.endsWith("/answer-revisions"))
        return route.fulfill({ json: [] });
      if (path.endsWith("/ai-initial-review") && method === "POST")
        return route.fulfill({
          contentType: "text/event-stream",
          body: `event: completed\ndata: ${JSON.stringify({ session_id: "synthetic-intake", status: "awaiting_family_review", degradation_status: "rule_based_fallback", issues: [], blocking_assessments: [], generated_at: "2026-11-08T08:00:00Z", requires_family_acknowledgement: true, ready_for_second_confirmation: false })}\n\n`,
        });
      if (path.endsWith("/ai-initial-review/acknowledge"))
        return route.fulfill({
          json: {
            session_id: "synthetic-intake",
            status: "ready_for_second_confirmation",
            degradation_status: "rule_based_fallback",
            issues: [],
            blocking_assessments: [],
            generated_at: "2026-11-08T08:00:00Z",
            requires_family_acknowledgement: false,
            ready_for_second_confirmation: true,
          },
        });
      unexpected.push(`${method} ${path}`);
      return route.fulfill({
        status: 404,
        json: { error: { code: "not_found", message: "合成未配置路径" } },
      });
    },
  );
  return { writes, unexpected, errors };
}
async function begin(page: Page) {
  await page.goto("/family/intake");
  await page.getByRole("button", { name: "开始问询", exact: true }).click();
  await expect(page.locator("#intake-question-title")).toHaveText("基本信息");
}
async function fillBasic(page: Page, long = false) {
  await page
    .getByRole("textbox", { name: "姓名或称呼", exact: true })
    .fill(long ? "合成很长的中文称呼用于测试换行".repeat(5) : "合成求助对象");
  await page
    .getByRole("spinbutton", { name: "身高（厘米）", exact: true })
    .fill("168");
  await page
    .getByRole("textbox", { name: "便于识别的外观特征", exact: true })
    .fill(
      long
        ? "合成长文本用于测试不裁切中文描述及连续字符abcdefghijk".repeat(8)
        : "合成外观描述",
    );
}
async function checkGeometry(page: Page) {
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > innerWidth
      ? [...document.querySelectorAll(".family-intake *")]
          .filter(
            (el) =>
              el.getBoundingClientRect().right > innerWidth + 1 &&
              getComputedStyle(el).position !== "absolute",
          )
          .slice(0, 20)
          .map((el) => ({
            tag: el.tagName,
            cls: el.className,
            width: el.getBoundingClientRect().width,
          }))
      : [],
  );
  expect(overflow).toEqual([]);
  const bad = await page
    .locator(
      ".family-intake button:visible, .family-intake summary:visible, .family-intake select:visible, .family-intake input:not([type=checkbox]):not([type=file]):visible",
    )
    .evaluateAll((elements) =>
      elements
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width < 43.5 || r.height < 43.5;
        })
        .map((el) => el.outerHTML.slice(0, 100)),
    );
  expect(bad).toEqual([]);
}
for (const width of [1440, 1200, 1024, 768, 390, 375, 320]) {
  test(`intake columns, live preview and fixed actions at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = await setup(page);
    await begin(page);
    await fillBasic(page, true);
    const layout = page.locator(".intake-workspace");
    const nav = page.getByRole("navigation", { name: "建案步骤" });
    const preview = page.locator(".intake-preview-column");
    const columns = await layout.evaluate((el) =>
      getComputedStyle(el)
        .gridTemplateColumns.split(" ")
        .map(Number.parseFloat),
    );
    expect(columns.length).toBe(width >= 1200 ? 3 : width >= 768 ? 2 : 1);
    if (width >= 768)
      await expect(nav.locator("[aria-current=step]")).toContainText(
        "基本信息与照片",
      );
    else await expect(nav).toBeHidden();
    if (width >= 1200) {
      await expect(preview).toBeVisible();
      expect(columns[0]).toBeGreaterThanOrEqual(200);
      expect(columns[2]).toBeGreaterThanOrEqual(280);
      if (width === 1440) expect(columns[1]).toBeGreaterThanOrEqual(460);
      await expect(preview).toContainText("合成很长的中文称呼");
    } else {
      await expect(preview).toBeHidden();
      await page.locator(".intake-mobile-summary summary").click();
      await expect(page.locator(".intake-mobile-summary")).toContainText(
        "合成很长的中文称呼",
      );
    }
    const footer = page.locator(".intake-action-bar");
    await expect(footer).toBeInViewport({ ratio: 1 });
    const next = footer.getByRole("button", {
      name: "保存并继续",
      exact: true,
    });
    await next.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(next).toBeFocused();
    expect(await next.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe(
      "solid",
    );
    await checkGeometry(page);
    await expect(page.getByRole("main")).toHaveCount(1);
    if (width === 1440 || width === 390)
      await page.screenshot({
        path: testInfo.outputPath(`intake-${width}.png`),
        fullPage: true,
      });
    expect(fixture.unexpected).toEqual([]);
    expect(fixture.errors).toEqual([]);
  });
}

test("field errors remain local, saves retry, and previous step preserves current input", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = await setup(page, { answerFailure: true });
  await begin(page);
  await page.getByRole("button", { name: "保存并继续", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(3);
  expect(
    fixture.writes.filter((write) => write.path.endsWith("/answers")),
  ).toHaveLength(0);
  await fillBasic(page);
  await page.getByRole("button", { name: "保存并继续", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("服务暂时不可用");
  await expect(
    page.getByRole("textbox", { name: "姓名或称呼", exact: true }),
  ).toHaveValue("合成求助对象");
  await page.getByRole("button", { name: "保存并继续", exact: true }).click();
  await expect(page.locator("#intake-question-title")).toHaveText(
    "最后出现情况",
  );
  await page
    .locator("#intake-current-question textarea")
    .fill("合成最后出现信息，未提交");
  await page.getByRole("button", { name: "上一步", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "姓名或称呼", exact: true }),
  ).toHaveValue("合成求助对象");
  await page
    .getByRole("button", { name: "返回补充线索（不保存）", exact: true })
    .click();
  await expect(page.locator("#intake-current-question textarea")).toHaveValue(
    "合成最后出现信息，未提交",
  );
  await page.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(page.locator(".intake-action-bar")).toContainText(
    "未提交回答尚未同步服务器",
  );
  await page.reload();
  await expect(page.locator("#intake-current-question textarea")).toHaveValue(
    "合成最后出现信息，未提交",
  );
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("photo upload retries next to the photo and thumbnail strip scrolls independently", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = await setup(page, { photoFailure: true });
  await begin(page);
  const upload = page.getByLabel("上传走失者照片", { exact: true });
  await upload.setInputFiles({
    name: "synthetic.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(
    page.locator(".intake-photo-section [role=alert]"),
  ).toContainText("尚未保存");
  await page.getByRole("button", { name: "重试上传", exact: true }).click();
  await expect(page.locator(".intake-photo-list img")).toHaveCount(1);
  for (let i = 0; i < 3; i++) {
    await upload.setInputFiles({
      name: "synthetic.png",
      mimeType: "image/png",
      buffer: png,
    });
    await expect(page.locator(".intake-photo-list img")).toHaveCount(i + 2);
  }
  await expect(upload).toBeDisabled();
  expect(
    await page
      .locator(".intake-photo-list")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
  ).toBe(true);
  await checkGeometry(page);
  await page.screenshot({
    path: testInfo.outputPath("intake-photo-strip-390.png"),
    fullPage: true,
  });
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("confirmation keeps all safeguards and uses a single fixed primary action", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = await setup(page, { ready: true });
  await page.goto("/family/intake");
  await expect(
    page.getByRole("heading", { name: "确认后写入案件的资料" }),
  ).toBeVisible();
  await expect(page.locator(".intake-final-portrait")).toContainText(
    "合成求助对象",
  );
  await page
    .getByRole("button", { name: "首次确认并进行 AI 初步审核", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "确认初审标注", exact: true }),
  ).toBeVisible();
  expect(fixture.writes.some((write) => write.path.endsWith("/confirm"))).toBe(
    false,
  );
  await page.getByRole("button", { name: "确认初审标注", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "确认并提交求助", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  expect(fixture.writes.some((write) => write.path.endsWith("/confirm"))).toBe(
    false,
  );
  await checkGeometry(page);
  await page.screenshot({
    path: testInfo.outputPath("intake-confirm-390.png"),
    fullPage: true,
  });
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("remote resume hydrates real basic answers rather than placeholder preview", async ({
  page,
}) => {
  const fixture = await setup(page, { ready: true, resume: true });
  await page.goto("/family/intake?session_id=synthetic-intake");
  await expect(
    page.getByRole("textbox", { name: "姓名或称呼", exact: true }),
  ).toHaveValue("合成远程对象");
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("reduced mobile viewport retains an accessible next action (keyboard geometry simulation)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await setup(page);
  await begin(page);
  await fillBasic(page);
  await page
    .getByRole("textbox", { name: "便于识别的外观特征", exact: true })
    .focus();
  await page.setViewportSize({ width: 390, height: 460 });
  await expect(
    page.getByRole("button", { name: "保存并继续", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "保存并继续", exact: true }).click();
  await expect(page.locator("#intake-question-title")).toHaveText(
    "最后出现情况",
  );
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});
