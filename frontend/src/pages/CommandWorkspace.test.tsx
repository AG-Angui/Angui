import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import type { CaseDetail, CaseTask, Clue } from "../api/cases";
import { CommandWorkspace } from "./CommandWorkspace";

const api = vi.hoisted(() => ({
  getCaseMapView: vi.fn(),
  getCaseSummary: vi.fn(),
  listCaseClues: vi.fn(),
  listCaseTasks: vi.fn(),
  listCaseMembers: vi.fn(),
  listTaskCollaborationLocations: vi.fn(),
  reviewClue: vi.fn(),
}));
vi.mock("../api/cases", () => api);
vi.mock("../auth/useAuth", () => ({
  useAuth: () => ({ user: { display_name: "合成指挥" } }),
}));

const clue = {
  id: "pending",
  case_id: "synthetic-case",
  status: "pending_review",
  source_type: "field_report",
  source: "合成来源",
  content: "合成待核验记录",
  reported_at: "2026-11-08T08:00:00Z",
  location_text: "合成入口",
  attachment_ids: [],
} as unknown as Clue;
const related = {
  ...clue,
  id: "related",
  status: "confirmed",
  content: "合成公交站记录",
} as Clue;
const detail = {
  id: "synthetic-case",
  case_code: "SYNTHETIC",
  status: "active",
  access_role: "commander",
  elder_profile: { display_name: "合成案件", age: 70 },
  clues: [clue, related],
  created_at: "2026-11-08T08:00:00Z",
  updated_at: "2026-11-08T08:00:00Z",
} as CaseDetail;
const task = {
  id: "task",
  title: "合成核验任务",
  status: "accepted",
  risk_level: "high",
  risk_notes: "不要进入危险区",
  safety_briefing: "人工联络确认",
  collaborators: [],
  assigned_volunteer_user_id: "volunteer",
} as unknown as CaseTask;
function mount() {
  const onRefresh = vi.fn();
  render(
    <MemoryRouter>
      <CommandWorkspace
        detail={detail}
        token="synthetic-token"
        tools={<button type="button">合成旧版工具</button>}
        onRefresh={onRefresh}
      />
    </MemoryRouter>,
  );
  return onRefresh;
}
function resize(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  });
  fireEvent(window, new Event("resize"));
}

beforeEach(() => {
  vi.resetAllMocks();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 1440,
  });
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
    this.querySelector<HTMLElement>("button")?.focus();
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  api.getCaseMapView.mockResolvedValue({ items: [], areas: [] });
  api.getCaseSummary.mockResolvedValue({
    confirmed_clues: [],
    pending_verification: [],
    current_focus: [],
    last_confirmed_information: null,
  });
  api.listCaseClues.mockResolvedValue({
    items: [clue],
    total: 1,
    page_size: 25,
  });
  api.listCaseTasks.mockResolvedValue({ items: [], total: 0 });
  api.listCaseMembers.mockResolvedValue([]);
  api.listTaskCollaborationLocations.mockResolvedValue([]);
});

describe("CommandWorkspace", () => {
  it("only mounts one tablet queue and preserves filters through resize and drawer close", async () => {
    mount();
    await screen.findByRole("button", { name: "查看详情与审核" });
    fireEvent.change(screen.getByLabelText("来源类型筛选"), {
      target: { value: "field_report" },
    });
    resize(1024);
    expect(screen.queryByLabelText("来源类型筛选")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("打开线索栏", { selector: "button" }));
    expect(screen.getAllByLabelText("来源类型筛选")).toHaveLength(1);
    expect(screen.getByLabelText("来源类型筛选")).toHaveValue("field_report");
    resize(1440);
    expect(screen.getAllByLabelText("来源类型筛选")).toHaveLength(1);
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "关闭详情",
      }),
    );
    expect(screen.getAllByLabelText("来源类型筛选")).toHaveLength(1);
  });

  it("keeps legacy tools inline rather than under a native modal top layer", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "案件操作" }));
    expect(
      screen.getByRole("region", { name: "案件操作与完整资料" }),
    ).toHaveFocus();
    expect(
      screen.getByRole("button", { name: "合成旧版工具" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("搜索线索")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "返回指挥工作台" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "案件操作" })).toHaveFocus(),
    );
  });

  it("discloses first-page task and safety scope without inventing telemetry", async () => {
    api.listCaseTasks.mockResolvedValue({ items: [task], total: 26 });
    api.listTaskCollaborationLocations.mockRejectedValue(
      new Error("synthetic unavailable"),
    );
    mount();
    expect(await screen.findByText(/已加载任务 1 \/ 26/)).toHaveTextContent(
      "不能据此判断全案任务或人员安全",
    );
    expect(
      await screen.findByText("部分位置回传暂不可用，请通过协作联络核实。"),
    ).toBeInTheDocument();
    expect(api.listTaskCollaborationLocations).toHaveBeenCalledWith(
      "synthetic-token",
      "task",
    );
    expect(
      screen.getByText(/电量、信号与自动告警尚无服务端数据/),
    ).toBeInTheDocument();
    expect(screen.getByText(/高风险 · 合成核验任务/)).toBeInTheDocument();
  });

  it("keeps map/summary failures explicit and retries the authorized services", async () => {
    api.getCaseMapView.mockRejectedValueOnce(new Error("合成地图失败"));
    api.getCaseSummary.mockRejectedValueOnce(new Error("合成摘要失败"));
    mount();
    expect(
      await screen.findByText("地图数据：合成地图失败"),
    ).toBeInTheDocument();
    expect(screen.getByText("实时案情：合成摘要失败")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重试工作台数据" }));
    await waitFor(() =>
      expect(
        screen.queryByText("地图数据：合成地图失败"),
      ).not.toBeInTheDocument(),
    );
    expect(api.getCaseMapView).toHaveBeenCalledTimes(2);
  });

  it("requires searchable same-case relationships and confirmation, preserves drafts on failure", async () => {
    api.reviewClue.mockRejectedValueOnce(new Error("合成冲突，请刷新核实"));
    const refresh = mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "查看详情与审核" }),
    );
    const review = screen.getByRole("dialog", { name: "线索详情与审核" });
    expect(within(review).getByRole("button", { name: "重复" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("审核理由"), {
      target: { value: "合成核验理由" },
    });
    fireEvent.change(screen.getByLabelText("搜索关联线索"), {
      target: { value: "公交站" },
    });
    expect(screen.getByLabelText("选择关联线索")).toHaveTextContent(
      "合成公交站记录",
    );
    fireEvent.change(screen.getByLabelText("选择关联线索"), {
      target: { value: "related" },
    });
    fireEvent.click(within(review).getByRole("button", { name: "重复" }));
    expect(api.reviewClue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认提交" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "合成冲突，请刷新核实",
    );
    expect(screen.getByLabelText("审核理由")).toHaveValue("合成核验理由");
    expect(screen.getByLabelText("选择关联线索")).toHaveValue("related");
    expect(refresh).not.toHaveBeenCalled();
    api.reviewClue.mockResolvedValue({ ...clue, status: "duplicate" });
    fireEvent.click(within(review).getByRole("button", { name: "重复" }));
    fireEvent.click(screen.getByRole("button", { name: "确认提交" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(api.reviewClue).toHaveBeenLastCalledWith(
      "synthetic-token",
      "pending",
      {
        status: "duplicate",
        reason: "合成核验理由",
        related_clue_id: "related",
        relationship_type: "duplicate_of",
      },
    );
  });

  it("does not mount a hidden mobile map or duplicate map controls", async () => {
    resize(390);
    mount();
    await act(async () => {});
    expect(screen.queryByLabelText("地图对象筛选")).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByText("打开案件地图与位置列表", { selector: "button" }),
    );
    expect(screen.getAllByLabelText("地图对象筛选")).toHaveLength(1);
    resize(1440);
    expect(screen.getAllByLabelText("地图对象筛选")).toHaveLength(1);
  });
});
