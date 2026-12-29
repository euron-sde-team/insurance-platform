import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PoliciesPage } from "./Policies";
import { jsonResponse, makePolicy, makeQuote, stubFetch } from "../test-utils";

function stubPolicies() {
  return stubFetch({
    "/api/policies": () => jsonResponse([makePolicy()]),
    "/api/quotes": () => jsonResponse([makeQuote({ status: "approved", decision_reason_code: "STANDARD" })]),
    "/api/policies/issue": () => jsonResponse(makePolicy({ id: 2, policy_number: "MP-000002" })),
    "/api/policies/1/renew": () => jsonResponse(makePolicy({ id: 2, policy_number: "MP-000002" })),
  });
}

describe("PoliciesPage", () => {
  it("shows the policy detail and awaiting-issuance queue for ops", async () => {
    stubPolicies();
    render(<PoliciesPage userRole="ops" />);
    expect(await screen.findAllByText("MP-000001")).toHaveLength(2);
    expect(screen.getByText("Approved quotes awaiting issuance")).toBeTruthy();
    expect(screen.getByText("Exclusions at issuance")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Renew for another 365 days/ })).toBeTruthy();
  });

  it("issues a policy from an approved quote", async () => {
    const spy = stubPolicies();
    render(<PoliciesPage userRole="ops" />);
    await screen.findByText("Approved quotes awaiting issuance");
    fireEvent.click(screen.getByRole("button", { name: /Issue policy/ }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/policies/issue")).toBe(true));
  });

  it("renews an active policy", async () => {
    const spy = stubPolicies();
    render(<PoliciesPage userRole="ops" />);
    await screen.findAllByText("MP-000001");
    fireEvent.click(screen.getByRole("button", { name: /Renew for another 365 days/ }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/policies/1/renew")).toBe(true));
  });

  it("hides issuance controls for non-ops roles", async () => {
    stubPolicies();
    render(<PoliciesPage userRole="broker" />);
    await screen.findAllByText("MP-000001");
    expect(screen.queryByText("Approved quotes awaiting issuance")).toBeNull();
    expect(screen.queryByRole("button", { name: /Renew for another 365 days/ })).toBeNull();
  });

  it("shows empty states and the empty detail pane", async () => {
    stubFetch({
      "/api/policies": () => jsonResponse([]),
      "/api/quotes": () => jsonResponse([]),
    });
    render(<PoliciesPage userRole="broker" />);
    expect(await screen.findByText("No policies issued")).toBeTruthy();
    expect(screen.getByText("Select a policy")).toBeTruthy();
  });

  it("surfaces a load error", async () => {
    stubFetch({}, () => jsonResponse({ detail: "Policies unavailable" }, 500));
    render(<PoliciesPage userRole="ops" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Policies unavailable");
  });

  it("retries a failed load", async () => {
    let attempts = 0;
    stubFetch({
      "/api/policies": () => (++attempts === 1 ? jsonResponse({ detail: "Policies unavailable" }, 500) : jsonResponse([makePolicy()])),
      "/api/quotes": () => jsonResponse([]),
    });
    render(<PoliciesPage userRole="ops" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Policies unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findAllByText("MP-000001")).toHaveLength(2);
  });

  it("falls back to a generic load message when the failure is not an Error", async () => {
    stubFetch({ "/api/policies": () => Promise.reject("boom"), "/api/quotes": () => jsonResponse([]) });
    render(<PoliciesPage userRole="ops" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load policies");
  });

  it("surfaces generic messages when issue and renew fail", async () => {
    const fail = () => Promise.reject("boom");
    stubFetch({
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/quotes": () => jsonResponse([makeQuote({ status: "approved", decision_reason_code: "STANDARD" })]),
      "/api/policies/issue": fail,
      "/api/policies/1/renew": fail,
    });
    render(<PoliciesPage userRole="ops" />);
    await screen.findByText("Approved quotes awaiting issuance");
    fireEvent.click(screen.getByRole("button", { name: /Issue policy/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to issue policy");
    fireEvent.click(screen.getByRole("button", { name: /Renew for another 365 days/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to renew policy");
  });

  it("shows the filtered-empty state and surfaces Error messages when issue and renew fail", async () => {
    stubFetch({
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/quotes": () => jsonResponse([]),
    });
    const { unmount } = render(<PoliciesPage userRole="broker" />);
    await screen.findAllByText("MP-000001");
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "nobody" } });
    expect(await screen.findByText("No policies match")).toBeTruthy();
    unmount();
    stubFetch({
      "/api/policies": () => jsonResponse([makePolicy()]),
      "/api/quotes": () => jsonResponse([makeQuote({ status: "approved", decision_reason_code: "STANDARD" })]),
      "/api/policies/issue": () => Promise.reject(new Error("Issue failed")),
      "/api/policies/1/renew": () => Promise.reject(new Error("Renew failed")),
    });
    render(<PoliciesPage userRole="ops" />);
    await screen.findByText("Approved quotes awaiting issuance");
    fireEvent.click(screen.getByRole("button", { name: /Issue policy/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Issue failed");
    fireEvent.click(screen.getByRole("button", { name: /Renew for another 365 days/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Renew failed");
  });

  it("exports the policies CSV and selects a policy from the list", async () => {
    stubFetch({
      "/api/policies": () => jsonResponse([
        makePolicy(),
        makePolicy({ id: 2, policy_number: "MP-000002", customer_name: "Arjun Kapoor", status: "expired" }),
      ]),
      "/api/quotes": () => jsonResponse([]),
    });
    render(<PoliciesPage userRole="broker" />);
    expect(await screen.findAllByText("MP-000001")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /MP-000002/ }));
    await waitFor(() => expect(screen.getAllByText("MP-000002")).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: /Export CSV/ }));
    expect(screen.getAllByText("Expired")).toHaveLength(3);
  });
});
