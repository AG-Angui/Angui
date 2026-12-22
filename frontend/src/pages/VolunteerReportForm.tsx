import { useEffect, useRef, useState } from "react";
import { Button } from "@heroui/react";
import { FileImage, MapPin, Send, Upload, X } from "lucide-react";
import {
  createClue,
  getCaseResourceConfiguration,
  uploadCaseAttachment,
  type CaseResourceConfiguration,
  type CaseTask,
} from "../api/cases";
import { LocationConfirmationPicker } from "../components/LocationConfirmationPicker";
import { CaseLocationSelect } from "../components/CaseLocationSelect";

type SelectedPhoto = { file: File; id: string | null; error: string };
function message(cause: unknown) {
  return cause instanceof Error ? cause.message : "操作暂时未完成，请重试。";
}

/** The case key owns this draft; switching views leaves it mounted. */
export function VolunteerReportForm({
  token,
  caseId,
  task,
  caseStatus,
}: {
  token: string;
  caseId: string;
  task: CaseTask | null;
  caseStatus?: string;
}) {
  const [resources, setResources] = useState<CaseResourceConfiguration | null>(
    null,
  );
  const [resourceError, setResourceError] = useState("");
  const [resourceRevision, setResourceRevision] = useState(0);
  const [files, setFiles] = useState<SelectedPhoto[]>([]);
  const [content, setContent] = useState("");
  const [location, setLocation] = useState("");
  const [locationId, setLocationId] = useState("");
  const [coordinates, setCoordinates] = useState<{
    longitude: number;
    latitude: number;
  } | null>(null);
  const [precision, setPrecision] = useState<"exact" | "approximate">(
    "approximate",
  );
  const [locationRevision, setLocationRevision] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const requestLock = useRef(false);
  useEffect(() => {
    let active = true;
    void getCaseResourceConfiguration(token, caseId)
      .then((result) => {
        if (active) {
          setResources(result);
          setResourceError("");
        }
      })
      .catch((cause) => {
        if (active) setResourceError(`照片限制加载失败：${message(cause)}`);
      });
    return () => {
      active = false;
    };
  }, [caseId, token, resourceRevision]);

  const upload = async (index: number) => {
    if (!resources || requestLock.current || caseStatus !== "active") return;
    const item = files[index];
    if (!item || item.id) return;
    requestLock.current = true;
    setUploading(index);
    try {
      const result = await uploadCaseAttachment(
        token,
        caseId,
        item.file,
        resources.attachment_max_image_bytes,
      );
      setFiles((current) =>
        current.map((value, position) =>
          position === index ? { ...value, id: result.id, error: "" } : value,
        ),
      );
    } catch (cause) {
      setFiles((current) =>
        current.map((value, position) =>
          position === index ? { ...value, error: message(cause) } : value,
        ),
      );
    } finally {
      requestLock.current = false;
      setUploading(null);
    }
  };
  const submit = async () => {
    if (requestLock.current || !content.trim() || caseStatus !== "active")
      return;
    if (files.some((item) => !item.id)) {
      setError("请先完成所选照片上传，或移除未上传照片。");
      return;
    }
    requestLock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await createClue(token, caseId, {
        source: "volunteer",
        source_type: "field_report",
        content: content.trim(),
        occurred_at: null,
        ...(locationId
          ? { location_id: locationId, location_text: null }
          : {
              location_text: location.trim() || null,
              location_precision: location.trim() ? precision : null,
              longitude: coordinates?.longitude ?? null,
              latitude: coordinates?.latitude ?? null,
              location_kind: coordinates ? "point" : null,
            }),
        attachment_ids: files.flatMap((item) => (item.id ? [item.id] : [])),
      });
      setNotice("线索已提交，等待人工审核；尚未成为已确认事实。");
      setContent("");
      setLocation("");
      setLocationId("");
      setCoordinates(null);
      setFiles([]);
      setLocationRevision((value) => value + 1);
    } catch (cause) {
      setError(message(cause));
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  };
  const choosePhotos = (chosen: File[]) => {
    if (!resources) return;
    if (
      chosen.some(
        (file) =>
          !["image/jpeg", "image/png"].includes(file.type) ||
          file.size > resources.attachment_max_image_bytes,
      )
    ) {
      setError("请选择符合服务端大小限制的 JPEG 或 PNG 图片。");
      return;
    }
    if (files.length + chosen.length > resources.attachment_max_per_case) {
      setError("所选照片超过案件附件上限。");
      return;
    }
    setFiles((current) => [
      ...current,
      ...chosen.map((file) => ({ file, id: null, error: "" })),
    ]);
    setError("");
  };
  const disabled = busy || uploading !== null || caseStatus !== "active";
  return (
    <form
      className="volunteer-report-form"
      aria-label="现场线索上报"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="volunteer-report-context">
        {task ? `当前任务：${task.title}` : "当前已授权案件 · 补充现场线索"}
      </p>
      {caseStatus !== "active" && (
        <p role="status">案件未处于进行中，或状态尚未加载，暂不可提交。</p>
      )}
      <fieldset disabled={disabled}>
        <legend>
          <FileImage size={18} aria-hidden="true" />
          照片（可选）
        </legend>
        <p>
          仅 JPEG／PNG。
          {resources
            ? `单张最多 ${(resources.attachment_max_image_bytes / 1024 / 1024).toFixed(1)} MiB；案件附件上限 ${resources.attachment_max_per_case} 张，剩余额度由服务端校验。`
            : "正在读取服务端上传限制…"}
        </p>
        {resourceError && (
          <div className="volunteer-report-error" role="alert">
            {resourceError}
            <button
              type="button"
              onClick={() => setResourceRevision((value) => value + 1)}
            >
              重试读取照片限制
            </button>
          </div>
        )}
        <div className="volunteer-photo-strip">
          {files.map((item, index) => (
            <ReportPhoto
              key={`${item.file.name}:${index}`}
              item={item}
              uploading={uploading === index}
              onUpload={() => void upload(index)}
              onRemove={() =>
                setFiles((current) =>
                  current.filter((_, position) => position !== index),
                )
              }
            />
          ))}
          <label className="volunteer-photo-add">
            <Upload size={22} aria-hidden="true" />
            <span>添加照片</span>
            <input
              aria-label="添加线索照片"
              type="file"
              accept="image/jpeg,image/png"
              multiple
              disabled={!resources}
              onChange={(event) => {
                const chosen = Array.from(event.target.files ?? []);
                event.target.value = "";
                choosePhotos(chosen);
              }}
            />
          </label>
        </div>
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>
          <MapPin size={18} aria-hidden="true" />
          地点
        </legend>
        <CaseLocationSelect
          locations={[task?.location]}
          caseId={caseId}
          token={token}
          value={locationId}
          onChange={(selected) => {
            setLocationId(selected?.id ?? "");
            setLocation(selected?.location_text ?? "");
            setCoordinates(null);
            setLocationRevision((value) => value + 1);
          }}
        />
        {!locationId && (
          <>
            <LocationConfirmationPicker
              key={locationRevision}
              onConfirm={(result) => {
                setLocation(result.address);
                setPrecision(result.precision);
                setCoordinates({
                  longitude: result.longitude,
                  latitude: result.latitude,
                });
              }}
              onClear={() => {
                setCoordinates(null);
                setLocation("");
              }}
            />
            <label>
              文字地点（可手动补充）
              <input
                aria-label="线索地点"
                value={location}
                maxLength={1000}
                placeholder="不确定时请说明范围，不要猜测精确位置"
                onChange={(event) => {
                  setLocation(event.target.value);
                  setCoordinates(null);
                  setPrecision("approximate");
                }}
              />
            </label>
          </>
        )}
        {!locationId && !location.trim() && <p>留空可提交不带地点的线索。</p>}
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>简短描述</legend>
        <label>
          看到或获知了什么？
          <textarea
            aria-label="线索描述"
            value={content}
            maxLength={4000}
            rows={5}
            required
            onChange={(event) => setContent(event.target.value)}
          />
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="volunteer-report-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="volunteer-feedback">
          {notice}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        isDisabled={disabled || !content.trim()}
      >
        <Send size={18} aria-hidden="true" />
        {busy ? "正在提交…" : "提交线索，等待审核"}
      </Button>
    </form>
  );
}
function ReportPhoto({
  item,
  uploading,
  onUpload,
  onRemove,
}: {
  item: SelectedPhoto;
  uploading: boolean;
  onUpload: () => void;
  onRemove: () => void;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(item.file);
    if (imageRef.current) imageRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [item.file]);
  return (
    <div className="volunteer-report-photo">
      <img ref={imageRef} alt="本次上报所选照片" />
      <span>
        {uploading ? "正在上传…" : item.id ? "已上传，待审核" : "尚未上传"}
      </span>
      {item.error && <p role="alert">{item.error}</p>}
      {!item.id && (
        <button type="button" onClick={onUpload}>
          {item.error ? "重试上传" : "上传此照片"}
        </button>
      )}
      <button
        type="button"
        aria-label={item.id ? "不关联此照片（保留已上传附件）" : "移除所选照片"}
        onClick={onRemove}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
