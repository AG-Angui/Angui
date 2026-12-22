import { Button, Card, TextArea } from "@heroui/react";
import { Check, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  listAccessRequests,
  reviewAccessRequest,
  type AdminAccessRequest,
} from "../api/accessRequests";
import { useAuth } from "../auth/useAuth";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/ContentState";
import { StatusTag } from "../components/StatusTag";
import { WorkspaceDrawer } from "../components/WorkspaceDrawer";

const roleLabels: Record<string, string> = {
  family: "家属 / 知情人",
  volunteer: "志愿者",
  commander: "指挥人员",
  learner: "学习账号",
};

export function AccessRequestAdminPage() {
  const { token } = useAuth();
  const [items, setItems] = useState<AdminAccessRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [notice, setNotice] = useState("");
  const [rejecting, setRejecting] = useState<AdminAccessRequest | null>(null);
  const [reason, setReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const reviewInFlight = useRef(false);
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      setItems(await listAccessRequests(token));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "暂时无法加载申请");
    } finally {
      setLoading(false);
    }
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);
  async function review(
    item: AdminAccessRequest,
    action: "approve" | "reject",
  ) {
    if (
      !token ||
      reviewInFlight.current ||
      (action === "reject" && !reason.trim())
    )
      return;
    reviewInFlight.current = true;
    setBusyId(item.id);
    setReviewError("");
    setNotice("");
    try {
      await reviewAccessRequest(token, item.id, {
        action,
        role: item.requested_role,
        ...(action === "reject" ? { reason: reason.trim() } : {}),
      });
      setItems((current) =>
        current.filter((request) => request.id !== item.id),
      );
      setRejecting(null);
      setReason("");
      setNotice(
        action === "approve"
          ? "已批准申请并提交设置密码邮件。"
          : "已拒绝申请。",
      );
    } catch (cause) {
      setReviewError(
        cause instanceof Error ? cause.message : "审核暂时未完成，请重试。",
      );
    } finally {
      reviewInFlight.current = false;
      setBusyId(null);
    }
  }
  const pending = items.filter((item) => item.status === "pending_review");
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-100 bg-brand-50 p-5 sm:p-6">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">账号访问审核</h1>
          <p className="mt-2 text-sm leading-6 text-login-muted">
            申请人完成邮箱验证后进入审核队列。批准后发送设置密码邮件。
          </p>
        </div>
        <Button
          variant="secondary"
          className="min-h-11"
          isDisabled={loading || Boolean(busyId)}
          onPress={() => void load()}
        >
          <RefreshCw size={16} aria-hidden="true" />
          刷新
        </Button>
      </header>
      {notice && (
        <p
          role="status"
          className="mb-4 rounded-lg bg-brand-50 p-3 text-sm text-brand-ink"
        >
          {notice}
        </p>
      )}
      {!rejecting && reviewError && (
        <p
          role="alert"
          className="mb-4 rounded-lg bg-login-danger-soft p-3 text-sm text-login-danger"
        >
          {reviewError}
        </p>
      )}
      {loading ? (
        <LoadingState label="正在加载访问申请" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : (
        <section
          aria-labelledby="pending-access-requests"
          className="space-y-3"
        >
          <h2
            id="pending-access-requests"
            className="flex items-center gap-2 text-lg font-semibold"
          >
            待审核申请{" "}
            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-sm text-brand-ink">
              {pending.length}
            </span>
          </h2>
          {pending.length === 0 ? (
            <div className="rounded-2xl border border-login-line bg-surface">
              <EmptyState icon={ShieldCheck} title="暂无待审核申请" />
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {pending.map((item) => (
                <Card
                  key={item.id}
                  className="min-w-0 rounded-2xl border border-login-line bg-surface shadow-none"
                >
                  <Card.Content className="space-y-4 p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 wrap-anywhere">
                        <h3 className="text-base font-semibold">
                          {item.display_name}
                        </h3>
                        <p className="text-sm text-login-muted">{item.email}</p>
                      </div>
                      <StatusTag tone="pending" label="待审核" />
                    </div>
                    <dl className="grid grid-cols-2 gap-3 rounded-lg bg-canvas p-3 text-sm">
                      <div>
                        <dt className="text-login-muted">申请身份</dt>
                        <dd className="mt-1 font-medium">
                          {roleLabels[item.requested_role] ??
                            item.requested_role}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-login-muted">邮箱状态</dt>
                        <dd className="mt-1 font-medium text-brand-ink">
                          已验证
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        className="min-h-11"
                        isDisabled={Boolean(busyId)}
                        onPress={() => void review(item, "approve")}
                      >
                        <Check size={16} />
                        {busyId === item.id && !rejecting
                          ? "正在批准"
                          : "批准并发送设密邮件"}
                      </Button>
                      <Button
                        variant="secondary"
                        className="min-h-11"
                        isDisabled={Boolean(busyId)}
                        onPress={() => {
                          setRejecting(item);
                          setReviewError("");
                          setReason("");
                        }}
                      >
                        <X size={16} />
                        拒绝
                      </Button>
                    </div>
                  </Card.Content>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}
      {rejecting && (
        <WorkspaceDrawer
          centered
          title="拒绝访问申请"
          onClose={() => {
            if (!busyId) {
              setRejecting(null);
              setReviewError("");
            }
          }}
          footer={
            <>
              <Button
                variant="secondary"
                isDisabled={Boolean(busyId)}
                onPress={() => {
                  setRejecting(null);
                  setReviewError("");
                }}
              >
                取消
              </Button>
              <Button
                variant="danger"
                isDisabled={!reason.trim() || Boolean(busyId)}
                onPress={() => void review(rejecting, "reject")}
              >
                {busyId ? "正在提交" : "确认拒绝"}
              </Button>
            </>
          }
        >
          <div className="grid gap-3 p-5">
            <p className="wrap-anywhere text-sm text-login-muted">
              {rejecting.display_name} · {rejecting.email}
            </p>
            <label
              htmlFor="access-review-reason"
              className="text-sm font-semibold"
            >
              拒绝原因
            </label>
            <TextArea
              id="access-review-reason"
              rows={4}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={Boolean(busyId)}
              fullWidth
            />
            {reviewError && (
              <p role="alert" className="text-sm text-login-danger">
                {reviewError}
              </p>
            )}
          </div>
        </WorkspaceDrawer>
      )}
    </section>
  );
}
