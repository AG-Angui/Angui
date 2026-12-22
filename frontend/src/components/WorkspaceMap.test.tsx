import { useState } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CaseMapArea, CaseMember, CaseTask, Clue } from "../api/cases";
import { WorkspaceMap } from "./WorkspaceMap";

const api = vi.hoisted(() => ({
  createCaseMapArea: vi.fn(),
  updateCaseMapArea: vi.fn(),
  reviewCaseMapArea: vi.fn(),
  createCaseTask: vi.fn(),
}));
const provider = vi.hoisted(() => ({ useAMap: vi.fn() }));
vi.mock("../api/cases", () => api);
vi.mock("../hooks/useAMap", () => provider);

const task = { id: "task-1", title: "步道搜索", status: "active" } as CaseTask;
const member = {
  user_id: "vol-1",
  display_name: "志愿队员",
  case_role: "volunteer",
} as CaseMember;
const clue = {
  id: "clue-1",
  status: "confirmed",
  content: "步道入口确认",
} as Clue;
const area: CaseMapArea = {
  id: "area-1",
  case_id: "case-1",
  task_id: task.id,
  title: "实搜步道",
  status: "candidate",
  area_type: "searched",
  description: "现场沿步道查看",
  clue_id: null,
  created_by_user_id: "vol-1",
  version: 1,
  shape: "polygon",
  vertices: [
    { vertex_order: 0, longitude: 120, latitude: 30 },
    { vertex_order: 1, longitude: 120.01, latitude: 30 },
    { vertex_order: 2, longitude: 120, latitude: 30.01 },
  ],
  starts_at: null,
  ends_at: null,
  created_at: "2026-12-20T10:30:00Z",
  updated_at: "2026-12-20T10:30:00Z",
};

function AreaMap({
  role,
  initial,
}: {
  role: "volunteer" | "commander";
  initial?: CaseMapArea;
}) {
  const [record, update] = useState(initial);
  return (
    <WorkspaceMap
      items={[]}
      areas={record ? [record] : []}
      selectedId={null}
      onSelect={vi.fn()}
      viewportKey="test:map"
      collaboration={{
        caseId: "case-1",
        token: "fixture-token",
        userId: "vol-1",
        role,
        task,
        members: [member],
        clues: [clue],
        canWrite: true,
        onChanged: update,
        refresh: vi.fn(),
      }}
    />
  );
}

describe("WorkspaceMap coordination", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VITE_AMAP_JS_API_KEY", "");
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute("open");
    };
  });

  it("accepts authorized coordinates when the map is unavailable and resubmits the volunteer's returned report in place", async () => {
    api.createCaseMapArea.mockResolvedValue(area);
    const returned = {
      ...area,
      status: "rejected" as const,
      version: 2,
      review_reason: "补充步道东口",
    };
    const view = render(<AreaMap role="volunteer" />);
    fireEvent.click(screen.getByRole("button", { name: "汇报实搜范围" }));
    fireEvent.change(screen.getByLabelText("多边形坐标"), {
      target: { value: "120,30\n120.01,30\n120,30.01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "提交指挥审核" }));
    await screen.findByRole("dialog", { name: "实搜步道" });
    expect(api.createCaseMapArea).toHaveBeenCalledWith(
      "fixture-token",
      "case-1",
      expect.objectContaining({
        task_id: task.id,
        area_type: "searched",
        shape: "polygon",
        vertices: area.vertices.map(({ longitude, latitude }) => ({
          longitude,
          latitude,
        })),
      }),
    );
    view.unmount();

    api.updateCaseMapArea.mockResolvedValue({ ...area, version: 3 });
    render(<AreaMap role="volunteer" initial={returned} />);
    fireEvent.click(screen.getByText("区域列表（1）"));
    fireEvent.click(screen.getByRole("button", { name: /实搜步道/ }));
    expect(screen.getByText("补充步道东口")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "修改并重新提交" }));
    fireEvent.click(screen.getByRole("button", { name: "提交指挥审核" }));
    await waitFor(() =>
      expect(api.updateCaseMapArea).toHaveBeenCalledWith(
        "fixture-token",
        "case-1",
        area.id,
        expect.objectContaining({ expected_version: 2, task_id: task.id }),
      ),
    );
  });

  it("returns a pending report using its version and shows the saved review reason", async () => {
    api.reviewCaseMapArea.mockResolvedValue({
      ...area,
      status: "rejected",
      version: 2,
      review_reason: "补充起点",
    });
    render(<AreaMap role="commander" initial={area} />);
    fireEvent.click(screen.getByText("区域列表（1）"));
    fireEvent.click(screen.getByRole("button", { name: /实搜步道/ }));
    expect(screen.getByRole("button", { name: "退回修改" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("审核意见"), {
      target: { value: "补充起点" },
    });
    fireEvent.click(screen.getByRole("button", { name: "退回修改" }));
    expect(
      await screen.findByText("补充起点", { selector: "dd" }),
    ).toBeInTheDocument();
    expect(api.reviewCaseMapArea).toHaveBeenCalledWith(
      "fixture-token",
      "case-1",
      "area-1",
      { expected_version: 1, action: "return", reason: "补充起点" },
    );
    expect(
      screen.queryByRole("button", { name: "审核通过" }),
    ).not.toBeInTheDocument();
  });

  it("dispatches from the saved search area in one task creation request", async () => {
    const search = {
      ...area,
      status: "approved" as const,
      area_type: "search" as const,
      task_id: null,
      title: "步道搜索区",
      version: 4,
    };
    api.createCaseTask.mockResolvedValue(task);
    render(<AreaMap role="commander" initial={search} />);
    fireEvent.click(screen.getByText("区域列表（1）"));
    fireEvent.click(screen.getByRole("button", { name: /步道搜索区/ }));
    fireEvent.click(screen.getByRole("button", { name: "从搜索区派发任务" }));
    const dialog = within(screen.getByRole("dialog", { name: "派发搜索任务" }));
    fireEvent.change(dialog.getByLabelText("关联的已确认线索"), {
      target: { value: clue.id },
    });
    fireEvent.change(dialog.getByLabelText("接收任务的志愿者"), {
      target: { value: member.user_id },
    });
    fireEvent.change(dialog.getByLabelText("截止时间"), {
      target: { value: "2026-12-21T09:30" },
    });
    for (const label of [
      "任务目标",
      "背景说明",
      "风险说明",
      "安全简报",
      "预期反馈",
    ]) {
      fireEvent.change(dialog.getByLabelText(label), {
        target: { value: `合成内容·${label}` },
      });
    }
    fireEvent.click(dialog.getByRole("button", { name: "确认派发" }));
    expect(
      await screen.findByText("搜索任务已派发，区域已关联。"),
    ).toBeInTheDocument();
    expect(api.createCaseTask).toHaveBeenCalledExactlyOnceWith(
      "fixture-token",
      "case-1",
      expect.objectContaining({
        map_area_id: search.id,
        map_area_expected_version: 4,
        volunteer_user_id: member.user_id,
        source_clue_id: clue.id,
      }),
    );
    expect(api.updateCaseMapArea).not.toHaveBeenCalled();
  });

  it("uses map clicks for a draft, supports undo and measures distance and area without persisting them", () => {
    vi.stubEnv("VITE_AMAP_JS_API_KEY", "amap-test-key");
    const handlers = new Map<string, (event: unknown) => void>();
    class Overlay {
      setMap = vi.fn();
      on = vi.fn();
    }
    provider.useAMap.mockReturnValue({
      map: {
        on: (name: string, handle: (event: unknown) => void) =>
          handlers.set(name, handle),
        off: (name: string) => handlers.delete(name),
        setFitView: vi.fn(),
      },
      AMap: { Marker: Overlay, Polyline: Overlay, Polygon: Overlay },
      loading: false,
      error: null,
    });
    const clickMap = (lng: number, lat: number) =>
      act(() => handlers.get("click")?.({ lnglat: { lng, lat } }));
    render(<AreaMap role="commander" />);
    fireEvent.click(screen.getByRole("button", { name: "绘制多边形" }));
    clickMap(120, 30);
    clickMap(120.01, 30);
    clickMap(120, 30.01);
    expect(
      screen.getByRole("button", { name: "填写并保存" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "撤销" }));
    expect(
      screen.getByRole("button", { name: "输入坐标" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    fireEvent.click(screen.getByRole("button", { name: "测量" }));
    clickMap(120, 30);
    clickMap(120, 30.01);
    const measurement = within(screen.getByLabelText("测量工具"));
    expect(measurement.getByText("1.11 公里")).toBeInTheDocument();
    fireEvent.change(measurement.getByLabelText("测量方式"), {
      target: { value: "polygon" },
    });
    clickMap(120.01, 30.01);
    expect(measurement.getByText(/^\d+ 平方米$/)).not.toHaveTextContent(/^0 /);
    expect(api.createCaseMapArea).not.toHaveBeenCalled();
  });
});
