/**
 * Land owner → Insights: a summary card (realestate.land_setup.owner_summary) — what they sell, owed / paid / adjusted /
 * balance from the deal lines next to their supplier ledger, tax withheld, last payment — and their latest ledger entries,
 * with a link to the full ledger (General Ledger filtered to the owner's Supplier).
 */
import { useQuery } from "@tanstack/react-query";
import { BookOpen, CheckCircle2, CircleDollarSign, FileText, HandCoins, Landmark, MapPinned, Percent, Receipt, ScrollText, TriangleAlert, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import { docUrl } from "@/app/doc-routes";
import { get } from "@/re/lib/api";
import { cn } from "@/re/lib/utils";

interface Summary {
  owner: { name: string; display_name: string; supplier: string | null; customer: string | null };
  company: string; creditors_account: string;
  deals: number; khasras: number; area_display: string; lines: number; registered_lines: number; overdue_lines: number;
  net_due: number; paid: number; adjusted: number; balance: number; gl_balance: number; matches: boolean; invoiced: number;
  wht: number; payments: number; last_payment: { name: string; posting_date: string; amount: number; payment_kind: string } | null;
  ledger: { posting_date: string; voucher_type: string; voucher_no: string; debit: number; credit: number; remarks: string }[];
  unpaid: number; pending_approval: number; deal_lines: DealLine[];
}
interface DealLine {
  deal: string; description: string; deal_date: string; deal_status: string; workflow_state: string; ser: number; khasra: string; area_text: string;
  rate: number; unit: string; due_amount: number; extra_amount: number; net_due: number; paid_amount: number; adjusted_amount: number; balance: number;
  overdue: number; status: string; mature_date: string | null; date_ext: string | null; purchase_invoice: string | null;
}

const money = (n: number) => `Rs ${Math.round(n ?? 0).toLocaleString("en-PK")}`;
const day = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

/** General Ledger for one supplier (all dates). */
export function ledgerHref(supplier: string, company?: string) {
  return `/accounting/reports/general-ledger?${new URLSearchParams({ party_type: "Supplier", party: supplier, ...(company ? { company } : {}) })}`;
}

export function LedgerLink({ supplier, company, className }: { supplier?: string | null; company?: string; className?: string }) {
  if (!supplier) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <Link
      to={ledgerHref(supplier, company)}
      onClick={(e) => e.stopPropagation()}
      className={cn("inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10", className)}
      title={`Ledger of ${supplier}`}
    >
      <BookOpen className="h-3 w-3" /> Ledger
    </Link>
  );
}

export function OwnerSummary({ name }: { name?: string }) {
  const { data: s } = useQuery({ queryKey: ["owner-summary", name], queryFn: () => get<Summary>("realestate.land_setup.owner_summary", { land_owner: name! }), enabled: Boolean(name), staleTime: 0 });
  if (!name) return null;
  if (!s) return <div className="h-72 animate-pulse rounded-2xl border bg-muted/30" />;
  const base = s.net_due || 1;
  const pctPaid = Math.min(100, (s.paid / base) * 100);
  const pctAdj = Math.min(100 - pctPaid, (s.adjusted / base) * 100);
  const settled = s.net_due ? Math.round(pctPaid + pctAdj) : 0;
  const hero = [
    { label: "Land purchased", value: s.net_due, sub: `${s.area_display} · ${s.khasras} khasra${s.khasras === 1 ? "" : "s"} · ${s.deals} deal${s.deals === 1 ? "" : "s"}`, icon: MapPinned, tone: "from-sky-500 to-blue-600", text: "text-sky-700 dark:text-sky-300" },
    { label: "Paid", value: s.paid + s.adjusted, sub: `cash ${money(s.paid)}${s.adjusted ? ` · plots ${money(s.adjusted)}` : ""}`, icon: Wallet, tone: "from-emerald-500 to-teal-600", text: "text-emerald-700 dark:text-emerald-300" },
    { label: "Unpaid", value: s.unpaid, sub: s.overdue_lines ? `${s.overdue_lines} line${s.overdue_lines === 1 ? "" : "s"} overdue` : s.unpaid > 0.5 ? "within terms" : "fully settled", icon: HandCoins, tone: s.overdue_lines ? "from-rose-500 to-red-600" : s.unpaid > 0.5 ? "from-amber-500 to-orange-600" : "from-emerald-500 to-green-600", text: s.overdue_lines ? "text-rose-700 dark:text-rose-300" : s.unpaid > 0.5 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300" },
  ];
  const small = [
    { label: "Purchase invoices", value: money(s.invoiced), icon: Receipt },
    { label: "Tax withheld (WHT)", value: money(s.wht), icon: Percent },
    { label: "Payments", value: `${s.payments}${s.last_payment ? ` · last ${day(s.last_payment.posting_date)}` : ""}`, icon: CircleDollarSign },
    { label: "Registered lines", value: `${s.registered_lines} / ${s.lines}`, icon: ScrollText },
  ];
  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card shadow-sm">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-3 px-5 pt-4">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Land owner summary</div>
            <div className="truncate text-lg font-bold">{s.owner.display_name}</div>
            {s.owner.supplier && <div className="text-[11px] text-muted-foreground">Supplier <b>{s.owner.supplier}</b>{s.owner.customer && <> · Customer <b>{s.owner.customer}</b></>}</div>}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold", s.matches ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-rose-500/10 text-rose-700 dark:text-rose-400")}
              title={`Supplier ledger on ${s.creditors_account}: ${money(s.gl_balance)}`}>
              {s.matches ? <CheckCircle2 className="h-3 w-3" /> : <TriangleAlert className="h-3 w-3" />}
              {s.matches ? "Ledger agrees with deals" : `Ledger shows ${money(s.gl_balance)}`}
            </span>
            <LedgerLink supplier={s.owner.supplier} company={s.company} className="px-3 py-1.5 text-xs" />
          </div>
        </div>
        <div className="relative grid gap-3 p-5 md:grid-cols-3">
          {hero.map((h) => (
            <div key={h.label} className="rounded-xl border bg-card/80 p-4 shadow-sm backdrop-blur">
              <div className="flex items-center gap-2">
                <span className={cn("grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br text-white shadow", h.tone)}><h.icon className="h-4 w-4" /></span>
                <span className="text-xs font-semibold text-muted-foreground">{h.label}</span>
              </div>
              <div className={cn("mt-2 text-2xl font-extrabold tabular-nums tracking-tight", h.text)}>{money(h.value)}</div>
              <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{h.sub}</div>
            </div>
          ))}
        </div>
        <div className="relative px-5 pb-4">
          <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-[11px] text-muted-foreground">
            <span><b className="text-foreground">{settled}%</b> settled</span>
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" />Cash</span>
              <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-violet-500" />Plots</span>
              <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-muted-foreground/30" />Unpaid</span>
            </span>
          </div>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-700" style={{ width: `${pctPaid}%` }} />
            <div className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all duration-700" style={{ width: `${pctAdj}%` }} />
          </div>
        </div>
        <div className="relative grid grid-cols-2 gap-px border-t bg-border lg:grid-cols-4">
          {small.map((t) => (
            <div key={t.label} className="flex items-center gap-2.5 bg-card px-4 py-2.5">
              <t.icon className="h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold tabular-nums">{t.value}</div>
                <div className="text-[10px] text-muted-foreground">{t.label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {s.deal_lines.length > 0 && (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b px-4 py-3 text-sm font-semibold"><Landmark className="h-4 w-4 text-primary" /> Deals and status</div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-left text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2">Deal</th><th className="px-2">Khasra · area</th><th className="px-2 text-right">Rate</th>
                  <th className="px-2 text-right">Purchase</th><th className="px-2 text-right">Paid</th><th className="px-2 text-right">Unpaid</th>
                  <th className="px-2">Due by</th><th className="px-2">Status</th><th className="px-4">Invoice</th>
                </tr>
              </thead>
              <tbody>
                {s.deal_lines.map((l) => {
                  const paid = l.paid_amount + l.adjusted_amount;
                  const pct = l.net_due ? Math.min(100, (paid / l.net_due) * 100) : 0;
                  return (
                    <tr key={`${l.deal}-${l.ser}`} className="border-t align-top hover:bg-muted/30">
                      <td className="px-4 py-2">
                        <Link to={docUrl("RE Land Deal", l.deal).href} className="font-semibold text-primary hover:underline">{l.deal}</Link>
                        <span className="ml-1 text-muted-foreground">Ser {l.ser}</span>
                        <div className="max-w-[220px] truncate text-[11px] text-muted-foreground" title={l.description}>{l.description}</div>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">{l.khasra || "—"}<div className="text-[11px] text-muted-foreground">{l.area_text}</div></td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{money(l.rate)}<div className="text-[11px] text-muted-foreground">per {l.unit}</div></td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{money(l.net_due)}{l.extra_amount > 0 && <div className="text-[11px] text-muted-foreground">incl. ext {money(l.extra_amount)}</div>}</td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                        {money(paid)}
                        <div className="ml-auto mt-1 h-1 w-20 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
                      </td>
                      <td className={cn("px-2 py-2 text-right font-semibold tabular-nums whitespace-nowrap", l.balance > 0.5 ? (l.overdue ? "text-rose-600" : "text-amber-600") : "text-emerald-600")}>{money(Math.max(l.balance, 0))}</td>
                      <td className="px-2 py-2 whitespace-nowrap">{l.date_ext || l.mature_date ? day((l.date_ext || l.mature_date)!) : "—"}{l.date_ext && <div className="text-[11px] text-muted-foreground">extended</div>}</td>
                      <td className="px-2 py-2">
                        <div className="flex flex-wrap gap-1">
                          <Chip tone={l.workflow_state === "Approved" ? "emerald" : l.workflow_state === "Rejected" ? "rose" : "amber"}>{l.workflow_state || "Draft"}</Chip>
                          <Chip tone={l.deal_status === "Completed" || l.deal_status === "Closed" ? "emerald" : l.deal_status === "Disputed" ? "rose" : "sky"}>{l.deal_status}</Chip>
                          {l.status !== "Pending" && <Chip tone="violet">{l.status}</Chip>}
                          {l.overdue ? <Chip tone="rose">Overdue</Chip> : null}
                        </div>
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap">{l.purchase_invoice ? <Link to={docUrl("Purchase Invoice", l.purchase_invoice).href} className="text-primary hover:underline">{l.purchase_invoice}</Link> : <span className="text-muted-foreground">on approval</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {s.ledger.length > 0 && (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b px-4 py-3 text-sm font-semibold">
            <FileText className="h-4 w-4 text-primary" /> Latest ledger entries
            <LedgerLink supplier={s.owner.supplier} company={s.company} className="ml-auto" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-left text-[11px] text-muted-foreground">
                <tr><th className="px-4 py-2">Date</th><th className="px-2">Voucher</th><th className="px-2 text-right">Debit (paid)</th><th className="px-2 text-right">Credit (owed)</th><th className="px-4">Remarks</th></tr>
              </thead>
              <tbody>
                {s.ledger.map((g, i) => (
                  <tr key={`${g.voucher_no}-${i}`} className="border-t hover:bg-muted/30">
                    <td className="px-4 py-1.5 whitespace-nowrap">{day(g.posting_date)}</td>
                    <td className="px-2 whitespace-nowrap"><Link className="text-primary hover:underline" to={docUrl(g.voucher_type, g.voucher_no).href}>{g.voucher_no}</Link></td>
                    <td className="px-2 text-right tabular-nums">{g.debit ? money(g.debit) : ""}</td>
                    <td className="px-2 text-right tabular-nums">{g.credit ? money(g.credit) : ""}</td>
                    <td className="max-w-[380px] truncate px-4 text-muted-foreground" title={g.remarks}>{(g.remarks || "").split("\n")[0]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

const CHIP = {
  emerald: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", rose: "bg-rose-500/10 text-rose-700 dark:text-rose-400",
  amber: "bg-amber-500/10 text-amber-700 dark:text-amber-400", sky: "bg-sky-500/10 text-sky-700 dark:text-sky-400", violet: "bg-violet-500/10 text-violet-700 dark:text-violet-400",
};
function Chip({ tone, children }: { tone: keyof typeof CHIP; children: React.ReactNode }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap", CHIP[tone])}>{children}</span>;
}
