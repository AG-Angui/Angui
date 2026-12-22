export function safeLearningUrl(value: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

// Only explicit headings become sections. Never invent chapters or case conclusions.
export function learningSections(content: string) {
  const sections: { title: string; body: string[] }[] = [];
  for (const line of content.split(/\r?\n/)) {
    const heading = /^(?:#{1,3}\s+(.+)|【([^】]+)】\s*)$/.exec(line);
    if (heading) {
      sections.push({ title: heading[1] || heading[2], body: [] });
    } else {
      if (!sections.length) sections.push({ title: "正文", body: [] });
      sections[sections.length - 1].body.push(line);
    }
  }
  return sections;
}

export function formatLearningDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "时间不可用"
    : date.toLocaleString("zh-CN", { hour12: false });
}
