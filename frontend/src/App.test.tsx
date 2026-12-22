import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import type { AuthContextValue } from "./auth/auth-context";
import type { GlobalCapability } from "./api/auth";

const mocked = vi.hoisted(() => ({
  auth: null as AuthContextValue | null,
  listCases: vi.fn().mockResolvedValue([]),
  listCommandIntake: vi.fn().mockResolvedValue([]),
  listAdminArchiveDrafts: vi.fn().mockResolvedValue([]),
  listMyTasks: vi.fn().mockResolvedValue([]),
  getCase: vi.fn(),
  getCaseResourceConfiguration: vi.fn(),
  listLearningResources: vi.fn().mockResolvedValue([]),
  listLearningAnswers: vi.fn().mockResolvedValue([]),
  listWrongLearningAnswers: vi.fn().mockResolvedValue([]),
  getLearningProgress: vi.fn().mockResolvedValue({
    answered_questions: 0,
    total_answers: 0,
    correct_answers: 0,
    accuracy: 0,
    latest_answered_at: null,
  }),
  searchLearningKnowledge: vi.fn().mockResolvedValue({ results: [] }),
  getPublicPreventionCard: vi.fn().mockResolvedValue(null),
  listLearningQuestions: vi.fn().mockResolvedValue([]),
  listLearningCategories: vi.fn().mockResolvedValue([]),
  listManagedLearningResources: vi.fn().mockResolvedValue([]),
  listManagedLearningQuestions: vi.fn().mockResolvedValue([]),
  listManagedLearningCategories: vi.fn().mockResolvedValue([]),
  listKnowledgeBases: vi.fn().mockResolvedValue([]),
}));

vi.mock("./auth/useAuth", () => ({ useAuth: () => mocked.auth }));
vi.mock("./api/intake", () => ({
  listIntakeSessions: vi.fn().mockResolvedValue([]),
}));
vi.mock("./api/accessRequests", () => ({
  listAccessRequests: vi.fn().mockResolvedValue([]),
}));
vi.mock("./api/cases", () => ({
  listCommandIntake: (...args: unknown[]) => mocked.listCommandIntake(...args),
  listAdminArchiveDrafts: (...args: unknown[]) =>
    mocked.listAdminArchiveDrafts(...args),
  listMyTasks: (...args: unknown[]) => mocked.listMyTasks(...args),
  listCases: (...args: unknown[]) => mocked.listCases(...args),
  getCase: (...args: unknown[]) => mocked.getCase(...args),
  createCase: vi.fn(),
  createClue: vi.fn(),
  addCaseMember: vi.fn(),
  reviewClue: vi.fn(),
  updateCaseStatus: vi.fn(),
  updateElderProfile: vi.fn(),
  getCaseResourceConfiguration: (...args: unknown[]) =>
    mocked.getCaseResourceConfiguration(...args),
}));
vi.mock("./components/ServiceStatus", () => ({
  ServiceStatus: () => <span>服务状态</span>,
}));
vi.mock("./api/learning", () => ({
  listLearningResources: (...args: unknown[]) =>
    mocked.listLearningResources(...args),
  listLearningAnswers: (...args: unknown[]) =>
    mocked.listLearningAnswers(...args),
  listWrongLearningAnswers: (...args: unknown[]) =>
    mocked.listWrongLearningAnswers(...args),
  getLearningProgress: (...args: unknown[]) =>
    mocked.getLearningProgress(...args),
  searchLearningKnowledge: (...args: unknown[]) =>
    mocked.searchLearningKnowledge(...args),
  getPublicPreventionCard: (...args: unknown[]) =>
    mocked.getPublicPreventionCard(...args),
  listLearningQuestions: (...args: unknown[]) =>
    mocked.listLearningQuestions(...args),
  listLearningCategories: (...args: unknown[]) =>
    mocked.listLearningCategories(...args),
  listManagedLearningResources: (...args: unknown[]) =>
    mocked.listManagedLearningResources(...args),
  listManagedLearningQuestions: (...args: unknown[]) =>
    mocked.listManagedLearningQuestions(...args),
  listManagedLearningCategories: (...args: unknown[]) =>
    mocked.listManagedLearningCategories(...args),
  askKnowledge: vi.fn(),
  listKnowledgeBases: (...args: unknown[]) =>
    mocked.listKnowledgeBases(...args),
  createKnowledgeBase: vi.fn(),
  previewKnowledgeImport: vi.fn(),
  confirmKnowledgeImport: vi.fn(),
  cancelKnowledgeImport: vi.fn(),
  createKnowledgeItem: vi.fn(),
  listKnowledgeItems: vi.fn(),
  transitionKnowledgeItem: vi.fn(),
  submitLearningAnswer: vi.fn(),
}));

function setAuth(
  accountType: NonNullable<AuthContextValue["user"]>["account_type"] | null,
  globalCapabilities: readonly GlobalCapability[] = [],
) {
  mocked.auth = {
    token: accountType ? "test-session" : null,
    user: accountType
      ? {
          id: `${accountType}-1`,
          email: `${accountType}@demo.invalid`,
          display_name: "模拟用户",
          account_type: accountType,
          global_capabilities: [...globalCapabilities],
        }
      : null,
    isLoading: false,
    isLoggingOut: false,
    sessionNotice: null,
    login: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  };
}

function LocationProbe() {
  const location = useLocation();
  return (
    <output aria-label="current route">
      {location.pathname}
      {location.search}
      {location.hash}
    </output>
  );
}

function renderApp(path = "/", observeLocation = false) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      {observeLocation && <LocationProbe />}
    </MemoryRouter>,
  );
}

describe("application role routing", () => {
  beforeEach(() => {
    mocked.listCases.mockResolvedValue([]);
    mocked.getCase.mockReset();
  });

  it("shows the public homepage without a session and opens login from its service entry", () => {
    setAuth(null);
    renderApp("/", true);
    expect(
      screen.getByRole("heading", { name: /平安回家/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "110 报警" })).toHaveAttribute(
      "href",
      "tel:110",
    );
    fireEvent.click(screen.getByRole("link", { name: "发起寻人求助" }));
    expect(screen.getByLabelText("current route")).toHaveTextContent(
      "/login?next=%2Ffamily%2Fintake&role=family",
    );
    expect(
      screen.getByRole("dialog", { name: "家属 / 知情人登录" }),
    ).toBeInTheDocument();
  });

  it("shows the identity selector at /login without a session", () => {
    setAuth(null);
    renderApp("/login");
    expect(
      screen.getByRole("heading", { name: "安归 · 统一身份入口" }),
    ).toBeInTheDocument();
    for (const roleName of [/家属 \/ 知情人/, /志愿者/, /指挥 \/ 管理人员/]) {
      expect(
        screen.getByRole("button", { name: roleName }),
      ).toBeInTheDocument();
    }
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "邮箱" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "密码" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [
      "/family/intake?draft=example#check",
      "/family/intake?draft=example#check",
    ],
    ["/command/cases/example", "/family"],
    ["//outside.invalid", "/family"],
  ])(
    "returns a family account from login for destination %s",
    (next, expected) => {
      setAuth("member");
      renderApp(`/login?${new URLSearchParams({ next })}`, true);
      expect(screen.getByLabelText("current route").textContent).toBe(expected);
    },
  );

  it.each([
    ["member", [], "/family"],
    ["member", ["volunteer"], "/volunteer"],
    ["member", ["commander", "volunteer"], "/command"],
    ["member", ["admin"], "/"],
    ["learner", [], "/learning"],
  ] as const)(
    "routes an authenticated %s account to its real workspace",
    (accountType, capabilities, expectedPath) => {
      setAuth(accountType, capabilities);
      renderApp("/login", true);
      expect(screen.getByLabelText("current route").textContent).toBe(
        expectedPath,
      );
    },
  );

  it("exposes the public access request page without a session", () => {
    setAuth(null);
    renderApp("/access-request");
    expect(
      screen.getByRole("heading", { name: "申请访问安归" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /发送验证邮件/ }),
    ).toBeInTheDocument();
  });

  it("shows only operational workspaces that match the account capabilities", async () => {
    setAuth("member", ["commander", "volunteer"]);
    renderApp();
    await waitFor(() =>
      expect(screen.getByText("总览首页")).toBeInTheDocument(),
    );
    for (const workspace of ["指挥端", "志愿者端"]) {
      expect(screen.getByRole("link", { name: workspace })).toBeInTheDocument();
    }
    expect(
      screen.queryByRole("link", { name: "家属端" }),
    ).not.toBeInTheDocument();
  });

  it("redirects a commander away from the family workspace", async () => {
    setAuth("member", ["commander"]);
    renderApp("/family");
    expect(await screen.findByText("总览首页")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "家属端" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["/command", ["commander"], "案件列表"],
    ["/volunteer", ["volunteer"], "我的任务"],
    ["/family", [], "案件列表"],
  ] as const)(
    "allows an operational account with %s capability to open the workspace route",
    async (path, capabilities, pageName) => {
      setAuth("member", capabilities);
      renderApp(path);
      expect(
        await screen.findByRole(path === "/volunteer" ? "heading" : "region", {
          name: pageName,
        }),
      ).toBeInTheDocument();
    },
  );

  it.each([
    ["family account", [], "/command"],
    ["volunteer account", ["volunteer"], "/command"],
  ] as const)(
    "redirects a %s away from the command workspace",
    async (_description, capabilities, path) => {
      setAuth("member", capabilities);
      renderApp(path);
      expect(await screen.findByText("总览首页")).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "指挥端" }),
      ).not.toBeInTheDocument();
    },
  );

  it.each(["learner"] as const)(
    "does not imply case access for %s accounts",
    async (role) => {
      setAuth(role);
      renderApp();
      expect(
        await screen.findByText("新人账号暂未获得案件权限"),
      ).toBeInTheDocument();
    },
  );

  it.each([
    ["learner", "learner", []],
    ["family", "member", []],
    ["volunteer", "member", ["volunteer"]],
  ] as const)(
    "exposes the learning center to %s audiences",
    async (_audience, accountType, capabilities) => {
      setAuth(accountType, capabilities);
      renderApp("/learning");
      expect(
        await screen.findByRole("heading", { name: "学习中心" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "学习中心" }),
      ).toBeInTheDocument();
    },
  );

  it("does not expose the learning center to commander-only audiences", async () => {
    setAuth("member", ["commander"]);
    renderApp("/learning");
    expect(await screen.findByText("总览首页")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "学习中心" }),
    ).not.toBeInTheDocument();
  });

  it("exposes content governance only to administrators", async () => {
    setAuth("member", ["admin"]);
    renderApp("/admin/learning");
    expect(
      await screen.findByRole("heading", { name: "学习治理" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "内容治理" })).toBeInTheDocument();

    cleanup();
    setAuth("member", ["commander"]);
    renderApp("/admin/learning");
    expect(await screen.findByText("总览首页")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "内容治理" }),
    ).not.toBeInTheDocument();
  });
});
