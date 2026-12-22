import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  FamilyIntakeWorkspace,
  IntakePortrait,
  intakeGroups,
} from "./FamilyIntakeWorkspace";

// Keep responsive visibility out of these isolated component behavior tests.
vi.mock("./FamilyIntakePage.css", () => ({}));

function renderWorkspace(
  overrides: Partial<ComponentProps<typeof FamilyIntakeWorkspace>> = {},
) {
  const props: ComponentProps<typeof FamilyIntakeWorkspace> = {
    children: <p>合成的当前问题</p>,
    actions: <button type="button">继续填写</button>,
    portrait: <p>合成的填写摘要</p>,
    currentField: "last_seen",
    completedFields: ["basic_information"],
    availableFields: intakeGroups.flatMap((group) => group.fields),
    onSelectField: vi.fn(),
    onCancel: vi.fn(),
    saveStatus: "尚未保存",
    onSave: vi.fn(),
    busy: false,
    started: true,
    final: false,
    ...overrides,
  };
  return { ...render(<FamilyIntakeWorkspace {...props} />), props };
}

function step(label: string) {
  return within(screen.getByRole("navigation", { name: "建案步骤" })).getByRole(
    "button",
    { name: new RegExp(label) },
  );
}

describe("FamilyIntakeWorkspace", () => {
  it("distinguishes the current step, completed answers, and future steps without a nested main", () => {
    renderWorkspace();
    const completed = step("基本信息与照片");
    const current = step("最后出现");
    const future = step("身体状况");
    expect(within(completed).getByText("已填写")).toBeInTheDocument();
    expect(completed).toBeEnabled();
    expect(completed).not.toHaveAttribute("aria-current");
    expect(current).toHaveAttribute("aria-current", "step");
    expect(within(current).getByText("当前填写")).toBeInTheDocument();
    expect(current).toBeEnabled();
    expect(within(future).getByText("待填写")).toBeInTheDocument();
    expect(future).toBeDisabled();
    expect(future).not.toHaveAttribute("aria-current");
    expect(screen.getByLabelText("当前填写步骤")).toHaveTextContent(
      "第 2 组 / 7 组 · 最后出现",
    );
    expect(screen.getByText("合成的当前问题")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "继续填写" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
  });

  it("selects the actual completed field when revisiting a multi-field group", () => {
    const { props } = renderWorkspace({
      currentField: "health_status",
      completedFields: ["family_phone"],
    });
    const contact = step("报警与联系方式");
    expect(within(contact).getByText("待填写")).toBeInTheDocument();
    expect(contact).toBeEnabled();
    fireEvent.click(contact);
    expect(props.onSelectField).toHaveBeenCalledExactlyOnceWith("family_phone");
    fireEvent.click(step("行为与补充线索"));
    expect(props.onSelectField).toHaveBeenCalledTimes(1);
  });

  it("marks a group complete only after all its available fields are completed", () => {
    renderWorkspace({
      currentField: "health_status",
      completedFields: ["police_report_status", "family_phone"],
    });
    expect(
      within(step("报警与联系方式")).getByText("已填写"),
    ).toBeInTheDocument();
    expect(
      within(step("行为与补充线索")).getByText("待填写"),
    ).toBeInTheDocument();
  });

  it("shows the contact group while the family phone question is active", () => {
    renderWorkspace({
      currentField: "family_phone",
      completedFields: [
        "basic_information",
        "last_seen",
        "suspicious_motive",
        "police_report_status",
      ],
    });
    expect(step("报警与联系方式")).toHaveAttribute("aria-current", "step");
    expect(step("基本信息与照片")).not.toHaveAttribute("aria-current");
  });

  it("does not mark unavailable groups or an unknown field as completed", () => {
    renderWorkspace({
      currentField: "synthetic_unknown_field",
      completedFields: ["synthetic_unknown_field"],
      availableFields: ["synthetic_unknown_field"],
    });
    const nav = screen.getByRole("navigation", { name: "建案步骤" });
    expect(within(nav).queryByText("已填写")).not.toBeInTheDocument();
    expect(within(nav).queryByText("当前填写")).not.toBeInTheDocument();
    expect(within(step("最后出现")).getByText("待填写")).toBeInTheDocument();
    expect(step("最后出现")).toBeDisabled();
  });

  it("disables navigation and saving while busy and connects cancel and save actions", () => {
    const { props, rerender } = renderWorkspace();
    fireEvent.click(screen.getByRole("button", { name: "返回家属首页" }));
    fireEvent.click(screen.getByRole("button", { name: "保存草稿" }));
    expect(props.onCancel).toHaveBeenCalledOnce();
    expect(props.onSave).toHaveBeenCalledOnce();
    expect(screen.getByRole("status")).toHaveTextContent("尚未保存");

    rerender(<FamilyIntakeWorkspace {...props} busy />);
    expect(screen.getByRole("button", { name: "返回家属首页" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "保存草稿" })).toBeDisabled();
    for (const button of within(
      screen.getByRole("navigation", { name: "建案步骤" }),
    ).getAllByRole("button")) {
      expect(button).toBeDisabled();
    }
    rerender(<FamilyIntakeWorkspace {...props} started={false} />);
    expect(screen.getByRole("button", { name: "保存草稿" })).toBeDisabled();
  });
});

describe("IntakePortrait", () => {
  it("shows only the provided summary and missing fields without invented facts", () => {
    render(
      <IntakePortrait
        items={[{ label: "称呼", value: "合成对象甲" }]}
        missing={["合成待补充项"]}
      />,
    );
    const portrait = screen.getByRole("region", { name: "老人画像预览" });
    expect(within(portrait).getByText("已填写摘要")).toBeInTheDocument();
    expect(within(portrait).getByText("尚未上传照片")).toBeInTheDocument();
    expect(
      within(portrait).getByText("仅展示您填写的内容；尚未提交为正式案件。"),
    ).toBeInTheDocument();
    expect(within(portrait).getAllByRole("term")).toHaveLength(1);
    expect(within(portrait).getByRole("term")).toHaveTextContent("称呼");
    expect(within(portrait).getByRole("definition")).toHaveTextContent(
      "合成对象甲",
    );
    expect(within(portrait).getAllByRole("listitem")).toHaveLength(1);
    expect(within(portrait).getByRole("listitem")).toHaveTextContent(
      "合成待补充项",
    );
    expect(within(portrait).queryByText("待您核对")).not.toBeInTheDocument();
  });

  it("renders long supplied content as plain text, not markup", () => {
    const value = `<strong>合成备注而非标记</strong>${"尚待家属核对的合成描述。".repeat(80)}`;
    const { container } = render(
      <IntakePortrait
        items={[{ label: "补充说明", value }]}
        missing={[]}
        photo={<span>合成照片占位</span>}
      />,
    );
    expect(screen.getByRole("definition").textContent).toBe(value);
    expect(container.querySelector("dl strong")).toBeNull();
    expect(screen.getByText("合成照片占位")).toBeInTheDocument();
    expect(screen.queryByText("尚未上传照片")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "还可补充的关键资料" }),
    ).not.toBeInTheDocument();
  });

  it("labels system-organized candidates as pending review rather than confirmed facts", () => {
    render(
      <IntakePortrait
        candidate
        items={[{ label: "待核对称呼", value: "合成候选对象" }]}
        missing={[]}
      />,
    );
    expect(screen.getByText("待您核对")).toBeInTheDocument();
    expect(
      screen.getByText("含系统整理候选，尚未成为正式案件事实。"),
    ).toBeInTheDocument();
    expect(screen.getByRole("definition")).toHaveTextContent("合成候选对象");
    expect(screen.queryByText("已填写摘要")).not.toBeInTheDocument();
  });

  it("keeps an empty portrait empty rather than filling in sample information", () => {
    render(<IntakePortrait items={[]} missing={[]} />);
    expect(screen.getByRole("term")).toHaveTextContent("关键资料");
    expect(screen.getByRole("definition")).toHaveTextContent(
      "填写后在这里汇总",
    );
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
