/**
 * Land deal → Schedule tab: the contract terms the seller schedules are built from, and a "Generate payment schedule"
 * button (RE Land Deal.make_schedule) — each owner gets token, agreement amount, the balance installments and the final
 * payment at registry in proportion to their share of the price. Rebuilding is allowed until a payment is recorded.
 */
import { CalendarRange, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import type { ExtraContext } from "@/components/doc/doc-config";
import { callDocMethod, humanizeError } from "@/services/frappe";

const money = (n: unknown) => `Rs ${Math.round(Number(n) || 0).toLocaleString("en-PK")}`;
const day = (s: unknown) => (s ? new Date(String(s)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");

export function ScheduleBuilder({ ctx, onDone }: { ctx: ExtraContext; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const v = ctx.values;
  const rows = (ctx.rows.schedule ?? []) as unknown[];
  const owners = ((ctx.rows.lines ?? []) as Record<string, unknown>[]).filter((l) => l.status !== "Cancelled").length;
  const paid = Number(v.paid_amount || 0) + Number(v.adjusted_amount || 0);
  const price = Number(v.due_amount || 0);
  const token = Number(v.token_amount || 0), agreement = Number(v.agreement_amount || 0), n = Number(v.installments || 0);
  const each = n ? Math.max(price - token - agreement, 0) / (n + 1) : 0;
  const missing = [!owners && "owner lines", !price && "a price (rate × area)", !v.registry_deadline && "the registry deadline"].filter(Boolean) as string[];

  const generate = async () => {
    if (ctx.isNew || !ctx.name) return toast.error("Save the deal first");
    if (rows.length && !window.confirm(`Replace the ${rows.length} schedule rows with a fresh schedule from the contract terms?`)) return;
    setBusy(true);
    try {
      const count = await callDocMethod<number>("make_schedule", "RE Land Deal", ctx.name);
      toast.success(`Payment schedule generated — ${count ?? ""} rows`);
      onDone();
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setBusy(false);
    }
  };

  const terms = [
    ["Token (bayana)", `${money(token)} · ${day(v.token_date)}`],
    ["Agreement amount", `${money(agreement)} · ${day(v.agreement_date)}`],
    ["Installments", n ? `${n} × ~${money(each)} every ${Number(v.installment_months || 1)} month(s) from ${day(v.first_installment_date)}` : "none"],
    ["Final at registry", `${n ? `~${money(each)}` : money(Math.max(price - token - agreement, 0))} · ${day(v.registry_deadline)}`],
  ];
  return (
    <div className="overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/5 via-card to-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <CalendarRange className="h-5 w-5 text-primary" />
        <div className="min-w-0">
          <div className="text-sm font-semibold">Seller payment schedule</div>
          <div className="text-[11px] text-muted-foreground">Built from the Contract tab terms for {owners} owner{owners === 1 ? "" : "s"}, each in proportion to their share of {money(price)}</div>
        </div>
        <button type="button" onClick={() => void generate()} disabled={busy || paid > 0.5 || missing.length > 0 || ctx.readOnly}
          title={paid > 0.5 ? "Payments are recorded — the schedule can no longer be regenerated" : missing.length ? `Needs ${missing.join(", ")}` : ""}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : rows.length ? <RefreshCw className="h-4 w-4" /> : <CalendarRange className="h-4 w-4" />}
          {rows.length ? "Regenerate schedule" : "Generate payment schedule"}
        </button>
      </div>
      <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {terms.map(([k, val]) => (
          <div key={k} className="rounded-xl border bg-card px-3 py-2">
            <div className="text-[10px] text-muted-foreground">{k}</div>
            <div className="truncate text-xs font-semibold" title={val}>{val}</div>
          </div>
        ))}
      </div>
      {(paid > 0.5 || missing.length > 0) && (
        <p className="px-4 pb-3 text-[11px] text-muted-foreground">
          {paid > 0.5 ? "Payments are recorded, so the schedule is kept; extensions add their own rows." : `To generate it, add ${missing.join(", ")} and save.`}
        </p>
      )}
    </div>
  );
}
