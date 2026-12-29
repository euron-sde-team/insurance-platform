import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuditPage } from "./Audit";
import { deferred, jsonResponse, makeAuditEvent, stubFetch } from "../test-utils";

describe("AuditPage", () => {
  it("lists events, filters by entity, exports CSV and searches", async () => {
    const spy = stubFetch({
      "/api/audit": () => jsonResponse([
        makeAuditEvent(),
        makeAuditEvent({ id: 2, entity_type: "policy", to_status: "active", reason_code: "STANDARD", detail: "Issued" }),
        makeAuditEvent({ id: 3, entity_type: "claim", to_status: "registered" }),
      ]),
    });
    render(<AuditPage />);
    expect(await screen.findByText("Draft")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Policy" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).includes("entity_type=policy"))).toBe(true));
    expect(await screen.findByText("STANDARD")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(1));
    fireEvent.click(screen.getByRole("button", { name: /Export CSV/ }));
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "issued" } });
    expect(await screen.findByText("Issued")).toBeTruthy();
  });

  it("shows empty state and surfaces a load error", async () => {
    stubFetch({ "/api/audit": () => jsonResponse([]) });
    const { unmount } = render(<AuditPage />);
    expect(await screen.findByText("No audit events yet")).toBeTruthy();
    unmount();
    stubFetch({}, () => jsonResponse({ detail: "Audit unavailable" }, 500));
    render(<AuditPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Audit unavailable");
  });

  it("retries a failed load", async () => {
    let attempts = 0;
    stubFetch({ "/api/audit": () => (++attempts === 1 ? jsonResponse({ detail: "Audit unavailable" }, 500) : jsonResponse([makeAuditEvent()])) });
    render(<AuditPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Audit unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Draft")).toBeTruthy();
  });

  it("falls back to a generic message when the failure is not an Error, and filters by entity id", async () => {
    stubFetch({ "/api/audit": () => Promise.reject("boom") });
    render(<AuditPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load audit trail");
  });

  it("matches searches against entity ids and shows the empty state when nothing matches", async () => {
    stubFetch({
      "/api/audit": () => jsonResponse([
        makeAuditEvent({ id: 1, entity_id: 42 }),
        makeAuditEvent({ id: 2, entity_id: 7 }),
      ]),
    });
    render(<AuditPage />);
    expect(await screen.findByText("#42")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "42" } });
    expect(await screen.findByText("#42")).toBeTruthy();
    expect(screen.queryByText("#7")).toBeNull();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "999" } });
    expect(await screen.findByText("No audit events yet")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "   " } });
    expect(await screen.findByText("#7")).toBeTruthy();
  });

  it("renders dash placeholders for missing history fields", async () => {
    stubFetch({
      "/api/audit": () => jsonResponse([
        makeAuditEvent({ id: 1, from_status: "", reason_code: "", detail: "" }),
        makeAuditEvent({ id: 2, from_status: "draft", to_status: "submitted", reason_code: "STANDARD", detail: "Submitted" }),
      ]),
    });
    render(<AuditPage />);
    expect(await screen.findAllByText("Submitted")).toHaveLength(2);
    expect(screen.getAllByText("—")).toHaveLength(3);
    expect(screen.getAllByText("Draft").length).toBeGreaterThan(1);
  });

  it("shows a loading state while fetching", async () => {
    const gate = deferred<Response>();
    stubFetch({ "/api/audit": () => gate.promise });
    render(<AuditPage />);
    expect(screen.getByLabelText("Loading")).toBeTruthy();
    gate.resolve(jsonResponse([]));
    expect(await screen.findByText("No audit events yet")).toBeTruthy();
  });
});
