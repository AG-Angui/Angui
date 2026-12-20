import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError } from "../api/client";
import {
  getLearningProgress,
  getPublicPreventionCard,
  listLearningAnswers,
  listLearningCategories,
  listLearningQuestions,
  listLearningResources,
  listWrongLearningAnswers,
  searchLearningKnowledge,
  type KnowledgeSearchResult,
  type LearningAnswerHistory,
  type LearningCategory,
  type LearningProgress,
  type LearningQuestion,
  type LearningResource,
} from "../api/learning";

export type LearningSourceState<T> = {
  data: T;
  loading: boolean;
  error: string;
};
export function learningError(cause: unknown): string {
  if (cause instanceof ApiClientError) {
    if (cause.status === 403) return "当前账号无权访问这部分学习内容。";
    if (cause.status === 401) return "登录状态已失效，请重新登录。";
    if (cause.status === 404) return "内容未发布、已下架或不再可访问。";
  }
  return "暂时无法加载，请检查网络后重试。";
}
const initial = <T>(data: T): LearningSourceState<T> => ({
  data,
  loading: true,
  error: "",
});
export function useLearningData(
  token: string | null,
  filters: { category_id: string; tag: string; query: string },
) {
  const [resources, setResources] = useState(() =>
    initial<LearningResource[]>([]),
  );
  const [knowledgeResult, setKnowledgeResult] = useState<{
    key: string;
    state: LearningSourceState<KnowledgeSearchResult[]>;
  } | null>(null);
  const [knowledgeCatalogue, setKnowledgeCatalogue] = useState<
    KnowledgeSearchResult[]
  >([]);
  const [categories, setCategories] = useState(() =>
    initial<LearningCategory[]>([]),
  );
  const [questions, setQuestions] = useState(() =>
    initial<LearningQuestion[]>([]),
  );
  const [prevention, setPrevention] = useState(() =>
    initial<LearningResource | null>(null),
  );
  const [records, setRecords] = useState(() =>
    initial<{
      progress: LearningProgress;
      history: LearningAnswerHistory[];
      wrong: LearningAnswerHistory[];
    } | null>(null),
  );
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => {
    setResources(initial([]));
    setCategories((current) => ({ ...current, loading: true, error: "" }));
    setQuestions(initial([]));
    setPrevention(initial(null));
    setRecords(initial(null));
    setRevision((value) => value + 1);
  }, []);
  const { category_id, tag, query } = filters;
  const knowledgeKey = JSON.stringify([
    token,
    category_id,
    tag,
    query,
    revision,
  ]);
  // A different search is loading immediately, without an effect-driven reset or stale results.
  const knowledge =
    knowledgeResult?.key === knowledgeKey
      ? knowledgeResult.state
      : initial<KnowledgeSearchResult[]>([]);
  const knowledgeGeneration = useRef(0);
  useEffect(() => {
    const request = ++knowledgeGeneration.current;
    if (!token) return;
    const knowledgeCategory = category_id.startsWith("knowledge:")
      ? category_id.slice(10)
      : "";
    void searchLearningKnowledge(token, {
      query,
      category_id: knowledgeCategory,
      tag,
    }).then(
      ({ results }) => {
        if (request === knowledgeGeneration.current)
          setKnowledgeResult({
            key: knowledgeKey,
            state: { data: results, loading: false, error: "" },
          });
      },
      (cause) => {
        if (request === knowledgeGeneration.current)
          setKnowledgeResult({
            key: knowledgeKey,
            state: { data: [], loading: false, error: learningError(cause) },
          });
      },
    );
    return () => {
      knowledgeGeneration.current += 1;
    };
  }, [token, category_id, tag, query, knowledgeKey]);
  const recordGeneration = useRef(0);
  const loadRecords = useCallback(() => {
    const request = ++recordGeneration.current;
    if (!token) return Promise.resolve();
    return Promise.all([
      getLearningProgress(token),
      listLearningAnswers(token),
      listWrongLearningAnswers(token),
    ]).then(
      ([progress, history, wrong]) => {
        if (request === recordGeneration.current)
          setRecords({
            data: { progress, history, wrong },
            loading: false,
            error: "",
          });
      },
      (cause: unknown) => {
        if (request === recordGeneration.current)
          setRecords({
            data: null,
            loading: false,
            error: learningError(cause),
          });
      },
    );
  }, [token]);
  const refreshRecords = useCallback(() => {
    setRecords(initial(null));
    return loadRecords();
  }, [loadRecords]);
  const sourceGeneration = useRef(0);
  useEffect(() => {
    const request = ++sourceGeneration.current;
    if (!token) return;
    void listLearningResources(token).then(
      (data) => {
        if (request === sourceGeneration.current)
          setResources({ data, loading: false, error: "" });
      },
      (cause) => {
        if (request === sourceGeneration.current)
          setResources({
            data: [],
            loading: false,
            error: learningError(cause),
          });
      },
    );
    void searchLearningKnowledge(token).then(
      ({ results }) => {
        if (request === sourceGeneration.current)
          setKnowledgeCatalogue(results);
      },
      () => {
        /* Search has its own visible error state; missing facets must not hide results. */
      },
    );
    void listLearningQuestions(token).then(
      (data) => {
        if (request === sourceGeneration.current)
          setQuestions({ data, loading: false, error: "" });
      },
      (cause) => {
        if (request === sourceGeneration.current)
          setQuestions({
            data: [],
            loading: false,
            error: learningError(cause),
          });
      },
    );
    void listLearningCategories(token).then(
      (data) => {
        if (request === sourceGeneration.current)
          setCategories({ data, loading: false, error: "" });
      },
      (cause) => {
        if (request === sourceGeneration.current)
          setCategories({
            data: [],
            loading: false,
            error:
              cause instanceof ApiClientError && cause.status === 404
                ? ""
                : learningError(cause),
          });
      },
    );
    void getPublicPreventionCard().then(
      (data) => {
        if (request === sourceGeneration.current)
          setPrevention({ data, loading: false, error: "" });
      },
      (cause) => {
        if (request === sourceGeneration.current)
          setPrevention({
            data: null,
            loading: false,
            error:
              cause instanceof ApiClientError && cause.status === 404
                ? ""
                : learningError(cause),
          });
      },
    );
    void loadRecords();
    return () => {
      sourceGeneration.current += 1;
      recordGeneration.current += 1;
    };
  }, [token, revision, loadRecords]);
  return {
    resources,
    knowledge,
    knowledgeCatalogue,
    categories,
    questions,
    prevention,
    records,
    refresh,
    refreshRecords,
  };
}
