import { Button, Input, Spinner } from "@heroui/react";
import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ApiClientError } from "../api/client";
import {
  submitLearningCategoryProposal,
  submitLearningResourceDraft,
} from "../api/learning";
import type {
  CreateLearningResourceInput,
  LearningCategory,
} from "../api/learning";

interface LearningContributionPanelProps {
  categories: LearningCategory[];
  token: string;
  onCategorySubmitted?: () => void;
}

function newDraft(): CreateLearningResourceInput {
  return {
    title: "",
    summary: "",
    content: "",
    resource_type: "manual",
    tags: [],
    category_id: null,
    source_name: "",
    source_url: null,
    visibility: "learner",
    effective_at: new Date().toISOString(),
    permitted_use: "training",
    submission_reason: "",
  };
}

function messageFrom(cause: unknown) {
  return cause instanceof ApiClientError
    ? cause.message
    : "暂时无法完成学习中心操作，请稍后重试。";
}

export function LearningContributionPanel({
  categories,
  token,
  onCategorySubmitted,
}: LearningContributionPanelProps) {
  const titleId = useId();
  const [draft, setDraft] = useState(newDraft);
  const [draftTags, setDraftTags] = useState("");
  const [proposal, setProposal] = useState("");
  const [proposalReason, setProposalReason] = useState("");
  const [draftMessage, setDraftMessage] = useState("");
  const [proposalMessage, setProposalMessage] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [proposalBusy, setProposalBusy] = useState(false);
  const draftPending = useRef(false);
  const proposalPending = useRef(false);

  const submitDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || draftPending.current) return;
    draftPending.current = true;
    setDraftBusy(true);
    setDraftMessage("");
    try {
      await submitLearningResourceDraft(token, {
        ...draft,
        visibility: "learner",
        permitted_use: "training",
        tags: draftTags
          .split(/[,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean),
        source_url: draft.source_url?.trim() || null,
      });
      setDraft(newDraft());
      setDraftTags("");
      setDraftMessage("草稿已提交，等待独立去标识、审核与发布流程。");
    } catch (cause) {
      setDraftMessage(messageFrom(cause));
    } finally {
      draftPending.current = false;
      setDraftBusy(false);
    }
  };

  const proposeCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      !token ||
      proposalPending.current ||
      !proposal.trim() ||
      !proposalReason.trim()
    )
      return;
    proposalPending.current = true;
    setProposalBusy(true);
    setProposalMessage("");
    let submitted = false;
    try {
      await submitLearningCategoryProposal(token, proposal, proposalReason);
      setProposal("");
      setProposalReason("");
      setProposalMessage("分类申请已提交，管理员启用后即可在资源草稿中选择。");
      submitted = true;
    } catch (cause) {
      setProposalMessage(messageFrom(cause));
    } finally {
      proposalPending.current = false;
      setProposalBusy(false);
    }
    if (submitted) onCategorySubmitted?.();
  };

  return (
    <details className="learning-contribution mb-7 border-y border-slate-200 bg-surface">
      <summary className="cursor-pointer px-5 py-4 text-sm font-semibold text-brand-ink">
        分享资料与申请分类
      </summary>
      <section aria-labelledby={titleId}>
        <header className="border-y border-slate-200 px-5 py-4">
          <h2 id={titleId} className="m-0 text-base font-bold text-slate-950">
            提交学习资源草稿
          </h2>
          <p className="mb-0 mt-1 text-sm text-slate-600">
            草稿不会直接展示；它必须经过独立去标识、审核和发布。
          </p>
        </header>
        <form className="grid gap-3 p-5 lg:grid-cols-2" onSubmit={submitDraft}>
          <label className="grid gap-1 text-sm text-slate-700">
            标题
            <Input
              aria-label="草稿标题"
              value={draft.title}
              onChange={(event) =>
                setDraft({ ...draft, title: event.target.value })
              }
              required
              disabled={draftBusy}
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            来源名称
            <Input
              aria-label="草稿来源名称"
              value={draft.source_name}
              onChange={(event) =>
                setDraft({ ...draft, source_name: event.target.value })
              }
              required
              disabled={draftBusy}
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            分类
            <select
              className="h-10 rounded-md border border-slate-300 bg-surface px-3"
              value={draft.category_id ?? ""}
              onChange={(event) =>
                setDraft({ ...draft, category_id: event.target.value || null })
              }
              disabled={draftBusy}
            >
              <option value="">未分类</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            标签（逗号分隔）
            <Input
              aria-label="草稿标签"
              value={draftTags}
              onChange={(event) => setDraftTags(event.target.value)}
              disabled={draftBusy}
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700 lg:col-span-2">
            摘要
            <textarea
              className="min-h-20 rounded-md border border-slate-300 px-3 py-2"
              value={draft.summary}
              onChange={(event) =>
                setDraft({ ...draft, summary: event.target.value })
              }
              required
              disabled={draftBusy}
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700 lg:col-span-2">
            正文
            <textarea
              className="min-h-32 rounded-md border border-slate-300 px-3 py-2"
              value={draft.content}
              onChange={(event) =>
                setDraft({ ...draft, content: event.target.value })
              }
              required
              disabled={draftBusy}
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700 lg:col-span-2">
            提交理由
            <textarea
              className="min-h-20 rounded-md border border-slate-300 px-3 py-2"
              value={draft.submission_reason}
              onChange={(event) =>
                setDraft({ ...draft, submission_reason: event.target.value })
              }
              required
              disabled={draftBusy}
            />
          </label>
          <div className="lg:col-span-2">
            <Button type="submit" isDisabled={draftBusy}>
              {draftBusy ? <Spinner size="sm" /> : "提交草稿"}
            </Button>
          </div>
          {draftMessage && (
            <p
              className="m-0 text-sm text-slate-700 lg:col-span-2"
              role="status"
            >
              {draftMessage}
            </p>
          )}
        </form>
        <form
          className="grid gap-3 border-t border-slate-100 p-5 lg:grid-cols-2"
          onSubmit={proposeCategory}
        >
          <p className="m-0 text-sm font-semibold text-slate-950 lg:col-span-2">
            没有合适的分类？提交分类申请
          </p>
          <label className="grid gap-1 text-sm text-slate-700">
            分类名称
            <Input
              aria-label="申请分类名称"
              value={proposal}
              onChange={(event) => setProposal(event.target.value)}
              placeholder="分类名称"
              required
              disabled={proposalBusy}
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            申请理由
            <Input
              aria-label="申请分类理由"
              value={proposalReason}
              onChange={(event) => setProposalReason(event.target.value)}
              placeholder="申请理由"
              required
              disabled={proposalBusy}
            />
          </label>
          <div className="lg:col-span-2">
            <Button type="submit" variant="secondary" isDisabled={proposalBusy}>
              {proposalBusy ? <Spinner size="sm" /> : "申请分类"}
            </Button>
          </div>
          {proposalMessage && (
            <p
              className="m-0 text-sm text-slate-700 lg:col-span-2"
              role="status"
            >
              {proposalMessage}
            </p>
          )}
        </form>
      </section>
    </details>
  );
}
