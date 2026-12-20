import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuthUser,
  UpdateUserProfilePayload,
  UserProfile,
} from "../api/auth";
import { ApiClientError } from "../api/client";
import { ProfilePage } from "./ProfilePage";

const mocked = vi.hoisted(() => ({
  getMyProfile: vi.fn(),
  updateMyProfile: vi.fn(),
  refreshUser: vi.fn(),
  logout: vi.fn(),
  token: "profile-session" as string | null,
  user: null as AuthUser | null,
}));

vi.mock("../auth/useAuth", () => ({
  useAuth: () => ({
    token: mocked.token,
    user: mocked.user,
    refreshUser: mocked.refreshUser,
    logout: mocked.logout,
    isLoggingOut: false,
  }),
}));
vi.mock("../api/auth", () => ({
  getMyProfile: mocked.getMyProfile,
  updateMyProfile: mocked.updateMyProfile,
}));

function profile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: "person-1",
    email: "member@example.test",
    display_name: "林安",
    account_type: "member",
    global_capabilities: ["volunteer"],
    team_name: "安归志愿小组",
    avatar_reference: "avatars/opaque-reference",
    preferences: { locale: "zh-CN", reduced_motion: false },
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function page() {
  return (
    <MemoryRouter initialEntries={["/profile"]}>
      <ProfilePage />
    </MemoryRouter>
  );
}

async function ready(name = "林安") {
  await screen.findByRole("heading", { name });
}

function editBasic() {
  fireEvent.click(screen.getByRole("button", { name: "编辑基本资料" }));
  return screen.getByRole("textbox", { name: "显示名称" });
}

function changeName(value: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "显示名称" }), {
    target: { value },
  });
}

function stubMedia(desktop: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === "(min-width: 1024px)" && desktop,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  stubMedia(true);
  mocked.token = "profile-session";
  mocked.user = profile({ display_name: "会话中的旧名称" });
  mocked.getMyProfile.mockResolvedValue(profile());
  mocked.updateMyProfile.mockImplementation(
    (_token: string, payload: UpdateUserProfilePayload) =>
      Promise.resolve(profile(payload)),
  );
  mocked.refreshUser.mockResolvedValue(undefined);
  mocked.logout.mockResolvedValue(undefined);
});

describe("ProfilePage read-only account view", () => {
  it("loads server-owned profile fields without exposing editable controls initially", async () => {
    render(page());
    await ready();
    expect(mocked.getMyProfile).toHaveBeenCalledExactlyOnceWith(
      "profile-session",
    );
    expect(
      screen.getByRole("heading", { name: "个人资料", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.queryByText("会话中的旧名称")).not.toBeInTheDocument();
    expect(screen.getAllByText("member@example.test")).toHaveLength(2);
    expect(screen.getAllByText("安归志愿小组")).toHaveLength(2);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "编辑基本资料" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "编辑偏好" })).toBeEnabled();
    expect(mocked.updateMyProfile).not.toHaveBeenCalled();
  });

  it("reports absent team and unavailable account status without inventing healthy status", async () => {
    mocked.getMyProfile.mockResolvedValue(profile({ team_name: null }));
    render(page());
    await ready();
    expect(screen.getAllByText("未提供团队信息")).toHaveLength(2);
    expect(screen.getByText("接口未提供状态信息")).toBeInTheDocument();
    expect(
      screen.queryByText(/账号正常|已激活|运行正常/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/当前未接入个人改密、设备管理或双重验证/),
    ).toBeInTheDocument();
  });

  it("does not fetch protected data without an authenticated session", () => {
    mocked.token = null;
    mocked.user = null;
    render(page());
    expect(screen.getByText("请登录后查看个人资料。")).toBeInTheDocument();
    expect(mocked.getMyProfile).not.toHaveBeenCalled();
  });

  it("keeps mobile sections collapsed until explicitly expanded", async () => {
    stubMedia(false);
    render(page());
    await ready();
    expect(
      screen.queryByRole("button", { name: "编辑基本资料" }),
    ).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: /基本资料/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "编辑基本资料" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "编辑偏好" }),
    ).not.toBeInTheDocument();
  });
});

describe("ProfilePage independent edit groups", () => {
  it("focuses the edited group, prevents overlapping edits, and discards cancelled basic and preference drafts", async () => {
    render(page());
    await ready();
    expect(editBasic()).toHaveFocus();
    changeName("未保存名称");
    fireEvent.change(screen.getByRole("textbox", { name: "头像引用" }), {
      target: { value: "draft-avatar" },
    });
    expect(screen.getByRole("button", { name: "编辑偏好" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "重新加载资料" })).toBeDisabled();
    expect(
      screen.queryByRole("textbox", { name: /邮箱/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "取消编辑" }));
    expect(screen.getByRole("button", { name: "编辑基本资料" })).toHaveFocus();
    expect(editBasic()).toHaveValue("林安");
    expect(screen.getByRole("textbox", { name: "头像引用" })).toHaveValue(
      "avatars/opaque-reference",
    );
    fireEvent.click(screen.getByRole("button", { name: "取消编辑" }));

    fireEvent.click(screen.getByRole("button", { name: "编辑偏好" }));
    expect(screen.getByRole("combobox", { name: "界面语言" })).toHaveFocus();
    fireEvent.change(screen.getByRole("combobox", { name: "界面语言" }), {
      target: { value: "en-US" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "减少界面动画" }));
    fireEvent.click(screen.getByRole("button", { name: "取消编辑" }));
    expect(screen.getByRole("button", { name: "编辑偏好" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "编辑偏好" }));
    expect(screen.getByRole("combobox", { name: "界面语言" })).toHaveValue(
      "zh-CN",
    );
    expect(
      screen.getByRole("checkbox", { name: "减少界面动画" }),
    ).not.toBeChecked();
    expect(mocked.updateMyProfile).not.toHaveBeenCalled();
  });

  it("uses real GET/PATCH transport and sends only the fields for the group being saved", async () => {
    const actual =
      await vi.importActual<typeof import("../api/auth")>("../api/auth");
    let stored = profile();
    const fetchMock = vi.fn(async (_url: string, options: RequestInit) => {
      if (options.method === "PATCH")
        stored = { ...stored, ...JSON.parse(String(options.body)) };
      return new Response(JSON.stringify(stored), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    mocked.getMyProfile.mockImplementation(actual.getMyProfile);
    mocked.updateMyProfile.mockImplementation(actual.updateMyProfile);
    render(page());
    await ready();
    editBasic();
    changeName("  林安新名  ");
    fireEvent.change(screen.getByRole("textbox", { name: "头像引用" }), {
      target: { value: "  opaque:new-avatar  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
    expect(await screen.findByText("个人资料已保存。")).toBeInTheDocument();
    expect(mocked.refreshUser).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("heading", { name: "林安新名" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "编辑偏好" }));
    fireEvent.change(screen.getByRole("combobox", { name: "界面语言" }), {
      target: { value: "en-US" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "减少界面动画" }));
    fireEvent.click(screen.getByRole("button", { name: "保存偏好" }));
    expect(await screen.findByText("偏好设置已保存。")).toBeInTheDocument();
    expect(screen.getByText("英语（美国）")).toBeInTheDocument();
    expect(screen.getByText("开启")).toBeInTheDocument();
    expect(mocked.refreshUser).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [url, options] of fetchMock.mock.calls) {
      expect(url).toMatch(/\/users\/me\/profile$/);
      expect(new Headers(options.headers).get("Authorization")).toBe(
        "Bearer profile-session",
      );
    }
    const patches = fetchMock.mock.calls.filter(
      ([, options]) => options.method === "PATCH",
    );
    expect(
      patches.map(([, options]) => JSON.parse(String(options.body))),
    ).toEqual([
      { display_name: "林安新名", avatar_reference: "opaque:new-avatar" },
      { preferences: { locale: "en-US", reduced_motion: true } },
    ]);
  });

  it.each([
    ["empty", ""],
    ["Unicode whitespace only", " \t　  "],
    ["121 BMP characters", "安".repeat(121)],
    ["121 astral Unicode scalars", "𠮷".repeat(121)],
  ])(
    "rejects a display name with %s without making a request",
    async (_description, value) => {
      render(page());
      await ready();
      const name = editBasic();
      changeName(value);
      fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
      expect(screen.getByRole("alert")).toHaveTextContent(
        "显示名称需为 1–120 个字符，不能只包含空格。",
      );
      expect(name).toHaveAttribute("aria-invalid", "true");
      expect(name).toHaveAccessibleDescription(
        "显示名称需为 1–120 个字符，不能只包含空格。",
      );
      expect(name).toHaveFocus();
      expect(name).toHaveValue(value);
      expect(mocked.updateMyProfile).not.toHaveBeenCalled();
    },
  );

  it("accepts and trims 120 astral Unicode scalars rather than counting UTF-16 code units", async () => {
    render(page());
    await ready();
    editBasic();
    const value = "𠮷".repeat(120);
    changeName(`　 ${value}  `);
    fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
    await screen.findByText("个人资料已保存。");
    expect(mocked.updateMyProfile).toHaveBeenCalledExactlyOnceWith(
      "profile-session",
      {
        display_name: value,
        avatar_reference: "avatars/opaque-reference",
      },
    );
  });

  it("treats an avatar URL as opaque text, never renders or links it, and clears it using an empty string", async () => {
    const avatar = "https://untrusted.example.test/avatar.svg?opaque=1";
    mocked.getMyProfile.mockResolvedValue(
      profile({ avatar_reference: avatar }),
    );
    const { container } = render(page());
    await ready();
    expect(screen.getByText(avatar)).toBeInTheDocument();
    expect(container.querySelector("img, iframe, object")).toBeNull();
    expect(
      container.querySelector('a[href^="https://untrusted.example.test"]'),
    ).toBeNull();
    expect(
      screen.getByRole("img", { name: "默认人物头像" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("已保存头像引用；当前尚未接入图片展示。"),
    ).toBeInTheDocument();
    editBasic();
    fireEvent.change(screen.getByRole("textbox", { name: "头像引用" }), {
      target: { value: "  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
    await screen.findByText("个人资料已保存。");
    expect(mocked.updateMyProfile).toHaveBeenCalledExactlyOnceWith(
      "profile-session",
      { display_name: "林安", avatar_reference: "" },
    );
    expect(screen.getByText("未设置")).toBeInTheDocument();
    expect(
      screen.getByText("尚未设置可展示的头像，使用默认占位。"),
    ).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });

  it.each(["a".repeat(501), "opaque\u0007reference"])(
    "rejects a non-printable or overlong avatar reference (%#)",
    async (value) => {
      render(page());
      await ready();
      editBasic();
      const avatar = screen.getByRole("textbox", { name: "头像引用" });
      fireEvent.change(avatar, { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
      expect(screen.getByRole("alert")).toHaveTextContent(
        "头像引用最多 500 个可打印字符，不能包含控制字符。",
      );
      expect(avatar).toHaveFocus();
      expect(avatar).toHaveAttribute("aria-invalid", "true");
      expect(mocked.updateMyProfile).not.toHaveBeenCalled();
    },
  );
});

describe("ProfilePage request failures and concurrency", () => {
  it("preserves input on a save failure, hides server details, and retries the same draft", async () => {
    const detail =
      "private SQL traceback /srv/internal/profile token=do-not-display";
    mocked.updateMyProfile.mockRejectedValueOnce(
      new ApiClientError(503, "internal_error", detail, detail),
    );
    render(page());
    await ready();
    editBasic();
    changeName("保留的草稿");
    fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
    const error = await screen.findByRole("alert");
    expect(error).toHaveTextContent(
      "暂时无法完成操作，请检查网络后重试。 输入已保留。",
    );
    expect(
      screen.queryByText(/private SQL|do-not-display/),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "显示名称" })).toHaveValue(
      "保留的草稿",
    );
    expect(screen.getByRole("heading", { name: "林安" })).toBeInTheDocument();
    expect(mocked.refreshUser).not.toHaveBeenCalled();
    await waitFor(() => expect(error).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
    await screen.findByText("个人资料已保存。");
    expect(mocked.updateMyProfile).toHaveBeenCalledTimes(2);
    expect(mocked.updateMyProfile.mock.calls[1]).toEqual(
      mocked.updateMyProfile.mock.calls[0],
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("blocks duplicate clicks/submissions and keeps controls disabled until the save settles", async () => {
    const pending = deferred<UserProfile>();
    mocked.updateMyProfile.mockReturnValue(pending.promise);
    render(page());
    await ready();
    const name = editBasic();
    changeName("保存一次");
    const form = name.closest("form")!;
    const save = screen.getByRole("button", { name: "保存资料" });
    act(() => {
      fireEvent.click(save);
      fireEvent.click(save);
      fireEvent.submit(form);
    });
    expect(mocked.updateMyProfile).toHaveBeenCalledTimes(1);
    const saving = screen.getByRole("button", { name: /正在保存/ });
    expect(saving).toBeDisabled();
    expect(name).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "取消编辑" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "退出登录" })).toBeDisabled();
    fireEvent.click(saving);
    expect(mocked.updateMyProfile).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve(profile({ display_name: "保存一次" }));
    });
    await screen.findByText("个人资料已保存。");
    expect(screen.getByRole("button", { name: "编辑基本资料" })).toBeEnabled();
  });

  it("explains a 409 conflict, retains the draft, and allows explicit cancel/reload before another edit", async () => {
    mocked.updateMyProfile.mockRejectedValueOnce(
      new ApiClientError(409, "conflict", "raw conflict detail"),
    );
    render(page());
    await ready();
    editBasic();
    changeName("冲突草稿");
    fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "资料已被其他操作更新。请取消编辑并重新加载，再核对后保存。",
    );
    expect(screen.getByRole("textbox", { name: "显示名称" })).toHaveValue(
      "冲突草稿",
    );
    expect(mocked.getMyProfile).toHaveBeenCalledTimes(1);
    expect(mocked.refreshUser).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "重新加载资料" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "取消编辑" }));
    mocked.getMyProfile.mockResolvedValue(
      profile({ display_name: "服务端更新的名称" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "重新加载资料" }));
    await ready("服务端更新的名称");
    expect(editBasic()).toHaveValue("服务端更新的名称");
    expect(screen.queryByText("raw conflict detail")).not.toBeInTheDocument();
  });

  it("distinguishes a successful save from a subsequent identity-refresh failure", async () => {
    mocked.refreshUser.mockRejectedValue(new Error("private refresh detail"));
    render(page());
    await ready();
    editBasic();
    changeName("已保存的新名称");
    fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
    await ready("已保存的新名称");
    expect(
      await screen.findByText(
        "资料已保存，但导航中的身份信息暂未同步；可重新加载页面同步。",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("个人资料已保存。")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    [401, "登录状态已失效，请重新登录。"],
    [403, "当前账号无权访问个人资料。"],
    [503, "暂时无法完成操作，请检查网络后重试。"],
  ])(
    "uses a safe initial load error for HTTP %s and retries explicitly",
    async (status, message) => {
      mocked.getMyProfile.mockRejectedValueOnce(
        new ApiClientError(status, "private_code", "private backend message"),
      );
      render(page());
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(
        screen.queryByText("private backend message"),
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "重试" }));
      await ready();
      expect(mocked.getMyProfile).toHaveBeenCalledTimes(2);
    },
  );
});

describe("ProfilePage session isolation", () => {
  it("does not reveal a pending old profile after a token switch, even before the new profile finishes loading", async () => {
    const oldRequest = deferred<UserProfile>();
    const newRequest = deferred<UserProfile>();
    mocked.getMyProfile
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise);
    const view = render(page());
    mocked.token = "replacement-session";
    view.rerender(page());
    expect(mocked.getMyProfile).toHaveBeenLastCalledWith("replacement-session");
    await act(async () => {
      oldRequest.resolve(profile({ display_name: "旧会话秘密资料" }));
    });
    expect(screen.queryByText("旧会话秘密资料")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "编辑基本资料" }),
    ).not.toBeInTheDocument();
    await act(async () => {
      newRequest.resolve(profile({ display_name: "新会话本人资料" }));
    });
    await ready("新会话本人资料");
    expect(screen.queryByText("旧会话秘密资料")).not.toBeInTheDocument();
  });

  it.each(["token", "identity"] as const)(
    "discards a draft synchronously when the %s changes",
    async (change) => {
      const view = render(page());
      await ready();
      editBasic();
      changeName("不应泄漏的草稿");
      const pending = deferred<UserProfile>();
      mocked.getMyProfile.mockReturnValueOnce(pending.promise);
      if (change === "token") mocked.token = "replacement-session";
      else mocked.user = profile({ id: "person-2" });
      view.rerender(page());
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(
        screen.queryByDisplayValue("不应泄漏的草稿"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "林安" }),
      ).not.toBeInTheDocument();
      await act(async () => {
        pending.resolve(
          profile({ id: "person-2", display_name: "当前会话名称" }),
        );
      });
      await ready("当前会话名称");
      expect(editBasic()).toHaveValue("当前会话名称");
      expect(mocked.updateMyProfile).not.toHaveBeenCalled();
    },
  );

  it.each(["resolve", "reject"] as const)(
    "ignores an old pending save that later %ss after a session switch",
    async (outcome) => {
      const pendingSave = deferred<UserProfile>();
      const newRequest = deferred<UserProfile>();
      mocked.updateMyProfile.mockReturnValue(pendingSave.promise);
      const view = render(page());
      await ready();
      editBasic();
      changeName("旧会话保存秘密");
      fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
      mocked.token = "replacement-session";
      mocked.user = profile({ id: "person-2" });
      mocked.getMyProfile.mockReturnValueOnce(newRequest.promise);
      view.rerender(page());
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      await act(async () => {
        if (outcome === "resolve")
          pendingSave.resolve(profile({ display_name: "旧会话保存秘密" }));
        else
          pendingSave.reject(
            new ApiClientError(409, "conflict", "旧会话冲突秘密"),
          );
      });
      expect(screen.queryByText("旧会话保存秘密")).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(mocked.refreshUser).not.toHaveBeenCalled();
      await act(async () => {
        newRequest.resolve(
          profile({ id: "person-2", display_name: "新用户资料" }),
        );
      });
      await ready("新用户资料");
      expect(screen.queryByText("个人资料已保存。")).not.toBeInTheDocument();
      expect(screen.queryByText(/旧会话/)).not.toBeInTheDocument();
      expect(editBasic()).toHaveValue("新用户资料");
    },
  );
});

describe("ProfilePage identity and permission-gated links", () => {
  it.each<{
    label: string;
    accountType: AuthUser["account_type"];
    capabilities: AuthUser["global_capabilities"];
    identity: string;
    learning: boolean;
    volunteer: boolean;
  }>([
    {
      label: "learner",
      accountType: "learner",
      capabilities: [],
      identity: "学习账号",
      learning: true,
      volunteer: false,
    },
    {
      label: "family member",
      accountType: "member",
      capabilities: [],
      identity: "家属 / 知情人",
      learning: true,
      volunteer: false,
    },
    {
      label: "commander",
      accountType: "member",
      capabilities: ["commander"],
      identity: "指挥人员",
      learning: false,
      volunteer: false,
    },
    {
      label: "admin",
      accountType: "member",
      capabilities: ["admin"],
      identity: "管理员",
      learning: false,
      volunteer: false,
    },
    {
      label: "multiple roles",
      accountType: "member",
      capabilities: ["commander", "volunteer", "admin"],
      identity: "指挥人员 / 志愿者 / 管理员",
      learning: true,
      volunteer: true,
    },
  ])(
    "shows all identities and only authorized related links for $label",
    async ({ accountType, capabilities, identity, learning, volunteer }) => {
      const current = profile({
        account_type: accountType,
        global_capabilities: capabilities,
      });
      mocked.user = current;
      mocked.getMyProfile.mockResolvedValue(current);
      render(page());
      await ready();
      const summary = screen.getByRole("complementary", {
        name: "本人身份摘要",
      });
      expect(within(summary).getByText(identity)).toBeInTheDocument();
      const learningLink = screen.queryByRole("link", { name: /学习中心/ });
      const volunteerLink = screen.queryByRole("link", { name: /我的任务/ });
      if (learning) expect(learningLink).toHaveAttribute("href", "/learning");
      else expect(learningLink).not.toBeInTheDocument();
      if (volunteer)
        expect(volunteerLink).toHaveAttribute("href", "/volunteer");
      else expect(volunteerLink).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "与我相关" }) !== null).toBe(
        learning || volunteer,
      );
      expect(
        screen.getByText("仅展示本人资料。账号身份不代表具体案件的参与权限。"),
      ).toBeInTheDocument();
    },
  );
});
