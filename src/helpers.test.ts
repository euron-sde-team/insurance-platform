import { describe, expect, it } from "vitest";
import {
  byNewest,
  csvCell,
  filterClaims,
  filterPolicies,
  filterProducts,
  filterQuotes,
  formatDate,
  nextAction,
  prettyStatus,
  toCsv,
} from "./types";
import type { Claim, Policy, ProductVersion, Quote } from "./types";

const quote = (over: Partial<Quote> = {}): Quote => ({
  id: 1,
  product_version_id: 1,
  product_version_code: "MOTOR-COMP-V1",
  customer_name: "Meera Nair",
  customer_email: "meera@example.test",
  asset_make: "Maruti Swift",
  asset_registration: "KA01AB1234",
  asset_age_years: 1,
  claims_last_3_years: 0,
  premium: { base_cents: 1, age_factor: 1, claims_factor: 1, gross_cents: 1, tax_cents: 1, total_cents: 1, breakdown: [] },
  coverage_snapshot: { product_version_code: "MOTOR-COMP-V1", od_limit_cents: 1, tp_limit_cents: 1, deductible_cents: 1, exclusions: [], tax_rate_bps: 1800 },
  status: "draft",
  decision_reason_code: "",
  created_by: 1,
  created_at: "2026-01-01T00:00:00",
  ...over,
});

const policy = (over: Partial<Policy> = {}): Policy => ({
  id: 1,
  policy_number: "MP-000001",
  quote_id: 1,
  product_version_code: "MOTOR-COMP-V1",
  customer_name: "Meera Nair",
  asset_make: "Maruti Swift",
  asset_registration: "KA01AB1234",
  start_date: "2026-01-01",
  end_date: "2027-01-01",
  coverage_snapshot: { product_version_code: "MOTOR-COMP-V1", od_limit_cents: 1, tp_limit_cents: 1, deductible_cents: 1, exclusions: [], tax_rate_bps: 1800 },
  premium: { base_cents: 1, age_factor: 1, claims_factor: 1, gross_cents: 1, tax_cents: 1, total_cents: 1, breakdown: [] },
  status: "active",
  created_at: "2026-01-01T00:00:00",
  ...over,
});

const claim = (over: Partial<Claim> = {}): Claim => ({
  id: 1,
  reference: "CLM-0001",
  policy_id: 1,
  incident_date: "2026-02-01",
  incident_location: "MG Road, Bengaluru",
  description: "Rear-end collision.",
  claimant_name: "Meera Nair",
  claimed_amount_cents: 1,
  assessed_amount_cents: 0,
  recommendation: "",
  reason_code: "",
  status: "registered",
  flags: [],
  calculation: { assessed_cents: 0, eligible_cents: 0, od_limit_cents: 0, deductible_cents: 0, net_payable_cents: 0, breakdown: [] },
  assessed_by: null,
  approved_by: null,
  paid_cents: 0,
  created_at: "2026-02-01T00:00:00",
  ...over,
});

const product = (over: Partial<ProductVersion> = {}): ProductVersion => ({
  id: 1,
  version_code: "MOTOR-COMP-V1",
  name: "Motor Comprehensive",
  line: "motor",
  base_premium_cents: 1,
  od_limit_cents: 1,
  tp_limit_cents: 1,
  deductible_cents: 1,
  tax_rate_bps: 1800,
  exclusions: [],
  effective_from: "2026-01-01",
  active: true,
  ...over,
});

describe("formatDate / prettyStatus", () => {
  it("formats ISO dates human-readably and handles empty input", () => {
    expect(formatDate("2026-01-05")).toBe("5 Jan 2026");
    expect(formatDate("")).toBe("");
  });

  it("pretty-prints lifecycle statuses", () => {
    expect(prettyStatus("pending_approval")).toBe("Pending approval");
    expect(prettyStatus("active")).toBe("Active");
    expect(prettyStatus("")).toBe("");
  });
});

describe("nextAction", () => {
  it("returns the workflow verb for the role and status", () => {
    expect(nextAction("broker", "quote", "draft")).toBe("Submit for underwriting");
    expect(nextAction("underwriter", "quote", "submitted")).toBe("Record decision");
    expect(nextAction("ops", "policy", "approved")).toBe("Issue policy");
    expect(nextAction("assessor", "claim", "registered")).toBe("Assess claim");
    expect(nextAction("approver", "claim", "pending_approval")).toBe("Approve settlement");
    expect(nextAction("approver", "claim", "approved")).toBe("Record payment");
  });

  it("returns null when there is nothing to do", () => {
    expect(nextAction("assessor", "quote", "draft")).toBeNull();
    expect(nextAction("broker", "quote", "approved")).toBeNull();
    expect(nextAction("auditor", "claim", "registered")).toBeNull();
    expect(nextAction("broker", "claim", "approved")).toBeNull();
  });
});

describe("filterQuotes", () => {
  const items = [
    quote({ id: 1, status: "draft", customer_name: "Meera Nair", asset_registration: "KA01AB1234" }),
    quote({ id: 2, status: "submitted", customer_name: "Ravi Kumar", product_version_code: "MOTOR-TP-V1", asset_registration: "DL8SAX2041" }),
    quote({ id: 3, status: "draft", customer_name: "Asha Verma", asset_registration: "KA09CD7788" }),
  ];

  it("returns everything for empty filters", () => {
    expect(filterQuotes(items, { status: "all", q: "" })).toHaveLength(3);
    expect(filterQuotes(items, { status: "all", q: "   " })).toHaveLength(3);
  });

  it("filters by status and case-insensitive text", () => {
    expect(filterQuotes(items, { status: "draft", q: "" }).map((q) => q.id)).toEqual([1, 3]);
    expect(filterQuotes(items, { status: "all", q: "ka01" }).map((q) => q.id)).toEqual([1]);
    expect(filterQuotes(items, { status: "all", q: "MOTOR-TP" }).map((q) => q.id)).toEqual([2]);
    expect(filterQuotes(items, { status: "draft", q: "kumar" })).toHaveLength(0);
    expect(filterQuotes(items, { status: "all", q: "nobody" })).toHaveLength(0);
  });
});

describe("filterPolicies / filterClaims / filterProducts", () => {
  it("filters policies by status and text", () => {
    const items = [policy({ id: 1 }), policy({ id: 2, policy_number: "MP-000002", status: "expired", customer_name: "Ravi Kumar" })];
    expect(filterPolicies(items, { status: "active", q: "" }).map((p) => p.id)).toEqual([1]);
    expect(filterPolicies(items, { status: "all", q: "mp-000002" }).map((p) => p.id)).toEqual([2]);
    expect(filterPolicies(items, { status: "all", q: "ravi" }).map((p) => p.id)).toEqual([2]);
  });

  it("filters claims by status and text", () => {
    const items = [claim({ id: 1 }), claim({ id: 2, reference: "CLM-0002", status: "pending_approval", claimant_name: "Ravi Kumar", incident_location: "Connaught Place" })];
    expect(filterClaims(items, { status: "registered", q: "" }).map((c) => c.id)).toEqual([1]);
    expect(filterClaims(items, { status: "all", q: "connaught" }).map((c) => c.id)).toEqual([2]);
    expect(filterClaims(items, { status: "all", q: "clm-0001" }).map((c) => c.id)).toEqual([1]);
  });

  it("filters products by text, including exclusions and inactive flag", () => {
    const items = [
      product({ version_code: "MOTOR-COMP-V1", name: "Motor Comprehensive", exclusions: ["Flood damage"] }),
      product({ version_code: "MOTOR-TP-V1", name: "Motor Third Party", active: false }),
    ];
    expect(filterProducts(items, { q: "third" }).map((p) => p.version_code)).toEqual(["MOTOR-TP-V1"]);
    expect(filterProducts(items, { q: "flood" }).map((p) => p.version_code)).toEqual(["MOTOR-COMP-V1"]);
    expect(filterProducts(items, { q: "" })).toHaveLength(2);
    expect(filterProducts(items, { q: "nope" })).toHaveLength(0);
  });
});

describe("byNewest", () => {
  it("sorts by id descending without mutating the input", () => {
    const input = [quote({ id: 1 }), quote({ id: 3 }), quote({ id: 2 })];
    expect(byNewest(input).map((q) => q.id)).toEqual([3, 2, 1]);
    expect(input.map((q) => q.id)).toEqual([1, 3, 2]);
  });
});

describe("csvCell / toCsv", () => {
  it("leaves plain values alone and quotes commas, quotes and newlines", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell(42)).toBe("42");
    expect(csvCell(null)).toBe("");
    expect(csvCell("a, b")).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("builds a header row plus data rows", () => {
    expect(toCsv(["id", "name"], [[1, "Meera"], [2, "Kapoor, A."]])).toBe('id,name\n1,Meera\n2,"Kapoor, A."');
  });
});
