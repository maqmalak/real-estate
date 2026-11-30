/**
 * Land deal → Revisions tab: every saved change to the deal's terms as a numbered revision (realestate.land_revisions) —
 * who, when, why and what changed (before → after) — with the full snapshot of any revision and a compare with today.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Send, CheckCircle2, ChevronDown, Clock, Eye, FilePlus2, GitCompareArrows, History, Pencil, X, XCircle } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { get } from "@/re/lib/api";
import { DealCompare } from "./DealCompare";
import { cn } from "@/re/lib/utils";

interface Change { area: string; field: string; old: unknown; new: unknown }
interface Revision {
  name: string; revision_no: number; event: string; revised_on: string; revised_by: string; revised_by_name: string; reason: string;
  change_count: number; workflow_state: string; status: string; deal_area_display: string; net_due_amount: number; owner_count: number; changes: Change[];
}
interface Snapshot {
  name: string; revision_no: number; event: string; revised_on: string; revised_by: string; reason: string;
  header: { field: string; label: string; value: unknown }[]; totals: Record<string, unknown>;
  lines: Record<string, unknown>[]; schedule: Record<string, unknown>[]; costs: Record<string, unknown>[];
}

const fmt = (v: unknown) => {
  if (v === "" || v === null || v === undefined) return "—";
  if (typeof v === "number") return v.toLocaleString("en-PK", { maximumFractionDigits: 2 });
  if (v === 1 || v === 0) return v ? "Yes" : "No";
  return String(v);
};
const money = (n: unknown) => `Rs ${Number(n ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;
const when = (s: string) => new Date(s.replace(" ", "T")).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function eventLook(e: string) {
  if (e === "Submitted for approval") return { icon: Send, cls: "from-amber-400 to-orange-500", chip: "bg-amber-500/10 text-amber-700" };
  if (e === "Created") return { icon: FilePlus2, cls: "from-sky-500 to-blue-600", chip: "bg-sky-500/10 text-sky-700" };
  if (e === "Approved") return { icon: CheckCircle2, cls: "from-emerald-500 to-teal-600", chip: "bg-emerald-500/10 text-emerald-700" };
  if (e === "Rejected") return { icon: XCircle, cls: "from-rose-500 to-red-600", chip: "bg-rose-500/10 text-rose-700" };
  if (e === "History starts") return { icon: History, cls: "from-slate-400 to-slate-600", chip: "bg-slate-500/10 text-slate-700" };
  if (e === "Pending Approval") return { icon: Clock, cls: "from-amber-400 to-orange-500", chip: "bg-amber-500/10 text-amber-700" };
  return { icon: Pencil, cls: "from-violet-500 to-indigo-600", chip: "bg-violet-500/10 text-violet-700" };
}

function ChangeTable({ changes }: { changes: Change[] }) {
  if (!changes.length) return <p className="text-sm text-muted-foreground">No term changes — a snapshot of the deal as it stood.</p>;
  return (
    <div className="overflow-hidden rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr><th className="px-3 py-2 text-left font-semibold">Where</th><th className="px-3 py-2 text-left font-semibold">Field</th><th className="px-3 py-2 text-left font-semibold">Before</th><th className="w-6" /><th className="px-3 py-2 text-left font-semibold">After</th></tr>
        </thead>
        <tbody className="divide-y">
          {changes.map((c, i) => {
            const added = c.field === "Added", removed = c.field === "Removed";
            return (
              <tr key={i} className={cn(added && "bg-emerald-500/[0.05]", removed && "bg-rose-500/[0.05]")}>
                <td className="px-3 py-2 font-medium">{c.area}</td>
                <td className="px-3 py-2 text-muted-foreground">{added ? <span className="font-semibold text-emerald-700">Added</span> : removed ? <span className="font-semibold text-rose-700">Removed</span> : c.field}</td>
                <td className={cn("px-3 py-2 tabular-nums", !added && "text-rose-700/90 line-through decoration-rose-400/60")}>{added ? "" : fmt(c.old)}</td>
                <td className="text-muted-foreground"><ArrowRight className="h-3.5 w-3.5" /></td>
                <td className="px-3 py-2 font-medium tabular-nums text-emerald-700">{removed ? "" : fmt(c.new)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SnapshotDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ["re-deal-revision", name], queryFn: () => get<Snapshot>("realestate.land_revisions.revision", { name }) });
  return createPortal(
    <div className="fixed inset-0 z-[200] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-card shadow-2xl">
        <div className="flex items-center gap-3 border-b px-5 py-3">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-bold text-white">R{data?.revision_no ?? ""}</span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-tight">Revision {data?.revision_no} · {data?.event}</p>
            <p className="text-xs text-muted-foreground">{data ? `${when(data.revised_on)} · ${data.revised_by}` : "Loading…"}{data?.reason ? ` · “${data.reason}”` : ""}</p>
          </div>
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg hover:bg-muted" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-5 overflow-y-auto p-5">
          {data && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[["Deal area", data.totals.deal_area_display], ["Net due", money(data.totals.net_due_amount)], ["Due", money(data.totals.due_amount)], ["Transfer costs", money(data.totals.transfer_cost_total)]].map(([l, v]) => (
                  <div key={String(l)} className="rounded-xl border bg-muted/30 p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{String(l)}</p><p className="mt-0.5 font-semibold tabular-nums">{fmt(v)}</p></div>
                ))}
              </div>
              <section>
                <h4 className="mb-2 text-sm font-bold">Owner lines ({data.lines.length})</h4>
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground"><tr>{["#", "Owner", "Khasra", "Kanal", "Marla", "Rate", "Unit", "Extra", "Mature", "Status"].map((h) => <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
                    <tbody className="divide-y">{data.lines.map((l, i) => (
                      <tr key={i}>{[l.ser, l.owner_name || l.land_owner, l.khasra_nos || l.parcel, l.kanal, l.marla, l.rate, l.unit, l.extra_amount, l.mature_date, l.status].map((v, k) => <td key={k} className="px-3 py-2 tabular-nums">{fmt(v)}</td>)}</tr>
                    ))}</tbody>
                  </table>
                </div>
              </section>
              {data.schedule.length > 0 && (
                <section>
                  <h4 className="mb-2 text-sm font-bold">Seller schedule ({data.schedule.length})</h4>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{data.schedule.map((s, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"><span>{fmt(s.label)} <span className="text-xs text-muted-foreground">{fmt(s.due_date)}</span></span><b className="tabular-nums">{money(s.amount)}</b></div>
                  ))}</div>
                </section>
              )}
              <section>
                <h4 className="mb-2 text-sm font-bold">Deal terms</h4>
                <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">{data.header.map((h) => (
                  <div key={h.field} className="min-w-0 border-b border-dashed pb-1.5"><dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{h.label}</dt><dd className="truncate text-sm" title={String(h.value)}>{fmt(h.value)}</dd></div>
                ))}</dl>
              </section>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function DealRevisions({ name, current }: { name?: string; current?: number }) {
  const { data, isLoading } = useQuery({
    queryKey: ["re-deal-revisions", name, current], enabled: Boolean(name), queryFn: () => get<Revision[]>("realestate.land_revisions.revisions", { deal: name! }),
  });
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [cmp, setCmp] = useState<{ rev: number; rows: Change[] } | null>(null);
  if (!name) return <p className="text-sm text-muted-foreground">Revisions start once the deal is saved.</p>;
  const compare = async (rev: number) => setCmp({ rev, rows: await get<Change[]>("realestate.land_revisions.compare", { deal: name, a: rev }) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-gradient-to-r from-indigo-500/[0.07] via-violet-500/[0.04] to-transparent p-4">
        <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md"><History className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Revision history</p>
          <p className="text-xs text-muted-foreground">Starts when the deal is submitted for approval (R1); after that every saved change to owners, khasra, area, rate, amounts, dates, schedule, costs, approval and status is a revision. Draft edits, payments and ledger refreshes are not.</p>
        </div>
        <span className="rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-bold text-indigo-700">Current: R{data?.length ? (current ?? data[0].revision_no) : "—"}</span>
      </div>

      {data && data.length > 1 && <DealCompare deal={name} revisions={data.map((r) => r.revision_no)} />}

      {!isLoading && data && !data.length && (
        <div className="rounded-2xl border border-dashed bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
          No revisions yet — this deal is still a draft. Revision R1 is recorded when it is <b>submitted for approval</b>.
        </div>
      )}
      {isLoading ? <div className="h-40 animate-pulse rounded-2xl border bg-card" /> : (
        <ol className="relative space-y-3 before:absolute before:bottom-4 before:left-[19px] before:top-4 before:w-0.5 before:bg-gradient-to-b before:from-indigo-300 before:to-transparent">
          {(data ?? []).map((r, i) => {
            const look = eventLook(r.event);
            const isOpen = open === r.name || (open === null && i === 0);
            return (
              <li key={r.name} className="relative pl-12">
                <span className={cn("absolute left-0 top-3 grid size-10 place-items-center rounded-xl bg-gradient-to-br text-[11px] font-bold text-white shadow-md ring-4 ring-background", look.cls)}>R{r.revision_no}</span>
                <div className="overflow-hidden rounded-2xl border bg-card">
                  <button type="button" onClick={() => setOpen(isOpen ? "" : r.name)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-muted/40" aria-expanded={isOpen}>
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", look.chip)}><look.icon className="h-3.5 w-3.5" />{r.event}</span>
                    <span className="text-sm font-semibold">{r.change_count ? `${r.change_count} change${r.change_count > 1 ? "s" : ""}` : "Snapshot"}</span>
                    <span className="text-xs text-muted-foreground">{when(r.revised_on)} · {r.revised_by_name}</span>
                    <span className="ml-auto hidden text-xs tabular-nums text-muted-foreground sm:block">{r.deal_area_display} · {money(r.net_due_amount)} · {r.owner_count} owners</span>
                    <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition", isOpen && "rotate-180")} />
                  </button>
                  {isOpen && (
                    <div className="space-y-3 border-t px-4 py-3">
                      {r.reason && <p className="rounded-lg border-l-4 border-indigo-400 bg-indigo-500/[0.05] px-3 py-2 text-sm italic">“{r.reason}”</p>}
                      <ChangeTable changes={r.changes} />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setView(r.name)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"><Eye className="h-3.5 w-3.5" />View deal at R{r.revision_no}</button>
                        {i > 0 && <button type="button" onClick={() => void compare(r.revision_no)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"><GitCompareArrows className="h-3.5 w-3.5" />Compare R{r.revision_no} with now</button>}
                      </div>
                      {cmp?.rev === r.revision_no && (
                        <div className="space-y-2 rounded-xl border border-dashed p-3">
                          <p className="text-xs font-semibold text-muted-foreground">Since R{r.revision_no}: {cmp.rows.length} change{cmp.rows.length === 1 ? "" : "s"}</p>
                          <ChangeTable changes={cmp.rows} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {view && <SnapshotDialog name={view} onClose={() => setView(null)} />}
    </div>
  );
}

/** "Revised · R3" marker for the deal list and cards (nothing for a deal still at its first revision). */
export function RevisionBadge({ n, quiet }: { n: number; quiet?: boolean }) {
  if (!n || n <= 1) return quiet ? null : <span className="text-xs text-muted-foreground">R{n || 1}</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm" title={`Revised ${n - 1} time${n > 2 ? "s" : ""} since it was first recorded`}>
      <History className="h-3 w-3" />Revised · R{n}
    </span>
  );
}
