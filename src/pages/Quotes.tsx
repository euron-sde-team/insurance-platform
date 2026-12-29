import { useCallback, useEffect, useState } from "react";
import { productsApi, quotesApi } from "../api";
import type { ProductVersion, Quote } from "../types";
import { canAct, downloadCsv, filterQuotes, money, nextAction, premiumTotal, toCsv } from "../types";
import { BreakDown, Card, EmptyState, ErrorBanner, Field, FilterBar, MoneyStat, NextActionTag, PageHeader, Skeleton, StatusChip } from "../components/ui";
import { Icon } from "../components/icons";
import { useBusy } from "../useBusy";
import { QUOTE_REASONS } from "./Dashboard";

export function QuotesPage({ userRole }: { userRole: string }) {
  const [products, setProducts] = useState<ProductVersion[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Quote | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    product_version_code: "",
    customer_name: "",
    customer_email: "",
    asset_make: "",
    asset_registration: "",
    asset_age_years: 1,
    claims_last_3_years: 0,
  });
  const [decision, setDecision] = useState({ decision: "approved", reason_code: "STANDARD" });
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const { busy, run } = useBusy();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError(null);
      const [p, q] = await Promise.all([productsApi.list(), quotesApi.list()]);
      setProducts(p);
      setQuotes(q);
      setForm((f) => ({ ...f, product_version_code: f.product_version_code || p[0]?.version_code || "" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load quotes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const create = () =>
    run(async () => {
      try {
        setError(null);
        const q = await quotesApi.create(form);
        setShowForm(false);
        setSelected(q);
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to create quote");
      }
    });

  const submit = (id: number) =>
    run(async () => {
      try {
        setError(null);
        const q = await quotesApi.submit(id);
        setSelected(q);
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to submit quote");
      }
    });

  const decide = (id: number) =>
    run(async () => {
      try {
        setError(null);
        const q = await quotesApi.decide(id, decision.decision, decision.reason_code);
        setSelected(q);
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to decide quote");
      }
    });

  const canCreate = userRole === "broker" || userRole === "admin";
  const filtered = filterQuotes(quotes, { status: statusFilter, q: query });

  const exportCsv = () =>
    downloadCsv(
      "shield-sure-quotes.csv",
      toCsv(
        ["id", "customer", "email", "product", "asset", "registration", "premium_cents", "status", "reason_code"],
        filtered.map((q) => [q.id, q.customer_name, q.customer_email, q.product_version_code, q.asset_make, q.asset_registration, premiumTotal(q.premium), q.status, q.decision_reason_code]),
      ),
    );
  const detail = selected ?? filtered[0] ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quoting & underwriting"
        title="Quotes"
        lede="Rating is deterministic: same inputs and product version always produce the same premium, with a written breakdown of every factor."
        action={
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={exportCsv} disabled={filtered.length === 0}>
              <Icon name="download" size={16} className="mr-1.5 inline-block" /> Export CSV
            </button>
            {canCreate && (
              <button className="btn-primary" onClick={() => setShowForm((s) => !s)}>
                <Icon name="plus" size={16} className="mr-1.5 inline-block" />
                {showForm ? "Close form" : "New quote"}
              </button>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} onRetry={() => void load()} />

      {showForm && canCreate && (
        <Card title="New quote">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Product version">
              <select className="input" value={form.product_version_code} onChange={(e) => setForm({ ...form, product_version_code: e.target.value })}>
                {products.map((p) => (
                  <option key={p.version_code} value={p.version_code}>{p.version_code} — {p.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Customer name">
              <input className="input" value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} />
            </Field>
            <Field label="Customer email">
              <input className="input" type="email" value={form.customer_email} onChange={(e) => setForm({ ...form, customer_email: e.target.value })} />
            </Field>
            <Field label="Asset make">
              <input className="input" value={form.asset_make} onChange={(e) => setForm({ ...form, asset_make: e.target.value })} placeholder="Maruti Swift" />
            </Field>
            <Field label="Registration">
              <input className="input" value={form.asset_registration} onChange={(e) => setForm({ ...form, asset_registration: e.target.value })} placeholder="KA-01-AB-1234" />
            </Field>
            <Field label="Asset age (years)">
              <input type="number" min={0} max={40} className="input" value={form.asset_age_years} onChange={(e) => setForm({ ...form, asset_age_years: Number(e.target.value) })} />
            </Field>
            <Field label="Claims in last 3 years">
              <input type="number" min={0} max={10} className="input" value={form.claims_last_3_years} onChange={(e) => setForm({ ...form, claims_last_3_years: Number(e.target.value) })} />
            </Field>
          </div>
          <button type="submit" className="btn-primary mt-4" disabled={busy || !form.product_version_code || !form.customer_name}>
            {busy ? "Calculating…" : "Calculate premium"}
          </button>
          </form>
        </Card>
      )}

      <FilterBar
        query={query}
        onQuery={setQuery}
        status={statusFilter}
        onStatus={setStatusFilter}
        statuses={["all", "draft", "submitted", "approved", "declined", "referred"]}
        count={filtered.length}
        total={quotes.length}
        placeholder="Search name, registration, product…"
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-2">
          {loading ? (
            <Skeleton lines={5} />
          ) : quotes.length === 0 ? (
            <EmptyState title="No quotes yet" hint="Create a quote to see the rating breakdown." />
          ) : filtered.length === 0 ? (
            <EmptyState title="No quotes match" hint="Try a different search or status filter." />
          ) : (
            filtered.map((q) => (
              <button
                key={q.id}
                onClick={() => setSelected(q)}
                className={`card w-full p-4 text-left transition hover:border-teal/60 ${detail?.id === q.id ? "border-teal ring-2 ring-teal/15" : ""}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold">
                    {q.customer_name} · {money(premiumTotal(q.premium))}
                  </p>
                  <StatusChip status={q.status} />
                </div>
                <p className="mt-1 text-sm text-ink-soft">
                  {q.asset_make} {q.asset_registration} · {q.product_version_code} · age {q.asset_age_years}y · {q.claims_last_3_years} prior claim(s)
                </p>
                {q.decision_reason_code && <p className="mt-1 text-xs font-semibold text-ink-soft">Decision: {q.decision_reason_code}</p>}
                {nextAction(userRole, "quote", q.status) && (
                  <p className="mt-2">
                    <NextActionTag icon="quotes" label={nextAction(userRole, "quote", q.status)!} />
                  </p>
                )}
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-3">
          {detail ? (
            <Card
              title={`Quote #${detail.id} — ${detail.customer_name}`}
              right={<StatusChip status={detail.status} />}
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <MoneyStat label="Base premium" value={money(detail.premium.base_cents)} />
                <MoneyStat label="Gross premium" value={money(detail.premium.gross_cents)} />
                <MoneyStat label="Total (incl. tax)" value={money(premiumTotal(detail.premium))} />
              </div>

              <div className="mt-5 grid gap-5 md:grid-cols-2">
                <div>
                  <p className="label">Rating breakdown</p>
                  <BreakDown lines={detail.premium.breakdown} />
                </div>
                <div>
                  <p className="label">Coverage snapshot ({detail.coverage_snapshot.product_version_code})</p>
                  <dl className="space-y-1.5 text-sm">
                    <div className="flex justify-between"><dt className="text-ink-soft">OD limit</dt><dd className="font-semibold tabular-nums">{money(detail.coverage_snapshot.od_limit_cents)}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink-soft">TP limit</dt><dd className="font-semibold tabular-nums">{money(detail.coverage_snapshot.tp_limit_cents)}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink-soft">Deductible</dt><dd className="font-semibold tabular-nums">{money(detail.coverage_snapshot.deductible_cents)}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink-soft">Tax</dt><dd className="font-semibold tabular-nums">{detail.coverage_snapshot.tax_rate_bps / 100}%</dd></div>
                  </dl>
                </div>
              </div>

              <div className="mt-6 space-y-3 border-t border-line pt-5">
                {canAct(userRole, "quote", detail.status, "submit") && (
                  <button className="btn-primary" disabled={busy} onClick={() => void submit(detail.id)}>{busy ? "Submitting…" : "Submit for underwriting"}</button>
                )}
                {canAct(userRole, "quote", detail.status, "decide") && (
                  <div className="flex flex-wrap items-end gap-3">
                    <Field label="Decision">
                      <select className="input !w-auto" value={decision.decision} onChange={(e) => setDecision({ decision: e.target.value, reason_code: QUOTE_REASONS[e.target.value][0] })}>
                        <option value="approved">Approve</option>
                        <option value="declined">Decline</option>
                        <option value="referred">Refer</option>
                      </select>
                    </Field>
                    <Field label="Reason code">
                      <select className="input !w-auto" value={decision.reason_code} onChange={(e) => setDecision({ ...decision, reason_code: e.target.value })}>
                        {QUOTE_REASONS[decision.decision].map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </Field>
                    <button className="btn-primary" disabled={busy} onClick={() => void decide(detail.id)}>{busy ? "Recording…" : "Record decision"}</button>
                  </div>
                )}
                {!canAct(userRole, "quote", detail.status, "submit") && !canAct(userRole, "quote", detail.status, "decide") && (
                  <p className="text-sm text-ink-soft">
                    As <strong>{userRole}</strong>, there is no action available on a {detail.status} quote right now.
                  </p>
                )}
              </div>
            </Card>
          ) : (
            <EmptyState title="Select a quote" hint="Pick a quote from the list to inspect its rating." />
          )}
        </div>
      </div>
    </div>
  );
}
