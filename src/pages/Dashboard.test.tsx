import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DashboardPage } from "./Dashboard";
import { jsonResponse, makeAuditEvent, makeClaim, makeDashboard, makePolicy, makeQuote, stubFetch } from "../test-utils";

function stubDashboard() {
  return stubFetch({
    "/api/dashboard": () => jsonResponse(makeDashboard()),
    "/api/policies": () => jsonResponse([makePolicy()]),
    "/api/claims": () => jsonResponse([
      makeClaim(),
      makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval", paid_cents: 100_000 }),
      makeClaim({ id: 3, reference: "CLM-0003", status: "settled", paid_cents: 350_000 }),
    ]),
    "/api/quotes": () => jsonResponse([
      makeQuote(),
      makeQuote({ id: 2, customer_name: "Arjun Kapoor", status: "submitted" }),
      makeQuote({ id: 3, customer_name: "Priya Shah", status: "approved", decision_reason_code: "STANDARD" }),
    ]),
    "/api/audit": () => jsonResponse([
      makeAuditEvent(),
      makeAuditEvent({ id: 2, entity_type: "policy", to_status: "active", reason_code: "STANDARD", detail: "Issued" }),
      makeAuditEvent({ id: 3, entity_type: "claim", to_status: "registered" }),
    ]),
  });
}

describe("DashboardPage", () => {
  it("renders stats, money totals, actions, lists and activity for a broker", async () => {
    stubDashboard();
    const onNavigate = vi.fn();
    render(<DashboardPage userRole="broker" onNavigate={onNavigate} />);
    expect(await screen.findByText("Active policies")).toBeTruthy();
    expect(screen.getByText("Submit for underwriting — Meera Nair")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Submit for underwriting — Meera Nair/ }));
    expect(onNavigate).toHaveBeenCalledWith("quotes");
    expect(screen.getByText("Quote #1 · Maruti Swift KA01AB1234 · draft")).toBeTruthy();
    expect(screen.queryByText("Assess claim — Meera Nair")).toBeNull();
    expect(screen.getByText("MP-000001")).toBeTruthy();
    expect(screen.getByText("CLM-0001")).toBeTruthy();
    expect(screen.getByText("Draft — quote #1")).toBeTruthy();
    expect(screen.getByText("Active — policy #1")).toBeTruthy();
    expect(screen.getByText("Registered — claim #1")).toBeTruthy();
    expect(screen.getByText("Paid out so far")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /open policies/i }));
    expect(onNavigate).toHaveBeenCalledWith("policies");
    fireEvent.click(screen.getByRole("button", { name: "All policies" }));
    expect(onNavigate).toHaveBeenCalledWith("policies");
    fireEvent.click(screen.getByRole("button", { name: "All claims" }));
    expect(onNavigate).toHaveBeenCalledWith("claims");
    fireEvent.click(screen.getByRole("button", { name: "Full audit trail" }));
    expect(onNavigate).toHaveBeenCalledWith("audit");
  });

  it("shows ops issue actions and empty states for empty data", async () => {
    stubFetch({
      "/api/dashboard": () => jsonResponse(makeDashboard({ policies_active: 0, quotes_submitted: 0, claims_registered: 0, claims_pending_approval: 0, claims_approved_unpaid: 0, claims_settled: 0 })),
      "/api/policies": () => jsonResponse([]),
      "/api/claims": () => jsonResponse([]),
      "/api/quotes": () => jsonResponse([makeQuote({ status: "approved" })]),
      "/api/audit": () => jsonResponse([]),
    });
    render(<DashboardPage userRole="ops" onNavigate={vi.fn()} />);
    expect(await screen.findByText("Issue policy — Meera Nair")).toBeTruthy();
    expect(screen.getByText("No policies yet")).toBeTruthy();
    expect(screen.getByText("Nothing waiting")).toBeTruthy();
    expect(screen.getByText("No activity yet")).toBeTruthy();
  });

  it("shows the all-caught-up state when nothing is actionable", async () => {
    stubFetch({
      "/api/dashboard": () => jsonResponse(makeDashboard()),
      "/api/policies": () => jsonResponse([]),
      "/api/claims": () => jsonResponse([]),
      "/api/quotes": () => jsonResponse([makeQuote({ status: "approved" })]),
      "/api/audit": () => jsonResponse([]),
    });
    render(<DashboardPage userRole="auditor" onNavigate={vi.fn()} />);
    expect(await screen.findByText("All caught up")).toBeTruthy();
  });

  it("surfaces a load error", async () => {
    stubFetch({}, () => jsonResponse({ detail: "Dashboard unavailable" }, 500));
    render(<DashboardPage userRole="broker" onNavigate={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Dashboard unavailable");
  });

  it("retries a failed load", async () => {
    let attempts = 0;
    stubFetch({
      "/api/dashboard": () => (++attempts === 1 ? jsonResponse({ detail: "Dashboard unavailable" }, 500) : jsonResponse(makeDashboard())),
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/claims": () => jsonResponse([makeClaim()]),
      "/api/quotes": () => jsonResponse([makeQuote()]),
      "/api/audit": () => jsonResponse([makeAuditEvent()]),
    });
    render(<DashboardPage userRole="broker" onNavigate={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Dashboard unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Active policies")).toBeTruthy();
  });

  it("surfaces claim actions for an assessor and falls back to a generic error message", async () => {
    stubFetch({
      "/api/dashboard": () => jsonResponse(makeDashboard()),
      "/api/policies": () => jsonResponse([]),
      "/api/claims": () => jsonResponse([
        makeClaim(),
        makeClaim({ id: 2, reference: "CLM-0002", status: "registered", calculation: null }),
      ]),
      "/api/quotes": () => jsonResponse([]),
      "/api/audit": () => jsonResponse([]),
    });
    render(<DashboardPage userRole="assessor" onNavigate={vi.fn()} />);
    expect(await screen.findAllByText("Assess claim — Meera Nair")).toHaveLength(2);
    expect(screen.getByText("CLM-0002 · registered · $4,200.00")).toBeTruthy();
    const { unmount } = render(<DashboardPage userRole="broker" onNavigate={vi.fn()} />);
    unmount();
    stubFetch({ "/api/dashboard": () => Promise.reject("boom") });
    render(<DashboardPage userRole="broker" onNavigate={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load dashboard");
  });

  it("refreshes on demand", async () => {
    const spy = stubDashboard();
    render(<DashboardPage userRole="broker" onNavigate={vi.fn()} />);
    await screen.findByText("Active policies");
    const before = spy.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(before));
  });
});
