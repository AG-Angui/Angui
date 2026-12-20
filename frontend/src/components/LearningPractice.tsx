import { Button } from "@heroui/react";
import { ArrowLeft, CheckCircle2, CircleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  submitLearningAnswer,
  type LearningAnswer,
  type LearningQuestion,
} from "../api/learning";
import { learningError } from "../pages/useLearningData";

const difficultyLabels = {
  basic: "基础",
  intermediate: "进阶",
  advanced: "高级",
};
export function LearningPractice({
  questions,
  startId,
  token,
  onBack,
  onRecorded,
  onSource,
}: {
  questions: LearningQuestion[];
  startId?: string;
  token: string;
  onBack: () => void;
  onRecorded: () => void;
  onSource: (id: string) => void;
}) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      questions.findIndex((item) => item.id === startId),
    ),
  );
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<LearningAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const active = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = questions[index];
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  }, [index]);
  const submit = async () => {
    if (!question || !selected || lock.current || result) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const answer = await submitLearningAnswer(token, question.id, selected);
      if (active.current) {
        setResult(answer);
        onRecorded();
      }
    } catch (cause) {
      if (active.current) setError(learningError(cause));
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  };
  if (!question)
    return (
      <div className="learning-panel">
        <h1>暂无可练习题目</h1>
        <Button onPress={onBack}>返回学习列表</Button>
      </div>
    );
  return (
    <div className="learning-practice">
      <Button variant="secondary" onPress={onBack}>
        <ArrowLeft size={17} aria-hidden="true" />
        返回学习列表
      </Button>
      <section
        className="learning-panel learning-question"
        aria-labelledby="practice-heading"
      >
        <p className="learning-eyebrow">
          理论练习 · 第 {index + 1} / {questions.length} 题
        </p>
        <h1 id="practice-heading" ref={heading} tabIndex={-1}>
          单选题
        </h1>
        <p className="learning-meta">
          {difficultyLabels[question.difficulty]} · 题目版本 v{question.version}{" "}
          · 练习不代表考试或资格认证
        </p>
        <fieldset disabled={busy || Boolean(result)}>
          <legend>{question.prompt}</legend>
          <div className="learning-options">
            {question.options.map((option) => (
              <label
                key={option.id}
                className={selected === option.id ? "is-selected" : ""}
              >
                <input
                  type="radio"
                  name={`question-${question.id}`}
                  value={option.id}
                  checked={selected === option.id}
                  onChange={() => setSelected(option.id)}
                />
                <span>{option.text}</span>
                {selected === option.id && (
                  <span className="learning-option-state">已选</span>
                )}
              </label>
            ))}
          </div>
        </fieldset>
        {!result && (
          <>
            <p className="learning-meta">
              提交前不会显示答案或解析。完成作答后可查看解析与关联的已发布资料。
            </p>
            <Button
              isDisabled={!selected || busy}
              onPress={() => void submit()}
            >
              {busy ? "正在提交…" : "提交答案"}
            </Button>
          </>
        )}
        {error && (
          <p role="alert" className="learning-notice">
            {error} 已保留所选答案，可重新提交。
          </p>
        )}
        {result && (
          <>
            <div
              role="status"
              className={`learning-answer-result ${result.is_correct ? "is-correct" : "is-incorrect"}`}
            >
              <h2>
                {result.is_correct ? (
                  <CheckCircle2 size={20} aria-hidden="true" />
                ) : (
                  <CircleAlert size={20} aria-hidden="true" />
                )}
                {result.is_correct ? "回答正确。" : "回答不正确。"}
              </h2>
              <p>
                服务端评分：{result.score} / {result.max_score}
              </p>
              <h3>解析</h3>
              <p className="whitespace-pre-wrap">{result.explanation}</p>
              <Button
                variant="secondary"
                onPress={() => onSource(result.source.resource_id)}
              >
                阅读关联资料：{result.source.title} v{result.source.version}
              </Button>
            </div>
            {index < questions.length - 1 ? (
              <Button
                onPress={() => {
                  setIndex((value) => value + 1);
                  setSelected("");
                  setResult(null);
                  setError("");
                }}
              >
                下一题
              </Button>
            ) : (
              <Button onPress={onBack}>结束本轮练习</Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
