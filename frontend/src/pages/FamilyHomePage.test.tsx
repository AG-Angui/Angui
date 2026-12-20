import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CaseListItem,
  CasePublicProgress,
  PublicProgressItem,
} from "../api/cases";
import { FamilyHomePage } from "./FamilyHomePage";

const mocked = vi.hoisted(() => ({
  listCases: vi.fn(),
  listIntakeSessions: vi.fn(),
  getCasePublicProgress: vi.fn(),
  token: "family-token",
}));

vi.mock("../auth/useAuth", () => ({
  useAuth: () => ({ token: mocked.token }),
}));
vi.mock("../api/cases", () => ({
  listCases: (...args: unknown[]) => mocked.listCases(...args),
  getCasePublicProgress: (...args: unknown[]) =>
    mocked.getCasePublicProgress(...args),
}));
vi.mock("../api/intake", () => ({
  listIntakeSessions: (...args: unknown[]) =>
    mocked.listIntakeSessions(...args),
}));

const familyCase: CaseListItem = {
  id: "family-case",
  case_code: "AG-SYNTHETIC",
  status: "active",
  access_role: "family",
  display_name: "合成求助对象",
  last_seen_at: null,
  last_seen_location: "合成地点甲",
  created_at: "2026-11-08T00:00:00Z",
  updated_at: "2026-11-08T09:00:00Z",
};
const publicUpdate: PublicProgressItem = {
  clue_id: "public-update",
  progress_type: "confirmed_update",
  review_status: "confirmed",
  updated_at: "2026-11-08T08:30:00Z",
};
const progress: CasePublicProgress = {
  case_id: familyCase.id,
  status: "active",
  publication_status: "reviewed_public",
  generated_at: "2026-11-08T10:00:00Z",
  confirmed_progress: [],
  requested_family_information: [],
  safety_and_contact_reminders: [],
};
function renderPage() {
  return render(
    <MemoryRouter>
      <FamilyHomePage />
    </MemoryRouter>,
  );
}

describe("FamilyHomePage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocked.token = "family-token";
    mocked.listCases.mockResolvedValue([]);
    mocked.listIntakeSessions.mockResolvedValue([]);
    mocked.getCasePublicProgress.mockResolvedValue(progress);
  });

  it("offers a request entry immediately while records and draft are still loading", () => {
    mocked.listCases.mockReturnValue(new Promise(() => {}));
    mocked.listIntakeSessions.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(
      screen.getByRole("heading", { level: 1, name: "老人走失了？" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /开始求助/ })).toHaveAttribute(
      "href",
      "/family/intake",
    );
    expect(screen.getByLabelText("正在加载案件")).toBeInTheDocument();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
  });

  it("gives a family without a case a compact empty state and real help anchors", async () => {
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "还没有求助记录" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /开始求助/ })).toHaveAttribute(
      "href",
      "/family/intake",
    );
    expect(screen.getByRole("link", { name: /已有求助/ })).toHaveAttribute(
      "href",
      "#family-cases",
    );
    expect(screen.getAllByRole("link", { name: /求助说明/ })).toHaveLength(2);
    expect(
      screen.getByRole("complementary", { name: "求助说明" }),
    ).toHaveAttribute("id", "family-help");
    expect(mocked.listCases).toHaveBeenCalledWith("family-token");
    expect(mocked.getCasePublicProgress).not.toHaveBeenCalled();
  });

  it("shows only family records, fetching only their public progress and linking the existing clue form", async () => {
    mocked.listCases.mockResolvedValue([
      familyCase,
      {
        ...familyCase,
        id: "internal-case",
        access_role: "commander",
        display_name: "内部对象不可见",
        last_seen_location: "内部地点不可见",
      },
    ]);
    mocked.getCasePublicProgress.mockResolvedValue({
      ...progress,
      confirmed_progress: [publicUpdate],
      internal_notes: "内部字段不可见",
    });
    renderPage();
    expect(
      await screen.findByRole("heading", { name: familyCase.display_name }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/内部.*不可见/)).not.toBeInTheDocument();
    expect(
      screen.getByText(familyCase.last_seen_location!),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /查看公开进展/ })).toHaveAttribute(
      "href",
      "/family/cases/family-case",
    );
    expect(
      within(
        screen.getByRole("article", {
          name: `求助记录：${familyCase.display_name}`,
        }),
      ).getByRole("link", { name: "补充线索" }),
    ).toHaveAttribute("href", "/family/cases/family-case?section=clue");
    expect(await screen.findByText(/有已审核的公开更新/)).toBeInTheDocument();
    expect(mocked.getCasePublicProgress).toHaveBeenCalledTimes(1);
    expect(mocked.getCasePublicProgress).toHaveBeenCalledWith(
      "family-token",
      familyCase.id,
    );
    expect(screen.queryByText(/内部字段不可见/)).not.toBeInTheDocument();
  });

  it("does not derive progress from case timestamps and uses the latest confirmed public update", async () => {
    mocked.listCases.mockResolvedValue([familyCase]);
    mocked.getCasePublicProgress.mockResolvedValue({
      ...progress,
      confirmed_progress: [
        publicUpdate,
        {
          ...publicUpdate,
          clue_id: "older",
          updated_at: "2026-11-07T10:00:00Z",
        },
        {
          ...publicUpdate,
          clue_id: "unconfirmed",
          review_status: "needs_verification",
          updated_at: "2026-11-09T10:00:00Z",
        },
      ],
    });
    const { container } = renderPage();
    await screen.findByText(/有已审核的公开更新/);
    expect(container.querySelector("time")).toHaveAttribute(
      "datetime",
      publicUpdate.updated_at,
    );
    expect(container.querySelector("time")).not.toHaveAttribute(
      "datetime",
      familyCase.updated_at,
    );
  });

  it("does not invent progress when there are no public updates", async () => {
    mocked.listCases.mockResolvedValue([familyCase]);
    renderPage();
    expect(await screen.findByText("暂无已审核的公开更新")).toBeInTheDocument();
    expect(screen.queryByText(/已审核的公开更新 ·/)).not.toBeInTheDocument();
  });

  it("keeps the case entry on public progress failure and retries just that request", async () => {
    mocked.listCases.mockResolvedValue([familyCase]);
    mocked.getCasePublicProgress
      .mockRejectedValueOnce(new Error("synthetic-private-error"))
      .mockResolvedValue(progress);
    renderPage();
    expect(
      await screen.findByText("公开进展暂时无法读取。"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /查看公开进展/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重试公开进展" }));
    expect(await screen.findByText("暂无已审核的公开更新")).toBeInTheDocument();
    expect(mocked.listCases).toHaveBeenCalledTimes(1);
    expect(mocked.getCasePublicProgress).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByText("synthetic-private-error"),
    ).not.toBeInTheDocument();
  });

  it("continues a server draft with the existing encoded session query", async () => {
    mocked.listIntakeSessions.mockResolvedValue([
      {
        id: "draft & one",
        missing_fields: ["internal_field_name"],
        status: "collecting",
      },
    ]);
    renderPage();
    expect(
      await screen.findByRole("link", { name: /继续填写草稿/ }),
    ).toHaveAttribute("href", "/family/intake?session_id=draft%20%26%20one");
    expect(screen.queryByText("internal_field_name")).not.toBeInTheDocument();
  });

  it("does not confuse case failure with an empty record list and supports retry", async () => {
    mocked.listCases
      .mockRejectedValueOnce(new Error("private-error"))
      .mockResolvedValue([familyCase]);
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "暂时无法读取案件",
    );
    expect(
      screen.queryByRole("heading", { name: "还没有求助记录" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /重试案件/ }));
    expect(
      await screen.findByRole("heading", { name: familyCase.display_name }),
    ).toBeInTheDocument();
    expect(mocked.listIntakeSessions).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("loads cases independently of stalled drafts and lets a draft lookup fail safely", async () => {
    mocked.listCases.mockResolvedValue([familyCase]);
    mocked.listIntakeSessions
      .mockRejectedValueOnce(new Error("private-error"))
      .mockResolvedValue([{ id: "retry-draft" }]);
    renderPage();
    expect(
      await screen.findByRole("heading", { name: familyCase.display_name }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "暂时无法检查草稿",
    );
    expect(screen.getByRole("link", { name: /开始求助/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重试草稿" }));
    expect(
      await screen.findByRole("link", { name: /继续填写草稿/ }),
    ).toHaveAttribute("href", "/family/intake?session_id=retry-draft");
    expect(mocked.listCases).toHaveBeenCalledTimes(1);
  });

  it("shows active cases first, orders them by update, and keeps inactive records in history without clue actions", async () => {
    mocked.listCases.mockResolvedValue([
      {
        ...familyCase,
        id: "ended",
        display_name: "合成历史对象",
        status: "ended",
      },
      {
        ...familyCase,
        id: "older",
        display_name: "合成较早对象",
        updated_at: "2026-11-07T00:00:00Z",
      },
      familyCase,
    ]);
    renderPage();
    const cards = await screen.findAllByRole("article");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByRole("heading")).toHaveTextContent(
      familyCase.display_name,
    );
    expect(
      screen.queryByRole("heading", { name: "合成历史对象" }),
    ).not.toBeInTheDocument();
    const history = screen.getByText("历史求助（1）").closest("details")!;
    fireEvent.click(within(history).getByText(/历史求助/));
    const oldCard = await screen.findByRole("article", {
      name: "求助记录：合成历史对象",
    });
    expect(
      within(oldCard).queryByRole("link", { name: /补充线索/ }),
    ).not.toBeInTheDocument();
    expect(within(oldCard).getByText("已结束")).toBeInTheDocument();
  });

  it("clears previous session records and ignores late responses when the session changes", async () => {
    let resolveOldDraft!: (value: unknown) => void;
    mocked.listIntakeSessions
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOldDraft = resolve;
        }),
      )
      .mockResolvedValue([]);
    mocked.listCases.mockResolvedValueOnce([familyCase]).mockResolvedValue([]);
    const view = renderPage();
    await screen.findByRole("heading", { name: familyCase.display_name });
    mocked.token = "new-family-token";
    view.rerender(
      <MemoryRouter>
        <FamilyHomePage />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "还没有求助记录" });
    resolveOldDraft([{ id: "old-private-draft" }]);
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: familyCase.display_name }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("link", { name: /继续填写草稿/ }),
    ).not.toBeInTheDocument();
  });
});
