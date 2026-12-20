import { expect, test, type Page } from "@playwright/test";
import { openAppPage } from "./helpers";
import {
  accounts,
  apiGet,
  apiPatch,
  apiPost,
  createCaseFixture,
  tokenFor,
  uniqueTestSuffix,
} from "./support";

async function useAccount(page: Page, token: string, path: string) {
  // Use a same-origin document without the React app so the previous account's
  // in-flight auth request cannot clear the next account's token on navigation.
  await page.goto("/api/health", { waitUntil: "domcontentloaded" });
  await page.evaluate((sessionToken) => {
    sessionStorage.clear();
    sessionStorage.setItem("angui.session.token", sessionToken);
  }, token);
  await openAppPage(page, path);
}

test("a family clue moves through commander review and returns as confirmed progress", async ({
  page,
  request,
}, testInfo) => {
  const suffix = uniqueTestSuffix(testInfo);
  const fixture = await createCaseFixture(request, `collaboration-${suffix}`);
  const familyToken = await tokenFor(request, accounts.family);
  const clueContent = `Browser clue ${suffix}: north gate observation.`;

  const familyCaseCard = page
    .getByRole("region", { name: "案件列表" })
    .getByRole("article", {
      name: `求助记录：${fixture.displayName}`,
      exact: true,
    });
  const familyCaseLink = familyCaseCard.getByRole("link", {
    name: "查看公开进展",
  });
  await useAccount(page, familyToken, "/family");
  await expect(familyCaseLink).toHaveAttribute(
    "href",
    `/family/cases/${fixture.caseId}`,
  );
  await familyCaseLink.click();
  await page.getByRole("button", { name: /提交一条新线索/ }).click();
  await page.getByLabel("新线索内容").fill(clueContent);
  await page.getByRole("button", { name: "提交线索" }).click();
  await expect(page.getByLabel("新线索内容")).toHaveValue("");

  const familyClues = (await apiGet(
    request,
    familyToken,
    `/api/cases/${fixture.caseId}/clues`,
  )) as { items: Array<{ id: string; content: string; status: string }> };
  const submitted = familyClues.items.find(
    (item) => item.content === clueContent,
  );
  expect(submitted).toBeDefined();
  expect(submitted?.status).toBe("pending_review");

  const commanderToken = await tokenFor(request, accounts.commander);
  await apiPatch(
    request,
    commanderToken,
    `/api/clues/${submitted!.id}/review`,
    {
      status: "confirmed",
      reason: "The E2E commander verified this browser submission.",
    },
  );

  await useAccount(page, commanderToken, `/command/cases/${fixture.caseId}`);
  await expect(
    page.getByRole("heading", { name: fixture.displayName }),
  ).toBeVisible({ timeout: 15_000 });

  await useAccount(page, familyToken, "/family");
  await familyCaseLink.click();
  await expect(page.getByRole("heading", { name: "公开进展" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "已审核的进展更新", exact: true }),
  ).toBeVisible();
});

test("a commander creates a collaboration space through the browser and its activity remains case-restricted", async ({
  page,
  request,
}, testInfo) => {
  const suffix = uniqueTestSuffix(testInfo);
  const fixture = await createCaseFixture(request, `space-${suffix}`);
  const commanderToken = await tokenFor(request, accounts.commander);
  const volunteerToken = await tokenFor(request, accounts.volunteer);
  const familyToken = await tokenFor(request, accounts.family);
  const spaceName = `East search ${suffix}`;

  await useAccount(page, commanderToken, `/command/cases/${fixture.caseId}`);
  await page.getByRole("button", { name: "案件资料", exact: true }).click();
  const collaborationSpaces = page.getByRole("region", {
    name: "协作空间",
    exact: true,
  });
  await collaborationSpaces.getByLabel("协作空间名称").fill(spaceName);
  await collaborationSpaces.getByRole("button", { name: "创建空间" }).click();

  const commanderSpaceRow = collaborationSpaces
    .locator("li")
    .filter({ hasText: spaceName });
  await expect(
    commanderSpaceRow.getByRole("button", { name: "开始位置共享" }),
  ).toBeVisible();
  await commanderSpaceRow.getByRole("button", { name: "开始位置共享" }).click();
  await expect(
    commanderSpaceRow.getByRole("button", { name: "停止位置共享" }),
  ).toBeVisible();
  await commanderSpaceRow.getByRole("button", { name: "停止位置共享" }).click();
  await expect(
    commanderSpaceRow.getByRole("button", { name: "开始位置共享" }),
  ).toBeVisible();

  const commanderSpaces = (await apiGet(
    request,
    commanderToken,
    `/api/cases/${fixture.caseId}/collaboration-spaces`,
  )) as Array<{ id: string; name: string; status: string }>;
  const space = commanderSpaces.find(
    (candidate) => candidate.name === spaceName,
  );
  expect(space).toBeDefined();
  expect(space?.status).toBe("active");

  const commanderSnapshot = (await apiGet(
    request,
    commanderToken,
    `/api/collaboration-spaces/${space!.id}/snapshot`,
  )) as {
    members: Array<{ display_name: string; role: string; status: string }>;
  };
  expect(commanderSnapshot.members).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ role: "commander", status: "active" }),
    ]),
  );
  expect(
    commanderSnapshot.members.every((member) => member.display_name.length > 0),
  ).toBe(true);

  const commanderMessage = (await apiPost(
    request,
    commanderToken,
    `/api/collaboration-spaces/${space!.id}/messages`,
    { content: `Commander update ${suffix}` },
  )) as { sender_display_name: string; sent_at: string; content: string };
  expect(commanderMessage).toMatchObject({
    content: `Commander update ${suffix}`,
  });
  expect(commanderMessage.sender_display_name).toBeTruthy();
  expect(Number.isNaN(Date.parse(commanderMessage.sent_at))).toBe(false);

  const initialLocations = (await apiGet(
    request,
    commanderToken,
    `/api/collaboration-spaces/${space!.id}/locations/latest`,
  )) as unknown[];
  expect(initialLocations.length).toBeGreaterThan(0);

  const familyCreate = await request.post(
    `/api/cases/${fixture.caseId}/collaboration-spaces`,
    {
      headers: { Authorization: `Bearer ${familyToken}` },
      data: { name: `Forbidden ${suffix}` },
    },
  );
  // The family is a known case member but lacks the commander-only action.
  expect(familyCreate.status()).toBe(403);
  const familyList = await request.get(
    `/api/cases/${fixture.caseId}/collaboration-spaces`,
    { headers: { Authorization: `Bearer ${familyToken}` } },
  );
  expect(familyList.status()).toBe(403);
  const familySnapshot = await request.get(
    `/api/collaboration-spaces/${space!.id}/snapshot`,
    { headers: { Authorization: `Bearer ${familyToken}` } },
  );
  expect(familySnapshot.status()).toBe(403);

  const availableVolunteerSpaces = (await apiGet(
    request,
    volunteerToken,
    `/api/cases/${fixture.caseId}/collaboration-spaces`,
  )) as Array<{ id: string; status: string; member_status: string | null }>;
  expect(availableVolunteerSpaces).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: space!.id,
        status: "active",
        member_status: null,
      }),
    ]),
  );

  await useAccount(page, volunteerToken, `/volunteer?case=${fixture.caseId}`);
  await page.getByRole("button", { name: "完整案件协作工具" }).click();
  const volunteerSpace = page.locator("li").filter({ hasText: spaceName });
  await expect(
    volunteerSpace.getByRole("button", { name: "同意并加入" }),
  ).toBeVisible({
    timeout: 15_000,
  });
  await volunteerSpace.getByRole("button", { name: "同意并加入" }).click();
  await expect(volunteerSpace.getByText("已在空间中")).toBeVisible();

  const volunteerActivity = volunteerSpace.getByRole("region", {
    name: "协作空间消息与状态",
  });
  await expect(
    volunteerActivity.getByRole("button", { name: "开始位置共享" }),
  ).toBeVisible();
  await volunteerActivity
    .getByRole("button", { name: "开始位置共享" })
    .click();
  await volunteerActivity
    .getByRole("button", { name: "停止位置共享" })
    .click();
  await expect(
    volunteerActivity.getByRole("button", { name: "开始位置共享" }),
  ).toBeVisible();
  await expect(
    volunteerSpace.getByText(`Commander update ${suffix}`),
  ).toBeVisible();

  const volunteerSpaces = (await apiGet(
    request,
    volunteerToken,
    `/api/cases/${fixture.caseId}/collaboration-spaces`,
  )) as Array<{ id: string; status: string; member_status: string | null }>;
  expect(volunteerSpaces).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: space!.id,
        status: "active",
        member_status: "active",
      }),
    ]),
  );

  const reportResponse = await request.post(
    `/api/collaboration-spaces/${space!.id}/voice-reports`,
    {
      headers: { Authorization: `Bearer ${volunteerToken}` },
      multipart: {
        file: {
          name: "e2e-report.webm",
          mimeType: "audio/webm",
          buffer: Buffer.from("synthetic-e2e-audio"),
        },
      },
    },
  );
  await expect(reportResponse).toBeOK();
  const report = (await reportResponse.json()) as {
    id: string;
    status: string;
    failed_reason: string | null;
  };
  expect(report.status).toBe("uploaded");
  expect(report.failed_reason).toBeNull();

  // Upload returns before the asynchronous worker runs. This environment has
  // no ASR provider, so the persisted report must eventually fail explicitly.
  let volunteerReports: Array<{
    id: string;
    reporter_id: string;
    status: string;
    failed_reason: string | null;
    transcript?: unknown;
  }> = [];
  await expect
    .poll(
      async () => {
        volunteerReports = (await apiGet(
          request,
          volunteerToken,
          `/api/collaboration-spaces/${space!.id}/voice-reports`,
        )) as typeof volunteerReports;
        return volunteerReports.find((item) => item.id === report.id)?.status;
      },
      { timeout: 30_000 },
    )
    .toBe("failed");
  expect(volunteerReports).toHaveLength(1);
  expect(volunteerReports[0]).toMatchObject({
    id: report.id,
    status: "failed",
    failed_reason: "ASR provider is not configured",
  });
  expect(volunteerReports[0]).not.toHaveProperty("transcript");

  const commanderReports = (await apiGet(
    request,
    commanderToken,
    `/api/collaboration-spaces/${space!.id}/voice-reports`,
  )) as Array<{ reporter_id: string; status: string }>;
  expect(commanderReports).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        reporter_id: volunteerReports[0].reporter_id,
        status: "failed",
      }),
    ]),
  );

  const archiveResponse = await request.post(
    `/api/collaboration-spaces/${space!.id}/archive`,
    { headers: { Authorization: `Bearer ${commanderToken}` } },
  );
  await expect(archiveResponse).toBeOK();
  await expect(
    (await archiveResponse.json()) as { status: string },
  ).toMatchObject({
    status: "archived",
  });

  const archivedSpaces = (await apiGet(
    request,
    commanderToken,
    `/api/cases/${fixture.caseId}/collaboration-spaces`,
  )) as Array<{ id: string; status: string }>;
  expect(archivedSpaces).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: space!.id, status: "archived" }),
    ]),
  );

  const volunteerArchiveWrite = await request.post(
    `/api/collaboration-spaces/${space!.id}/messages`,
    {
      headers: { Authorization: `Bearer ${volunteerToken}` },
      data: { content: `Rejected after archive ${suffix}` },
    },
  );
  expect(volunteerArchiveWrite.status()).toBe(404);
});
