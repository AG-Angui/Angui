import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router";
import type { CaseDetail, CaseTask } from "../api/cases";
import { VolunteerWorkbench } from "./VolunteerWorkbench";

const api = vi.hoisted(() => ({
  listMyTasks: vi.fn(),
  listCases: vi.fn(),
  getCase: vi.fn(),
  updateTaskStatus: vi.fn(),
  getCaseMapView: vi.fn(),
  getTaskNavigation: vi.fn(),
  getTaskSafetyBriefing: vi.fn(),
  getCaseResourceConfiguration: vi.fn(),
  createClue: vi.fn(),
  uploadCaseAttachment: vi.fn(),
  getMyProfile: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("../api/cases", async (original) => ({
  ...(await original<typeof import("../api/cases")>()),
  ...api,
}));
vi.mock("../api/auth", async (original) => ({
  ...(await original<typeof import("../api/auth")>()),
  getMyProfile: api.getMyProfile,
}));
vi.mock("../auth/useAuth", () => ({
  useAuth: () => ({
    token: "synthetic-token",
    user: { id: "self", display_name: "合成志愿者" },
    logout: api.logout,
    isLoggingOut: false,
  }),
}));
vi.mock("../components/LocationConfirmationPicker", () => ({
  LocationConfirmationPicker: () => <p>授权定位控件</p>,
}));
const task = (
  id = "task-active",
  status: CaseTask["status"] = "active",
  caseId = "case-a",
): CaseTask => ({
  id,
  case_id: caseId,
  title: `合成任务 ${id}`,
  objective: "仅合成任务说明",
  source_clue_id: null,
  area_text: "合成区域",
  latitude: null,
  longitude: null,
  due_at: "2026-11-10T08:00:00Z",
  background: "合成背景",
  risk_level: "medium",
  risk_notes: "合成风险说明",
  safety_briefing: "先向指挥确认现场安全",
  expected_feedback: "记录已核对的事实",
  status,
  result_summary: null,
  assigned_volunteer_user_id: "self",
  assigned_at: "2026-11-09T08:00:00Z",
  collaborators: [],
  created_at: "2026-11-09T08:00:00Z",
  updated_at: "2026-11-09T08:00:00Z",
});
const detail = (id = "case-a"): CaseDetail => ({
  id,
  case_code: `AG-${id}`,
  status: "active",
  access_role: "volunteer",
  elder_profile: {
    id: "synthetic-profile",
    display_name: "合成对象",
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
  created_at: "2026-11-09T08:00:00Z",
  updated_at: "2026-11-09T08:00:00Z",
});
function Location() {
  return <output data-testid="location">{useLocation().search}</output>;
}
function mount(path = "/volunteer") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <VolunteerWorkbench tools={<p>保留完整协作业务</p>} />
      <Location />
    </MemoryRouter>,
  );
}
function nav(name: string) {
  return within(
    screen.getByRole("navigation", { name: "志愿者工作视图" }),
  ).getByRole("button", { name });
}
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  URL.createObjectURL = vi.fn(() => "blob:synthetic");
  URL.revokeObjectURL = vi.fn();
});
beforeEach(() => {
  vi.clearAllMocks();
  api.listMyTasks.mockResolvedValue([
    task(),
    task("task-assigned", "assigned"),
  ]);
  api.listCases.mockResolvedValue([
    {
      id: "case-a",
      access_role: "volunteer",
      case_code: "AG-case-a",
      display_name: "合成案件",
    },
  ]);
  api.getCase.mockImplementation((_token: string, id: string) =>
    Promise.resolve(detail(id)),
  );
  api.getCaseMapView.mockResolvedValue({ items: [], areas: [] });
  api.getTaskNavigation.mockResolvedValue({
    navigation_url: null,
    route_summary: "仅提供文字任务，无实时路线",
  });
  api.getTaskSafetyBriefing.mockResolvedValue({
    notices: ["合成规则安全提醒"],
  });
  api.getCaseResourceConfiguration.mockResolvedValue({
    attachment_max_image_bytes: 1024,
    attachment_max_per_case: 4,
  });
  api.getMyProfile.mockResolvedValue({
    display_name: "合成志愿者",
    team_name: null,
  });
  api.createClue.mockResolvedValue({ id: "synthetic-clue" });
  api.updateTaskStatus.mockImplementation(
    (_token: string, id: string, status: CaseTask["status"]) =>
      Promise.resolve(task(id, status)),
  );
});
describe("VolunteerWorkbench", () => {
  it("puts ongoing tasks before assigned tasks and does not load a map on home", async () => {
    mount();
    const cards = await screen.findAllByTestId("volunteer-task-card");
    expect(cards[0]).toHaveTextContent("合成任务 task-active");
    expect(cards[1]).toHaveTextContent("合成任务 task-assigned");
    expect(
      within(cards[0]).getByRole("button", { name: "打开任务地图" }),
    ).toBeEnabled();
    expect(api.getCaseMapView).not.toHaveBeenCalled();
    expect(screen.queryByRole("main")).toBeNull();
  });
  it("preserves selected task and report drafts across four views", async () => {
    mount("/volunteer?task=task-assigned&case=case-a");
    await screen.findAllByTestId("volunteer-task-card");
    fireEvent.click(nav("地图"));
    await waitFor(() =>
      expect(api.getCaseMapView).toHaveBeenCalledWith(
        "synthetic-token",
        "case-a",
      ),
    );
    expect(screen.queryByRole("link", { name: "开始导航" })).toBeNull();
    fireEvent.click(nav("上报"));
    const input = await screen.findByRole("textbox", { name: "线索描述" });
    fireEvent.change(input, { target: { value: "合成观察草稿" } });
    fireEvent.click(nav("我的"));
    expect(await screen.findByText("组织信息未提供")).toBeVisible();
    fireEvent.click(nav("上报"));
    expect(screen.getByRole("textbox", { name: "线索描述" })).toHaveValue(
      "合成观察草稿",
    );
    fireEvent.click(nav("任务"));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "task=task-assigned",
    );
  });
  it("uses only mine for task cards even when memberships are unavailable", async () => {
    api.listCases.mockRejectedValue(new Error("合成案件列表失败"));
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "合成案件列表失败",
    );
    expect(await screen.findAllByTestId("volunteer-task-card")).toHaveLength(2);
  });
  it("has an honest waiting state without an empty map", async () => {
    api.listMyTasks.mockResolvedValue([]);
    mount();
    expect(
      await screen.findByRole("heading", { name: "暂无本人任务" }),
    ).toBeVisible();
    expect(api.getCaseMapView).not.toHaveBeenCalled();
    fireEvent.click(nav("地图"));
    expect(
      screen.getByRole("heading", { name: "请先选择本人任务" }),
    ).toBeVisible();
  });
  it("performs actual task transitions and keeps failures recoverable", async () => {
    api.listMyTasks.mockResolvedValue([task("task-assigned", "assigned")]);
    api.updateTaskStatus.mockRejectedValueOnce(new Error("合成状态更新失败"));
    mount();
    const card = (await screen.findAllByTestId("volunteer-task-card"))[0];
    fireEvent.click(within(card).getByRole("button", { name: "确认接受任务" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "合成状态更新失败",
    );
    fireEvent.click(within(card).getByRole("button", { name: "确认接受任务" }));
    await waitFor(() =>
      expect(
        within(card).getByRole("button", { name: "开始执行任务" }),
      ).toBeEnabled(),
    );
    expect(api.updateTaskStatus).toHaveBeenLastCalledWith(
      "synthetic-token",
      "task-assigned",
      "accepted",
    );
  });
  it("preserves failed report input and submits only pending-review facts", async () => {
    api.createClue.mockRejectedValueOnce(new Error("合成提交失败"));
    mount("/volunteer?view=report&task=task-active");
    const input = await screen.findByRole("textbox", { name: "线索描述" });
    fireEvent.change(input, { target: { value: "合成现场观察" } });
    const submit = screen.getByRole("button", { name: "提交线索，等待审核" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent("合成提交失败");
    expect(input).toHaveValue("合成现场观察");
    fireEvent.click(submit);
    expect(
      await screen.findByText("线索已提交，等待人工审核；尚未成为已确认事实。"),
    ).toBeVisible();
    expect(api.createClue).toHaveBeenLastCalledWith(
      "synthetic-token",
      "case-a",
      expect.objectContaining({
        source: "volunteer",
        source_type: "field_report",
        content: "合成现场观察",
        attachment_ids: [],
        longitude: null,
        latitude: null,
      }),
    );
    expect(input).toHaveValue("");
  });
  it("does not submit before photo uploads finish, and supports upload retry", async () => {
    api.uploadCaseAttachment
      .mockRejectedValueOnce(new Error("合成上传失败"))
      .mockResolvedValueOnce({ id: "photo-a" });
    mount("/volunteer?view=report");
    const input = await screen.findByLabelText("添加线索照片");
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, {
      target: {
        files: [new File(["x"], "synthetic.png", { type: "image/png" })],
      },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "线索描述" }), {
      target: { value: "合成照片观察" },
    });
    fireEvent.click(screen.getByRole("button", { name: "提交线索，等待审核" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "请先完成所选照片上传",
    );
    expect(api.createClue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "上传此照片" }));
    await screen.findByText("合成上传失败");
    fireEvent.click(screen.getByRole("button", { name: "重试上传" }));
    await screen.findByText("已上传，待审核");
    fireEvent.click(screen.getByRole("button", { name: "提交线索，等待审核" }));
    await waitFor(() =>
      expect(api.createClue).toHaveBeenCalledWith(
        "synthetic-token",
        "case-a",
        expect.objectContaining({ attachment_ids: ["photo-a"] }),
      ),
    );
  });
  it("retries photo configuration without discarding a text draft", async () => {
    api.getCaseResourceConfiguration.mockRejectedValueOnce(
      new Error("合成配置读取失败"),
    );
    mount("/volunteer?view=report");
    const input = await screen.findByRole("textbox", { name: "线索描述" });
    fireEvent.change(input, { target: { value: "配置失败时保留的合成草稿" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "合成配置读取失败",
    );
    expect(screen.getByLabelText("添加线索照片")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "重试读取照片限制" }));
    await waitFor(() =>
      expect(screen.getByLabelText("添加线索照片")).toBeEnabled(),
    );
    expect(input).toHaveValue("配置失败时保留的合成草稿");
  });
  it("does not duplicate an in-flight report", async () => {
    let resolveReport!: (value: { id: string }) => void;
    api.createClue.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveReport = resolve;
        }),
    );
    mount("/volunteer?view=report");
    const input = await screen.findByRole("textbox", { name: "线索描述" });
    fireEvent.change(input, { target: { value: "合成单次提交" } });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "提交线索，等待审核" }),
      ).toBeEnabled(),
    );
    const form = screen.getByRole("form", { name: "现场线索上报" });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(api.createClue).toHaveBeenCalledTimes(1);
    resolveReport({ id: "synthetic-one-report" });
    await screen.findByText("线索已提交，等待人工审核；尚未成为已确认事实。");
  });
  it("switches cases without showing an earlier case's delayed response", async () => {
    let resolveFirst!: (value: CaseDetail) => void;
    api.listMyTasks.mockResolvedValue([]);
    api.listCases.mockResolvedValue([
      { id: "case-a", access_role: "volunteer", case_code: "AG-A" },
      { id: "case-b", access_role: "volunteer", case_code: "AG-B" },
    ]);
    api.getCase.mockImplementation((_token: string, id: string) =>
      id === "case-a"
        ? new Promise<CaseDetail>((resolve) => {
            resolveFirst = resolve;
          })
        : Promise.resolve(detail(id)),
    );
    mount("/volunteer?view=report");
    const select = await screen.findByRole("combobox", {
      name: "当前授权案件",
    });
    fireEvent.change(select, { target: { value: "case-b" } });
    await waitFor(() =>
      expect(api.getCase).toHaveBeenLastCalledWith("synthetic-token", "case-b"),
    );
    resolveFirst({ ...detail(), status: "archived" });
    fireEvent.change(await screen.findByRole("textbox", { name: "线索描述" }), {
      target: { value: "合成另一案件观察" },
    });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "提交线索，等待审核" }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "提交线索，等待审核" }));
    await waitFor(() =>
      expect(api.createClue).toHaveBeenCalledWith(
        "synthetic-token",
        "case-b",
        expect.any(Object),
      ),
    );
  });
});
