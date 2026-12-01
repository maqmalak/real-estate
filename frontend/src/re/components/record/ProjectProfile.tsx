/**
 * Housing-scheme profile (RE Project form and list): land, sell-through, collections and development progress at a glance —
 * progress rings, KPI cards, an inventory bar, block-wise progress, a 12-month sales vs collection chart, land use,
 * development works and computed insights. Server: realestate.spa.project_profile (agents see their own sales only).
 */
import { useQuery } from "@tanstack/react-query";
import {
  Building2, HandCoins, Hammer, Landmark, LandPlot, MapPin, Package, TrendingUp, Wallet,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { axisShort, C, ChartCard, ChartTip, Highlights, MiniKpi, STATUS_TONE, useChartTheme, useLegendToggle, type Highlight } from "@/re/components/analytics/kit";
import { Skeleton } from "@/re/components/ui/skeleton";
import { get, getList } from "@/re/lib/api";
import { money, num } from "@/re/lib/format";
import { cn } from "@/re/lib/utils";
import { useTheme } from "@/re/providers/theme";

interface StatusRow { status: string; n: number; value: number; marla: number }
interface BlockRow { name: string; block_name: string; block_type: string; planned_plots: number; color: string | null; area_kanal: number; plots: number; sold: number; available: number; held: number; stock_value: number }
interface Sales { bookings: number; net_sales: number; paid: number; outstanding: number; overdue: number; overdue_count: number; possessions: number; discount: number }
interface Month { month: string; bookings: number; sales: number; collected: number }
interface Feature { category: string; n: number; pct: number; done: number; wip: number; cost: number }
interface Work { name: string; project_name: string; status: string; percent_complete: number; expected_end_date: string | null }
interface LandUse { category: string; label: string; percent: number; area_kanal: number; details?: string | null }
interface LandAcq { khasras: number; total_kanal: number; acquired_kanal: number; process_kanal: number; disputed: number; payable: number }
export interface Profile {
  land?: LandAcq;
  project: { name: string; project_name: string; location: string | null; company: string | null; total_area_kanal: number; boundary_area_kanal: number; land_use: LandUse[] };
  plots: StatusRow[]; blocks: BlockRow[]; sales: Sales; months: Month[]; features: Feature[]; works: Work[];
  development_pct: number | null; scope: { agent: boolean; name: string | null };
}

const SOLD = ["Booked", "Sold", "Possession Given"];
const ORDER = ["Available", "Hold", "Reserved", "Booked", "Sold", "Possession Given", "Blocked"];
const LAND = [C.blue, C.emerald, C.violet, C.amber, C.slate, C.rose, C.sky, C.orange, C.teal];
export const n0 = (v: unknown) => Number(v ?? 0);
export const pct = (a: number, b: number) => (b > 0 ? (a * 100) / b : 0);
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short" });

export function useProjectProfile(project: string | undefined) {
  return useQuery({
    queryKey: ["project-profile", project],
    queryFn: () => get<Profile>("realestate.spa.project_profile", { project: project ?? "" }),
    enabled: Boolean(project),
    staleTime: 60_000,
  });
}

/** Derived numbers shared by the full profile and the compact list card. */
function derive(d: Profile) {
  const total = d.plots.reduce((a, r) => a + n0(r.n), 0);
  const sold = d.plots.filter((r) => SOLD.includes(r.status)).reduce((a, r) => a + n0(r.n), 0);
  const avail = d.plots.find((r) => r.status === "Available");
  const s = d.sales;
  return {
    total, sold, sellThrough: pct(sold, total), available: n0(avail?.n), stockValue: n0(avail?.value),
    collection: pct(n0(s.paid), n0(s.net_sales)), dev: d.development_pct,
  };
}

// ------------------------------------------------------------------ rings
export function Ring({ value, label, sub, color, size = 108 }: { value: number | null; label: string; sub?: string; color: string; size?: number }) {
  const r = 42, c = 2 * Math.PI * r, v = Math.max(0, Math.min(value ?? 0, 100));
  const gid = `ring${useId().replace(/:/g, "")}`;
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="-rotate-90" width={size} height={size} aria-hidden>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.65} />
              <stop offset="100%" stopColor={color} />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r={r} fill="none" stroke="hsl(var(--muted))" strokeWidth="9" />
          <title>{label}</title>
          {v > 0 && <circle cx="50" cy="50" r={r} fill="none" stroke={`url(#${gid})`} strokeWidth="9" strokeLinecap="round"
            strokeDasharray={`${(v / 100) * c} ${c}`} className="transition-[stroke-dasharray] duration-700" />}
        </svg>
        <span className={cn("absolute inset-0 grid place-items-center font-bold tabular-nums", size < 60 ? "text-[11px]" : "text-xl")} style={{ color }}>
          {value === null ? "—" : `${v.toFixed(0)}%`}
        </span>
      </div>
      {size >= 60 && <p className="text-xs font-semibold">{label}</p>}
      {sub && <p className="-mt-1 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function Bar100({ value, color, className }: { value: number; color: string; className?: string }) {
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-muted", className)}>
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(0, Math.min(value, 100))}%`, background: `linear-gradient(90deg, ${color}aa, ${color})` }} />
    </div>
  );
}

export function Panel({ title, sub, icon: Icon, children, className, action }: { title: string; sub?: string; icon: typeof Package; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-5 shadow-sm", className)}>
      <header className="mb-4 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-4" /></span>
          <div>
            <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
            {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
          </div>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

// ------------------------------------------------------------------ insights
function insights(d: Profile, k: ReturnType<typeof derive>): Highlight[] {
  const out: Highlight[] = [];
  out.push({ tone: k.sellThrough >= 50 ? "good" : "info", text: `${k.sellThrough.toFixed(0)}% sold — ${num(k.sold)} of ${num(k.total)} plots; ${num(k.available)} still available worth ${money(k.stockValue, { compact: true })}.` });
  const best = [...d.blocks].filter((b) => b.plots > 0).sort((a, b) => pct(b.sold, b.plots) - pct(a.sold, a.plots));
  if (best.length > 1) {
    const top = best[0], low = best[best.length - 1];
    out.push({ tone: "good", text: `${top.block_name} sells fastest (${pct(top.sold, top.plots).toFixed(0)}% sold); ${low.block_name} is slowest at ${pct(low.sold, low.plots).toFixed(0)}%.` });
  }
  out.push({ tone: k.collection >= 60 ? "good" : "warn", text: `Collected ${money(d.sales.paid, { compact: true })} of ${money(d.sales.net_sales, { compact: true })} sold (${k.collection.toFixed(0)}%).` });
  if (n0(d.sales.overdue) > 0) {
    out.push({ tone: "bad", text: `${num(d.sales.overdue_count)} bookings are overdue by ${money(d.sales.overdue, { compact: true })} — ${pct(n0(d.sales.overdue), n0(d.sales.outstanding)).toFixed(0)}% of the outstanding balance.` });
  }
  const recent = d.months.slice(-3), prev = d.months.slice(-6, -3);
  const sum = (a: Month[], f: keyof Month) => a.reduce((t, m) => t + n0(m[f]), 0);
  if (sum(prev, "bookings") > 0) {
    const ch = pct(sum(recent, "bookings") - sum(prev, "bookings"), sum(prev, "bookings"));
    out.push({ tone: ch >= 0 ? "good" : "warn", text: `Bookings in the last 3 months are ${ch >= 0 ? "up" : "down"} ${Math.abs(ch).toFixed(0)}% on the 3 months before (${sum(recent, "bookings")} vs ${sum(prev, "bookings")}).` });
  }
  const slow = [...d.features].sort((a, b) => a.pct - b.pct)[0];
  if (slow && slow.pct < 100) out.push({ tone: slow.pct < 60 ? "warn" : "info", text: `${slow.category} is the least complete development head at ${slow.pct.toFixed(0)}% (${num(slow.wip)} in progress).` });
  return out;
}

// ------------------------------------------------------------------ full profile (form)
export function ProjectProfile({ project }: { project: string | undefined }) {
  const { data: d, isLoading, error } = useProjectProfile(project);
  const { dark } = useTheme();
  const t = useChartTheme(dark);
  const lt = useLegendToggle();
  if (!project) return null;
  if (error) return <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{(error as Error).message}</p>;
  if (isLoading || !d) {
    return <div className="space-y-4"><Skeleton className="h-44 rounded-2xl" /><div className="grid gap-3 sm:grid-cols-3"><Skeleton className="h-32 rounded-2xl" /><Skeleton className="h-32 rounded-2xl" /><Skeleton className="h-32 rounded-2xl" /></div></div>;
  }
  const k = derive(d);
  const s = d.sales;
  const plotRows = [...d.plots].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const landTotal = d.project.land_use.reduce((a, r) => a + n0(r.percent), 0) || 100;

  return (
    <div className="space-y-5">
      {/* hero */}
      <section className="relative overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/[0.12] via-transparent to-emerald-500/[0.08]" />
        <div aria-hidden className="pointer-events-none absolute -left-20 -top-28 size-72 rounded-full bg-primary/15 blur-3xl" />
        <div className="relative grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="min-w-0 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Scheme profile{d.scope.agent ? " · my sales" : ""}</p>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{d.project.project_name}</h2>
            <div className="flex flex-wrap gap-2 text-xs">
              {d.project.location && <Chip icon={MapPin}>{d.project.location}</Chip>}
              {d.project.company && <Chip icon={Landmark}>{d.project.company}</Chip>}
              <Chip icon={LandPlot}>{num(d.project.total_area_kanal || d.project.boundary_area_kanal)} kanal</Chip>
              <Chip icon={Building2}>{d.blocks.length} blocks · {num(k.total)} plots</Chip>
            </div>
            {/* inventory bar */}
            <div className="space-y-2 pt-1">
              <div className="flex h-3 overflow-hidden rounded-full bg-muted ring-1 ring-inset ring-border">
                {plotRows.map((r) => (
                  <div key={r.status} title={`${r.status}: ${r.n}`} className="h-full transition-all first:rounded-l-full last:rounded-r-full"
                    style={{ width: `${pct(n0(r.n), k.total)}%`, background: STATUS_TONE[r.status] ?? C.slate }} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {plotRows.map((r) => (
                  <Link key={r.status} to={`/re/d/re-plot?status=${encodeURIComponent(r.status)}`} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                    <span className="size-2 rounded-full" style={{ background: STATUS_TONE[r.status] ?? C.slate }} />
                    {r.status} <b className="tabular-nums text-foreground">{num(r.n)}</b>
                  </Link>
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-5 sm:gap-7">
            <Ring value={k.sellThrough} label="Sold" sub={`${num(k.sold)} / ${num(k.total)} plots`} color={C.indigo} />
            <Ring value={k.collection} label="Collected" sub={money(s.paid, { compact: true })} color={C.emerald} />
            <Ring value={k.dev} label="Development" sub={`${d.features.reduce((a, f) => a + n0(f.done), 0)} works done`} color={C.amber} />
          </div>
        </div>
      </section>

      <ProjectStand d={d} k={k} landTotal={landTotal} />

      {/* KPIs — compact */}
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <MiniKpi icon={TrendingUp} label="Net sales" value={money(s.net_sales, { compact: true })} sub={`${num(s.bookings)} bookings · ${money(s.discount, { compact: true })} discount`} color={C.indigo} />
        <MiniKpi icon={Wallet} label="Collected" value={money(s.paid, { compact: true })} sub={`${k.collection.toFixed(0)}% of sales`} progress={k.collection} color={C.emerald} />
        <MiniKpi icon={HandCoins} label="Outstanding" value={money(s.outstanding, { compact: true })} sub={`overdue ${money(s.overdue, { compact: true })} · ${num(s.overdue_count)} bookings`} color={C.amber} alert={n0(s.overdue) > 0} />
        <MiniKpi icon={Package} label="Unsold stock" value={money(k.stockValue, { compact: true })} sub={`${num(k.available)} plots available`} progress={pct(k.available, k.total)} color={C.blue} to="/re/d/re-plot?status=Available" />
      </div>

      <Highlights items={insights(d, k)} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <ChartCard title="Sales vs collections" sub="Last 12 months — bookings value (bars) and receipts (line)">
          <ResponsiveContainer>
            <ComposedChart data={d.months.map((m) => ({ ...m, label: monthLabel(m.month) }))} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <defs>
                <linearGradient id="pp-sales" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.indigo} /><stop offset="100%" stopColor={C.violet} stopOpacity={0.55} /></linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis dataKey="label" tick={t.tick} stroke={t.axis} tickLine={false} axisLine={false} />
              <YAxis tickFormatter={axisShort} tick={t.tick} stroke={t.axis} tickLine={false} axisLine={false} width={48} />
              <Tooltip content={<ChartTip />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }} />
              {lt.legend}
              {lt.series([
                <Bar key="sales" dataKey="sales" name="Sales" fill="url(#pp-sales)" radius={[6, 6, 0, 0]} maxBarSize={34} />,
                <Line key="collected" dataKey="collected" name="Collected" stroke={C.emerald} strokeWidth={2.5} dot={{ r: 3, fill: C.emerald }} type="monotone" />,
              ])}
            </ComposedChart>
          </ResponsiveContainer>
        </ChartCard>

        <LandUsePanel rows={d.project.land_use} total={landTotal} planned={n0(d.project.total_area_kanal)} />
      </div>

      {/* development */}
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Development progress" sub="Infrastructure features by category" icon={Hammer}
          action={k.dev !== null && <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">{k.dev.toFixed(0)}% overall</span>}>
          <ul className="space-y-3.5">
            {d.features.map((f, i) => (
              <li key={f.category}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">{f.category}</span>
                  <span className="text-xs text-muted-foreground"><b className="text-foreground">{num(f.done)}</b>/{num(f.n)} done{n0(f.wip) > 0 && ` · ${num(f.wip)} in progress`} · <b className="text-foreground">{n0(f.pct).toFixed(0)}%</b></span>
                </div>
                <Bar100 value={n0(f.pct)} color={[C.teal, C.amber, C.violet, C.sky, C.rose][i % 5]} />
              </li>
            ))}
            {!d.features.length && <li className="text-sm text-muted-foreground">No tracked infrastructure yet.</li>}
          </ul>
        </Panel>
        <BlockPanel blocks={d.blocks} sellThrough={k.sellThrough} />
      </div>
    </div>
  );
}

type Verdict = "done" | "good" | "watch" | "early";
const VERDICT: Record<Verdict, { label: string; ring: string; chip: string; dot: string }> = {
  done: { label: "Done", ring: "border-emerald-500 bg-emerald-500 text-white", chip: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-500" },
  good: { label: "On track", ring: "border-sky-500 bg-sky-500 text-white", chip: "bg-sky-500/10 text-sky-700 dark:text-sky-400", dot: "bg-sky-500" },
  watch: { label: "Needs attention", ring: "border-amber-500 bg-amber-500 text-white", chip: "bg-amber-500/10 text-amber-700 dark:text-amber-400", dot: "bg-amber-500" },
  early: { label: "Early", ring: "border-slate-400 bg-background text-slate-500", chip: "bg-slate-500/10 text-slate-600 dark:text-slate-400", dot: "bg-slate-400" },
};

/** "Where the project stands": the scheme's journey — land → plan → sales → collections → development → possession — each
 *  step with a plain verdict and one sentence, and a one-line overall summary on top. */
function ProjectStand({ d, k, landTotal }: { d: Profile; k: ReturnType<typeof derive>; landTotal: number }) {
  const s = d.sales;
  const planned = n0(d.project.total_area_kanal || d.project.boundary_area_kanal);
  const land = d.land;
  // acquired against every khasra targeted (the project's own land plus the next phase), as on the land page
  const landTarget = land ? Math.max(land.total_kanal, planned) : 0;
  const landPct = land && landTarget ? Math.min(100, (land.acquired_kanal / landTarget) * 100) : null;
  const projectLandDone = Boolean(land && planned && land.acquired_kanal + 0.01 >= planned);
  const dev = k.dev ?? 0;
  const overdueShare = n0(s.outstanding) ? (n0(s.overdue) / n0(s.outstanding)) * 100 : 0;
  const possessionPct = k.sold ? (n0(s.possessions) / k.sold) * 100 : 0;
  const steps: { title: string; pct: number | null; verdict: Verdict; text: string }[] = [
    {
      title: "Land", pct: landPct,
      verdict: landPct === null ? "early" : landPct >= 99 ? "done" : projectLandDone || (land && land.acquired_kanal + land.process_kanal >= planned) ? "good" : "watch",
      text: land
        ? `${land.acquired_kanal.toFixed(1)} K / ${landTarget.toFixed(1)} K acquired · ${projectLandDone ? `project land ${planned.toFixed(1)} K fully acquired ✓` : `project land ${Math.round((land.acquired_kanal / (planned || 1)) * 100)}% acquired`}${land.process_kanal ? ` · ${land.process_kanal.toFixed(1)} K in process` : ""}${land.disputed ? ` · ${land.disputed} disputed` : ""}`
        : "No khasras linked to this scheme",
    },
    {
      title: "Plan", pct: Math.min(100, landTotal),
      verdict: Math.abs(landTotal - 100) < 0.5 && d.blocks.length ? "done" : "watch",
      text: `Land use ${landTotal.toFixed(0)}% planned · ${d.blocks.length} blocks · ${num(k.total)} plots`,
    },
    {
      title: "Sales", pct: k.sellThrough,
      verdict: k.sellThrough >= 90 ? "done" : k.sellThrough >= 25 ? "good" : k.sellThrough > 0 ? "watch" : "early",
      text: `${num(k.sold)} of ${num(k.total)} plots sold · ${num(k.available)} left (${money(k.stockValue, { compact: true })})`,
    },
    {
      title: "Collections", pct: k.collection,
      verdict: k.collection >= 98 ? "done" : overdueShare > 10 ? "watch" : s.bookings ? "good" : "early",
      text: `${money(s.paid, { compact: true })} of ${money(s.net_sales, { compact: true })} received${n0(s.overdue) ? ` · ${num(s.overdue_count)} overdue (${money(s.overdue, { compact: true })})` : " · nothing overdue"}`,
    },
    {
      title: "Development", pct: k.dev,
      verdict: k.dev === null ? "early" : dev >= 95 ? "done" : dev >= 50 ? "good" : "watch",
      text: k.dev === null ? "No works tracked yet" : `${dev.toFixed(0)}% built · ${d.features.reduce((a, f) => a + n0(f.done), 0)} works done, ${d.features.reduce((a, f) => a + n0(f.wip), 0)} in progress`,
    },
    {
      title: "Possession", pct: possessionPct,
      verdict: possessionPct >= 90 ? "done" : possessionPct >= 25 ? "good" : "early",
      text: `${num(s.possessions)} of ${num(k.sold)} sold plots handed over`,
    },
  ];
  // the step the scheme is working on now: the first that is not done
  const current = steps.findIndex((x) => x.verdict !== "done");
  const watch = steps.filter((x) => x.verdict === "watch").map((x) => x.title.toLowerCase());
  const headline = [
    landPct === null ? null : projectLandDone ? `The project's land is in hand (${landPct.toFixed(0)}% of all targeted land)` : `${landPct.toFixed(0)}% of the targeted land is acquired`,
    `${k.sellThrough.toFixed(0)}% of plots are sold`,
    `${k.collection.toFixed(0)}% of sales are collected`,
    k.dev !== null ? `development is ${dev.toFixed(0)}% complete` : null,
  ].filter(Boolean).join(", ");
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Where the project stands</p>
          <p className="mt-1 text-sm">
            {headline}.{" "}
            {watch.length ? <span className="font-medium text-amber-700 dark:text-amber-400">Watch: {watch.join(", ")}.</span>
              : <span className="font-medium text-emerald-700 dark:text-emerald-400">Nothing needs attention.</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
          {(Object.keys(VERDICT) as Verdict[]).map((v) => (
            <span key={v} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5", VERDICT[v].chip)}><i className={cn("size-1.5 rounded-full", VERDICT[v].dot)} />{VERDICT[v].label}</span>
          ))}
        </div>
      </div>
      <ol className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {steps.map((x, i) => {
          const v = VERDICT[x.verdict];
          return (
            <li key={x.title} className={cn("relative rounded-xl border p-3 transition", i === current ? "border-primary/50 bg-primary/[0.04] shadow-sm ring-1 ring-primary/20" : "bg-background/60")}>
              {i < steps.length - 1 && <span aria-hidden className="absolute -right-3 top-6 hidden h-0.5 w-3 bg-border xl:block" />}
              <div className="flex items-center gap-2">
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border-2 text-xs font-bold", v.ring)}>{x.verdict === "done" ? "✓" : i + 1}</span>
                <p className="min-w-0 flex-1 truncate text-sm font-semibold leading-tight">{x.title}</p>
              </div>
              <div className="mt-2 flex items-end justify-between gap-2">
                <span className={cn("truncate rounded-full px-1.5 py-px text-[10px] font-semibold", v.chip)}>{i === current ? `Now · ${v.label}` : v.label}</span>
                {x.pct !== null && <span className="text-xl font-bold leading-none tabular-nums">{Math.round(x.pct)}%</span>}
              </div>
              {x.pct !== null && <Bar100 value={x.pct} color={x.verdict === "done" ? C.emerald : x.verdict === "watch" ? C.amber : x.verdict === "good" ? C.sky : C.slate} className="mt-2 h-1.5" />}
              <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{x.text}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ViewToggle<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg border p-0.5 text-[11px] font-semibold">
      {options.map(([v, label]) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          className={cn("rounded-md px-2.5 py-1 transition", value === v ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground")}>{label}</button>
      ))}
    </div>
  );
}

/** Block progress: sold share per block as bars (like development progress) or a table, with a toggle. */
function BlockPanel({ blocks, sellThrough }: { blocks: BlockRow[]; sellThrough: number }) {
  const [view, setView] = useState<"bar" | "table">("bar");
  const tone = (b: BlockRow, i: number) => b.color || [C.indigo, C.teal, C.violet, C.sky, C.amber, C.rose][i % 6];
  const tot = blocks.reduce((a, b) => ({ plots: a.plots + n0(b.plots || b.planned_plots), sold: a.sold + n0(b.sold), avail: a.avail + n0(b.available),
    held: a.held + n0(b.held), stock: a.stock + n0(b.stock_value), kanal: a.kanal + n0(b.area_kanal) }), { plots: 0, sold: 0, avail: 0, held: 0, stock: 0, kanal: 0 });
  return (
    <Panel title="Block progress" sub={`Sold share per block · ${sellThrough.toFixed(0)}% sold overall`} icon={Building2}
      action={blocks.length ? <ViewToggle value={view} options={[["bar", "Bars"], ["table", "Table"]]} onChange={setView} /> : undefined}>
      {!blocks.length ? <p className="text-sm text-muted-foreground">No blocks yet.</p> : view === "bar" ? (
        <ul className="space-y-3.5">
          {blocks.map((b, i) => {
            const p = pct(n0(b.sold), n0(b.plots));
            return (
              <li key={b.name}>
                <Link to={`/re/d/re-plot?block=${encodeURIComponent(b.name)}`} className="group block">
                  <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate font-medium group-hover:text-primary">{b.block_name}
                      <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">{b.block_type} · {num(b.area_kanal)} K</span></span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      <b className="text-foreground">{num(b.sold)}</b>/{num(b.plots || b.planned_plots)} sold · {num(b.available)} avail · <b className="text-foreground">{p.toFixed(0)}%</b>
                    </span>
                  </div>
                  <Bar100 value={p} color={tone(b, i)} />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-[11px] text-muted-foreground">
              <tr className="border-b"><th className="px-1 py-1.5">Block</th><th className="px-1 text-right">Kanal</th><th className="px-1 text-right">Plots</th>
                <th className="px-1 text-right">Sold</th><th className="px-1 text-right">Avail</th><th className="px-1 text-right">Hold</th><th className="px-1 text-right">Stock</th><th className="px-1 text-right">Sold %</th></tr>
            </thead>
            <tbody>
              {blocks.map((b, i) => (
                <tr key={b.name} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="px-1 py-1.5 whitespace-nowrap">
                    <Link to={`/re/d/re-plot?block=${encodeURIComponent(b.name)}`} className="font-medium hover:text-primary hover:underline">
                      <span className="mr-1.5 inline-block size-2 rounded-sm align-middle" style={{ background: tone(b, i) }} />{b.block_name}</Link>
                    <span className="ml-1 text-[10px] text-muted-foreground">{b.block_type}</span>
                  </td>
                  <td className="px-1 text-right tabular-nums">{num(b.area_kanal)}</td>
                  <td className="px-1 text-right tabular-nums">{num(b.plots || b.planned_plots)}</td>
                  <td className="px-1 text-right tabular-nums">{num(b.sold)}</td>
                  <td className="px-1 text-right tabular-nums">{num(b.available)}</td>
                  <td className="px-1 text-right tabular-nums">{num(b.held)}</td>
                  <td className="px-1 text-right tabular-nums">{money(b.stock_value, { compact: true })}</td>
                  <td className="px-1 text-right font-semibold tabular-nums">{pct(n0(b.sold), n0(b.plots)).toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="font-semibold">
              <tr className="border-t-2"><td className="px-1 py-1.5">Total</td><td className="px-1 text-right tabular-nums">{num(tot.kanal)}</td><td className="px-1 text-right tabular-nums">{num(tot.plots)}</td>
                <td className="px-1 text-right tabular-nums">{num(tot.sold)}</td><td className="px-1 text-right tabular-nums">{num(tot.avail)}</td><td className="px-1 text-right tabular-nums">{num(tot.held)}</td>
                <td className="px-1 text-right tabular-nums">{money(tot.stock, { compact: true })}</td><td className="px-1 text-right tabular-nums">{pct(tot.sold, tot.plots).toFixed(0)}%</td></tr>
            </tfoot>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** Land use: the scheme's land-use plan as a table (category, label, %, kanal, details) or a bar chart, with a toggle. */
function LandUsePanel({ rows, total, planned }: { rows: LandUse[]; total: number; planned: number }) {
  const [view, setView] = useState<"table" | "chart">("table");
  const area = rows.reduce((a, r) => a + n0(r.area_kanal), 0);
  const toggle = (
    <div className="flex rounded-lg border p-0.5 text-[11px] font-semibold">
      {(["table", "chart"] as const).map((v) => (
        <button key={v} type="button" onClick={() => setView(v)}
          className={cn("rounded-md px-2.5 py-1 capitalize transition", view === v ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground")}>
          {v === "table" ? "Table" : "Bar chart"}
        </button>
      ))}
    </div>
  );
  return (
    <Panel title="Land use" sub={`${num(planned || area)} kanal planned · ${rows.length} uses`} icon={LandPlot} action={rows.length ? toggle : undefined}>
      {!rows.length ? <p className="text-sm text-muted-foreground">No land-use plan yet.</p> : view === "table" ? (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-[11px] text-muted-foreground">
              <tr className="border-b"><th className="px-1 py-1.5">Category</th><th className="px-1">Label</th><th className="px-1 text-right">%</th><th className="px-1 text-right">Kanal</th><th className="px-1">Details</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.label}-${i}`} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="px-1 py-1.5 whitespace-nowrap"><span className="mr-1.5 inline-block size-2 rounded-sm align-middle" style={{ background: LAND[i % LAND.length] }} />{r.category}</td>
                  <td className="px-1 whitespace-nowrap font-medium">{r.label}</td>
                  <td className="px-1 text-right tabular-nums font-semibold">{n0(r.percent).toFixed(2)}%</td>
                  <td className="px-1 text-right tabular-nums">{num(r.area_kanal)}</td>
                  <td className="max-w-[180px] truncate px-1 text-muted-foreground" title={r.details ?? ""}>{r.details || "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="font-semibold">
              <tr className="border-t-2"><td className="px-1 py-1.5" colSpan={2}>Total</td><td className={cn("px-1 text-right tabular-nums", Math.abs(total - 100) > 0.01 && "text-rose-600")}>{total.toFixed(2)}%</td><td className="px-1 text-right tabular-nums">{num(area)}</td><td /></tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div style={{ height: Math.max(180, rows.length * 30) }}>
          <ResponsiveContainer>
            <BarChart data={rows.map((r) => ({ name: r.label, kanal: n0(r.area_kanal), pct: n0(r.percent) }))} layout="vertical" margin={{ top: 0, right: 44, left: 4, bottom: 0 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="name" width={118} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v: number, _n, p) => [`${num(v)} kanal · ${(p.payload as { pct: number }).pct.toFixed(2)}%`, "Area"]} cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} />
              <Bar dataKey="kanal" radius={[0, 6, 6, 0]} maxBarSize={18}>
                {rows.map((_, i) => <Cell key={i} fill={LAND[i % LAND.length]} />)}
                <LabelList dataKey="pct" position="right" formatter={(v: number) => `${v.toFixed(1)}%`} style={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

export function Chip({ icon: Icon, children }: { icon: typeof MapPin; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full border bg-background/70 px-2.5 py-1 font-medium text-muted-foreground backdrop-blur"><Icon className="size-3.5 text-primary" />{children}</span>;
}

export function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md bg-muted/60 py-1"><p className="font-semibold tabular-nums text-foreground">{value}</p><p className="text-muted-foreground">{label}</p></div>;
}

// ------------------------------------------------------------------ compact card (list page)
export function ProjectProfileCard({ project }: { project: string }) {
  const { data: d } = useProjectProfile(project);
  if (!d) return <Skeleton className="h-40 rounded-2xl" />;
  const k = derive(d);
  return (
    <Link to={`/re/d/re-project/${encodeURIComponent(project)}`}
      className="group relative block overflow-hidden rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/[0.10] via-transparent to-emerald-500/[0.06]" />
      <div className="relative flex flex-wrap items-center justify-between gap-5">
        <div className="min-w-0 space-y-2">
          <p className="text-lg font-bold tracking-tight group-hover:text-primary">{d.project.project_name}</p>
          <div className="flex flex-wrap gap-2 text-xs">
            {d.project.location && <Chip icon={MapPin}>{d.project.location}</Chip>}
            <Chip icon={LandPlot}>{num(d.project.total_area_kanal)} kanal</Chip>
            <Chip icon={Building2}>{d.blocks.length} blocks · {num(k.total)} plots</Chip>
          </div>
          <p className="text-sm text-muted-foreground">
            Sales <b className="text-foreground">{money(d.sales.net_sales, { compact: true })}</b> · collected <b className="text-foreground">{money(d.sales.paid, { compact: true })}</b> · stock <b className="text-foreground">{money(k.stockValue, { compact: true })}</b>
          </p>
        </div>
        <div className="flex gap-5">
          <Ring value={k.sellThrough} label="Sold" color={C.indigo} size={84} />
          <Ring value={k.collection} label="Collected" color={C.emerald} size={84} />
          <Ring value={k.dev} label="Development" color={C.amber} size={84} />
        </div>
      </div>
    </Link>
  );
}

/** Every scheme as a profile card — shown above the RE Project list. */
export function ProjectCards() {
  const { data } = useQuery({ queryKey: ["re-projects"], queryFn: () => getList<{ name: string }>("RE Project", { fields: ["name"], limit: 20 }) });
  if (!data?.length) return null;
  return <div className="grid gap-4">{data.map((p) => <ProjectProfileCard key={p.name} project={p.name} />)}</div>;
}
