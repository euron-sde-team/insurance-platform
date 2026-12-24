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

/** Integer cents -> "$1,234.56". Never formats from floats. */
export function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  const remainder = String(abs % 100).padStart(2, "0");
  return `${sign}$${dollars}.${remainder}`;
}

export function premiumTotal(premium: Partial<Premium> | null | undefined): number {
  return premium?.total_cents ?? 0;
}

export function payableOf(calc: Partial<ClaimCalculation> | null | undefined): number {
  return calc?.net_payable_cents ?? 0;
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
  }
  return false;
}
