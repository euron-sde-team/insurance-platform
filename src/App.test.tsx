import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import { getToken, setToken } from "./api";
import {
  jsonResponse,
  makeAuditEvent,
  makeClaim,
  makeHistoryEvent,
  makeDashboard,
  makePolicy,
  makeProduct,
  makeQuote,
  stubFetch,
} from "./test-utils";

const BROKER = { id: 1, name: "Broker One", email: "broker@demo.test", role: "broker" };

function stubShell() {
  // Longest-prefix matching means "/api/claims/1" must be present, otherwise
  // the detail fetch matches "/api/claims" and returns the list array.
  return stubFetch({
    "/api/auth/login": (_url, init) =>
      init?.method === "POST" ? jsonResponse({ token: "tok-1", user: BROKER }) : jsonResponse({ detail: "no" }, 405),
    "/api/auth/me": () => jsonResponse(BROKER),
    "/api/dashboard": () => jsonResponse(makeDashboard()),
    "/api/policies": () => jsonResponse([makePolicy()]),
    "/api/claims/1/history": () => jsonResponse([makeHistoryEvent()]),
    "/api/claims/1": () => jsonResponse(makeClaim()),
    "/api/claims": () => jsonResponse([makeClaim()]),
    "/api/quotes": () => jsonResponse([makeQuote()]),
    "/api/products": () => jsonResponse([makeProduct()]),
    "/api/audit": () => jsonResponse([makeAuditEvent()]),
  });
}

describe("App", () => {
  it("shows the login screen and signs in via the form", async () => {
    const spy = stubShell();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Admin" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Admin" }));
    expect(screen.getByDisplayValue("admin@demo.test")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "broker@demo.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "hunter2" } });
    expect(screen.getByDisplayValue("hunter2")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(spy.mock.calls.some((c) => c[0] === "/api/auth/login")).toBe(true));
    expect(await screen.findByRole("button", { name: "Dashboard" })).toBeTruthy();
    expect(getToken()).toBe("tok-1");
  });

  it("shows a busy state while signing in", async () => {
    let release: (value: Response) => void = () => {};
    const gate = new Promise<Response>((resolve) => { release = resolve; });
    stubFetch({ "/api/auth/login": () => gate });
    render(<App />);
    await screen.findByRole("heading", { name: "Sign in" });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("button", { name: "Signing in…" })).toBeDisabled();
    release(jsonResponse({ token: "tok-1", user: BROKER }));
    expect(await screen.findByRole("button", { name: "Dashboard" })).toBeTruthy();
  });

  it("signs out from the mobile header", async () => {
    setToken("saved-tok");
    stubShell();
    render(<App />);
    await screen.findByRole("button", { name: "Dashboard" });
    fireEvent.click(screen.getAllByRole("button", { name: "Sign out" })[1]);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Sign in" })).toBeTruthy());
    expect(getToken()).toBeNull();
  });

  it("returns to the dashboard from the sidebar logo", async () => {
    setToken("saved-tok");
    stubShell();
    render(<App />);
    await screen.findByRole("button", { name: "Dashboard" });
    fireEvent.click(screen.getAllByRole("button", { name: "Claims" })[0]);
    await screen.findByRole("heading", { name: "Claims workspace" });
    fireEvent.click(screen.getByRole("button", { name: "Go to dashboard" }));
    expect(await screen.findByRole("heading", { name: "Good day. Here is where things stand." })).toBeTruthy();
  });

  it("shows a login error when credentials are rejected", async () => {
    stubFetch({
      "/api/auth/login": () => jsonResponse({ detail: "Invalid email or password" }, 401),
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Sign in" });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password");
  });

  it("falls back to a generic login message when the failure is not an Error", async () => {
    stubFetch({ "/api/auth/login": () => Promise.reject("boom") });
    render(<App />);
    await screen.findByRole("heading", { name: "Sign in" });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Login failed");
  });

  it("restores the session from a stored token and signs out", async () => {
    setToken("saved-tok");
    stubShell();
    render(<App />);
    expect(await screen.findByRole("button", { name: "Dashboard" })).toBeTruthy();
    expect((await screen.findAllByText("Broker One")).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Claims" })[0]);
    expect(await screen.findByRole("heading", { name: "Claims workspace" })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Sign out" })[0]);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Sign in" })).toBeTruthy());
    expect(getToken()).toBeNull();
  });

  it("clears a stale token when session restore fails", async () => {
    setToken("stale-tok");
    stubFetch({
      "/api/auth/me": () => jsonResponse({ detail: "Unauthorized" }, 401),
    });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(getToken()).toBeNull();
  });

  it("navigates through every view from the sidebar", async () => {
    setToken("saved-tok");
    stubShell();
    render(<App />);
    await screen.findByRole("button", { name: "Dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Products" }));
    expect(await screen.findByRole("heading", { name: "Versioned motor products" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quotes" }));
    expect(await screen.findByRole("heading", { name: "Quotes" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Policies" }));
    expect(await screen.findByRole("heading", { name: "Policies" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Claims" }));
    expect(await screen.findByRole("heading", { name: "Claims workspace" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Audit" }));
    expect(await screen.findByRole("heading", { name: "Audit trail" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));
    expect(await screen.findByText("Good day. Here is where things stand.")).toBeTruthy();
  });
});
