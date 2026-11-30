/**
 * Land deal → Insights: transfer costs (stamp duty, registration, CVT, 236K, fees…) as a donut by cost head, with the
 * total, its share of the land price, the cost per kanal and how much is already posted as purchase invoices.
 * Reads the deal's own Transfer costs rows, so it follows edits before saving.
 */
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { BadgePercent, CheckCircle2, Clock, Ruler } from "lucide-react";
import type { ExtraContext } from "@/components/doc/doc-config";
import { cn } from "@/re/lib/utils";

const COLORS = ["#0ea5e9", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444", "#14b8a6", "#6366f1", "#ec4899", "#84cc16", "#64748b"];
const money = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
const short = (n: number) => (n >= 1e7 ? `${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(1)} Lac` : Math.round(n).toLocaleString("en-PK"));

export function TransferCostDonut({ ctx }: { ctx: ExtraContext }) {
  const rows = ((ctx.rows.costs ?? []) as Record<string, unknown>[]).filter((r) => Number(r.amount) > 0);
  const byHead = new Map<string, { amount: number; posted: number }>();
  rows.forEach((r) => {
    const k = String(r.cost_head || "Other");
    const v = byHead.get(k) ?? { amount: 0, posted: 0 };
    v.amount += Number(r.amount) || 0;
    if (r.purchase_invoice) v.posted += Number(r.amount) || 0;
    byHead.set(k, v);
  });
  const data = [...byHead.entries()].map(([name, v]) => ({ name, value: v.amount, posted: v.posted })).sort((a, b) => b.value - a.value);
  const total = data.reduce((a, d) => a + d.value, 0);
  const posted = data.reduce((a, d) => a + d.posted, 0);
  const price = Number(ctx.values.due_amount) || 0;
  const kanal = (Number(ctx.values.deal_area_sqft) || 0) / (272 * 20);

  return (
    <div className="overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/5 via-card to-card shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <BadgePercent className="h-4 w-4 text-primary" />
        <div>
          <div className="text-sm font-semibold">Transfer costs</div>
          <div className="text-[11px] text-muted-foreground">Stamp duty, registration, CVT, 236K and fees by cost head — capitalised into the land cost</div>
        </div>
      </div>
      {!data.length ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">No transfer costs yet — use <b>Actions → Estimate transfer costs</b> to fill them from the rate table.</p>
      ) : (
        <div className="grid gap-4 p-4 lg:grid-cols-[280px_1fr]">
          <div className="relative h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="none" isAnimationActive>
                  {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number, n: string) => [`${money(v)} · ${((v / total) * 100).toFixed(1)}%`, n]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <div>
                <div className="text-[11px] text-muted-foreground">Total</div>
                <div className="text-xl font-extrabold tabular-nums">{short(total)}</div>
                {price > 0 && <div className="text-[11px] font-semibold text-primary">{((total / price) * 100).toFixed(2)}% of price</div>}
              </div>
            </div>
          </div>
          <div className="min-w-0 space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { icon: CheckCircle2, label: "Posted (invoiced)", value: money(posted), tone: "text-emerald-600" },
                { icon: Clock, label: "Not posted yet", value: money(total - posted), tone: total - posted > 0.5 ? "text-amber-600" : "text-muted-foreground" },
                { icon: Ruler, label: "Per kanal", value: kanal > 0 ? money(total / kanal) : "—", tone: "" },
              ].map((t) => (
                <div key={t.label} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2">
                  <t.icon className={cn("h-4 w-4 shrink-0", t.tone || "text-primary")} />
                  <div className="min-w-0">
                    <div className={cn("truncate text-sm font-bold tabular-nums", t.tone)}>{t.value}</div>
                    <div className="text-[10px] text-muted-foreground">{t.label}</div>
                  </div>
                </div>
              ))}
            </div>
            <ul className="space-y-1.5">
              {data.map((d, i) => {
                const pct = (d.value / total) * 100;
                return (
                  <li key={d.name} className="text-xs">
                    <div className="flex items-center gap-2">
                      <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
                      <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
                      {d.posted >= d.value - 0.5 ? <CheckCircle2 className="h-3 w-3 text-emerald-500" aria-label="posted" /> : <Clock className="h-3 w-3 text-amber-500" aria-label="not posted" />}
                      <span className="w-28 text-right tabular-nums">{money(d.value)}</span>
                      <span className="w-12 text-right tabular-nums text-muted-foreground">{pct.toFixed(1)}%</span>
                    </div>
                    <div className="ml-4 mt-1 h-1 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: COLORS[i % COLORS.length] }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
