import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  listKnowledgeItemsPage,
  type KnowledgeItem,
  type KnowledgeItemPage,
} from "../api/learning";
import { experienceFields, knowledgeFields } from "../utils/knowledgeFields";
import { KnowledgePagination } from "./KnowledgePagination";

const knowledgeStatusLabels: Record<string, string> = {
  draft: "草稿",
  submitted: "待审核",
  reviewed: "待发布",
  published: "已发布",
  withdrawn: "已撤回",
};

function localizedKnowledgeStatus(status: string) {
  return Object.hasOwn(knowledgeStatusLabels, status)
    ? knowledgeStatusLabels[status]
    : status;
}

function CompactStatusTag({ status }: { status: string }) {
  return (
    <span className="inline-flex max-w-full items-center rounded-full border border-brand-100 bg-brand-50 px-2.5 py-1 text-xs font-medium leading-5 text-brand-ink">
      <span className="break-words">{localizedKnowledgeStatus(status)}</span>
    </span>
  );
}

export function KnowledgeLibraryTable({
  token,
  baseId,
  refresh,
  onItems,
  renderActions,
  compact = false,
}: {
  token: string;
  baseId: string;
  refresh: number;
  onItems: (items: KnowledgeItem[]) => void;
  renderActions: (item: KnowledgeItem) => ReactNode;
  compact?: boolean;
}) {
  const [query, setQuery] = useState({ page: 1, size: 20 });
  const [data, setData] = useState<KnowledgeItemPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const onItemsRef = useRef(onItems);
  onItemsRef.current = onItems;
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setData(null);
    onItemsRef.current([]);
    void listKnowledgeItemsPage(token, baseId, query.page, query.size)
      .then((result) => {
        if (!active) return;
        setData(result);
        onItemsRef.current(result.items);
      })
      .catch((cause) => {
        if (active)
          setError(cause instanceof Error ? cause.message : "加载失败");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, baseId, query.page, query.size, refresh, retry]);
  const page = data?.page ?? query.page;
  return (
    <section
      className={
        compact
          ? "mt-5 min-w-0 max-w-full [overflow-wrap:anywhere] [&_button]:min-h-11 [&_button]:min-w-11 [&_button]:whitespace-normal [&_input:not(.sr-only)]:min-h-11 [&_input:not(.sr-only)]:text-base [&_select]:min-h-11 [&_select]:text-base [&_textarea]:text-base"
          : "mt-5"
      }
      aria-label="知识库条目"
    >
      <KnowledgePagination
        label="知识库分页"
        page={page}
        size={query.size}
        total={data?.total ?? 0}
        disabled={loading}
        onChange={(page, size) => setQuery({ page, size })}
      />
      {error && (
        <p role="alert" className="text-rose-700">
          {error}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => setRetry((value) => value + 1)}
          >
            重新加载
          </button>
        </p>
      )}
      {loading && (
        <p role="status" className="p-3">
          正在加载本页条目…
        </p>
      )}
      {compact ? (
        <>
          <div
            className="hidden overflow-hidden rounded-md border border-slate-200 bg-surface md:block"
            aria-busy={loading}
          >
            <table className="w-full table-fixed text-left text-sm">
              <caption className="sr-only">Knowledge items</caption>
              <colgroup>
                <col className="w-[30%]" />
                <col className="w-[10%]" />
                <col className="w-[14%]" />
                <col className="w-[7%]" />
                <col className="w-[12%]" />
                <col className="w-[12%]" />
                <col className="w-[15%]" />
              </colgroup>
              <thead className="bg-brand-50/60 text-xs text-slate-600">
                <tr>
                  {["标题", "类型", "来源", "版本", "状态", "更新时间"].map(
                    (heading) => (
                      <th
                        scope="col"
                        key={heading}
                        className="border-b border-slate-200 px-3 py-3 font-medium"
                      >
                        {heading}
                      </th>
                    ),
                  )}
                  <th
                    scope="col"
                    className="border-b border-slate-200 px-3 py-3 font-medium"
                  >
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.items.map((item) => (
                  <tr key={item.knowledge_item_id} className="align-top">
                    <td className="break-words p-3 font-medium text-slate-800">
                      {item.title || "—"}
                    </td>
                    <td className="p-3 text-slate-700">知识条目</td>
                    <td className="break-words p-3 text-slate-700">
                      {item.source_name || "—"}
                    </td>
                    <td className="p-3 text-slate-700">v{item.version}</td>
                    <td className="p-3">
                      <CompactStatusTag status={item.status} />
                    </td>
                    <td
                      className="break-words p-3 text-slate-500"
                      title="当前接口未提供更新时间"
                    >
                      暂不可用
                    </td>
                    <td className="min-w-0 p-3 [&_*]:min-w-0 [&_*]:max-w-full [&_a]:inline-flex [&_a]:min-h-11 [&_a]:min-w-11 [&_a]:items-center [&_label]:inline-flex [&_label]:min-h-11 [&_label]:items-center">
                      {renderActions(item)}
                    </td>
                  </tr>
                ))}
                {!loading && !error && data?.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      暂无条目
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="grid min-w-0 gap-3 md:hidden" aria-busy={loading}>
            {data?.items.map((item) => (
              <article
                key={item.knowledge_item_id}
                className="min-w-0 overflow-hidden rounded-md border border-slate-200 bg-surface p-4"
              >
                <div className="min-w-0">
                  <p className="mb-3 break-words text-base font-semibold leading-6 text-slate-800">
                    {item.title || "—"}
                  </p>
                  <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                    <dt className="text-slate-500">类型</dt>
                    <dd className="min-w-0 break-words text-slate-700">
                      知识条目
                    </dd>
                    <dt className="text-slate-500">来源</dt>
                    <dd className="min-w-0 break-words text-slate-700">
                      {item.source_name || "—"}
                    </dd>
                    <dt className="text-slate-500">版本</dt>
                    <dd className="min-w-0 break-words text-slate-700">
                      v{item.version}
                    </dd>
                    <dt className="text-slate-500">状态</dt>
                    <dd className="min-w-0">
                      <CompactStatusTag status={item.status} />
                    </dd>
                    <dt className="text-slate-500">更新时间</dt>
                    <dd
                      className="min-w-0 break-words text-slate-500"
                      title="当前接口未提供更新时间"
                    >
                      暂不可用
                    </dd>
                  </dl>
                </div>
                <div className="mt-4 flex min-w-0 flex-wrap items-center gap-2 border-t border-slate-100 pt-3 [&_*]:min-w-0 [&_*]:max-w-full [&_a]:inline-flex [&_a]:min-h-11 [&_a]:min-w-11 [&_a]:items-center [&_label]:inline-flex [&_label]:min-h-11 [&_label]:items-center">
                  {renderActions(item)}
                </div>
              </article>
            ))}
            {!loading && !error && data?.items.length === 0 && (
              <p className="rounded-md border border-slate-200 bg-surface p-6 text-center text-slate-500">
                暂无条目
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          <div
            className={
              query.size > 20
                ? "max-h-[640px] overflow-auto"
                : "overflow-x-auto"
            }
            aria-busy={loading}
          >
            <table
              style={{ width: 128 + experienceFields.length * 256 }}
              className="min-w-full table-fixed text-left text-sm"
            >
              <caption className="sr-only">Knowledge items</caption>
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600">
                <tr>
                  {experienceFields.map((field) => (
                    <th
                      scope="col"
                      key={field}
                      className={
                        field === "经验ID"
                          ? "w-32 min-w-32 border-b px-3 py-3"
                          : "w-64 min-w-64 border-b px-3 py-3"
                      }
                    >
                      {field === "经验标题" ? "标题" : field}
                    </th>
                  ))}
                  <th scope="col" className="w-64 min-w-64 border-b p-3">
                    图片 / 附件 / 操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.items.map((item) => {
                  const fields = knowledgeFields(item);
                  return (
                    <tr key={item.knowledge_item_id} className="align-top">
                      {experienceFields.map((field) => (
                        <td key={field} className="p-3 text-slate-700">
                          <details className="group">
                            <summary
                              title={
                                field === "经验标题" ? item.title : undefined
                              }
                              className="line-clamp-4 cursor-pointer list-none whitespace-pre-wrap break-words group-open:line-clamp-none"
                            >
                              {fields[field] || "—"}
                            </summary>
                          </details>
                        </td>
                      ))}
                      <td className="p-3">{renderActions(item)}</td>
                    </tr>
                  );
                })}
                {!loading && !error && data?.items.length === 0 && (
                  <tr>
                    <td
                      colSpan={experienceFields.length + 1}
                      className="p-6 text-center text-slate-500"
                    >
                      暂无条目
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            左右滚动查看独立字段；点击长文本可展开。每页超过 20
            条时在表格内上下滚动。
          </p>
        </>
      )}
    </section>
  );
}
