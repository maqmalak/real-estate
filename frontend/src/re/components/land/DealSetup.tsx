/**
 * Land deal → "Before you start": the master data a deal stands on (owners, khasras, brokers) with one-click "New owner",
 * "New khasra" and "New broker" dialogs, and a live check of the owner lines (realestate.land_setup.deal_masters) —
 * a seller missing from the khasra's fard is fixed in place with "Add to fard".
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Info, Landmark, Loader2, MapPinned, Plus, UserPlus, Users, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { LinkQuickCreateDialog, useQuickCreate } from "@/components/forms/link-quick-create";
import type { ExtraContext } from "@/components/doc/doc-config";
import { get, post } from "@/re/lib/api";
import { cn } from "@/re/lib/utils";

interface Issue { kind: string; level: "error" | "warn" | "info"; idx: number; text: string; parcel?: string; land_owner?: string; area_sqft?: number; fix?: string | null }
interface Masters { counts: { owners: number; khasras: number; khasras_all: number; brokers: number }; issues: Issue[] }

const LINE_KEYS = ["idx", "land_owner", "parcel", "line_type", "kanal", "marla", "sqft", "area_sqft", "status"];

function NewButton({ doctype, label, icon: Icon, onCreated }: { doctype: string; label: string; icon: typeof Plus; onCreated: (name: string) => void }) {
  const spec = useQuickCreate(doctype);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={!spec}
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/10 disabled:opacity-50"
      >
        <Icon className="h-3.5 w-3.5" /> {label}
      </button>
      <LinkQuickCreateDialog doctype={doctype} spec={spec} open={open} onClose={() => setOpen(false)} onCreated={(n) => { setOpen(false); onCreated(n); }} />
    </>
  );
}

export function DealSetup({ ctx }: { ctx: ExtraContext }) {
  const qc = useQueryClient();
  const project = String(ctx.values.project ?? "");
  const lines = useMemo(
    () => ((ctx.rows.lines ?? []) as Record<string, unknown>[]).map((r, i) => Object.fromEntries(LINE_KEYS.map((k) => [k, k === "idx" ? (r.idx ?? i + 1) : r[k]]))),
    [ctx.rows.lines],
  );
  const key = JSON.stringify(lines);
  const { data, isFetching, refetch } = useQuery({
    queryKey: ["deal-masters", project, key],
    queryFn: () => get<Masters>("realestate.land_setup.deal_masters", { project, lines: key }),
    staleTime: 15_000,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const fixFard = async (i: Issue) => {
    setBusy(`${i.idx}-${i.parcel}`);
    try {
      const r = await post<{ added: boolean; khasra?: string }>("realestate.land_setup.add_to_fard", { parcel: i.parcel!, land_owner: i.land_owner!, area_sqft: i.area_sqft ?? 0 });
      toast.success(r.added ? `Added to the fard of khasra ${r.khasra}` : "Already on the fard");
      void qc.invalidateQueries({ queryKey: ["deal-masters"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const created = (what: string) => (name: string) => {
    toast.success(`${what} ${name} created — pick it in the owner lines`);
    void refetch();
  };

  const c = data?.counts;
  const issues = data?.issues ?? [];
  const errors = issues.filter((i) => i.level === "error").length;
  const tiles = [
    { label: "Land owners", value: c?.owners, icon: Users, tone: "from-sky-500 to-blue-600" },
    { label: project ? "Khasras in project" : "Khasras", value: project ? c?.khasras : c?.khasras_all, icon: MapPinned, tone: "from-emerald-500 to-teal-600" },
    { label: "Brokers / payees", value: c?.brokers, icon: Landmark, tone: "from-violet-500 to-indigo-600" },
  ];

  return (
    <div className="mb-4 overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/5 via-card to-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <div>
          <div className="text-sm font-semibold">{ctx.isNew ? "Before you start — master data" : "Master data & owner-line check"}</div>
          <div className="text-[11px] text-muted-foreground">Owners, khasras (with their fard co-owners) and brokers the deal links to. Every picker below also has its own “+”.</div>
        </div>
        {!ctx.readOnly && (
          <div className="ml-auto flex flex-wrap gap-2">
            <NewButton doctype="RE Land Owner" label="New owner" icon={UserPlus} onCreated={created("Owner")} />
            <NewButton doctype="RE Land Parcel" label="New khasra" icon={MapPinned} onCreated={created("Khasra")} />
            <NewButton doctype="Supplier" label="New broker / payee" icon={Plus} onCreated={created("Supplier")} />
          </div>
        )}
      </div>
      <div className="grid gap-3 p-4 sm:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2">
            <span className={cn("grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br text-white shadow", t.tone)}><t.icon className="h-4 w-4" /></span>
            <div>
              <div className="text-lg font-bold tabular-nums leading-tight">{t.value ?? "…"}</div>
              <div className="text-[11px] text-muted-foreground">{t.label}</div>
            </div>
          </div>
        ))}
      </div>
      {lines.length > 0 && (
        <div className="border-t px-4 py-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
            {isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : issues.length ? <AlertTriangle className="h-3.5 w-3.5 text-amber-500" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
            {issues.length ? `${issues.length} thing${issues.length > 1 ? "s" : ""} to check in the owner lines${errors ? ` · ${errors} will block saving` : ""}` : "Owner lines check out — every seller is on the khasra's fard"}
          </div>
          {issues.length > 0 && (
            <ul className="space-y-1.5">
              {issues.map((i, n) => {
                const Icon = i.level === "error" ? XCircle : i.level === "warn" ? AlertTriangle : Info;
                return (
                  <li key={n} className={cn("flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 text-xs",
                    i.level === "error" ? "border-rose-500/30 bg-rose-500/5" : i.level === "warn" ? "border-amber-500/30 bg-amber-500/5" : "border-sky-500/20 bg-sky-500/5")}>
                    <Icon className={cn("h-3.5 w-3.5 shrink-0", i.level === "error" ? "text-rose-600" : i.level === "warn" ? "text-amber-600" : "text-sky-600")} />
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">Row {i.idx}</span>
                    <span className="min-w-0 flex-1">{i.text}</span>
                    {i.fix && !ctx.readOnly && (
                      <button type="button" disabled={busy !== null} onClick={() => void fixFard(i)}
                        className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
                        {busy === `${i.idx}-${i.parcel}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} {i.fix}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
