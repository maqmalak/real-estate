/**
 * The first tab of every saved record: the record's own insight panels (config.insights), a paid-vs-total progress
 * (when the record has both), its key figures with numbers that count up, child-table totals and the records connected to
 * it (click → Connections). Created / changed history lives in the Activity tab.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFrappeGetCall } from "frappe-react-sdk";
import { useNavigate } from "react-router-dom";
import { urlFor } from "./connections-panel";
import { ArrowRight, ArrowUpRight, Coins, Hash, Link2, ListOrdered, Percent, Ruler, Sparkles, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/utils/cn";
import type { DocConfig, DocValues, ExtraContext } from "./doc-config";

interface ConnGroup { group: string; doctype: string; label: string; count: number; rows: { name: string; status?: string; date?: string | null; detail?: string | null }[] }
type Field = { fieldname: string; fieldtype: string; label?: string; hidden?: boolean | number; options?: string };

const MONEY = new Set(["Currency"]);
const NUM = new Set(["Float", "Int", "Percent"]);
/** Colour sets: card wash, icon tile, number colour, bar. */
const TONES = [
  { wash: "from-sky-500/12 via-sky-500/5", tile: "from-sky-400 to-blue-600", glow: "bg-sky-400/25", bar: "from-sky-400 to-blue-600" },
  { wash: "from-emerald-500/12 via-emerald-500/5", tile: "from-emerald-400 to-teal-600", glow: "bg-emerald-400/25", bar: "from-emerald-400 to-teal-600" },
  { wash: "from-violet-500/12 via-violet-500/5", tile: "from-violet-400 to-purple-600", glow: "bg-violet-400/25", bar: "from-violet-400 to-purple-600" },
  { wash: "from-amber-500/12 via-amber-500/5", tile: "from-amber-400 to-orange-500", glow: "bg-amber-400/25", bar: "from-amber-400 to-orange-500" },
  { wash: "from-rose-500/12 via-rose-500/5", tile: "from-rose-400 to-pink-600", glow: "bg-rose-400/25", bar: "from-rose-400 to-pink-600" },
  { wash: "from-indigo-500/12 via-indigo-500/5", tile: "from-indigo-400 to-blue-700", glow: "bg-indigo-400/25", bar: "from-indigo-400 to-blue-700" },
];

/** A number that counts up from 0 when it appears (and re-counts when it changes). */
function useCountUp(target: number, ms = 1100) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setV(target); return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      setV(a + (target - a) * eased);
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

const compact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e7) return `${(n / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${(n / 1e5).toFixed(1)} Lac`;
  return Math.round(n).toLocaleString("en-PK");
};

function CountUp({ value, type, className }: { value: number; type: string; className?: string }) {
  const v = useCountUp(value);
  const text = MONEY.has(type) ? `Rs ${compact(v)}` : type === "Percent" ? `${v.toFixed(1)}%` : Number.isInteger(value) ? Math.round(v).toLocaleString("en-PK") : v.toLocaleString("en-PK", { maximumFractionDigits: 2 });
  return <span className={cn("tabular-nums", className)}>{text}</span>;
}

const iconFor = (f: Field): LucideIcon =>
  f.fieldtype === "Percent" ? Percent : MONEY.has(f.fieldtype) ? (/paid|collected|received/.test(f.fieldname) ? Wallet : Coins) : /area|sqft|kanal|marla|acre/.test(f.fieldname) ? Ruler : Hash;

function Section({ icon: I, title, children, right, tone = 0 }: { icon: LucideIcon; title: string; children: ReactNode; right?: ReactNode; tone?: number }) {
  return (
    <section className="overflow-hidden rounded-3xl border bg-card/80 shadow-sm backdrop-blur">
      <header className="flex items-center gap-2.5 px-5 pb-1 pt-4">
        <span className={cn("grid size-8 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md", TONES[tone].tile)}><I className="size-4" /></span>
        <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
        {right && <div className="ml-auto">{right}</div>}
      </header>
      <div className="p-5 pt-3">{children}</div>
    </section>
  );
}

function FigureCard({ f, value, i }: { f: Field; value: number; i: number }) {
  const t = TONES[i % TONES.length];
  const I = iconFor(f);
  return (
    <div className={cn("group relative overflow-hidden rounded-2xl border bg-gradient-to-br to-transparent p-3.5 transition duration-300 hover:-translate-y-1 hover:shadow-xl", t.wash)}>
      <span aria-hidden className={cn("pointer-events-none absolute -right-8 -top-8 size-24 rounded-full blur-2xl transition duration-500 group-hover:scale-125", t.glow)} />
      <div className="relative flex items-center gap-3">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md ring-1 ring-white/30 transition group-hover:rotate-6 group-hover:scale-110", t.tile)}><I className="size-5" /></span>
        <div className="min-w-0">
          <CountUp value={value} type={f.fieldtype} className="block truncate text-xl font-bold leading-tight tracking-tight" />
          <p className="truncate text-xs font-medium text-muted-foreground" title={f.label}>{f.label ?? f.fieldname}</p>
        </div>
        <TrendingUp className="ml-auto size-4 shrink-0 self-start text-muted-foreground/30 transition group-hover:text-foreground/60" />
      </div>
      {MONEY.has(f.fieldtype) && Math.abs(value) >= 1e5 && <p className="relative mt-2 truncate pl-14 text-[10px] tabular-nums text-muted-foreground/70">Rs {Math.round(value).toLocaleString("en-PK")}</p>}
    </div>
  );
}

/** "Paid vs total" when the record has both (bookings, deals, bills, invoices…). */
function Progress({ paid, total, labelPaid, labelTotal }: { paid: number; total: number; labelPaid: string; labelTotal: string }) {
  const pct = total ? Math.max(0, Math.min(100, (paid / total) * 100)) : 0;
  const shown = useCountUp(pct, 1300);
  const r = 46, c = 2 * Math.PI * r;
  return (
    <section className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-emerald-500/10 via-sky-500/5 to-violet-500/10 p-5 shadow-sm">
      <span aria-hidden className="pointer-events-none absolute -left-10 -top-10 size-40 rounded-full bg-emerald-400/20 blur-3xl" />
      <div className="relative flex flex-wrap items-center gap-6">
        <div className="relative grid size-28 shrink-0 place-items-center">
          <svg viewBox="0 0 110 110" className="size-28 -rotate-90">
            <circle cx="55" cy="55" r={r} fill="none" strokeWidth="10" className="stroke-muted" />
            <circle cx="55" cy="55" r={r} fill="none" strokeWidth="10" strokeLinecap="round" stroke="url(#ins-grad)" strokeDasharray={c} strokeDashoffset={c * (1 - shown / 100)} />
            <defs><linearGradient id="ins-grad" x1="0" x2="1"><stop offset="0%" stopColor="#10b981" /><stop offset="100%" stopColor="#0ea5e9" /></linearGradient></defs>
          </svg>
          <span className="absolute text-center leading-none"><b className="block text-2xl font-bold tabular-nums">{shown.toFixed(0)}%</b><span className="text-[10px] uppercase tracking-wider text-muted-foreground">paid</span></span>
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            <div><p className="text-xs font-medium text-muted-foreground">{labelPaid}</p><CountUp value={paid} type="Currency" className="text-2xl font-bold" /></div>
            <div><p className="text-xs font-medium text-muted-foreground">{labelTotal}</p><CountUp value={total} type="Currency" className="text-2xl font-bold" /></div>
            <div><p className="text-xs font-medium text-muted-foreground">Remaining</p><CountUp value={Math.max(0, total - paid)} type="Currency" className="text-2xl font-bold text-rose-600" /></div>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-500 to-sky-500 shadow-[0_0_12px_rgba(16,185,129,0.45)]" style={{ width: `${shown}%` }} />
          </div>
        </div>
      </div>
    </section>
  );
}

const PAID = ["paid_amount", "paid", "collected"];
const TOTAL = ["net_price", "net_due_amount", "total_payable", "total_amount", "grand_total", "amount"];

export function InsightsTab({ config, ctx, values, rows, onOpen }: {
  config: DocConfig; ctx: ExtraContext; values: DocValues; rows: Record<string, DocValues[]>; onOpen: (tab: string) => void;
}) {
  const navigate = useNavigate();
  const openRecord = (doctype: string, name: string) => {
    const u = urlFor(doctype, name);
    if (u.external) window.open(u.href, "_blank", "noopener");
    else navigate(u.href, { state: { from: window.location.pathname, fromLabel: ctx.name } });
  };
  const openGroup = (g: { doctype: string; count: number; rows: { name: string }[] }) =>
    g.count === 1 && g.rows[0] ? openRecord(g.doctype, g.rows[0].name) : onOpen("Connections");
  const name = ctx.name ?? "";
  const { data: conn } = useFrappeGetCall<{ message: ConnGroup[] }>("mm_core.connections.get_connections", { doctype: config.doctype, name }, name ? `insights-conn:${config.doctype}:${name}` : null);
  const groups = (conn?.message ?? []).filter((g) => g.count > 0).sort((a, b) => b.count - a.count);
  const fields = (config.fields as Field[]).filter((f) => !f.hidden);
  const byName = new Map(fields.map((f) => [f.fieldname, f]));
  const paidF = PAID.find((k) => byName.get(k)?.fieldtype === "Currency" && Number(values[k] ?? 0) > 0);
  const totalF = TOTAL.find((k) => byName.get(k)?.fieldtype === "Currency" && Number(values[k] ?? 0) > 0 && k !== paidF);
  const figures = fields.filter((f) => (MONEY.has(f.fieldtype) || NUM.has(f.fieldtype)) && Number(values[f.fieldname] ?? 0) !== 0 && !/lat|lng|zoom|idx|ser$/.test(f.fieldname)).slice(0, 12);
  const tables = (config.children ?? []).map((c) => {
    const list = rows[c.key] ?? [];
    const money = (c.columns ?? []).filter((col) => col.fieldtype === "Currency").slice(0, 2)
      .map((col) => ({ label: col.label ?? col.fieldname, total: list.reduce((s, r) => s + Number(r[col.fieldname] ?? 0), 0) }));
    return { key: c.key, label: c.label, count: list.length, money };
  }).filter((t) => t.count > 0);

  return (
    <div className="space-y-5">
      {paidF && totalF && (
        <Progress paid={Number(values[paidF])} total={Number(values[totalF])} labelPaid={byName.get(paidF)?.label ?? "Paid"} labelTotal={byName.get(totalF)?.label ?? "Total"} />
      )}

      {config.insights?.(ctx)}

      {!config.insights && !figures.length && !tables.length && (
        <div className="rounded-3xl border border-dashed p-5 text-sm text-muted-foreground"><Sparkles className="mb-2 size-5 text-primary" />The record's fields are on the next tab.</div>
      )}

      {figures.length > 0 && config.insightsSections?.figures !== false && (
        <Section icon={Sparkles} title="Key figures" tone={0}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {figures.map((f, i) => <FigureCard key={f.fieldname} f={f} value={Number(values[f.fieldname] ?? 0)} i={i} />)}
          </div>
        </Section>
      )}

      {tables.length > 0 && config.insightsSections?.tables !== false && (
        <Section icon={ListOrdered} title="Tables in this record" tone={2}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {tables.map((t, i) => (
              <div key={t.key} className={cn("group relative flex items-center gap-4 overflow-hidden rounded-2xl border bg-gradient-to-br to-transparent p-4 transition hover:-translate-y-0.5 hover:shadow-lg", TONES[(i + 2) % TONES.length].wash)}>
                <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-lg font-bold text-white shadow-md transition group-hover:scale-110", TONES[(i + 2) % TONES.length].tile)}>
                  <CountUp value={t.count} type="Int" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold">{t.label}</p>
                  {t.money.length ? t.money.map((m) => (
                    <p key={m.label} className="truncate text-xs text-muted-foreground">{m.label}: <CountUp value={m.total} type="Currency" className="font-semibold text-foreground" /></p>
                  )) : <p className="text-xs text-muted-foreground">{t.count} row{t.count === 1 ? "" : "s"}</p>}
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {config.insightsSections?.related !== false && (
      <Section icon={Link2} title="Related records" tone={1} right={groups.length > 0 && (
        <button type="button" onClick={() => onOpen("Connections")} className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition hover:border-primary/40 hover:text-primary">All connections<ArrowRight className="size-3.5" /></button>
      )}>
        {!conn ? <div className="h-20 animate-pulse rounded-2xl bg-muted" /> : !groups.length ? <p className="text-sm text-muted-foreground">Nothing is linked to this record yet.</p> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {groups.slice(0, 12).map((g, i) => {
              const t = TONES[i % TONES.length];
              return (
                <div key={`${g.group}-${g.doctype}`} role="button" tabIndex={0}
                  // one record → open it; several → the Connections tab lists them all (each name below opens its own record)
                  onClick={() => openGroup(g)} onKeyDown={(e) => { if (e.key === "Enter") openGroup(g); }}
                  className={cn("group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-gradient-to-br to-transparent p-4 text-left transition duration-300 hover:-translate-y-1 hover:shadow-xl", t.wash)}>
                  <span aria-hidden className={cn("pointer-events-none absolute -right-6 -top-6 size-20 rounded-full blur-2xl", t.glow)} />
                  <span className="relative flex items-center justify-between">
                    <span className={cn("grid size-10 place-items-center rounded-xl bg-gradient-to-br text-base font-bold text-white shadow-md", t.tile)}><CountUp value={g.count} type="Int" /></span>
                    <ArrowUpRight className="size-4 text-muted-foreground/40 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                  </span>
                  <span className="relative mt-3 truncate font-semibold">{g.label.replace(/^RE /, "")}</span>
                  <span className="relative mt-0.5 flex flex-wrap gap-x-1.5 truncate text-xs text-muted-foreground">
                    {g.rows.slice(0, 3).map((r, k) => (
                      <span key={r.name}>
                        <button type="button" onClick={(e) => { e.stopPropagation(); openRecord(g.doctype, r.name); }} className="hover:text-primary hover:underline">{r.name}</button>
                        {k < Math.min(g.rows.length, 3) - 1 ? " ·" : ""}
                      </span>
                    ))}
                    {g.count > 3 && <span>+{g.count - 3} more</span>}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Section>
      )}
    </div>
  );
}
