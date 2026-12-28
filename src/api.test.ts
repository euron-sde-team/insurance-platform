import { beforeEach, describe, expect, it } from "vitest";
import {
  api,
  auditApi,
  authApi,
  claimsApi,
  dashboardApi,
  getToken,
  policiesApi,
  productsApi,
  queryString,
  quotesApi,
  setToken,
} from "./api";
import { jsonResponse, stubFetch, type FetchMock } from "./test-utils";

const callInit = (spy: FetchMock, index: number): RequestInit => spy.mock.calls[index][1] as RequestInit;

describe("token storage", () => {
  it("stores, returns and clears the token", () => {
    expect(getToken()).toBeNull();
    setToken("tok-1");
    expect(getToken()).toBe("tok-1");
    setToken(null);
    expect(getToken()).toBeNull();
  });

  it("ignores an empty string token", () => {
    setToken("tok-1");
    setToken("");
    expect(getToken()).toBeNull();
  });
});

describe("api helper", () => {
  it("returns parsed JSON and sends the Authorization header when a token exists", async () => {
    setToken("abc");
    const spy = stubFetch({ "/api/things": () => jsonResponse({ ok: true }) });
    await expect(api<{ ok: boolean }>("/things")).resolves.toEqual({ ok: true });
    const init = spy.mock.calls[0]?.[1] as RequestInit;
    expect(init.headers).toMatchObject({ "Content-Type": "application/json", Authorization: "Bearer abc" });
  });

  it("omits the Authorization header when there is no token and merges caller headers", async () => {
    const spy = stubFetch({ "/api/things": () => jsonResponse([]) });
    await api("/things", { headers: { "X-Extra": "1" } });
    const init = spy.mock.calls[0]?.[1] as RequestInit;
    expect(init.headers).toMatchObject({ "Content-Type": "application/json", "X-Extra": "1" });
    expect(init.headers).not.toHaveProperty("Authorization");
  });

  it("returns undefined for 204 responses", async () => {
    stubFetch({ "/api/things": () => new Response(null, { status: 204 }) });
    await expect(api("/things")).resolves.toBeUndefined();
  });

  it("throws the server detail when the response carries a string detail", async () => {
    stubFetch({ "/api/things": () => jsonResponse({ detail: "Invalid credentials" }, 401) });
    await expect(api("/things")).rejects.toThrow("Invalid credentials");
  });

  it("falls back to the default message when detail is not a string", async () => {
    stubFetch({ "/api/things": () => jsonResponse({ detail: ["a", "b"] }, 422) });
    await expect(api("/things")).rejects.toThrow("Request failed (422)");
  });

  it("keeps the default message when the error body is not JSON", async () => {
    stubFetch({ "/api/things": () => new Response("boom", { status: 500 }) });
    await expect(api("/things")).rejects.toThrow("Request failed (500)");
  });
});

describe("queryString", () => {
  it("builds a trimmed query string and skips defaults", () => {
    expect(queryString({})).toBe("");
    expect(queryString({ status: "all" })).toBe("");
    expect(queryString({ status: "draft" })).toBe("?status=draft");
    expect(queryString({ q: "  meera  " })).toBe("?q=meera");
    expect(queryString({ status: "draft", q: "ka01" })).toBe("?status=draft&q=ka01");
    expect(queryString({ q: "   " })).toBe("");
  });
});

describe("endpoint wrappers", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("auth: login posts credentials and me uses the token", async () => {
    const spy = stubFetch({
      "/api/auth/login": () => jsonResponse({ token: "t", user: { id: 1, name: "A", email: "a@x", role: "admin" } }),
      "/api/auth/me": () => jsonResponse({ id: 1, name: "A", email: "a@x", role: "admin" }),
    });
    const res = await authApi.login("a@x", "pw");
    expect(res.token).toBe("t");
    expect(spy.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
    expect(JSON.parse(String(callInit(spy, 0).body))).toEqual({ email: "a@x", password: "pw" });
    await expect(authApi.me()).resolves.toMatchObject({ email: "a@x" });
  });

  it("products: list, create and patch encode the version code", async () => {
    const spy = stubFetch({
      "/api/products": () => jsonResponse([]),
    });
    await productsApi.list();
    await productsApi.create({ version_code: "V2", name: "N", line: "motor", base_premium_cents: 1, od_limit_cents: 2, tp_limit_cents: 3, deductible_cents: 4, tax_rate_bps: 1800, exclusions: [], effective_from: "2026-01-01" });
    await productsApi.patch("MOTOR COMP/V2", { base_premium_cents: 99 });
    const calls = spy.mock.calls.map((c) => c[0] as string);
    expect(calls).toEqual(["/api/products", "/api/products", "/api/products/MOTOR%20COMP%2FV2"]);
    expect(spy.mock.calls[1]?.[1]).toMatchObject({ method: "POST" });
    expect(spy.mock.calls[2]?.[1]).toMatchObject({ method: "PATCH" });
  });

  it("quotes: list with params, create, submit and decide", async () => {
    const spy = stubFetch({
      "/api/quotes": () => jsonResponse([]),
    });
    await quotesApi.list({ status: "draft", q: "meera" });
    await quotesApi.create({ product_version_code: "V1", customer_name: "M", customer_email: "m@x", asset_make: "Swift", asset_registration: "KA1", asset_age_years: 1, claims_last_3_years: 0 });
    await quotesApi.submit(7);
    await quotesApi.decide(7, "approved", "STANDARD");
    expect(spy.mock.calls.map((c) => c[0] as string)).toEqual([
      "/api/quotes?status=draft&q=meera",
      "/api/quotes",
      "/api/quotes/7/submit",
      "/api/quotes/7/decision",
    ]);
    expect(JSON.parse(String(callInit(spy, 3).body))).toEqual({ decision: "approved", reason_code: "STANDARD" });
  });

  it("policies: list, get, issue and renew", async () => {
    const spy = stubFetch({ "/api/policies": () => jsonResponse([]) });
    await policiesApi.list();
    await policiesApi.get(3);
    await policiesApi.issue(9);
    await policiesApi.renew(3);
    expect(spy.mock.calls.map((c) => c[0] as string)).toEqual(["/api/policies", "/api/policies/3", "/api/policies/issue", "/api/policies/3/renew"]);
    expect(JSON.parse(String(callInit(spy, 2).body))).toEqual({ quote_id: 9 });
  });

  it("claims: full surface", async () => {
    const spy = stubFetch({ "/api/claims": () => jsonResponse([]) });
    const input = { policy_id: 1, incident_date: "2026-02-01", incident_location: "X", description: "desc here ok", claimant_name: "M", claimed_amount_cents: 100 };
    await claimsApi.list();
    await claimsApi.get(4);
    await claimsApi.create(input);
    await claimsApi.assess(4, 100, "approve", "COVERED");
    await claimsApi.approve(4);
    await claimsApi.pay(4, 50, "PAY-1");
    await claimsApi.history(4);
    expect(spy.mock.calls.map((c) => c[0] as string)).toEqual([
      "/api/claims",
      "/api/claims/4",
      "/api/claims",
      "/api/claims/4/assess",
      "/api/claims/4/approve",
      "/api/claims/4/payments",
      "/api/claims/4/history",
    ]);
    expect(JSON.parse(String(callInit(spy, 3).body))).toEqual({ assessed_amount_cents: 100, recommendation: "approve", reason_code: "COVERED" });
    expect(JSON.parse(String(callInit(spy, 5).body))).toEqual({ amount_cents: 50, reference: "PAY-1" });
  });

  it("dashboard and audit: audit filters by entity type only when provided", async () => {
    const spy = stubFetch({
      "/api/dashboard": () => jsonResponse({}),
      "/api/audit": () => jsonResponse([]),
    });
    await dashboardApi.get();
    await auditApi.list();
    await auditApi.list("all");
    await auditApi.list("claim", 25);
    expect(spy.mock.calls.map((c) => c[0] as string)).toEqual([
      "/api/dashboard",
      "/api/audit?limit=100",
      "/api/audit?limit=100",
      "/api/audit?limit=25&entity_type=claim",
    ]);
  });

  it("stubFetch rejects unstubbed routes", async () => {
    stubFetch({});
    await expect(api("/missing")).rejects.toThrow("unstubbed fetch");
  });
});

describe("helpers", () => {
  it("jsonResponse builds a JSON response", async () => {
    const res = jsonResponse({ a: 1 }, 201);
    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toEqual({ a: 1 });
  });
});

