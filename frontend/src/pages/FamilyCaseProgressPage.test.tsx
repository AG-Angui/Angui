import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CaseDetail } from "../api/cases";
import { FamilyCaseProgressPage } from "./FamilyCaseProgressPage";

const mocked = vi.hoisted(() => ({
  auth: { token: "family-token" },
  getCase: vi.fn(),
  getCasePublicProgress: vi.fn(),
  getCaseResourceConfiguration: vi.fn(),
  createClue: vi.fn(),
  createCasePlace: vi.fn(),
  downloadCaseAttachment: vi.fn(),
  updateElderProfile: vi.fn(),
  uploadCaseAttachment: vi.fn(),
}));

vi.mock("../auth/useAuth", () => ({ useAuth: () => mocked.auth }));
vi.mock("../api/cases", () => ({
  listCaseLocations: vi.fn().mockResolvedValue([]),
  getCase: (...args: unknown[]) => mocked.getCase(...args),
  getCasePublicProgress: (...args: unknown[]) =>
    mocked.getCasePublicProgress(...args),
  getCaseResourceConfiguration: (...args: unknown[]) =>
    mocked.getCaseResourceConfiguration(...args),
  createClue: (...args: unknown[]) => mocked.createClue(...args),
  createCasePlace: (...args: unknown[]) => mocked.createCasePlace(...args),
  downloadCaseAttachment: (...args: unknown[]) =>
    mocked.downloadCaseAttachment(...args),
  updateElderProfile: (...args: unknown[]) =>
    mocked.updateElderProfile(...args),
  uploadCaseAttachment: (...args: unknown[]) =>
    mocked.uploadCaseAttachment(...args),
}));

const detail: CaseDetail = {
  id: "case-1",
  case_code: "AG-CASE-1",
  status: "active",
  access_role: "family",
  elder_profile: {
    id: "profile-1",
    display_name: "王奶奶",
    age: 82,
    gender: "女",
    physical_description: "戴眼镜",
    clothing_description: "蓝外套",
    health_notes: null,
    last_seen_at: "2026-08-10T00:00:00Z",
    last_seen_location: "南门",
    mobility_notes: null,
    transportation_ability: null,
    frequent_locations: null,
    behavior_habits: null,
    suspicious_motive: null,
  },
  clues: [],
  places: [
    {
      id: "place-1",
      case_id: "case-1",
      name: "社区公园",
      place_type: "frequent",
      address: "社区公园",
      longitude: null,
      latitude: null,
      source: "family",
      visibility: "confirmed",
      review_status: "confirmed",
      created_at: "2026-08-10T00:00:00Z",
      updated_at: "2026-08-10T00:00:00Z",
      is_own_submission: true,
    },
  ],
  attachments: [],
  created_at: "2026-08-10T00:00:00Z",
  updated_at: "2026-08-10T00:00:00Z",
};

const detailWithAttachment: CaseDetail = {
  ...detail,
  attachments: [
    {
      id: "attachment-1",
      case_id: "case-1",
      original_filename: "family-photo.png",
      content_type: "image/png",
      byte_size: 32,
      source: "family",
      review_status: "pending_review",
      created_at: "2026-08-10T00:00:00Z",
      updated_at: "2026-08-10T00:00:00Z",
      is_own_submission: true,
    },
  ],
};

function renderPage(path = "/family/cases/case-1") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/family/cases/:caseId"
          element={<FamilyCaseProgressPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("FamilyCaseProgressPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.getCase.mockResolvedValue(detail);
    mocked.getCasePublicProgress.mockResolvedValue({
      case_id: "case-1",
      status: "active",
      publication_status: "reviewed_public",
      generated_at: "2026-08-10T00:00:00Z",
      confirmed_progress: [
        {
          clue_id: "clue-public",
          progress_type: "confirmed_update",
          review_status: "confirmed",
          updated_at: "2026-08-10T00:00:00Z",
        },
      ],
      requested_family_information: [],
      safety_and_contact_reminders: ["如有紧急情况请联系当地警方。"],
    });
    mocked.getCaseResourceConfiguration.mockResolvedValue({
      attachment_max_image_bytes: 5 * 1024 * 1024,
      attachment_max_per_case: 10,
      case_place_types: ["frequent"],
    });
    mocked.createClue.mockResolvedValue({});
    mocked.updateElderProfile.mockResolvedValue(detail);
  });

  it("isolates a late response when navigating to another case", async () => {
    let resolveFirst!: (value: CaseDetail) => void;
    mocked.getCase.mockImplementation((_token: string, id: string) =>
      id === "case-1"
        ? new Promise<CaseDetail>((resolve) => {
            resolveFirst = resolve;
          })
        : Promise.resolve({ ...detail, id, case_code: "AG-SYNTHETIC-SECOND" }),
    );
    render(
      <MemoryRouter initialEntries={["/family/cases/case-1"]}>
        <Link to="/family/cases/case-2">切换合成案件</Link>
        <Routes>
          <Route
            path="/family/cases/:caseId"
            element={<FamilyCaseProgressPage />}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(mocked.getCase).toHaveBeenCalledWith("family-token", "case-1"),
    );
    fireEvent.click(screen.getByRole("link", { name: "切换合成案件" }));
    expect(await screen.findByText(/案件 AG-SYNTHETIC-SECOND/)).toBeVisible();
    await act(async () => {
      resolveFirst(detail);
    });
    expect(screen.getByText(/案件 AG-SYNTHETIC-SECOND/)).toBeVisible();
    expect(screen.queryByText(/案件 AG-CASE-1/)).toBeNull();
  });

  it("shows reviewed public progress without leaking internal clue content", async () => {
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "公开进展" }),
    ).toBeInTheDocument();
    expect(screen.getByText("已审核的进展更新")).toBeInTheDocument();
    expect(
      screen.getByText(/提交的资料、地点和线索会先进入人工审核/),
    ).toBeInTheDocument();
    expect(screen.queryByText("secret internal clue")).not.toBeInTheDocument();
  });

  it("orders only confirmed public API events newest first and keeps review separate from case status", async () => {
    mocked.getCase.mockResolvedValue({
      ...detail,
      clues: [
        {
          id: "internal",
          content: "secret internal clue",
          status: "confirmed",
          attachment_ids: ["attachment-1"],
        },
      ],
    });
    mocked.getCasePublicProgress.mockResolvedValue({
      case_id: "case-1",
      status: "resolved",
      publication_status: "reviewed_public",
      generated_at: "2026-11-09T23:59:00Z",
      confirmed_progress: [
        {
          clue_id: "old",
          progress_type: "confirmed_update",
          review_status: "confirmed",
          updated_at: "2026-11-08T08:00:00Z",
        },
        {
          clue_id: "latest",
          progress_type: "confirmed_update",
          review_status: "confirmed",
          updated_at: "2026-11-09T08:00:00Z",
        },
        {
          clue_id: "not-public",
          progress_type: "family_follow_up",
          review_status: "pending_review",
          updated_at: "2026-11-10T08:00:00Z",
        },
      ],
      requested_family_information: [
        {
          clue_id: "own-pending",
          progress_type: "family_follow_up",
          review_status: "pending_review",
          updated_at: "2026-11-08T09:00:00Z",
        },
        {
          clue_id: "own-follow-up",
          progress_type: "family_follow_up",
          review_status: "needs_verification",
          updated_at: "2026-11-08T10:00:00Z",
        },
      ],
      safety_and_contact_reminders: [],
    });
    const { container } = renderPage();
    const timeline = await screen.findByRole("list", {
      name: "已审核公开进展时间线",
    });
    const events = within(timeline).getAllByRole("listitem");
    expect(events).toHaveLength(2);
    expect(events[0].querySelector("time")).toHaveAttribute(
      "datetime",
      "2026-11-09T08:00:00Z",
    );
    expect(events[1].querySelector("time")).toHaveAttribute(
      "datetime",
      "2026-11-08T08:00:00Z",
    );
    expect(screen.getByLabelText("案件状态摘要")).toHaveTextContent("已找到");
    expect(screen.getByText("本人线索待人工审核")).toBeInTheDocument();
    expect(screen.getByText("本人线索待核实")).toBeInTheDocument();
    expect(screen.getByText(/等待审核不等于需要重新提交/)).toBeInTheDocument();
    expect(screen.queryByText("secret internal clue")).not.toBeInTheDocument();
    expect(within(timeline).queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(container.querySelectorAll("main")).toHaveLength(0);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByText(/暂不提供事件正文、发布人或关联附件/),
    ).toBeInTheDocument();
  });

  it("shows an honest empty state and retries an initial read error", async () => {
    mocked.getCasePublicProgress.mockRejectedValueOnce(new Error("offline"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("暂时无法读取");
    fireEvent.click(screen.getByRole("button", { name: "重试加载" }));
    expect(
      await screen.findByRole("heading", { name: "公开进展" }),
    ).toBeInTheDocument();
    expect(mocked.getCasePublicProgress).toHaveBeenCalledTimes(2);
  });

  it("does not manufacture timeline milestones when there are no public events", async () => {
    mocked.getCasePublicProgress.mockResolvedValue({
      case_id: "case-1",
      status: "active",
      publication_status: "reviewed_public",
      generated_at: "2026-11-09T23:59:00Z",
      confirmed_progress: [],
      requested_family_information: [],
      safety_and_contact_reminders: [],
    });
    renderPage();
    expect(
      await screen.findByText(
        "目前还没有新的公开进展。审核完成后会在这里更新。",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "已审核公开进展时间线" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("暂无已审核的公开进展，请留意后续更新。"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/受理成功|正在搜寻|已完成.*%/),
    ).not.toBeInTheDocument();
  });

  it("keeps a failed clue submission and allows retry without claiming it is public", async () => {
    mocked.createClue.mockRejectedValueOnce(new Error("offline"));
    renderPage("/family/cases/case-1?section=clue");
    const input = await screen.findByRole("textbox", { name: "新线索内容" });
    fireEvent.change(input, { target: { value: "合成可核对观察" } });
    fireEvent.change(screen.getByLabelText("受控原始记录引用"), {
      target: { value: "synthetic-reference" },
    });
    fireEvent.click(screen.getByRole("button", { name: "提交线索" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "线索暂时没有提交成功",
    );
    expect(input).toHaveValue("合成可核对观察");
    expect(screen.getByLabelText("受控原始记录引用")).toHaveValue(
      "synthetic-reference",
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "提交线索" }));
    expect(
      await screen.findByText("线索已提交，正在等待人工审核。"),
    ).toHaveAttribute("role", "status");
    expect(input).toHaveValue("");
    expect(mocked.createClue).toHaveBeenCalledTimes(2);
  });

  it("preserves unsaved profile corrections across refresh and failed save", async () => {
    mocked.updateElderProfile.mockRejectedValueOnce(new Error("offline"));
    renderPage();
    await screen.findByRole("heading", { name: "公开进展" });
    fireEvent.click(screen.getByRole("button", { name: /补充或更正人物资料/ }));
    fireEvent.change(screen.getByLabelText("体貌"), {
      target: { value: "合成长内容更正".repeat(20) },
    });
    mocked.getCase.mockResolvedValue({
      ...detail,
      elder_profile: { ...detail.elder_profile },
    });
    fireEvent.click(screen.getByRole("button", { name: "刷新进展" }));
    await waitFor(() => expect(mocked.getCase).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("体貌")).toHaveValue(
      "合成长内容更正".repeat(20),
    );
    fireEvent.click(screen.getByRole("button", { name: "保存人物摘要" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "人物摘要暂时无法保存",
    );
    expect(screen.getByLabelText("体貌")).toHaveValue(
      "合成长内容更正".repeat(20),
    );
  });

  it("retains selected photo on upload failure for a second attempt", async () => {
    mocked.uploadCaseAttachment
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({});
    renderPage();
    const picker = await screen.findByLabelText("选择图片");
    const file = new File(["synthetic-image"], "synthetic.png", {
      type: "image/png",
    });
    fireEvent.change(picker, { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "上传图片" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("图片未能提交");
    expect(screen.getByRole("button", { name: "上传图片" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "上传图片" }));
    expect(
      await screen.findByText("图片已提交，正在等待人工审核。"),
    ).toHaveAttribute("role", "status");
    expect(mocked.uploadCaseAttachment).toHaveBeenLastCalledWith(
      "family-token",
      "case-1",
      file,
      5 * 1024 * 1024,
    );
  });

  it("opens and focuses the existing clue form from the homepage shortcut", async () => {
    renderPage("/family/cases/case-1?section=clue");
    const input = await screen.findByRole("textbox", { name: "新线索内容" });
    await waitFor(() => expect(input).toHaveFocus());
    expect(mocked.createClue).not.toHaveBeenCalled();
  });

  it("submits a supplementary family clue through the safe public action", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "公开进展" });
    fireEvent.click(screen.getByRole("button", { name: /提交一条新线索/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "新线索内容" }), {
      target: { value: "在社区公园附近看到相似衣着" },
    });
    fireEvent.click(screen.getByRole("button", { name: "提交线索" }));
    await waitFor(() =>
      expect(mocked.createClue).toHaveBeenCalledWith(
        "family-token",
        "case-1",
        expect.objectContaining({
          source: "family",
          source_type: "manual_report",
          content: "在社区公园附近看到相似衣着",
          location_precision: null,
        }),
      ),
    );
  });

  it("saves corrected family profile fields without exposing operational controls", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "公开进展" });
    fireEvent.click(screen.getByRole("button", { name: /补充或更正人物资料/ }));
    fireEvent.change(screen.getByLabelText("年龄"), {
      target: { value: "83" },
    });
    fireEvent.change(screen.getByLabelText("体貌"), {
      target: { value: "佩戴深色眼镜" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存人物摘要" }));

    await waitFor(() =>
      expect(mocked.updateElderProfile).toHaveBeenCalledWith(
        "family-token",
        "case-1",
        expect.objectContaining({
          age: 83,
          physical_description: "佩戴深色眼镜",
        }),
      ),
    );
  });

  it("downloads a family-owned attachment into a local preview", async () => {
    mocked.getCase.mockResolvedValue(detailWithAttachment);
    mocked.downloadCaseAttachment.mockResolvedValue(
      new Blob(["private preview"], { type: "image/png" }),
    );
    const createObjectUrl = vi.fn(() => "blob:private-case-photo");
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectUrl,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });

    renderPage();
    expect(
      await screen.findByRole("img", { name: "family-photo.png 预览" }),
    ).toHaveAttribute("src", "blob:private-case-photo");
    expect(mocked.downloadCaseAttachment).toHaveBeenCalledWith(
      "family-token",
      "case-1",
      "attachment-1",
    );
  });

  it("submits a place with selected coordinates", async () => {
    mocked.createCasePlace.mockResolvedValue({});
    renderPage();
    await screen.findByRole("heading", { name: "常去地点" });
    expect(screen.getByLabelText("经度")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("纬度")).toHaveAttribute(
      "inputmode",
      "decimal",
    );
    fireEvent.change(screen.getByLabelText("地点名称"), {
      target: { value: "社区花园" },
    });
    fireEvent.change(screen.getByLabelText("文字地址"), {
      target: { value: "虹桥路 100 号" },
    });
    fireEvent.change(screen.getByLabelText("经度"), {
      target: { value: "121.41" },
    });
    fireEvent.change(screen.getByLabelText("纬度"), {
      target: { value: "31.21" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "提交地点" }).closest("form")!,
    );

    await waitFor(() =>
      expect(mocked.createCasePlace).toHaveBeenCalledWith(
        "family-token",
        "case-1",
        expect.objectContaining({
          name: "社区花园",
          address: "虹桥路 100 号",
          longitude: 121.41,
          latitude: 31.21,
        }),
      ),
    );
  });

  it("keeps incomplete coordinate input visible and rejects it on submit", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "常去地点" });
    fireEvent.change(screen.getByLabelText("地点名称"), {
      target: { value: "社区花园" },
    });
    fireEvent.change(screen.getByLabelText("文字地址"), {
      target: { value: "虹桥路 100 号" },
    });
    fireEvent.change(screen.getByLabelText("经度"), { target: { value: "-" } });
    expect(screen.getByLabelText("经度")).toHaveValue("-");
    fireEvent.change(screen.getByLabelText("经度"), {
      target: { value: "121." },
    });
    expect(screen.getByLabelText("经度")).toHaveValue("121.");

    fireEvent.change(screen.getByLabelText("经度"), { target: { value: "-" } });
    fireEvent.change(screen.getByLabelText("纬度"), {
      target: { value: "31.21" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "提交地点" }).closest("form")!,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "经度和纬度必须是有效数字。",
    );
    expect(mocked.createCasePlace).not.toHaveBeenCalled();
  });
});
