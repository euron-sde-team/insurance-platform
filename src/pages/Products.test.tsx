import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProductsPage } from "./Products";
import { jsonResponse, makeProduct, stubFetch } from "../test-utils";

describe("ProductsPage", () => {
  it("lists products with exclusions for a non-admin", async () => {
    stubFetch({ "/api/products": () => jsonResponse([makeProduct(), makeProduct({ version_code: "MOTOR-TP-V1", name: "Motor Third Party", exclusions: [] })]) });
    render(<ProductsPage userRole="broker" />);
    expect(await screen.findByText("MOTOR-COMP-V1")).toBeTruthy();
    expect(screen.getByText("None recorded.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New version" })).toBeNull();
  });

  it("creates a version as admin", async () => {
    const spy = stubFetch({ "/api/products": () => jsonResponse([makeProduct()]) });
    render(<ProductsPage userRole="admin" />);
    await screen.findByText("MOTOR-COMP-V1");
    fireEvent.click(screen.getByRole("button", { name: "New version" }));
    fireEvent.change(screen.getByLabelText("Version code"), { target: { value: "MOTOR-COMP-V2" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Motor Comprehensive V2" } });
    fireEvent.click(screen.getByRole("button", { name: "Create version" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/products" && (c[1] as RequestInit).method === "POST")).toBe(true));
  });

  it("edits terms and saves a patch", async () => {
    const spy = stubFetch({ "/api/products": () => jsonResponse([makeProduct()]) });
    render(<ProductsPage userRole="admin" />);
    await screen.findByText("MOTOR-COMP-V1");
    fireEvent.click(screen.getByRole("button", { name: "Edit terms" }));
    expect(await screen.findByText("Edit MOTOR-COMP-V1 (future quotes only)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/products/MOTOR-COMP-V1" && (c[1] as RequestInit).method === "PATCH")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Edit terms" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  });

  it("filters by search and active-only toggle", async () => {
    stubFetch({
      "/api/products": () => jsonResponse([
        makeProduct(),
        makeProduct({ version_code: "MOTOR-TP-V1", name: "Motor Third Party", active: false }),
      ]),
    });
    render(<ProductsPage userRole="broker" />);
    await screen.findByText("MOTOR-COMP-V1");
    fireEvent.change(screen.getByLabelText("Search products"), { target: { value: "third" } });
    expect(await screen.findByText("1 of 2 shown")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Active only" }));
    expect(screen.getByText("No products match")).toBeTruthy();
  });

  it("surfaces a generic message when create and patch fail with non-Errors", async () => {
    const spy = stubFetch({
      "/api/products": (_url, init) => {
        if (init?.method === "POST" || init?.method === "PATCH") return Promise.reject("boom");
        return jsonResponse([makeProduct()]);
      },
    });
    render(<ProductsPage userRole="admin" />);
    await screen.findByText("MOTOR-COMP-V1");
    fireEvent.click(screen.getByRole("button", { name: "New version" }));
    fireEvent.change(screen.getByLabelText("Version code"), { target: { value: "MOTOR-COMP-V2" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Motor Comprehensive V2" } });
    fireEvent.click(screen.getByRole("button", { name: "Create version" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to create product version");
    fireEvent.click(screen.getByRole("button", { name: "Close form" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit terms" }));
    fireEvent.change(screen.getByLabelText("Base premium ($)"), { target: { value: "20000" } });
    fireEvent.change(screen.getByLabelText("OD limit ($)"), { target: { value: "120000" } });
    fireEvent.change(screen.getByLabelText("Deductible ($)"), { target: { value: "6000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to update product version");
    expect(spy).toBeTruthy();
  });

  it("falls back to a generic load message when the fetch fails with a non-Error", async () => {
    stubFetch({ "/api/products": () => Promise.reject("boom") });
    render(<ProductsPage userRole="broker" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load products");
  });

  it("retries a failed load", async () => {
    let attempts = 0;
    stubFetch({ "/api/products": () => (++attempts === 1 ? jsonResponse({ detail: "Products unavailable" }, 500) : jsonResponse([makeProduct()])) });
    render(<ProductsPage userRole="broker" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Products unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("MOTOR-COMP-V1")).toBeTruthy();
  });

  it("edits every field of the create form", async () => {
    const spy = stubFetch({ "/api/products": () => jsonResponse([makeProduct()]) });
    render(<ProductsPage userRole="admin" />);
    await screen.findByText("MOTOR-COMP-V1");
    fireEvent.click(screen.getByRole("button", { name: "New version" }));
    fireEvent.change(screen.getByLabelText("Version code"), { target: { value: "MOTOR-COMP-V3" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Motor Comprehensive V3" } });
    fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2026-06-01" } });
    fireEvent.change(screen.getByLabelText("Base premium ($)"), { target: { value: "20000" } });
    fireEvent.change(screen.getByLabelText("Own-damage limit ($)"), { target: { value: "120000" } });
    fireEvent.change(screen.getByLabelText("Third-party limit ($)"), { target: { value: "90000" } });
    fireEvent.change(screen.getByLabelText("Deductible ($)"), { target: { value: "6000" } });
    fireEvent.change(screen.getByLabelText("Tax rate (bps, 1800 = 18%)"), { target: { value: "2000" } });
    fireEvent.click(screen.getByRole("button", { name: "Create version" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/products" && (c[1] as RequestInit).method === "POST")).toBe(true));
  });

  it("surfaces Error messages when create and patch fail", async () => {
    const fail = (message: string) => () => Promise.reject(new Error(message));
    stubFetch({
      "/api/products": (_url, init) => {
        if (init?.method === "POST") return fail("Create failed")();
        if (init?.method === "PATCH") return fail("Patch failed")();
        return jsonResponse([makeProduct()]);
      },
    });
    render(<ProductsPage userRole="admin" />);
    await screen.findByText("MOTOR-COMP-V1");
    fireEvent.click(screen.getByRole("button", { name: "New version" }));
    fireEvent.change(screen.getByLabelText("Version code"), { target: { value: "MOTOR-COMP-V2" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Motor Comprehensive V2" } });
    fireEvent.click(screen.getByRole("button", { name: "Create version" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Create failed");
    fireEvent.click(screen.getByRole("button", { name: "Close form" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit terms" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Patch failed");
  });

  it("shows empty and error states", async () => {
    stubFetch({ "/api/products": () => jsonResponse([]) });
    const { unmount } = render(<ProductsPage userRole="broker" />);
    expect(await screen.findByText("No product versions")).toBeTruthy();
    unmount();
    stubFetch({}, () => jsonResponse({ detail: "Products unavailable" }, 500));
    render(<ProductsPage userRole="broker" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Products unavailable");
  });
});
