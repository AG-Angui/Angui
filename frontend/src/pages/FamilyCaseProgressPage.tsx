import { Button, Spinner } from "@heroui/react";
import {
  AlertTriangle,
  ArrowLeft,
  Clock3,
  CheckCircle2,
  ChevronDown,
  FileImage,
  Image as ImageIcon,
  MapPin,
  MessageCirclePlus,
  RefreshCw,
  Send,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  createCasePlace,
  createClue,
  downloadCaseAttachment,
  getCase,
  getCasePublicProgress,
  getCaseResourceConfiguration,
  updateElderProfile,
  uploadCaseAttachment,
  type CaseAttachment,
  type CaseDetail,
  type CasePublicProgress,
  type CaseResourceConfiguration,
  type CreateCasePlacePayload,
  type LocationPrecision,
  type PublicClueSourceType,
  type UpdateElderProfilePayload,
} from "../api/cases";
import { useAuth } from "../auth/useAuth";
import { LocationConfirmationPicker } from "../components/LocationConfirmationPicker";
import { CaseLocationSelect } from "../components/CaseLocationSelect";
import { parseOptionalCoordinatePair } from "../coordinateInput";
import "./FamilyCaseProgressPage.css";

const defaultResources: CaseResourceConfiguration = {
  attachment_max_image_bytes: 5 * 1024 * 1024,
  attachment_max_per_case: 10,
  case_place_types: ["frequent"],
};

const placeTypeLabels: Record<string, string> = {
  frequent: "常去地点",
  key_location: "关键地点",
  last_seen_context: "最后出现相关",
};

type PlaceDraft = Omit<CreateCasePlacePayload, "longitude" | "latitude"> & {
  longitude: string;
  latitude: string;
};

function dateLabel(value: string | null) {
  if (!value) return "未提供";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(date);
}

function progressDateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "时间未提供"
    : new Intl.DateTimeFormat("zh-CN", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

const caseStatusLabels: Record<CaseDetail["status"], string> = {
  active: "正在跟进",
  ended: "已结束",
  reviewing: "复盘中",
  archived: "已归档",
  resolved: "已找到",
  closed: "已结束",
};

function toDateTimeLocal(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function toIsoOrNull(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function nullable(value: string) {
  const normalized = value.trim();
  return normalized || null;
}

function formatBytes(value: number) {
  return value >= 1024 * 1024
    ? `${(value / (1024 * 1024)).toFixed(1)} MiB`
    : `${value} 字节`;
}

function attachmentStatus(item: CaseAttachment) {
  return item.review_status === "confirmed" ? "已审核" : "待人工审核";
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-sm font-semibold text-[color:light-dark(#49615d,#c9ddd9)]">
        {label}
        {required ? " *" : ""}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  "min-h-11 w-full rounded-md border border-[color:light-dark(#cfe0dc,#52726e)] bg-surface px-3 py-2 text-sm text-[color:light-dark(#183330,#edf6f4)] outline-none transition focus:border-[color:light-dark(#0d5b56,#96e3d4)] focus:ring-2 focus:ring-[color:light-dark(#dff0ec,#335856)] disabled:cursor-not-allowed disabled:bg-slate-100";

type ProfileDraft = {
  display_name: string;
  age: string;
  gender: string;
  physical_description: string;
  clothing_description: string;
  health_notes: string;
  last_seen_at: string;
  last_seen_location: string;
};

function profileDraft(profile: CaseDetail["elder_profile"]): ProfileDraft {
  return {
    display_name: profile.display_name,
    age: profile.age?.toString() ?? "",
    gender: profile.gender ?? "",
    physical_description: profile.physical_description ?? "",
    clothing_description: profile.clothing_description ?? "",
    health_notes: profile.health_notes ?? "",
    last_seen_at: toDateTimeLocal(profile.last_seen_at),
    last_seen_location: profile.last_seen_location ?? "",
  };
}

function ElderProfileEditor({
  detail,
  isSaving,
  onSave,
}: {
  detail: CaseDetail;
  isSaving: boolean;
  onSave: (payload: UpdateElderProfilePayload) => Promise<void>;
}) {
  const [draft, setDraft] = useState(() => profileDraft(detail.elder_profile));
  const [ageError, setAgeError] = useState("");

  function update(key: keyof ProfileDraft, value: string) {
    setAgeError("");
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const age = draft.age.trim() === "" ? undefined : Number(draft.age);
    if (age !== undefined && (!Number.isInteger(age) || age < 0 || age > 130)) {
      setAgeError("年龄必须是 0 到 130 之间的整数。");
      return;
    }
    await onSave({
      display_name: draft.display_name.trim(),
      age,
      gender: nullable(draft.gender) ?? "",
      physical_description: nullable(draft.physical_description) ?? "",
      clothing_description: nullable(draft.clothing_description) ?? "",
      health_notes: nullable(draft.health_notes) ?? "",
      last_seen_at: toIsoOrNull(draft.last_seen_at) ?? "",
      last_seen_location: nullable(draft.last_seen_location) ?? "",
    });
  }

  return (
    <form
      className="grid gap-4 p-5 sm:p-6"
      onSubmit={(event) => void submit(event)}
    >
      <div>
        <h3 className="text-lg font-bold text-[color:light-dark(#183330,#edf6f4)]">
          人物摘要补充 / 更正
        </h3>
        <p className="mt-1 text-sm text-[color:light-dark(#667a78,#b7ceca)]">
          每次保存都会保留前后版本；案件状态、成员和任务信息不在此表单中。
        </p>
      </div>
      {ageError && (
        <p
          role="alert"
          className="rounded-md border border-[color:light-dark(#f1c7c5,#8b4b51)] bg-surface px-3 py-2 text-sm text-[color:light-dark(#9e2b28,#ff9b9b)]"
        >
          {ageError}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="姓名">
          <input
            aria-label="姓名"
            className={inputClass}
            value={draft.display_name}
            maxLength={120}
            onChange={(event) => update("display_name", event.target.value)}
          />
        </Field>
        <Field label="年龄">
          <input
            aria-label="年龄"
            className={inputClass}
            type="number"
            min="0"
            max="130"
            value={draft.age}
            onChange={(event) => update("age", event.target.value)}
          />
        </Field>
        <Field label="性别">
          <input
            aria-label="性别"
            className={inputClass}
            value={draft.gender}
            maxLength={40}
            onChange={(event) => update("gender", event.target.value)}
          />
        </Field>
        <Field label="最后出现地点">
          <input
            aria-label="最后出现地点"
            className={inputClass}
            value={draft.last_seen_location}
            maxLength={500}
            onChange={(event) =>
              update("last_seen_location", event.target.value)
            }
          />
        </Field>
        <Field label="最后出现时间">
          <input
            aria-label="最后出现时间"
            className={inputClass}
            type="datetime-local"
            value={draft.last_seen_at}
            onChange={(event) => update("last_seen_at", event.target.value)}
          />
        </Field>
        <Field label="体貌">
          <textarea
            aria-label="体貌"
            className={`${inputClass} min-h-28 resize-y`}
            value={draft.physical_description}
            maxLength={2_000}
            onChange={(event) =>
              update("physical_description", event.target.value)
            }
          />
        </Field>
        <Field label="衣着">
          <textarea
            aria-label="衣着"
            className={`${inputClass} min-h-28 resize-y`}
            value={draft.clothing_description}
            maxLength={2_000}
            onChange={(event) =>
              update("clothing_description", event.target.value)
            }
          />
        </Field>
        <Field label="健康注意">
          <textarea
            aria-label="健康注意"
            className={`${inputClass} min-h-28 resize-y`}
            value={draft.health_notes}
            maxLength={2_000}
            onChange={(event) => update("health_notes", event.target.value)}
          />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" isDisabled={isSaving}>
          {isSaving ? <Spinner size="sm" /> : "保存人物摘要"}
        </Button>
      </div>
    </form>
  );
}

export function FamilyCaseProgressPage() {
  const { caseId } = useParams();
  const { token } = useAuth();
  // Route/session changes must not retain another case's draft or late responses.
  return <FamilyCaseProgressView key={`${token ?? ""}:${caseId ?? ""}`} />;
}

function FamilyCaseProgressView() {
  const { caseId } = useParams();
  const [searchParams] = useSearchParams();
  const clueInputRef = useRef<HTMLTextAreaElement>(null);
  const { token } = useAuth();
  const previewDialogRef = useRef<HTMLDialogElement>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [progress, setProgress] = useState<CasePublicProgress | null>(null);
  const [resources, setResources] = useState(defaultResources);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [openSection, setOpenSection] = useState<"profile" | "clue" | null>(
    null,
  );
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSubmittingClue, setIsSubmittingClue] = useState(false);
  const [isSubmittingPlace, setIsSubmittingPlace] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [clue, setClue] = useState("");
  const [clueSourceType, setClueSourceType] =
    useState<PublicClueSourceType>("manual_report");
  const [clueOccurredAt, setClueOccurredAt] = useState("");
  const [clueLocation, setClueLocation] = useState("");
  const [clueLocationId, setClueLocationId] = useState("");
  const [clueCoordinates, setClueCoordinates] = useState<{
    longitude: number;
    latitude: number;
  } | null>(null);
  const [clueLocationPrecision, setClueLocationPrecision] = useState<
    LocationPrecision | ""
  >("");
  const [clueRawReference, setClueRawReference] = useState("");
  const [clueNextAction, setClueNextAction] = useState("");
  const [linkedAttachmentIds, setLinkedAttachmentIds] = useState<string[]>([]);
  const [place, setPlace] = useState<PlaceDraft>({
    name: "",
    place_type: "frequent",
    address: "",
    longitude: "",
    latitude: "",
    visibility: "confirmed",
  });
  const [attachment, setAttachment] = useState<File | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [selectedPreview, setSelectedPreview] = useState<{
    src: string;
    name: string;
  } | null>(null);

  async function load(refresh = false) {
    if (!token || !caseId) return;
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError("");
    try {
      const [nextDetail, nextProgress, configuration] = await Promise.all([
        getCase(token, caseId),
        getCasePublicProgress(token, caseId),
        getCaseResourceConfiguration(token, caseId).catch(() => null),
      ]);
      setDetail(nextDetail);
      setProgress(nextProgress);
      if (configuration) setResources(configuration);
    } catch {
      setError("暂时无法读取这份家属案件，请稍后重试。");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }

  useEffect(() => {
    void load();
    // Fetch only when the session or route target changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId, token]);

  useEffect(() => {
    if (searchParams.get("section") === "clue") setOpenSection("clue");
  }, [caseId, searchParams]);

  useEffect(() => {
    if (
      !isLoading &&
      openSection === "clue" &&
      searchParams.get("section") === "clue"
    ) {
      clueInputRef.current?.focus();
    }
  }, [isLoading, openSection, searchParams]);

  useEffect(() => {
    if (selectedPreview) previewDialogRef.current?.showModal();
  }, [selectedPreview]);

  function openClueForm() {
    setOpenSection("clue");
    requestAnimationFrame(() => {
      document
        .getElementById("family-clue-form")
        ?.scrollIntoView({ block: "start" });
      clueInputRef.current?.focus({ preventScroll: true });
    });
  }

  const publicEvents = useMemo(
    () =>
      [...(progress?.confirmed_progress ?? [])]
        .filter(
          (item) =>
            item.progress_type === "confirmed_update" &&
            item.review_status === "confirmed",
        )
        .sort(
          (a, b) =>
            (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0),
        ),
    [progress],
  );

  const visibleAttachments = useMemo(
    () => detail?.attachments.filter((item) => item.is_own_submission) ?? [],
    [detail],
  );
  const visiblePlaces = useMemo(
    () =>
      detail?.places.filter(
        (item) =>
          item.visibility !== "internal" &&
          (item.review_status === "confirmed" || item.is_own_submission),
      ) ?? [],
    [detail],
  );

  useEffect(() => {
    if (!token || !caseId || visibleAttachments.length === 0) {
      setPreviews({});
      return;
    }
    let active = true;
    const urls: string[] = [];
    void Promise.all(
      visibleAttachments.map(async (item) => {
        try {
          const blob = await downloadCaseAttachment(token, caseId, item.id);
          if (!active) return null;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          return [item.id, url] as const;
        } catch {
          return null;
        }
      }),
    ).then((entries) => {
      if (active)
        setPreviews(
          Object.fromEntries(
            entries.filter(
              (item): item is readonly [string, string] => item !== null,
            ),
          ),
        );
    });
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [caseId, token, visibleAttachments]);

  async function saveProfile(payload: UpdateElderProfilePayload) {
    if (!token || !caseId) return;
    setIsSavingProfile(true);
    setError("");
    try {
      const updated = await updateElderProfile(token, caseId, payload);
      setDetail(updated);
      setNotice("人物摘要已保存。");
    } catch {
      setError("人物摘要暂时无法保存，请检查填写内容后重试。");
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function submitClue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !caseId || !clue.trim()) return;
    if (!clueLocationId && clueLocationPrecision && !clueLocation.trim()) {
      setError("选择地点精度时，请同时填写地点。");
      return;
    }
    setIsSubmittingClue(true);
    setError("");
    try {
      await createClue(token, caseId, {
        source: "family",
        source_type: clueSourceType,
        content: clue.trim(),
        occurred_at: toIsoOrNull(clueOccurredAt),
        ...(clueLocationId
          ? {
              location_id: clueLocationId,
              location_text: null,
            }
          : {
              location_text: nullable(clueLocation),
              location_precision: clueLocationPrecision || null,
              ...(clueCoordinates
                ? { ...clueCoordinates, location_kind: "point" as const }
                : {}),
            }),
        raw_record_reference: nullable(clueRawReference),
        next_action: nullable(clueNextAction),
        attachment_ids: linkedAttachmentIds,
      });
      setClue("");
      setClueOccurredAt("");
      setClueLocation("");
      setClueLocationId("");
      setClueCoordinates(null);
      setClueLocationPrecision("");
      setClueRawReference("");
      setClueNextAction("");
      setLinkedAttachmentIds([]);
      setNotice("线索已提交，正在等待人工审核。");
      await load(true);
    } catch {
      setError("线索暂时没有提交成功，请检查网络后重试。");
    } finally {
      setIsSubmittingClue(false);
    }
  }

  async function submitPlace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !caseId || !place.name.trim() || !place.address.trim())
      return;
    const coordinates = parseOptionalCoordinatePair(
      place.longitude,
      place.latitude,
    );
    if (!coordinates.ok) {
      setError(coordinates.message);
      return;
    }
    setIsSubmittingPlace(true);
    setError("");
    try {
      await createCasePlace(token, caseId, {
        ...place,
        name: place.name.trim(),
        address: place.address.trim(),
        longitude: coordinates.longitude,
        latitude: coordinates.latitude,
      });
      setPlace({
        name: "",
        place_type: resources.case_place_types[0] ?? "frequent",
        address: "",
        longitude: "",
        latitude: "",
        visibility: "confirmed",
      });
      setNotice("地点已提交，正在等待人工审核。");
      await load(true);
    } catch {
      setError("常去地点暂时没有保存成功，请稍后重试。");
    } finally {
      setIsSubmittingPlace(false);
    }
  }

  async function uploadPhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !caseId || !attachment) return;
    setIsUploading(true);
    setError("");
    try {
      await uploadCaseAttachment(
        token,
        caseId,
        attachment,
        resources.attachment_max_image_bytes,
      );
      setAttachment(null);
      setNotice("图片已提交，正在等待人工审核。");
      await load(true);
    } catch {
      setError("图片未能提交。请使用 JPEG 或 PNG 图片，并检查文件大小。");
    } finally {
      setIsUploading(false);
    }
  }

  if (isLoading)
    return (
      <div className="family-progress family-progress-loading" aria-busy="true">
        <Spinner size="lg" aria-label="正在加载家属案件" />
      </div>
    );
  if (!detail || !progress)
    return (
      <div className="family-progress">
        <div className="mx-auto max-w-xl border border-[color:light-dark(#d8e3e0,#41605f)] bg-surface p-6">
          <p role="alert" className="text-sm text-[color:light-dark(#9e2b28,#ff9b9b)]">
            {error || "找不到这份家属案件。"}
          </p>
          <Button variant="secondary" onPress={() => void load()}>
            重试加载
          </Button>
          <Link
            className="mt-5 inline-flex text-sm font-semibold text-[color:light-dark(#0d5b56,#96e3d4)]"
            to="/family"
          >
            返回家属端
          </Link>
        </div>
      </div>
    );

  const canAdd = detail.status === "active" && progress.status === "active";
  const ownAttachments = detail.attachments.filter(
    (item) => item.is_own_submission,
  );
  return (
    <div className="family-progress">
      <div className="family-progress-container">
        <header className="family-progress-heading">
          <div>
            <Link to="/family" className="family-progress-back">
              <ArrowLeft size={18} aria-hidden="true" />
              返回家属端
            </Link>
            <h1>
              {detail.elder_profile.display_name || "待完善的老人资料"}
              <span>案件进展</span>
            </h1>
            <p className="family-progress-code">案件 {detail.case_code}</p>
          </div>
          <Button
            variant="ghost"
            isDisabled={isRefreshing}
            onPress={() => void load(true)}
          >
            <RefreshCw size={16} aria-hidden="true" />
            {isRefreshing ? "正在刷新" : "刷新进展"}
          </Button>
        </header>
        <section className="family-progress-status" aria-label="案件状态摘要">
          <span className="family-progress-icon">
            <ShieldCheck size={22} aria-hidden="true" />
          </span>
          <div>
            <span className="family-progress-muted">案件状态</span>
            <p className="family-progress-status-label">
              {caseStatusLabels[progress.status]}
            </p>
          </div>
          <p>
            这里展示已审核的公开进展；您提交的资料、地点和线索会先进入人工审核。
          </p>
        </section>
        {error && (
          <p
            role="alert"
            className="mt-5 rounded-md border border-[color:light-dark(#f1c7c5,#8b4b51)] bg-surface px-4 py-3 text-sm text-[color:light-dark(#9e2b28,#ff9b9b)]"
          >
            {error}
          </p>
        )}
        {notice && (
          <p
            role="status"
            className="mt-5 rounded-md border border-[color:light-dark(#bcded6,#4a7169)] bg-[color:light-dark(#eef7f5,#203d3d)] px-4 py-3 text-sm text-[color:light-dark(#0d5b56,#96e3d4)]"
          >
            {notice}
          </p>
        )}

        <div className="family-progress-grid">
          <div className="family-progress-primary">
            <section
              className="family-progress-latest"
              aria-labelledby="latest-progress-title"
            >
              <Clock3 size={20} aria-hidden="true" />
              <div>
                <h2 id="latest-progress-title">最新公开摘要</h2>
                {publicEvents[0] ? (
                  <>
                    <p>有一条已审核的进展更新</p>
                    <time dateTime={publicEvents[0].updated_at}>
                      {progressDateLabel(publicEvents[0].updated_at)}
                    </time>
                  </>
                ) : (
                  <p>暂无已审核的公开进展，请留意后续更新。</p>
                )}
                <p className="family-progress-muted">
                  仅表示公开记录更新，不代表搜寻阶段或完成比例。
                </p>
              </div>
            </section>
            <section
              className="family-progress-panel"
              aria-labelledby="public-progress-title"
            >
              <div className="family-progress-section-heading">
                <div>
                  <p className="family-progress-eyebrow">
                    只看公开信息 · 最新在前
                  </p>
                  <h2 id="public-progress-title">公开进展</h2>
                </div>
                <ShieldCheck size={22} aria-hidden="true" />
              </div>
              <p className="family-progress-contract-note">
                当前公开接口仅提供审核结果和更新时间，暂不提供事件正文、发布人或关联附件。不从内部线索推断进展或配图。
              </p>
              {publicEvents.length === 0 ? (
                <p className="family-progress-empty">
                  目前还没有新的公开进展。审核完成后会在这里更新。
                </p>
              ) : (
                <ol
                  className="family-progress-timeline"
                  aria-label="已审核公开进展时间线"
                >
                  {publicEvents.map((item, index) => (
                    <li key={item.clue_id}>
                      <span className="family-progress-node" aria-hidden="true">
                        <CheckCircle2 size={18} />
                      </span>
                      <div className="family-progress-event">
                        <div className="family-progress-event-heading">
                          <h3>已审核的进展更新</h3>
                          {index === 0 && (
                            <span className="family-progress-badge">最新</span>
                          )}
                        </div>
                        <time dateTime={item.updated_at}>
                          {progressDateLabel(item.updated_at)}
                        </time>
                        <p>
                          此条记录已通过人工审核。具体进展内容暂未由公开接口提供。
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
          <aside
            className="family-progress-secondary"
            aria-label="家属补充与本人资料"
          >
            <section
              className="family-progress-panel"
              aria-labelledby="family-follow-up-title"
            >
              <h2 id="family-follow-up-title">待补充与审核</h2>
              <p className="family-progress-muted">
                线索审核独立于案件状态；等待审核不等于需要重新提交。
              </p>
              {progress.requested_family_information.length === 0 ? (
                <p className="family-progress-empty">
                  目前没有待补充或待审核的本人线索。
                </p>
              ) : (
                <ul className="family-progress-follow-ups">
                  {progress.requested_family_information.map((item) => (
                    <li key={item.clue_id}>
                      <strong>
                        {item.review_status === "needs_verification"
                          ? "本人线索待核实"
                          : "本人线索待人工审核"}
                      </strong>
                      <time dateTime={item.updated_at}>
                        {progressDateLabel(item.updated_at)}
                      </time>
                      <p>
                        {item.review_status === "needs_verification"
                          ? "如有可核对的新信息，可继续补充。接口暂未提供具体问题。"
                          : "已收到您提交的线索，请等待审核；有新信息时再补充。"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section
              className="family-progress-actions family-progress-panel"
              aria-labelledby="family-actions-title"
            >
              <h2 id="family-actions-title">我可以做什么</h2>
              {canAdd ? (
                <Button variant="primary" fullWidth onPress={openClueForm}>
                  <MessageCirclePlus size={18} aria-hidden="true" />
                  补充线索或资料
                </Button>
              ) : (
                <p>案件已不在跟进中，暂不接受新线索、地点和图片。</p>
              )}
              <a
                href="#family-profile-editor"
                onClick={() => setOpenSection("profile")}
              >
                更正人物资料
              </a>
              {canAdd && <a href="#places-title">补充常去地点</a>}
              <p className="family-progress-muted">
                补充内容由人工审核，不会自动成为公开事实。
              </p>
            </section>
            <section
              className="border border-[color:light-dark(#d8e3e0,#41605f)] bg-surface p-5"
              aria-labelledby="elder-summary-title"
            >
              <h2
                id="elder-summary-title"
                className="text-base font-bold text-[color:light-dark(#183330,#edf6f4)]"
              >
                老人资料摘要
              </h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-3 border-b border-[color:light-dark(#edf1f0,#33514f)] pb-2">
                  <dt className="text-[color:light-dark(#667a78,#b7ceca)]">年龄</dt>
                  <dd className="font-semibold">
                    {detail.elder_profile.age ?? "未提供"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 border-b border-[color:light-dark(#edf1f0,#33514f)] pb-2">
                  <dt className="text-[color:light-dark(#667a78,#b7ceca)]">最后出现</dt>
                  <dd className="text-right font-semibold">
                    {dateLabel(detail.elder_profile.last_seen_at)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[color:light-dark(#667a78,#b7ceca)]">地点</dt>
                  <dd className="text-right font-semibold">
                    {detail.elder_profile.last_seen_location || "未提供"}
                  </dd>
                </div>
              </dl>
            </section>
            <section
              className="border border-[color:light-dark(#d8e3e0,#41605f)] bg-surface p-5"
              aria-labelledby="materials-title"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="materials-title"
                  className="text-base font-bold text-[color:light-dark(#183330,#edf6f4)]"
                >
                  资料管理
                </h2>
                <FileImage
                  size={18}
                  className="text-[color:light-dark(#1e7d74,#8cdbc9)]"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-xs leading-5 text-[color:light-dark(#667a78,#b7ceca)]">
                仅显示您本人提交的私有图片。上传会由服务端重新编码并移除非必要的
                EXIF/GPS 元数据。
              </p>
              {visibleAttachments.length === 0 ? (
                <p className="mt-4 border border-dashed border-[color:light-dark(#bcd1cc,#608079)] px-3 py-4 text-xs text-[color:light-dark(#667a78,#b7ceca)]">
                  暂无可查看的图片
                </p>
              ) : (
                <ul className="mt-4 grid gap-3">
                  {visibleAttachments.map((item) => (
                    <li
                      key={item.id}
                      className="overflow-hidden border border-[color:light-dark(#d8e3e0,#41605f)] bg-[color:light-dark(#fbfcfc,#14282e)]"
                    >
                      <button
                        type="button"
                        className="block w-full text-left"
                        onClick={() =>
                          previews[item.id] &&
                          setSelectedPreview({
                            src: previews[item.id],
                            name: item.original_filename,
                          })
                        }
                        disabled={!previews[item.id]}
                      >
                        {previews[item.id] ? (
                          <img
                            src={previews[item.id]}
                            alt={`${item.original_filename} 预览`}
                            className="h-32 w-full object-cover"
                          />
                        ) : (
                          <div className="grid h-24 place-items-center text-xs text-[color:light-dark(#667a78,#b7ceca)]">
                            <ImageIcon size={18} aria-hidden="true" />{" "}
                            正在安全加载图片
                          </div>
                        )}
                      </button>
                      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <span className="break-words text-[color:light-dark(#49615d,#c9ddd9)]">
                          {item.original_filename}
                        </span>
                        <span className="shrink-0 text-[color:light-dark(#667a78,#b7ceca)]">
                          {attachmentStatus(item)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {canAdd && (
                <form
                  className="mt-4 grid gap-3"
                  onSubmit={(event) => void uploadPhoto(event)}
                >
                  <input
                    aria-label="选择图片"
                    key={
                      attachment
                        ? `${attachment.name}-${attachment.lastModified}`
                        : "no-file"
                    }
                    type="file"
                    accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                    className="block w-full text-sm text-[color:light-dark(#49615d,#c9ddd9)]"
                    onChange={(event) =>
                      setAttachment(event.target.files?.[0] ?? null)
                    }
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    isDisabled={!attachment || isUploading}
                  >
                    {isUploading ? (
                      <Spinner size="sm" />
                    ) : (
                      <Upload size={16} aria-hidden="true" />
                    )}{" "}
                    上传图片
                  </Button>
                  <p className="text-xs text-[color:light-dark(#667a78,#b7ceca)]">
                    支持 JPEG、PNG，最大{" "}
                    {formatBytes(resources.attachment_max_image_bytes)}。
                  </p>
                </form>
              )}
            </section>
          </aside>
        </div>
        <div className="family-progress-editors">
          <section
            className="border border-[color:light-dark(#d8e3e0,#41605f)] bg-surface"
            id="family-profile-editor"
            aria-labelledby="profile-title"
          >
            <button
              type="button"
              className="flex w-full items-center justify-between px-5 py-4 text-left sm:px-6"
              aria-expanded={openSection === "profile"}
              onClick={() =>
                setOpenSection((current) =>
                  current === "profile" ? null : "profile",
                )
              }
            >
              <span>
                <p className="text-sm font-semibold text-[color:light-dark(#1e7d74,#8cdbc9)]">
                  家属可以补充
                </p>
                <h2
                  id="profile-title"
                  className="mt-1 text-xl font-bold text-[color:light-dark(#183330,#edf6f4)]"
                >
                  补充或更正人物资料
                </h2>
              </span>
              <ChevronDown
                size={20}
                className={openSection === "profile" ? "rotate-180" : ""}
              />
            </button>
            {openSection === "profile" && (
              <ElderProfileEditor
                key={detail.id}
                detail={detail}
                isSaving={isSavingProfile}
                onSave={saveProfile}
              />
            )}
          </section>
          {canAdd && (
            <section
              className="border border-[color:light-dark(#bcd1cc,#608079)] bg-[color:light-dark(#eef7f5,#203d3d)]"
              id="family-clue-form"
              aria-labelledby="new-clue-title"
            >
              <button
                type="button"
                className="flex w-full items-center justify-between px-5 py-4 text-left sm:px-6"
                aria-expanded={openSection === "clue"}
                onClick={() =>
                  setOpenSection((current) =>
                    current === "clue" ? null : "clue",
                  )
                }
              >
                <span className="flex items-center gap-3">
                  <MessageCirclePlus
                    size={21}
                    className="text-[color:light-dark(#0d5b56,#96e3d4)]"
                    aria-hidden="true"
                  />
                  <span>
                    <h2
                      id="new-clue-title"
                      className="text-lg font-bold text-[color:light-dark(#183330,#edf6f4)]"
                    >
                      提交一条新线索
                    </h2>
                    <p className="mt-1 text-sm text-[color:light-dark(#49615d,#c9ddd9)]">
                      只提交可核对的观察；提交后会进入人工审核。
                    </p>
                  </span>
                </span>
                <ChevronDown
                  size={20}
                  className={openSection === "clue" ? "rotate-180" : ""}
                />
              </button>
              {openSection === "clue" && (
                <form
                  className="family-progress-clue-fields grid gap-5 border-t border-[color:light-dark(#bcd1cc,#608079)] p-5 sm:p-6"
                  onSubmit={(event) => void submitClue(event)}
                >
                  <div className="space-y-4">
                    <Field label="线索内容" required>
                      <textarea
                        aria-label="新线索内容"
                        ref={clueInputRef}
                        className={`${inputClass} min-h-36 resize-y`}
                        value={clue}
                        maxLength={4_000}
                        onChange={(event) => setClue(event.target.value)}
                        required
                      />
                    </Field>
                    <CaseLocationSelect
                      caseId={caseId}
                      token={token}
                      locations={detail.clues.map((item) => item.location)}
                      value={clueLocationId}
                      onChange={(location) => {
                        setClueLocationId(location?.id ?? "");
                        setClueCoordinates(null);
                        setClueLocation(location?.location_text ?? "");
                        setClueLocationPrecision(
                          location?.location_precision ?? "",
                        );
                      }}
                    />
                    {!clueLocationId && (
                      <LocationConfirmationPicker
                        onConfirm={(location) => {
                          setClueLocationId("");
                          setClueCoordinates({
                            longitude: location.longitude,
                            latitude: location.latitude,
                          });
                          setClueLocation(location.address);
                          setClueLocationPrecision(location.precision);
                        }}
                        onClear={() => {
                          setClueLocationId("");
                          setClueCoordinates(null);
                          setClueLocation("");
                          setClueLocationPrecision("");
                        }}
                      />
                    )}
                  </div>
                  <div className="space-y-4">
                    <Field label="来源类型">
                      <select
                        aria-label="来源类型"
                        className={inputClass}
                        value={clueSourceType}
                        onChange={(event) =>
                          setClueSourceType(
                            event.target.value as PublicClueSourceType,
                          )
                        }
                      >
                        <option value="manual_report">人工上报</option>
                        <option value="field_report">现场反馈</option>
                      </select>
                    </Field>
                    <Field label="发生时间">
                      <input
                        aria-label="发生时间"
                        type="datetime-local"
                        className={inputClass}
                        value={clueOccurredAt}
                        onChange={(event) =>
                          setClueOccurredAt(event.target.value)
                        }
                      />
                    </Field>
                    <Field label="地点">
                      <input
                        aria-label="地点"
                        className={inputClass}
                        value={clueLocation}
                        disabled={!!clueLocationId}
                        maxLength={500}
                        onChange={(event) => {
                          setClueLocationId("");
                          setClueCoordinates(null);
                          setClueLocation(event.target.value);
                        }}
                      />
                    </Field>
                    <Field label="地点精度">
                      <select
                        aria-label="地点精度"
                        className={inputClass}
                        value={clueLocationPrecision}
                        disabled={!!clueLocationId}
                        onChange={(event) => {
                          setClueLocationId("");
                          setClueLocationPrecision(
                            event.target.value as LocationPrecision | "",
                          );
                        }}
                      >
                        <option value="">未提供</option>
                        <option value="exact">精确</option>
                        <option value="approximate">约略</option>
                        <option value="unknown">未知</option>
                      </select>
                    </Field>
                    <Field label="受控原始记录引用">
                      <input
                        aria-label="受控原始记录引用"
                        className={inputClass}
                        value={clueRawReference}
                        maxLength={500}
                        onChange={(event) =>
                          setClueRawReference(event.target.value)
                        }
                      />
                    </Field>
                    <Field label="下一步动作">
                      <input
                        aria-label="下一步动作"
                        className={inputClass}
                        value={clueNextAction}
                        maxLength={500}
                        onChange={(event) =>
                          setClueNextAction(event.target.value)
                        }
                      />
                    </Field>
                    {ownAttachments.length > 0 && (
                      <Field label="关联本人附件">
                        <select
                          aria-label="关联本人附件"
                          multiple
                          className={`${inputClass} min-h-24`}
                          value={linkedAttachmentIds}
                          onChange={(event) =>
                            setLinkedAttachmentIds(
                              Array.from(
                                event.target.selectedOptions,
                                (option) => option.value,
                              ),
                            )
                          }
                        >
                          {ownAttachments.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.original_filename}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    <Button
                      type="submit"
                      variant="primary"
                      fullWidth
                      isDisabled={!clue.trim() || isSubmittingClue}
                    >
                      {isSubmittingClue ? (
                        <Spinner size="sm" />
                      ) : (
                        <Send size={16} aria-hidden="true" />
                      )}{" "}
                      提交线索
                    </Button>
                  </div>
                </form>
              )}
            </section>
          )}
        </div>

        {canAdd && (
          <section
            className="mt-5 border border-[color:light-dark(#d8e3e0,#41605f)] bg-surface p-5 sm:p-6"
            aria-labelledby="places-title"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2
                  id="places-title"
                  className="flex items-center gap-2 text-xl font-bold text-[color:light-dark(#183330,#edf6f4)]"
                >
                  <MapPin
                    size={20}
                    className="text-[color:light-dark(#1e7d74,#8cdbc9)]"
                    aria-hidden="true"
                  />{" "}
                  常去地点
                </h2>
                <p className="mt-1 text-sm text-[color:light-dark(#667a78,#b7ceca)]">
                  地点提交后由人工审核；可手动填写，也可用高德地图搜索或定位选点。
                </p>
              </div>
              <span className="text-xs font-semibold text-[color:light-dark(#1e7d74,#8cdbc9)]">
                提交后待人工审核
              </span>
            </div>
            <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
              <div>
                <h3 className="text-sm font-bold text-[color:light-dark(#49615d,#c9ddd9)]">已提交地点</h3>
                {visiblePlaces.length === 0 ? (
                  <p className="mt-3 border border-dashed border-[color:light-dark(#bcd1cc,#608079)] px-4 py-5 text-sm text-[color:light-dark(#667a78,#b7ceca)]">
                    暂无可查看的补充地点
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-[color:light-dark(#edf1f0,#33514f)] border border-[color:light-dark(#d8e3e0,#41605f)] bg-[color:light-dark(#fbfcfc,#14282e)]">
                    {visiblePlaces.map((item) => (
                      <li key={item.id} className="px-4 py-3 text-sm">
                        <div className="flex justify-between gap-3">
                          <strong className="text-[color:light-dark(#183330,#edf6f4)]">
                            {item.name}
                          </strong>
                          <span className="shrink-0 text-xs text-[color:light-dark(#667a78,#b7ceca)]">
                            {item.review_status === "confirmed"
                              ? "已审核"
                              : "待人工审核"}
                          </span>
                        </div>
                        <p className="mt-1 text-[color:light-dark(#667a78,#b7ceca)]">{item.address}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <form
                className="grid gap-4"
                onSubmit={(event) => void submitPlace(event)}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="地点名称" required>
                    <input
                      aria-label="地点名称"
                      className={inputClass}
                      value={place.name}
                      maxLength={120}
                      onChange={(event) =>
                        setPlace({ ...place, name: event.target.value })
                      }
                      required
                    />
                  </Field>
                  <Field label="类型">
                    <select
                      aria-label="地点类型"
                      className={inputClass}
                      value={place.place_type}
                      onChange={(event) =>
                        setPlace({ ...place, place_type: event.target.value })
                      }
                    >
                      {resources.case_place_types.map((type) => (
                        <option key={type} value={type}>
                          {placeTypeLabels[type] ?? type}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="文字地址" required>
                  <input
                    aria-label="文字地址"
                    className={inputClass}
                    value={place.address}
                    maxLength={500}
                    onChange={(event) =>
                      setPlace({ ...place, address: event.target.value })
                    }
                    required
                  />
                </Field>
                <LocationConfirmationPicker
                  onConfirm={(location) =>
                    setPlace({
                      ...place,
                      address: location.address,
                      longitude: String(location.longitude),
                      latitude: String(location.latitude),
                    })
                  }
                  onClear={() =>
                    setPlace({
                      ...place,
                      address: "",
                      longitude: "",
                      latitude: "",
                    })
                  }
                />
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="经度（可选）">
                    <input
                      aria-label="经度"
                      className={inputClass}
                      type="text"
                      inputMode="decimal"
                      value={place.longitude}
                      onChange={(event) =>
                        setPlace({ ...place, longitude: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="纬度（可选）">
                    <input
                      aria-label="纬度"
                      className={inputClass}
                      type="text"
                      inputMode="decimal"
                      value={place.latitude}
                      onChange={(event) =>
                        setPlace({ ...place, latitude: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="可见级别">
                    <select
                      aria-label="可见级别"
                      className={inputClass}
                      value={place.visibility}
                      onChange={(event) =>
                        setPlace({
                          ...place,
                          visibility: event.target
                            .value as CreateCasePlacePayload["visibility"],
                        })
                      }
                    >
                      <option value="confirmed">已确认范围</option>
                      <option value="public">公开范围</option>
                      <option value="internal">仅内部</option>
                    </select>
                  </Field>
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  isDisabled={
                    isSubmittingPlace ||
                    !place.name.trim() ||
                    !place.address.trim()
                  }
                >
                  {isSubmittingPlace ? (
                    <Spinner size="sm" />
                  ) : (
                    <MapPin size={16} aria-hidden="true" />
                  )}{" "}
                  提交地点
                </Button>
              </form>
            </div>
          </section>
        )}
        <section
          className="family-progress-help family-progress-panel"
          aria-labelledby="family-progress-help-title"
        >
          <div className="family-progress-section-heading">
            <h2 id="family-progress-help-title">需要帮助？</h2>
            <AlertTriangle size={20} aria-hidden="true" />
          </div>
          <p>
            如有人身危险或紧急情况，请立即联系当地警方和专业救援力量。安归不能替代报警或紧急求助。
          </p>
          <ul>
            {progress.safety_and_contact_reminders.map((item, index) => (
              <li key={`${index}-${item}`}>{item}</li>
            ))}
          </ul>
          <p className="family-progress-muted">
            对外分享资料前请先联系案件负责人；请勿自行传播未核实信息。
          </p>
        </section>
      </div>
      {canAdd && openSection !== "clue" && openSection !== "profile" && (
        <div className="family-progress-mobile-action">
          <Button variant="primary" fullWidth onPress={openClueForm}>
            <MessageCirclePlus size={18} aria-hidden="true" />
            补充线索或资料
          </Button>
        </div>
      )}
      {selectedPreview && (
        <dialog
          ref={previewDialogRef}
          className="family-progress-preview"
          onClose={() => setSelectedPreview(null)}
          aria-label={`${selectedPreview.name} 图片预览`}
        >
          <div className="max-h-full max-w-4xl overflow-auto bg-surface p-3">
            <div className="mb-3 flex items-center justify-between gap-4">
              <strong className="truncate text-sm text-[color:light-dark(#183330,#edf6f4)]">
                {selectedPreview.name}
              </strong>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                isIconOnly
                aria-label="关闭图片预览"
                onPress={() => setSelectedPreview(null)}
              >
                <X size={18} />
              </Button>
            </div>
            <img
              src={selectedPreview.src}
              alt={selectedPreview.name}
              className="max-h-[80vh] max-w-full object-contain"
            />
          </div>
        </dialog>
      )}
    </div>
  );
}
