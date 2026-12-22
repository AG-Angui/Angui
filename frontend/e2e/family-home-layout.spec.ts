import { expect, test, type Page } from "@playwright/test";
import type {
  CaseDetail,
  CaseListItem,
  CasePublicProgress,
} from "../src/api/cases";
import type { IntakeSession } from "../src/api/intake";
import type { UserProfile } from "../src/api/auth";
import { networkChangedError, openAppPage } from "./helpers";

const familyUser: UserProfile = {
  id: "synthetic-family-home-user",
  email: "family-home@example.invalid",
  display_name: "合成家属首页验收账号",
  account_type: "member",
  global_capabilities: [],
  team_name: null,
  avatar_reference: null,
  preferences: { locale: "zh-CN", reduced_motion: false },
};

const activeCase: CaseListItem = {
  id: "synthetic-family-case-active",
  case_code: "AG-TEST-001",
  status: "active",
  access_role: "family",
  display_name: "合成老人姓名以及用于检验中文长内容换行的显示名称".repeat(3),
  last_seen_at: "2026-11-08T08:15:00Z",
  last_seen_location:
    "合成地点描述，用于验证卡片中的长中文最后出现信息能够自然换行而不会被裁切".repeat(
      3,
    ),
  created_at: "2026-11-08T08:15:00Z",
  updated_at: "2026-11-08T08:15:00Z",
};

const familyDetail: CaseDetail = {
  id: activeCase.id,
  case_code: activeCase.case_code,
  status: activeCase.status,
  access_role: "family",
  elder_profile: {
    id: "synthetic-elder-profile",
    display_name: "合成求助对象",
    age: null,
    gender: null,
    physical_description: null,
    clothing_description: null,
    health_notes: null,
    last_seen_at: activeCase.last_seen_at,
    last_seen_location: "合成地点甲",
    mobility_notes: null,
    transportation_ability: null,
    frequent_locations: null,
    behavior_habits: null,
    suspicious_motive: null,
  },
  clues: [],
  places: [],
  attachments: [],
  created_at: activeCase.created_at,
  updated_at: activeCase.updated_at,
};

const historicalCase: CaseListItem = {
  id: "synthetic-family-case-history",
  case_code: "AG-TEST-002",
  status: "resolved",
  access_role: "family",
  display_name: "合成历史求助记录",
  last_seen_at: "2026-11-07T08:15:00Z",
  last_seen_location: "合成历史地点",
  created_at: "2026-11-07T08:15:00Z",
  updated_at: "2026-11-07T08:15:00Z",
};

const internalCase: CaseListItem = {
  ...activeCase,
  id: "synthetic-internal-only-case",
  case_code: "AG-PRIVATE-999",
  access_role: "commander",
  display_name: "不得在家属端显示的合成内部案件",
};

function intakeSession(
  id: string,
  status: IntakeSession["status"],
): IntakeSession {
  return {
    id,
    question_set_version: 3,
    status,
    missing_fields: ["最后出现时间"],
    phase: "phase_one",
    completed_phase_one_fields: [],
    missing_phase_one_fields: ["last_seen_at"],
    phase_transition_ready: false,
    next_question: {
      field: "last_seen_at",
      prompt: "最后出现时间是什么时候？",
      required: true,
    },
    guidance_mode: "rule_based",
    ai_initial_review_status: "not_started",
    privacy_notice: "synthetic fixture",
  };
}

const publicProgress: CasePublicProgress = {
  case_id: activeCase.id,
  status: "active",
  publication_status: "reviewed_public",
  generated_at: "2026-11-08T09:00:00Z",
  confirmed_progress: [
    {
      clue_id: "synthetic-public-old",
      progress_type: "confirmed_update",
      review_status: "confirmed",
      updated_at: "2026-11-08T08:30:00Z",
    },
    {
      clue_id: "synthetic-public-latest",
      progress_type: "confirmed_update",
      review_status: "confirmed",
      updated_at: "2026-11-08T08:55:00Z",
    },
  ],
  requested_family_information: [],
  safety_and_contact_reminders: [],
};

interface MockOptions {
  cases?: CaseListItem[];
  sessions?: IntakeSession[];
  casesStatus?: number;
  sessionsStatus?: number;
  progressStatus?: number;
}

async function mockFamilyHome(page: Page, options: MockOptions = {}) {
  let casesStatus = options.casesStatus ?? 200;
  let sessionsStatus = options.sessionsStatus ?? 200;
  const cases = options.cases ?? [activeCase, historicalCase, internalCase];
  const sessions = options.sessions ?? [];
  const requested: string[] = [];
  const unexpected: string[] = [];
  const caseQuery: string[] = [];
  const progressRequested: string[] = [];
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "angui.session.token",
      "synthetic-family-home-token",
    ),
  );
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace(/^\/api/, "");
      requested.push(`${request.method()} ${path}${url.search}`);
      if (path === "/auth/me") return route.fulfill({ json: familyUser });
      if (path === "/health")
        return route.fulfill({
          json: {
            status: "ok",
            service: "synthetic-family-home",
            version: "fixture",
          },
        });
      if (path === "/cases" && request.method() === "GET") {
        caseQuery.push(url.search);
        if (casesStatus !== 200)
          return route.fulfill({
            status: casesStatus,
            json: {
              error: {
                code: "unavailable",
                message: "synthetic-private-detail",
              },
            },
          });
        return route.fulfill({ json: cases });
      }
      if (path === "/intake-sessions" && request.method() === "GET") {
        if (sessionsStatus !== 200)
          return route.fulfill({
            status: sessionsStatus,
            json: {
              error: {
                code: "unavailable",
                message: "synthetic-private-detail",
              },
            },
          });
        return route.fulfill({ json: sessions });
      }
      if (path === `/cases/${activeCase.id}` && request.method() === "GET") {
        return route.fulfill({ json: familyDetail });
      }
      if (
        path === `/cases/${activeCase.id}/locations` &&
        request.method() === "GET"
      )
        return route.fulfill({ json: [] });
      if (
        path === `/cases/${activeCase.id}/resource-configuration` &&
        request.method() === "GET"
      ) {
        return route.fulfill({
          json: {
            attachment_max_image_bytes: 5 * 1024 * 1024,
            attachment_max_per_case: 10,
            case_place_types: ["frequent"],
          },
        });
      }
      const progressMatch = path.match(/^\/cases\/([^/]+)\/public-progress$/);
      if (progressMatch && request.method() === "GET") {
        progressRequested.push(progressMatch[1]);
        if (progressMatch[1] === historicalCase.id) {
          return route.fulfill({
            json: {
              ...publicProgress,
              case_id: historicalCase.id,
              status: historicalCase.status,
              confirmed_progress: [],
            },
          });
        }
        if (
          progressMatch[1] !== activeCase.id ||
          (options.progressStatus && options.progressStatus !== 200)
        ) {
          return route.fulfill({
            status: options.progressStatus ?? 404,
            json: {
              error: { code: "not_found", message: "synthetic-private-detail" },
            },
          });
        }
        return route.fulfill({ json: publicProgress });
      }
      unexpected.push(`${request.method()} ${path}`);
      return route.fulfill({
        status: 404,
        json: {
          error: { code: "not_found", message: "synthetic-unconfigured" },
        },
      });
    },
  );
  return {
    requested,
    unexpected,
    caseQuery,
    progressRequested,
    recover: () => {
      casesStatus = 200;
      sessionsStatus = 200;
    },
  };
}

async function openFamilyHome(page: Page) {
  const errors: Array<{ message: string; url?: string }> = [];
  page.on("pageerror", (error) => errors.push({ message: error.message }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    // A mock HTTP failure is expected in the explicit recoverable-error test.
    if (/responded with a status of (4|5)\d\d/.test(message.text())) return;
    errors.push({ message: message.text(), url: message.location().url });
  });

  await openAppPage(page, "/family", (interruptedAssets) => {
    const remainingErrors = errors.filter(
      ({ message, url }) =>
        !(
          message.endsWith(networkChangedError) &&
          url &&
          interruptedAssets.has(url)
        ),
    );
    errors.splice(0, errors.length, ...remainingErrors);
  });
  return errors;
}

async function assertNoOverflowAndUsableTargets(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const undersized = await page
    .locator(
      ".family-home a:visible, .family-home button:visible, .family-home summary:visible",
    )
    .evaluateAll((elements) =>
      elements
        .filter((element) => {
          const bounds = element.getBoundingClientRect();
          return (
            bounds.width > 0 &&
            bounds.height > 0 &&
            (bounds.width < 43.5 || bounds.height < 43.5)
          );
        })
        .map((element) => element.outerHTML.slice(0, 140)),
    );
  expect(undersized).toEqual([]);
}

for (const width of [1440, 1200, 1024, 768, 390, 375, 320]) {
  test(`family homepage compact card and keyboard action at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: width >= 768 ? 900 : 844 });
    const fixture = await mockFamilyHome(page, {
      cases: [
        {
          ...activeCase,
          display_name: "合成求助对象",
          last_seen_location: "合成地点甲",
        },
      ],
    });
    const errors = await openFamilyHome(page);
    const start = page.locator(".family-start-link");
    await expect(start).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".family-case-card time")).toBeVisible();
    const bounds = (await page.locator(".family-case-card").boundingBox())!;
    expect(bounds.height).toBeLessThanOrEqual(width === 320 ? 320 : 280);
    testInfo.annotations.push({
      type: "compact-card-height",
      description: `${Math.round(bounds.height)}px`,
    });
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "跳转到工作区内容" }),
    ).toBeFocused();
    let reachedStart = false;
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      reachedStart = await start.evaluate(
        (element) => element === document.activeElement,
      );
      if (reachedStart) break;
    }
    expect(reachedStart).toBe(true);
    expect(
      await start.evaluate((element) => getComputedStyle(element).outlineStyle),
    ).toBe("solid");
    await assertNoOverflowAndUsableTargets(page);
    if (width === 1440 || width === 390)
      await page.screenshot({
        path: testInfo.outputPath(`family-home-compact-${width}.png`),
        fullPage: true,
      });
    expect(fixture.unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`family homepage layout and privacy at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: width >= 768 ? 900 : 844 });
    const fixture = await mockFamilyHome(page);
    const internalRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("synthetic-internal-only-case"))
        internalRequests.push(request.url());
    });

    const errors = await openFamilyHome(page);
    const home = page.locator(".family-home");
    await expect(home).toBeVisible();
    await expect(page.locator("main")).toHaveCount(1);
    await expect(
      home.getByRole("heading", { level: 1, name: "老人走失了？" }),
    ).toBeVisible();
    await expect(home.locator(".family-start-link")).toHaveText(
      /开始求助|继续填写草稿/,
    );
    await expect(home.locator(".family-start-link")).toBeInViewport();
    await expect(page.getByRole("region", { name: "案件列表" })).toBeVisible();
    await expect(home.locator("#family-help")).toBeVisible();
    await expect(home.locator(".family-tools")).toBeVisible();
    await expect(home.getByText("不得在家属端显示的合成内部案件")).toHaveCount(
      0,
    );

    const gridColumns = await home
      .locator(".family-home-grid")
      .evaluate(
        (element) =>
          getComputedStyle(element).gridTemplateColumns.split(" ").length,
      );
    expect(gridColumns).toBe(width >= 1200 ? 2 : 1);
    const cards = home.locator(".family-case-card");
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText(activeCase.display_name);
    await expect(cards.first()).toContainText(activeCase.case_code);
    await expect(cards.first()).toContainText("正在跟进");
    await expect(cards.first()).toContainText(activeCase.last_seen_location!);
    await expect(cards.first().locator("time")).toHaveAttribute(
      "datetime",
      "2026-11-08T08:55:00Z",
    );
    await expect(cards.first().locator("time")).toHaveText(
      /\d+\/\d+\s+\d{2}:\d{2}/,
    );
    await expect(cards.first()).not.toContainText("2026-11-08T08:30:00Z");
    await expect(cards.first()).not.toContainText("synthetic-public-latest");
    await expect(
      cards.first().getByRole("link", { name: "查看公开进展" }),
    ).toHaveAttribute("href", `/family/cases/${activeCase.id}`);
    await expect(
      cards.first().getByRole("link", { name: "补充线索" }),
    ).toHaveAttribute("href", `/family/cases/${activeCase.id}?section=clue`);
    const cardBounds = (await cards.first().boundingBox())!;
    // Stress fixtures may grow vertically; never truncate family-provided content.
    expect(cardBounds.height).toBeGreaterThanOrEqual(180);
    testInfo.annotations.push({
      type: "long-content-card-height",
      description: `${Math.round(cardBounds.height)}px`,
    });
    expect(fixture.progressRequested).not.toContain(historicalCase.id);

    const history = home.locator(".family-history summary");
    await expect(history).toBeVisible();
    await history.click();
    await expect(home.locator(".family-case-card")).toHaveCount(2);
    await expect(home.getByText("合成历史求助记录")).toBeVisible();
    for (const text of [
      activeCase.display_name,
      activeCase.last_seen_location!,
    ]) {
      const clipped = await cards
        .filter({ hasText: text })
        .first()
        .evaluate((element) => {
          const descendants = [
            element,
            ...Array.from(element.querySelectorAll("*")),
          ];
          return descendants.filter((node) => {
            const style = getComputedStyle(node);
            const box = node.getBoundingClientRect();
            return (
              box.width > 0 &&
              (style.overflow === "hidden" || style.overflowX === "hidden") &&
              node.scrollWidth > node.clientWidth + 1
            );
          }).length;
        });
      expect(clipped).toBe(0);
    }

    await assertNoOverflowAndUsableTargets(page);
    if (width === 1440 || width === 390)
      await page.screenshot({
        path: testInfo.outputPath(`family-home-${width}.png`),
        fullPage: true,
      });
    // The Vite development root uses StrictMode, which may replay mount effects.
    expect(fixture.caseQuery.length).toBeGreaterThan(0);
    expect(fixture.caseQuery.every((query) => query === "")).toBe(true);
    expect(fixture.progressRequested).toContain(activeCase.id);
    await expect
      .poll(() => fixture.progressRequested)
      .toContain(historicalCase.id);
    expect(
      fixture.requested.some((request) =>
        request.includes("/cases?access_role=family"),
      ),
    ).toBe(false);
    expect(fixture.unexpected).toEqual([]);
    expect(internalRequests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`homepage clue shortcut opens the existing form without submitting at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = await mockFamilyHome(page, {
      cases: [
        {
          ...activeCase,
          display_name: "合成求助对象",
          last_seen_location: "合成地点甲",
        },
      ],
    });
    const errors = await openFamilyHome(page);
    await page
      .locator(".family-case-card")
      .getByRole("link", { name: "补充线索" })
      .click();
    await expect(page).toHaveURL(`/family/cases/${activeCase.id}?section=clue`);
    const input = page.getByRole("textbox", { name: "新线索内容" });
    await expect(input).toBeFocused();
    await expect(input).toBeInViewport();
    await expect(input).toHaveValue("");
    expect(
      fixture.requested.some((request) => request.startsWith("POST ")),
    ).toBe(false);
    expect(fixture.unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("start link resumes the latest draft and shortcuts target homepage sections", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockFamilyHome(page, {
    cases: [],
    sessions: [intakeSession("synthetic-draft-session", "collecting")],
  });
  await openFamilyHome(page);
  const start = page.locator(".family-start-link");
  await expect(start).toHaveText(/继续填写草稿/);
  await expect(start).toHaveAttribute(
    "href",
    "/family/intake?session_id=synthetic-draft-session",
  );
  await expect(
    page.locator(".family-tools a[href='#family-cases']"),
  ).toBeVisible();
  await expect(
    page.locator(".family-tools a[href='#family-help']"),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "案件列表" })).toHaveAttribute(
    "id",
    "family-cases",
  );
  expect(fixture.unexpected).toEqual([]);
});

test("empty list and recoverable cases failure retain a useful primary action", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockFamilyHome(page, {
    cases: [],
    casesStatus: 503,
    sessions: [],
  });
  const errors = await openFamilyHome(page);
  await expect(page.getByRole("alert")).toContainText("暂时无法读取案件");
  await expect(page.getByRole("button", { name: "重试案件" })).toBeVisible();
  await expect(page.locator(".family-start-link")).toHaveAttribute(
    "href",
    "/family/intake",
  );
  await expect(page.getByText("synthetic-private-detail")).toHaveCount(0);
  fixture.recover();
  await page.getByRole("button", { name: "重试案件" }).click();
  await expect(
    page.getByText("还没有求助记录", { exact: false }),
  ).toBeVisible();
  await expect(page.locator(".family-start-link")).toBeInViewport();
  await assertNoOverflowAndUsableTargets(page);
  expect(fixture.unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test("progress read failure falls back without leaking private response details", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockFamilyHome(page, { progressStatus: 403 });
  const errors = await openFamilyHome(page);
  const card = page.locator(".family-case-card").first();
  await expect(card).toBeVisible();
  await expect(card.getByRole("link", { name: "查看公开进展" })).toBeVisible();
  await expect(card).not.toContainText("synthetic-private-detail");
  await expect(page.getByText("synthetic-private-detail")).toHaveCount(0);
  expect(fixture.unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
