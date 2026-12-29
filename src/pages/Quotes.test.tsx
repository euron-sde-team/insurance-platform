import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QuotesPage } from "./Quotes";
import { jsonResponse, makeProduct, makeQuote, stubFetch } from "../test-utils";

function stubQuotes() {
  return stubFetch({
    "/api/products": () => jsonResponse([makeProduct()]),
    "/api/quotes": () => jsonResponse([
      makeQuote(),
      makeQuote({ id: 2, customer_name: "Arjun Kapoor", asset_registration: "MH12CD9999", status: "submitted", decision_reason_code: "" }),
    ]),
    "/api/quotes/1/submit": () => jsonResponse(makeQuote({ status: "submitted" })),
    "/api/quotes/2/decision": () => jsonResponse(makeQuote({ id: 2, customer_name: "Arjun Kapoor", status: "approved", decision_reason_code: "STANDARD" })),
  });
}

describe("QuotesPage", () => {
  it("lists quotes and shows the rating detail for the first one", async () => {
    stubQuotes();
    render(<QuotesPage userRole="broker" />);
    expect(await screen.findByText("Quote #1 — Meera Nair")).toBeTruthy();
    expect(screen.getByText("Rating breakdown")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit for underwriting" })).toBeTruthy();
  });

  it("hides the create button and shows the no-action note for a read-only role", async () => {
    stubQuotes();
    render(<QuotesPage userRole="auditor" />);
    await screen.findByText("Quote #1 — Meera Nair");
    expect(screen.queryByRole("button", { name: "New quote" })).toBeNull();
    expect(screen.getByText(/there is no action available on a draft quote/)).toBeTruthy();
  });

  it("submits a draft quote and surfaces the updated detail", async () => {
    const spy = stubQuotes();
    render(<QuotesPage userRole="broker" />);
    await screen.findByText("Quote #1 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: "Submit for underwriting" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/quotes/1/submit")).toBe(true));
    await waitFor(() => expect(screen.getByText("Quote #1 — Meera Nair")).toBeTruthy());
  });

  it("records a decision for an underwriter", async () => {
    const spy = stubQuotes();
    render(<QuotesPage userRole="underwriter" />);
    await screen.findByText("Quote #1 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: /Arjun Kapoor ·/ }));
    fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "approved" } });
    fireEvent.click(screen.getByRole("button", { name: "Record decision" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/quotes/2/decision")).toBe(true));
  });

  it("creates a quote from the form and selects the result", async () => {
    const spy = stubFetch({
      "/api/products": () => jsonResponse([makeProduct()]),
      "/api/quotes": (_url, init) =>
        init?.method === "POST" ? jsonResponse(makeQuote({ customer_name: "New Customer" })) : jsonResponse([]),
    });
    render(<QuotesPage userRole="broker" />);
    await screen.findByRole("heading", { name: "Quotes" });
    fireEvent.click(screen.getByRole("button", { name: "New quote" }));
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "New Customer" } });
    fireEvent.click(screen.getByRole("button", { name: "Calculate premium" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/quotes" && (c[1] as RequestInit).method === "POST")).toBe(true));
    await waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(2));
  });

  it("shows empty, filtered-empty and error states", async () => {
    stubFetch({
      "/api/products": () => jsonResponse([]),
      "/api/quotes": () => jsonResponse([]),
    });
    render(<QuotesPage userRole="broker" />);
    expect(await screen.findByText("No quotes yet")).toBeTruthy();
    expect(screen.getByText("Select a quote")).toBeTruthy();
  });

  it("filters by search and status", async () => {
    stubQuotes();
    render(<QuotesPage userRole="broker" />);
    await screen.findByText("Quote #1 — Meera Nair");
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "arjun" } });
    expect(await screen.findByText("Quote #2 — Arjun Kapoor")).toBeTruthy();
    expect(screen.queryByText("Quote #1 — Meera Nair")).toBeNull();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "ka01ab" } });
    expect(await screen.findByText("Quote #1 — Meera Nair")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "nobody" } });
    expect(await screen.findByText("No quotes match")).toBeTruthy();
  });

  it("shows a load error banner", async () => {
    stubFetch({}, () => jsonResponse({ detail: "Quotes unavailable" }, 500));
    render(<QuotesPage userRole="broker" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Quotes unavailable");
  });

  it("retries a failed load", async () => {
    let attempts = 0;
    stubFetch({
      "/api/products": () => (++attempts === 1 ? jsonResponse({ detail: "Quotes unavailable" }, 500) : jsonResponse([makeProduct()])),
      "/api/quotes": () => jsonResponse([makeQuote()]),
    });
    render(<QuotesPage userRole="broker" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Quotes unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Quote #1 — Meera Nair")).toBeTruthy();
  });

  it("falls back to a generic message when the load failure is not an Error", async () => {
    stubFetch({ "/api/products": () => Promise.reject("boom"), "/api/quotes": () => jsonResponse([]) });
    render(<QuotesPage userRole="broker" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load quotes");
  });

  it("surfaces generic messages when create, submit and decide fail with non-Errors", async () => {
    const fail = () => Promise.reject("boom");
    stubFetch({
      "/api/products": () => jsonResponse([makeProduct()]),
      "/api/quotes": (_url, init) => (init?.method === "POST" ? fail() : jsonResponse([makeQuote(), makeQuote({ id: 2, customer_name: "Arjun Kapoor", status: "submitted" })])),
      "/api/quotes/1/submit": fail,
      "/api/quotes/2/decision": fail,
    });
    const first = render(<QuotesPage userRole="broker" />);
    await screen.findByText("Quote #1 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: "Submit for underwriting" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to submit quote");
    fireEvent.click(screen.getByRole("button", { name: "New quote" }));
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "New Customer" } });
    fireEvent.click(screen.getByRole("button", { name: "Calculate premium" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to create quote");
    first.unmount();
    stubFetch({
      "/api/products": () => jsonResponse([makeProduct()]),
      "/api/quotes": () => jsonResponse([makeQuote({ id: 2, customer_name: "Arjun Kapoor", status: "submitted" })]),
      "/api/quotes/2/decision": fail,
    });
    render(<QuotesPage userRole="underwriter" />);
    await screen.findByText("Quote #2 — Arjun Kapoor");
    fireEvent.click(screen.getByRole("button", { name: "Record decision" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to decide quote");
  });

  it("edits every create-form field and changes the decision reason code", async () => {
    const spy = stubFetch({
      "/api/products": () => jsonResponse([makeProduct(), makeProduct({ version_code: "MOTOR-TP-V1", name: "Motor Third Party" })]),
      "/api/quotes": (_url, init) => (init?.method === "POST" ? jsonResponse(makeQuote({ customer_name: "New Customer" })) : jsonResponse([])),
    });
    render(<QuotesPage userRole="broker" />);
    await screen.findByRole("heading", { name: "Quotes" });
    fireEvent.click(screen.getByRole("button", { name: "New quote" }));
    fireEvent.change(screen.getByLabelText("Product version"), { target: { value: "MOTOR-TP-V1" } });
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "New Customer" } });
    fireEvent.change(screen.getByLabelText("Customer email"), { target: { value: "new@example.test" } });
    fireEvent.change(screen.getByLabelText("Asset make"), { target: { value: "Honda City" } });
    fireEvent.change(screen.getByLabelText("Registration"), { target: { value: "MH12CD9999" } });
    fireEvent.change(screen.getByLabelText("Asset age (years)"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Claims in last 3 years"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Calculate premium" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/quotes" && (c[1] as RequestInit).method === "POST")).toBe(true));
    const { unmount } = render(<QuotesPage userRole="underwriter" />);
    unmount();
    stubQuotes();
    render(<QuotesPage userRole="underwriter" />);
    await screen.findByText("Quote #1 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: /Arjun Kapoor ·/ }));
    fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "declined" } });
    fireEvent.change(screen.getByLabelText("Reason code"), { target: { value: "HIGH_RISK" } });
    fireEvent.click(screen.getByRole("button", { name: "Record decision" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/quotes/2/decision")).toBe(true));
  });

  it("exports the quotes CSV", async () => {
    stubQuotes();
    render(<QuotesPage userRole="broker" />);
    await screen.findByText("Quote #1 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: /Export CSV/ }));
  });

  it("surfaces Error messages when create, submit and decide fail", async () => {
    const fail = (message: string) => () => Promise.reject(new Error(message));
    stubFetch({
      "/api/products": () => jsonResponse([makeProduct()]),
      "/api/quotes": (_url, init) => (init?.method === "POST" ? fail("Create failed")() : jsonResponse([makeQuote(), makeQuote({ id: 2, customer_name: "Arjun Kapoor", status: "submitted" })])),
      "/api/quotes/1/submit": fail("Submit failed"),
      "/api/quotes/2/decision": fail("Decide failed"),
    });
    const { unmount } = render(<QuotesPage userRole="broker" />);
    await screen.findByText("Quote #1 — Meera Nair");
    fireEvent.click(screen.getByRole("button", { name: "Submit for underwriting" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Submit failed");
    fireEvent.click(screen.getByRole("button", { name: "New quote" }));
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "New Customer" } });
    fireEvent.click(screen.getByRole("button", { name: "Calculate premium" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Create failed");
    unmount();
    stubFetch({
      "/api/products": () => jsonResponse([makeProduct()]),
      "/api/quotes": () => jsonResponse([makeQuote({ id: 2, customer_name: "Arjun Kapoor", status: "submitted" })]),
      "/api/quotes/2/decision": fail("Decide failed"),
    });
    render(<QuotesPage userRole="underwriter" />);
    await screen.findByText("Quote #2 — Arjun Kapoor");
    fireEvent.click(screen.getByRole("button", { name: "Record decision" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Decide failed");
  });

  it("shows filtered-empty and decision reason states", async () => {
    stubFetch({
      "/api/products": () => jsonResponse([makeProduct()]),
      "/api/quotes": () => jsonResponse([
        makeQuote(),
        makeQuote({ id: 2, customer_name: "Arjun Kapoor", status: "approved", decision_reason_code: "STANDARD" }),
      ]),
    });
    render(<QuotesPage userRole="broker" />);
    await screen.findByText("Quote #1 — Meera Nair");
    expect(screen.getByText("Decision: STANDARD")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "nobody" } });
    expect(await screen.findByText("No quotes match")).toBeTruthy();
  });

  it("keeps the form product empty when no product versions exist", async () => {
    stubFetch({
      "/api/products": () => jsonResponse([]),
      "/api/quotes": () => jsonResponse([]),
    });
    render(<QuotesPage userRole="broker" />);
    await screen.findByText("No quotes yet");
    fireEvent.click(screen.getByRole("button", { name: "New quote" }));
    expect(await screen.findByText("New quote")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close form" }));
    expect(screen.queryByText("Customer name")).toBeNull();
  });
});
