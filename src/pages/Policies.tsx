import { useCallback, useEffect, useState } from "react";
import { policiesApi, quotesApi } from "../api";
import type { Policy, Quote } from "../types";
import { downloadCsv, filterPolicies, formatDate, money, premiumTotal, toCsv } from "../types";
import { Card, EmptyState, ErrorBanner, FilterBar, MoneyStat, Skeleton, StatusChip } from "../components/ui";
import { Icon } from "../components/icons";

export function PoliciesPage({ userRole }: { userRole: string }) {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [selected, setSelected] = useState<Policy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError(null);
      const [p, q] = await Promise.all([policiesApi.list(), quotesApi.list()]);
      setPolicies(p);
      setQuotes(q);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load policies");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const issue = async (quoteId: number) => {
    try {
      setError(null);
      const policy = await policiesApi.issue(quoteId);
      setSelected(policy);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to issue policy");
    }
  };

  const renew = async (id: number) => {
    try {
      setError(null);
      const policy = await policiesApi.renew(id);
      setSelected(policy);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to renew policy");
    }
  };

  const canIssue = userRole === "ops" || userRole === "admin";
  const approvedQuotes = quotes.filter((q) => q.status === "approved");
  const filtered = filterPolicies(policies, { status: statusFilter, q: query });
  const detail = selected ?? filtered[0] ?? null;

  const exportCsv = () =>
    downloadCsv(
      "shield-sure-policies.csv",
      toCsv(
        ["id", "policy_number", "customer", "product", "asset", "registration", "start", "end", "premium_cents", "status"],
        filtered.map((p) => [p.id, p.policy_number, p.customer_name, p.product_version_code, p.asset_make, p.asset_registration, p.start_date, p.end_date, premiumTotal(p.premium), p.status]),
      ),
    );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-teal">Issuance &amp; renewals</p>
          <h1 className="font-display text-3xl font-semibold">Policies</h1>
          <p className="mt-1 max-w-2xl text-ink-soft">
            A policy is issued only from an approved quote, and it freezes the quote's coverage and premium snapshot. Renewal
            creates a fresh 365-day term and expires the old policy — nothing is edited in place.
          </p>
        </div>
        <button className="btn-ghost" onClick={exportCsv} disabled={filtered.length === 0}>
          <Icon name="download" size={16} className="mr-1.5 inline-block" /> Export CSV
        </button>
      </header>

      <ErrorBanner message={error} />

      <FilterBar
        query={query}
        onQuery={setQuery}
        status={statusFilter}
        onStatus={setStatusFilter}
        statuses={["all", "active", "expired"]}
        count={filtered.length}
        total={policies.length}
        placeholder="Search policy no., name, registration…"
      />

      {canIssue && approvedQuotes.length > 0 && (
        <Card title="Approved quotes awaiting issuance">
          <ul className="divide-y divide-line">
            {approvedQuotes.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">
                    {q.customer_name} — {money(premiumTotal(q.premium))} / yr
                  </p>
                  <p className="text-sm text-ink-soft">
                    {q.asset_make} {q.asset_registration} · {q.product_version_code} · decided {q.decision_reason_code}
                  </p>
                </div>
                <button className="btn-primary !py-2" onClick={() => void issue(q.id)}><Icon name="plus" size={15} className="mr-1.5 inline-block" /> Issue policy</button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-2">
          {loading ? (
            <Skeleton lines={4} />
          ) : policies.length === 0 ? (
            <EmptyState title="No policies issued" hint={canIssue ? "Approve a quote, then issue it here." : "Policies will appear once issued."} />
          ) : filtered.length === 0 ? (
            <EmptyState title="No policies match" hint="Try a different search or status filter." />
          ) : (
            filtered.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelected(p)}
                className={`card w-full p-4 text-left transition hover:border-teal/60 ${detail?.id === p.id ? "border-teal ring-2 ring-teal/15" : ""}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold">{p.policy_number}</p>
                  <StatusChip status={p.status} />
                </div>
                <p className="mt-1 text-sm text-ink-soft">
                  {p.customer_name} · {p.asset_make} {p.asset_registration}
                </p>
                <p className="mt-1 text-sm text-ink-soft">
                  {formatDate(p.start_date)} → {formatDate(p.end_date)} · {money(premiumTotal(p.premium))}
                </p>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-3">
          {detail ? (
            <Card title={detail.policy_number} right={<StatusChip status={detail.status} />}>
              <div className="grid gap-3 sm:grid-cols-3">
                <MoneyStat label="Premium (total)" value={money(premiumTotal(detail.premium))} />
                <MoneyStat label="OD limit" value={money(detail.coverage_snapshot.od_limit_cents)} />
                <MoneyStat label="Deductible" value={money(detail.coverage_snapshot.deductible_cents)} />
              </div>
              <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <div><dt className="label !mb-1">Customer</dt><dd className="font-medium">{detail.customer_name}</dd></div>
                <div><dt className="label !mb-1">Asset</dt><dd className="font-medium">{detail.asset_make} · {detail.asset_registration}</dd></div>
                <div><dt className="label !mb-1">Product version</dt><dd className="font-medium">{detail.product_version_code}</dd></div>
                <div><dt className="label !mb-1">Term</dt><dd className="font-medium">{formatDate(detail.start_date)} → {formatDate(detail.end_date)}</dd></div>
                <div><dt className="label !mb-1">TP limit</dt><dd className="font-medium tabular-nums">{money(detail.coverage_snapshot.tp_limit_cents)}</dd></div>
                <div><dt className="label !mb-1">Issued from quote</dt><dd className="font-medium">#{detail.quote_id}</dd></div>
              </dl>
              {detail.coverage_snapshot.exclusions.length > 0 && (
                <div className="mt-5">
                  <p className="label">Exclusions at issuance</p>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">
                    {detail.coverage_snapshot.exclusions.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
              {canIssue && detail.status === "active" && (
                <div className="mt-6 border-t border-line pt-5">
                  <button className="btn-primary" onClick={() => void renew(detail.id)}>Renew for another 365 days</button>
                </div>
              )}
            </Card>
          ) : (
            <EmptyState title="Select a policy" hint="Pick a policy to inspect its frozen snapshot." />
          )}
        </div>
      </div>
    </div>
  );
}
