/**
 * Seller payment form: once a deal is chosen its owner lines load (realestate.land_setup.payment_lines) into the Ser#
 * dropdown; picking a Ser# fills the owner, supplier and balance, and this card shows who is being paid — CNIC, mobile,
 * bank / IBAN, attorney, khasra, stage, owed / paid / balance and the due date.
 */
import { useQuery } from "@tanstack/react-query";
import { Banknote, BookOpen, CalendarClock, IdCard, MapPinned, Phone, ScrollText, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { ledgerHref } from "./OwnerSummary";
import { useEffect } from "react";
import type { ExtraContext } from "@/components/doc/doc-config";
import { get } from "@/re/lib/api";
import { cn } from "@/re/lib/utils";

export interface PayLine {
  ser: number; land_owner: string; owner_name: string; supplier: string | null; khasra: string; parcel_stage: string | null; area_text: string;
  rate: number; unit: string; net_due: number; paid_amount: number; adjusted_amount: number; balance: number; status: string; overdue: number;
  mature_date: string | null; date_ext: string | null; cnic: string | null; mobile_no: string | null; bank_name: string | null; account_title: string | null;
  iban: string | null; attorney_name: string | null; bank_account: string | null;
}

const money = (n: number) => `Rs ${Math.round(n ?? 0).toLocaleString("en-PK")}`;
const day = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const mobile = (m: string) => (m.startsWith("+92") ? `0${m.slice(3, 6)}-${m.slice(6)}` : m);

export const serLabel = (l: PayLine) =>
  `Ser ${l.ser} · ${l.owner_name}${l.khasra ? ` · khasra ${l.khasra}` : ""} · ${l.status === "Cancelled" ? `refund due ${money(-l.balance)}` : `balance ${money(l.balance)}`}`;

/** Patch for the payment's owner fields from a deal line (or clear them). */
export function ownerPatch(l?: PayLine) {
  return l
    ? { land_owner: l.land_owner, owner_name: l.owner_name, supplier: l.supplier, balance_before: l.balance }
    : { land_owner: null, owner_name: null, supplier: null, balance_before: null };
}

/** General Ledger for one voucher (this payment's Payment Entry), all dates. */
export const voucherLedgerHref = (voucher: string) => `/accounting/reports/general-ledger?${new URLSearchParams({ voucher_no: voucher })}`;

function LedgerButtons({ ctx, supplier }: { ctx: ExtraContext; supplier?: string | null }) {
  const pe = ctx.values.payment_entry ? String(ctx.values.payment_entry) : "";
  const cls = "inline-flex items-center gap-1 rounded-md border border-primary/30 bg-card px-2.5 py-1.5 text-[11px] font-semibold text-primary shadow-sm hover:bg-primary/10";
  const state = { from: window.location.pathname, fromLabel: ctx.name };
  return (
    <div className="flex flex-wrap gap-2">
      {pe && <Link to={voucherLedgerHref(pe)} state={state} className={cls} title={`GL entries of ${pe}`}><ScrollText className="h-3.5 w-3.5" /> View ledger</Link>}
      {supplier && <Link to={ledgerHref(supplier)} state={state} className={cls} title={`Every entry for ${supplier}`}><BookOpen className="h-3.5 w-3.5" /> Owner ledger</Link>}
    </div>
  );
}

export function PaymentOwner({ ctx }: { ctx: ExtraContext }) {
  const deal = String(ctx.values.deal ?? "");
  const { data: lines } = useQuery({ queryKey: ["payment-lines", deal], queryFn: () => get<PayLine[]>("realestate.land_setup.payment_lines", { deal }), enabled: Boolean(deal), staleTime: 0 });
  const editable = !ctx.readOnly && !ctx.docstatus;
  // keep the deal's lines on the form (the Ser# dropdown reads them); a deal with one owner picks it straight away
  useEffect(() => {
    if (!lines || ctx.values.__lines_for === deal) return;
    const patch: Record<string, unknown> = { __lines: lines, __lines_for: deal };
    if (editable && !ctx.values.ser && lines.length === 1) Object.assign(patch, { ser: String(lines[0].ser) }, ownerPatch(lines[0]));
    // arriving pre-filled (e.g. "Pay" on a schedule row): fill the owner for that Ser#
    const pre = lines.find((l) => String(l.ser) === String(ctx.values.ser ?? ""));
    if (editable && pre && !ctx.values.land_owner) Object.assign(patch, ownerPatch(pre));
    ctx.patch(patch);
  }, [lines, deal, ctx, editable]);
  const line = (lines ?? []).find((l) => String(l.ser) === String(ctx.values.ser ?? ""));
  if (!deal) return null;
  if (!line) {
    return (
      <div className="rounded-2xl border border-dashed bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
        {lines ? `${lines.length} owner line${lines.length === 1 ? "" : "s"} on ${deal} — pick the Ser# being paid to see the owner's details.` : `Loading ${deal}'s owner lines…`}
      </div>
    );
  }
  const settled = line.net_due ? Math.min(100, ((line.paid_amount + line.adjusted_amount) / line.net_due) * 100) : 0;
  const facts = [
    { icon: IdCard, label: "CNIC", value: line.cnic || "—" },
    { icon: Phone, label: "Mobile", value: line.mobile_no ? mobile(line.mobile_no) : "—" },
    { icon: Banknote, label: "Bank / IBAN", value: [line.bank_name, line.iban].filter(Boolean).join(" · ") || "— (cash / pay order)" },
    { icon: UserRound, label: "Attorney", value: line.attorney_name || "—" },
    { icon: MapPinned, label: "Khasra · area", value: `${line.khasra || "—"} · ${line.area_text}${line.parcel_stage ? ` · ${line.parcel_stage}` : ""}` },
    { icon: CalendarClock, label: "Due by", value: line.date_ext || line.mature_date ? `${day((line.date_ext || line.mature_date)!)}${line.date_ext ? " (extended)" : ""}` : "—" },
  ];
  return (
    <div className="overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-primary to-primary/70 text-primary-foreground shadow"><UserRound className="h-5 w-5" /></span>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Paying · {deal} Ser {line.ser}</div>
          <div className="truncate text-base font-bold">{line.owner_name}</div>
          {line.account_title && <div className="text-[11px] text-muted-foreground">Account title: {line.account_title}</div>}
        </div>
        <LedgerButtons ctx={ctx} supplier={line.supplier} />
        <div className="ml-auto grid grid-cols-3 gap-2 text-right">
          {[["Owed", line.net_due, ""], ["Paid", line.paid_amount + line.adjusted_amount, "text-emerald-600"], [line.status === "Cancelled" ? "Refund due" : "Balance", Math.abs(line.balance), line.overdue ? "text-rose-600" : "text-amber-600"]].map(([k, v, c]) => (
            <div key={String(k)} className="rounded-lg border bg-card px-3 py-1.5">
              <div className={cn("text-sm font-bold tabular-nums", String(c))}>{money(Number(v))}</div>
              <div className="text-[10px] text-muted-foreground">{String(k)}{k === "Balance" && line.overdue ? " · overdue" : ""}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="px-4">
        <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500" style={{ width: `${settled}%` }} /></div>
      </div>
      <div className="grid gap-px p-4 sm:grid-cols-2 lg:grid-cols-3">
        {facts.map((f) => (
          <div key={f.label} className="flex items-start gap-2 py-1">
            <f.icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <div className="min-w-0">
              <div className="text-[10px] text-muted-foreground">{f.label}</div>
              <div className="truncate text-xs font-medium" title={f.value}>{f.value}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
