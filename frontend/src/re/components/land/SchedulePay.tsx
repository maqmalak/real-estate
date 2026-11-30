/**
 * Land deal → Schedule: each row's status as a chip, and on rows still owed (Overdue, Due, Partly Paid) a "Pay" button
 * that opens a new seller payment pre-filled with the deal, the owner's Ser#, the payment kind and what is left on the row.
 */
import { Check, HandCoins, Loader2, X } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { get, post } from "@/re/lib/api";
import { cn } from "@/re/lib/utils";

const TONE: Record<string, string> = {
  Paid: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", Overdue: "bg-rose-500/10 text-rose-700 dark:text-rose-400",
  Due: "bg-amber-500/10 text-amber-700 dark:text-amber-400", "Partly Paid": "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  Unpaid: "bg-slate-500/10 text-slate-600 dark:text-slate-400", Refund: "bg-violet-500/10 text-violet-700 dark:text-violet-400",
};
const PAYABLE = new Set(["Overdue", "Due", "Partly Paid"]);

function kindOf(label: string, status: string): string {
  const l = label.toLowerCase();
  if (status === "Refund") return "Refund Received";
  if (l.includes("token")) return "Token";
  if (l.includes("agreement")) return "Agreement";
  if (l.includes("installment")) return "Installment";
  if (l.includes("final")) return "Final";
  if (l.includes("extension")) return "Extension";
  return "Other";
}

export function SchedulePay({ row, deal, disabled }: { row: Record<string, unknown>; deal?: string; disabled?: boolean }) {
  const navigate = useNavigate();
  const status = String(row.status ?? "Unpaid");
  const left = Math.max(Number(row.amount ?? 0) - Number(row.paid ?? 0), 0);
  const payable = Boolean(deal) && !disabled && left > 0.5 && (PAYABLE.has(status) || (status === "Refund" && left > 0.5));
  const pay = () =>
    navigate("/re/d/re-land-payment/new", {
      state: {
        prefill: {
          deal, ser: String(row.ser ?? ""), payment_kind: kindOf(String(row.label ?? ""), status), amount: Math.round(left * 100) / 100,
          remarks: `${row.label ?? "Schedule"} due ${row.due_date ?? ""}`.trim(),
        },
        from: window.location.pathname, fromLabel: deal,
      },
    });
  return (
    <div className="flex items-center gap-1.5">
      <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold", TONE[status] ?? TONE.Unpaid)}>{status}</span>
      {payable && (
        <button
          type="button"
          onClick={pay}
          title={`New seller payment of Rs ${Math.round(left).toLocaleString("en-PK")} for Ser ${row.ser}`}
          className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:opacity-90",
            status === "Overdue" ? "bg-rose-600" : "bg-primary")}
        >
          <HandCoins className="h-3 w-3" /> {status === "Refund" ? "Receive" : "Pay"}
        </button>
      )}
    </div>
  );
}

/** Owner ser# cell: the number with the seller's name, so a payment is never raised against the wrong owner. */
export function ScheduleSer({ row, deal }: { row: Record<string, unknown>; deal?: string }) {
  const { data } = useQuery({
    queryKey: ["payment-lines", deal],
    queryFn: () => get<{ ser: number; owner_name: string }[]>("realestate.land_setup.payment_lines", { deal: deal! }),
    enabled: Boolean(deal),
  });
  const owner = data?.find((l) => String(l.ser) === String(row.ser ?? ""))?.owner_name;
  return (
    <div className="flex min-w-0 items-center gap-2 px-1">
      <span className="grid h-6 min-w-6 place-items-center rounded-md bg-primary/10 px-1.5 text-xs font-bold text-primary">{String(row.ser ?? "—")}</span>
      <span className="truncate text-xs" title={owner}>{owner ?? ""}</span>
    </div>
  );
}

/** Extension / amendment status, with Approve and Reject on a pending, saved row (realestate.land_setup.decide). */
export function DecideCell({ row, deal, kind, onDone }: { row: Record<string, unknown>; deal?: string; kind: "extension" | "amendment"; onDone: () => void }) {
  const [busy, setBusy] = useState<0 | 1 | null>(null);
  const status = String(row.status ?? "Pending");
  const tone = status === "Approved" ? TONE.Paid : status === "Rejected" ? TONE.Overdue : TONE.Due;
  const decide = async (approve: 0 | 1) => {
    if (!deal || !row.name) return;
    if (!window.confirm(`${approve ? "Approve" : "Reject"} this ${kind}${approve ? " — it posts to the accounts" : ""}?`)) return;
    setBusy(approve);
    try {
      await post("realestate.land_setup.decide", { deal, kind, row: String(row.name), approve });
      toast.success(`${kind === "extension" ? "Extension" : "Amendment"} ${approve ? "approved" : "rejected"}`);
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex items-center gap-1.5">
      <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold", tone)}>{status}</span>
      {status === "Pending" && deal && Boolean(row.name) && (
        <>
          <button type="button" disabled={busy !== null} onClick={() => void decide(1)}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50">
            {busy === 1 ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Approve
          </button>
          <button type="button" disabled={busy !== null} onClick={() => void decide(0)}
            className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/10 disabled:opacity-50">
            {busy === 0 ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />} Reject
          </button>
        </>
      )}
    </div>
  );
}
