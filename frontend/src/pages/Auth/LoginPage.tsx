import { useState, type FormEvent, useEffect } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { AlertCircle, Building2, ShieldCheck, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { ThemeToggle } from "@/components/layout/theme-provider";
import { Logo } from "@/components/common/logo";
import { useAuth } from "@/hooks/useAuth";
import { humanizeError } from "@/services/frappe";
import { APPS } from "@/app/apps";

// Real-estate login: only this product's modules (real estate + land acquisition) — not the generic ERP apps
// (POS, hospital, production …) the shared APPS list also carries.
const LOGIN_GROUPS = new Set(["Real Estate", "Land Acquisition"]);
const loginApps = APPS.filter((app) => !app.hideOnLogin && LOGIN_GROUPS.has(String(app.group)));
// Names that would not fit inside a hexagon get a short form on the login page (the Desktop keeps the full names).
const SHORT_LABEL: Record<string, string> = {
  "Help & guides": "Help", "Zarmeen Gardens": "Dashboard", "Sellers & Payments": "Sellers", "Seller Payments": "Payments",
  "Plot Adjustments": "Plot Adjust.", "Sales Operations": "Operations", "Development & Costs": "Development",
  "Customer Care": "Customers", "Land Overview": "Land", "Due Diligence": "Diligence",
};

// Honeycomb: pointy-top hexagons in rows of 8 / 7 / 8 (odd rows shifted half a tile), the brand tile in the centre of the
// middle row — 22 real-estate modules + 1 brand tile fill it exactly; extra modules start a new 8-row.
type LoginTile = (typeof loginApps)[number] | "logo";
function honeycomb(apps: typeof loginApps): LoginTile[][] {
  const tiles: LoginTile[] = [...apps];
  tiles.splice(Math.min(8 + 3, tiles.length), 0, "logo");
  const rows: LoginTile[][] = [];
  for (let i = 0, r = 0; i < tiles.length; r++) {
    const size = r % 2 === 0 ? 8 : 7;
    rows.push(tiles.slice(i, i + size));
    i += size;
  }
  return rows;
}
const HEX_ROWS = honeycomb(loginApps);

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Your data, your ERPNext",
    description: "Nothing leaves your Frappe backend. Permissions are enforced server-side, always.",
  },
  {
    icon: RefreshCw,
    title: "Live, not cached",
    description: "Every screen reads and writes straight through to your ERPNext instance in real time.",
  },
];

/**
 * Login screen. Uses Frappe session cookies via form-encoded /api/method/login
 * (proxied by Vite to ERPNext). No API keys live in the browser.
 */
export function LoginPage() {
  const { login, isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const from = (location.state as { from?: string } | null)?.from || "/home";
  // Frappe sends unauthenticated desk / roster requests here as /login?redirect-to=/desk/... — after login go back
  // there with a full page load (they're Frappe pages, not React routes).
  const redirectTo = new URLSearchParams(location.search).get("redirect-to") ?? "";
  const toFrappe = /^\/(desk|app|hr\/roster|printview)(\/|$|\?)/.test(redirectTo) ? redirectTo : "";

  // Already signed in (or just finished login) — leave the login screen.
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      if (toFrappe) {
        window.location.replace(toFrappe);
        return;
      }
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, isLoading, navigate, from, toFrappe]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      // Navigation is handled by the effect above once isAuthenticated flips.
    } catch (err) {
      setError(humanizeError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative grid min-h-screen grid-cols-1 overflow-hidden bg-background dark:bg-transparent lg:grid-cols-5">
      {/* Scoped glass card + drifting-orb treatment for this page only. */}
      <style>{`
        .login-glass {
          background: linear-gradient(135deg, hsl(var(--card) / 0.92), hsl(var(--card) / 0.78));
          backdrop-filter: blur(24px) saturate(160%);
          -webkit-backdrop-filter: blur(24px) saturate(160%);
          box-shadow: 0 30px 80px -28px hsl(var(--primary) / 0.28), 0 14px 36px -14px rgb(2 6 23 / 0.15);
        }
        .dark .login-glass {
          background: linear-gradient(135deg, rgb(255 255 255 / 0.06), rgb(255 255 255 / 0.03));
          box-shadow: 0 30px 80px -24px hsl(var(--primary) / 0.30), 0 14px 40px -14px rgb(2 6 23 / 0.55);
        }
        @keyframes login-orb-a { 0%, 100% { transform: translate3d(0,0,0) scale(1); } 50% { transform: translate3d(28px,-20px,0) scale(1.08); } }
        @keyframes login-orb-b { 0%, 100% { transform: translate3d(0,0,0) scale(1); } 50% { transform: translate3d(-24px,26px,0) scale(0.94); } }
        .login-orb-a { animation: login-orb-a 12s ease-in-out infinite; }
        .login-orb-b { animation: login-orb-b 14s ease-in-out infinite; }
        /* pointy-top honeycomb: --hw = tile width, height = width × 2/√3, rows overlap a quarter of the height */
        .hex-comb { --hw: 78px; --gap: -0.5px; }
        @media (min-width: 1280px) { .hex-comb { --hw: 90px; } }
        @media (min-width: 1536px) { .hex-comb { --hw: 104px; } }
        .hex-row { gap: var(--gap); }
        .hex-row + .hex-row { margin-top: calc(var(--hw) * -0.2887 + var(--gap) * 0.866); }
        .hex-row[data-odd] { margin-left: calc((var(--hw) + var(--gap)) / 2); }
        .hex-cell { width: var(--hw); height: calc(var(--hw) * 1.1547); flex-shrink: 0;
          clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
          background: linear-gradient(180deg, #ffffff 0%, #cbd5e1 55%, #94a3b8 100%); padding: 1.5px; transition: transform .2s ease; }
        /* 3D: each row casts a soft shadow; the edge is light on top and darker below, the face lit from the top-left */
        .hex-row { filter: drop-shadow(0 3px 4px rgba(15,23,42,.10)); }
        .hex-cell:hover { transform: translateY(-3px); }
        .hex-face { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
          clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
          background: radial-gradient(120% 90% at 30% 15%, #ffffff 0%, #f1f5f9 45%, #dde3ec 100%); }
        .hex-face--brand { background: radial-gradient(120% 90% at 30% 15%, #7dd3fc 0%, #0ea5e9 40%, #0369a1 100%); }
        .hex-cell:has(.hex-face--brand) { background: linear-gradient(180deg, #bae6fd 0%, #0284c7 60%, #075985 100%); }
        .hex-icon { width: calc(var(--hw) * 0.22); height: calc(var(--hw) * 0.22); }
        .hex-label { max-width: 80%; text-align: center; font-size: calc(var(--hw) * 0.118); font-weight: 600; line-height: 1.15;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .hex-face--brand .hex-label { white-space: normal; }
        .hex-chip { width: calc(var(--hw) * 0.4); height: calc(var(--hw) * 0.4); }
        /* dark: as on the MicroMax login — see-through tiles with a faint edge and a little air between them, coloured icon
           squares, light labels; the white brand tile with the logo in the centre */
        .dark .hex-comb { --gap: 4px; }
        .dark .hex-row { filter: drop-shadow(0 4px 6px rgba(0,0,0,.45)); }
        .dark .hex-cell { background: linear-gradient(180deg, rgba(255,255,255,.20) 0%, rgba(255,255,255,.06) 50%, rgba(255,255,255,.02) 100%); }
        .dark .hex-face { background: radial-gradient(120% 90% at 30% 12%, rgba(255,255,255,.08) 0%, rgba(255,255,255,.025) 45%, rgba(0,0,0,.18) 100%); }
        .dark .hex-cell:hover .hex-face { background: radial-gradient(120% 90% at 30% 12%, rgba(255,255,255,.14) 0%, rgba(255,255,255,.05) 50%, rgba(0,0,0,.10) 100%); }
        .dark .hex-cell--brand { background: linear-gradient(180deg, #ffffff 0%, #cbd5e1 100%); }
        .dark .hex-face--brand { background: radial-gradient(120% 90% at 30% 15%, #ffffff 0%, #f1f5f9 55%, #dbe3ec 100%); }
      `}</style>

      {/* Ambient glow — same teal/indigo/amber palette used app-wide in dark mode. */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="login-orb-a absolute -top-24 -left-16 h-[420px] w-[420px] rounded-full bg-primary/10 blur-[110px] dark:bg-primary/25" />
        <div className="login-orb-b absolute -bottom-28 right-[8%] h-[380px] w-[380px] rounded-full bg-indigo-400/10 blur-[110px] dark:bg-indigo-500/25" />
        <div className="absolute top-[38%] right-[28%] h-[260px] w-[260px] rounded-full bg-amber-400/5 blur-[100px] dark:bg-amber-400/10" />
      </div>

      <div className="absolute right-4 top-4 z-20">
        <ThemeToggle />
      </div>

      {/* LEFT — sign-in form */}
      <div className="relative z-10 flex flex-col justify-center px-6 py-12 sm:px-10 lg:col-span-2 lg:px-14 xl:px-20">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-6 flex flex-col items-center gap-3 text-center lg:items-start lg:text-left">
            <Logo className="h-13 w-auto" />
            <p className="text-sm text-muted-foreground">
              Sign in with your ERPNext account to continue.
            </p>
          </div>

          <Card className="login-glass border-0">
            <CardContent className="pt-5">
              <form onSubmit={onSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="username" required>
                    Email / Username
                  </Label>
                  <Input
                    id="username"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Administrator"
                    required
                    autoFocus
                  />
                </div>
                <div>
                  <Label htmlFor="password" required>
                    Password
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                  />
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-2.5 text-xs text-destructive">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                  Sign in
                </Button>
              </form>
            </CardContent>
          </Card>

          <p className="mt-4 text-center text-xs text-muted-foreground lg:text-left">
            Authentication, permissions and data are managed by ERPNext.
          </p>
        </div>
      </div>

      {/* RIGHT — module showcase (hidden below lg, matches the Desktop app grid) */}
      <div className="relative z-10 hidden overflow-hidden px-12 py-10 lg:col-span-3 lg:flex lg:flex-col lg:justify-center xl:px-16">
        <div className="mb-5 animate-fade-in">
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3.5 py-1.5">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
            </span>
            <span className="text-[11px] font-medium tracking-wide text-emerald-600 dark:text-emerald-400">
              ERPNext-Native
            </span>
          </span>
        </div>

        <h2 className="animate-fade-in text-[32px] font-semibold leading-[1.1] tracking-tight xl:text-[36px]">
          The all-in-one workspace for{" "}
          <span className="bg-gradient-to-r from-primary to-sky-500 bg-clip-text text-transparent">
            Housing Societies
          </span>
        </h2>
        <p className="mt-5 max-w-[440px] animate-fade-in text-[17px] leading-relaxed text-muted-foreground">
          Land acquisition, GPS society map, plot sales & installments, collections, society bills, WhatsApp customer care,
          development costs and documents — every step posted live to your ERPNext backend.
        </p>

        <div className="mt-6 flex animate-fade-in items-center gap-6">
          {[
            { value: String(loginApps.length), label: "modules" },
            { value: "React", label: "frontend" },
            { value: "ERPNext", label: "backend" },
            { value: "Live", label: "real-time sync" },
          ].map((s) => (
            <div key={s.label}>
              <div className="text-[22px] font-semibold tracking-tight">{s.value}</div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="mt-6 h-px bg-gradient-to-r from-border via-border to-transparent" />

        {/* Module grid — honeycomb of hexagonal tiles, one per APPS entry
            shown on the post-login Desktop page (minus anything that only
            makes sense once signed in, e.g. Account). */}
        <div className="hex-comb mt-8 animate-fade-in">
          {HEX_ROWS.map((row, rowIndex) => (
            <div key={rowIndex} className="hex-row flex" data-odd={rowIndex % 2 === 1 ? "" : undefined}>
              {row.map((tile) => {
                if (tile === "logo") {
                  return (
                    <div key="brand" title="Zarmeen Gardens" className="hex-cell hex-cell--brand">
                      <div className="hex-face hex-face--brand">
                        {/* light: blue tile with the scheme name; dark: white tile with the logo (as on the MicroMax login) */}
                        <Building2 className="hex-icon text-white dark:hidden" strokeWidth={1.75} />
                        <span className="hex-label text-white dark:hidden">Zarmeen<br />Gardens</span>
                        <Logo variant="mark" className="hidden h-[42%] w-auto dark:block" />
                      </div>
                    </div>
                  );
                }
                const app = tile;
                const Icon = app.icon;
                return (
                  <div key={app.id} title={app.label} className="hex-cell">
                    <div className="hex-face">
                      {/* light: blue outline icon; dark: the module's coloured icon square */}
                      <Icon className="hex-icon text-blue-600 dark:hidden" strokeWidth={1.75} />
                      <span className={`hex-chip hidden items-center justify-center rounded-lg dark:flex ${app.colorClass}`}><Icon className="size-[55%]" /></span>
                      <span className="hex-label text-slate-800 dark:font-medium dark:text-slate-200">{SHORT_LABEL[app.label] ?? app.label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className="mt-8 grid animate-fade-in grid-cols-1 gap-4 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="flex items-start gap-2.5">
              <f.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="text-sm font-medium">{f.title}</p>
                <p className="text-xs text-muted-foreground">{f.description}</p>
              </div>
            </div>
          ))}
        </div>

        <p className="mt-8 text-xs text-muted-foreground">
          Zarmeen Gardens Housing Scheme ·{" "}
          <Link to="/" className="font-medium text-primary hover:underline">
            Company profile &amp; modules
          </Link>
        </p>
      </div>
    </div>
  );
}