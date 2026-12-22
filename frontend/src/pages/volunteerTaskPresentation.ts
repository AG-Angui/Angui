import type { TaskStatus } from "../api/cases";
export const statusLabels: Record<TaskStatus, string> = {
  pending_claim: "待申请",
  assigned: "待领取",
  accepted: "已接受",
  active: "进行中",
  blocked: "受阻",
  completed: "已完成",
  cancelled: "已取消",
};
export const riskLabels: Record<string, string> = {
  low: "低风险",
  medium: "中风险",
  high: "高风险",
};
export function actionLabel(status: TaskStatus) {
  return status === "assigned"
    ? "确认接受任务"
    : status === "accepted"
      ? "开始执行任务"
      : status === "blocked"
        ? "恢复执行任务"
        : status === "active"
          ? "打开任务地图"
          : "查看任务详情";
}
