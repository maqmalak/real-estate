/**
 * Side-by-side comparison of two versions of a land deal (any two revisions, or a revision and the deal as it is now):
 * changed values red (before) → green (after), added owner lines / schedule rows green, removed ones red.
 * Data: realestate.land_revisions.side_by_side.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Eye, EyeOff, GitCompareArrows, Minus, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { get } from "@/re/lib/api";
import { cn } from "@/re/lib/utils";

type Row = Record<string, unknown>;
interface Snap { header: Row; totals: Row; lines: Row[]; schedule: Row[]; costs: Row[]; extensions: Row[]; amendments: Row[] }
interface Side { label: string; event: string; when: string; by: string; snapshot: Snap }
interface Data { a: Side; b: Side; labels: Record<string, string>; columns: Record<string, Record<string, string>>; keys: Record<string, string[]>; changes: unknown[] }

const show = (v: unknown) => (v === "" || v === null || v === undefined ? "—" : typeof v === "number" ? v.toLocaleString("en-PK", { maximumFractionDigits: 2 }) : String(v));
const same = (x: unknown, y: unknown) => String(x ?? "") === String(y ?? "");
const TABLE_LABEL: Record<string, string> = { lines: "Owner lines", schedule: "Seller schedule", costs: "Costs", extensions: "Extensions", amendments: "Amendments" };
const TABLE_COLS: Record<string, string[]> = {
  lines: ["ser", "owner_name", "khasra_nos", "kanal", "marla", "rate", "unit", "extra_amount", "mature_date", "status"],
  schedule: ["label", "due_date", "amount"], costs: ["cost_head", "payee", "amount", "remarks"],
  extensions: ["ser", "extra_amount", "new_date", "status"], amendments: ["amendment_type", "ser", "details", "status"],
};

function keyOf(row: Row, keys: string[], i: number, table?: string) {
  if (table === "lines") return String(row.ser || i + 1); // owner lines by serial, else position
  const k = keys.map((f) => String(row[f] ?? "")).join("|");
  return k.replace(/\|/g, "") ? k : `#${i}`;
}

/** Cell showing old (red, struck) above new (green) when they differ. */
function Cell({ a, b }: { a: unknown; b: unknown }) {
  if (same(a, b)) return <span className="tabular-nums">{show(b)}</span>;
  return (
    <span className="flex flex-col gap-0.5 tabular-nums">
      <span className="rounded bg-rose-500/10 px-1.5 text-rose-700 line-through decoration-rose-500/60 dark:text-rose-300">{show(a)}</span>
      <span className="rounded bg-emerald-500/15 px-1.5 font-semibold text-emerald-700 dark:text-emerald-300">{show(b)}</span>
    </span>
  );
}

function TableDiff({ table, a, b, keys, labels, showSame }: { table: string; a: Row[]; b: Row[]; keys: string[]; labels: Record<string, string>; showSame: boolean }) {
  const cols = TABLE_COLS[table];
  const rows = useMemo(() => {
    const A = new Map(a.map((r, i) => [keyOf(r, keys, i, table), r]));
    const B = new Map(b.map((r, i) => [keyOf(r, keys, i, table), r]));
    const out: { k: string; a?: Row; b?: Row; kind: "same" | "changed" | "added" | "removed" }[] = [];
    for (const [k, rb] of B) {
      const ra = A.get(k);
      out.push({ k, a: ra, b: rb, kind: !ra ? "added" : cols.some((c) => !same(ra[c], rb[c])) ? "changed" : "same" });
    }
    for (const [k, ra] of A) if (!B.has(k)) out.push({ k, a: ra, kind: "removed" });
    return out;
  }, [a, b, keys, cols, table]);
  const changed = rows.filter((r) => r.kind !== "same").length;
  const visible = showSame ? rows : rows.filter((r) => r.kind !== "same");
  if (!rows.length) return null;
  return (
    <section className="space-y-2">
      <h4 className="flex items-center gap-2 text-sm font-bold">{TABLE_LABEL[table]}
        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", changed ? "bg-amber-500/15 text-amber-700" : "bg-muted text-muted-foreground")}>{changed ? `${changed} changed` : "no change"}</span>
      </h4>
      {visible.length > 0 && (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-[13px]">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-wide text-muted-foreground">
              <tr><th className="w-8" />{cols.map((c) => <th key={c} className="px-2.5 py-2 text-left font-semibold">{labels[c] ?? c}</th>)}</tr>
            </thead>
            <tbody className="divide-y">
              {visible.map((r) => (
                <tr key={r.k} className={cn(r.kind === "added" && "bg-emerald-500/[0.08]", r.kind === "removed" && "bg-rose-500/[0.08]", r.kind === "changed" && "bg-amber-500/[0.04]")}>
                  <td className="px-2 text-center">
                    {r.kind === "added" ? <Plus className="mx-auto h-4 w-4 text-emerald-600" /> : r.kind === "removed" ? <Minus className="mx-auto h-4 w-4 text-rose-600" /> : r.kind === "changed" ? <span className="mx-auto block size-2 rounded-full bg-amber-500" /> : null}
                  </td>
                  {cols.map((c) => (
                    <td key={c} className={cn("px-2.5 py-1.5 align-top", r.kind === "removed" && "text-rose-700 line-through decoration-rose-500/50", r.kind === "added" && "font-medium text-emerald-700")}>
                      {r.kind === "changed" ? <Cell a={r.a?.[c]} b={r.b?.[c]} /> : show((r.b ?? r.a)?.[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function DealCompare({ deal, revisions }: { deal: string; revisions: number[] }) {
  const latest = revisions[0] ?? 1;
  const [a, setA] = useState<number>(revisions[revisions.length - 1] ?? 1);
  const [b, setB] = useState<number | 0>(0); // 0 = now
  const [showSame, setShowSame] = useState(false);
  const { data, isFetching } = useQuery({
    queryKey: ["re-deal-compare", deal, a, b, latest], placeholderData: (p) => p,
    queryFn: () => get<Data>("realestate.land_revisions.side_by_side", b ? { deal, a, b } : { deal, a }),
  });
  const header = useMemo(() => {
    if (!data) return [];
    const fa = data.a.snapshot.header, fb = data.b.snapshot.header;
    return Object.keys(data.labels).map((f) => ({ f, label: data.labels[f], a: fa[f], b: fb[f], changed: !same(fa[f], fb[f]) }))
      .filter((r) => showSame ? (r.a !== "" || r.b !== "") : r.changed);
  }, [data, showSame]);
  const changedFields = data ? Object.keys(data.labels).filter((f) => !same(data.a.snapshot.header[f], data.b.snapshot.header[f])).length : 0;
  const sel = "field h-9 w-auto py-0 pr-8 text-sm font-semibold";

  return (
    <div className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-rose-500 via-amber-500 to-emerald-500 text-white shadow-md"><GitCompareArrows className="h-5 w-5" /></span>
        <p className="font-semibold">Compare versions</p>
        <div className="flex items-center gap-2">
          <select className={cn(sel, "border-rose-400/60 text-rose-700")} value={a} onChange={(e) => setA(Number(e.target.value))} aria-label="From revision">
            {revisions.map((n) => <option key={n} value={n}>R{n}</option>)}
          </select>
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
          <select className={cn(sel, "border-emerald-500/60 text-emerald-700")} value={b} onChange={(e) => setB(Number(e.target.value))} aria-label="To revision">
            <option value={0}>Now (current)</option>
            {revisions.map((n) => <option key={n} value={n}>R{n}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => setShowSame((s) => !s)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted">
          {showSame ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{showSame ? "Hide unchanged" : "Show unchanged"}
        </button>
      </div>

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {([["a", data.a, "border-rose-400/50 bg-rose-500/[0.05]", "text-rose-700"], ["b", data.b, "border-emerald-500/50 bg-emerald-500/[0.05]", "text-emerald-700"]] as const).map(([k, s, box, txt]) => (
              <div key={k} className={cn("rounded-xl border-l-4 p-3", box)}>
                <p className={cn("text-xs font-bold uppercase tracking-wider", txt)}>{k === "a" ? "Before" : "After"} · {s.label}</p>
                <p className="text-sm font-semibold">{s.event}</p>
                <p className="text-xs text-muted-foreground">{s.when.slice(0, 16)} · {s.by}</p>
                <p className="mt-1 text-xs tabular-nums text-muted-foreground">{show(s.snapshot.totals.deal_area_display)} · Rs {show(s.snapshot.totals.net_due_amount)} · {s.snapshot.lines.length} owners</p>
              </div>
            ))}
          </div>
          <div className={cn("flex flex-wrap gap-2 text-xs", isFetching && "opacity-60")}>
            <span className="rounded-full bg-amber-500/15 px-2.5 py-1 font-bold text-amber-700">{data.changes.length} change{data.changes.length === 1 ? "" : "s"} in all</span>
            <span className="rounded-full bg-muted px-2.5 py-1 font-semibold">{changedFields} deal term{changedFields === 1 ? "" : "s"}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-700"><span className="size-2 rounded-full bg-rose-500" />before / removed</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-700"><span className="size-2 rounded-full bg-emerald-500" />after / added</span>
          </div>

          <section className="space-y-2">
            <h4 className="text-sm font-bold">Deal terms</h4>
            {header.length ? (
              <div className="overflow-hidden rounded-xl border">
                <table className="w-full text-[13px]">
                  <thead className="bg-muted/50 text-[10px] uppercase tracking-wide text-muted-foreground">
                    <tr><th className="px-3 py-2 text-left font-semibold">Term</th><th className="px-3 py-2 text-left font-semibold text-rose-700">{data.a.label}</th><th className="px-3 py-2 text-left font-semibold text-emerald-700">{data.b.label}</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {header.map((r) => (
                      <tr key={r.f} className={cn(r.changed && "bg-amber-500/[0.04]")}>
                        <td className="w-48 px-3 py-2 font-medium">{r.changed && <span className="mr-1.5 inline-block size-2 rounded-full bg-amber-500" />}{r.label}</td>
                        <td className={cn("px-3 py-2", r.changed && "bg-rose-500/10 text-rose-700 line-through decoration-rose-500/50")}>{show(r.a)}</td>
                        <td className={cn("px-3 py-2", r.changed && "bg-emerald-500/15 font-semibold text-emerald-700")}>{show(r.b)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="rounded-xl border border-dashed px-3 py-2 text-sm text-muted-foreground">No deal terms changed between {data.a.label} and {data.b.label}.</p>}
          </section>

          {(["lines", "schedule", "costs", "extensions", "amendments"] as const).map((t) => (
            <TableDiff key={t} table={t} a={data.a.snapshot[t] ?? []} b={data.b.snapshot[t] ?? []} keys={data.keys[t] ?? []} labels={data.columns[t] ?? {}} showSame={showSame} />
          ))}
        </>
      )}
    </div>
  );
}
