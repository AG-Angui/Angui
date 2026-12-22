import { useEffect, useState } from "react";
import { listCaseLocations, type CaseLocation } from "../api/cases";
import { caseLocationsChanged } from "../caseLocations";

/** Only offer locations already included in the caller's authorized records. */
export function CaseLocationSelect({
  locations,
  value,
  onChange,
  label = "使用已有地点",
  caseId,
  token,
}: {
  locations: (CaseLocation | null | undefined)[];
  value: string;
  onChange: (location: CaseLocation | null) => void;
  label?: string;
  caseId?: string;
  token?: string | null;
}) {
  const [remote, setRemote] = useState<{
    caseId: string;
    token: string;
    items: CaseLocation[];
    failed: boolean;
  }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!caseId || !token) return;
    const onChange = (event: Event) => {
      if ((event as CustomEvent<string>).detail === caseId)
        setRevision((previous) => previous + 1);
    };
    window.addEventListener(caseLocationsChanged, onChange);
    return () => window.removeEventListener(caseLocationsChanged, onChange);
  }, [caseId, token]);
  useEffect(() => {
    if (!caseId || !token) return;
    let active = true;
    void listCaseLocations(token, caseId)
      .then((items) => {
        if (active) setRemote({ caseId, token, items, failed: false });
      })
      .catch(() => {
        if (active) setRemote({ caseId, token, items: [], failed: true });
      });
    return () => {
      active = false;
    };
  }, [caseId, token, revision]);
  const current =
    remote?.caseId === caseId && remote?.token === token ? remote : undefined;
  const unique = [
    ...new Map(
      (current && !current.failed ? current.items : locations)
        .filter((location): location is CaseLocation => !!location)
        .map((location) => [location.id, location]),
    ).values(),
  ];
  if (unique.length === 0 && !current?.failed) return null;
  return (
    <div className="space-y-1">
      <label className="block space-y-1 text-sm text-slate-700">
        <span>{label}</span>
        <select
          className="min-h-10 w-full rounded-md border border-slate-300 bg-surface px-3 text-sm"
          value={value}
          onFocus={() => {
            if (caseId && token) setRevision((previous) => previous + 1);
          }}
          onChange={(event) =>
            onChange(
              unique.find((location) => location.id === event.target.value) ??
                null,
            )
          }
        >
          <option value="">填写新地点</option>
          {unique.map((location) => (
            <option key={location.id} value={location.id}>
              {location.location_text ||
                (location.longitude != null && location.latitude != null
                  ? `${location.longitude}, ${location.latitude}`
                  : "未命名地点")}
            </option>
          ))}
        </select>
      </label>
      {current?.failed && (
        <button
          type="button"
          onClick={() => setRevision((previous) => previous + 1)}
        >
          地点列表加载失败，点击重试
        </button>
      )}
    </div>
  );
}
