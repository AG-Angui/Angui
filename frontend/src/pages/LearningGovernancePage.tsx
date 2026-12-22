import { Button, Input, Spinner } from "@heroui/react";
import {
  BookCheck,
  BookOpen,
  ChevronRight,
  FilePlus2,
  Layers3,
  Search,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createManagedLearningQuestion,
  createManagedLearningResource,
  listManagedLearningCategories,
  listManagedLearningQuestions,
  listManagedLearningResources,
  transitionManagedLearningCategory,
  transitionManagedLearningQuestion,
  transitionManagedLearningResource,
  createKnowledgeBase,
  listKnowledgeBases,
  previewKnowledgeImport,
  createKnowledgeItem,
  createKnowledgeTerm,
  updateKnowledgeItem,
  listKnowledgeTerms,
  disableKnowledgeTerm,
  previewKnowledgeItemForLearner,
  getKnowledgeOverview,
  uploadKnowledgeImage,
  downloadKnowledgeImage,
  uploadKnowledgeAttachment,
  downloadKnowledgeAttachment,
} from "../api/learning";
import type {
  CreateLearningQuestionInput,
  CreateLearningResourceInput,
  LearningContentLifecycle,
  ManagedLearningCategory,
  ManagedLearningQuestion,
  ManagedLearningResource,
} from "../api/learning";
import { ApiClientError } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { ErrorState, LoadingState } from "../components/ContentState";
import { KnowledgeLibraryTable } from "../components/KnowledgeLibraryTable";
import { KnowledgeImportPreview } from "../components/KnowledgeImportPreview";
import "./LearningGovernancePage.css";

const effectiveAt = () => new Date().toISOString();

function TextareaField({
  label,
  value,
  onChange,
  className = "",
  minRows = 3,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  className?: string;
  minRows?: number;
  required?: boolean;
}) {
  return (
    <label className={`grid gap-1 text-sm text-slate-700 ${className}`}>
      <span>
        {label}
        {required && (
          <span aria-hidden="true" className="ml-1 text-rose-600">
            *
          </span>
        )}
      </span>
      <textarea
        aria-label={label}
        className="min-h-24 rounded-md border border-slate-300 bg-surface px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        rows={minRows}
        value={value}
        onChange={onChange}
        required={required}
      />
    </label>
  );
}

function errorMessage(cause: unknown) {
  return cause instanceof ApiClientError
    ? (cause.detail ?? cause.message)
    : "暂时无法完成内容治理操作，请稍后重试。";
}

function isMissingCategoryEndpoint(cause: unknown) {
  return (
    cause instanceof ApiClientError &&
    cause.status === 404 &&
    cause.code === "not_found"
  );
}

function parseTags(value: string) {
  return value
    .split("，")
    .flatMap((part) => part.split(","))
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function transitionLabel(state: LearningContentLifecycle["state"]) {
  const labels: Record<LearningContentLifecycle["state"], string> = {
    submitted: "待脱敏",
    deidentified: "待审核",
    reviewed: "待发布",
    published: "已发布",
    withdrawn: "已撤回",
    unmanaged: "未纳入治理",
  };
  return labels[state];
}

function LifecycleActions({
  lifecycle,
  currentUserId,
  onAction,
  busy,
  canAbandonCorrection,
}: {
  lifecycle: LearningContentLifecycle;
  currentUserId?: string;
  onAction: (action: "deidentify" | "review" | "publish" | "withdraw") => void;
  busy: boolean;
  canAbandonCorrection: boolean;
}) {
  const action =
    lifecycle.state === "submitted"
      ? "deidentify"
      : lifecycle.state === "deidentified"
        ? "review"
        : lifecycle.state === "reviewed"
          ? "publish"
          : lifecycle.state === "published"
            ? "withdraw"
            : null;
  const labels = {
    deidentify: "确认脱敏",
    review: "确认审核",
    publish: "发布",
    withdraw: "撤回",
  };
  const isSubmitter = lifecycle.submitted_by_user_id === currentUserId;
  const requiresIndependentReviewer =
    action === "deidentify" || action === "review";
  const disabledForIndependence = requiresIndependentReviewer && isSubmitter;
  const description = disabledForIndependence
    ? action === "deidentify"
      ? "提交人不能确认本条内容的脱敏，请由另一名管理员处理。"
      : "提交人不能确认本条内容的审核，请由另一名管理员处理。"
    : null;

  const canAbandon =
    canAbandonCorrection &&
    ["submitted", "deidentified", "reviewed"].includes(lifecycle.state);
  return action || canAbandon ? (
    <div className="grid justify-items-end gap-1">
      {action && (
        <Button
          size="sm"
          variant={action === "withdraw" ? "danger" : "secondary"}
          isDisabled={busy || disabledForIndependence}
          onPress={() => onAction(action)}
        >
          {labels[action]}
        </Button>
      )}
      {canAbandon && (
        <Button
          size="sm"
          variant="danger"
          isDisabled={busy}
          onPress={() => onAction("withdraw")}
        >
          放弃更正
        </Button>
      )}
      {description && (
        <span className="max-w-64 text-right text-xs leading-5 text-amber-700">
          {description}
        </span>
      )}
    </div>
  ) : null;
}

export function LearningGovernancePage() {
  const { user, token } = useAuth();
  return token && user?.global_capabilities.includes("admin") ? (
    <GovernanceWorkspace key={`${user.id}:${token}`} />
  ) : (
    <ErrorState message="需要管理员权限才能访问学习治理。" />
  );
}

function GovernanceWorkspace() {
  const { token, user } = useAuth();
  const [resources, setResources] = useState<ManagedLearningResource[]>([]);
  const [categories, setCategories] = useState<ManagedLearningCategory[]>([]);
  const [questions, setQuestions] = useState<ManagedLearningQuestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [operationError, setOperationError] = useState("");
  const [knowledgeSaveError, setKnowledgeSaveError] = useState("");
  const [knowledgeSaveNotice, setKnowledgeSaveNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [resourceForm, setResourceForm] = useState<CreateLearningResourceInput>(
    {
      title: "",
      summary: "",
      content: "",
      resource_type: "manual",
      tags: [],
      category_id: null,
      source_name: "",
      source_url: null,
      visibility: "learner",
      effective_at: effectiveAt(),
      permitted_use: "training",
      submission_reason: "",
    },
  );
  const [resourceTags, setResourceTags] = useState("");
  const [questionForm, setQuestionForm] = useState<CreateLearningQuestionInput>(
    {
      source_resource_id: "",
      prompt: "",
      question_type: "single_choice",
      difficulty: "basic",
      tags: [],
      options: [
        { id: "A", text: "" },
        { id: "B", text: "" },
      ],
      correct_option_id: "",
      explanation: "",
      visibility: "learner",
      effective_at: effectiveAt(),
      permitted_use: "training",
      submission_reason: "",
    },
  );
  const [questionTags, setQuestionTags] = useState("");
  const [knowledgeBases, setKnowledgeBases] = useState<
    import("../api/learning").KnowledgeBase[]
  >([]);
  const [knowledgeOverview, setKnowledgeOverview] = useState<
    import("../api/learning").KnowledgeOverview | null
  >(null);
  const [knowledgeBaseName, setKnowledgeBaseName] = useState("");
  const [knowledgeBaseDescription, setKnowledgeBaseDescription] = useState("");
  const [knowledgeImport, setKnowledgeImport] = useState<
    import("../api/learning").KnowledgeImportBatch | null
  >(null);
  const [knowledgeItems, setKnowledgeItems] = useState<
    import("../api/learning").KnowledgeItem[]
  >([]);
  const [knowledgeRefresh, setKnowledgeRefresh] = useState(0);
  const csvUploadInFlight = useRef(false);
  const csvRetryFile = useRef<{ baseId: string; file: File } | null>(null);
  const [csvUploadError, setCsvUploadError] = useState("");
  const [knowledgeTerms, setKnowledgeTerms] = useState<
    import("../api/learning").KnowledgeTerm[]
  >([]);
  const [knowledgeTermName, setKnowledgeTermName] = useState("");
  const [knowledgeTermKind, setKnowledgeTermKind] = useState<
    "category" | "tag"
  >("category");
  const [learnerPreview, setLearnerPreview] = useState<
    import("../api/learning").KnowledgeSearchResult | null
  >(null);
  const [knowledgeImageUrls, setKnowledgeImageUrls] = useState<
    Record<string, string>
  >({});
  const [knowledgeImageStates, setKnowledgeImageStates] = useState<
    Record<string, "loading" | "failed">
  >({});
  const knowledgeImageQueue = useRef<
    Array<{ itemId: string; imageId: string }>
  >([]);
  const knowledgeImageActive = useRef(0);
  const knowledgeImageInFlight = useRef(new Set<string>());
  const knowledgeImageControllers = useRef(new Map<string, AbortController>());
  const knowledgeImageGeneration = useRef(0);
  const [knowledgeItemBaseId, setKnowledgeItemBaseId] = useState("");
  const [knowledgeItemForm, setKnowledgeItemForm] = useState({
    title: "",
    summary: "",
    content: "",
    category: "",
    keywords: "",
    source_name: "",
    source_url: "",
  });
  const [editingKnowledgeItemId, setEditingKnowledgeItemId] = useState<
    string | null
  >(null);
  const [governanceView, setGovernanceView] = useState<
    "all" | "resources" | "questions" | "knowledge" | "categories"
  >("resources");
  const [resourceQuery, setResourceQuery] = useState("");
  const [resourceStateFilter, setResourceStateFilter] = useState<
    LearningContentLifecycle["state"] | "all"
  >("all");
  const [selectedQuestion, setSelectedQuestion] =
    useState<ManagedLearningQuestion | null>(null);
  const [selectedKnowledge, setSelectedKnowledge] = useState<
    import("../api/learning").KnowledgeItem | null
  >(null);
  const [questionQuery, setQuestionQuery] = useState("");
  const [selectedResource, setSelectedResource] =
    useState<ManagedLearningResource | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setLoadError("");
    try {
      const [nextResources, nextQuestions] = await Promise.all([
        listManagedLearningResources(token),
        listManagedLearningQuestions(token),
      ]);
      setResources(nextResources);
      setSelectedResource((current) =>
        current
          ? (nextResources.find((item) => item.id === current.id) ?? null)
          : null,
      );
      setQuestions(nextQuestions);
      setSelectedQuestion((current) =>
        current
          ? (nextQuestions.find((item) => item.id === current.id) ?? null)
          : null,
      );
      const bases = await listKnowledgeBases(token).catch(() => []);
      setKnowledgeBases(bases);
      if (bases[0]) {
        setKnowledgeOverview(
          await getKnowledgeOverview(token, bases[0].id).catch(() => null),
        );
      } else {
        setKnowledgeOverview(null);
      }
      // Keep resource governance usable while rolling out the optional
      // category-governance endpoint to older deployments.
      const nextCategories =
        typeof listManagedLearningCategories === "function"
          ? await listManagedLearningCategories(token).catch((cause) => {
              if (isMissingCategoryEndpoint(cause)) return [];
              throw cause;
            })
          : [];
      setCategories(nextCategories);
      setLoaded(true);
    } catch (cause) {
      setLoadError(errorMessage(cause));
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    knowledgeImageGeneration.current += 1;
    knowledgeImageQueue.current = [];
    knowledgeImageControllers.current.forEach((controller) =>
      controller.abort(),
    );
    knowledgeImageControllers.current.clear();
    knowledgeImageActive.current = 0;
    knowledgeImageInFlight.current.clear();
    setKnowledgeImageStates({});
    setKnowledgeImageUrls((current) => {
      Object.values(current).forEach((url) => URL.revokeObjectURL(url));
      return {};
    });
    return () => {
      knowledgeImageGeneration.current += 1;
      knowledgeImageQueue.current = [];
      knowledgeImageControllers.current.forEach((controller) =>
        controller.abort(),
      );
      knowledgeImageControllers.current.clear();
      knowledgeImageActive.current = 0;
      knowledgeImageInFlight.current.clear();
      setKnowledgeImageUrls((current) => {
        Object.values(current).forEach((url) => URL.revokeObjectURL(url));
        return {};
      });
    };
  }, [knowledgeItems, token]);

  const drainKnowledgeImageQueue = () => {
    if (!token) return;
    const generation = knowledgeImageGeneration.current;
    while (
      knowledgeImageActive.current < 2 &&
      knowledgeImageQueue.current.length > 0
    ) {
      const request = knowledgeImageQueue.current.shift();
      if (!request) break;
      const key = request.imageId;
      if (knowledgeImageInFlight.current.has(key) || knowledgeImageUrls[key])
        continue;
      knowledgeImageActive.current += 1;
      knowledgeImageInFlight.current.add(key);
      setKnowledgeImageStates((current) => ({ ...current, [key]: "loading" }));
      const controller = new AbortController();
      knowledgeImageControllers.current.set(key, controller);
      void downloadKnowledgeImage(token, request.itemId, request.imageId, {
        signal: controller.signal,
      })
        .then((blob) => {
          if (knowledgeImageGeneration.current !== generation) return;
          const url = URL.createObjectURL(blob);
          setKnowledgeImageUrls((current) => ({ ...current, [key]: url }));
          setKnowledgeImageStates((current) => {
            const next = { ...current };
            delete next[key];
            return next;
          });
        })
        .catch(() => {
          if (knowledgeImageGeneration.current === generation) {
            setKnowledgeImageStates((current) => ({
              ...current,
              [key]: "failed",
            }));
          }
        })
        .finally(() => {
          knowledgeImageActive.current -= 1;
          knowledgeImageInFlight.current.delete(key);
          knowledgeImageControllers.current.delete(key);
          drainKnowledgeImageQueue();
        });
    }
  };

  const openKnowledgeImage = (itemId: string, imageId: string) => {
    if (
      !token ||
      knowledgeImageUrls[imageId] ||
      knowledgeImageInFlight.current.has(imageId)
    )
      return;
    knowledgeImageQueue.current = knowledgeImageQueue.current.filter(
      (request) => request.imageId !== imageId,
    );
    knowledgeImageQueue.current.push({ itemId, imageId });
    drainKnowledgeImageQueue();
  };

  const createBase = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !knowledgeBaseName.trim()) return;
    setOperationError("");
    setBusyId("knowledge-base");
    void createKnowledgeBase(token, {
      name: knowledgeBaseName,
      description: knowledgeBaseDescription,
      visibility: "learner",
    })
      .then((base) => {
        setKnowledgeBases((current) => [...current, base]);
        setKnowledgeBaseName("");
        setKnowledgeBaseDescription("");
      })
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const uploadKnowledgeCsv = (baseId: string, file: File) => {
    if (!token || csvUploadInFlight.current) return;
    csvUploadInFlight.current = true;
    csvRetryFile.current = { baseId, file };
    setCsvUploadError("");
    setOperationError("");
    setKnowledgeImport(null);
    setKnowledgeItemBaseId(baseId);
    setBusyId("knowledge-import");
    void previewKnowledgeImport(token, baseId, file)
      .then(setKnowledgeImport)
      .catch((cause) => setCsvUploadError(errorMessage(cause)))
      .finally(() => {
        csvUploadInFlight.current = false;
        setBusyId("");
      });
  };
  const loadKnowledgeItems = (baseId: string) => {
    if (!token || !baseId) return;
    setKnowledgeItemBaseId(baseId);
    setKnowledgeRefresh((value) => value + 1);
    setKnowledgeItems([]);
    void Promise.all([
      listKnowledgeTerms(token, baseId),
      getKnowledgeOverview(token, baseId),
    ])
      .then(([terms, overview]) => {
        setKnowledgeTerms(terms);
        setKnowledgeOverview(overview);
      })
      .catch((cause) => setOperationError(errorMessage(cause)));
  };
  const addKnowledgeTerm = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !knowledgeItemBaseId || !knowledgeTermName.trim()) return;
    setOperationError("");
    setBusyId("knowledge-term");
    void createKnowledgeTerm(token, knowledgeItemBaseId, {
      kind: knowledgeTermKind,
      name: knowledgeTermName,
    })
      .then((term) => {
        setKnowledgeTerms((current) =>
          [...current, term].sort(
            (a, b) =>
              a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name),
          ),
        );
        setKnowledgeTermName("");
      })
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const archiveKnowledgeTerm = (
    term: import("../api/learning").KnowledgeTerm,
  ) => {
    if (!token) return;
    const reason = window.prompt(`停用“${term.name}”的理由`);
    if (!reason?.trim()) return;
    setBusyId(term.id);
    void disableKnowledgeTerm(token, term.id, reason)
      .then((updated) =>
        setKnowledgeTerms((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        ),
      )
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const uploadItemImages = (
    itemId: string,
    files: FileList | File[] | null,
  ) => {
    if (!token || !files?.length) return;
    setBusyId(itemId);
    void Promise.all(
      Array.from(files).map((file) =>
        uploadKnowledgeImage(token, itemId, file),
      ),
    )
      .then(() => loadKnowledgeItems(knowledgeItemBaseId))
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const uploadItemAttachment = (itemId: string, file: File | null) => {
    if (!token || !file) return;
    setBusyId(itemId);
    void uploadKnowledgeAttachment(token, itemId, file)
      .then(() => loadKnowledgeItems(knowledgeItemBaseId))
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const openItemAttachment = (
    itemId: string,
    attachmentId: string,
    fileName: string,
  ) => {
    if (!token) return;
    void downloadKnowledgeAttachment(token, itemId, attachmentId)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      })
      .catch((cause) => setOperationError(errorMessage(cause)));
  };
  const createItem = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !knowledgeItemBaseId || busyId) return;
    setKnowledgeSaveError("");
    setKnowledgeSaveNotice("");
    setBusyId("knowledge-item");
    const input = {
      title: knowledgeItemForm.title,
      summary: knowledgeItemForm.summary,
      content: knowledgeItemForm.content,
      category: knowledgeItemForm.category,
      category_id: null,
      keywords: parseTags(knowledgeItemForm.keywords),
      source_name: knowledgeItemForm.source_name,
      source_url: knowledgeItemForm.source_url.trim() || null,
      visibility: "learner",
    };
    const operation = editingKnowledgeItemId
      ? updateKnowledgeItem(token, editingKnowledgeItemId, input)
      : createKnowledgeItem(token, knowledgeItemBaseId, {
          ...input,
          previous_version_id: null,
          images: [],
        });
    void operation
      .then(() => {
        setKnowledgeItemForm({
          title: "",
          summary: "",
          content: "",
          category: "",
          keywords: "",
          source_name: "",
          source_url: "",
        });
        setEditingKnowledgeItemId(null);
        setKnowledgeSaveNotice("知识条目已保存，发布状态以治理流程为准。");
        setKnowledgeRefresh((value) => value + 1);
      })
      .catch((cause) => setKnowledgeSaveError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const editKnowledgeItem = (item: import("../api/learning").KnowledgeItem) => {
    setKnowledgeSaveError("");
    setKnowledgeSaveNotice("");
    setEditingKnowledgeItemId(item.knowledge_item_id);
    setKnowledgeItemForm({
      title: item.title,
      summary: item.summary,
      content: item.content,
      category: item.category,
      keywords: item.keywords.join(", "),
      source_name: item.source_name,
      source_url: item.source_url ?? "",
    });
    setSelectedKnowledge(null);
    requestAnimationFrame(() => {
      const editor = document.getElementById("knowledge-editor");
      editor?.scrollIntoView({ block: "start" });
      editor?.querySelector<HTMLInputElement>("input")?.focus();
    });
  };
  if (isLoading && !loaded)
    return <LoadingState label="正在加载学习内容治理记录" />;
  if (loadError && !loaded)
    return <ErrorState message={loadError} onRetry={() => void load()} />;

  const actOnResource = (
    resource: ManagedLearningResource,
    action: "deidentify" | "review" | "publish" | "withdraw",
  ) => {
    const reason = reasons[resource.id]?.trim() ?? "";
    if (busyId) return;
    if (!token || !reason) {
      setOperationError("请填写本次操作理由。");
      return;
    }
    setOperationError("");
    setBusyId(resource.id);
    void transitionManagedLearningResource(token, resource.id, action, reason)
      .then(() => {
        setReasons((current) => ({ ...current, [resource.id]: "" }));
        return load();
      })
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const actOnQuestion = (
    question: ManagedLearningQuestion,
    action: "deidentify" | "review" | "publish" | "withdraw",
  ) => {
    const reason = reasons[question.id]?.trim() ?? "";
    if (busyId) return;
    if (!token || !reason) {
      setOperationError("请填写本次操作理由。");
      return;
    }
    setOperationError("");
    setBusyId(question.id);
    void transitionManagedLearningQuestion(token, question.id, action, reason)
      .then(() => {
        setReasons((current) => ({ ...current, [question.id]: "" }));
        return load();
      })
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const actOnCategory = (
    category: ManagedLearningCategory,
    action: "enable" | "reject" | "disable",
  ) => {
    const reason = reasons[category.id]?.trim() ?? "";
    if (busyId) return;
    if (!token || !reason) {
      setOperationError("请填写本次操作理由。");
      return;
    }
    setOperationError("");
    setBusyId(category.id);
    void transitionManagedLearningCategory(token, category.id, action, reason)
      .then(() => {
        setReasons((current) => ({ ...current, [category.id]: "" }));
        return load();
      })
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };

  const submitResource = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || busyId) return;
    setOperationError("");
    setBusyId("new-resource");
    void createManagedLearningResource(token, {
      ...resourceForm,
      tags: parseTags(resourceTags),
      source_url: resourceForm.source_url?.trim() || null,
    })
      .then(() => {
        setResourceForm({
          ...resourceForm,
          title: "",
          summary: "",
          content: "",
          tags: [],
          category_id: null,
          source_name: "",
          source_url: null,
          previous_version_id: null,
          submission_reason: "",
        });
        setResourceTags("");
        return load();
      })
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const submitQuestion = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) return;
    setOperationError("");
    const options = questionForm.options.map((option) => ({
      id: option.id.trim(),
      text: option.text.trim(),
    }));
    if (
      options.length < 2 ||
      options.some((option) => !option.id || !option.text) ||
      new Set(options.map((option) => option.id)).size !== options.length ||
      !options.some((option) => option.id === questionForm.correct_option_id)
    ) {
      setOperationError("请填写至少两个唯一选项，并选择正确答案。");
      return;
    }
    setBusyId("new-question");
    void createManagedLearningQuestion(token, {
      ...questionForm,
      tags: parseTags(questionTags),
      options,
    })
      .then(() => {
        setQuestionForm({
          ...questionForm,
          prompt: "",
          tags: [],
          options: [
            { id: "A", text: "" },
            { id: "B", text: "" },
          ],
          correct_option_id: "",
          explanation: "",
          previous_version_id: null,
          submission_reason: "",
        });
        setQuestionTags("");
        return load();
      })
      .catch((cause) => setOperationError(errorMessage(cause)))
      .finally(() => setBusyId(""));
  };
  const correctionSourceResourceId = questionForm.previous_version_id
    ? questions.find(
        (question) => question.id === questionForm.previous_version_id,
      )?.source_resource_id
    : null;
  const visibleResources = (() => {
    const normalizedQuery = resourceQuery.trim().toLocaleLowerCase();
    return resources.filter((resource) => {
      const matchesState =
        resourceStateFilter === "all" ||
        resource.lifecycle.state === resourceStateFilter;
      const matchesQuery =
        !normalizedQuery ||
        [
          resource.title,
          resource.summary,
          resource.source_name,
          resource.resource_type,
          resourceTypeLabel(resource.resource_type),
          transitionLabel(resource.lifecycle.state),
        ].some((value) => value.toLocaleLowerCase().includes(normalizedQuery));
      return matchesState && matchesQuery;
    });
  })();
  const visibleQuestions = questions.filter((question) =>
    question.prompt
      .toLocaleLowerCase()
      .includes(questionQuery.trim().toLocaleLowerCase()),
  );
  const knowledgeStats = knowledgeOverview
    ? [
        ["资料库", knowledgeOverview.total_bases, "当前已接入资料库"],
        ["草稿条目", knowledgeOverview.draft_items, "知识库草稿状态"],
        ["已发布", knowledgeOverview.published_items, "可供学习端使用"],
        ["已撤回", knowledgeOverview.withdrawn_items, "知识库撤回状态"],
      ]
    : [];

  const governanceTabs = [
    { id: "all", label: "全部治理", icon: Layers3 },
    { id: "resources", label: "学习资源", icon: BookOpen },
    { id: "questions", label: "题库", icon: BookCheck },
    { id: "knowledge", label: "知识库条目", icon: FilePlus2 },
    { id: "categories", label: "分类词表", icon: Layers3 },
  ] as const;

  return (
    <div className="governance-page">
      <header className="governance-heading">
        <div>
          <p className="governance-eyebrow">内容管理工作台</p>
          <h1>学习治理</h1>
          <p>管理学习资料、来源与版本，按独立脱敏、审核和发布流程治理内容。</p>
        </div>
        <Button
          variant="secondary"
          isDisabled={Boolean(busyId) || isLoading}
          onPress={() => void load()}
        >
          刷新记录
        </Button>
      </header>
      {knowledgeStats.length > 0 && (
        <section className="governance-overview" aria-label="知识库治理概览">
          {knowledgeStats.map(([label, value, description]) => (
            <div key={label}>
              <span className="governance-stat-icon">
                <BookOpen size={20} aria-hidden="true" />
              </span>
              <div>
                <span>{label}</span>
                <strong>{value}</strong>
                <small>{description}</small>
              </div>
            </div>
          ))}
          <p>
            统计口径：知识库接口返回的条目统计，不包含独立资源和题库；草稿与已撤回数量不代表待审核或待维护任务。
          </p>
        </section>
      )}
      <nav className="governance-tabs" aria-label="治理内容导航">
        {governanceTabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={governanceView === id}
            onClick={() => setGovernanceView(id)}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      {loadError && (
        <p className="governance-feedback" role="alert">
          {loadError}
          <Button variant="secondary" onPress={() => void load()}>
            重试
          </Button>
        </p>
      )}
      {operationError && !selectedResource && !selectedQuestion && (
        <p className="governance-feedback" role="alert">
          {operationError}
        </p>
      )}
      <section
        className="mb-7 border-y border-slate-200 bg-surface"
        hidden={governanceView !== "all" && governanceView !== "knowledge"}
        aria-labelledby="knowledge-library-title"
      >
        <header className="border-b border-slate-200 px-5 py-4">
          <h2
            id="knowledge-library-title"
            className="m-0 text-base font-bold text-slate-950"
          >
            资料库管理
          </h2>
        </header>
        <details className="governance-editor">
          <summary>新建资料库</summary>
          <form
            className="grid gap-3 border-b border-slate-100 p-5 lg:grid-cols-3"
            onSubmit={createBase}
          >
            <label className="grid gap-1 text-sm text-slate-700">
              资料库名称
              <Input
                aria-label="资料库名称"
                value={knowledgeBaseName}
                onChange={(event) => setKnowledgeBaseName(event.target.value)}
                required
              />
            </label>
            <label className="grid gap-1 text-sm text-slate-700 lg:col-span-2">
              说明
              <Input
                aria-label="说明"
                value={knowledgeBaseDescription}
                onChange={(event) =>
                  setKnowledgeBaseDescription(event.target.value)
                }
              />
            </label>
            <div className="lg:col-span-3">
              <Button type="submit" isDisabled={busyId === "knowledge-base"}>
                {busyId === "knowledge-base" ? (
                  <Spinner size="sm" />
                ) : (
                  "新建资料库"
                )}
              </Button>
            </div>
          </form>
        </details>
        <div className="divide-y divide-slate-100">
          {knowledgeBases.length === 0 && (
            <p className="governance-empty">
              暂无资料库，可通过新建资料库开始录入。
            </p>
          )}
          {knowledgeBases.map((base) => (
            <article
              key={base.id}
              className="grid gap-3 px-5 py-4 lg:grid-cols-[1fr_auto]"
            >
              <div>
                <h3 className="m-0 text-sm font-semibold text-slate-950">
                  {base.name}
                </h3>
                <p className="mb-0 mt-1 text-xs text-slate-500">
                  {base.description || "无说明"} · {base.status}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  onPress={() => loadKnowledgeItems(base.id)}
                >
                  查看条目
                </Button>
                <label className="cursor-pointer rounded-full border border-slate-200 bg-surface px-4 py-2 text-sm text-slate-700 focus-within:ring-2 focus-within:ring-focus">
                  {busyId === "knowledge-import" ? "正在解析 CSV…" : "导入 CSV"}
                  <input
                    aria-label="导入 CSV"
                    className="sr-only"
                    type="file"
                    accept=".csv,text/csv"
                    disabled={busyId === "knowledge-import"}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (file) uploadKnowledgeCsv(base.id, file);
                    }}
                  />
                </label>
              </div>
            </article>
          ))}
        </div>
        {csvUploadError && (
          <div
            role="alert"
            className="border-t border-rose-200 p-4 text-sm text-rose-700"
          >
            {csvUploadError}
            <button
              type="button"
              className="ml-3 underline"
              disabled={busyId === "knowledge-import"}
              onClick={() => {
                const source = csvRetryFile.current;
                if (source) uploadKnowledgeCsv(source.baseId, source.file);
              }}
            >
              重试解析 CSV
            </button>
          </div>
        )}
        {knowledgeItemBaseId && (
          <div className="border-t border-slate-200 p-5">
            {knowledgeSaveNotice && <p role="status">{knowledgeSaveNotice}</p>}
            <details
              id="knowledge-editor"
              className="governance-editor"
              open={editingKnowledgeItemId ? true : undefined}
            >
              <summary>
                {editingKnowledgeItemId ? "编辑知识条目" : "新增知识条目"}
              </summary>
              <form
                className="mt-3 grid gap-3 lg:grid-cols-2"
                onSubmit={createItem}
              >
                <label className="governance-field">
                  知识条目标题
                  <Input
                    aria-label="知识条目标题"
                    placeholder="标题"
                    value={knowledgeItemForm.title}
                    onChange={(event) =>
                      setKnowledgeItemForm({
                        ...knowledgeItemForm,
                        title: event.target.value,
                      })
                    }
                    required
                  />
                </label>
                <label className="governance-field">
                  来源名称
                  <Input
                    aria-label="来源名称"
                    placeholder="来源名称"
                    value={knowledgeItemForm.source_name}
                    onChange={(event) =>
                      setKnowledgeItemForm({
                        ...knowledgeItemForm,
                        source_name: event.target.value,
                      })
                    }
                    required
                  />
                </label>
                <label className="governance-field">
                  分类
                  <Input
                    aria-label="分类"
                    placeholder="分类"
                    value={knowledgeItemForm.category}
                    onChange={(event) =>
                      setKnowledgeItemForm({
                        ...knowledgeItemForm,
                        category: event.target.value,
                      })
                    }
                  />
                </label>
                <label className="governance-field">
                  关键词
                  <Input
                    aria-label="关键词"
                    placeholder="关键词，逗号分隔"
                    value={knowledgeItemForm.keywords}
                    onChange={(event) =>
                      setKnowledgeItemForm({
                        ...knowledgeItemForm,
                        keywords: event.target.value,
                      })
                    }
                  />
                </label>
                <label className="governance-field">
                  摘要
                  <Input
                    className="lg:col-span-2"
                    aria-label="摘要"
                    placeholder="摘要"
                    value={knowledgeItemForm.summary}
                    onChange={(event) =>
                      setKnowledgeItemForm({
                        ...knowledgeItemForm,
                        summary: event.target.value,
                      })
                    }
                  />
                </label>
                <label className="governance-field governance-body">
                  正文
                  <textarea
                    aria-label="正文"
                    className="min-h-28 rounded-md border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
                    placeholder="正文"
                    value={knowledgeItemForm.content}
                    onChange={(event) =>
                      setKnowledgeItemForm({
                        ...knowledgeItemForm,
                        content: event.target.value,
                      })
                    }
                    required
                  />
                </label>
                <label className="governance-field">
                  来源链接
                  <Input
                    aria-label="来源链接"
                    placeholder="HTTPS 来源链接"
                    value={knowledgeItemForm.source_url}
                    onChange={(event) =>
                      setKnowledgeItemForm({
                        ...knowledgeItemForm,
                        source_url: event.target.value,
                      })
                    }
                  />
                </label>
                {knowledgeSaveError && (
                  <p role="alert" className="governance-feedback lg:col-span-2">
                    {knowledgeSaveError}
                  </p>
                )}
                <div className="flex gap-2 lg:col-span-2">
                  <Button type="submit" isDisabled={Boolean(busyId)}>
                    {busyId === "knowledge-item" ? (
                      <Spinner size="sm" />
                    ) : editingKnowledgeItemId ? (
                      "保存草稿修改"
                    ) : (
                      "保存知识条目"
                    )}
                  </Button>
                  {editingKnowledgeItemId && (
                    <Button
                      type="button"
                      variant="secondary"
                      isDisabled={Boolean(busyId)}
                      onPress={() => {
                        setKnowledgeSaveError("");
                        setEditingKnowledgeItemId(null);
                        setKnowledgeItemForm({
                          title: "",
                          summary: "",
                          content: "",
                          category: "",
                          keywords: "",
                          source_name: "",
                          source_url: "",
                        });
                      }}
                    >
                      取消编辑
                    </Button>
                  )}
                </div>
              </form>
            </details>
            <section
              className="mt-5 border-y border-slate-200 bg-slate-50 p-4"
              aria-labelledby="knowledge-term-title"
            >
              <h4
                id="knowledge-term-title"
                className="m-0 text-sm font-semibold text-slate-900"
              >
                分类与标签词表
              </h4>
              <p className="mb-3 mt-1 text-xs text-slate-600">
                停用只影响新内容选择，历史条目的分类和标签快照不会被改写。
              </p>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={addKnowledgeTerm}
              >
                <label className="grid gap-1 text-xs text-slate-700">
                  类型
                  <select
                    className="h-9 rounded-md border border-slate-300 bg-surface px-2 text-sm"
                    value={knowledgeTermKind}
                    onChange={(event) =>
                      setKnowledgeTermKind(
                        event.target.value as "category" | "tag",
                      )
                    }
                  >
                    <option value="category">分类</option>
                    <option value="tag">标签</option>
                  </select>
                </label>
                <label className="grid min-w-56 gap-1 text-xs text-slate-700">
                  名称
                  <Input
                    aria-label="词表名称"
                    value={knowledgeTermName}
                    onChange={(event) =>
                      setKnowledgeTermName(event.target.value)
                    }
                    placeholder="例如：安全巡查"
                    required
                  />
                </label>
                <Button
                  type="submit"
                  size="sm"
                  isDisabled={busyId === "knowledge-term"}
                >
                  新增词条
                </Button>
              </form>
              <div className="mt-3 flex flex-wrap gap-2">
                {knowledgeTerms.length === 0 ? (
                  <span className="text-xs text-slate-500">暂无词条</span>
                ) : (
                  knowledgeTerms.map((term) => (
                    <span
                      key={term.id}
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${term.status === "active" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-100 text-slate-500"}`}
                    >
                      <span>
                        {term.kind === "category" ? "分类" : "标签"}：
                        {term.name}
                      </span>
                      {term.status === "active" && (
                        <button
                          type="button"
                          className="font-semibold underline"
                          disabled={busyId === term.id}
                          onClick={() => archiveKnowledgeTerm(term)}
                        >
                          停用
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>
            </section>
            {token && (
              <KnowledgeLibraryTable
                compact
                key={knowledgeItemBaseId}
                token={token}
                baseId={knowledgeItemBaseId}
                refresh={knowledgeRefresh}
                onItems={setKnowledgeItems}
                renderActions={(item) => (
                  <div>
                    <button
                      type="button"
                      className="governance-link"
                      onClick={() => setSelectedKnowledge(item)}
                    >
                      查看详情
                    </button>
                    <details>
                      <summary>条目操作</summary>
                      <div className="flex flex-col items-start gap-2 text-xs">
                        {item.status === "draft" && (
                          <button
                            type="button"
                            className="underline"
                            onClick={() => editKnowledgeItem(item)}
                          >
                            编辑条目
                          </button>
                        )}
                        {item.status === "published" && (
                          <button
                            type="button"
                            className="underline"
                            onClick={() => {
                              void previewKnowledgeItemForLearner(
                                token,
                                item.knowledge_item_id,
                              )
                                .then(setLearnerPreview)
                                .catch((cause) =>
                                  setOperationError(errorMessage(cause)),
                                );
                            }}
                          >
                            查看学习端展示
                          </button>
                        )}
                        {item.images.map((image) => (
                          <button
                            type="button"
                            key={image.id}
                            className="underline"
                            onClick={() =>
                              openKnowledgeImage(
                                item.knowledge_item_id,
                                image.id,
                              )
                            }
                          >
                            {knowledgeImageUrls[image.id]
                              ? "打开图片"
                              : knowledgeImageStates[image.id] === "failed"
                                ? "重试加载图片"
                                : "查看图片"}
                          </button>
                        ))}
                        {item.images.map(
                          (image) =>
                            knowledgeImageUrls[image.id] && (
                              <a
                                key={image.id}
                                href={knowledgeImageUrls[image.id]}
                                target="_blank"
                                rel="noreferrer"
                                className="underline"
                              >
                                查看已加载图片
                              </a>
                            ),
                        )}
                        {item.status === "draft" && (
                          <label className="cursor-pointer rounded border px-2 py-1">
                            上传图片
                            <input
                              className="sr-only"
                              type="file"
                              accept="image/*"
                              disabled={busyId === item.knowledge_item_id}
                              onChange={(event) => {
                                const file = event.currentTarget.files?.[0];
                                event.currentTarget.value = "";
                                if (file)
                                  uploadItemImages(item.knowledge_item_id, [
                                    file,
                                  ]);
                              }}
                            />
                          </label>
                        )}
                        {item.status === "draft" && (
                          <label className="cursor-pointer rounded border px-2 py-1">
                            上传 PDF 附件
                            <input
                              className="sr-only"
                              type="file"
                              accept="application/pdf,.pdf"
                              disabled={busyId === item.knowledge_item_id}
                              onChange={(event) => {
                                const file = event.currentTarget.files?.[0];
                                event.currentTarget.value = "";
                                if (file)
                                  uploadItemAttachment(
                                    item.knowledge_item_id,
                                    file,
                                  );
                              }}
                            />
                          </label>
                        )}
                        {(item.attachments ?? []).map((attachment) => (
                          <button
                            type="button"
                            key={attachment.id}
                            className="underline"
                            onClick={() =>
                              openItemAttachment(
                                item.knowledge_item_id,
                                attachment.id,
                                attachment.file_name,
                              )
                            }
                          >
                            {attachment.file_name}
                          </button>
                        ))}
                      </div>
                    </details>
                  </div>
                )}
              />
            )}
          </div>
        )}
        {knowledgeImport && token && (
          <KnowledgeImportPreview
            key={knowledgeImport.id}
            token={token}
            batch={knowledgeImport}
            onChange={setKnowledgeImport}
            onImported={() => {
              setKnowledgeRefresh((value) => value + 1);
            }}
            onClose={() => setKnowledgeImport(null)}
          />
        )}
      </section>
      {learnerPreview && (
        <GovernanceDrawer
          title={learnerPreview.title}
          onClose={() => setLearnerPreview(null)}
        >
          {" "}
          <p className="mt-2 text-slate-600">{learnerPreview.summary}</p>
          <p className="mt-3 text-xs text-slate-500">
            {learnerPreview.category} · {learnerPreview.keywords.join("、")}
          </p>
          <div className="mt-4 whitespace-pre-wrap leading-7">
            {learnerPreview.content}
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            {learnerPreview.images.map((image) =>
              knowledgeImageUrls[image.id] ? (
                <img
                  key={image.id}
                  src={knowledgeImageUrls[image.id]}
                  alt={`${learnerPreview.title} 附图`}
                  className="max-h-56 max-w-full rounded-sm object-contain"
                />
              ) : (
                <Button
                  key={image.id}
                  size="sm"
                  variant="secondary"
                  onPress={() =>
                    openKnowledgeImage(
                      learnerPreview.knowledge_item_id,
                      image.id,
                    )
                  }
                >
                  加载附图
                </Button>
              ),
            )}
          </div>
          <p className="mt-4 text-xs text-slate-500">
            来源：{learnerPreview.source_name} · v{learnerPreview.version}
          </p>
          {learnerPreview.attachments.length > 0 && (
            <ul className="mt-3 space-y-1">
              {learnerPreview.attachments.map((attachment) => (
                <li key={attachment.id}>
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() =>
                      openItemAttachment(
                        learnerPreview.knowledge_item_id,
                        attachment.id,
                        attachment.file_name,
                      )
                    }
                  >
                    下载 {attachment.file_name}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </GovernanceDrawer>
      )}
      <section
        className="mb-7 border-y border-slate-200 bg-surface"
        hidden={governanceView !== "all" && governanceView !== "categories"}
        aria-labelledby="category-governance-title"
      >
        <header className="border-b border-slate-200 px-5 py-4">
          <h2
            id="category-governance-title"
            className="m-0 text-base font-bold text-slate-950"
          >
            知识分类治理
          </h2>
        </header>
        <div className="divide-y divide-slate-100">
          {categories.length === 0 ? (
            <p className="m-0 px-5 py-6 text-sm text-slate-600">
              暂无分类申请。
            </p>
          ) : (
            categories.map((category, categoryIndex) => (
              <div
                key={category.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >
                <div>
                  <p className="m-0 text-sm font-semibold text-slate-950">
                    {category.name}
                  </p>
                  <p className="mb-0 mt-1 text-xs text-slate-500">
                    状态：{category.status}
                  </p>
                </div>
                {category.status === "pending" ||
                category.status === "enabled" ? (
                  <div className="grid gap-2 sm:min-w-80">
                    <label className="grid gap-1 text-xs text-slate-600">
                      分类操作理由
                      <Input
                        aria-label={
                          categories.length > 0 && categoryIndex === 0
                            ? "操作理由"
                            : `操作理由：${category.name}`
                        }
                        value={reasons[category.id] ?? ""}
                        onChange={(event) =>
                          setReasons((current) => ({
                            ...current,
                            [category.id]: event.target.value,
                          }))
                        }
                        maxLength={1000}
                        placeholder="本次分类操作理由"
                      />
                    </label>
                    <div className="flex gap-2">
                      {category.status === "enabled" ? (
                        <Button
                          variant="danger"
                          isDisabled={Boolean(busyId)}
                          onPress={() => {
                            if (
                              window.confirm(`确认停用分类“${category.name}”？`)
                            )
                              actOnCategory(category, "disable");
                          }}
                        >
                          停用
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            isDisabled={busyId === category.id}
                            onPress={() => actOnCategory(category, "enable")}
                          >
                            启用
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            isDisabled={busyId === category.id}
                            onPress={() => {
                              if (
                                window.confirm(
                                  `确认驳回分类“${category.name}”？`,
                                )
                              )
                                actOnCategory(category, "reject");
                            }}
                          >
                            驳回
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>
      </section>

      <section
        className="governance-records"
        hidden={governanceView !== "all" && governanceView !== "resources"}
        aria-labelledby="resource-records-title"
      >
        <header>
          <h2 id="resource-records-title">资源治理记录</h2>
          <p>查看来源与版本，再进入详情执行已有治理操作。</p>
        </header>
        <div className="governance-toolbar">
          <label>
            治理状态
            <select
              value={resourceStateFilter}
              onChange={(event) =>
                setResourceStateFilter(
                  event.target.value as typeof resourceStateFilter,
                )
              }
            >
              <option value="all">全部状态</option>
              {(
                [
                  "submitted",
                  "deidentified",
                  "reviewed",
                  "published",
                  "withdrawn",
                  "unmanaged",
                ] as const
              ).map((state) => (
                <option key={state} value={state}>
                  {transitionLabel(state)}
                </option>
              ))}
            </select>
          </label>
          <label className="governance-search">
            搜索资源
            <span>
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={resourceQuery}
                onChange={(event) => setResourceQuery(event.target.value)}
                placeholder="标题、来源或状态"
              />
            </span>
          </label>
        </div>
        <div className="governance-table-wrap">
          <table className="governance-table">
            <caption className="sr-only">学习资源治理列表</caption>
            <colgroup>
              {[32, 11, 17, 7, 11, 13, 9].map((width, index) => (
                <col key={index} style={{ width: `${width}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {[
                  "资源标题",
                  "类型",
                  "来源",
                  "版本",
                  "状态",
                  "最近治理时间",
                  "操作",
                ].map((title) => (
                  <th scope="col" key={title}>
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleResources.map((resource) => (
                <tr key={resource.id}>
                  <td>{resource.title}</td>
                  <td>{resourceTypeLabel(resource.resource_type)}</td>
                  <td>{resource.source_name}</td>
                  <td>v{resource.version}</td>
                  <td>
                    <span className="governance-status">
                      {transitionLabel(resource.lifecycle.state)}
                    </span>
                  </td>
                  <td>{resourceTime(resource)}</td>
                  <td>
                    <button
                      className="governance-link"
                      onClick={() => setSelectedResource(resource)}
                      aria-label={`查看详情：${resource.title}`}
                    >
                      详情
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="governance-mobile-records">
          {visibleResources.map((resource) => (
            <article key={resource.id}>
              <header>
                <h3>{resource.title}</h3>
                <span className="governance-status">
                  {transitionLabel(resource.lifecycle.state)}
                </span>
              </header>
              <dl>
                <dt>资源类型</dt>
                <dd>{resourceTypeLabel(resource.resource_type)}</dd>
                <dt>来源</dt>
                <dd>{resource.source_name}</dd>
                <dt>版本</dt>
                <dd>v{resource.version}</dd>
                <dt>最近治理</dt>
                <dd>{resourceTime(resource)}</dd>
              </dl>
              <button
                className="governance-link"
                onClick={() => setSelectedResource(resource)}
                aria-label={`查看详情：${resource.title}`}
              >
                查看详情
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </article>
          ))}
        </div>
        {visibleResources.length === 0 && (
          <p className="governance-empty">
            {resources.length
              ? "没有符合筛选条件的资源。调整状态或清空搜索后重试。"
              : "暂无资源记录，可通过新增学习资源提交首版。"}
          </p>
        )}
        <footer>
          匹配 {visibleResources.length} 条 / 已加载 {resources.length} 条 ·
          当前接口一次返回列表，未提供服务端分页。
        </footer>
      </section>
      <details
        className="governance-editor"
        hidden={governanceView !== "all" && governanceView !== "resources"}
      >
        <summary>
          <FilePlus2 size={18} aria-hidden="true" />
          新增学习资源
        </summary>
        <form
          className="grid gap-4 p-5 lg:grid-cols-2"
          onSubmit={submitResource}
        >
          <p className="lg:col-span-2 governance-editor-note">
            新建首版或提交版本更正；提交后进入现有治理流程，不会直接发布。当前资源接口不提供附件上传。
          </p>
          <label className="grid gap-1 text-sm text-slate-700">
            标题
            <Input
              aria-label="标题"
              value={resourceForm.title}
              onChange={(event) =>
                setResourceForm({ ...resourceForm, title: event.target.value })
              }
              required
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            来源名称
            <Input
              aria-label="来源名称"
              value={resourceForm.source_name}
              onChange={(event) =>
                setResourceForm({
                  ...resourceForm,
                  source_name: event.target.value,
                })
              }
              required
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            资源类型
            <select
              className="h-10 rounded-md border border-slate-300 bg-surface px-3"
              value={resourceForm.resource_type}
              onChange={(event) =>
                setResourceForm({
                  ...resourceForm,
                  resource_type: event.target
                    .value as CreateLearningResourceInput["resource_type"],
                })
              }
            >
              <option value="manual">手册</option>
              <option value="prevention">防走失知识</option>
              <option value="team_intro">队伍介绍</option>
              <option value="case_study">案例学习</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            更正上一版本
            <select
              className="h-10 rounded-md border border-slate-300 bg-surface px-3"
              value={resourceForm.previous_version_id ?? ""}
              onChange={(event) =>
                setResourceForm({
                  ...resourceForm,
                  previous_version_id: event.target.value || null,
                })
              }
            >
              <option value="">新增首版</option>
              {resources
                .filter((resource) => resource.lifecycle.state === "published")
                .map((resource) => (
                  <option key={resource.id} value={resource.id}>
                    {resource.title} v{resource.version}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            可见范围
            <select
              className="h-10 rounded-md border border-slate-300 bg-surface px-3"
              value={resourceForm.visibility}
              onChange={(event) =>
                setResourceForm({
                  ...resourceForm,
                  visibility: event.target
                    .value as CreateLearningResourceInput["visibility"],
                })
              }
            >
              <option value="learner">新人</option>
              <option value="volunteer">志愿者</option>
              <option value="authenticated">登录用户</option>
              <option value="public">公开</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            来源链接（HTTPS）
            <Input
              aria-label="来源链接（HTTPS）"
              value={resourceForm.source_url ?? ""}
              onChange={(event) =>
                setResourceForm({
                  ...resourceForm,
                  source_url: event.target.value,
                })
              }
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            标签（逗号分隔）
            <Input
              aria-label="标签（逗号分隔）"
              value={resourceTags}
              onChange={(event) => setResourceTags(event.target.value)}
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            分类
            <select
              className="h-10 rounded-md border border-slate-300 bg-surface px-3"
              value={resourceForm.category_id ?? ""}
              onChange={(event) =>
                setResourceForm({
                  ...resourceForm,
                  category_id: event.target.value || null,
                })
              }
            >
              <option value="">未分类（兼容历史资源）</option>
              {categories
                .filter((category) => category.status === "enabled")
                .map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
            </select>
          </label>
          <TextareaField
            className="lg:col-span-2"
            label="摘要"
            value={resourceForm.summary}
            onChange={(event) =>
              setResourceForm({ ...resourceForm, summary: event.target.value })
            }
            required
          />
          <TextareaField
            className="lg:col-span-2"
            label="正文"
            value={resourceForm.content}
            onChange={(event) =>
              setResourceForm({ ...resourceForm, content: event.target.value })
            }
            minRows={5}
            required
          />
          <TextareaField
            className="lg:col-span-2"
            label="提交理由"
            value={resourceForm.submission_reason}
            onChange={(event) =>
              setResourceForm({
                ...resourceForm,
                submission_reason: event.target.value,
              })
            }
            required
          />
          <div className="lg:col-span-2">
            <Button type="submit" isDisabled={busyId === "new-resource"}>
              {busyId === "new-resource" ? <Spinner size="sm" /> : "提交资源"}
            </Button>
          </div>
        </form>
      </details>

      <section
        className="governance-records"
        hidden={governanceView !== "all" && governanceView !== "questions"}
        aria-labelledby="question-records-title"
      >
        <header>
          <h2 id="question-records-title">题目治理记录</h2>
          <p>题库与学习资源分别治理，独立审核规则保持一致。</p>
        </header>
        <div className="governance-toolbar">
          <label className="governance-search">
            搜索题库
            <input
              type="search"
              value={questionQuery}
              onChange={(event) => setQuestionQuery(event.target.value)}
              placeholder="输入题干"
            />
          </label>
        </div>
        <div className="governance-table-wrap">
          <table className="governance-table">
            <caption className="sr-only">题库治理列表</caption>
            <colgroup>
              {[32, 10, 16, 7, 10, 13, 12].map((width, index) => (
                <col key={index} style={{ width: `${width}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {[
                  "题干",
                  "类型",
                  "来源",
                  "版本",
                  "状态",
                  "最近治理时间",
                  "操作",
                ].map((title) => (
                  <th key={title} scope="col">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleQuestions.map((question) => (
                <tr key={question.id}>
                  <td>{question.prompt}</td>
                  <td>单选题</td>
                  <td>
                    {resources.find(
                      (resource) => resource.id === question.source_resource_id,
                    )?.title || question.source_resource_id}
                  </td>
                  <td>v{question.version}</td>
                  <td>
                    <span className="governance-status">
                      {transitionLabel(question.lifecycle.state)}
                    </span>
                  </td>
                  <td>{resourceTime(question)}</td>
                  <td>
                    <button
                      className="governance-link"
                      onClick={() => setSelectedQuestion(question)}
                    >
                      查看题目详情
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="governance-mobile-records">
          {visibleQuestions.map((question) => (
            <article key={question.id}>
              <header>
                <h3>{question.prompt}</h3>
                <span className="governance-status">
                  {transitionLabel(question.lifecycle.state)}
                </span>
              </header>
              <dl>
                <dt>类型与版本</dt>
                <dd>单选题 · v{question.version}</dd>
                <dt>来源</dt>
                <dd>
                  {resources.find(
                    (resource) => resource.id === question.source_resource_id,
                  )?.title || question.source_resource_id}
                </dd>
                <dt>最近治理</dt>
                <dd>{resourceTime(question)}</dd>
              </dl>
              <button
                className="governance-link"
                onClick={() => setSelectedQuestion(question)}
              >
                查看题目详情
              </button>
            </article>
          ))}
        </div>
        {visibleQuestions.length === 0 && (
          <p className="governance-empty">
            {questions.length
              ? "没有符合搜索条件的题目，请调整或清空搜索。"
              : "暂无题目记录，可通过新增学习题目提交首版。"}
          </p>
        )}
        <footer>
          匹配 {visibleQuestions.length} 条 / 已加载 {questions.length} 条 ·
          当前接口未提供分页。
        </footer>
      </section>
      <details
        className="governance-editor"
        hidden={governanceView !== "all" && governanceView !== "questions"}
      >
        <summary>
          <BookCheck size={18} aria-hidden="true" />
          新增学习题目
        </summary>
        <header className="hidden flex items-center gap-2 border-b border-slate-200 px-5 py-4">
          <BookCheck size={18} aria-hidden="true" />
          <h2 className="m-0 text-base font-bold text-slate-950">
            新增学习题目
          </h2>
        </header>
        <form
          className="grid gap-4 p-5 lg:grid-cols-2"
          onSubmit={submitQuestion}
        >
          <p className="lg:col-span-2 governance-editor-note">
            来源、选项与解析按现有题库契约提交，保存不会跳过独立审核。
          </p>
          <label className="grid gap-1 text-sm text-slate-700">
            来源资源
            <select
              className="h-10 rounded-md border border-slate-300 bg-surface px-3"
              value={questionForm.source_resource_id}
              onChange={(event) =>
                setQuestionForm({
                  ...questionForm,
                  source_resource_id: event.target.value,
                })
              }
              required
            >
              <option value="">选择资源</option>
              {resources
                .filter(
                  (resource) =>
                    resource.lifecycle.state === "published" &&
                    (!correctionSourceResourceId ||
                      resource.id === correctionSourceResourceId),
                )
                .map((resource) => (
                  <option key={resource.id} value={resource.id}>
                    {resource.title}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            更正上一版本
            <select
              className="h-10 rounded-md border border-slate-300 bg-surface px-3"
              value={questionForm.previous_version_id ?? ""}
              onChange={(event) => {
                const previousVersionId = event.target.value || null;
                const previousQuestion = previousVersionId
                  ? questions.find(
                      (question) => question.id === previousVersionId,
                    )
                  : null;
                setQuestionForm({
                  ...questionForm,
                  previous_version_id: previousVersionId,
                  source_resource_id:
                    previousQuestion?.source_resource_id ??
                    questionForm.source_resource_id,
                });
              }}
            >
              <option value="">新增首版</option>
              {questions
                .filter((question) => question.lifecycle.state === "published")
                .map((question) => (
                  <option key={question.id} value={question.id}>
                    {question.prompt} v{question.version}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            正确选项
            <select
              className="h-10 rounded-md border border-slate-300 bg-surface px-3"
              aria-label="正确选项"
              value={questionForm.correct_option_id}
              onChange={(event) =>
                setQuestionForm({
                  ...questionForm,
                  correct_option_id: event.target.value,
                })
              }
              required
            >
              <option value="">请选择</option>
              {questionForm.options
                .filter((option) => option.id.trim())
                .map((option, index) => (
                  <option key={index} value={option.id}>
                    {option.id} · {option.text || "未填写"}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            题目类型
            <Input value="单选题" readOnly aria-label="题目类型" />
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            难度
            <select
              className="h-10 rounded-md border border-slate-300 bg-surface px-3"
              value={questionForm.difficulty}
              onChange={(event) =>
                setQuestionForm({
                  ...questionForm,
                  difficulty: event.target
                    .value as CreateLearningQuestionInput["difficulty"],
                })
              }
            >
              <option value="basic">基础</option>
              <option value="intermediate">进阶</option>
              <option value="advanced">高级</option>
            </select>
          </label>
          <TextareaField
            className="lg:col-span-2"
            label="题干"
            value={questionForm.prompt}
            onChange={(event) =>
              setQuestionForm({ ...questionForm, prompt: event.target.value })
            }
            required
          />
          <fieldset className="grid gap-2 lg:col-span-2">
            <legend className="text-sm text-slate-700">
              单选题选项（至少两个）
            </legend>
            {questionForm.options.map((option, index) => (
              <div key={index} className="flex gap-2">
                <Input
                  aria-label={`选项 ${index + 1} 编号`}
                  value={option.id}
                  onChange={(event) =>
                    setQuestionForm({
                      ...questionForm,
                      options: questionForm.options.map((current, position) =>
                        position === index
                          ? { ...current, id: event.target.value }
                          : current,
                      ),
                    })
                  }
                  required
                />
                <Input
                  aria-label={`选项 ${index + 1} 内容`}
                  value={option.text}
                  onChange={(event) =>
                    setQuestionForm({
                      ...questionForm,
                      options: questionForm.options.map((current, position) =>
                        position === index
                          ? { ...current, text: event.target.value }
                          : current,
                      ),
                    })
                  }
                  required
                />
                <Button
                  type="button"
                  variant="secondary"
                  isDisabled={questionForm.options.length <= 2}
                  onPress={() =>
                    setQuestionForm({
                      ...questionForm,
                      options: questionForm.options.filter(
                        (_, position) => position !== index,
                      ),
                      correct_option_id:
                        questionForm.correct_option_id === option.id
                          ? ""
                          : questionForm.correct_option_id,
                    })
                  }
                >
                  删除
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="secondary"
              isDisabled={questionForm.options.length >= 12}
              onPress={() =>
                setQuestionForm({
                  ...questionForm,
                  options: [
                    ...questionForm.options,
                    {
                      id: String.fromCharCode(65 + questionForm.options.length),
                      text: "",
                    },
                  ],
                })
              }
            >
              添加选项
            </Button>
          </fieldset>
          <label className="grid gap-1 text-sm text-slate-700">
            标签（逗号分隔）
            <Input
              aria-label="标签（逗号分隔）"
              value={questionTags}
              onChange={(event) => setQuestionTags(event.target.value)}
            />
          </label>
          <TextareaField
            label="解析"
            value={questionForm.explanation}
            onChange={(event) =>
              setQuestionForm({
                ...questionForm,
                explanation: event.target.value,
              })
            }
            required
          />
          <TextareaField
            className="lg:col-span-2"
            label="提交理由"
            value={questionForm.submission_reason}
            onChange={(event) =>
              setQuestionForm({
                ...questionForm,
                submission_reason: event.target.value,
              })
            }
            required
          />
          <div className="lg:col-span-2">
            <Button type="submit" isDisabled={busyId === "new-question"}>
              {busyId === "new-question" ? <Spinner size="sm" /> : "提交题目"}
            </Button>
          </div>
        </form>
      </details>
      {selectedKnowledge && (
        <GovernanceDrawer
          title={selectedKnowledge.title}
          onClose={() => setSelectedKnowledge(null)}
          footer={
            selectedKnowledge.status === "draft" && (
              <Button onPress={() => editKnowledgeItem(selectedKnowledge)}>
                进入完整编辑区
              </Button>
            )
          }
        >
          <section>
            <h3>基本信息</h3>
            <p>状态：{selectedKnowledge.status}</p>
            <p>{selectedKnowledge.summary}</p>
            <p>
              {selectedKnowledge.category} ·{" "}
              {selectedKnowledge.keywords.join("、")}
            </p>
          </section>
          <section>
            <h3>正文</h3>
            <div className="governance-prose">{selectedKnowledge.content}</div>
          </section>
          <section>
            <h3>来源与版本</h3>
            <p>
              {selectedKnowledge.source_name} · v{selectedKnowledge.version}
            </p>
            <p>{selectedKnowledge.source_url || "未提供来源链接"}</p>
          </section>
          <section>
            <h3>附件</h3>
            <p>
              {selectedKnowledge.images.length} 张图片 ·{" "}
              {selectedKnowledge.attachments?.length ?? 0} 个附件
            </p>
            <p>通过列表“条目操作”查看受控图片、附件及上传入口。</p>
          </section>
        </GovernanceDrawer>
      )}
      {selectedQuestion && (
        <GovernanceDrawer
          title={selectedQuestion.prompt}
          onClose={() => setSelectedQuestion(null)}
          footer={
            <div className="governance-drawer-actions">
              <label>
                题目操作理由
                <Input
                  aria-label="题目操作理由"
                  value={reasons[selectedQuestion.id] ?? ""}
                  onChange={(event) =>
                    setReasons((current) => ({
                      ...current,
                      [selectedQuestion.id]: event.target.value,
                    }))
                  }
                  maxLength={1000}
                />
              </label>
              {operationError && (
                <p role="alert" className="governance-feedback">
                  {operationError}
                </p>
              )}
              <LifecycleActions
                lifecycle={selectedQuestion.lifecycle}
                currentUserId={user?.id}
                busy={Boolean(busyId)}
                canAbandonCorrection={Boolean(
                  selectedQuestion.previous_version_id,
                )}
                onAction={(action) => {
                  if (
                    action === "withdraw" &&
                    !window.confirm(
                      `确认撤回或放弃更正“${selectedQuestion.prompt}”？`,
                    )
                  )
                    return;
                  actOnQuestion(selectedQuestion, action);
                }}
              />
            </div>
          }
        >
          <span className="governance-status">
            {transitionLabel(selectedQuestion.lifecycle.state)}
          </span>
          <section>
            <h3>题目与选项</h3>
            <p>单选题 · v{selectedQuestion.version}</p>
            {selectedQuestion.options.map((option) => (
              <p key={option.id}>
                {option.id}：{option.text}
              </p>
            ))}
          </section>
          <section>
            <h3>来源与版本</h3>
            <p>
              {resources.find(
                (resource) =>
                  resource.id === selectedQuestion.source_resource_id,
              )?.title || selectedQuestion.source_resource_id}
            </p>
          </section>
          <section>
            <h3>审核记录</h3>
            {selectedQuestion.lifecycle.events.length ? (
              selectedQuestion.lifecycle.events.map((event, index) => (
                <p key={index}>
                  {event.event_type} · {event.created_at}
                  <br />
                  {event.reason}
                </p>
              ))
            ) : (
              <p>暂无审核记录。</p>
            )}
          </section>
        </GovernanceDrawer>
      )}
      {selectedResource && (
        <GovernanceDrawer
          title={selectedResource.title}
          onClose={() => setSelectedResource(null)}
          footer={
            <div className="governance-drawer-actions">
              <label>
                操作理由
                <Input
                  aria-label="操作理由"
                  value={reasons[selectedResource.id] ?? ""}
                  onChange={(event) =>
                    setReasons((current) => ({
                      ...current,
                      [selectedResource.id]: event.target.value,
                    }))
                  }
                  maxLength={1000}
                />
              </label>
              {operationError && (
                <p role="alert" className="governance-feedback">
                  {operationError}
                </p>
              )}
              <LifecycleActions
                lifecycle={selectedResource.lifecycle}
                currentUserId={user?.id}
                busy={Boolean(busyId)}
                canAbandonCorrection={Boolean(
                  selectedResource.previous_version_id,
                )}
                onAction={(action) => {
                  if (
                    action === "withdraw" &&
                    !window.confirm(
                      `确认撤回或放弃更正“${selectedResource.title}”？将影响内容可见性。`,
                    )
                  )
                    return;
                  actOnResource(selectedResource, action);
                }}
              />
            </div>
          }
        >
          <span className="governance-status">
            {transitionLabel(selectedResource.lifecycle.state)}
          </span>
          <section>
            <h3>基本信息</h3>
            <p>
              {resourceTypeLabel(selectedResource.resource_type)} · v
              {selectedResource.version}
            </p>
            <p>{selectedResource.summary}</p>
          </section>
          <section>
            <h3>正文</h3>
            <div className="governance-prose">{selectedResource.content}</div>
          </section>
          <section>
            <h3>来源与版本</h3>
            <p>{selectedResource.source_name}</p>
            <p>{selectedResource.source_url || "未提供来源链接"}</p>
            <p>生效时间：{selectedResource.effective_at}</p>
            <p>最近治理时间：{resourceTime(selectedResource)}</p>
            <p>附件：当前资源接口未提供附件字段。</p>
          </section>
          <section>
            <h3>审核记录</h3>
            {selectedResource.lifecycle.events.length ? (
              selectedResource.lifecycle.events.map((event, index) => (
                <p key={index}>
                  {event.event_type} · {event.created_at}
                  <br />
                  {event.reason}
                </p>
              ))
            ) : (
              <p>暂无审核记录。</p>
            )}
          </section>
        </GovernanceDrawer>
      )}
    </div>
  );
}

function resourceTypeLabel(type: ManagedLearningResource["resource_type"]) {
  return {
    manual: "搜救手册",
    prevention: "防走失知识",
    team_intro: "队伍介绍",
    case_study: "案例学习",
  }[type];
}
function resourceTime(record: { lifecycle: LearningContentLifecycle }) {
  const timestamps = record.lifecycle.events
    .map((event) => Date.parse(event.created_at))
    .filter(Number.isFinite);
  return timestamps.length
    ? new Date(Math.max(...timestamps)).toLocaleString("zh-CN", {
        hour12: false,
      })
    : "接口未提供";
}
function GovernanceDrawer({
  title,
  children,
  onClose,
  footer,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    dialog?.showModal();
    dialog
      ?.querySelector<HTMLButtonElement>('button[aria-label="关闭详情"]')
      ?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      trigger?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="governance-drawer"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            "button, input, select, textarea, a[href], summary, [tabindex]",
          ),
        ).filter(
          (node) =>
            node.tabIndex >= 0 &&
            !node.matches(":disabled") &&
            node.getClientRects().length > 0,
        );
        const first = controls[0];
        const last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <header>
        <div>
          <p>内容详情</p>
          <h2>{title}</h2>
        </div>
        <button autoFocus type="button" aria-label="关闭详情" onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      <div className="governance-drawer-body">{children}</div>
      {footer && <footer className="governance-drawer-footer">{footer}</footer>}
    </dialog>
  );
}
