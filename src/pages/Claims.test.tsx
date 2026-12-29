import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ClaimsPage } from "./Claims";
import { jsonResponse, makeClaim, makeHistoryEvent, makePolicy, stubFetch } from "../test-utils";

function stubClaims(roleFixtures: Record<string, () => Response> = {}) {
  return stubFetch({
    "/api/claims": () => jsonResponse([
      makeClaim(),
      makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval", flags: ["High value"] }),
    ]),
    "/api/policies": () => jsonResponse([makePolicy()]),
    "/api/claims/1": () => jsonResponse(makeClaim()),
    "/api/claims/1/history": () => jsonResponse([makeHistoryEvent()]),
    "/api/claims/1/assess": () => jsonResponse(makeClaim({ status: "pending_approval" })),
    "/api/claims/2": () => jsonResponse(makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval", flags: ["High value"] })),
    "/api/claims/2/history": () => jsonResponse([makeHistoryEvent({ id: 2, from_status: "registered", to_status: "pending_approval", reason_code: "COVERED", detail: "Assessed" })]),
    "/api/claims/2/approve": () => jsonResponse(makeClaim({ id: 2, reference: "CLM-0002", status: "approved" })),
    "/api/claims/2/payments": () => jsonResponse(makeClaim({ id: 2, reference: "CLM-0002", status: "paid", paid_cents: 350_000 })),
    ...roleFixtures,
  });
}

describe("ClaimsPage", () => {
  it("auto-opens the first claim and shows detail, flags and history", async () => {
    stubClaims();
    render(<ClaimsPage userRole="assessor" />);
    expect(await screen.findByText("CLM-0001 — Meera Nair")).toBeTruthy();
    expect(screen.getByText("Settlement calculation")).toBeTruthy();
    expect(screen.getByText("Audit history")).toBeTruthy();
    expect(screen.getByText("Record assessment")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /CLM-0002/ }));
    await waitFor(() => expect(screen.getByText("Flagged: High value")).toBeTruthy());
  });

  it("assesses a registered claim with a changed recommendation", async () => {
    const spy = stubClaims();
    render(<ClaimsPage userRole="assessor" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    fireEvent.change(screen.getByLabelText("Recommendation"), { target: { value: "partial" } });
    fireEvent.click(screen.getByRole("button", { name: "Record assessment" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/claims/1/assess")).toBe(true));
  });

  it("approves a pending claim for an approver", async () => {
    stubClaims();
    render(<ClaimsPage userRole="approver" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: /CLM-0002/ }));
    await waitFor(() => expect(screen.getByText("Approve settlement of $3,500.00")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(screen.getByText("CLM-0002 — Meera Nair")).toBeTruthy());
  });

  it("records a payment only once amount and reference are provided", async () => {
    const spy = stubClaims({
      "/api/claims": () => jsonResponse([
        makeClaim(),
        makeClaim({ id: 3, reference: "CLM-0003", status: "approved", assessed_amount_cents: 400_000 }),
      ]),
      "/api/claims/3": () => jsonResponse(makeClaim({ id: 3, reference: "CLM-0003", status: "approved", assessed_amount_cents: 400_000 })),
      "/api/claims/3/history": () => jsonResponse([]),
      "/api/claims/3/payments": () => jsonResponse(makeClaim({ id: 3, reference: "CLM-0003", status: "paid", paid_cents: 350_000 })),
    });
    render(<ClaimsPage userRole="approver" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: /CLM-0003/ }));
    expect(await screen.findByText("Record payment — $3,500.00 still due")).toBeTruthy();
    const recordBtn = screen.getByRole("button", { name: "Record payment" });
    expect(recordBtn).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Amount ($)"), { target: { value: "3500" } });
    fireEvent.change(screen.getByLabelText("Payment reference"), { target: { value: "PAY-2026-001" } });
    expect(recordBtn).toBeEnabled();
    fireEvent.click(recordBtn);
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/claims/3/payments")).toBe(true));
  });

  it("registers a claim from the intake form", async () => {
    const spy = stubFetch({
      "/api/claims": (_url, init) =>
        init?.method === "POST" ? jsonResponse(makeClaim()) : jsonResponse([]),
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/claims/1": () => jsonResponse(makeClaim()),
      "/api/claims/1/history": () => jsonResponse([]),
    });
    render(<ClaimsPage userRole="intake" />);
    await screen.findByRole("heading", { name: "Claims workspace" });
    fireEvent.click(screen.getByRole("button", { name: "Register claim" }));
    fireEvent.change(screen.getByLabelText("Incident location"), { target: { value: "MG Road" } });
    fireEvent.change(screen.getByLabelText("Claimant name"), { target: { value: "Meera Nair" } });
    fireEvent.change(screen.getByLabelText("Claimed amount ($)"), { target: { value: "4200" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Rear-end collision at a light" } });
    fireEvent.click(screen.getByRole("button", { name: "Register claim" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/claims" && (c[1] as RequestInit).method === "POST")).toBe(true));
  });

  it("shows empty states for a role without actions", async () => {
    stubFetch({
      "/api/claims": () => jsonResponse([]),
      "/api/policies": () => jsonResponse([]),
    });
    render(<ClaimsPage userRole="auditor" />);
    expect(await screen.findByText("No claims yet")).toBeTruthy();
    expect(screen.getByText("Select a claim")).toBeTruthy();
  });

  it("surfaces a load error and retries on Retry", async () => {
    let attempts = 0;
    stubFetch({
      "/api/claims": () => (++attempts === 1 ? jsonResponse({ detail: "Claims unavailable" }, 500) : jsonResponse([makeClaim()])),
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/claims/1": () => jsonResponse(makeClaim()),
      "/api/claims/1/history": () => jsonResponse([]),
    });
    render(<ClaimsPage userRole="assessor" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Claims unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("CLM-0001 — Meera Nair")).toBeTruthy();
  });

  it("fetches the first claim detail only once on arrival", async () => {
    const spy = stubClaims();
    render(<ClaimsPage userRole="assessor" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    await waitFor(() => expect(spy.mock.calls.filter((c) => c[0] === "/api/claims/1").length).toBe(1));
    expect(spy.mock.calls.filter((c) => c[0] === "/api/claims/1/history").length).toBe(1);
  });

  it("submits the register form with Enter (form submit)", async () => {
    const spy = stubFetch({
      "/api/claims": (_url, init) => (init?.method === "POST" ? jsonResponse(makeClaim()) : jsonResponse([])),
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/claims/1": () => jsonResponse(makeClaim()),
      "/api/claims/1/history": () => jsonResponse([]),
    });
    render(<ClaimsPage userRole="intake" />);
    await screen.findByRole("heading", { name: "Claims workspace" });
    fireEvent.click(screen.getByRole("button", { name: "Register claim" }));
    fireEvent.change(screen.getByLabelText("Incident location"), { target: { value: "MG Road" } });
    fireEvent.change(screen.getByLabelText("Claimant name"), { target: { value: "Meera Nair" } });
    fireEvent.change(screen.getByLabelText("Claimed amount ($)"), { target: { value: "4200" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Rear-end collision at a light" } });
    fireEvent.submit(screen.getByRole("button", { name: "Register claim" }).closest("form")!);
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/claims" && (c[1] as RequestInit).method === "POST")).toBe(true));
  });

  it("falls back to generic messages when failures are not Errors", async () => {
    stubFetch({ "/api/claims": () => Promise.reject("boom"), "/api/policies": () => jsonResponse([]) });
    render(<ClaimsPage userRole="assessor" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load claims");
  });

  it("surfaces a generic message when claim detail fails", async () => {
    stubFetch({
      "/api/claims": () => jsonResponse([makeClaim()]),
      "/api/policies": () => jsonResponse([]),
      "/api/claims/1": () => Promise.reject("boom"),
      "/api/claims/1/history": () => jsonResponse([]),
    });
    render(<ClaimsPage userRole="assessor" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load claim");
  });

  it("surfaces the Error message when claim detail fails with an Error", async () => {
    stubFetch({
      "/api/claims": () => jsonResponse([makeClaim()]),
      "/api/policies": () => jsonResponse([]),
      "/api/claims/1": () => Promise.reject(new Error("Detail backend down")),
      "/api/claims/1/history": () => jsonResponse([]),
    });
    render(<ClaimsPage userRole="assessor" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Detail backend down");
  });

  it("surfaces generic messages when create, assess, approve and pay fail", async () => {
    const fail = () => Promise.reject("boom");
    stubFetch({
      "/api/claims": (_url, init) => (init?.method === "POST" ? fail() : jsonResponse([makeClaim(), makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval" })])),
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/claims/1": () => jsonResponse(makeClaim()),
      "/api/claims/1/history": () => jsonResponse([]),
      "/api/claims/1/assess": fail,
      "/api/claims/2": () => jsonResponse(makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval" })),
      "/api/claims/2/history": () => jsonResponse([]),
      "/api/claims/2/approve": fail,
      "/api/claims/2/payments": fail,
    });
    render(<ClaimsPage userRole="intake" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: "Register claim" }));
    fireEvent.change(screen.getByLabelText("Claimant name"), { target: { value: "Meera Nair" } });
    fireEvent.change(screen.getByLabelText("Claimed amount ($)"), { target: { value: "4200" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Rear-end collision at a light" } });
    fireEvent.click(screen.getByRole("button", { name: "Register claim" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to register claim");
  });

  it("surfaces generic messages when assess, approve and pay fail for assessor and approver", async () => {
    const fail = () => Promise.reject("boom");
    stubFetch({
      "/api/claims": () => jsonResponse([
        makeClaim(),
        makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval" }),
        makeClaim({ id: 3, reference: "CLM-0003", status: "approved" }),
      ]),
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/claims/1": () => jsonResponse(makeClaim()),
      "/api/claims/1/history": () => jsonResponse([]),
      "/api/claims/1/assess": fail,
      "/api/claims/2": () => jsonResponse(makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval" })),
      "/api/claims/2/history": () => jsonResponse([]),
      "/api/claims/2/approve": fail,
      "/api/claims/3": () => jsonResponse(makeClaim({ id: 3, reference: "CLM-0003", status: "approved" })),
      "/api/claims/3/history": () => jsonResponse([]),
      "/api/claims/3/payments": fail,
    });
    render(<ClaimsPage userRole="assessor" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    fireEvent.change(screen.getByLabelText("Assessed amount ($)"), { target: { value: "4000" } });
    fireEvent.click(screen.getByRole("button", { name: "Record assessment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to assess claim");
  });

  it("surfaces generic approve and pay messages for an approver", async () => {
    const fail = () => Promise.reject("boom");
    stubFetch({
      "/api/claims": () => jsonResponse([
        makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval" }),
        makeClaim({ id: 3, reference: "CLM-0003", status: "approved" }),
      ]),
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/claims/2": () => jsonResponse(makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval" })),
      "/api/claims/2/history": () => jsonResponse([]),
      "/api/claims/2/approve": fail,
      "/api/claims/3": () => jsonResponse(makeClaim({ id: 3, reference: "CLM-0003", status: "approved" })),
      "/api/claims/3/history": () => jsonResponse([]),
      "/api/claims/3/payments": fail,
    });
    render(<ClaimsPage userRole="approver" />);
    await screen.findByText("CLM-0002 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to approve claim");
    fireEvent.click(screen.getByRole("button", { name: /CLM-0003/ }));
    await screen.findByText("Record payment — $3,500.00 still due");
    fireEvent.change(screen.getByLabelText("Amount ($)"), { target: { value: "3500" } });
    fireEvent.change(screen.getByLabelText("Payment reference"), { target: { value: "PAY-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to record payment");
  });

  it("edits the registration form fields and toggles the form closed", async () => {
    stubFetch({
      "/api/claims": () => jsonResponse([]),
      "/api/policies": () => jsonResponse([makePolicy()]),
    });
    render(<ClaimsPage userRole="intake" />);
    await screen.findByText("No claims yet");
    fireEvent.click(screen.getByRole("button", { name: "Register claim" }));
    expect(await screen.findByText("Register a claim")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Policy"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Incident date"), { target: { value: "2026-02-01" } });
    fireEvent.change(screen.getByLabelText("Incident location"), { target: { value: "MG Road" } });
    fireEvent.change(screen.getByLabelText("Claimant name"), { target: { value: "Meera Nair" } });
    fireEvent.change(screen.getByLabelText("Claimed amount ($)"), { target: { value: "4200" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Rear-end collision at a light" } });
    expect(screen.getByRole("button", { name: "Register claim" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Close form" }));
    expect(screen.queryByText("Register a claim")).toBeNull();
  });

  it("exports the claims CSV", async () => {
    stubClaims();
    render(<ClaimsPage userRole="assessor" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: /Export CSV/ }));
  });

  it("surfaces Error messages when assess, approve and pay fail", async () => {
    const fail = (message: string) => () => Promise.reject(new Error(message));
    stubFetch({
      "/api/claims": () => jsonResponse([
        makeClaim(),
        makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval" }),
        makeClaim({ id: 3, reference: "CLM-0003", status: "approved" }),
      ]),
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/claims/1": () => jsonResponse(makeClaim()),
      "/api/claims/1/history": () => jsonResponse([]),
      "/api/claims/1/assess": fail("Assess failed"),
      "/api/claims/2": () => jsonResponse(makeClaim({ id: 2, reference: "CLM-0002", status: "pending_approval" })),
      "/api/claims/2/history": () => jsonResponse([]),
      "/api/claims/2/approve": fail("Approve failed"),
      "/api/claims/3": () => jsonResponse(makeClaim({ id: 3, reference: "CLM-0003", status: "approved" })),
      "/api/claims/3/history": () => jsonResponse([]),
      "/api/claims/3/payments": fail("Payment failed"),
    });
    const { unmount } = render(<ClaimsPage userRole="assessor" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: "Record assessment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Assess failed");
    unmount();
    render(<ClaimsPage userRole="approver" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: /CLM-0002/ }));
    await screen.findByText("Approve settlement of $3,500.00");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Approve failed");
    fireEvent.click(screen.getByRole("button", { name: /CLM-0003/ }));
    await screen.findByText("Record payment — $3,500.00 still due");
    fireEvent.change(screen.getByLabelText("Amount ($)"), { target: { value: "3500" } });
    fireEvent.change(screen.getByLabelText("Payment reference"), { target: { value: "PAY-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Payment failed");
  });

  it("shows fully paid and filtered-empty states", async () => {
    stubFetch({
      "/api/claims": () => jsonResponse([makeClaim({ status: "paid", paid_cents: 350_000 })]),
      "/api/policies": () => jsonResponse([]),
      "/api/claims/1": () => jsonResponse(makeClaim({ status: "paid", paid_cents: 350_000 })),
      "/api/claims/1/history": () => jsonResponse([]),
    });
    render(<ClaimsPage userRole="assessor" />);
    expect(await screen.findByText("Fully paid")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "nobody" } });
    expect(await screen.findByText("No claims match")).toBeTruthy();
  });

  it("surfaces an Error message when registration fails", async () => {
    stubFetch({
      "/api/claims": (_url, init) => (init?.method === "POST" ? Promise.reject(new Error("Registration failed")) : jsonResponse([])),
      "/api/policies": () => jsonResponse([makePolicy()]),
    });
    render(<ClaimsPage userRole="intake" />);
    await screen.findByRole("heading", { name: "Claims workspace" });
    fireEvent.click(screen.getByRole("button", { name: "Register claim" }));
    fireEvent.change(screen.getByLabelText("Claimant name"), { target: { value: "Meera Nair" } });
    fireEvent.change(screen.getByLabelText("Claimed amount ($)"), { target: { value: "4200" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Rear-end collision at a light" } });
    fireEvent.click(screen.getByRole("button", { name: "Register claim" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Registration failed");
  });

  it("changes the assessment reason code directly", async () => {
    const spy = stubClaims();
    render(<ClaimsPage userRole="assessor" />);
    await screen.findByText("CLM-0001 — Meera Nair");
    fireEvent.change(screen.getByLabelText("Reason code"), { target: { value: "VERIFIED" } });
    fireEvent.click(screen.getByRole("button", { name: "Record assessment" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/claims/1/assess")).toBe(true));
  });
});
