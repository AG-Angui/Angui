import type { CaseMapItem } from "../api/cases";

export function mapPointDetails(item: CaseMapItem): [string, string][] {
  const time = (value: string | null) => {
    if (!value) return "未提供";
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? date.toLocaleString("zh-CN")
      : "未提供";
  };
  return [
    ["地点", item.location_text || "未提供"],
    [
      item.object_type === "task"
        ? "截止时间"
        : item.object_type === "last_seen"
          ? "最后出现时间"
          : "发生时间",
      time(item.occurred_at),
    ],
    ...(item.object_type === "last_seen"
      ? []
      : [
          [
            item.object_type === "task" ? "建立时间" : "上报时间",
            time(item.reported_at),
          ] as [string, string],
        ]),
    ["备注", item.notes?.trim() || "暂无可见备注"],
  ];
}

export function MapPointDetails({ item }: { item: CaseMapItem }) {
  return (
    <dl>
      {mapPointDetails(item).map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function createMapPointPopup(
  items: CaseMapItem[],
  selectedId = items[0]?.id,
) {
  const panel = document.createElement("div");
  for (const item of items) {
    const details = document.createElement("details");
    details.open = item.id === selectedId;
    const heading = document.createElement("summary");
    heading.textContent =
      item.display_name ||
      (item.object_type === "last_seen" ? "最后出现" : "地点记录");
    details.append(heading);
    for (const [label, value] of mapPointDetails(item)) {
      const line = document.createElement("p");
      line.textContent = `${label}：${value}`;
      details.append(line);
    }
    panel.append(details);
  }
  return panel;
}
