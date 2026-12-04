import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useFrappeGetCall } from "frappe-react-sdk";
import { AlertOctagon, AlertTriangle, ArrowRight, Building2, CheckCircle2, Gauge, Grid3x3, HandCoins, LandPlot, Map as MapIcon, RefreshCw, Sparkles, Wrench } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { ChartCard } from "@/components/charts/chart-card";
import { BarChart, CHART_COLORS, ComboChart, DonutChart } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCompanyContext } from "@/hooks/useCompanyContext";
import { useInstalledApps } from "@/hooks/useInstalledApps";
import { cn } from "@/utils/cn";
import {
  AnalyticsTabs,
  DeltaPill,
  DrillDialog,
  INSIGHT_STYLE,
  InsightRow,
  MODULES,
  PeriodBar,
  Sparkline,
  formatKpi,
  useModuleDashboard,
  usePeriod,
  type DashboardData,
  type Insight,
  type Kpi,
  type ModuleId,
  usePermittedDashboardModules,
} from "@/pages/Analytics/analytics-kit";

const kpiOf = (d: DashboardData | undefined, key: string): Kpi | undefined => d?.kpis.find((k) => k.key === key);
const widgetOf = (d: DashboardData | undefined, id: string) => d?.widgets.find((w) => w.id === id);

/** The KPIs each module card shows (first one also drives the card's sparkline). */
const CARD_KPIS: Record<ModuleId, string[]> = {
  accounts: ["income", "profit", "margin"],
  sales: ["sales", "collected", "outstanding"],
  purchase: ["purchases", "po_count", "payable"],
  land_purchase: ["invoiced", "paid", "owed"],
  stock: ["value", "inward", "turnover"],
  hr: ["headcount", "attendance", "absent"],
  payroll: ["gross", "net", "employees"],
  production: ["produced", "yield", "downtime"],
  wo_analysis: ["ontime", "open", "completion"],
  jc_analysis: ["efficiency", "wait", "rework"],
  assets: ["gross", "nbv", "depreciation"],
  financials: ["gross_profit", "total_assets", "current_ratio"],
  procurement: ["cycle", "ontime", "ppv_rate"],
  so_analysis: ["booked", "otif", "open_book"],
  do_analysis: ["deliveries", "ontime", "unbilled"],
  export_analysis: ["export_value", "export_share", "open_lc"],
  import_analysis: ["import_value", "uplift", "dwell"],
  quality: ["acceptance", "rft", "open_nc"],
};

/** Merge several monthly series (all labelled "Jul 26" …) into one row per month. */
function mergeMonths(...parts: { rows?: Record<string, any>[]; pick: Record<string, string> }[]) {
  const map = new Map<string, Record<string, any>>();
  parts.forEach(({ rows, pick }) =>
    (rows ?? []).forEach((r) => {
      const row = map.get(r.month) ?? { month: r.month };
      Object.entries(pick).forEach(([from, to]) => (row[to] = Number(r[from] ?? 0)));
      map.set(r.month, row);
    }),
  );
  return [...map.values()];
}

// ------------------------------------------------------------------ hero
function HeroMetric({ label, kpi, currency, sub, onClick }: { label: string; kpi?: Kpi; currency: string; sub?: string; onClick?: () => void }) {
  return (
    <div
      role={kpi && onClick ? "button" : undefined}
      tabIndex={kpi && onClick ? 0 : undefined}
      title={kpi && onClick ? "Show the documents behind this figure" : undefined}
      onClick={kpi ? onClick : undefined}
      onKeyDown={(e) => {
        if (kpi && onClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-xl bg-white/[0.16] p-4 shadow-lg shadow-black/20 ring-1 ring-white/30 backdrop-blur",
        kpi && onClick && "cursor-pointer transition hover:bg-white/[0.24] hover:ring-white/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-bold uppercase tracking-wide text-white/90">{label}</span>
        {kpi && kpi.delta != null && <DeltaPill delta={kpi.delta} invert={kpi.invert} className="bg-white/25 font-bold text-white ring-1 ring-white/30" />}
      </div>
      {kpi ? (
        <>
          <p className="truncate text-3xl font-extrabold tabular-nums text-white drop-shadow-sm">{formatKpi(kpi.value, kpi.format, currency)}</p>
          <p className="truncate text-xs font-medium text-white/85">{sub ?? (kpi.avg != null ? `Avg ${formatKpi(kpi.avg, kpi.format, currency)} per month` : " ")}</p>
          <div className="-mx-4 -mb-4">
            <Sparkline values={kpi.spark} color="rgba(255,255,255,0.9)" height={44} />
          </div>
        </>
      ) : (
        <div className="space-y-2 py-1">
          <div className="h-8 w-32 animate-pulse rounded bg-white/15" />
          <div className="h-3 w-24 animate-pulse rounded bg-white/10" />
          <div className="h-10" />
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ module card
function ModuleCard({ id, dash, currency }: { id: ModuleId; dash?: DashboardData; currency: string }) {
  const meta = MODULES.find((m) => m.id === id)!;
  const Icon = meta.icon;
  const kpis = CARD_KPIS[id].map((k) => kpiOf(dash, k)).filter(Boolean) as Kpi[];
  const top = dash?.insights?.find((i) => i.level !== "info") ?? dash?.insights?.[0];
  return (
    <Link to={`/analytics/${id}`} className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <Card className="hover-lift flex h-full flex-col overflow-hidden">
        <div className="flex items-center gap-3 p-4 pb-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: `${meta.accent.replace(")", " / 0.12)")}`, color: meta.accent }}>
            <Icon className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{meta.label}</p>
            <p className="truncate text-[11px] text-muted-foreground">{meta.subtitle}</p>
          </div>
          <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </div>
        {dash ? (
          <>
            <div className="grid grid-cols-3 gap-2 px-4 py-2">
              {kpis.map((k) => (
                <div key={k.key} className="min-w-0">
                  <p className="truncate text-[11px] text-muted-foreground">{k.label}</p>
                  <p className="truncate text-base font-bold tabular-nums">{formatKpi(k.value, k.format, currency)}</p>
                </div>
              ))}
            </div>
            <div className="h-12">{kpis[0] && <Sparkline values={kpis[0].spark} color={meta.accent} height={48} />}</div>
            {top && (
              <div className="mt-auto flex items-start gap-2 border-t border-border bg-muted/30 px-4 py-2.5">
                {(() => {
                  const S = INSIGHT_STYLE[top.level];
                  return <S.icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full", S.chip)} />;
                })()}
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{top.title}:</span> {top.text}
                </p>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3 p-4">
            <Skeleton className="h-10" />
            <Skeleton className="h-12" />
          </div>
        )}
      </Card>
    </Link>
  );
}

// ------------------------------------------------------------------ real-estate data (realestate.analytics.executive)
interface ReExec {
  kpis: {
    bookings: number; booked: number; received: number; recovery_pct: number; plots_total: number; plots_sold: number; sold_pct: number;
    unsold_value: number; mtd: { now: number; prev: number; days: number }; projects: number; blocks: number;
  };
  trend: { month: string; collected: number; booked: number; bookings: number; due: number; efficiency: number }[];
  receivables: { total: number; overdue: number; current: number; overdue_pct: number; aging: { name: string; value: number }[]; society: number };
  blocks: { block: string; color?: string; plots: number; sold: number; available: number; booked: number; received: number; overdue: number; sold_pct: number; recovery_pct: number }[];
  mix: { status: { name: string; value: number }[] };
  forecast: { month: string; expected: number; installments: number }[];
  land: null | {
    project: string; target_kanal: number; acquired_kanal: number; process_kanal: number; disputed_kanal: number; acquired_pct: number;
    bank: { layer: string; kanal: number; parcels: number; color: string }[]; money: { net_due: number; paid: number; balance: number }; overdue_lines: number;
  };
  highlights: Insight[];
}

const PLOT_COLORS: Record<string, string> = {
  Available: "hsl(160 84% 39%)", Booked: "hsl(221 83% 53%)", Sold: "hsl(262 83% 58%)", "Possession Given": "hsl(199 89% 48%)",
  Reserved: "hsl(35 92% 50%)", Blocked: "hsl(351 95% 59%)", Merged: "hsl(215 16% 60%)",
};
/** The ERPNext dashboards that matter for a housing scheme (no mill modules: production, job cards, export, quality …;
 * no HR / payroll: HRMS is not installed on the real-estate site). */
const RE_MODULES: ModuleId[] = ["accounts", "financials", "purchase", "assets"];

const kpi = (key: string, label: string, value: number, format: Kpi["format"], spark: number[] = [], delta: number | null = null, invert = false): Kpi => ({
  key, label, value, format, avg: null, avg_label: "", delta, spark, invert, hint: null,
});
const kanal = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString()} K`;

/** Shortcuts into the real-estate app, each with its headline figure. */
function ReCard({ to, icon: Icon, title, lines, accent }: { to: string; icon: typeof Gauge; title: string; lines: [string, string][]; accent: string }) {
  return (
    <Link to={to} className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <Card className="hover-lift flex h-full flex-col p-4">
        <div className="mb-2 flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: accent.replace(")", " / 0.12)"), color: accent }}>
            <Icon className="h-4 w-4" />
          </span>
          <p className="flex-1 text-sm font-semibold">{title}</p>
          <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
          {lines.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="truncate text-[11px] text-muted-foreground">{k}</dt>
              <dd className="truncate text-sm font-bold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </Link>
  );
}

// ------------------------------------------------------------------ page
export function DashboardPage() {
  const { company, companyCurrency } = useCompanyContext();
  const currency = companyCurrency ?? "PKR";
  const navigate = useNavigate();
  const period = usePeriod();
  const [drill, setDrill] = useState<{ module: ModuleId; kpi: Kpi } | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const on = !period.invalid;
  const { isDashboardModuleAvailable } = useInstalledApps();
  const { isPermitted, isLoading: permsLoading } = usePermittedDashboardModules();
  const shownModules = MODULES.filter((m) => RE_MODULES.includes(m.id) && isDashboardModuleAvailable(m.id) && (permsLoading || isPermitted(m.id)));

  // Real-estate figures: one call. ERPNext dashboards: one call per module, in parallel.
  const re = useFrappeGetCall<{ message: ReExec }>("realestate.analytics.executive", {}, `re.executive.${refreshToken}`, { revalidateOnFocus: false, keepPreviousData: true });
  const R = re.data?.message;
  const accounts = useModuleDashboard("accounts", period.range, company, refreshToken, on);
  const financials = useModuleDashboard("financials", period.range, company, refreshToken, on);
  const purchase = useModuleDashboard("purchase", period.range, company, refreshToken, on);
  const assets = useModuleDashboard("assets", period.range, company, refreshToken, on);
  const all: Partial<Record<ModuleId, typeof accounts>> = { accounts, financials, purchase, assets };
  const busy = re.isValidating || Object.values(all).some((m) => m!.isValidating);
  const A = accounts.dash;

  const insights: Insight[] = useMemo(() => {
    const rank = { critical: 0, warning: 1, positive: 2, info: 3 } as const;
    return [...(R?.highlights ?? []), ...Object.values(all).flatMap((m) => m!.dash?.insights ?? [])].sort((a, b) => rank[a.level] - rank[b.level]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [R, accounts.dash, financials.dash, purchase.dash, assets.dash]);
  const counts = { critical: 0, warning: 0, positive: 0, info: 0 } as Record<Insight["level"], number>;
  insights.forEach((i) => (counts[i.level] += 1));
  const [levelFilter, setLevelFilter] = useState<Insight["level"] | "all">("all");
  const shown = levelFilter === "all" ? insights : insights.filter((i) => i.level === levelFilter);

  const pnl = useMemo(
    () =>
      mergeMonths({ rows: widgetOf(A, "pl")?.data, pick: { income: "income", expense: "expense" } }).map((r: any) => ({
        ...r,
        margin: r.income ? Math.round(((r.income - (r.expense ?? 0)) / r.income) * 1000) / 10 : null,
      })),
    [A],
  );
  const costMix = widgetOf(A, "exp_mix")?.data as { label: string; value: number }[] | undefined;
  const costBars = useMemo(
    () =>
      costMix?.map((r, i) => {
        const name = r.label.replace(/^[\d-]+\s*-\s*/, "");
        return { account: name.length > 18 ? `${name.slice(0, 17)}…` : name, v: r.value, color: CHART_COLORS[i % CHART_COLORS.length] };
      }),
    [costMix],
  );
  const position = useMemo(() => {
    if (!R && !A) return undefined;
    return [
      { item: "Plot receivables", v: R?.receivables.total ?? 0, color: "hsl(221 83% 53%)" },
      { item: "Cash & bank", v: kpiOf(A, "cash")?.value ?? 0, color: "hsl(160 84% 39%)" },
      { item: "Supplier payables", v: kpiOf(A, "payable")?.value ?? 0, color: "hsl(35 92% 50%)" },
      ...(R?.land ? [{ item: "Due to land owners", v: R.land.money.balance, color: "hsl(351 95% 59%)" }] : []),
    ];
  }, [R, A]);
  const totals = pnl.reduce((t: { i: number; e: number }, r: any) => ({ i: t.i + (r.income ?? 0), e: t.e + (r.expense ?? 0) }), { i: 0, e: 0 });
  const periodMargin = totals.i ? ((totals.i - totals.e) / totals.i) * 100 : null;
  const fm = (v: number) => formatKpi(v, "money", currency);

  const k = R?.kpis;
  const mtdDelta = k && k.mtd.prev ? ((k.mtd.now - k.mtd.prev) / k.mtd.prev) * 100 : null;
  const recent = R?.trend.slice(-3) ?? [];
  const eff3 = recent.filter((t) => t.due).map((t) => t.efficiency);
  const efficiency = eff3.length ? eff3.reduce((a, b) => a + b, 0) / eff3.length : null;

  const chartSkeleton = <Skeleton className="h-[280px] rounded-md" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Dashboard"
        subtitle={`Housing scheme performance${R?.land?.project ? ` · ${R.land.project}` : ""}${company ? ` · ${company}` : ""}`}
        icon={<Gauge className="h-5 w-5" />}
        actions={
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              setRefreshToken((t) => t + 1);
              void re.mutate();
              Object.values(all).forEach((m) => void m!.mutate());
            }}
          >
            <RefreshCw className={cn("mr-1.5 h-4 w-4", busy && "animate-spin")} /> Refresh
          </Button>
        }
      />

      <div className="-mt-2">
        <AnalyticsTabs />
      </div>

      <PeriodBar period={period} company={company} page="executive" />

      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-700 via-violet-700 to-teal-600 p-5 text-white shadow-xl ring-1 ring-white/15 sm:p-6 dark:from-indigo-600 dark:via-violet-700 dark:to-teal-600">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-teal-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-indigo-400/20 blur-3xl" />
        <div className="relative mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-200">
              {k ? `${k.projects} project${k.projects === 1 ? "" : "s"} · ${k.blocks} blocks · ${k.plots_total} plots` : "Real estate"}
            </p>
            <h2 className="text-xl font-semibold sm:text-2xl">How the scheme is performing</h2>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {(["critical", "warning", "positive"] as const).map((lvl) => {
              const st = INSIGHT_STYLE[lvl];
              const Icon = lvl === "critical" ? AlertOctagon : lvl === "warning" ? AlertTriangle : CheckCircle2;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter((f) => (f === lvl ? "all" : lvl))}
                  className={cn("flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-medium ring-1 ring-white/30 transition hover:bg-white/25", levelFilter === lvl && "bg-white/30")}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="font-semibold tabular-nums">{counts[lvl]}</span> {st.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="relative grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <HeroMetric
            label="Collected"
            kpi={k && kpi("mtd", "Collected", k.mtd.now, "money", R!.trend.map((t) => t.collected), mtdDelta)}
            currency={currency}
            sub={k ? `This month (${k.mtd.days} d) · last month ${fm(k.mtd.prev)}` : undefined}
            onClick={() => navigate("/re/insights")}
          />
          <HeroMetric
            label="Sales booked"
            kpi={k && kpi("booked", "Booked", k.booked, "money", R!.trend.map((t) => t.booked))}
            currency={currency}
            sub={k ? `${k.bookings} bookings · ${k.recovery_pct}% received` : undefined}
            onClick={() => navigate("/re/insights")}
          />
          <HeroMetric
            label="Receivable from buyers"
            kpi={R && kpi("rec", "Receivable", R.receivables.total, "money")}
            currency={currency}
            sub={R ? `Overdue ${fm(R.receivables.overdue)} (${R.receivables.overdue_pct}%)` : undefined}
            onClick={() => navigate("/re/today")}
          />
          <HeroMetric
            label="Plots sold"
            kpi={k && kpi("plots", "Plots sold", k.plots_sold, "number")}
            currency={currency}
            sub={k ? `of ${k.plots_total} · ${k.sold_pct}% · unsold ${fm(k.unsold_value)}` : undefined}
            onClick={() => navigate("/re/plots")}
          />
          {R?.land !== null && (
            <HeroMetric
              label="Land acquired"
              kpi={R?.land ? kpi("land", "Land", R.land.acquired_pct, "percent") : undefined}
              currency={currency}
              sub={R?.land ? `${kanal(R.land.acquired_kanal)} / ${kanal(R.land.target_kanal)} kanal` : undefined}
              onClick={() => navigate("/re/land")}
            />
          )}
        </div>
      </section>

      {/* Insights + headline charts */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="flex flex-col xl:row-span-2">
          <div className="flex items-center justify-between gap-2 border-b border-border p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-semibold">Key insights</h3>
                <p className="text-[11px] text-muted-foreground">Sales, collections, land and accounts</p>
              </div>
            </div>
            {levelFilter !== "all" && (
              <button type="button" className="text-xs text-primary hover:underline" onClick={() => setLevelFilter("all")}>
                Show all
              </button>
            )}
          </div>
          {insights.length ? (
            <ul className="max-h-[660px] flex-1 space-y-0.5 overflow-y-auto p-2 scrollbar-thin">
              {shown.map((i, n) => (
                <InsightRow key={`${i.module}-${n}`} i={i} showModule />
              ))}
            </ul>
          ) : (
            <div className="space-y-3 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          )}
        </Card>

        <ChartCard
          className="xl:col-span-2"
          title="Sales booked vs collected"
          subtitle={efficiency != null ? `Last 12 months · collection efficiency ${efficiency.toFixed(0)}% over the last 3 months` : "Last 12 months"}
        >
          {R ? (
            <ComboChart
              data={R.trend}
              xKey="month"
              money
              currency={currency}
              legend
              dualAxis
              series={[
                { key: "booked", label: "Booked" },
                { key: "collected", label: "Collected", color: "hsl(160 84% 39%)" },
                { key: "efficiency", label: "Dues paid %", type: "line", axis: "right", color: "hsl(35 92% 50%)" },
              ]}
            />
          ) : (
            chartSkeleton
          )}
        </ChartCard>

        <ChartCard
          className="xl:col-span-2"
          title="Income, expenses & profit margin"
          subtitle={periodMargin != null ? `${period.label} · profit margin ${periodMargin.toFixed(1)}%` : period.label}
        >
          {pnl.length ? (
            <ComboChart
              data={pnl}
              xKey="month"
              money
              currency={currency}
              legend
              dualAxis
              series={[
                { key: "income", label: "Income" },
                { key: "expense", label: "Expenses", color: "hsl(351 95% 59%)" },
                { key: "margin", label: "Profit margin %", type: "line", axis: "right", color: "hsl(160 84% 39%)" },
              ]}
            />
          ) : (
            chartSkeleton
          )}
        </ChartCard>
      </div>

      {/* Where the project stands */}
      <div>
        <h3 className="mb-3 text-sm font-semibold">Where the project stands</h3>
        <div className="grid gap-4 lg:grid-cols-3">
          <ChartCard title="Plots by status" subtitle={k ? `${k.plots_sold} of ${k.plots_total} plots sold (${k.sold_pct}%)` : "Inventory"}>
            {R ? (
              <DonutChart data={R.mix.status.map((s) => ({ label: s.name, value: Number(s.value), color: PLOT_COLORS[s.name] }))} />
            ) : (
              chartSkeleton
            )}
          </ChartCard>
          {R?.land !== null && (
            <ChartCard
              title="Land acquisition"
              subtitle={R?.land ? `${kanal(R.land.acquired_kanal)} / ${kanal(R.land.target_kanal)} · ${R.land.acquired_pct}% acquired` : "Kanal by stage"}
            >
              {R?.land ? (
                <BarChart data={R.land.bank} xKey="layer" colorKey="color" angledLabels series={[{ key: "kanal", label: "Kanal" }]} />
              ) : (
                chartSkeleton
              )}
            </ChartCard>
          )}
          <ChartCard title="Overdue installments by age" subtitle={R ? `${fm(R.receivables.overdue)} overdue of ${fm(R.receivables.total)} receivable` : "Ageing"}>
            {R ? (
              <BarChart
                data={R.receivables.aging.map((a, i) => ({ ...a, color: ["hsl(45 93% 47%)", "hsl(35 92% 50%)", "hsl(20 90% 48%)", "hsl(351 95% 59%)"][i] }))}
                xKey="name"
                money
                currency={currency}
                colorKey="color"
                series={[{ key: "value", label: "Overdue" }]}
              />
            ) : (
              chartSkeleton
            )}
          </ChartCard>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Blocks: plots sold vs available" subtitle="Inventory per block">
          {R ? (
            <BarChart
              data={R.blocks}
              xKey="block"
              stacked
              legend
              series={[
                { key: "sold", label: "Sold", color: "hsl(221 83% 53%)" },
                { key: "available", label: "Available", color: "hsl(160 84% 39%)" },
              ]}
            />
          ) : (
            chartSkeleton
          )}
        </ChartCard>
        <ChartCard title="Expected collections" subtitle="Installments falling due in the next 6 months (unpaid part)">
          {R ? (
            <BarChart data={R.forecast} xKey="month" money currency={currency} series={[{ key: "expected", label: "Expected", color: "hsl(199 89% 48%)" }]} />
          ) : (
            chartSkeleton
          )}
        </ChartCard>
        <ChartCard title="Financial position" subtitle="Money to receive, in hand and to pay">
          {position ? (
            <BarChart data={position} xKey="item" money currency={currency} colorKey="color" angledLabels series={[{ key: "v", label: "Amount" }]} />
          ) : (
            chartSkeleton
          )}
        </ChartCard>
      </div>

      {/* Real-estate shortcuts */}
      <div>
        <h3 className="mb-3 text-sm font-semibold">Real estate</h3>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          <ReCard to="/re/plots" icon={Grid3x3} title="Plots" accent="hsl(221 83% 53%)"
            lines={[["Sold", k ? `${k.plots_sold}/${k.plots_total}` : "…"], ["Unsold value", k ? fm(k.unsold_value) : "…"]]} />
          <ReCard to="/re/insights" icon={HandCoins} title="Sales & collections" accent="hsl(160 84% 39%)"
            lines={[["Booked", k ? fm(k.booked) : "…"], ["Received", k ? `${k.recovery_pct}%` : "…"]]} />
          <ReCard to="/re/today" icon={AlertTriangle} title="Recovery" accent="hsl(351 95% 59%)"
            lines={[["Overdue", R ? fm(R.receivables.overdue) : "…"], ["Society dues", R ? fm(R.receivables.society) : "…"]]} />
          {R?.land !== null && (
            <ReCard to="/re/land" icon={LandPlot} title="Land acquisition" accent="hsl(142 71% 35%)"
              lines={[["Acquired", R?.land ? `${R.land.acquired_pct}%` : "…"], ["Owed to sellers", R?.land ? fm(R.land.money.balance) : "…"]]} />
          )}
          <ReCard to="/re/map" icon={MapIcon} title="Society map" accent="hsl(262 83% 58%)"
            lines={[["Blocks", k ? String(k.blocks) : "…"], ["Projects", k ? String(k.projects) : "…"]]} />
          <ReCard to="/re/development" icon={Wrench} title="Development" accent="hsl(35 92% 50%)"
            lines={[["Budget vs actual", "Roads, sewerage, utilities"]]} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Cost structure" subtitle="Largest expense accounts">
          {costBars ? (
            <BarChart data={costBars} xKey="account" money currency={currency} colorKey="color" angledLabels height={280} series={[{ key: "v", label: "Expense" }]} />
          ) : (
            chartSkeleton
          )}
        </ChartCard>
        <div className="lg:col-span-2">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Building2 className="h-4 w-4" /> Accounts & company</h3>
            <Link to="/analytics/accounts" className="text-xs text-primary hover:underline">
              Open analytics <ArrowRight className="inline h-3 w-3" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {shownModules.map((m) => (
              <ModuleCard key={m.id} id={m.id} dash={all[m.id]?.dash} currency={currency} />
            ))}
          </div>
        </div>
      </div>

      <p className="text-right text-[11px] text-muted-foreground">
        Real-estate figures are live · accounts figures follow the period and are cached up to 15 minutes
      </p>

      <DrillDialog
        module={drill?.module ?? "accounts"}
        kpi={drill?.kpi ?? null}
        range={period.range}
        company={company}
        currency={currency}
        onClose={() => setDrill(null)}
      />
    </div>
  );
}
