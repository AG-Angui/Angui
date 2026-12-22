import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "../api/client";
import type {
  KnowledgeAnswer,
  KnowledgeSearchResult,
  LearningQuestion,
  LearningResource,
} from "../api/learning";
import { LearningCenterPage } from "./LearningCenterPage";

const mocked = vi.hoisted(() => ({
  getPublicPreventionCard: vi.fn(),
  listLearningQuestions: vi.fn(),
  listLearningCategories: vi.fn(),
  listLearningResources: vi.fn(),
  listLearningAnswers: vi.fn(),
  listWrongLearningAnswers: vi.fn(),
  getLearningProgress: vi.fn(),
  submitLearningCategoryProposal: vi.fn(),
  submitLearningResourceDraft: vi.fn(),
  submitLearningAnswer: vi.fn(),
  searchLearningKnowledge: vi.fn(),
  getLearningKnowledge: vi.fn(),
  askKnowledge: vi.fn(),
  downloadKnowledgeImage: vi.fn(),
  downloadKnowledgeAttachment: vi.fn(),
  token: "learner-session" as string | null,
  accountType: "learner",
  cacheReady: false,
}));

vi.mock("../auth/useAuth", () => ({
  useAuth: () => ({
    token: mocked.token,
    user: mocked.token
      ? { account_type: mocked.accountType, id: "learner-1" }
      : undefined,
  }),
}));
vi.mock("../offline/prevention-cache", () => ({
  usePreventionCacheReady: () => mocked.cacheReady,
}));
vi.mock("../api/learning", () => ({
  getPublicPreventionCard: (...args: unknown[]) =>
    mocked.getPublicPreventionCard(...args),
  listLearningQuestions: (...args: unknown[]) =>
    mocked.listLearningQuestions(...args),
  listLearningCategories: (...args: unknown[]) =>
    mocked.listLearningCategories(...args),
  listLearningResources: (...args: unknown[]) =>
    mocked.listLearningResources(...args),
  listLearningAnswers: (...args: unknown[]) =>
    mocked.listLearningAnswers(...args),
  listWrongLearningAnswers: (...args: unknown[]) =>
    mocked.listWrongLearningAnswers(...args),
  getLearningProgress: (...args: unknown[]) =>
    mocked.getLearningProgress(...args),
  submitLearningCategoryProposal: (...args: unknown[]) =>
    mocked.submitLearningCategoryProposal(...args),
  submitLearningResourceDraft: (...args: unknown[]) =>
    mocked.submitLearningResourceDraft(...args),
  submitLearningAnswer: (...args: unknown[]) =>
    mocked.submitLearningAnswer(...args),
  searchLearningKnowledge: (...args: unknown[]) =>
    mocked.searchLearningKnowledge(...args),
  getLearningKnowledge: (...args: unknown[]) =>
    mocked.getLearningKnowledge(...args),
  askKnowledge: (...args: unknown[]) => mocked.askKnowledge(...args),
  downloadKnowledgeImage: (...args: unknown[]) =>
    mocked.downloadKnowledgeImage(...args),
  downloadKnowledgeAttachment: (...args: unknown[]) =>
    mocked.downloadKnowledgeAttachment(...args),
}));

const category = {
  id: "cat-safety",
  name: "安全基础",
  status: "enabled" as const,
};
function resource(overrides: Partial<LearningResource> = {}): LearningResource {
  return {
    id: "resource-1",
    title: "已发布手册",
    summary: "经审核的学习摘要",
    content: "受控资料正文。",
    resource_type: "manual",
    tags: ["基础"],
    category,
    source_name: "资料负责人",
    source_url: null,
    version: 2,
    effective_at: "2026-08-05T00:00:00.000Z",
    ...overrides,
  };
}
function knowledge(
  overrides: Partial<KnowledgeSearchResult> = {},
): KnowledgeSearchResult {
  return {
    knowledge_item_id: "knowledge-1",
    knowledge_base_id: "learning-materials",
    category_id: null,
    title: "知识资料",
    summary: "可追溯的知识摘要",
    content: "知识正文。",
    category: "安全",
    keywords: ["核实"],
    matched_fields: [],
    score: 1,
    version: 3,
    source_name: "知识管理员",
    source_url: null,
    status: "published",
    images: [],
    attachments: [],
    ...overrides,
  };
}
function question(overrides: Partial<LearningQuestion> = {}): LearningQuestion {
  const options = [
    { id: "a", text: "选项甲" },
    { id: "b", text: "选项乙" },
  ];
  return {
    id: "question-1",
    prompt: "哪项符合已发布资料？",
    question_type: "single_choice",
    difficulty: "basic",
    tags: ["基础"],
    options,
    definition: { options },
    source_resource_id: "resource-1",
    version: 1,
    ...overrides,
  };
}
const answer = {
  question_id: "question-1",
  is_correct: true,
  score: 1,
  max_score: 1,
  explanation: "解析只会在提交后出现。",
  source: { resource_id: "resource-1", title: "来源资料", version: 2 },
};
const source = {
  knowledge_item_id: "knowledge-outside-list",
  title: "列表外引用资料",
  version: 4,
  score: 1,
  images: [],
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function ready() {
  await waitFor(() =>
    expect(screen.queryByText("正在加载学习资源")).not.toBeInTheDocument(),
  );
}
function card(title: string) {
  const element = screen
    .getByRole("heading", { level: 3, name: title })
    .closest("article");
  expect(element).not.toBeNull();
  return within(element!);
}
function openCard(title: string) {
  fireEvent.click(
    card(title).getByRole("button", { name: /阅读资料|阅读案例/ }),
  );
}
function search(query: string) {
  fireEvent.change(screen.getByLabelText("搜索学习内容"), {
    target: { value: query },
  });
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
}
async function startPractice() {
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "理论题库" }));
  fireEvent.click(await screen.findByRole("button", { name: "开始练习" }));
  await screen.findByRole("heading", { name: "单选题" });
}
function openContributions() {
  const summary = screen.getByText("分享资料与申请分类");
  fireEvent.click(summary);
  expect(summary.closest("details")).toHaveAttribute("open");
}
function fillDraft(title = "新人安全提示") {
  for (const [label, value] of [
    ["草稿标题", title],
    ["草稿来源名称", "学习小组"],
    ["草稿标签", "基础, 安全，基础"],
    ["摘要", "草稿摘要"],
    ["正文", "草稿正文"],
    ["提交理由", "供新人学习"],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  mocked.token = "learner-session";
  mocked.accountType = "learner";
  mocked.cacheReady = false;
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:learning-media"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn(),
  });
  mocked.getPublicPreventionCard.mockRejectedValue(
    new ApiClientError(404, "not_found", "没有已发布卡片"),
  );
  mocked.listLearningResources.mockResolvedValue([]);
  mocked.listLearningCategories.mockResolvedValue([]);
  mocked.listLearningQuestions.mockResolvedValue([]);
  mocked.listLearningAnswers.mockResolvedValue([]);
  mocked.listWrongLearningAnswers.mockResolvedValue([]);
  mocked.getLearningProgress.mockResolvedValue({
    answered_questions: 0,
    total_answers: 0,
    correct_answers: 0,
    accuracy: 0,
    latest_answered_at: null,
  });
  mocked.searchLearningKnowledge.mockResolvedValue({ results: [] });
  mocked.getLearningKnowledge.mockResolvedValue(knowledge());
  mocked.submitLearningAnswer.mockResolvedValue(answer);
  mocked.submitLearningResourceDraft.mockResolvedValue({});
  mocked.submitLearningCategoryProposal.mockResolvedValue({
    id: "category-new",
    name: "新分类",
    status: "pending",
  });
  mocked.askKnowledge.mockResolvedValue({
    answer: "不应显示的无来源回答",
    certainty: "insufficient_sources",
    sources: [],
    human_review_notice: "请咨询负责人。",
  });
  mocked.downloadKnowledgeImage.mockResolvedValue(
    new Blob(["image"], { type: "image/png" }),
  );
  mocked.downloadKnowledgeAttachment.mockResolvedValue(
    new Blob(["attachment"]),
  );
});

describe("LearningCenterPage redesigned catalogue", () => {
  it("shows the approved public prevention card only on reminders and reports cache readiness honestly", async () => {
    mocked.getPublicPreventionCard.mockResolvedValue(
      resource({
        id: "approved-card",
        title: "已审核防走失知识卡",
        content: "仅显示已审核卡片正文。",
        resource_type: "prevention",
        source_name: "指定负责人",
      }),
    );
    render(<LearningCenterPage />);
    await ready();
    expect(screen.queryByText("已审核防走失知识卡")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "任务前提醒" }));
    expect(await screen.findByText("已审核防走失知识卡")).toBeInTheDocument();
    expect(screen.getByText("仅可在线查看")).toBeInTheDocument();
    expect(
      screen.getByText("离线缓存尚未就绪，请保持联网查看。"),
    ).toBeInTheDocument();
    expect(screen.getByText("来源：指定负责人 · v2")).toBeInTheDocument();
    expect(mocked.getPublicPreventionCard).toHaveBeenCalledWith();
  });

  it("shows a waiting state rather than an error for an unpublished prevention card", async () => {
    render(<LearningCenterPage />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "任务前提醒" }));
    expect(await screen.findByText("等待发布")).toBeInTheDocument();
    expect(
      screen.getByText(/负责人尚未发布可离线使用的防走失知识卡/),
    ).toBeInTheDocument();
  });

  it("rejects an unavailable session without requesting protected data", async () => {
    mocked.token = null;
    render(<LearningCenterPage />);
    expect(
      screen.getByText("登录状态不可用，请重新登录后访问学习中心。"),
    ).toBeInTheDocument();
    expect(mocked.listLearningResources).not.toHaveBeenCalled();
    expect(mocked.searchLearningKnowledge).not.toHaveBeenCalled();
  });

  it("isolates knowledge, category, quiz and record failures from published resources and retries locally", async () => {
    mocked.listLearningResources.mockResolvedValue([resource()]);
    mocked.searchLearningKnowledge.mockRejectedValue(
      new ApiClientError(503, "unavailable", "知识库失败"),
    );
    mocked.listLearningCategories.mockRejectedValue(
      new ApiClientError(503, "unavailable", "分类失败"),
    );
    mocked.listLearningQuestions.mockRejectedValue(
      new ApiClientError(503, "unavailable", "题库失败"),
    );
    mocked.getLearningProgress.mockRejectedValue(
      new ApiClientError(503, "unavailable", "记录失败"),
    );
    render(<LearningCenterPage />);
    await ready();
    expect(
      screen.getByRole("heading", { name: "已发布手册" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/知识库：暂时无法加载/)).toBeInTheDocument();
    expect(screen.getByText(/分类暂不可用：/)).toBeInTheDocument();
    expect(screen.getByText(/部分来源未加载/)).toBeInTheDocument();
    const records = screen
      .getByRole("heading", { name: "学习记录" })
      .closest("section")!;
    mocked.getLearningProgress.mockResolvedValue({
      answered_questions: 2,
      total_answers: 3,
      correct_answers: 1,
      accuracy: 0.5,
      latest_answered_at: null,
    });
    const resourceCalls = mocked.listLearningResources.mock.calls.length;
    fireEvent.click(within(records).getByRole("button", { name: "重试" }));
    expect(
      await within(records).findByText(/历史作答 3 次 · 正确率 50%/),
    ).toBeInTheDocument();
    expect(mocked.listLearningResources).toHaveBeenCalledTimes(resourceCalls);
    fireEvent.click(screen.getByRole("button", { name: "理论题库" }));
    expect(
      screen.getByRole("heading", { name: "学习中心" }),
    ).toBeInTheDocument();
    expect(
      within(
        screen
          .getByRole("heading", { level: 2, name: "理论题库" })
          .closest("section")!,
      ).getByRole("alert"),
    ).toBeInTheDocument();
  });

  it("keeps knowledge results available when the legacy resource service fails", async () => {
    mocked.listLearningResources.mockRejectedValue(
      new ApiClientError(403, "forbidden", "不能访问"),
    );
    mocked.searchLearningKnowledge.mockResolvedValue({
      results: [knowledge()],
    });
    render(<LearningCenterPage />);
    await ready();
    expect(
      screen.getByRole("heading", { name: "知识资料" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("手册与案例：当前账号无权访问这部分学习内容。"),
    ).toBeInTheDocument();
  });

  it("uses explicit search, local legacy matching and filter clearing without invoking AI", async () => {
    mocked.listLearningResources.mockResolvedValue([
      resource(),
      resource({
        id: "case-1",
        title: "脱敏案例复盘",
        resource_type: "case_study",
        tags: ["复盘"],
      }),
    ]);
    mocked.searchLearningKnowledge.mockImplementation((_token, filters) =>
      Promise.resolve({ results: filters?.query ? [] : [knowledge()] }),
    );
    render(<LearningCenterPage />);
    await ready();
    const initialCalls = mocked.searchLearningKnowledge.mock.calls.length;
    fireEvent.change(screen.getByLabelText("搜索学习内容"), {
      target: { value: "  复盘  " },
    });
    expect(mocked.searchLearningKnowledge).toHaveBeenCalledTimes(initialCalls);
    fireEvent.click(screen.getByRole("button", { name: "搜索" }));
    await ready();
    expect(mocked.searchLearningKnowledge).toHaveBeenLastCalledWith(
      "learner-session",
      { query: "复盘", category_id: "", tag: "" },
    );
    expect(
      screen.getByRole("heading", { name: "脱敏案例复盘" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "已发布手册" }),
    ).not.toBeInTheDocument();
    expect(mocked.askKnowledge).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "清除筛选" }));
    await ready();
    expect(screen.getByLabelText("搜索学习内容")).toHaveValue("");
    expect(
      screen.getByRole("heading", { name: "已发布手册" }),
    ).toBeInTheDocument();
  });

  it("keeps resource category IDs separate from knowledge category text and filters legacy category plus tag locally", async () => {
    mocked.listLearningCategories.mockResolvedValue([category]);
    mocked.listLearningResources.mockResolvedValue([
      resource(),
      resource({
        id: "other",
        title: "其他资料",
        category: null,
        tags: ["其他"],
      }),
    ]);
    mocked.searchLearningKnowledge.mockResolvedValue({
      results: [knowledge()],
    });
    render(<LearningCenterPage />);
    await ready();
    const select = screen.getByLabelText("分类筛选");
    expect(
      within(select).getByRole("option", { name: /安全基础/ }),
    ).toHaveValue("resource:cat-safety");
    expect(
      within(select).getByRole("option", { name: "知识库 · 安全" }),
    ).toHaveValue("knowledge:安全");
    expect(screen.getByText("#基础")).toBeInTheDocument();
    fireEvent.change(select, { target: { value: "resource:cat-safety" } });
    await ready();
    expect(
      screen.getByRole("heading", { name: "已发布手册" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "其他资料" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "知识资料" }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("标签筛选"), {
      target: { value: "基础" },
    });
    await ready();
    expect(
      screen.getByRole("heading", { name: "已发布手册" }),
    ).toBeInTheDocument();
    expect(mocked.searchLearningKnowledge).toHaveBeenLastCalledWith(
      "learner-session",
      { query: "", category_id: "", tag: "基础" },
    );
    expect(
      mocked.listLearningResources.mock.calls.every(
        (call) => call.length === 1 && call[0] === "learner-session",
      ),
    ).toBe(true);
    fireEvent.change(screen.getByLabelText("标签筛选"), {
      target: { value: "" },
    });
    fireEvent.change(select, { target: { value: "knowledge:安全" } });
    await ready();
    expect(mocked.searchLearningKnowledge).toHaveBeenLastCalledWith(
      "learner-session",
      { query: "", category_id: "安全", tag: "" },
    );
    expect(
      screen.getByRole("heading", { name: "知识资料" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "已发布手册" }),
    ).not.toBeInTheDocument();
  });

  it("does not conflate colliding legacy and knowledge IDs in catalogue, favorites or readers", async () => {
    mocked.listLearningResources.mockResolvedValue([
      resource({ id: "shared-id" }),
    ]);
    mocked.searchLearningKnowledge.mockResolvedValue({
      results: [knowledge({ knowledge_item_id: "shared-id" })],
    });
    mocked.getLearningKnowledge.mockResolvedValue(
      knowledge({ knowledge_item_id: "shared-id", content: "碰撞知识正文" }),
    );
    render(<LearningCenterPage />);
    await ready();
    expect(
      screen.getByRole("heading", { name: "已发布手册" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "知识资料" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "收藏：知识资料" }));
    fireEvent.click(screen.getByRole("button", { name: "我的收藏" }));
    expect(
      screen.queryByRole("heading", { name: "已发布手册" }),
    ).not.toBeInTheDocument();
    openCard("知识资料");
    expect(await screen.findByText("碰撞知识正文")).toBeInTheDocument();
    expect(mocked.getLearningKnowledge).toHaveBeenCalledWith(
      "learner-session",
      "shared-id",
    );
    expect(
      JSON.parse(localStorage.getItem("angui:knowledge:learner-1:favorite")!),
    ).toEqual(["knowledge:shared-id"]);
    fireEvent.click(screen.getAllByRole("button", { name: "返回学习列表" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "全部资料" }));
    openCard("已发布手册");
    expect(await screen.findByText("受控资料正文。")).toBeInTheDocument();
    expect(mocked.listLearningResources).toHaveBeenCalledTimes(2);
    expect(mocked.getLearningKnowledge).toHaveBeenCalledTimes(1);
    expect(
      JSON.parse(localStorage.getItem("angui:knowledge:learner-1:recent")!),
    ).toEqual(["resource:shared-id", "knowledge:shared-id"]);
  });
});

describe("LearningCenterPage request isolation", () => {
  it("keeps the latest search when an older search resolves afterwards", async () => {
    const older = deferred<{ results: KnowledgeSearchResult[] }>();
    const newer = deferred<{ results: KnowledgeSearchResult[] }>();
    mocked.searchLearningKnowledge.mockImplementation((_token, filters) => {
      if (filters?.query === "旧查询") return older.promise;
      if (filters?.query === "新查询") return newer.promise;
      return Promise.resolve({ results: [] });
    });
    render(<LearningCenterPage />);
    await ready();
    search("旧查询");
    expect(screen.getByText("正在加载学习资源")).toBeInTheDocument();
    search("新查询");
    await act(async () =>
      newer.resolve({ results: [knowledge({ title: "最新检索资料" })] }),
    );
    await ready();
    expect(
      screen.getByRole("heading", { name: "最新检索资料" }),
    ).toBeInTheDocument();
    await act(async () =>
      older.resolve({ results: [knowledge({ title: "过期检索资料" })] }),
    );
    expect(
      screen.queryByRole("heading", { name: "过期检索资料" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "最新检索资料" }),
    ).toBeInTheDocument();
  });

  it("discards an old session's pending reader when the token changes", async () => {
    const pending = deferred<KnowledgeSearchResult>();
    mocked.searchLearningKnowledge.mockResolvedValue({
      results: [knowledge()],
    });
    mocked.getLearningKnowledge.mockReturnValue(pending.promise);
    const view = render(<LearningCenterPage />);
    await ready();
    openCard("知识资料");
    expect(screen.getByText("正在确认资料访问权限")).toBeInTheDocument();
    mocked.token = "replacement-session";
    mocked.searchLearningKnowledge.mockResolvedValue({ results: [] });
    mocked.listLearningResources.mockResolvedValue([
      resource({ title: "新会话资料" }),
    ]);
    view.rerender(<LearningCenterPage />);
    await ready();
    expect(
      screen.getByRole("heading", { name: "新会话资料" }),
    ).toBeInTheDocument();
    await act(async () =>
      pending.resolve(
        knowledge({ title: "旧会话详情", content: "不应跨会话显示的正文" }),
      ),
    );
    expect(screen.queryByText("不应跨会话显示的正文")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "旧会话详情" }),
    ).not.toBeInTheDocument();
    expect(mocked.listLearningResources).toHaveBeenLastCalledWith(
      "replacement-session",
    );
  });

  it("ignores stale progress after refresh and tolerates a null historical snapshot", async () => {
    const oldProgress = {
      answered_questions: 9,
      total_answers: 9,
      correct_answers: 9,
      accuracy: 1,
      latest_answered_at: null,
    };
    const pending = deferred<typeof oldProgress>();
    mocked.getLearningProgress
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue({
        answered_questions: 1,
        total_answers: 1,
        correct_answers: 1,
        accuracy: 1,
        latest_answered_at: null,
      });
    mocked.listLearningAnswers.mockResolvedValue([
      {
        id: "old-history",
        question_id: "retired-question",
        selected_option_id: "a",
        is_correct: true,
        score: 1,
        max_score: 1,
        question_version: 1,
        question_snapshot: null,
        created_at: "2026-11-08T00:00:00Z",
      },
    ]);
    render(<LearningCenterPage />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    await ready();
    expect(
      await screen.findByText("历史作答 1 次 · 正确率 100%"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("查看历史作答"));
    expect(screen.getByText("历史题目 · 正确 · 1/1")).toBeInTheDocument();
    await act(async () => pending.resolve(oldProgress));
    expect(screen.getByText("历史作答 1 次 · 正确率 100%")).toBeInTheDocument();
    expect(
      screen.queryByText("历史作答 9 次 · 正确率 100%"),
    ).not.toBeInTheDocument();
  });
});

describe("LearningCenterPage reader", () => {
  it("revalidates legacy material, presents approved metadata and real sections, and returns to the same list", async () => {
    mocked.listLearningResources
      .mockResolvedValueOnce([
        resource({ resource_type: "case_study", title: "脱敏案例复盘" }),
      ])
      .mockResolvedValue([
        resource({
          resource_type: "case_study",
          title: "脱敏案例复盘",
          content: "# 场景\n已脱敏场景。\n# 复盘\n仅为本例观察。",
          source_url: "https://example.org/source",
        }),
      ]);
    render(<LearningCenterPage />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "典型案例" }));
    openCard("脱敏案例复盘");
    const readerHeading = await screen.findByRole("heading", {
      level: 1,
      name: "脱敏案例复盘",
    });
    await waitFor(() => expect(readerHeading).toHaveFocus());
    expect(mocked.listLearningResources).toHaveBeenCalledTimes(2);
    expect(
      screen.getByText(/审核状态：已发布 · 生效时间：/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "章节目录" }),
    ).toBeInTheDocument();
    expect(screen.getByText("仅为本例观察。")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /查看原始来源/ })).toHaveAttribute(
      "href",
      "https://example.org/source",
    );
    fireEvent.click(screen.getAllByRole("button", { name: "返回学习列表" })[0]);
    expect(
      await screen.findByRole("heading", { name: "学习中心" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "典型案例" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      card("脱敏案例复盘").getByRole("button", { name: "阅读案例" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "最近查看" }));
    expect(
      screen.getByRole("heading", { name: "脱敏案例复盘" }),
    ).toBeInTheDocument();
  });

  it("does not open stale legacy content when revalidation says it was withdrawn", async () => {
    mocked.listLearningResources
      .mockResolvedValueOnce([resource()])
      .mockResolvedValue([]);
    render(<LearningCenterPage />);
    await ready();
    openCard("已发布手册");
    expect(
      await screen.findByText("内容未发布、已下架或不再可访问。"),
    ).toBeInTheDocument();
    expect(screen.queryByText("受控资料正文。")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "返回学习列表" }));
    expect(
      screen.getByRole("heading", { name: "学习中心" }),
    ).toBeInTheDocument();
  });

  it("fetches current knowledge detail before reading and fetches protected images only inside the reader", async () => {
    const item = knowledge({
      title: "带附图的知识卡",
      images: [
        {
          id: "image-1",
          storage_path: "private/image.png",
          mime_type: "image/png",
          width: 20,
          height: 10,
          metadata: {},
        },
      ],
    });
    mocked.searchLearningKnowledge.mockResolvedValue({ results: [item] });
    mocked.getLearningKnowledge.mockResolvedValue({
      ...item,
      content: "最新受控正文。",
      source_url: "javascript:alert(1)",
    });
    render(<LearningCenterPage />);
    await ready();
    expect(mocked.downloadKnowledgeImage).not.toHaveBeenCalled();
    openCard("带附图的知识卡");
    expect(await screen.findByText("最新受控正文。")).toBeInTheDocument();
    expect(mocked.getLearningKnowledge).toHaveBeenCalledWith(
      "learner-session",
      "knowledge-1",
    );
    expect(
      await screen.findByRole("img", { name: "带附图的知识卡 附图 1" }),
    ).toHaveAttribute("src", "blob:learning-media");
    expect(mocked.downloadKnowledgeImage).toHaveBeenCalledWith(
      "learner-session",
      "knowledge-1",
      "image-1",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(
      screen.queryByRole("link", { name: /查看原始来源/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "返回学习列表" })[0]);
    await ready();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:learning-media");
  });

  it("returns from a failed knowledge detail load to the catalogue and allows a fresh attempt", async () => {
    mocked.searchLearningKnowledge.mockResolvedValue({
      results: [knowledge()],
    });
    mocked.getLearningKnowledge
      .mockRejectedValueOnce(new ApiClientError(403, "forbidden", "不可访问"))
      .mockResolvedValue(knowledge());
    render(<LearningCenterPage />);
    await ready();
    openCard("知识资料");
    expect(
      await screen.findByText("当前账号无权访问这部分学习内容。"),
    ).toBeInTheDocument();
    expect(screen.queryByText("知识正文。")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "返回学习列表" }));
    openCard("知识资料");
    expect(await screen.findByText("知识正文。")).toBeInTheDocument();
  });
});

describe("LearningCenterPage theoretical practice", () => {
  it("requires explicit native-radio submission, prevents double submits, renders server feedback and moves to the next question", async () => {
    mocked.listLearningQuestions.mockResolvedValue([
      question(),
      question({ id: "question-2", prompt: "第二题？" }),
    ]);
    const pending = deferred<typeof answer>();
    mocked.submitLearningAnswer.mockReturnValueOnce(pending.promise);
    render(<LearningCenterPage />);
    await startPractice();
    expect(screen.getByRole("button", { name: "提交答案" })).toBeDisabled();
    expect(screen.queryByText(answer.explanation)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "选项甲" }));
    expect(screen.getByRole("radio", { name: /选项甲/ })).toBeChecked();
    expect(mocked.submitLearningAnswer).not.toHaveBeenCalled();
    const submit = screen.getByRole("button", { name: "提交答案" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(mocked.submitLearningAnswer).toHaveBeenCalledTimes(1);
    expect(mocked.submitLearningAnswer).toHaveBeenCalledWith(
      "learner-session",
      "question-1",
      "a",
    );
    expect(screen.getByRole("button", { name: "正在提交…" })).toBeDisabled();
    expect(screen.queryByText(answer.explanation)).not.toBeInTheDocument();
    await act(async () => {
      pending.resolve(answer);
    });
    expect(
      await screen.findByRole("heading", { name: "回答正确。" }),
    ).toBeInTheDocument();
    expect(screen.getByText("服务端评分：1 / 1")).toBeInTheDocument();
    expect(screen.getByText(answer.explanation)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /选项甲/ })).toBeDisabled();
    expect(mocked.getLearningProgress).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "下一题" }));
    expect(screen.getByText("第二题？")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "选项甲" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "提交答案" })).toBeDisabled();
    expect(screen.queryByText(answer.explanation)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "返回学习列表" }));
    expect(
      await screen.findByRole("heading", { name: "学习中心" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "开始练习" }),
    ).toBeInTheDocument();
  });

  it("retains a selected answer after a failed submission and retries before showing incorrect server feedback", async () => {
    mocked.listLearningQuestions.mockResolvedValue([question()]);
    mocked.submitLearningAnswer
      .mockRejectedValueOnce(new ApiClientError(503, "unavailable", "失败"))
      .mockResolvedValueOnce({
        ...answer,
        is_correct: false,
        score: 0,
        explanation: "服务端错误选项解析。",
      });
    render(<LearningCenterPage />);
    await startPractice();
    fireEvent.click(screen.getByRole("radio", { name: "选项乙" }));
    fireEvent.click(screen.getByRole("button", { name: "提交答案" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "已保留所选答案，可重新提交。",
    );
    expect(screen.getByRole("radio", { name: /选项乙/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "提交答案" }));
    expect(
      await screen.findByRole("heading", { name: "回答不正确。" }),
    ).toBeInTheDocument();
    expect(screen.getByText("服务端评分：0 / 1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "结束本轮练习" }));
    expect(
      await screen.findByRole("heading", { name: "学习中心" }),
    ).toBeInTheDocument();
  });

  it("keeps practice scoped to matching questions rather than proceeding into unmatched questions", async () => {
    mocked.listLearningQuestions.mockResolvedValue([
      question(),
      question({
        id: "question-match",
        prompt: "山地搜救匹配题？",
        tags: ["山地"],
      }),
      question({ id: "question-other", prompt: "无关题？" }),
    ]);
    render(<LearningCenterPage />);
    await ready();
    search("山地");
    await startPractice();
    expect(screen.getByText("山地搜救匹配题？")).toBeInTheDocument();
    expect(screen.getByText("理论练习 · 第 1 / 1 题")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "选项甲" }));
    fireEvent.click(screen.getByRole("button", { name: "提交答案" }));
    expect(
      await screen.findByRole("button", { name: "结束本轮练习" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "下一题" }),
    ).not.toBeInTheDocument();
    expect(mocked.submitLearningAnswer).toHaveBeenCalledWith(
      "learner-session",
      "question-match",
      "a",
    );
  });

  it("revalidates the server-returned legacy source and preserves the submitted practice on return", async () => {
    mocked.listLearningResources.mockResolvedValue([
      resource({ id: "server-source" }),
    ]);
    mocked.listLearningQuestions.mockResolvedValue([question()]);
    mocked.submitLearningAnswer.mockResolvedValue({
      ...answer,
      source: { ...answer.source, resource_id: "server-source" },
    });
    render(<LearningCenterPage />);
    await startPractice();
    fireEvent.click(screen.getByRole("radio", { name: "选项甲" }));
    fireEvent.click(screen.getByRole("button", { name: "提交答案" }));
    fireEvent.click(
      await screen.findByRole("button", { name: /阅读关联资料/ }),
    );
    expect(await screen.findByText("受控资料正文。")).toBeInTheDocument();
    expect(mocked.getLearningKnowledge).not.toHaveBeenCalled();
    expect(mocked.listLearningResources).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getAllByRole("button", { name: "返回练习" })[0]);
    expect(
      await screen.findByRole("heading", { name: "单选题" }),
    ).toBeInTheDocument();
    expect(screen.getByText(answer.explanation)).toBeInTheDocument();
    expect(mocked.submitLearningAnswer).toHaveBeenCalledTimes(1);
  });
});

describe("LearningCenterPage governed auxiliary Q&A", () => {
  async function ask() {
    fireEvent.click(screen.getByRole("button", { name: "展开问答" }));
    fireEvent.change(screen.getByLabelText("学习问题"), {
      target: { value: "  如何核实资料？  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "基于资料问答" }));
  }

  it.each([
    [
      "source_backed",
      "模型回答及其检索参考资料如下；引用与结论仍需对照原文核实。",
      "当前学习建议（非现场指令）",
    ],
    [
      "rule_based",
      "当前未配置或无法连接可用的 AI Gateway；以下是命中资料原文拼接，不是模型生成回答。",
      "资料原文（非模型建议）",
    ],
  ] as const)(
    "labels %s answers with actual sources and opens a source outside the current result list",
    async (certainty, status, heading) => {
      mocked.askKnowledge.mockResolvedValue({
        answer: "仅基于引用资料的回答。",
        certainty,
        sources: [source],
        human_review_notice: "请由负责人复核。",
      });
      mocked.getLearningKnowledge.mockResolvedValue(
        knowledge({
          knowledge_item_id: source.knowledge_item_id,
          title: source.title,
          content: "引用资料最新正文。",
        }),
      );
      render(<LearningCenterPage />);
      await ready();
      expect(screen.queryByLabelText("学习问题")).not.toBeInTheDocument();
      search("列表搜索词");
      await ready();
      await ask();
      expect(await screen.findByText(status)).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: heading }),
      ).toBeInTheDocument();
      expect(screen.getByText("仅基于引用资料的回答。")).toBeInTheDocument();
      expect(screen.getByText("请由负责人复核。")).toBeInTheDocument();
      expect(mocked.askKnowledge).toHaveBeenCalledWith(
        "learner-session",
        "如何核实资料？",
        {},
      );
      fireEvent.click(
        screen.getByRole("button", { name: "列表外引用资料 · v4" }),
      );
      expect(await screen.findByText("引用资料最新正文。")).toBeInTheDocument();
      expect(mocked.getLearningKnowledge).toHaveBeenCalledWith(
        "learner-session",
        "knowledge-outside-list",
      );
      fireEvent.click(
        screen.getAllByRole("button", { name: "返回学习列表" })[0],
      );
      expect(await screen.findByLabelText("搜索学习内容")).toHaveValue(
        "列表搜索词",
      );
      expect(screen.getByLabelText("学习问题")).toHaveValue(
        "  如何核实资料？  ",
      );
    },
  );

  it.each(["source_backed", "rule_based", "insufficient_sources"] as const)(
    "suppresses untraceable %s answer text",
    async (certainty) => {
      mocked.askKnowledge.mockResolvedValue({
        answer: "绝不展示的无来源建议。",
        certainty,
        sources: [],
        human_review_notice: "请咨询负责人。",
      } satisfies KnowledgeAnswer);
      render(<LearningCenterPage />);
      await ready();
      await ask();
      expect(await screen.findByText("请咨询负责人。")).toBeInTheDocument();
      expect(
        screen.queryByText("绝不展示的无来源建议。"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "引用来源" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(
          "模型回答及其检索参考资料如下；引用与结论仍需对照原文核实。",
        ),
      ).not.toBeInTheDocument();
    },
  );

  it("passes knowledge category text and tags, not legacy category IDs, to Q&A", async () => {
    mocked.listLearningCategories.mockResolvedValue([category]);
    mocked.searchLearningKnowledge.mockResolvedValue({
      results: [knowledge()],
    });
    render(<LearningCenterPage />);
    await ready();
    fireEvent.change(screen.getByLabelText("分类筛选"), {
      target: { value: "knowledge:安全" },
    });
    fireEvent.change(screen.getByLabelText("标签筛选"), {
      target: { value: "核实" },
    });
    await ready();
    await ask();
    await waitFor(() =>
      expect(mocked.askKnowledge).toHaveBeenCalledWith(
        "learner-session",
        "如何核实资料？",
        { category: "安全", tag: "核实" },
      ),
    );
    await screen.findByText("请咨询负责人。");
    fireEvent.change(screen.getByLabelText("分类筛选"), {
      target: { value: "resource:cat-safety" },
    });
    fireEvent.click(screen.getByRole("button", { name: "基于资料问答" }));
    await waitFor(() =>
      expect(mocked.askKnowledge).toHaveBeenLastCalledWith(
        "learner-session",
        "如何核实资料？",
        { tag: "核实" },
      ),
    );
  });

  it("shows a retryable local Q&A failure while retaining the question and catalogue", async () => {
    mocked.listLearningResources.mockResolvedValue([resource()]);
    mocked.askKnowledge.mockRejectedValueOnce(
      new ApiClientError(503, "unavailable", "失败"),
    );
    render(<LearningCenterPage />);
    await ready();
    await ask();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "暂时无法加载，请检查网络后重试。",
    );
    expect(screen.getByLabelText("学习问题")).toHaveValue("  如何核实资料？  ");
    expect(
      screen.getByRole("heading", { name: "已发布手册" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "基于资料问答" }));
    expect(await screen.findByText("请咨询负责人。")).toBeInTheDocument();
    expect(mocked.askKnowledge).toHaveBeenCalledTimes(2);
  });
});

describe("LearningCenterPage learner contributions", () => {
  it("keeps contributions collapsed initially and preserves all draft fields when toggled", async () => {
    mocked.listLearningCategories.mockResolvedValue([category]);
    render(<LearningCenterPage />);
    await ready();
    const summary = screen.getByText("分享资料与申请分类");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    openContributions();
    fillDraft();
    fireEvent.change(screen.getByLabelText("分类", { exact: true }), {
      target: { value: "cat-safety" },
    });
    fireEvent.click(summary);
    fireEvent.click(summary);
    expect(screen.getByLabelText("草稿标题")).toHaveValue("新人安全提示");
    fireEvent.click(screen.getByRole("button", { name: "提交草稿" }));
    await screen.findByText("草稿已提交，等待独立去标识、审核与发布流程。");
    expect(mocked.submitLearningResourceDraft).toHaveBeenCalledWith(
      "learner-session",
      expect.objectContaining({
        title: "新人安全提示",
        summary: "草稿摘要",
        content: "草稿正文",
        category_id: "cat-safety",
        tags: ["基础", "安全", "基础"],
        source_name: "学习小组",
        source_url: null,
        resource_type: "manual",
        submission_reason: "供新人学习",
        visibility: "learner",
        permitted_use: "training",
        effective_at: expect.any(String),
      }),
    );
    expect(screen.getByLabelText("草稿标题")).toHaveValue("");
    expect(
      screen.queryByRole("heading", { level: 3, name: "新人安全提示" }),
    ).not.toBeInTheDocument();
  });

  it("retains draft values and re-enables submission after an error, then retries successfully", async () => {
    mocked.submitLearningResourceDraft.mockRejectedValueOnce(
      new ApiClientError(503, "request_failed", "草稿服务暂时不可用"),
    );
    render(<LearningCenterPage />);
    await ready();
    openContributions();
    fillDraft("失败草稿");
    fireEvent.click(screen.getByRole("button", { name: "提交草稿" }));
    expect(await screen.findByText("草稿服务暂时不可用")).toBeInTheDocument();
    expect(screen.getByLabelText("草稿标题")).toHaveValue("失败草稿");
    expect(screen.getByRole("button", { name: "提交草稿" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "提交草稿" }));
    expect(
      await screen.findByText("草稿已提交，等待独立去标识、审核与发布流程。"),
    ).toBeInTheDocument();
    expect(mocked.submitLearningResourceDraft).toHaveBeenCalledTimes(2);
  });

  it("submits a category with its reason, retains inputs on failure and refreshes only after successful retry", async () => {
    mocked.submitLearningCategoryProposal.mockRejectedValueOnce(
      new ApiClientError(503, "request_failed", "分类申请服务暂时不可用"),
    );
    render(<LearningCenterPage />);
    await ready();
    openContributions();
    fireEvent.change(screen.getByLabelText("申请分类名称"), {
      target: { value: "现场沟通" },
    });
    fireEvent.change(screen.getByLabelText("申请分类理由"), {
      target: { value: "便于新人按场景学习" },
    });
    const calls = mocked.listLearningCategories.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "申请分类" }));
    expect(
      await screen.findByText("分类申请服务暂时不可用"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("申请分类名称")).toHaveValue("现场沟通");
    expect(mocked.listLearningCategories).toHaveBeenCalledTimes(calls);
    fireEvent.click(screen.getByRole("button", { name: "申请分类" }));
    expect(
      await screen.findByText(
        "分类申请已提交，管理员启用后即可在资源草稿中选择。",
      ),
    ).toBeInTheDocument();
    expect(mocked.submitLearningCategoryProposal).toHaveBeenLastCalledWith(
      "learner-session",
      "现场沟通",
      "便于新人按场景学习",
    );
    expect(screen.getByLabelText("申请分类名称")).toHaveValue("");
    await waitFor(() =>
      expect(mocked.listLearningCategories).toHaveBeenCalledTimes(calls + 1),
    );
  });

  it("does not expose learner contribution forms to nonlearner accounts", async () => {
    mocked.accountType = "volunteer";
    render(<LearningCenterPage />);
    await ready();
    expect(screen.queryByText("分享资料与申请分类")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("草稿标题")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("申请分类名称")).not.toBeInTheDocument();
  });
});
