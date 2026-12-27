import { useCallback, useEffect, useState } from "react";
import { auditApi } from "../api";
import type { AuditEvent } from "../types";
import { downloadCsv, toCsv } from "../types";
import { Card, EmptyState, ErrorBanner, FilterBar, Skeleton, StatusChip } from "../components/ui";
import { Icon } from "../components/icons";

const ENTITY_TYPES = ["all", "quote", "policy", "claim"];

export function AuditPage() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entity, setEntity] = useState("all");
  const [query, setQuery] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setError(null);
      setEvents(await auditApi.list(entity === "all" ? undefined : entity, 200));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load audit trail");
    } finally {
      setLoading(false);
    }
  }, [entity]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? events.filter((e) =>
        [e.actor, e.detail, e.reason_code, String(e.entity_id), e.to_status, e.from_status].some((f) =>
          f.toLowerCase().includes(needle),
        ),
      )
    : events;

  const exportCsv = () => {
    downloadCsv(
      "shield-sure-audit.csv",
      toCsv(
        ["id", "entity_type", "entity_id", "from_status", "to_status", "actor", "reason_code", "detail", "timestamp"],
        shown.map((e) => [e.id, e.entity_type, e.entity_id, e.from_status, e.to_status, e.actor, e.reason_code, e.detail, e.timestamp]),
      ),
    );
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-teal">Compliance</p>
          <h1 className="font-display text-3xl font-semibold">Audit trail</h1>
          <p className="mt-1 max-w-2xl text-ink-soft">
            Every material transition across quotes, policies and claims — who did it, what changed, and why. Newest first.
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => void refresh()}>
            <Icon name="refresh" size={16} className="mr-1.5 inline-block" /> Refresh
          </button>
          <button className="btn-ghost" onClick={exportCsv} disabled={shown.length === 0}>
            <Icon name="download" size={16} className="mr-1.5 inline-block" /> Export CSV
          </button>
        </div>
      </header>

      <ErrorBanner message={error} />

      <Card>
        <FilterBar
          query={query}
          onQuery={setQuery}
          status={entity}
          onStatus={setEntity}
          statuses={ENTITY_TYPES}
          count={shown.length}
          total={events.length}
          placeholder="Search actor, detail, reason code…"
        />
        <div className="mt-5">
          {loading ? (
            <Skeleton lines={6} />
          ) : shown.length === 0 ? (
            <EmptyState title="No audit events yet" hint="Decisions, issuance, assessments and payments will appear here as they happen." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs font-semibold uppercase tracking-wide text-ink-soft">
                    <th className="pb-2 pr-4">When</th>
                    <th className="pb-2 pr-4">Entity</th>
                    <th className="pb-2 pr-4">Transition</th>
                    <th className="pb-2 pr-4">Actor</th>
                    <th className="pb-2 pr-4">Reason</th>
                    <th className="pb-2">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((e) => (
                    <tr key={e.id} className="border-b border-line/60 last:border-0">
                      <td className="py-2.5 pr-4 whitespace-nowrap text-ink-soft">{new Date(e.timestamp).toLocaleString("en-GB")}</td>
                      <td className="py-2.5 pr-4">
                        <span className="font-semibold capitalize">{e.entity_type}</span>{" "}
                        <span className="text-ink-soft">#{e.entity_id}</span>
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        {e.from_status ? <StatusChip status={e.from_status} /> : <span className="text-ink-soft">—</span>}
                        <span className="mx-1.5 text-ink-soft">→</span>
                        <StatusChip status={e.to_status} />
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap font-medium">{e.actor}</td>
                      <td className="py-2.5 pr-4">
                        {e.reason_code ? <span className="rounded bg-slate-soft px-1.5 py-0.5 font-mono text-xs font-semibold">{e.reason_code}</span> : <span className="text-ink-soft">—</span>}
                      </td>
                      <td className="py-2.5 text-ink-soft">{e.detail || <span className="text-ink-soft">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
