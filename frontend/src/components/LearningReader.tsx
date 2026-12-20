import { Button } from "@heroui/react";
import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  downloadKnowledgeAttachment,
  downloadKnowledgeImage,
  type KnowledgeSearchResult,
  type LearningResource,
} from "../api/learning";
import { presentKnowledgeItem } from "../utils/knowledgePresentation";
import {
  formatLearningDate,
  learningSections,
  safeLearningUrl,
} from "../utils/learningPresentation";
import { learningError } from "../pages/useLearningData";

export type ReadingItem =
  | { kind: "resource"; item: LearningResource }
  | { kind: "knowledge"; item: KnowledgeSearchResult };
export function LearningReader({
  reading,
  token,
  onBack,
  backLabel = "返回学习列表",
}: {
  reading: ReadingItem;
  token: string;
  onBack: () => void;
  backLabel?: string;
}) {
  const { item } = reading;
  const knowledge = reading.kind === "knowledge" ? reading.item : null;
  const presentation = knowledge ? presentKnowledgeItem(knowledge) : null;
  const sections = learningSections(presentation?.body ?? item.content);
  const heading = useRef<HTMLHeadingElement>(null);
  const [images, setImages] = useState<Record<string, string>>({});
  const [imageError, setImageError] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState("");
  const attachmentRequest = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      attachmentRequest.current?.abort();
    };
  }, []);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      heading.current?.focus();
      window.scrollTo({ top: 0 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const urls: string[] = [];
    if (knowledge)
      for (const image of knowledge.images) {
        void downloadKnowledgeImage(
          token,
          knowledge.knowledge_item_id,
          image.id,
          { signal: controller.signal },
        )
          .then((blob) => {
            if (!active) return;
            const url = URL.createObjectURL(blob);
            urls.push(url);
            setImages((current) => ({ ...current, [image.id]: url }));
          })
          .catch(() => {
            if (active) setImageError(true);
          });
      }
    return () => {
      active = false;
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [knowledge, token]);
  const download = async (id: string, name: string) => {
    if (!knowledge || attachmentRequest.current) return;
    const controller = new AbortController();
    attachmentRequest.current = controller;
    setDownloading(id);
    setDownloadError("");
    try {
      const blob = await downloadKnowledgeAttachment(
        token,
        knowledge.knowledge_item_id,
        id,
        { signal: controller.signal },
      );
      if (!mounted.current || controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      if (mounted.current && !controller.signal.aborted)
        setDownloadError(learningError(cause));
    } finally {
      attachmentRequest.current = null;
      if (mounted.current) setDownloading("");
    }
  };
  const sourceUrl = safeLearningUrl(item.source_url);
  return (
    <div className="learning-reader">
      <Button variant="secondary" onPress={onBack}>
        <ArrowLeft size={17} aria-hidden="true" />
        {backLabel}
      </Button>
      <article className="learning-panel learning-article">
        <header>
          <p className="learning-eyebrow">已发布资料 · v{item.version}</p>
          <h1 ref={heading} tabIndex={-1}>
            {item.title}
          </h1>
          <p className="learning-description">{item.summary}</p>
          <p className="learning-meta">
            来源：{item.source_name || "未提供来源名称"} · v{item.version}
            {reading.kind === "resource" && (
              <>
                {" "}
                · 审核状态：已发布 · 生效时间：
                {formatLearningDate(reading.item.effective_at)}
              </>
            )}
          </p>
          {sourceUrl && (
            <a href={sourceUrl} target="_blank" rel="noreferrer">
              查看原始来源 <ExternalLink size={14} aria-hidden="true" />
            </a>
          )}
        </header>
        {sections.length > 1 && (
          <nav aria-label="章节目录" className="learning-toc">
            <h2>章节目录</h2>
            <ol>
              {sections.map((section, index) => (
                <li key={index}>
                  <a href={`#learning-section-${index}`}>{section.title}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className="learning-prose">
          {sections.map((section, index) => (
            <section key={index} id={`learning-section-${index}`}>
              <h2>{section.title}</h2>
              <p>{section.body.join("\n").trim() || "本节暂无正文。"}</p>
            </section>
          ))}
        </div>
        {presentation && presentation.sourceDetails.length > 0 && (
          <details className="learning-original">
            <summary>原始资料字段</summary>
            <dl>
              {presentation.sourceDetails.map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>
                    {typeof value === "string" ? value : JSON.stringify(value)}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        )}
        {knowledge && knowledge.images.length > 0 && (
          <section className="learning-media" aria-label="资料附图">
            {knowledge.images.map((image, index) =>
              images[image.id] ? (
                <a
                  key={image.id}
                  href={images[image.id]}
                  target="_blank"
                  rel="noreferrer"
                >
                  <img
                    src={images[image.id]}
                    alt={`${item.title} 附图 ${index + 1}`}
                  />
                </a>
              ) : (
                <p key={image.id}>
                  {imageError ? "附图暂时无法加载。" : "正在加载附图…"}
                </p>
              ),
            )}
          </section>
        )}
        {knowledge && knowledge.attachments.length > 0 && (
          <section>
            <h2>附件</h2>
            <ul className="learning-attachments">
              {knowledge.attachments.map((file) => (
                <li key={file.id}>
                  <Button
                    variant="secondary"
                    isDisabled={Boolean(downloading)}
                    onPress={() => void download(file.id, file.file_name)}
                  >
                    <Download size={16} aria-hidden="true" />
                    {downloading === file.id
                      ? "正在下载…"
                      : `下载 ${file.file_name}`}
                  </Button>
                </li>
              ))}
            </ul>
            {downloadError && <p role="alert">{downloadError}</p>}
          </section>
        )}
        <p className="learning-notice">
          仅供学习参考，以指挥员与现场规范为准。案例经验不等同于所有场景的规范要求。
        </p>
        <Button variant="secondary" onPress={onBack}>
          <ArrowLeft size={17} aria-hidden="true" />
          {backLabel}
        </Button>
      </article>
    </div>
  );
}
