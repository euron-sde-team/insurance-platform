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
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-teal-deep p-10 text-white lg:flex">
        <Logo />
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
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="block">
            <span className="label">Password</span>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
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
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-line bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button onClick={() => setView("dashboard")} aria-label="Go to dashboard">
            <Logo />
          </button>
          <nav className="flex flex-wrap items-center gap-1" aria-label="Primary">
            {NAV.map((item) => (
              <button
                key={item.id}
                onClick={() => setView(item.id)}
                className={`rounded-full px-3.5 py-2 text-sm font-semibold transition ${
                  view === item.id ? "bg-teal text-white" : "text-ink-soft hover:bg-paper hover:text-ink"
                }`}
              >
                <Icon name={item.icon} size={16} className="mr-1.5 inline-block align-[-3px]" />
                {item.label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-semibold leading-tight">{user.name}</p>
              <p className="mt-0.5"><StatusChip status={user.role} /></p>
            </div>
            <button
              className="btn-ghost !py-2 !px-3.5 text-sm"
              onClick={() => {
                setToken(null);
                setUser(null);
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {view === "dashboard" && <DashboardPage userRole={user.role} onNavigate={setView} />}
        {view === "products" && <ProductsPage userRole={user.role} />}
        {view === "quotes" && <QuotesPage userRole={user.role} />}
        {view === "policies" && <PoliciesPage userRole={user.role} />}
        {view === "claims" && <ClaimsPage userRole={user.role} />}
        {view === "audit" && <AuditPage />}
      </main>

      <footer className="border-t border-line py-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <Logo size={26} />
          <p className="text-sm text-ink-soft">ShieldSure motor insurance — demo environment. All amounts in dollars, stored as integer cents.</p>
        </div>
      </footer>
    </div>
  );
}
