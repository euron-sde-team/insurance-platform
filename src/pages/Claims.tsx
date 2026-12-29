import { useCallback, useEffect, useRef, useState } from "react";
import { claimsApi, policiesApi } from "../api";
import type { Claim, HistoryEvent, Policy } from "../types";
import { canAct, downloadCsv, filterClaims, formatDate, money, nextAction, payableOf, toCsv } from "../types";
import { BreakDown, Card, EmptyState, ErrorBanner, Field, FilterBar, MoneyStat, NextActionTag, PageHeader, ProgressBar, Skeleton, StatusChip } from "../components/ui";
import { Icon } from "../components/icons";
import { useBusy } from "../useBusy";

const ASSESS_REASONS: Record<string, string[]> = {
  approve: ["STANDARD", "LOW_RISK", "VERIFIED", "COVERED"],
  partial: ["PARTIAL_DAMAGE", "LIMIT_APPLIED", "EXCESS"],
  reject: ["NOT_COVERED", "EXCLUSION", "OUTSIDE_TERM", "INSUFFICIENT_EVIDENCE", "FRAUD_SUSPECTED"],
};

export function ClaimsPage({ userRole }: { userRole: string }) {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [selected, setSelected] = useState<Claim | null>(null);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    policy_id: 0,
    incident_date: new Date().toISOString().slice(0, 10),
    incident_location: "",
    description: "",
    claimant_name: "",
    claimed_amount_cents: 0,
  });
  const [assess, setAssess] = useState({ assessed_amount_cents: 0, recommendation: "approve", reason_code: "COVERED" });
  const [payment, setPayment] = useState({ amount_cents: 0, reference: "" });
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailBusy, setDetailBusy] = useState(false);
  const { busy, run } = useBusy();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError(null);
      const [c, p] = await Promise.all([claimsApi.list(), policiesApi.list()]);
      setClaims(c);
      setPolicies(p);
      setForm((f) => ({ ...f, policy_id: f.policy_id || p[0]?.id || 0 }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load claims");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: number) => {
    setDetailBusy(true);
    try {
      const [claim, events] = await Promise.all([claimsApi.get(id), claimsApi.history(id)]);
      setSelected(claim);
      setHistory(events);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load claim");
    } finally {
      setDetailBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Auto-open the first claim so the detail pane is never a dead end on arrival.
  // Mutations call loadDetail themselves, so this only fires on first arrival.
  const openedRef = useRef(false);
  useEffect(() => {
    if (!openedRef.current && claims.length > 0) {
      openedRef.current = true;
      void loadDetail(claims[0].id);
    }
  }, [claims, loadDetail]);

  const create = () =>
    run(async () => {
      try {
        setError(null);
        const claim = await claimsApi.create(form);
        setShowForm(false);
        await load();
        await loadDetail(claim.id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to register claim");
      }
    });

  const doAssess = (id: number) =>
    run(async () => {
      try {
        setError(null);
        await claimsApi.assess(id, assess.assessed_amount_cents, assess.recommendation, assess.reason_code);
        await load();
        await loadDetail(id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to assess claim");
      }
    });

  const doApprove = (id: number) =>
    run(async () => {
      try {
        setError(null);
        await claimsApi.approve(id);
        await load();
        await loadDetail(id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to approve claim");
      }
    });

  const doPay = (id: number) =>
    run(async () => {
      try {
        setError(null);
        await claimsApi.pay(id, payment.amount_cents, payment.reference);
        setPayment({ amount_cents: 0, reference: "" });
        await load();
        await loadDetail(id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to record payment");
      }
    });

  const canRegister = userRole === "intake" || userRole === "broker" || userRole === "admin";
  const filtered = filterClaims(claims, { status: statusFilter, q: query });
  const detail = selected ?? null;

  const exportCsv = () =>
    downloadCsv(
      "shield-sure-claims.csv",
      toCsv(
        ["id", "reference", "policy_id", "claimant", "incident_date", "location", "claimed_cents", "payable_cents", "paid_cents", "status"],
        filtered.map((c) => [c.id, c.reference, c.policy_id, c.claimant_name, c.incident_date, c.incident_location, c.claimed_amount_cents, payableOf(c.calculation), c.paid_cents, c.status]),
      ),
    );
  const remaining = detail ? Math.max(payableOf(detail.calculation) - detail.paid_cents, 0) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Claims handling"
        title="Claims workspace"
        lede="Registration checks the incident date against the policy term. Assessment applies the OD limit, then the deductible, and shows its working. Approval is separated from assessment, and payment can never exceed the approved payable."
        action={
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={exportCsv} disabled={filtered.length === 0}>
              <Icon name="download" size={16} className="mr-1.5 inline-block" /> Export CSV
            </button>
            {canRegister && (
              <button className="btn-primary" onClick={() => setShowForm((s) => !s)}>
                <Icon name="plus" size={16} className="mr-1.5 inline-block" />
                {showForm ? "Close form" : "Register claim"}
              </button>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} onRetry={() => void load()} />

      <FilterBar
        query={query}
        onQuery={setQuery}
        status={statusFilter}
        onStatus={setStatusFilter}
        statuses={["all", "registered", "pending_approval", "approved", "rejected", "paid", "partially_paid"]}
        count={filtered.length}
        total={claims.length}
        placeholder="Search reference, claimant, location…"
      />

      {showForm && canRegister && (
        <Card title="Register a claim">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Policy">
              <select className="input" value={form.policy_id} onChange={(e) => setForm({ ...form, policy_id: Number(e.target.value) })}>
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>{p.policy_number} — {p.customer_name} ({p.start_date} → {p.end_date})</option>
                ))}
              </select>
            </Field>
            <Field label="Incident date">
              <input type="date" className="input" value={form.incident_date} onChange={(e) => setForm({ ...form, incident_date: e.target.value })} />
            </Field>
            <Field label="Incident location">
              <input className="input" value={form.incident_location} onChange={(e) => setForm({ ...form, incident_location: e.target.value })} />
            </Field>
            <Field label="Claimant name">
              <input className="input" value={form.claimant_name} onChange={(e) => setForm({ ...form, claimant_name: e.target.value })} />
            </Field>
            <Field label="Claimed amount ($)">
              <input type="number" className="input" value={form.claimed_amount_cents / 100} onChange={(e) => setForm({ ...form, claimed_amount_cents: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="Description">
              <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="At least 10 characters" />
            </Field>
          </div>
          <button type="submit" className="btn-primary mt-4" disabled={busy || !form.policy_id || form.description.length < 10 || form.claimed_amount_cents <= 0}>
            {busy ? "Registering…" : "Register claim"}
          </button>
          </form>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-2">
          {loading ? (
            <Skeleton lines={4} />
          ) : claims.length === 0 ? (
            <EmptyState title="No claims yet" hint="Register a claim against an active policy." />
          ) : filtered.length === 0 ? (
            <EmptyState title="No claims match" hint="Try a different search or status filter." />
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                disabled={detailBusy}
              onClick={() => void loadDetail(c.id)}
                className={`card w-full p-4 text-left transition hover:border-teal/60 disabled:opacity-60 ${detail?.id === c.id ? "border-teal ring-2 ring-teal/15" : ""}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold">{c.reference}</p>
                  <StatusChip status={c.status} />
                </div>
                <p className="mt-1 text-sm text-ink-soft">
                  {c.claimant_name} · claimed {money(c.claimed_amount_cents)} · incident {formatDate(c.incident_date)}
                </p>
                {c.flags.length > 0 && (
                  <p className="mt-1 text-xs font-semibold text-amber">Flagged: {c.flags.join(", ")}</p>
                )}
                {nextAction(userRole, "claim", c.status) && (
                  <p className="mt-2">
                    <NextActionTag icon="claims" label={nextAction(userRole, "claim", c.status)!} />
                  </p>
                )}
              </button>
            ))
          )}
        </div>

        <div className="space-y-6 lg:col-span-3">
          {detail ? (
            <>
              <Card title={`${detail.reference} — ${detail.claimant_name}`} right={<StatusChip status={detail.status} />}>
                <div className="grid gap-3 sm:grid-cols-3">
                  <MoneyStat label="Claimed" value={money(detail.claimed_amount_cents)} />
                  <MoneyStat label="Assessed" value={money(detail.assessed_amount_cents)} />
                  <MoneyStat label="Net payable" value={money(payableOf(detail.calculation))} />
                </div>
                <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                  <div><dt className="label !mb-1">Policy</dt><dd className="font-medium">#{detail.policy_id}</dd></div>
                  <div><dt className="label !mb-1">Incident</dt><dd className="font-medium">{formatDate(detail.incident_date)} · {detail.incident_location}</dd></div>
                  <div className="sm:col-span-2"><dt className="label !mb-1">Description</dt><dd className="font-medium">{detail.description}</dd></div>
                  {detail.recommendation && (
                    <div><dt className="label !mb-1">Recommendation</dt><dd className="font-medium">{detail.recommendation} · {detail.reason_code}</dd></div>
                  )}
                  <div><dt className="label !mb-1">Paid so far</dt><dd className="font-medium tabular-nums">{money(detail.paid_cents)} of {money(payableOf(detail.calculation))}</dd></div>
                  {payableOf(detail.calculation) > 0 && (
                    <div className="sm:col-span-2">
                      <ProgressBar paid={detail.paid_cents} total={payableOf(detail.calculation)} />
                      <p className="mt-1 text-xs text-ink-soft tabular-nums">
                        {detail.paid_cents >= payableOf(detail.calculation) ? "Fully paid" : `${money(payableOf(detail.calculation) - detail.paid_cents)} still due`}
                      </p>
                    </div>
                  )}
                </dl>
                {detail.calculation && detail.calculation.breakdown?.length > 0 && (
                  <div className="mt-5">
                    <p className="label">Settlement calculation</p>
                    <BreakDown lines={detail.calculation.breakdown} />
                  </div>
                )}

                <div className="mt-6 space-y-5 border-t border-line pt-5">
                  {canAct(userRole, "claim", detail.status, "assess") && (
                    <div>
                      <p className="font-semibold">Assess this claim</p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <Field label="Assessed amount ($)">
                          <input type="number" className="input" value={assess.assessed_amount_cents / 100} onChange={(e) => setAssess({ ...assess, assessed_amount_cents: Math.round(Number(e.target.value) * 100) })} />
                        </Field>
                        <Field label="Recommendation">
                          <select className="input" value={assess.recommendation} onChange={(e) => setAssess({ recommendation: e.target.value, assessed_amount_cents: assess.assessed_amount_cents, reason_code: ASSESS_REASONS[e.target.value][0] })}>
                            <option value="approve">Approve</option>
                            <option value="partial">Partial</option>
                            <option value="reject">Reject</option>
                          </select>
                        </Field>
                        <Field label="Reason code">
                          <select className="input" value={assess.reason_code} onChange={(e) => setAssess({ ...assess, reason_code: e.target.value })}>
                            {ASSESS_REASONS[assess.recommendation].map((r) => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </select>
                        </Field>
                      </div>
                      <button className="btn-primary mt-3" disabled={busy} onClick={() => void doAssess(detail.id)}>{busy ? "Assessing…" : "Record assessment"}</button>
                    </div>
                  )}

                  {canAct(userRole, "claim", detail.status, "approve") && (
                    <div>
                      <p className="font-semibold">Approve settlement of {money(payableOf(detail.calculation))}</p>
                      <p className="mt-1 text-sm text-ink-soft">
                        Approval is checked against your delegated limit, and the assessor cannot approve their own recommendation.
                      </p>
                      <button className="btn-primary mt-3" disabled={busy} onClick={() => void doApprove(detail.id)}>{busy ? "Approving…" : "Approve"}</button>
                    </div>
                  )}

                  {canAct(userRole, "claim", detail.status, "pay") && (
                    <div>
                      <p className="font-semibold">Record payment — {money(remaining)} still due</p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <Field label="Amount ($)">
                          <input type="number" className="input" value={payment.amount_cents / 100} onChange={(e) => setPayment({ ...payment, amount_cents: Math.round(Number(e.target.value) * 100) })} />
                        </Field>
                        <Field label="Payment reference">
                          <input className="input" value={payment.reference} onChange={(e) => setPayment({ ...payment, reference: e.target.value })} placeholder="PAY-2026-001" />
                        </Field>
                      </div>
                      <button className="btn-primary mt-3" disabled={busy || !payment.reference || payment.amount_cents <= 0} onClick={() => void doPay(detail.id)}>
                        {busy ? "Recording…" : "Record payment"}
                      </button>
                    </div>
                  )}

                  {!canAct(userRole, "claim", detail.status, "assess") &&
                    !canAct(userRole, "claim", detail.status, "approve") &&
                    !canAct(userRole, "claim", detail.status, "pay") && (
                      <p className="text-sm text-ink-soft">
                        As <strong>{userRole}</strong>, there is no action available on a {detail.status} claim.
                      </p>
                    )}
                </div>
              </Card>

              <Card title="Audit history">
                {history.length === 0 ? (
                  <EmptyState title="No history yet" hint="State changes will be recorded here." />
                ) : (
                  <ol className="relative space-y-4 border-l border-line pl-5">
                    {history.map((event) => (
                      <li key={event.id} className="relative">
                        <span className="absolute -left-[1.45rem] top-1 h-2.5 w-2.5 rounded-full border-2 border-teal bg-cream" />
                        <p className="font-semibold">
                          {event.from_status ? `${event.from_status} → ` : ""}
                          {event.to_status}
                          {event.reason_code && <span className="ml-2 text-xs font-semibold text-ink-soft">{event.reason_code}</span>}
                        </p>
                        <p className="text-sm text-ink-soft">
                          Actor #{event.actor} · {new Date(event.timestamp).toLocaleString()}
                          {event.detail && ` · ${event.detail}`}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </Card>
            </>
          ) : (
            <EmptyState title="Select a claim" hint="Pick a claim from the list to work on it." />
          )}
        </div>
      </div>
    </div>
  );
}
