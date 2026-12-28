export type Role = "admin" | "underwriter" | "broker" | "ops" | "intake" | "assessor" | "approver" | "auditor";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role | string;
}

export interface ProductVersion {
  id: number;
  version_code: string;
  name: string;
  line: string;
  base_premium_cents: number;
  od_limit_cents: number;
  tp_limit_cents: number;
  deductible_cents: number;
  tax_rate_bps: number;
  exclusions: string[];
  effective_from: string;
  active: boolean;
}

export interface Premium {
  base_cents: number;
  age_factor: number;
  claims_factor: number;
  gross_cents: number;
  tax_cents: number;
  total_cents: number;
  breakdown: string[];
}

export interface Coverage {
  product_version_code: string;
  od_limit_cents: number;
  tp_limit_cents: number;
  deductible_cents: number;
  exclusions: string[];
  tax_rate_bps: number;
}

export interface Quote {
  id: number;
  product_version_id: number;
  product_version_code: string;
  customer_name: string;
  customer_email: string;
  asset_make: string;
  asset_registration: string;
  asset_age_years: number;
  claims_last_3_years: number;
  premium: Premium;
  coverage_snapshot: Coverage;
  status: string;
  decision_reason_code: string;
  created_by: number;
  created_at: string;
}

export interface Policy {
  id: number;
  policy_number: string;
  quote_id: number;
  product_version_code: string;
  customer_name: string;
  asset_make: string;
  asset_registration: string;
  start_date: string;
  end_date: string;
  coverage_snapshot: Coverage;
  premium: Premium;
  status: string;
  created_at: string;
}

export interface ClaimCalculation {
  assessed_cents: number;
  eligible_cents: number;
  od_limit_cents: number;
  deductible_cents: number;
  net_payable_cents: number;
  breakdown: string[];
}

export interface Claim {
  id: number;
  reference: string;
  policy_id: number;
  incident_date: string;
  incident_location: string;
  description: string;
  claimant_name: string;
  claimed_amount_cents: number;
  assessed_amount_cents: number;
  recommendation: string;
  reason_code: string;
  status: string;
  flags: string[];
  calculation: ClaimCalculation;
  assessed_by: number | null;
  approved_by: number | null;
  paid_cents: number;
  created_at: string;
}

export interface HistoryEvent {
  id: number;
  from_status: string;
  to_status: string;
  actor: number;
  reason_code: string;
  detail: string;
  timestamp: string;
}

export interface Dashboard {
  quotes_draft: number;
  quotes_submitted: number;
  policies_active: number;
  claims_registered: number;
  claims_pending_approval: number;
  claims_approved_unpaid: number;
  claims_settled: number;
}

export interface AuditEvent {
  id: number;
  entity_type: string;
  entity_id: number;
  from_status: string;
  to_status: string;
  actor: string;
  reason_code: string;
  detail: string;
  timestamp: string;
}

/** Escape one CSV cell: quote it when it contains a comma, quote, or newline. */
export function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function downloadCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Integer cents -> "$1,234.56". Never formats from floats. */
export function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  const remainder = String(abs % 100).padStart(2, "0");
  return `${sign}$${dollars}.${remainder}`;
}

export function premiumTotal(premium: Partial<Premium> | null | undefined): number {
  return premium ? premium.total_cents ?? 0 : 0;
}

export function payableOf(calc: Partial<ClaimCalculation> | null | undefined): number {
  return calc ? calc.net_payable_cents ?? 0 : 0;
}

/** "2026-01-05" -> "5 Jan 2026". Empty/invalid input passes through as "". */
export function formatDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function prettyStatus(status: string): string {
  const words = status.replace(/_/g, " ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

/** The next workflow verb for a role on an entity in a given status, or null. */
export function nextAction(role: string, entity: "quote" | "policy" | "claim", status: string): string | null {
  if (entity === "quote") {
    if (canAct(role, "quote", status, "submit")) return "Submit for underwriting";
    if (canAct(role, "quote", status, "decide")) return "Record decision";
    return null;
  }
  if (entity === "policy" && status === "approved") {
    return role === "ops" || role === "admin" ? "Issue policy" : null;
  }
  if (entity === "claim") {
    if (canAct(role, "claim", status, "assess")) return "Assess claim";
    if (canAct(role, "claim", status, "approve")) return "Approve settlement";
    if (canAct(role, "claim", status, "pay")) return "Record payment";
  }
  return null;
}

export interface ListFilter {
  status: string;
  q: string;
}

const matches = (fields: string[], q: string): boolean => {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((f) => f.toLowerCase().includes(needle));
};

export function filterQuotes(items: Quote[], { status, q }: ListFilter): Quote[] {
  return items.filter(
    (x) => (status === "all" || x.status === status) && matches([x.customer_name, x.asset_registration, x.product_version_code, x.asset_make], q),
  );
}

export function filterPolicies(items: Policy[], { status, q }: ListFilter): Policy[] {
  return items.filter(
    (x) => (status === "all" || x.status === status) && matches([x.policy_number, x.customer_name, x.asset_registration, x.asset_make], q),
  );
}

export function filterClaims(items: Claim[], { status, q }: ListFilter): Claim[] {
  return items.filter(
    (x) => (status === "all" || x.status === status) && matches([x.reference, x.claimant_name, x.incident_location, x.description], q),
  );
}

export function filterProducts(items: ProductVersion[], { q }: Pick<ListFilter, "q">): ProductVersion[] {
  return items.filter((x) => matches([x.version_code, x.name, ...x.exclusions], q));
}

/** Newest first (highest id), without mutating the input. */
export function byNewest<T extends { id: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.id - a.id);
}

export type Tone = "green" | "amber" | "red" | "slate" | "blue";

export function statusTone(status: string): Tone {
  switch (status) {
    case "active":
    case "approved":
    case "settled":
      return "green";
    case "submitted":
    case "pending_approval":
      return "amber";
    case "rejected":
    case "declined":
      return "red";
    case "draft":
    case "registered":
    case "expired":
      return "slate";
    default:
      return "blue";
  }
}

/** Client-side mirror of the server's workflow gates, used to show/hide actions. */
export function canAct(role: string, entity: "quote" | "policy" | "claim", status: string, action: string): boolean {
  const r = role === "admin" ? role : role;
  if (entity === "quote") {
    if (action === "submit") return (r === "broker" || r === "admin") && status === "draft";
    if (action === "decide") return (r === "underwriter" || r === "admin") && status === "submitted";
    return false;
  }
  if (entity === "policy" && action === "issue") {
    return (r === "ops" || r === "admin") && status === "approved";
  }
  if (entity === "claim") {
    if (action === "assess") return (r === "assessor" || r === "admin") && status === "registered";
    if (action === "approve") return (r === "approver" || r === "admin") && status === "pending_approval";
    if (action === "pay") return (r === "approver" || r === "admin") && (status === "approved" || status === "settled");
    return false;
  }
  return false;
}
