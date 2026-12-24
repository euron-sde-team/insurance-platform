import type { ReactNode } from "react";
import { statusTone, type Tone } from "../types";

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <rect x="2" y="2" width="36" height="36" rx="10" fill="#0e7c6b" />
        <path
          d="M12 22.5 18 16l3.5 3.5L28 13"
          fill="none"
          stroke="#fff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M22.5 13.5H28v5.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M12 27h16" stroke="#7fd6c4" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <span className="font-display text-xl font-semibold tracking-tight">ShieldSure</span>
    </span>
  );
}

export function StatusChip({ status }: { status: string }) {
  const tone: Tone = statusTone(status);
  return <span className={`chip chip-${tone}`}>{status.replace(/_/g, " ")}</span>;
}

export function Card({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card p-5">
      {title && (
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">{title}</h2>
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

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-white/60 px-4 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {hint && <p className="mt-1 text-sm text-ink-soft">{hint}</p>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="rounded-xl border border-[#f5c6c1] bg-red-soft px-4 py-3 text-sm font-medium text-red" role="alert">
      {message}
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

export function MoneyStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-white px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
    </div>
  );
}
