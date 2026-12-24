import { useCallback, useEffect, useState } from "react";
import { claimsApi, dashboardApi, policiesApi } from "../api";
import type { Claim, Dashboard, Policy } from "../types";
import { money, premiumTotal } from "../types";
import { Card, EmptyState, ErrorBanner, StatusChip } from "../components/ui";

export type View = "dashboard" | "products" | "quotes" | "policies" | "claims";

const QUOTE_REASONS: Record<string, string[]> = {
  approved: ["STANDARD", "LOW_RISK", "ACCEPTABLE"],
  declined: ["HIGH_RISK", "UNINSURABLE", "DOCUMENTS_MISSING", "EXCLUSION"],
  referred: ["NEEDS_SPECIALIST", "HIGH_VALUE", "INCONSISTENT_ANSWERS"],
};

export function DashboardPage({ userRole, onNavigate }: { userRole: string; onNavigate: (v: View) => void }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const [d, p, c] = await Promise.all([dashboardApi.get(), policiesApi.list(), claimsApi.list()]);
      setData(d);
      setPolicies(p);
      setClaims(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const stats = data
    ? [
        { label: "Active policies", value: data.policies_active, view: "policies" as View },
        { label: "Quotes submitted", value: data.quotes_submitted, view: "quotes" as View },
        { label: "Claims awaiting assessment", value: data.claims_registered, view: "claims" as View },
        { label: "Claims pending approval", value: data.claims_pending_approval, view: "claims" as View },
        { label: "Approved, unpaid", value: data.claims_approved_unpaid, view: "claims" as View },
        { label: "Claims settled", value: data.claims_settled, view: "claims" as View },
      ]
    : [];

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-teal">Operations overview</p>
        <h1 className="font-display text-3xl font-semibold">Good day. Here is where things stand.</h1>
        <p className="mt-1 max-w-2xl text-ink-soft">
          Every quote, policy and claim moves through a checked workflow. What you can do next depends on your role — the
          server enforces it, this page just makes it obvious.
        </p>
      </header>

      <ErrorBanner message={error} />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => (
          <button
            key={s.label}
            onClick={() => onNavigate(s.view)}
            className="card p-5 text-left transition hover:border-teal/60 hover:shadow-md"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{s.label}</p>
            <p className="mt-2 font-display text-4xl font-semibold tabular-nums">{s.value}</p>
            <p className="mt-2 text-sm font-semibold text-teal">Open {s.view} →</p>
          </button>
        ))}
      </section>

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
                        {c.claimant_name} · claimed {money(c.claimed_amount_cents)} · incident {c.incident_date}
                      </p>
                    </div>
                    <StatusChip status={c.status} />
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </div>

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
