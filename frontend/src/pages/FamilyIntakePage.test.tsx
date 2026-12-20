import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FamilyIntakePage } from "./FamilyIntakePage";

type IntakeFormProps = {
  initialSessionId?: string;
  onCancel: () => void;
  onConfirmed: (caseId: string) => Promise<void>;
};

const mocked = vi.hoisted(() => ({
  token: "synthetic-family-token",
  navigate: vi.fn(),
  form: vi.fn<(props: IntakeFormProps) => void>(),
}));

vi.mock("../auth/useAuth", () => ({
  useAuth: () => ({ token: mocked.token }),
}));
vi.mock("react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router")>()),
  useNavigate: () => mocked.navigate,
}));
vi.mock("./FamilyIntakeForm", () => ({
  FamilyIntakeForm: (props: IntakeFormProps) => {
    mocked.form(props);
    return (
      <div>
        <input aria-label="模拟表单草稿" defaultValue="" />
        <button onClick={props.onCancel}>取消建案</button>
        <p>确认提交前仍需家属二次确认</p>
      </div>
    );
  },
}));

function renderPage(path = "/family/intake") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <FamilyIntakePage />
    </MemoryRouter>,
  );
}

describe("FamilyIntakePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.token = "synthetic-family-token";
  });

  it("delegates a new request to the form without adding a duplicate workspace", () => {
    renderPage();
    expect(mocked.form.mock.lastCall?.[0].initialSessionId).toBeUndefined();
    expect(screen.getByText("确认提交前仍需家属二次确认")).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "建案步骤" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
    expect(mocked.navigate).not.toHaveBeenCalled();
  });

  it("passes the decoded session_id query parameter to the form", () => {
    renderPage(
      "/family/intake?session_id=synthetic%2Fsession%20one&other=ignored",
    );
    expect(mocked.form.mock.lastCall?.[0].initialSessionId).toBe(
      "synthetic/session one",
    );
  });

  it("returns to the family homepage when the form is cancelled", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "取消建案" }));
    expect(mocked.navigate).toHaveBeenCalledExactlyOnceWith("/family");
  });

  it("replaces the intake route with the encoded case path after confirmation", async () => {
    renderPage();
    await mocked.form.mock.lastCall![0].onConfirmed("synthetic/case ?#中文");
    expect(mocked.navigate).toHaveBeenCalledExactlyOnceWith(
      `/family/cases/${encodeURIComponent("synthetic/case ?#中文")}`,
      { replace: true },
    );
  });

  it("preserves the form for the same token and remounts it when authentication changes", () => {
    const { rerender } = renderPage();
    fireEvent.change(screen.getByRole("textbox", { name: "模拟表单草稿" }), {
      target: { value: "合成草稿内容" },
    });
    rerender(
      <MemoryRouter>
        <FamilyIntakePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("textbox", { name: "模拟表单草稿" })).toHaveValue(
      "合成草稿内容",
    );

    mocked.token = "another-synthetic-family-token";
    rerender(
      <MemoryRouter>
        <FamilyIntakePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("textbox", { name: "模拟表单草稿" })).toHaveValue(
      "",
    );
  });
});
