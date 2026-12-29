import { useCallback, useEffect, useState } from "react";
import { productsApi } from "../api";
import type { ProductVersion } from "../types";
import { filterProducts, formatDate, money } from "../types";
import { BreakDown, Card, EmptyState, ErrorBanner, Field, PageHeader, StatusChip } from "../components/ui";
import { Icon } from "../components/icons";
import { useBusy } from "../useBusy";

const DEMO_EXCLUSIONS = ["Flood damage", "Driving under influence", "Commercial use"];

export function ProductsPage({ userRole }: { userRole: string }) {
  const [products, setProducts] = useState<ProductVersion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    version_code: "",
    name: "",
    base_premium_cents: 1_800_000,
    od_limit_cents: 10_000_000,
    tp_limit_cents: 7_500_000,
    deductible_cents: 500_000,
    tax_rate_bps: 1800,
    effective_from: new Date().toISOString().slice(0, 10),
  });
  const [editing, setEditing] = useState<ProductVersion | null>(null);
  const [patch, setPatch] = useState({ deductible_cents: 0, base_premium_cents: 0, od_limit_cents: 0 });
  const [query, setQuery] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const { busy, run } = useBusy();

  const load = useCallback(async () => {
    try {
      setError(null);
      setProducts(await productsApi.list());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load products");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const create = () =>
    run(async () => {
      try {
        setError(null);
        await productsApi.create({ ...form, line: "motor", exclusions: DEMO_EXCLUSIONS });
        setShowForm(false);
        setForm((f) => ({ ...f, version_code: "", name: "" }));
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to create product version");
      }
    });

  const savePatch = (versionCode: string) =>
    run(async () => {
      try {
        setError(null);
        await productsApi.patch(versionCode, patch);
        setEditing(null);
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to update product version");
      }
    });

  const isAdmin = userRole === "admin";
  const filtered = filterProducts(products, { q: query }).filter((p) => !activeOnly || p.active);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Product catalogue"
        title="Versioned motor products"
        lede="Every version is immutable in practice: quotes and policies snapshot coverage and premium at the moment they are created, so editing a version never rewrites history."
        action={
          isAdmin && (
            <button className="btn-primary" onClick={() => setShowForm((s) => !s)}>
              <Icon name="plus" size={16} className="mr-1.5 inline-block" />
              {showForm ? "Close form" : "New version"}
            </button>
          )
        }
      />

      <ErrorBanner message={error} onRetry={() => void load()} />

      {showForm && isAdmin && (
        <Card title="Create product version">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Version code">
              <input className="input" value={form.version_code} onChange={(e) => setForm({ ...form, version_code: e.target.value })} placeholder="MOTOR-COMP-V2" />
            </Field>
            <Field label="Name">
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Motor Comprehensive" />
            </Field>
            <Field label="Effective from">
              <input type="date" className="input" value={form.effective_from} onChange={(e) => setForm({ ...form, effective_from: e.target.value })} />
            </Field>
            <Field label="Base premium ($)">
              <input type="number" className="input" value={form.base_premium_cents / 100} onChange={(e) => setForm({ ...form, base_premium_cents: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="Own-damage limit ($)">
              <input type="number" className="input" value={form.od_limit_cents / 100} onChange={(e) => setForm({ ...form, od_limit_cents: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="Third-party limit ($)">
              <input type="number" className="input" value={form.tp_limit_cents / 100} onChange={(e) => setForm({ ...form, tp_limit_cents: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="Deductible ($)">
              <input type="number" className="input" value={form.deductible_cents / 100} onChange={(e) => setForm({ ...form, deductible_cents: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="Tax rate (bps, 1800 = 18%)">
              <input type="number" className="input" value={form.tax_rate_bps} onChange={(e) => setForm({ ...form, tax_rate_bps: Number(e.target.value) })} />
            </Field>
          </div>
          <button type="submit" className="btn-primary mt-4" disabled={busy || !form.version_code || !form.name}>
            {busy ? "Creating…" : "Create version"}
          </button>
          </form>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-52 flex-1 sm:max-w-xs">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input
            className="input !pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search code, name or exclusion…"
            aria-label="Search products"
          />
        </label>
        <button
          onClick={() => setActiveOnly((v) => !v)}
          aria-pressed={activeOnly}
          className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${activeOnly ? "border-teal bg-teal text-white" : "border-line bg-white text-ink-soft hover:bg-paper hover:text-ink"}`}
        >
          Active only
        </button>
        <p className="text-sm text-ink-soft tabular-nums">
          {filtered.length} of {products.length} shown
        </p>
      </div>

      {products.length === 0 ? (
        <EmptyState title="No product versions" hint="Seed data normally provides MOTOR-COMP-V1 and MOTOR-TP-V1." />
      ) : filtered.length === 0 ? (
        <EmptyState title="No products match" hint="Try a different search or clear the active-only filter." />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {filtered.map((p) => (
            <Card
              key={p.version_code}
              title={p.name}
              right={<span className="flex items-center gap-2"><span className="chip chip-blue">{p.version_code}</span><StatusChip status={p.active ? "active" : "inactive"} /></span>}
            >
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <p className="label !mb-1">Base premium</p>
                  <p className="font-semibold tabular-nums">{money(p.base_premium_cents)}</p>
                </div>
                <div>
                  <p className="label !mb-1">OD limit</p>
                  <p className="font-semibold tabular-nums">{money(p.od_limit_cents)}</p>
                </div>
                <div>
                  <p className="label !mb-1">TP limit</p>
                  <p className="font-semibold tabular-nums">{money(p.tp_limit_cents)}</p>
                </div>
                <div>
                  <p className="label !mb-1">Deductible</p>
                  <p className="font-semibold tabular-nums">{money(p.deductible_cents)}</p>
                </div>
              </div>
              <div className="mt-4">
                <p className="label !mb-1.5">Exclusions</p>
                {p.exclusions.length === 0 ? (
                  <p className="text-sm text-ink-soft">None recorded.</p>
                ) : (
                  <BreakDown lines={p.exclusions} />
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-soft">
                  Tax {p.tax_rate_bps / 100}% · Effective {formatDate(p.effective_from)}
                </p>
                {isAdmin && (
                  <button
                    className="btn-ghost !py-1.5 !px-3 text-sm"
                    onClick={() => {
                      setEditing(p);
                      setPatch({ deductible_cents: p.deductible_cents, base_premium_cents: p.base_premium_cents, od_limit_cents: p.od_limit_cents });
                    }}
                  >
                    Edit terms
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {editing && (
        <Card title={`Edit ${editing.version_code} (future quotes only)`}>
          <p className="mb-4 text-sm text-ink-soft">
            Existing quotes and policies keep the snapshot they were created with. This change only affects new quotes.
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Base premium ($)">
              <input type="number" className="input" value={patch.base_premium_cents / 100} onChange={(e) => setPatch({ ...patch, base_premium_cents: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="OD limit ($)">
              <input type="number" className="input" value={patch.od_limit_cents / 100} onChange={(e) => setPatch({ ...patch, od_limit_cents: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="Deductible ($)">
              <input type="number" className="input" value={patch.deductible_cents / 100} onChange={(e) => setPatch({ ...patch, deductible_cents: Math.round(Number(e.target.value) * 100) })} />
            </Field>
          </div>
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void savePatch(editing.version_code);
            }}
          >
            <div className="flex gap-3">
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
              <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
