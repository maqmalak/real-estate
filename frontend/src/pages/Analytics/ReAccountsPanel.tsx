import { Link } from "react-router-dom";
import { useFrappeGetCall } from "frappe-react-sdk";
import { Building2, HandCoins, LandPlot, TrendingUp, Wrench } from "lucide-react";
import { ChartCard } from "@/components/charts/chart-card";
import { BarChart, CHART_COLORS, ComboChart, DonutChart } from "@/components/charts/charts";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/cn";
import { InsightStrip, formatKpi, type Insight } from "./analytics-kit";

/** Shape of realestate.analytics.accounts_re */
interface ReAccounts {
  income: { name: string; value: number }[];
  total_income: number;
  costs: { name: string; value: number }[];
  total_cost: number;
  development: { head: string; amount: number }[];
  plot_sales: number;
  land_cost: number;
  development_total: number;
  commission: number;
  society_cost: number;
  society_income: number;
  project_margin: number;
  margin_pct: number;
  positions: { key: string; label: string; value: number; kind: "asset" | "liability" }[];
  trend: { month: string; plot_sales: number; collected: number; development: number; land: number }[];
  insights: Insight[];
}

const COST_COLORS: Record<string, string> = {
  Land: "hsl(142 71% 35%)",
  "Development works": "hsl(35 92% 50%)",
  "Sales commission": "hsl(262 83% 58%)",
  "Society running": "hsl(199 89% 48%)",
  "Admin & other": "hsl(215 16% 55%)",
};
/** Where each balance is worked on in the app. */
const POSITION_LINK: Record<string, string> = {
  land_bank: "/re/land",
  buyers: "/re/today",
  land_owners: "/re/land/payments",
  wht: "/re/land/payments",
};

function Tile({ icon: Icon, label, value, sub, accent }: { icon: typeof Building2; label: string; value: string; sub?: string; accent: string }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-md" style={{ background: accent.replace(")", " / 0.12)"), color: accent }}>
          <Icon className="h-4 w-4" />
        </span>
        <span className="truncate text-xs font-medium text-muted-foreground">{label}</span>
      </div>
      <p className="truncate text-2xl font-bold tabular-nums">{value}</p>
      {sub && <p className="truncate text-[11px] text-muted-foreground">{sub}</p>}
    </Card>
  );
}

/** Real-estate reading of the books, shown on top of the generic Accounts dashboard. */
export function ReAccountsPanel({ range, company, currency, refreshToken }: { range: { from: string; to: string }; company?: string; currency: string; refreshToken: number }) {
  const { data, error } = useFrappeGetCall<{ message: ReAccounts }>(
    "realestate.analytics.accounts_re",
    { from_date: range.from, to_date: range.to, company: company ?? "" },
    `re.accounts.${range.from}.${range.to}.${company ?? ""}.${refreshToken}`,
    { revalidateOnFocus: false, keepPreviousData: true },
  );
  const R = data?.message;
  const fm = (v: number) => formatKpi(v, "money", currency);
  const sk = <Skeleton className="h-[280px] rounded-md" />;
  if (error) return null; // no GL access: the generic dashboard below still shows what the user may see

  return (
    <section className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold">Real-estate accounts</h3>
        <span className="text-[11px] text-muted-foreground">From the ledger · {range.from} → {range.to}</span>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {R ? (
          <>
            <Tile icon={TrendingUp} label="Plot sales" value={fm(R.plot_sales)} sub={`Total income ${fm(R.total_income)}`} accent="hsl(221 83% 53%)" />
            <Tile icon={Building2} label="Project margin" value={`${R.margin_pct}%`} sub={`${fm(R.project_margin)} after land, works, commission`} accent="hsl(160 84% 39%)" />
            <Tile icon={LandPlot} label="Land cost" value={fm(R.land_cost)} sub={R.plot_sales ? `${Math.round((R.land_cost / R.plot_sales) * 100)}% of plot sales` : undefined} accent="hsl(142 71% 35%)" />
            <Tile icon={Wrench} label="Development works" value={fm(R.development_total)} sub={`${R.development.length} heads`} accent="hsl(35 92% 50%)" />
            <Tile icon={HandCoins} label="Society account" value={fm(R.society_income - R.society_cost)} sub={`Charges ${fm(R.society_income)} · running ${fm(R.society_cost)}`} accent="hsl(199 89% 48%)" />
          </>
        ) : (
          Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[104px] rounded-lg" />)
        )}
      </div>

      {R && R.insights.length > 0 && <InsightStrip insights={R.insights} />}

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard className="lg:col-span-2" title="Plot sales, collections and spend" subtitle="Monthly: sales booked to income, money received from buyers, land and development cost">
          {R ? (
            R.trend.length ? (
              <ComboChart
                data={R.trend}
                xKey="month"
                money
                currency={currency}
                legend
                series={[
                  { key: "plot_sales", label: "Plot sales" },
                  { key: "collected", label: "Collected", color: "hsl(160 84% 39%)" },
                  { key: "land", label: "Land cost", color: "hsl(142 71% 30%)" },
                  { key: "development", label: "Development", type: "line", color: "hsl(35 92% 50%)" },
                ]}
              />
            ) : (
              <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">No entries in this period.</div>
            )
          ) : (
            sk
          )}
        </ChartCard>
        <ChartCard title="Where the money went" subtitle={R ? `Total cost ${fm(R.total_cost)}` : "Cost of the scheme"}>
          {R ? <DonutChart money currency={currency} data={R.costs.map((c) => ({ label: c.name, value: c.value, color: COST_COLORS[c.name] }))} /> : sk}
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Income by stream" subtitle={R ? `Total ${fm(R.total_income)}` : "Income"}>
          {R ? <DonutChart money currency={currency} data={R.income.map((c, i) => ({ label: c.name, value: c.value, color: CHART_COLORS[i % CHART_COLORS.length] }))} /> : sk}
        </ChartCard>
        <ChartCard title="Development works by head" subtitle="Roads, sewerage, electrification and other works">
          {R ? (
            R.development.length ? (
              <BarChart
                data={R.development.map((d, i) => ({ head: d.head.replace(/ Works$/, ""), v: d.amount, color: CHART_COLORS[i % CHART_COLORS.length] }))}
                xKey="head"
                money
                currency={currency}
                colorKey="color"
                angledLabels
                series={[{ key: "v", label: "Spent" }]}
              />
            ) : (
              <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">No development cost in this period.</div>
            )
          ) : (
            sk
          )}
        </ChartCard>
        <ChartCard title="Balances to watch" subtitle={`On ${range.to}`}>
          {R ? (
            <ul className="divide-y divide-border text-sm">
              {R.positions.map((p) => {
                const to = POSITION_LINK[p.key];
                const row = (
                  <>
                    <span className="flex min-w-0 items-center gap-2">
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", p.kind === "asset" ? "bg-emerald-500" : "bg-rose-500")} />
                      <span className="truncate">{p.label}</span>
                    </span>
                    <span className={cn("shrink-0 font-semibold tabular-nums", p.value < 0 && "text-rose-600")}>{fm(p.value)}</span>
                  </>
                );
                return (
                  <li key={p.key}>
                    {to ? (
                      <Link to={to} className="flex items-center justify-between gap-3 py-2 hover:text-primary">
                        {row}
                      </Link>
                    ) : (
                      <div className="flex items-center justify-between gap-3 py-2">{row}</div>
                    )}
                  </li>
                );
              })}
              <li className="pt-2 text-[11px] text-muted-foreground">
                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" /> to receive / own
                <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-full bg-rose-500" /> to pay
              </li>
            </ul>
          ) : (
            sk
          )}
        </ChartCard>
      </div>

      <h3 className="pt-2 text-sm font-semibold">General ledger overview</h3>
    </section>
  );
}
