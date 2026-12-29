import type { ReactNode } from "react";
import { prettyStatus, statusTone, type Tone } from "../types";
import { Icon, type IconName } from "./icons";

export function Logo({ size = 34, light = false }: { size?: number; light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <defs>
          <linearGradient id="ss-mark" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#10b981" />
            <stop offset="1" stopColor="#0b7c63" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="36" height="36" rx="10" fill="url(#ss-mark)" />
        <path
          d="M12 22.5 18 16l3.5 3.5L28 13"
          fill="none"
          stroke="#fff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M22.5 13.5H28v5.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M12 27h16" stroke="#a7f3d0" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <span className={`font-display text-xl font-semibold tracking-tight ${light ? "text-white" : "text-ink"}`}>ShieldSure</span>
    </span>
  );
}

export function StatusChip({ status }: { status: string }) {
  const tone: Tone = statusTone(status);
  return <span className={`chip chip-${tone}`}>{prettyStatus(status)}</span>;
}

/** Consistent enterprise page heading: eyebrow, title, lede and actions. */
export function PageHeader({
  eyebrow,
  title,
  lede,
  action,
}: {
  eyebrow: string;
  title: string;
  lede?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-teal">{eyebrow}</p>
        <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-ink">{title}</h1>
        {lede && <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink-soft">{lede}</p>}
      </div>
      {action}
    </header>
  );
}

/** Search box + status chips + result count, shared by every list workspace. */
export function FilterBar({
  query,
  onQuery,
  status,
  onStatus,
  statuses,
  count,
  total,
  placeholder,
}: {
  query: string;
  onQuery: (v: string) => void;
  status: string;
  onStatus: (v: string) => void;
  statuses: string[];
  count: number;
  total: number;
  placeholder: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="relative min-w-52 flex-1 sm:max-w-xs">
        <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
        <input
          className="input !pl-9"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={placeholder}
          aria-label="Search"
        />
      </label>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {statuses.map((s) => (
          <button
            key={s}
            onClick={() => onStatus(s)}
            aria-pressed={status === s}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
              status === s ? "border-teal bg-teal text-white" : "border-line bg-white text-ink-soft hover:bg-paper hover:text-ink"
            }`}
          >
            {s === "all" ? "All" : prettyStatus(s)}
          </button>
        ))}
      </div>
      <p className="text-sm text-ink-soft tabular-nums">
        {count} of {total} shown
      </p>
    </div>
  );
}

export function ProgressBar({ paid, total, className = "" }: { paid: number; total: number; className?: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
  return (
    <div className={`h-2 overflow-hidden rounded-full bg-slate-soft ${className}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-teal transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function NextActionTag({ icon, label }: { icon: IconName; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-soft px-2.5 py-1 text-xs font-bold text-amber">
      <Icon name={icon} size={13} />
      {label}
    </span>
  );
}

export function Card({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      {title && (
        <header className="mb-4 flex items-center justify-between gap-3 border-b border-line/70 pb-3.5">
          <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

export function EmptyState({ title, hint, icon = "policies" }: { title: string; hint?: string; icon?: IconName }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line-strong bg-paper/60 px-4 py-10 text-center">
      <span className="mb-3 rounded-xl bg-teal-soft p-2.5 text-teal-deep">
        <Icon name={icon} size={20} />
      </span>
      <p className="font-semibold">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-ink-soft">{hint}</p>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string | null; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f5c6c1] bg-red-soft px-4 py-3 text-sm font-medium text-red"
      role="alert"
    >
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="btn-ghost !py-1.5 !px-3 text-sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function BreakDown({ lines }: { lines: string[] }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {lines.map((line) => (
        <li key={line} className="flex items-start gap-2">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
          <span className="text-ink-soft">{line}</span>
        </li>
      ))}
    </ul>
  );
}

/** Animated placeholder shown while a list is first loading. */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className={`h-5 animate-pulse rounded-full bg-slate-soft ${i % 2 ? "w-3/4" : "w-full"}`} />
      ))}
    </div>
  );
}

export function MoneyStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-white px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
    </div>
  );
}
