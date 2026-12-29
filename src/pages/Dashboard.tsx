import { useCallback, useEffect, useState } from "react";
import { auditApi, claimsApi, dashboardApi, policiesApi, quotesApi } from "../api";
import type { AuditEvent, Claim, Dashboard, Policy, Quote } from "../types";
import { formatDate, money, nextAction, payableOf, premiumTotal, prettyStatus } from "../types";
import { Card, EmptyState, ErrorBanner, MoneyStat, PageHeader, StatusChip } from "../components/ui";
import { Icon, type IconName } from "../components/icons";

export type View = "dashboard" | "products" | "quotes" | "policies" | "claims" | "audit";

const QUOTE_REASONS: Record<string, string[]> = {
  approved: ["STANDARD", "LOW_RISK", "ACCEPTABLE"],
  declined: ["HIGH_RISK", "UNINSURABLE", "DOCUMENTS_MISSING", "EXCLUSION"],
  referred: ["NEEDS_SPECIALIST", "HIGH_VALUE", "INCONSISTENT_ANSWERS"],
};

export function DashboardPage({ userRole, onNavigate }: { userRole: string; onNavigate: (v: View) => void }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Dashboard | null>(null);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [activity, setActivity] = useState<AuditEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setError(null);
      const [d, p, c, q, a] = await Promise.all([
        dashboardApi.get(),
        policiesApi.list(),
        claimsApi.list(),
        quotesApi.list(),
        auditApi.list(undefined, 6),
      ]);
      setData(d);
      setPolicies(p);
      setClaims(c);
      setQuotes(q);
      setActivity(a);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const stats = data
    ? [
        { label: "Active policies", value: data.policies_active, view: "policies" as View, icon: "policies" as IconName },
        { label: "Quotes submitted", value: data.quotes_submitted, view: "quotes" as View, icon: "quotes" as IconName },
        { label: "Claims awaiting assessment", value: data.claims_registered, view: "claims" as View, icon: "claims" as IconName },
        { label: "Claims pending approval", value: data.claims_pending_approval, view: "claims" as View, icon: "clock" as IconName },
        { label: "Approved, unpaid", value: data.claims_approved_unpaid, view: "claims" as View, icon: "wallet" as IconName },
        { label: "Claims settled", value: data.claims_settled, view: "claims" as View, icon: "check" as IconName },
      ]
    : [];

  // What this role can do right now, derived from the same gates the server enforces.
  const actions: Array<{ key: string; label: string; detail: string; view: View; icon: IconName }> = [
    ...quotes
      .filter((q) => nextAction(userRole, "quote", q.status))
      .slice(0, 3)
      .map((q) => ({
        key: `quote-${q.id}`,
        label: `${nextAction(userRole, "quote", q.status)} — ${q.customer_name}`,
        detail: `Quote #${q.id} · ${q.asset_make} ${q.asset_registration} · ${q.status}`,
        view: "quotes" as View,
        icon: "quotes" as IconName,
      })),
    ...quotes
      .filter((q) => q.status === "approved" && (userRole === "ops" || userRole === "admin"))
      .slice(0, 3)
      .map((q) => ({
        key: `issue-${q.id}`,
        label: `Issue policy — ${q.customer_name}`,
        detail: `Quote #${q.id} · ${money(premiumTotal(q.premium))} / yr`,
        view: "policies" as View,
        icon: "policies" as IconName,
      })),
    ...claims
      .filter((c) => nextAction(userRole, "claim", c.status))
      .slice(0, 3)
      .map((c) => ({
        key: `claim-${c.id}`,
        label: `${nextAction(userRole, "claim", c.status)} — ${c.claimant_name}`,
        detail: `${c.reference} · ${c.status.replace(/_/g, " ")} · ${money(payableOf(c.calculation) || c.claimed_amount_cents)}`,
        view: "claims" as View,
        icon: "claims" as IconName,
      })),
  ];

  const settledPayable = claims.reduce((sum, c) => sum + payableOf(c.calculation), 0);
  const paidOut = claims.reduce((sum, c) => sum + c.paid_cents, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations overview"
        title="Good day. Here is where things stand."
        lede="Every quote, policy and claim moves through a checked workflow. What you can do next depends on your role — the server enforces it, this page just makes it obvious."
        action={
          <button className="btn-ghost" onClick={() => void refresh()}>
            <Icon name="refresh" size={16} className="mr-1.5 inline-block" /> Refresh
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => void refresh()} />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy={loading}>
        {stats.map((s) => (
          <button
            key={s.label}
            onClick={() => onNavigate(s.view)}
            className="card group p-5 text-left transition hover:-translate-y-0.5 hover:border-teal/60 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{s.label}</p>
              <span className="rounded-lg bg-teal-soft p-2 text-teal-deep">
                <Icon name={s.icon} size={18} />
              </span>
            </div>
            <p className="mt-2 font-display text-4xl font-semibold tabular-nums">{s.value}</p>
            <p className="mt-2 flex items-center gap-1 text-sm font-semibold text-teal">
              Open {s.view} <Icon name="arrowRight" size={15} className="transition group-hover:translate-x-0.5" />
            </p>
          </button>
        ))}
      </section>

      {data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <MoneyStat label="Approved payable (all claims)" value={money(settledPayable)} />
          <MoneyStat label="Paid out so far" value={money(paidOut)} />
          <MoneyStat label="Still due" value={money(Math.max(settledPayable - paidOut, 0))} />
        </div>
      )}

      <Card title={`Your next actions (${actions.length})`}>
        {actions.length === 0 ? (
          <EmptyState title="All caught up" hint={`As ${userRole}, there is no workflow step waiting on you right now.`} />
        ) : (
          <ul className="divide-y divide-line">
            {actions.map((a) => (
              <li key={a.key}>
                <button onClick={() => onNavigate(a.view)} className="flex w-full items-center gap-3 py-3 text-left transition hover:text-teal-deep">
                  <span className="rounded-lg bg-teal-soft p-2 text-teal-deep">
                    <Icon name={a.icon} size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{a.label}</span>
                    <span className="block truncate text-sm text-ink-soft">{a.detail}</span>
                  </span>
                  <Icon name="arrowRight" size={16} className="shrink-0 text-ink-soft" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Recent policies" right={<button className="btn-ghost !py-1.5 !px-3 text-sm" onClick={() => onNavigate("policies")}>All policies</button>}>
          {policies.length === 0 ? (
            <EmptyState title="No policies yet" hint="Issue a policy from an approved quote to see it here." />
          ) : (
            <ul className="divide-y divide-line">
              {policies.slice(0, 5).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">{p.policy_number}</p>
                    <p className="text-sm text-ink-soft">
                      {p.customer_name} · {p.asset_make} {p.asset_registration} · {money(premiumTotal(p.premium))} / yr
                    </p>
                  </div>
                  <StatusChip status={p.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Claims needing attention" right={<button className="btn-ghost !py-1.5 !px-3 text-sm" onClick={() => onNavigate("claims")}>All claims</button>}>
          {claims.filter((c) => c.status === "registered" || c.status === "pending_approval").length === 0 ? (
            <EmptyState title="Nothing waiting" hint="New claims will appear here once registered." />
          ) : (
            <ul className="divide-y divide-line">
              {claims
                .filter((c) => c.status === "registered" || c.status === "pending_approval")
                .slice(0, 5)
                .map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-semibold">{c.reference}</p>
                      <p className="text-sm text-ink-soft">
                        {c.claimant_name} · claimed {money(c.claimed_amount_cents)} · incident {formatDate(c.incident_date)}
                      </p>
                    </div>
                    <StatusChip status={c.status} />
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Recent activity" right={<button className="btn-ghost !py-1.5 !px-3 text-sm" onClick={() => onNavigate("audit")}>Full audit trail</button>}>
        {activity.length === 0 ? (
          <EmptyState title="No activity yet" hint="Decisions and state changes will appear here as the workflow moves." />
        ) : (
          <ul className="divide-y divide-line">
            {activity.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="rounded-lg bg-teal-soft p-2 text-teal-deep">
                  <Icon name={e.entity_type === "quote" ? "quotes" : e.entity_type === "policy" ? "policies" : "claims"} size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {prettyStatus(e.to_status)} — {e.entity_type} #{e.entity_id}
                  </span>
                  <span className="block truncate text-sm text-ink-soft">
                    {e.actor} · {new Date(e.timestamp).toLocaleString("en-GB")}
                    {e.reason_code ? ` · ${e.reason_code}` : ""}
                    {e.detail ? ` · ${e.detail}` : ""}
                  </span>
                </span>
                <StatusChip status={e.to_status} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="How the workflow works">
        <ol className="grid gap-4 md:grid-cols-4">
          {[
            ["1 · Quote", "A broker rates the risk. The premium is computed deterministically and frozen with a coverage snapshot."],
            ["2 · Underwrite", "An underwriter approves, declines or refers — always with a reason code."],
            ["3 · Issue", "Ops issues the policy. Coverage and premium are never rewritten afterwards."],
            ["4 · Claim", "Intake registers, an assessor values it, an approver decides, payment follows the approved ceiling."],
          ].map(([title, text]) => (
            <li key={title} className="rounded-xl border border-line bg-white p-4">
              <p className="font-semibold">{title}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-ink-soft">
          Signed in as <strong className="text-ink">{userRole}</strong>. Your next possible actions appear on the Quotes, Policies and Claims
          pages — gated by both role and status.
        </p>
      </Card>
    </div>
  );
}

export { QUOTE_REASONS };
