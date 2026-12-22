import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "../api/client";
import { LearningGovernancePage } from "./LearningGovernancePage";

const mocked = vi.hoisted(() => ({
  listResources: vi.fn(),
  listQuestions: vi.fn(),
  transitionResource: vi.fn(),
  listCategories: vi.fn(),
  transitionCategory: vi.fn(),
  listKnowledgeBases: vi.fn().mockResolvedValue([]),
  previewKnowledgeImport: vi.fn(),
}));

vi.mock("../auth/useAuth", () => ({
  useAuth: () => ({
    token: "admin-session",
    user: {
      id: "admin-1",
      email: "admin@example.test",
      display_name: "管理员",
      account_type: "member",
      global_capabilities: ["admin"],
    },
  }),
}));

vi.mock("../api/learning", () => ({
  listManagedLearningResources: (...args: unknown[]) =>
    mocked.listResources(...args),
  listManagedLearningQuestions: (...args: unknown[]) =>
    mocked.listQuestions(...args),
  listManagedLearningCategories: (...args: unknown[]) =>
    mocked.listCategories(...args),
  transitionManagedLearningCategory: (...args: unknown[]) =>
    mocked.transitionCategory(...args),
  transitionManagedLearningResource: (...args: unknown[]) =>
    mocked.transitionResource(...args),
  transitionManagedLearningQuestion: vi.fn(),
  createManagedLearningResource: vi.fn(),
  createManagedLearningQuestion: vi.fn(),
  listKnowledgeBases: (...args: unknown[]) =>
    mocked.listKnowledgeBases(...args),
  createKnowledgeBase: vi.fn(),
  previewKnowledgeImport: (...args: unknown[]) =>
    mocked.previewKnowledgeImport(...args),
  confirmKnowledgeImport: vi.fn(),
  cancelKnowledgeImport: vi.fn(),
  createKnowledgeItem: vi.fn(),
  listKnowledgeItems: vi.fn(),
  listKnowledgeItemsPage: vi
    .fn()
    .mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20 }),
  listKnowledgeTerms: vi.fn().mockResolvedValue([]),
  getKnowledgeOverview: vi.fn().mockResolvedValue(null),
  transitionKnowledgeItem: vi.fn(),
}));

function submittedResource(submittedBy = "admin-1") {
  return {
    id: "resource-1",
    title: "测试资源",
    summary: "摘要",
    content: "正文",
    resource_type: "manual",
    tags: [],
    source_name: "审核来源",
    source_url: null,
    version: 1,
    effective_at: "2026-08-04T00:00:00.000Z",
    lifecycle: {
      submitted_by_user_id: submittedBy,
      deidentified_by_user_id: null,
      reviewed_by_user_id: null,
      published_by_user_id: null,
      withdrawn_by_user_id: null,
      state: "submitted",
      permitted_use: "training",
      events: [],
    },
  };
}

describe("LearningGovernancePage", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute("open");
    };

    mocked.listKnowledgeBases.mockResolvedValue([]);
    mocked.previewKnowledgeImport.mockReset();
    mocked.listResources.mockResolvedValue([submittedResource()]);
    mocked.listQuestions.mockResolvedValue([]);
    mocked.listCategories.mockResolvedValue([]);
    mocked.transitionResource.mockReset();
    mocked.transitionCategory.mockReset();
    mocked.transitionCategory.mockResolvedValue({
      id: "category-1",
      name: "安全基础",
      status: "enabled",
    });
  });

  it("retries a failed first CSV upload in place and keeps a single file control", async () => {
    mocked.listKnowledgeBases.mockResolvedValue([
      {
        id: "base",
        name: "Experience base",
        description: "",
        status: "enabled",
      },
    ]);
    mocked.previewKnowledgeImport
      .mockRejectedValueOnce(
        new ApiClientError(0, "network_error", "解析连接失败"),
      )
      .mockResolvedValueOnce({
        id: "batch",
        knowledge_base_id: "base",
        file_name: "test.csv",
        source_metadata: {},
        total_rows: 0,
        valid_rows: 0,
        invalid_rows: 0,
        rows: [],
        status: "previewed",
        confirmed_at: null,
      });
    render(<LearningGovernancePage />);
    fireEvent.click(await screen.findByRole("button", { name: "知识库条目" }));
    const input = await screen.findByLabelText("导入 CSV");
    expect(screen.getAllByLabelText("导入 CSV")).toHaveLength(1);
    const file = new File(["content"], "test.csv", { type: "text/csv" });
    fireEvent.change(input, { target: { files: [file] } });
    await screen.findByRole("button", { name: "重试解析 CSV" });
    fireEvent.click(screen.getByRole("button", { name: "重试解析 CSV" }));
    await screen.findByRole("region", { name: "CSV 内容预览" });
    expect(mocked.previewKnowledgeImport).toHaveBeenCalledTimes(2);
    expect(mocked.previewKnowledgeImport).toHaveBeenLastCalledWith(
      "admin-session",
      "base",
      file,
    );
    expect(
      screen.queryByRole("button", { name: "重试解析 CSV" }),
    ).not.toBeInTheDocument();
  });

  it("does not allow the submitter to confirm de-identification", async () => {
    render(<LearningGovernancePage />);

    fireEvent.click(
      (await screen.findAllByRole("button", { name: "查看详情：测试资源" }))[0],
    );
    const button = await screen.findByRole("button", { name: "确认脱敏" });
    expect(button).toBeDisabled();
    expect(
      screen.getByText("提交人不能确认本条内容的脱敏，请由另一名管理员处理。"),
    ).toBeInTheDocument();
  });

  it("does not offer abandoning an unmanaged record even when it has a predecessor id", async () => {
    const unmanaged = submittedResource("");
    mocked.listResources.mockResolvedValue([
      {
        ...unmanaged,
        previous_version_id: "resource-previous",
        lifecycle: { ...unmanaged.lifecycle, state: "unmanaged" },
      },
    ]);
    render(<LearningGovernancePage />);

    fireEvent.click(
      (
        await screen.findAllByRole("button", {
          name: `查看详情：${unmanaged.title}`,
        })
      )[0],
    );
    expect(
      screen.queryByRole("button", { name: "放弃更正" }),
    ).not.toBeInTheDocument();
  });

  it("limits a corrected question to its original source resource", async () => {
    const originalSource = {
      ...submittedResource("admin-2"),
      id: "resource-original",
      title: "原始来源",
      lifecycle: {
        ...submittedResource("admin-2").lifecycle,
        state: "published",
      },
    };
    const otherSource = {
      ...submittedResource("admin-2"),
      id: "resource-other",
      title: "其他来源",
      lifecycle: {
        ...submittedResource("admin-2").lifecycle,
        state: "published",
      },
    };
    mocked.listResources.mockResolvedValue([originalSource, otherSource]);
    mocked.listQuestions.mockResolvedValue([
      {
        id: "question-original",
        prompt: "原始题目",
        question_type: "single_choice",
        difficulty: "basic",
        tags: [],
        options: [],
        source_resource_id: "resource-original",
        version: 1,
        lifecycle: {
          ...submittedResource("admin-2").lifecycle,
          state: "published",
        },
      },
    ]);
    render(<LearningGovernancePage />);

    fireEvent.click(await screen.findByRole("button", { name: "题库" }));
    fireEvent.click(screen.getByText("新增学习题目", { selector: "summary" }));
    const correctionSelectors = await screen.findAllByLabelText("更正上一版本");
    fireEvent.change(correctionSelectors[1], {
      target: { value: "question-original" },
    });

    expect(
      screen.getByRole("option", { name: "原始来源" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "其他来源" }),
    ).not.toBeInTheDocument();
  });

  it("syncs the source resource when selecting a correction after choosing a source", async () => {
    const originalSource = {
      ...submittedResource("admin-2"),
      id: "resource-original",
      title: "Original source",
      lifecycle: {
        ...submittedResource("admin-2").lifecycle,
        state: "published",
      },
    };
    const otherSource = {
      ...submittedResource("admin-2"),
      id: "resource-other",
      title: "Other source",
      lifecycle: {
        ...submittedResource("admin-2").lifecycle,
        state: "published",
      },
    };
    mocked.listResources.mockResolvedValue([originalSource, otherSource]);
    mocked.listQuestions.mockResolvedValue([
      {
        id: "question-original",
        prompt: "Original question",
        question_type: "single_choice",
        difficulty: "basic",
        tags: [],
        options: [],
        source_resource_id: "resource-original",
        version: 1,
        lifecycle: {
          ...submittedResource("admin-2").lifecycle,
          state: "published",
        },
      },
    ]);
    render(<LearningGovernancePage />);

    const sourceSelectors = await screen.findAllByLabelText("来源资源");
    fireEvent.change(sourceSelectors[0], {
      target: { value: "resource-other" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "题库" }));
    fireEvent.click(screen.getByText("新增学习题目", { selector: "summary" }));
    const correctionSelectors = await screen.findAllByLabelText("更正上一版本");
    fireEvent.change(correctionSelectors[1], {
      target: { value: "question-original" },
    });

    expect(sourceSelectors[0]).toHaveValue("resource-original");
  });

  it("keeps a governance conflict in the current page with its specific reason", async () => {
    mocked.listResources.mockResolvedValue([submittedResource("admin-2")]);
    mocked.transitionResource.mockRejectedValue(
      new ApiClientError(
        409,
        "conflict",
        "当前数据状态已变化，请刷新后再试。",
        "脱敏和审核必须由非提交人按顺序完成",
      ),
    );
    render(<LearningGovernancePage />);

    fireEvent.click(
      (await screen.findAllByRole("button", { name: "查看详情：测试资源" }))[0],
    );
    fireEvent.change(await screen.findByLabelText("操作理由"), {
      target: { value: "完成脱敏检查" },
    });
    fireEvent.click(screen.getByRole("button", { name: "确认脱敏" }));

    await waitFor(() =>
      expect(
        screen.getByText("脱敏和审核必须由非提交人按顺序完成"),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByRole("heading", { name: "学习治理" }),
    ).toBeInTheDocument();
  });

  it("shows a retryable error instead of an empty category list when category loading fails", async () => {
    mocked.listCategories.mockRejectedValue(
      new ApiClientError(503, "request_failed", "分类治理服务暂时不可用"),
    );
    render(<LearningGovernancePage />);

    expect(
      await screen.findByText("分类治理服务暂时不可用"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重试" })).toBeInTheDocument();
  });

  it("offers category lifecycle actions and sends the administrator reason", async () => {
    mocked.listCategories.mockResolvedValue([
      {
        id: "category-pending",
        name: "安全基础",
        status: "pending",
        submitted_by_user_id: "learner-1",
        reviewed_by_user_id: null,
        created_at: "2026-08-05T00:00:00.000Z",
        updated_at: "2026-08-05T00:00:00.000Z",
      },
      {
        id: "category-enabled",
        name: "沟通技巧",
        status: "enabled",
        submitted_by_user_id: "learner-2",
        reviewed_by_user_id: "admin-1",
        created_at: "2026-08-04T00:00:00.000Z",
        updated_at: "2026-08-04T00:00:00.000Z",
      },
    ]);
    render(<LearningGovernancePage />);

    fireEvent.click(await screen.findByRole("button", { name: "分类词表" }));
    expect(await screen.findByText("安全基础")).toBeInTheDocument();
    expect(screen.getAllByText("沟通技巧").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "启用" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "驳回" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "停用" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("操作理由"), {
      target: { value: "分类符合新人课程结构" },
    });
    fireEvent.click(screen.getByRole("button", { name: "启用" }));

    await waitFor(() =>
      expect(mocked.transitionCategory).toHaveBeenCalledWith(
        "admin-session",
        "category-pending",
        "enable",
        "分类符合新人课程结构",
      ),
    );
  });
  it("filters records without changing lifecycle values or creating fake pages", async () => {
    mocked.listResources.mockResolvedValue([
      submittedResource("admin-2"),
      {
        ...submittedResource("admin-2"),
        id: "published",
        title: "已发布手册",
        lifecycle: {
          ...submittedResource("admin-2").lifecycle,
          state: "published",
        },
      },
    ]);
    render(<LearningGovernancePage />);
    const search = await screen.findByRole("searchbox", { name: "搜索资源" });
    fireEvent.change(search, { target: { value: "无匹配资源" } });
    expect(
      screen.getByText("没有符合筛选条件的资源。调整状态或清空搜索后重试。"),
    ).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "手册" } });
    fireEvent.change(screen.getByLabelText("治理状态"), {
      target: { value: "published" },
    });
    expect(
      screen.getAllByRole("button", { name: "查看详情：已发布手册" }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "查看详情：测试资源" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "下一页" }),
    ).not.toBeInTheDocument();
  });

  it("retains the reason after a failed review and renders full long content in details", async () => {
    const content = "长篇搜救规范正文，必须保留上下文。".repeat(300);
    mocked.listResources.mockResolvedValue([
      { ...submittedResource("admin-2"), content },
    ]);
    mocked.transitionResource.mockRejectedValue(
      new ApiClientError(0, "network_error", "网络连接失败"),
    );
    render(<LearningGovernancePage />);
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "查看详情：测试资源" }))[0],
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(content)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("操作理由"), {
      target: { value: "保留审核输入" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "确认脱敏" }));
    await within(dialog).findByText("网络连接失败");
    expect(within(dialog).getByLabelText("操作理由")).toHaveValue(
      "保留审核输入",
    );
    expect(mocked.transitionResource).toHaveBeenCalledWith(
      "admin-session",
      "resource-1",
      "deidentify",
      "保留审核输入",
    );
  });
});
