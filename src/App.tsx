import { useCallback, useEffect, useState } from "react";
import { authApi, getToken, setToken } from "./api";
import type { User } from "./types";
import { Logo, StatusChip } from "./components/ui";
import { Icon, type IconName } from "./components/icons";
import { DashboardPage, type View } from "./pages/Dashboard";
import { ProductsPage } from "./pages/Products";
import { QuotesPage } from "./pages/Quotes";
import { PoliciesPage } from "./pages/Policies";
import { ClaimsPage } from "./pages/Claims";
import { AuditPage } from "./pages/Audit";

const DEMO_ACCOUNTS: Array<[string, string]> = [
  ["Admin", "admin@demo.test"],
  ["Underwriter", "underwriter@demo.test"],
  ["Broker", "broker@demo.test"],
  ["Ops", "ops@demo.test"],
  ["Intake", "intake@demo.test"],
  ["Assessor", "assessor@demo.test"],
  ["Approver", "approver@demo.test"],
  ["Auditor", "auditor@demo.test"],
];

const NAV: Array<{ id: View; label: string; icon: IconName }> = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  { id: "products", label: "Products", icon: "products" },
  { id: "quotes", label: "Quotes", icon: "quotes" },
  { id: "policies", label: "Policies", icon: "policies" },
  { id: "claims", label: "Claims", icon: "claims" },
  { id: "audit", label: "Audit", icon: "audit" },
];

function LoginScreen({ onLogin }: { onLogin: (user: User, token: string) => void }) {
  const [email, setEmail] = useState("broker@demo.test");
  const [password, setPassword] = useState("secret123");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await authApi.login(email, password);
      onLogin(result.user, result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-navy p-10 text-white lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-teal/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-blue/20 blur-3xl" />
        <Logo light />
        <div>
          <h1 className="font-display text-5xl font-semibold leading-tight">
            Motor insurance,
            <br />
            with the maths
            <br />
            on show.
          </h1>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-white/80">
            Every premium explains itself. Every claim shows its settlement working. Every decision carries a reason
            code and a name.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          {[
            ["365", "day terms"],
            ["8", "roles, enforced"],
            ["100%", "audited decisions"],
          ].map(([value, label]) => (
            <div key={label} className="rounded-xl border border-white/20 bg-white/10 px-3 py-4">
              <p className="font-display text-3xl font-semibold">{value}</p>
              <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-white/70">{label}</p>
            </div>
          ))}
        </div>
      </aside>

      <main className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="card w-full max-w-md space-y-5 p-6 sm:p-8">
          <div className="lg:hidden">
            <Logo />
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold">Sign in</h2>
            <p className="mt-1 text-sm text-ink-soft">Demo password for every account is <code className="font-semibold text-ink">secret123</code>.</p>
          </div>

          {error && (
            <div className="rounded-xl border border-[#f5c6c1] bg-red-soft px-4 py-3 text-sm font-medium text-red" role="alert">
              {error}
            </div>
          )}

          <label className="block">
            <span className="label">Email</span>
            <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="block">
            <span className="label">Password</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>

          <button className="btn-primary w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>

          <div>
            <p className="label">Try a role</p>
            <div className="flex flex-wrap gap-2">
              {DEMO_ACCOUNTS.map(([label, account]) => (
                <button
                  key={account}
                  type="button"
                  onClick={() => setEmail(account)}
                  className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
                    email === account ? "border-teal bg-teal-soft text-teal-deep" : "border-line bg-white hover:bg-paper"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<View>("dashboard");

  const restore = useCallback(async () => {
    if (!getToken()) return;
    try {
      setUser(await authApi.me());
    } catch {
      setToken(null);
    }
  }, []);

  useEffect(() => {
    void restore();
  }, [restore]);

  if (!user) {
    return (
      <LoginScreen
        onLogin={(nextUser, token) => {
          setToken(token);
          setUser(nextUser);
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Navy sidebar shell: dark, quiet, with a teal active indicator. */}
      <aside className="shrink-0 bg-navy text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:flex-col">
        <div className="flex items-center justify-between px-5 py-4 lg:px-6 lg:pt-6">
          <button onClick={() => setView("dashboard")} aria-label="Go to dashboard">
            <Logo light size={30} />
          </button>
          <span className="hidden rounded-full border border-navy-line bg-navy-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-white/60 lg:block">
            v1.0
          </span>
        </div>

        <p className="hidden px-6 pb-2 pt-6 text-[11px] font-bold uppercase tracking-[0.14em] text-white/40 lg:block">Workspace</p>
        <nav className="flex items-center gap-1 overflow-x-auto px-3 py-3 lg:block lg:space-y-1 lg:px-3" aria-label="Primary">
          {NAV.map((item) => (
            <button
              key={item.id}
              onClick={() => setView(item.id)}
              aria-current={view === item.id ? "page" : undefined}
              className={`relative flex shrink-0 items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition ${
                view === item.id ? "bg-navy-3 text-white" : "text-white/60 hover:bg-navy-2 hover:text-white"
              }`}
            >
              {view === item.id && (
                <span className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-teal-bright" aria-hidden="true" />
              )}
              <Icon name={item.icon} size={18} className="shrink-0" />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="mt-auto hidden border-t border-navy-line px-6 py-5 lg:block">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-bright to-teal-deep text-sm font-bold text-white">
              {user.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold leading-tight">{user.name}</p>
              <p className="mt-0.5 truncate text-xs text-white/55">{user.email}</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            <StatusChip status={user.role} />
            <button
              onClick={() => {
                setToken(null);
                setUser(null);
              }}
              className="text-sm font-semibold text-white/70 transition hover:text-white"
            >
              Sign out
            </button>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-white/45">
            Demo environment. Amounts in dollars, stored as integer cents.
          </p>
        </div>
      </aside>

      {/* Mobile / small-screen identity + sign out (sidebar profile is lg-only). */}
      <div className="flex items-center justify-between border-b border-line bg-cream px-4 py-2.5 lg:hidden">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-teal-bright to-teal-deep text-sm font-bold text-white">
            {user.name.charAt(0).toUpperCase()}
          </span>
          <div className="leading-tight">
            <p className="text-sm font-semibold">{user.name}</p>
            <p className="text-xs text-ink-soft">{user.email}</p>
          </div>
        </div>
        <button
          className="btn-ghost !px-3.5 !py-2 text-sm"
          onClick={() => {
            setToken(null);
            setUser(null);
          }}
        >
          Sign out
        </button>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <main key={view} className="animate-rise mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {view === "dashboard" && <DashboardPage userRole={user.role} onNavigate={setView} />}
          {view === "products" && <ProductsPage userRole={user.role} />}
          {view === "quotes" && <QuotesPage userRole={user.role} />}
          {view === "policies" && <PoliciesPage userRole={user.role} />}
          {view === "claims" && <ClaimsPage userRole={user.role} />}
          {view === "audit" && <AuditPage />}
        </main>

        <footer className="border-t border-line py-5">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
            <Logo size={26} />
            <p className="text-sm text-ink-soft">ShieldSure motor insurance — demo environment. All amounts in dollars, stored as integer cents.</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
