import type {
  AuditEvent,
  Claim,
  Dashboard,
  HistoryEvent,
  Policy,
  ProductVersion,
  Quote,
  User,
} from "./types";

const TOKEN_KEY = "insurance.token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* keep default */
    }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const authApi = {
  login: (email: string, password: string) =>
    api<{ token: string; user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => api<User>("/auth/me"),
};

export const productsApi = {
  list: () => api<ProductVersion[]>("/products"),
  create: (body: Omit<ProductVersion, "id" | "active">) =>
    api<ProductVersion>("/products", { method: "POST", body: JSON.stringify(body) }),
  patch: (versionCode: string, body: Partial<Pick<ProductVersion, "deductible_cents" | "base_premium_cents" | "od_limit_cents">>) =>
    api<ProductVersion>(`/products/${encodeURIComponent(versionCode)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
};

export interface QuoteInput {
  product_version_code: string;
  customer_name: string;
  customer_email: string;
  asset_make: string;
  asset_registration: string;
  asset_age_years: number;
  claims_last_3_years: number;
}

export interface ListParams {
  status?: string;
  q?: string;
}

export function queryString(params: ListParams): string {
  const qs = new URLSearchParams();
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.q?.trim()) qs.set("q", params.q.trim());
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export const quotesApi = {
  list: (params: ListParams = {}) => api<Quote[]>(`/quotes${queryString(params)}`),
  create: (body: QuoteInput) => api<Quote>("/quotes", { method: "POST", body: JSON.stringify(body) }),
  submit: (id: number) => api<Quote>(`/quotes/${id}/submit`, { method: "POST" }),
  decide: (id: number, decision: string, reason_code: string) =>
    api<Quote>(`/quotes/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, reason_code }),
    }),
};

export const policiesApi = {
  list: (params: ListParams = {}) => api<Policy[]>(`/policies${queryString(params)}`),
  get: (id: number) => api<Policy>(`/policies/${id}`),
  issue: (quote_id: number) => api<Policy>("/policies/issue", { method: "POST", body: JSON.stringify({ quote_id }) }),
  renew: (id: number) => api<Policy>(`/policies/${id}/renew`, { method: "POST" }),
};

export interface ClaimInput {
  policy_id: number;
  incident_date: string;
  incident_location: string;
  description: string;
  claimant_name: string;
  claimed_amount_cents: number;
}

export const claimsApi = {
  list: (params: ListParams = {}) => api<Claim[]>(`/claims${queryString(params)}`),
  get: (id: number) => api<Claim>(`/claims/${id}`),
  create: (body: ClaimInput) => api<Claim>("/claims", { method: "POST", body: JSON.stringify(body) }),
  assess: (id: number, assessed_amount_cents: number, recommendation: string, reason_code: string) =>
    api<Claim>(`/claims/${id}/assess`, {
      method: "POST",
      body: JSON.stringify({ assessed_amount_cents, recommendation, reason_code }),
    }),
  approve: (id: number) => api<Claim>(`/claims/${id}/approve`, { method: "POST" }),
  pay: (id: number, amount_cents: number, reference: string) =>
    api<Claim>(`/claims/${id}/payments`, {
      method: "POST",
      body: JSON.stringify({ amount_cents, reference }),
    }),
  history: (id: number) => api<HistoryEvent[]>(`/claims/${id}/history`),
};

export const dashboardApi = {
  get: () => api<Dashboard>("/dashboard"),
};

export const auditApi = {
  list: (entityType?: string, limit = 100) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (entityType && entityType !== "all") qs.set("entity_type", entityType);
    return api<AuditEvent[]>(`/audit?${qs.toString()}`);
  },
};
