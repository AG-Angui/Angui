import { Button } from "@heroui/react";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  ClipboardCheck,
  Clock3,
  FileText,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  askKnowledge,
  getLearningKnowledge,
  listLearningResources,
  type KnowledgeAnswer,
  type LearningQuestion,
  type LearningResource,
} from "../api/learning";
import { useAuth } from "../auth/useAuth";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/ContentState";
import { LearningContributionPanel } from "../components/LearningContributionPanel";
import { LearningReader, type ReadingItem } from "../components/LearningReader";
import { formatLearningDate } from "../utils/learningPresentation";
import { LearningPractice } from "../components/LearningPractice";
import { usePreventionCacheReady } from "../offline/prevention-cache";
import { presentKnowledgeItem } from "../utils/knowledgePresentation";
import { learningError, useLearningData } from "./useLearningData";
import "./LearningCenterPage.css";

type Section = "all" | "reminders" | "manual" | "cases" | "questions";
const sections = [
  { id: "all", title: "全部", icon: Layers },
  { id: "reminders", title: "任务前提醒", icon: ShieldCheck },
  { id: "manual", title: "搜救手册", icon: BookOpen },
  { id: "cases", title: "典型案例", icon: FileText },
  { id: "questions", title: "理论题库", icon: ClipboardCheck },
] as const;
const resourceLabels: Record<LearningResource["resource_type"], string> = {
  manual: "搜救手册",
  case_study: "典型案例",
  prevention: "防走失知识",
  team_intro: "协作指引",
};
const readingId = (reading: ReadingItem) =>
  reading.kind === "resource"
    ? `resource:${reading.item.id}`
    : `knowledge:${reading.item.knowledge_item_id}`;
function matchesSection(reading: ReadingItem, section: Section) {
  if (section === "all") return true;
  if (reading.kind === "knowledge") return false; // General knowledge has no reliable resource_type; do not guess from its title.
  const type = reading.item.resource_type;
  return section === "reminders"
    ? type === "team_intro" || type === "prevention"
    : section === "manual"
      ? type === "manual"
      : section === "cases"
        ? type === "case_study"
        : false;
}
function savedIds(userId: string | undefined, kind: string): string[] {
  if (!userId) return [];
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(`angui:knowledge:${userId}:${kind}`) ?? "[]",
    );
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === "string").slice(0, 30)
      : [];
  } catch {
    return [];
  }
}

export function LearningCenterPage() {
  const { token, user } = useAuth();
  // Remount all protected state when the authenticated identity changes.
  return (
    <LearningWorkspace
      key={`${user?.id ?? "none"}:${token ?? "none"}`}
      token={token}
      userId={user?.id}
      learner={user?.account_type === "learner"}
    />
  );
}
function LearningWorkspace({
  token,
  userId,
  learner,
}: {
  token: string | null;
  userId?: string;
  learner: boolean;
}) {
  const [section, setSection] = useState<Section>("all");
  const [queryInput, setQueryInput] = useState("");
  const [filters, setFilters] = useState({
    query: "",
    category_id: "",
    tag: "",
  });
  const data = useLearningData(token, filters);
  const cacheReady = usePreventionCacheReady();
  const [reading, setReading] = useState<ReadingItem | null>(null);
  const [practicing, setPracticing] = useState(false);
  const [startQuestion, setStartQuestion] = useState<string>();
  const [practiceQuestions, setPracticeQuestions] = useState<
    LearningQuestion[]
  >([]);
  const [readingBusy, setReadingBusy] = useState(false);
  const [readingError, setReadingError] = useState("");
  const readingGeneration = useRef(0);
  const [savedView, setSavedView] = useState<"all" | "recent" | "favorite">(
    "all",
  );
  const [recent, setRecent] = useState(() => savedIds(userId, "recent"));
  const [favorites, setFavorites] = useState(() =>
    savedIds(userId, "favorite"),
  );
  const [notice, setNotice] = useState("");
  const returnTarget = useRef<HTMLElement | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiAnswer, setAiAnswer] = useState<KnowledgeAnswer | null>(null);
  const [aiError, setAiError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const aiLock = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const store = (kind: string, ids: string[]) => {
    if (!userId) return;
    try {
      localStorage.setItem(
        `angui:knowledge:${userId}:${kind}`,
        JSON.stringify(ids),
      );
    } catch {
      setNotice("浏览器无法保存记录；本次会话仍可使用，不会同步到服务端。");
    }
  };
  const remember = (id: string) => {
    const next = [id, ...recent.filter((value) => value !== id)].slice(0, 30);
    setRecent(next);
    store("recent", next);
  };
  const toggleFavorite = (id: string) => {
    const next = favorites.includes(id)
      ? favorites.filter((value) => value !== id)
      : [id, ...favorites].slice(0, 30);
    setFavorites(next);
    store("favorite", next);
  };
  const openSource = async (kind: ReadingItem["kind"], id: string) => {
    if (!token) return;
    const request = ++readingGeneration.current;
    returnTarget.current = document.activeElement as HTMLElement;
    setReadingBusy(true);
    setReadingError("");
    try {
      let next: ReadingItem;
      if (kind === "knowledge")
        next = { kind, item: await getLearningKnowledge(token, id) };
      else {
        const resources = await listLearningResources(token);
        const item = resources.find((resource) => resource.id === id);
        if (!item) throw new Error("unavailable");
        next = { kind, item };
      }
      if (active.current && request === readingGeneration.current) {
        remember(readingId(next));
        setReading(next);
      }
    } catch (cause) {
      if (active.current && request === readingGeneration.current)
        setReadingError(
          cause instanceof Error && cause.message === "unavailable"
            ? "内容未发布、已下架或不再可访问。"
            : learningError(cause),
        );
    } finally {
      if (active.current && request === readingGeneration.current)
        setReadingBusy(false);
    }
  };
  const openReading = (item: ReadingItem) => {
    void openSource(
      item.kind,
      item.kind === "knowledge" ? item.item.knowledge_item_id : item.item.id,
    );
  };
  const back = () => {
    readingGeneration.current += 1;
    setReading(null);
    setReadingBusy(false);
    setReadingError("");
    window.requestAnimationFrame(() => {
      (returnTarget.current?.isConnected
        ? returnTarget.current
        : listHeading.current
      )?.focus();
    });
  };
  const finishPractice = () => {
    setPracticing(false);
    back();
  };
  const openPractice = (id?: string, scope = data.questions.data) => {
    returnTarget.current = document.activeElement as HTMLElement;
    setPracticeQuestions(scope);
    setStartQuestion(id);
    setPracticing(true);
  };
  const ask = async () => {
    if (!token || !aiQuestion.trim() || aiLock.current) return;
    aiLock.current = true;
    setAiBusy(true);
    setAiError("");
    setAiAnswer(null);
    try {
      const answer = await askKnowledge(token, aiQuestion.trim(), {
        ...(filters.category_id.startsWith("knowledge:") && {
          category: filters.category_id.slice(10),
        }),
        ...(filters.tag && { tag: filters.tag }),
      });
      if (active.current) setAiAnswer(answer);
    } catch (cause) {
      if (active.current) setAiError(learningError(cause));
    } finally {
      aiLock.current = false;
      if (active.current) setAiBusy(false);
    }
  };
  if (!token)
    return <ErrorState message="登录状态不可用，请重新登录后访问学习中心。" />;
  const sourceView =
    readingBusy || readingError ? (
      <div className="learning-center">
        <Button variant="secondary" onPress={back}>
          返回{practicing ? "练习" : "学习列表"}
        </Button>
        {readingBusy ? (
          <LoadingState label="正在确认资料访问权限" />
        ) : (
          <ErrorState message={readingError} />
        )}
      </div>
    ) : reading ? (
      <div className="learning-center">
        <LearningReader
          key={readingId(reading)}
          reading={reading}
          token={token}
          onBack={back}
          backLabel={practicing ? "返回练习" : "返回学习列表"}
        />
      </div>
    ) : null;
  // Keep the practice mounted while a linked source is open, preserving its server result.
  if (practicing)
    return (
      <>
        <div hidden={Boolean(sourceView)} className="learning-center">
          <LearningPractice
            questions={practiceQuestions}
            startId={startQuestion}
            token={token}
            onBack={finishPractice}
            onRecorded={() => void data.refreshRecords()}
            onSource={(id) => void openSource("resource", id)}
          />
        </div>
        {sourceView}
      </>
    );
  if (sourceView) return sourceView;
  const catalogue: ReadingItem[] = [
    ...data.resources.data.map((item): ReadingItem => ({
      kind: "resource",
      item,
    })),
    ...data.knowledge.data.map((item): ReadingItem => ({
      kind: "knowledge",
      item,
    })),
  ];
  const visible = catalogue.filter((reading) => {
    if (!matchesSection(reading, section)) return false;
    if (
      filters.category_id.startsWith("resource:") &&
      (reading.kind !== "resource" ||
        reading.item.category?.id !== filters.category_id.slice(9))
    )
      return false;
    if (
      filters.category_id.startsWith("knowledge:") &&
      reading.kind !== "knowledge"
    )
      return false;
    if (
      reading.kind === "resource" &&
      filters.tag &&
      !reading.item.tags.some(
        (tag) => tag.toLocaleLowerCase() === filters.tag.toLocaleLowerCase(),
      )
    )
      return false;
    if (savedView !== "all") {
      const ids = savedView === "favorite" ? favorites : recent;
      if (
        !ids.includes(readingId(reading)) &&
        !(
          reading.kind === "knowledge" &&
          ids.includes(reading.item.knowledge_item_id)
        )
      )
        return false;
    }
    // Legacy learning resources have no server-side text-search. This is explicitly a loaded-list match.
    if (reading.kind === "resource" && filters.query) {
      const item = reading.item;
      return [item.title, item.summary, ...item.tags]
        .join(" ")
        .toLocaleLowerCase()
        .includes(filters.query.toLocaleLowerCase());
    }
    return true;
  });
  const tags = Array.from(
    new Set(
      [
        ...data.resources.data.flatMap((item) => item.tags),
        ...data.knowledgeCatalogue.flatMap((item) => item.keywords),
        filters.tag,
      ].filter(Boolean),
    ),
  ).sort();
  const questions = data.questions.data.filter((item) =>
    [item.prompt, ...item.tags]
      .join(" ")
      .toLocaleLowerCase()
      .includes(filters.query.toLocaleLowerCase()),
  );
  const record = data.records.data;
  const clear = () => {
    setQueryInput("");
    setFilters({ query: "", category_id: "", tag: "" });
    setSavedView("all");
  };
  const resourceBusy = data.resources.loading || data.knowledge.loading;
  const isFiltered = Boolean(
    filters.query || filters.category_id || filters.tag || savedView !== "all",
  );
  return (
    <div className="learning-center">
      <header className="learning-header">
        <span className="learning-icon">
          <BookOpen aria-hidden="true" />
        </span>
        <div>
          <p className="learning-eyebrow">安归 · 知识与训练</p>
          <h1>学习中心</h1>
          <p className="learning-description">
            检索资料、练习理论、回顾经验。这里用于学习，不承接正在执行的救援任务。
          </p>
        </div>
      </header>
      <form
        className="learning-search learning-panel"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters((current) => ({ ...current, query: queryInput.trim() }));
        }}
      >
        <label htmlFor="learning-query">搜索学习内容</label>
        <div className="learning-search-row">
          <span className="learning-search-field">
            <Search size={19} aria-hidden="true" />
            <input
              id="learning-query"
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              placeholder="输入标题、场景或关键词"
              maxLength={1000}
            />
          </span>
          <Button type="submit">搜索</Button>
        </div>
        <p className="learning-meta">
          知识库由服务端检索；手册、案例和题目仅匹配已加载列表的标题、摘要、标签或题干，不是全库全文搜索。
        </p>
      </form>
      <div className="learning-layout">
        <aside className="learning-categories" aria-label="学习栏目">
          <p className="learning-eyebrow">按需学习</p>
          <nav aria-label="学习分类">
            {sections.map(({ id, title, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={section === id}
                onClick={() => {
                  setSection(id);
                  setSavedView("all");
                }}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{title}</span>
              </button>
            ))}
          </nav>
          <p className="learning-category-note">
            栏目按已发布资料类型组织。通用知识库内容保留原分类，列于“全部”。
          </p>
        </aside>
        <div className="learning-main">
          {notice && (
            <p role="status" className="learning-notice">
              {notice}
            </p>
          )}
          <section
            className="learning-list"
            aria-labelledby="learning-list-title"
          >
            <header className="learning-section-header">
              <div>
                <h2 id="learning-list-title" ref={listHeading} tabIndex={-1}>
                  {sections.find((item) => item.id === section)?.title ===
                  "全部"
                    ? "学习资料"
                    : sections.find((item) => item.id === section)?.title}
                </h2>
                <p className="learning-meta">
                  {section === "questions"
                    ? "仅提供已发布单选练习，结果由服务端记录。"
                    : "仅显示当前账号可访问的已发布内容。适用范围以服务端权限为准。"}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onPress={data.refresh}
                isDisabled={resourceBusy}
              >
                刷新
              </Button>
            </header>
            {section !== "questions" && (
              <>
                <div className="learning-filters">
                  <label>
                    分类筛选
                    <select
                      value={filters.category_id}
                      onChange={(event) =>
                        setFilters((current) => ({
                          ...current,
                          category_id: event.target.value,
                        }))
                      }
                    >
                      <option value="">全部分类</option>
                      {data.categories.data.map((item) => (
                        <option key={item.id} value={`resource:${item.id}`}>
                          资料 · {item.name}
                        </option>
                      ))}
                      {Array.from(
                        new Set(
                          data.knowledgeCatalogue
                            .map((item) => item.category)
                            .filter(Boolean),
                        ),
                      )
                        .sort()
                        .map((category) => (
                          <option
                            key={`knowledge:${category}`}
                            value={`knowledge:${category}`}
                          >
                            知识库 · {category}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    标签筛选
                    <select
                      value={filters.tag}
                      onChange={(event) =>
                        setFilters((current) => ({
                          ...current,
                          tag: event.target.value,
                        }))
                      }
                    >
                      <option value="">全部标签</option>
                      {tags.map((tag) => (
                        <option key={tag}>{tag}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {data.categories.error && (
                  <p className="learning-notice" role="status">
                    分类暂不可用：{data.categories.error} 仍可搜索或阅读资料。
                  </p>
                )}
                <div className="learning-saved">
                  <button
                    type="button"
                    aria-pressed={savedView === "all"}
                    onClick={() => setSavedView("all")}
                  >
                    全部资料
                  </button>
                  <button
                    type="button"
                    aria-pressed={savedView === "recent"}
                    onClick={() => setSavedView("recent")}
                  >
                    <Clock3 size={15} aria-hidden="true" />
                    最近查看
                  </button>
                  <button
                    type="button"
                    aria-pressed={savedView === "favorite"}
                    onClick={() => setSavedView("favorite")}
                  >
                    <Bookmark size={15} aria-hidden="true" />
                    我的收藏
                  </button>
                </div>
                {data.resources.error && (
                  <ErrorState
                    message={`手册与案例：${data.resources.error}`}
                    onRetry={data.refresh}
                  />
                )}
                {data.knowledge.error && (
                  <ErrorState
                    message={`知识库：${data.knowledge.error}`}
                    onRetry={data.refresh}
                  />
                )}
                {resourceBusy && <LoadingState label="正在加载学习资源" />}
                <>
                  <p className="learning-result-count" role="status">
                    {resourceBusy
                      ? "正在更新当前列表…"
                      : `当前列表 ${visible.length} 项`}
                    {(data.resources.error || data.knowledge.error) &&
                      " · 部分来源未加载"}
                    {isFiltered && (
                      <button type="button" onClick={clear}>
                        清除筛选
                      </button>
                    )}
                  </p>
                  {section === "reminders" && !isFiltered && (
                    <section
                      className="learning-panel learning-prevention"
                      aria-labelledby="offline-prevention-title"
                    >
                      <div className="learning-section-header">
                        <h3 id="offline-prevention-title">离线防走失知识卡</h3>
                        <span className="learning-type">
                          {data.prevention.loading
                            ? "加载中"
                            : data.prevention.data
                              ? cacheReady
                                ? "可离线使用"
                                : "仅可在线查看"
                              : "等待发布"}
                        </span>
                      </div>
                      {data.prevention.loading ? (
                        <LoadingState label="正在加载防走失知识卡" />
                      ) : data.prevention.error ? (
                        <ErrorState
                          message={data.prevention.error}
                          onRetry={data.refresh}
                        />
                      ) : data.prevention.data ? (
                        <>
                          <h4>{data.prevention.data.title}</h4>
                          <p className="learning-quick-content">
                            {data.prevention.data.content}
                          </p>
                          <p className="learning-meta">
                            来源：{data.prevention.data.source_name} · v
                            {data.prevention.data.version}
                          </p>
                          {!cacheReady && (
                            <p className="learning-meta">
                              离线缓存尚未就绪，请保持联网查看。
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="learning-description">
                          负责人尚未发布可离线使用的防走失知识卡。该卡发布并加载成功后，生产环境会保留最后一个已审核版本供离线查看。
                        </p>
                      )}
                    </section>
                  )}
                  {!resourceBusy &&
                    !visible.length &&
                    !data.resources.error &&
                    !data.knowledge.error && (
                      <EmptyState
                        title={
                          isFiltered ? "没有匹配资料" : "暂无已发布学习资源"
                        }
                        description={
                          isFiltered
                            ? "尝试其他关键词、分类或标签。收藏和最近查看仅保留当前浏览器的资料标识；下架内容不会重新显示。"
                            : "当前账号可访问的内容发布并生效后会出现在这里。"
                        }
                        action={
                          isFiltered
                            ? { label: "清除筛选", onPress: clear }
                            : undefined
                        }
                      />
                    )}
                  <div className="learning-cards">
                    {visible.map((reading) => {
                      const { item } = reading;
                      const id = readingId(reading);
                      const knowledge =
                        reading.kind === "knowledge" ? reading.item : null;
                      const presentation = knowledge
                        ? presentKnowledgeItem(knowledge)
                        : null;
                      const favorite =
                        favorites.includes(id) ||
                        Boolean(
                          knowledge &&
                          favorites.includes(knowledge.knowledge_item_id),
                        );
                      const itemTags =
                        reading.kind === "resource"
                          ? reading.item.tags
                          : reading.item.keywords;
                      return (
                        <article
                          key={id}
                          className="learning-panel learning-resource-card"
                        >
                          <div className="learning-card-top">
                            <span className="learning-card-icon">
                              {reading.kind === "resource" &&
                              reading.item.resource_type === "case_study" ? (
                                <FileText size={20} aria-hidden="true" />
                              ) : (
                                <BookOpen size={20} aria-hidden="true" />
                              )}
                            </span>
                            <div>
                              <p className="learning-eyebrow">
                                {reading.kind === "resource"
                                  ? resourceLabels[reading.item.resource_type]
                                  : "知识资料"}
                                {presentation?.category &&
                                  ` · ${presentation.category}`}
                              </p>
                              <h3>{item.title}</h3>
                            </div>
                            <button
                              type="button"
                              className="learning-bookmark"
                              aria-label={`${favorite ? "取消收藏" : "收藏"}：${item.title}`}
                              aria-pressed={favorite}
                              onClick={() => {
                                if (
                                  knowledge &&
                                  favorites.includes(
                                    knowledge.knowledge_item_id,
                                  )
                                ) {
                                  const next = favorites.filter(
                                    (value) =>
                                      value !== knowledge.knowledge_item_id,
                                  );
                                  setFavorites(next);
                                  store("favorite", next);
                                } else toggleFavorite(id);
                              }}
                            >
                              <Bookmark
                                size={19}
                                fill={favorite ? "currentColor" : "none"}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                          <p className="learning-card-summary">
                            {item.summary || "暂未提供简介，请阅读正文。"}
                          </p>
                          <div className="learning-tags">
                            {itemTags.map((tag, index) => (
                              <span key={`${tag}-${index}`}>#{tag}</span>
                            ))}
                            {reading.kind === "resource" &&
                              reading.item.category && (
                                <span>{reading.item.category.name}</span>
                              )}
                          </div>
                          <p className="learning-meta">
                            适用范围：当前授权账号 · 来源：
                            {item.source_name || "未提供来源名称"} · v
                            {item.version}
                          </p>
                          <footer>
                            <span className="learning-meta">
                              {reading.kind === "resource" &&
                              reading.item.resource_type === "case_study"
                                ? "阅读原始场景、行动与复盘"
                                : "已发布 · 来源与版本见正文"}
                            </span>
                            <Button
                              size="sm"
                              variant="secondary"
                              onPress={() => openReading(reading)}
                            >
                              {reading.kind === "resource" &&
                              reading.item.resource_type === "case_study"
                                ? "阅读案例"
                                : "阅读资料"}
                              <ArrowRight size={16} aria-hidden="true" />
                            </Button>
                          </footer>
                        </article>
                      );
                    })}
                  </div>
                </>
              </>
            )}
            {section === "questions" && (
              <>
                {data.questions.loading ? (
                  <LoadingState label="正在加载题库" />
                ) : data.questions.error ? (
                  <ErrorState
                    message={data.questions.error}
                    onRetry={data.refresh}
                  />
                ) : !questions.length ? (
                  <EmptyState
                    title={filters.query ? "没有匹配题目" : "暂无已发布题目"}
                    description="题目和解析需由教材负责人录入并审核。"
                  />
                ) : (
                  <div className="learning-panel learning-question-entry">
                    <span className="learning-icon">
                      <ClipboardCheck aria-hidden="true" />
                    </span>
                    <h3>理论单选练习</h3>
                    <p>
                      当前匹配 {questions.length}{" "}
                      题。逐题选择、提交、查看解析；可重复练习，不发放考试认证。
                    </p>
                    <Button
                      onPress={() => openPractice(questions[0].id, questions)}
                    >
                      开始练习
                    </Button>
                    <p className="learning-meta">
                      提交前不会显示答案或解析。完成作答后可查看解析与关联的已发布资料。
                    </p>
                  </div>
                )}
              </>
            )}
          </section>
          <section
            className="learning-panel learning-ai"
            aria-labelledby="learning-ai-title"
          >
            <div className="learning-section-header">
              <div>
                <h2 id="learning-ai-title">
                  <Sparkles size={18} aria-hidden="true" />
                  资料辅助问答
                </h2>
                <p className="learning-meta">
                  独立于现场指挥。调用既有问答服务；未配置模型时仅返回命中资料原文。
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onPress={() => setAiOpen(!aiOpen)}
                aria-expanded={aiOpen}
              >
                {aiOpen ? "收起问答" : "展开问答"}
              </Button>
            </div>
            {aiOpen && (
              <>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void ask();
                  }}
                >
                  <label htmlFor="learning-ai-question">学习问题</label>
                  <textarea
                    id="learning-ai-question"
                    value={aiQuestion}
                    onChange={(event) => setAiQuestion(event.target.value)}
                    maxLength={1000}
                    placeholder="请围绕学习资料提问，不输入真实案件或个人信息"
                  />
                  <p className="learning-meta">
                    采用当前知识库分类（资料分类不适用）与标签筛选，不使用正在执行的案件作为上下文。
                  </p>
                  <Button
                    type="submit"
                    isDisabled={!aiQuestion.trim() || aiBusy}
                  >
                    {aiBusy ? "正在查找资料…" : "基于资料问答"}
                  </Button>
                </form>
                {aiError && <p role="alert">{aiError}</p>}
                {aiAnswer && (
                  <div className="learning-ai-answer">
                    <p role="status">
                      {aiAnswer.certainty === "source_backed" &&
                      aiAnswer.sources.length
                        ? "模型回答及其检索参考资料如下；引用与结论仍需对照原文核实。"
                        : aiAnswer.certainty === "rule_based"
                          ? "当前未配置或无法连接可用的 AI Gateway；以下是命中资料原文拼接，不是模型生成回答。"
                          : "没有足够的可追溯来源，不展示生成建议。"}
                    </p>
                    {aiAnswer.sources.length > 0 &&
                      aiAnswer.certainty !== "insufficient_sources" && (
                        <>
                          <h3>
                            {aiAnswer.certainty === "source_backed"
                              ? "当前学习建议（非现场指令）"
                              : "资料原文（非模型建议）"}
                          </h3>
                          <p className="learning-quick-content">
                            {aiAnswer.answer}
                          </p>
                          <h3>引用来源</h3>
                          <ul>
                            {aiAnswer.sources.map((source) => (
                              <li key={source.knowledge_item_id}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void openSource(
                                      "knowledge",
                                      source.knowledge_item_id,
                                    )
                                  }
                                >
                                  {source.title} · v{source.version}
                                </button>
                                <span className="learning-meta">
                                  {" "}
                                  · 规范与案例的性质以原始资料为准
                                </span>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    <p>{aiAnswer.human_review_notice}</p>
                  </div>
                )}
              </>
            )}
            <p className="learning-notice">
              仅供参考，以指挥员与现场规范为准。
            </p>
          </section>
          {learner && (
            <LearningContributionPanel
              token={token}
              categories={data.categories.data}
              onCategorySubmitted={data.refresh}
            />
          )}
        </div>
        <aside className="learning-summary">
          <section
            className="learning-panel"
            aria-labelledby="learning-progress-title"
          >
            <h2 id="learning-progress-title">
              <Clock3 size={18} aria-hidden="true" />
              学习记录
            </h2>
            <p className="learning-meta">
              本人服务端练习记录，非阅读进度或资格证明。正确题数与正确率按每题最新一次作答统计。
            </p>
            {data.records.loading ? (
              <LoadingState label="正在加载学习记录" />
            ) : data.records.error ? (
              <ErrorState
                message={data.records.error}
                onRetry={() => void data.refreshRecords()}
              />
            ) : (
              record && (
                <>
                  <p className="learning-record-line">
                    已答 <strong>{record.progress.answered_questions}</strong>{" "}
                    题 · 正确 {record.progress.correct_answers} 题
                  </p>
                  <p className="learning-meta">
                    历史作答 {record.progress.total_answers} 次 · 正确率{" "}
                    {record.progress.answered_questions
                      ? `${Math.round(record.progress.accuracy * 100)}%`
                      : "—"}
                  </p>
                  <p className="learning-meta">
                    最近作答：
                    {record.progress.latest_answered_at
                      ? formatLearningDate(record.progress.latest_answered_at)
                      : "尚无作答"}
                  </p>
                  {record.wrong.length > 0 && (
                    <>
                      <h3>错题复盘</h3>
                      <ul className="learning-records">
                        {record.wrong.slice(0, 5).map((answer) => (
                          <li key={answer.id}>
                            <span>
                              {answer.question_snapshot?.prompt ?? "历史题目"} ·
                              v{answer.question_version}
                            </span>
                            {data.questions.data.some(
                              (item) => item.id === answer.question_id,
                            ) ? (
                              <button
                                type="button"
                                onClick={() => openPractice(answer.question_id)}
                              >
                                重新练习
                              </button>
                            ) : (
                              <span className="learning-meta">
                                当前题目不可访问，保留历史记录
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {record.history.length > 0 && (
                    <details>
                      <summary>查看历史作答</summary>
                      <ul className="learning-records">
                        {record.history.map((answer) => (
                          <li key={answer.id}>
                            <span>
                              {answer.question_snapshot?.prompt ?? "历史题目"} ·{" "}
                              {answer.is_correct ? "正确" : "错误"} ·{" "}
                              {answer.score}/{answer.max_score}
                            </span>
                            <span className="learning-meta">
                              {formatLearningDate(answer.created_at)} · v
                              {answer.question_version}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              )
            )}
          </section>
          <p className="learning-local-note">
            收藏与最近查看仅保存在当前浏览器，不等同于服务端学习记录；不会缓存资料正文。
          </p>
        </aside>
      </div>
    </div>
  );
}
