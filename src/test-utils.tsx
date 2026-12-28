import type { Claim, Dashboard, HistoryEvent, Policy, ProductVersion, Quote, AuditEvent } from "./types";
import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { afterEach, vi, type MockInstance } from "vitest";

export type FetchMock = MockInstance<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>;

/** Hand-rolled deferred so tests control exactly when mocked fetches settle. */
export function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export const jsonResponse = (body: unknown, status = 200, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" }, ...init });

export function stubFetch(
  routes: Record<string, (url: string, init?: RequestInit) => Response | Promise<Response>>,
  fallback?: () => Response,
): FetchMock {
  const spy = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const key = Object.keys(routes)
        .filter((k) => url.startsWith(k))
        .sort((a, b) => b.length - a.length)[0];
      if (key) return Promise.resolve(routes[key](url, init));
      if (fallback) return Promise.resolve(fallback());
      return Promise.reject(new Error(`unstubbed fetch: ${url}`));
    });
  return spy;
}


afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  URL.revokeObjectURL = vi.fn();
});

// jsdom cannot read Blob bytes for URL.createObjectURL; stub it for CSV export tests.
URL.createObjectURL = vi.fn(() => "blob:mock");
URL.revokeObjectURL = vi.fn();

export function renderWithDom(ui: ReactElement) {
  return render(ui);
}

export function makeDashboard(over: Partial<Dashboard> = {}): Dashboard {
  return {
    quotes_draft: 1,
    quotes_submitted: 2,
    policies_active: 3,
    claims_registered: 4,
    claims_pending_approval: 1,
    claims_approved_unpaid: 1,
    claims_settled: 5,
    ...over,
  };
}

export function makeProduct(over: Partial<ProductVersion> = {}): ProductVersion {
  return {
    id: 1,
    version_code: "MOTOR-COMP-V1",
    name: "Motor Comprehensive",
    line: "motor",
    base_premium_cents: 1_800_000,
    od_limit_cents: 10_000_000,
    tp_limit_cents: 7_500_000,
    deductible_cents: 500_000,
    tax_rate_bps: 1800,
    exclusions: ["Flood damage", "Commercial use"],
    effective_from: "2026-01-01",
    active: true,
    ...over,
  };
}

export function makeQuote(over: Partial<Quote> = {}): Quote {
  return {
    id: 1,
    product_version_id: 1,
    product_version_code: "MOTOR-COMP-V1",
    customer_name: "Meera Nair",
    customer_email: "meera@example.test",
    asset_make: "Maruti Swift",
    asset_registration: "KA01AB1234",
    asset_age_years: 1,
    claims_last_3_years: 0,
    premium: {
      base_cents: 1_800_000,
      age_factor: 1,
      claims_factor: 1,
      gross_cents: 1_800_000,
      tax_cents: 324_000,
      total_cents: 2_124_000,
      breakdown: ["Base premium $18,000.00", "Age factor 1.0", "Prior claims factor 1.0", "Tax 18% $3,240.00"],
    },
    coverage_snapshot: {
      product_version_code: "MOTOR-COMP-V1",
      od_limit_cents: 10_000_000,
      tp_limit_cents: 7_500_000,
      deductible_cents: 500_000,
      exclusions: ["Flood damage"],
      tax_rate_bps: 1800,
    },
    status: "draft",
    decision_reason_code: "",
    created_by: 1,
    created_at: "2026-01-01T00:00:00",
    ...over,
  };
}

export function makePolicy(over: Partial<Policy> = {}): Policy {
  return {
    id: 1,
    policy_number: "MP-000001",
    quote_id: 1,
    product_version_code: "MOTOR-COMP-V1",
    customer_name: "Meera Nair",
    asset_make: "Maruti Swift",
    asset_registration: "KA01AB1234",
    start_date: "2026-01-01",
    end_date: "2027-01-01",
    coverage_snapshot: {
      product_version_code: "MOTOR-COMP-V1",
      od_limit_cents: 10_000_000,
      tp_limit_cents: 7_500_000,
      deductible_cents: 500_000,
      exclusions: ["Flood damage"],
      tax_rate_bps: 1800,
    },
    premium: {
      base_cents: 1_800_000,
      age_factor: 1,
      claims_factor: 1,
      gross_cents: 1_800_000,
      tax_cents: 324_000,
      total_cents: 2_124_000,
      breakdown: ["Base premium $18,000.00"],
    },
    status: "active",
    created_at: "2026-01-01T00:00:00",
    ...over,
  };
}

export function makeClaim(over: Omit<Partial<Claim>, "calculation"> & { calculation?: Claim["calculation"] | null } = {}): Claim {
  return {
    id: 1,
    reference: "CLM-0001",
    policy_id: 1,
    incident_date: "2026-02-01",
    incident_location: "MG Road, Bengaluru",
    description: "Rear-end collision at a traffic light.",
    claimant_name: "Meera Nair",
    claimed_amount_cents: 420_000,
    assessed_amount_cents: 400_000,
    recommendation: "approve",
    reason_code: "COVERED",
    status: "registered",
    flags: [],
    calculation: {
      assessed_cents: 400_000,
      eligible_cents: 400_000,
      od_limit_cents: 10_000_000,
      deductible_cents: 500_000,
      net_payable_cents: 350_000,
      breakdown: ["Assessed $4,000.00", "OD limit cap $100,000.00", "Deductible -$5,000.00", "Net payable $3,500.00"],
    },
    assessed_by: null,
    approved_by: null,
    paid_cents: 0,
    created_at: "2026-02-01T00:00:00",
    ...over,
  } as Claim;
}

export function makeHistoryEvent(over: Partial<HistoryEvent> = {}): HistoryEvent {
  return {
    id: 1,
    from_status: "",
    to_status: "registered",
    actor: 5,
    reason_code: "",
    detail: "",
    timestamp: "2026-02-01T10:00:00",
    ...over,
  };
}

export function makeAuditEvent(over: Partial<AuditEvent> = {}): AuditEvent {
  return {
    id: 1,
    entity_type: "quote",
    entity_id: 1,
    from_status: "",
    to_status: "draft",
    actor: "broker@demo.test",
    reason_code: "",
    detail: "",
    timestamp: "2026-01-01T09:00:00",
    ...over,
  };
}
