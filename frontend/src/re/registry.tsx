/** The real-estate DocTypes that get generated React lists / forms, their sidebar group, icon and extras. */
import {
  Archive, Building, CalendarCheck, ClipboardList, FileBadge, FileText, Grid3x3, HandCoins, Layers, ListChecks, Map, MapPinned,
  Megaphone, MessageCircle, MessagesSquare, Receipt, Ruler, Settings, Upload, Wallet, Wrench, Zap, Repeat2, Ban, Combine, BadgePercent,
  CheckCircle2, XCircle, Send, Gavel, LandPlot, ScrollText, UserSquare2, CalendarRange, History, BookOpen, type LucideIcon,
} from "lucide-react";
import toast from "react-hot-toast";
import { Link, useSearchParams } from "react-router-dom";
import type { DocConfig, DocValues, ExtraContext, FormAction } from "@/components/doc/doc-config";
import { get } from "@/re/lib/api";
import { mutate as globalMutate } from "swr";
import { queryClient } from "./ReProviders";
import { callDocMethod, humanizeError, postCall } from "@/services/frappe";
import { slugOf, type Enhancer } from "./meta/buildConfig";
import { BookingPlanPreview, PlanPreview } from "./components/record/PlanPreview";
import { PlanCards, PlanUsage } from "./components/record/PlanInsights";
import { CommissionPay } from "./components/record/CommissionPay";
import { openGenerateDocs } from "./components/record/GenerateDocs";
import { ProjectCards, ProjectProfile } from "./components/record/ProjectProfile";
import { BlockCards, BlockGauge, BlockProfile, BlockStock } from "./components/record/BlockProfile";
import { PlotInsights } from "./components/record/PlotInsights";
import { SizeInsights } from "./components/record/SizeInsights";
import { SocietyInsights } from "./components/record/SocietyInsights";
import { BillBreakup } from "./components/record/BillBreakup";
import { ChargeHeadCell, ChargeHeadInsights, FeatureCell, InfrastructureInsights, MaintenancePlanInsights, PlanCell } from "./components/record/OpsInsights";
import { AreaMap } from "./components/map/AreaMap";
import { LocationCapture } from "./components/map/LocationCapture";
import { ImportPreview } from "./components/map/ImportPreview";
import { PlotProfile } from "./components/record/PlotProfile";
import { DealRevisions, RevisionBadge } from "./components/land/DealRevisions";
import { DealSetup } from "./components/land/DealSetup";
import { TransferCostDonut } from "./components/land/TransferCostDonut";
import { ScheduleBuilder } from "./components/land/ScheduleBuilder";
import { DealDefaultsAutoload } from "./components/land/DealDefaultsAutoload";
import { DecideCell, SchedulePay, ScheduleSer } from "./components/land/SchedulePay";

/** Schedule status + "Pay" — the deal's name comes from the route (/re/d/re-land-deal/LD-00016). */
function dealFromRoute(): string | undefined {
  const d = decodeURIComponent(window.location.pathname.split("/re-land-deal/")[1]?.split("/")[0] ?? "");
  return d && d !== "new" ? d : undefined;
}
function SchedulePayCell({ row }: { row: Record<string, unknown> }) {
  const deal = dealFromRoute() ?? "";
  return <SchedulePay row={row} deal={deal && deal !== "new" ? deal : undefined} disabled={!row.name} />;
}
import { PaymentOwner, ownerPatch, serLabel, voucherLedgerHref, type PayLine } from "./components/land/PaymentOwner";

// Punjab revenue units (realestate.land_calc): 1 Kanal = 20 Marla, 1 Marla = 9 Sarsai = 272 sqft
const MARLA_SQFT = 272;
const toSqft = (kanal: number, marla: number, sqft = 0, sarsai = 0) => Math.round(((kanal * 20 + marla + sarsai / 9) * MARLA_SQFT + sqft) * 10000) / 10000;
function splitSqft(total: number): [number, number, number] {
  const marlas = Math.floor((Math.max(total, 0) + 1e-6) / MARLA_SQFT);
  return [Math.floor(marlas / 20), marlas % 20, Math.round((total - marlas * MARLA_SQFT) * 100) / 100];
}
/** Owner-line defaults for a khasra (realestate.land_setup.line_defaults): the owner's unsold share and the khasra's rate. */
async function lineDefaults(parcel: string, row: Record<string, unknown>, vals: Record<string, unknown>) {
  const deal = decodeURIComponent(window.location.pathname.split("/re-land-deal/")[1]?.split("/")[0] ?? "");
  const d = await get<{ stage: string; kanal: number; marla: number; sqft: number; rate: number; unit: string }>("realestate.land_setup.line_defaults", {
    parcel, land_owner: (row.land_owner as string) || "", deal: deal && deal !== "new" ? deal : "",
  });
  const out: Record<string, unknown> = { parcel_stage: d.stage ?? null };
  if (!(Number(row.kanal) || Number(row.marla) || Number(row.sqft))) Object.assign(out, { kanal: d.kanal, marla: d.marla, sqft: d.sqft });
  if (!Number(row.rate) && d.rate) Object.assign(out, { rate: d.rate, unit: d.unit });
  else if (!row.unit) out.unit = String(vals.rate_unit || d.unit || "Kanal");
  return out;
}

function fmtArea(total: number): string {
  const [k, m, s] = splitSqft(total);
  return [k ? `${k}K` : "", m ? `${m}M` : "", s ? `${s}sqft` : ""].filter(Boolean).join("-") || "0";
}

const STAGE_TONE: Record<string, string> = {
  Acquired: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", "Possession Taken": "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  "Registry / Mutation Done": "bg-teal-500/10 text-teal-700 dark:text-teal-400", "Payment in Progress": "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  "Agreement Signed": "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400", "Token Paid": "bg-violet-500/10 text-violet-700 dark:text-violet-400",
  Disputed: "bg-rose-500/10 text-rose-700 dark:text-rose-400", Dropped: "bg-slate-500/10 text-slate-600 dark:text-slate-400",
};
function StageChip({ stage }: { stage?: string }) {
  if (!stage) return <span className="px-2 text-xs text-muted-foreground">—</span>;
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${STAGE_TONE[stage] ?? "bg-amber-500/10 text-amber-700 dark:text-amber-400"}`}>{stage}</span>;
}
import { ChecklistAutoload } from "./components/land/ChecklistAutoload";
import { LedgerLink, OwnerSummary, ledgerHref } from "./components/land/OwnerSummary";

export interface ReDoc {
  doctype: string;
  label: string;
  group: "Land" | "Society" | "Sales & Collections" | "Operations" | "CRM & WhatsApp" | "Society Ops" | "Documents" | "Setup";
  icon: LucideIcon;
}

export const RE_DOCS: ReDoc[] = [
  { doctype: "RE Land Parcel", label: "Land Parcels (khasras)", group: "Land", icon: LandPlot },
  { doctype: "RE Land Deal", label: "Land Deals", group: "Land", icon: ScrollText },
  { doctype: "RE Land Payment", label: "Seller Payments", group: "Land", icon: Wallet },
  { doctype: "RE Plot Adjustment", label: "Plot Adjustments (against land)", group: "Land", icon: Combine },
  { doctype: "RE Land Owner", label: "Land Owners", group: "Land", icon: UserSquare2 },
  { doctype: "RE Land Case", label: "Court Cases", group: "Land", icon: Gavel },
  { doctype: "RE Transfer Cost Rate", label: "Transfer Cost Rates", group: "Land", icon: BadgePercent },
  { doctype: "RE Project", label: "Projects", group: "Setup", icon: Building },
  { doctype: "RE Block", label: "Blocks", group: "Society", icon: Layers },
  { doctype: "RE Plot", label: "Plots (records)", group: "Society", icon: Grid3x3 },
  { doctype: "RE Plot Size", label: "Plot Sizes & Prices", group: "Setup", icon: Ruler },
  { doctype: "RE Map Feature", label: "Infrastructure & Map Features", group: "Society", icon: MapPinned },
  { doctype: "RE Map Import", label: "Map Import (KML / GeoJSON)", group: "Setup", icon: Upload },
  { doctype: "RE Booking", label: "Bookings", group: "Sales & Collections", icon: ClipboardList },
  { doctype: "RE Payment", label: "Receipts", group: "Sales & Collections", icon: Wallet },
  { doctype: "RE Payment Plan", label: "Payment Plans", group: "Setup", icon: CalendarCheck },
  { doctype: "RE Plot Transfer", label: "Plot Transfers", group: "Operations", icon: Repeat2 },
  { doctype: "RE Booking Cancellation", label: "Cancellations & Refunds", group: "Operations", icon: Ban },
  { doctype: "RE Plot Merge", label: "Plot Merges", group: "Operations", icon: Combine },
  { doctype: "RE Surcharge", label: "Late Payment Surcharges", group: "Operations", icon: BadgePercent },
  { doctype: "RE Surcharge Waiver", label: "Surcharge Waivers", group: "Operations", icon: BadgePercent },
  { doctype: "RE Re-allotment", label: "Re-allotments", group: "Operations", icon: Repeat2 },
  { doctype: "RE Commission", label: "Commissions", group: "Operations", icon: HandCoins },
  { doctype: "RE Society Bill", label: "Society Bills", group: "Society Ops", icon: Receipt },
  { doctype: "RE Charge Head", label: "Charge Heads", group: "Society Ops", icon: HandCoins },
  { doctype: "RE Maintenance Plan", label: "Maintenance Plans", group: "Society Ops", icon: Wrench },
  { doctype: "RE Site Visit", label: "Site Visits", group: "CRM & WhatsApp", icon: Map },
  { doctype: "RE Conversation", label: "WhatsApp Chats", group: "CRM & WhatsApp", icon: MessageCircle },
  { doctype: "RE Broadcast", label: "Broadcasts", group: "CRM & WhatsApp", icon: Megaphone },
  { doctype: "RE Quick Reply", label: "Quick Replies", group: "CRM & WhatsApp", icon: Zap },
  { doctype: "RE Reminder Log", label: "Reminder Log", group: "CRM & WhatsApp", icon: MessagesSquare },
  { doctype: "RE Generated Document", label: "Generated Documents", group: "Documents", icon: FileBadge },
  { doctype: "RE Vault Document", label: "Document Vault", group: "Documents", icon: Archive },
  { doctype: "RE Settings", label: "Settings", group: "Setup", icon: Settings },
];

export const docBase = (doctype: string) => `/re/d/${slugOf(doctype)}`;
export const bySlug = (slug: string) => RE_DOCS.find((d) => slugOf(d.doctype) === slug);

const money = (v: unknown) => `Rs ${Number(v ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;

/** "Generate <document>" actions (PDF on the letterhead, stored as a new version and opened). */
/** One-click messages from a form: WhatsApp template, then SMS / email fallback. */
const sendActions = (doctype: string, items: [string, ((c: ExtraContext) => boolean)?][]): FormAction[] =>
  items.map(([type, show]) => ({
    label: `Send ${type}`,
    icon: Send,
    show: (c: ExtraContext) => !c.isNew && (show ? show(c) : c.docstatus === 1),
    run: async (c: ExtraContext) => {
      try {
        const status = await postCall<string>("realestate.whatsapp.channel.send_now", { reminder_type: type, reference_doctype: doctype, reference_name: c.name });
        (status === "Failed" ? toast.error : toast.success)(`${type}: ${status}`);
      } catch (e) {
        toast.error(humanizeError(e));
      }
    },
  }));

/** One "Generate document…" entry: a dialog to pick the document and English / Urdu, with earlier versions. */
const docActions = (doctype: string, types: string[]): FormAction[] => (types.length ? [{
  label: "Generate Letters & forms (English / اردو)…",  // shown under "Documents" without the verb
  icon: FileText,
  show: (c: ExtraContext) => !c.isNew,
  run: (c: ExtraContext) => openGenerateDocs({ doctype, name: c.name ?? "", types, reload: c.reload }),
}] : []);

const open = (url: string) => () => {
  window.open(url, "_blank");
};
/** In-app navigation from a form action (BrowserRouter listens to popstate). */
const go = (path: string) => () => {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
};

const run = (doctype: string, method: string, done: string) => async (c: ExtraContext) => {
  try {
    await callDocMethod(method, doctype, c.name ?? "");
    toast.success(done);
    c.reload();
  } catch (e) {
    toast.error(humanizeError(e));
  }
};

/** Deal list: show only revised deals, or all again. */
function RevisedToggle() {
  const [params] = useSearchParams();
  const on = params.get("revised") === "1";
  return (
    <Link to={on ? "?" : "?revised=1"} className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition ${on ? "border-violet-600 bg-violet-600 text-white shadow-sm" : "border-violet-400/50 bg-violet-500/10 text-violet-700 hover:bg-violet-500/15 dark:text-violet-300"}`}>
      <History className="h-4 w-4" />{on ? "Show all deals" : "Revised deals"}
    </Link>
  );
}

const extend = (patch: (c: DocConfig) => Partial<DocConfig>) => (c: DocConfig): DocConfig => ({ ...c, ...patch(c) });

/** Approval workflow buttons (Draft → Pending Approval → Approved / Rejected); the server enforces who may do what. */
const workflowActions = (doctype: string): FormAction[] => {
  const act = (action: string) => async (c: ExtraContext) => {
    try {
      const r = await postCall<{ state: string }>("realestate.operations.act", { doctype, name: c.name, action });
      toast.success(`${action}: ${r.state}`);
      c.reload();
    } catch (e) {
      toast.error(humanizeError(e));
    }
  };
  const state = (x: ExtraContext) => String(x.values.workflow_state ?? "Draft");
  return [
    { label: "Submit for approval", icon: Send, show: (x) => !x.isNew && state(x) === "Draft", run: act("Submit for Approval") },
    { label: "Approve", icon: CheckCircle2, show: (x) => state(x) === "Pending Approval", run: act("Approve") },
    { label: "Reject", icon: XCircle, show: (x) => state(x) === "Pending Approval", run: act("Reject") },
    { label: "Revise", icon: Send, show: (x) => state(x) === "Rejected", run: act("Revise") },
  ];
};
const wf = (doctype: string, icon: LucideIcon, subtitle: string, docs: string[] = []): Enhancer => ({
  icon, subtitle, extend: extend(() => ({ actions: [...workflowActions(doctype), ...docActions(doctype, docs)], summary: (v) => [{ label: "Approval", value: String(v.workflow_state ?? "Draft"), tone: v.workflow_state === "Approved" ? "emerald" : v.workflow_state === "Rejected" ? "rose" : "amber" }] })),
});

/** Land deal approval (Land Manager submits; Admin / Accounts Manager approve) and the deal's own actions. */
const landDealActions = (): FormAction[] => {
  const act = (action: string) => async (c: ExtraContext) => {
    try {
      const r = await postCall<{ state: string }>("realestate.land.act", { name: c.name, action });
      toast.success(`${action}: ${r.state}`);
      c.reload();
    } catch (e) {
      toast.error(humanizeError(e));
    }
  };
  const state = (x: ExtraContext) => String(x.values.workflow_state ?? "Draft");
  return [
    { label: "Submit for approval", icon: Send, show: (x) => !x.isNew && state(x) === "Draft", run: act("Submit for Approval") },
    { label: "Approve deal", icon: CheckCircle2, show: (x) => state(x) === "Pending Approval", run: act("Approve") },
    { label: "Reject deal", icon: XCircle, show: (x) => state(x) === "Pending Approval", run: act("Reject") },
    { label: "Revise", icon: Send, show: (x) => state(x) === "Rejected", run: act("Revise") },
    { label: "Build seller schedules", icon: CalendarRange, show: (x) => !x.isNew && !Number(x.values.paid_amount ?? 0), run: run("RE Land Deal", "make_schedule", "Seller schedules rebuilt from the contract terms") },
    { label: "Record seller payment", icon: Wallet, show: (x) => !x.isNew && x.values.status !== "Cancelled", run: (x) => go(`/re/d/re-land-payment/new?deal=${encodeURIComponent(x.name ?? "")}`)() },
    { label: "Adjust with plots", icon: Combine, show: (x) => state(x) === "Approved" && Number(x.values.balance_amount ?? 0) > 0, run: (x) => go(`/re/d/re-plot-adjustment/new?deal=${encodeURIComponent(x.name ?? "")}`)() },
    { label: "Estimate transfer costs", icon: BadgePercent, show: (x) => !x.isNew, run: run("RE Land Deal", "estimate_transfer_costs", "Transfer costs estimated from the rate table") },
    { label: "Post transfer costs", icon: Receipt, show: (x) => !x.isNew && state(x) === "Approved", run: run("RE Land Deal", "post_transfer_costs", "Transfer costs posted to the land cost") },
    { label: "Refresh from ledger", icon: Repeat2, show: (x) => !x.isNew, run: run("RE Land Deal", "refresh_ledger", "Paid and balance re-read from the ledger") },
    { label: "Capitalise land cost", icon: CheckCircle2, show: (x) => (x.values.status === "Completed" || x.values.status === "Closed") && !x.values.capitalisation_entry, run: run("RE Land Deal", "capitalise", "Land cost moved to the project's land cost") },
    // contract status (RE Land Deal.set_status): cancel / dispute need a reason; a deal with payments is cancelled owner by owner through amendments
    { label: "Cancel deal", icon: Ban, show: (x) => !x.isNew && !["Cancelled", "Closed"].includes(String(x.values.status)), run: setStatus("Cancelled", true) },
    { label: "Mark disputed", icon: Gavel, show: (x) => !x.isNew && !["Cancelled", "Closed", "Disputed"].includes(String(x.values.status)), run: setStatus("Disputed", true) },
    { label: "Close deal", icon: CheckCircle2, show: (x) => x.values.status === "Completed", run: setStatus("Closed", false) },
    { label: "Reopen deal", icon: Repeat2, show: (x) => ["Cancelled", "Disputed", "Closed"].includes(String(x.values.status)), run: setStatus("Reopen", false) },
  ];
};
function setStatus(status: string, needsReason: boolean) {
  return async (c: ExtraContext) => {
    const reason = needsReason ? window.prompt(`Reason for "${status}" on ${c.name}:`)?.trim() : window.confirm(`${status === "Reopen" ? "Reopen" : status} ${c.name}?`) ? "" : null;
    if (reason === null || reason === undefined || (needsReason && !reason)) return;
    try {
      await callDocMethod("set_status", "RE Land Deal", c.name ?? "", { status, reason });
      toast.success(`${c.name}: ${status === "Reopen" ? "reopened" : status.toLowerCase()}`);
      c.reload();
    } catch (e) {
      toast.error(humanizeError(e));
    }
  };
}
/** Seller payments and plot adjustments: pay directly up to the limit, otherwise submit for Admin / Accounts approval. */
/** After a seller payment / plot adjustment is paid, approved or cancelled the deal's Paid, Balance and schedule change on
 *  the server — drop every cached copy so the deal page, the payment's owner card and the owner summary show it at once. */
function refreshLand(deal?: string) {
  if (deal) void globalMutate(`micromax.doc.one.RE Land Deal.${deal}`);
  void globalMutate((key) => typeof key === "string" && key.startsWith("micromax.doc.one.RE Land Owner."));
  for (const k of ["payment-lines", "owner-summary", "deal-masters", "deal-revisions"]) void queryClient.invalidateQueries({ queryKey: [k] });
}

const landSubmitActions = (doctype: string, direct?: string): FormAction[] => {
  const act = (action: string) => async (c: ExtraContext) => {
    try {
      const r = await postCall<{ state: string }>("realestate.land.act", { doctype, name: c.name, action });
      toast.success(`${action}: ${r.state}`);
      c.reload();
      refreshLand(c.values.deal as string | undefined);
    } catch (e) {
      toast.error(humanizeError(e));
    }
  };
  const state = (x: ExtraContext) => String(x.values.workflow_state ?? "Draft");
  const needs = (x: ExtraContext) => !direct || Boolean(Number(x.values.approval_required ?? 0));
  return [
    ...(direct ? [{ label: direct, icon: CheckCircle2, show: (x: ExtraContext) => !x.isNew && state(x) === "Draft" && !needs(x), run: act(direct) }] : []),
    { label: "Submit for approval", icon: Send, show: (x) => !x.isNew && state(x) === "Draft" && needs(x), run: act("Submit for Approval") },
    { label: "Approve", icon: CheckCircle2, show: (x) => state(x) === "Pending Approval", run: act("Approve") },
    { label: "Reject", icon: XCircle, show: (x) => state(x) === "Pending Approval", run: act("Reject") },
    { label: "Revise", icon: Send, show: (x) => state(x) === "Rejected", run: act("Revise") },
    { label: "Cancel (reverse entries)", icon: XCircle, show: (x) => x.docstatus === 1, run: act("Cancel") },
  ];
};
const statusTone = (s: unknown) =>
  s === "Completed" || s === "Closed" || s === "Executed" || s === "In Payment" ? "emerald" : s === "Cancelled" || s === "Disputed" ? "rose" : "amber";

export const ENHANCERS: Record<string, Enhancer> = {
  "RE Land Parcel": {
    icon: LandPlot,
    subtitle: "Khasras — revenue record, area per fard, co-owners and shares, acquisition stage and due diligence",
    extend: extend((c) => ({
      topFilters: { searchLabel: "Khasra / mauza", fields: [{ field: "stage", label: "Stage" }, { field: "land_type", label: "Land type" }] },
      extra: (ctx: ExtraContext) => <ChecklistAutoload ctx={ctx} />,
      // live maths: khasra area, each co-owner's share (sqft and %), and the stage from the latest pipeline row
      compute: (v, rows) => {
        const latest = ((rows.stages ?? []) as Record<string, unknown>[])
          .map((r, i) => ({ r, i }))
          .filter(({ r }) => r.stage)
          .sort((a, b) => String(a.r.stage_date ?? "").localeCompare(String(b.r.stage_date ?? "")) || a.i - b.i)
          .pop()?.r;
        const owners = (rows.owners ?? []) as Record<string, unknown>[];
        const shares = owners.map((o) => toSqft(Number(o.share_kanal) || 0, Number(o.share_marla) || 0, Number(o.share_sqft) || 0));
        const ownersSqft = shares.reduce((a, b) => a + b, 0);
        const typed = toSqft(Number(v.area_kanal) || 0, Number(v.area_marla) || 0, 0, Number(v.area_sarsai) || 0);
        // no fard area typed yet: the shares are measured against the co-owners' total (saved as the khasra area)
        const area = typed || ownersSqft;
        const out: Record<string, unknown> = {};
        Object.assign(out, { area_sqft: area, area_acre: Math.round((area / (MARLA_SQFT * 20 * 8)) * 10000) / 10000, area_display: fmtArea(area), owners_sqft: ownersSqft });
        if (latest && latest.stage !== v.stage) out.stage = latest.stage;
        const newOwners = owners.map((o, i) => {
          const total = shares[i];
          const pct = area ? Math.round((total / area) * 1000000) / 10000 : 0;
          return o.share_sqft_total === total && o.share_pct === pct ? o : { ...o, share_sqft_total: total, share_pct: pct };
        });
        const changed = Object.entries(out).some(([k, x]) => v[k] !== x) || newOwners.some((o, i) => o !== owners[i]);
        return changed ? { values: out, rows: { owners: newOwners } } : undefined;
      },
      children: c.children?.map((ch) => ch.key !== "owners" ? ch : {
        ...ch,
        // a new co-owner starts with whatever of the fard area is not yet allocated
        newRow: (v: Record<string, unknown>, list: Record<string, unknown>[]) => {
          const area = Number(v.area_sqft) || 0;
          const used = list.reduce((a, o) => a + (Number(o.share_sqft_total) || 0), 0);
          const [k, m, sq] = splitSqft(Math.max(area - used, 0));
          return { ...(ch.newRow?.(v as never, list as never) ?? {}), share_kanal: k, share_marla: m, share_sqft: sq };
        },
        totals: (list: Record<string, unknown>[]) => {
          const used = list.reduce((a, o) => a + (Number(o.share_sqft_total) || 0), 0);
          const pct = list.reduce((a, o) => a + (Number(o.share_pct) || 0), 0);
          return [
            { label: "Co-owners", value: list.length, align: "left" as const },
            { label: "Allocated", value: `${fmtArea(used)} · ${pct.toFixed(2)}%`, align: "right" as const },
          ];
        },
      }),
      listFields: Array.from(new Set([...c.listFields, "title", "mauza", "khasra_nos", "area_display", "stage", "land_type", "diligence_clear"])),
      summary: (v) => [
        { label: "Stage", value: String(v.stage ?? "Identified"), tone: v.stage === "Acquired" || v.stage === "Possession Taken" ? "emerald" : v.stage === "Disputed" || v.stage === "Dropped" ? "rose" : "amber" },
        { label: "Area", value: String(v.area_display ?? "—") },
        { label: "Due diligence", value: v.diligence_clear ? "Passed" : v.diligence_override ? "Overridden" : "Pending", tone: v.diligence_clear ? "emerald" : "amber" },
      ],
      tabPanels: { Details: { after: (ctx: ExtraContext) => (
        <LocationCapture mode="shape" values={ctx.values} patch={ctx.patch} readOnly={ctx.readOnly} geoField="geojson" title="Khasra outline (draw or import)" />
      ) } },
    })),
  },
  "RE Land Deal": {
    icon: ScrollText,
    subtitle: "Land purchase deals and agreements to sell — owner lines, extensions, seller schedules and amendments",
    extend: extend((c) => ({
      actions: [...landDealActions(), ...docActions("RE Land Deal", ["Land Purchase Agreement", "Land Final Settlement"])],
      insights: (ctx: ExtraContext) => (ctx.isNew ? null : <TransferCostDonut ctx={ctx} />),
      extra: (ctx: ExtraContext) => <DealDefaultsAutoload ctx={ctx} />,
      // live owner-line maths (the server repeats it on save): area, area in the rate's unit, due amount and the deal totals
      compute: (v, rows) => {
        const lines = (rows.lines ?? []) as Record<string, unknown>[];
        let due = 0, sqft = 0;
        const next = lines.map((r) => {
          const area = toSqft(Number(r.kanal) || 0, Number(r.marla) || 0, Number(r.sqft) || 0);
          const unit = String(r.unit || v.rate_unit || "Kanal");
          const inUnit = area / (unit === "Acre" ? MARLA_SQFT * 160 : unit === "Marla" ? MARLA_SQFT : MARLA_SQFT * 20);
          const lineDue = Math.round(inUnit * (Number(r.rate) || 0) * 100) / 100;
          const extra = Number(r.extra_amount) || 0;
          if (r.status !== "Cancelled") { due += lineDue; sqft += area; }
          const patch = { area_sqft: area, total_area: Math.round(inUnit * 10000) / 10000, area_text: fmtArea(area), due_amount: lineDue, net_due: Math.round((lineDue + extra) * 100) / 100 };
          return Object.entries(patch).every(([k, x]) => r[k] === x) ? r : { ...r, ...patch };
        });
        const out = { due_amount: Math.round(due * 100) / 100, deal_area_sqft: sqft, deal_area_display: fmtArea(sqft) };
        // transfer costs loaded from the rate table follow the deal's value and area until they are posted
        const costs = (rows.costs ?? []) as Record<string, unknown>[];
        const kanals = sqft / (MARLA_SQFT * 20);
        const nextCosts = costs.map((c) => {
          if (c.purchase_invoice || !c.__kind || c.__kind === "fixed") return c;
          const amount = Math.round(c.__kind === "pct" ? (due * Number(c.__rate)) / 100 : Number(c.__rate) * kanals);
          return c.amount === amount ? c : { ...c, amount };
        });
        const transfer = nextCosts.reduce((a, c) => a + (Number(c.amount) || 0), 0);
        if (costs.length) Object.assign(out, { transfer_cost_total: transfer });
        const changed = next.some((r, i) => r !== lines[i]) || nextCosts.some((c, i) => c !== costs[i]) || Object.entries(out).some(([k, x]) => v[k] !== x);
        return changed ? { values: out, rows: { lines: next, costs: nextCosts } } : undefined;
      },
      // each owner line shows its khasra's acquisition stage (latest pipeline row) as a coloured chip
      children: c.children?.map((ch) => ch.key === "extensions" || ch.key === "amendments" ? {
        ...ch,
        renderCell: (row: Record<string, unknown>, col: { fieldname: string }) =>
          (col.fieldname === "status"
            ? <DecideCell row={row} deal={dealFromRoute()} kind={ch.key === "extensions" ? "extension" : "amendment"} onDone={() => refreshLand(dealFromRoute())} />
            : ch.renderCell?.(row, col as never)),
      } : ch.key === "schedule" ? {
        ...ch,
        renderCell: (row: Record<string, unknown>, col: { fieldname: string }) =>
          (col.fieldname === "status" ? <SchedulePayCell row={row} />
            : col.fieldname === "ser" && row.name ? <ScheduleSer row={row} deal={dealFromRoute()} />
            : ch.renderCell?.(row, col as never)),
      } : ch.key !== "lines" ? ch : {
        ...ch,
        linkEffects: {
          ...ch.linkEffects,
          // picking a khasra (or the owner once the khasra is set) fills the owner's unsold share of it and the khasra's rate
          parcel: async (v: string, row: Record<string, unknown>, vals: Record<string, unknown>) => {
            const base = (await ch.linkEffects?.parcel?.(v, row, vals)) ?? {};
            if (!v) return { ...base, parcel_stage: null };
            return { ...base, ...(await lineDefaults(v, row, vals)) };
          },
          land_owner: async (v: string, row: Record<string, unknown>, vals: Record<string, unknown>) => {
            const base = (await ch.linkEffects?.land_owner?.(v, row, vals)) ?? {};
            return row.parcel && v ? { ...base, ...(await lineDefaults(String(row.parcel), { ...row, land_owner: v }, vals)) } : base;
          },
        },
        renderCell: (row: Record<string, unknown>, col: { fieldname: string }) => (col.fieldname === "parcel_stage" ? <StageChip stage={row.parcel_stage as string | undefined} /> : ch.renderCell?.(row, col as never)),
      }),
      tabPanels: {
        Deal: { before: (ctx: ExtraContext) => <DealSetup ctx={ctx} /> },
        Schedule: { before: (ctx: ExtraContext) => <ScheduleBuilder ctx={ctx} onDone={() => { ctx.reload(); refreshLand(ctx.name); }} /> },
        Revisions: { after: (ctx: ExtraContext) => <DealRevisions name={ctx.isNew ? undefined : ctx.name} current={Number(ctx.values.revision_no ?? 0) || undefined} /> },
      },
      topFilters: { searchLabel: "Deal / description", fields: [{ field: "status", label: "Status" }, { field: "land_owners_type", label: "Owners" }, { field: "land_for", label: "Land for" }] },
      listFields: Array.from(new Set([...c.listFields, "description", "deal_date", "land_for", "land_owners_type", "deal_area_display", "net_due_amount", "balance_amount", "status", "overdue_lines", "revision_no"])),
      columns: [c.columns[0], { key: "revision_no", label: "Revision", sortable: true, cardHidden: true, render: (r) => <RevisionBadge n={Number(r.revision_no ?? 1)} /> }, ...c.columns.slice(1)],
      rowBadge: (r) => <RevisionBadge n={Number(r.revision_no ?? 1)} quiet />,
      urlFlags: [{ param: "revised", label: "Revised deals only", filters: () => [["revision_no", ">", 1]] }],
      listActions: <RevisedToggle />,
      summary: (v) => [
        { label: "Contract", value: String(v.status ?? "Draft"), tone: statusTone(v.status) },
        { label: "Approval", value: String(v.workflow_state ?? "Draft"), tone: v.workflow_state === "Approved" ? "emerald" : v.workflow_state === "Rejected" ? "rose" : "amber" },
        { label: "Deal area", value: String(v.deal_area_display ?? "—") },
        { label: "Net due", value: money(v.net_due_amount) },
        { label: "Balance", value: money(v.balance_amount), tone: Number(v.overdue_lines ?? 0) ? "rose" : undefined },
        { label: "Signatures", value: String(v.signed_count ?? "—") },
      ],
    })),
  },
  "RE Land Payment": {
    icon: Wallet,
    subtitle: "Payments to land owners — cheque, pay order, transfer or cash, with withholding tax; posted as Payment Entries",
    extend: extend((c) => ({
      actions: [
        ...landSubmitActions("RE Land Payment", "Pay"), ...docActions("RE Land Payment", ["Land Payment Receipt"]),
        { label: "View ledger", icon: BookOpen, show: (x) => Boolean(x.values.payment_entry), run: (x) => { window.location.assign(voucherLedgerHref(String(x.values.payment_entry))); } },
      ],
      // Ser# lists only the chosen deal's owner lines; picking one fills the owner (PaymentOwner loads the lines)
      fields: c.fields.map((f) => (f.fieldname === "ser" ? { ...f, choices: (v: Record<string, any>) => ((v.__lines ?? []) as PayLine[]).map((l) => ({ value: String(l.ser), label: serLabel(l) })) } : f)),
      linkEffects: {
        ...c.linkEffects,
        deal: () => ({ ser: null, __lines: [], __lines_for: null, ...ownerPatch() }),
        ser: (v: unknown, vals: Record<string, any>) => ownerPatch(((vals.__lines ?? []) as PayLine[]).find((l) => String(l.ser) === String(v ?? ""))),
      },
      omitOnSave: [...(c.omitOnSave ?? []), "__lines", "__lines_for"],
      validate: (v) => {
        const e: Record<string, string> = {};
        const r = Number(v.wht_rate) || 0;
        if (r < 0 || r >= 100) e.wht_rate = "Enter a rate between 0 and 100, e.g. 1 or 2";
        if ((Number(v.wht_amount) || 0) < 0) e.wht_amount = "Withholding tax cannot be negative";
        return e;
      },
      // live maths (the server repeats it on save): WHT = amount × rate, net to owner, owner balance after
      compute: (v) => {
        const amount = Number(v.amount) || 0;
        const rate = Number(v.wht_rate) || 0;
        const refund = v.payment_kind === "Refund Received";
        const wht = refund ? 0 : rate ? Math.round(amount * rate) / 100 : Number(v.wht_amount) || 0;
        const out = {
          wht_amount: refund ? 0 : rate ? wht : v.wht_amount,
          net_paid: Math.round((amount - wht) * 100) / 100,
          balance_after: v.balance_before === null || v.balance_before === undefined || v.balance_before === ""
            ? v.balance_after : Math.round((Number(v.balance_before) + (refund ? amount : -amount)) * 100) / 100,
        };
        return Object.entries(out).some(([k, x]) => v[k] !== x) ? { values: out } : undefined;
      },
      tabPanels: { ...c.tabPanels, Details: { ...c.tabPanels?.Details, before: (ctx: ExtraContext) => <PaymentOwner ctx={ctx} /> } },
      topFilters: { searchLabel: "Owner / deal", fields: [{ field: "payment_kind", label: "For" }, { field: "workflow_state", label: "Approval" }] },
      listFields: Array.from(new Set([...c.listFields, "deal", "owner_name", "payment_kind", "posting_date", "amount", "net_paid", "workflow_state"])),
      summary: (v) => [
        { label: "Amount", value: money(v.amount) },
        { label: "Net to owner", value: money(v.net_paid) },
        { label: "Owner balance after", value: money(v.balance_after) },
        { label: "Approval", value: String(v.workflow_state ?? "Draft"), tone: v.workflow_state === "Paid" ? "emerald" : v.workflow_state === "Rejected" ? "rose" : "amber" },
      ],
    })),
  },
  "RE Plot Adjustment": {
    icon: Combine,
    subtitle: "Plots given to land owners instead of cash — booked to the owner and netted against their land payable",
    extend: extend((c) => ({
      actions: [...landSubmitActions("RE Plot Adjustment"), ...docActions("RE Plot Adjustment", ["Plot Adjustment Memo"])],
      listFields: Array.from(new Set([...c.listFields, "deal", "owner_name", "posting_date", "total_value", "applied_amount", "workflow_state"])),
      summary: (v) => [
        { label: "Plots' value", value: money(v.total_value) },
        { label: "Adjusted against land", value: money(v.applied_amount) },
        { label: "Excess receivable", value: money(v.excess_receivable), tone: Number(v.excess_receivable ?? 0) ? "amber" : undefined },
        { label: "Still payable", value: money(v.remaining_payable) },
        { label: "Approval", value: String(v.workflow_state ?? "Draft"), tone: v.workflow_state === "Adjusted" ? "emerald" : v.workflow_state === "Rejected" ? "rose" : "amber" },
      ],
    })),
  },
  "RE Land Owner": {
    icon: UserSquare2,
    subtitle: "Sellers per fard — CNIC, bank details, attorney and legal heirs; each is an ERPNext Supplier in Land Owners",
    extend: extend((c) => ({
      listFields: Array.from(new Set([...c.listFields, "display_name", "cnic", "mobile_no", "supplier"])),
      columns: [...c.columns, { key: "supplier_ledger", label: "Ledger", render: (r) => <LedgerLink supplier={r.supplier as string | null} /> }],
      actions: [
        ...docActions("RE Land Owner", ["Land Owner Statement"]),
        { label: "Ledger", icon: BookOpen, show: (x) => !x.isNew && Boolean(x.values.supplier), run: (x) => { window.location.assign(ledgerHref(String(x.values.supplier))); } },
      ],
      insights: (ctx: ExtraContext) => <OwnerSummary name={ctx.isNew ? undefined : ctx.name} />,
    })),
  },
  "RE Land Case": {
    icon: Gavel,
    subtitle: "Court cases and disputes over khasras — court, lawyer, next hearing and the area affected",
    extend: extend((c) => ({
      topFilters: { searchLabel: "Case", fields: [{ field: "status", label: "Status" }, { field: "court", label: "Court" }] },
      listFields: Array.from(new Set([...c.listFields, "case_title", "court", "case_no", "status", "next_hearing", "affected_area"])),
    })),
  },
  "RE Transfer Cost Rate": {
    icon: BadgePercent,
    subtitle: "Stamp duty, registration and mutation fees, CVT, 236K advance tax and other charges — per province and fiscal year",
  },
  "RE Map Feature": {
    icon: MapPinned,
    subtitle: "Infrastructure on the scheme map — build-out, network lengths, cost, assets and upkeep",
    extend: extend((c) => ({
      listHeaderExtra: <InfrastructureInsights />,
      topFilters: { searchLabel: "Feature name", fields: [{ field: "category", label: "Category" }, { field: "asset_status", label: "Status" }] },
      listFields: Array.from(new Set([...c.listFields, "feature_name", "feature_type", "category", "contractor", "asset_status"])),
      columns: [
        c.columns[0],
        { key: "feature_type", label: "Type", render: (r: Record<string, unknown>) => <span className="flex flex-col leading-tight"><span>{String(r.feature_type ?? "")}</span><span className="text-[10px] text-muted-foreground">{String(r.category ?? "")}</span></span> },
        { key: "__progress", label: "Progress", sortable: false, render: (r: Record<string, unknown>) => <FeatureCell name={String(r.name)} part="progress" /> },
        { key: "__size", label: "Length / area", sortable: false, render: (r: Record<string, unknown>) => <FeatureCell name={String(r.name)} part="size" /> },
        { key: "contractor", label: "Contractor", render: (r: Record<string, unknown>) => <span className="text-xs">{String(r.contractor ?? "—")}</span> },
        { key: "__upkeep", label: "Asset · upkeep", sortable: false, align: "right" as const, render: (r: Record<string, unknown>) => <FeatureCell name={String(r.name)} part="upkeep" /> },
      ],
      tabPanels: { Details: { after: (ctx: ExtraContext) => (
        <LocationCapture mode="shape" values={ctx.values} patch={ctx.patch} readOnly={ctx.readOnly} geoField="geojson" shapes={["Point", "LineString", "Polygon"]} title="Feature location" />
      ) } },
    })),
  },
  "RE Plot Size": {
    icon: Ruler,
    subtitle: "Plot sizes and prices — compare sell-through, stock, pace, price per marla and collections",
    extend: extend(() => ({
      listHeaderExtra: <SizeInsights />,
      insights: (ctx: ExtraContext) => (ctx.isNew ? null : <SizeInsights fixed={ctx.name} />),
    })),
  },
  "RE Block": {
    icon: Layers,
    subtitle: "Blocks — sell-through, plot sizes, streets, collections, overdue and society bills",
    extend: extend((c) => ({
      listHeaderExtra: <BlockCards />,
      columns: [
        ...c.columns,
        { key: "__sold", label: "Sold · availability", sortable: false, render: (r: Record<string, unknown>) => <BlockGauge block={String(r.name)} /> },
        { key: "__stock", label: "Unsold stock", sortable: false, align: "right" as const, render: (r: Record<string, unknown>) => <BlockStock block={String(r.name)} /> },
      ],
      insights: (ctx: ExtraContext) => (ctx.isNew ? null : <BlockProfile block={ctx.name} />),
      tabPanels: { Details: {
        after: (ctx: ExtraContext) => <LocationCapture mode="shape" values={ctx.values} patch={ctx.patch} readOnly={ctx.readOnly} geoField="geojson" title="Block outline" />,
      } },
    })),
  },
  "RE Project": {
    icon: Building,
    subtitle: "Housing schemes — land use, sell-through, collections and development progress",
    extend: extend(() => ({
      listHeaderExtra: <ProjectCards />,
      insights: (ctx: ExtraContext) => (ctx.isNew ? null : <ProjectProfile project={ctx.name} />),
      insightsSections: { figures: false, tables: false, related: false },  // the scheme profile covers them
      tabPanels: { Details: {
        after: (ctx: ExtraContext) => <LocationCapture mode="point" values={ctx.values} patch={ctx.patch} readOnly={ctx.readOnly} latField="centre_lat" lngField="centre_lng" title="Scheme centre (map default view)" />,
      } },
    })),
  },
  "RE Payment Plan": {
    subtitle: "Booking amount, down payment, installments, balloon payments, development charges and possession — schedules always total the net price",
    icon: CalendarCheck,
    extend: extend(() => ({
      listHeaderExtra: <PlanCards />,
      sectionRows: [["Booking & down payment", "Balloon payments", "Development charges"]],
      insights: (ctx: ExtraContext) => (ctx.isNew ? null : <PlanUsage plan={ctx.name} />),
      extra: (ctx: ExtraContext) => <PlanPreview values={ctx.values} />,
    })),
  },
  "RE Booking": {
    icon: ClipboardList,
    subtitle: "Plot bookings with installment plans — each posts a Sales Invoice; receipts post Payment Entries",
    extend: extend((c) => ({
      insights: (ctx: ExtraContext) => (ctx.isNew ? null : (
        <BookingPlanPreview plan={ctx.values.payment_plan as string | undefined} price={Number(ctx.values.net_price ?? 0)} start={ctx.values.booking_date as string | undefined} />
      )),
      // only plots that can be booked; the dropdown shows status, block, size and price
      fields: c.fields.map((f) => (f.fieldname === "plot" ? { ...f, filters: [["status", "in", ["Available", "Reserved"]]] } : f)),
      linkEffects: {
        ...c.linkEffects,
        // block / size / project come from fetch_from; the plot's list price becomes the total price
        plot: async (v: unknown, vals: DocValues) => {
          const base = (await c.linkEffects?.plot?.(v, vals)) ?? {};
          if (!v) return base;
          const p = await get<{ list_price?: number } | null>("frappe.client.get_value", { doctype: "RE Plot", filters: String(v), fieldname: JSON.stringify(["list_price"]) });
          return { ...base, ...(p?.list_price ? { total_price: p.list_price } : {}) };
        },
        customer: async (v: unknown, vals: DocValues) => {
          const base = (await c.linkEffects?.customer?.(v, vals)) ?? {};
          if (!v) return base;
          const r = await get<{ mobile_no?: string; account_manager?: string } | null>("frappe.client.get_value", { doctype: "Customer", filters: String(v), fieldname: JSON.stringify(["mobile_no", "account_manager"]) });
          return { ...base, ...(r?.mobile_no ? { mobile_no: r.mobile_no } : {}), ...(!vals.agent && r?.account_manager ? { agent: r.account_manager } : {}) };
        },
      },
      summary: (v) => [
        { label: "Net price", value: money(v.net_price), tone: "indigo" },
        { label: "Paid", value: money(v.paid_amount), tone: "emerald" },
        { label: "Outstanding", value: money(v.outstanding_amount), tone: "amber" },
        { label: "Overdue", value: money(v.overdue_amount), tone: Number(v.overdue_amount) > 0 ? "rose" : "sky" },
      ],
      actions: [
        { label: "Record payment", icon: Wallet, group: "create", show: (x) => x.docstatus === 1 && Number(x.values.outstanding_amount) > 0,
          run: (x) => go(`${docBase("RE Payment")}/new?payment_against=Booking&booking=${encodeURIComponent(x.name ?? "")}&customer=${encodeURIComponent(String(x.values.customer ?? ""))}`)() },
        { label: "Open Sales Invoice", icon: Receipt, show: (x) => Boolean(x.values.sales_invoice), run: (x) => go(`/selling/sales-invoices/${encodeURIComponent(String(x.values.sales_invoice))}`)() },
        { label: "Show plot on map", icon: Map, show: (x) => Boolean(x.values.plot), run: (x) => go(`/re/plots/${encodeURIComponent(String(x.values.plot))}`)() },
        { label: "Give possession", icon: CheckCircle2, show: (x) => x.docstatus === 1 && x.values.status === "Paid" && !x.values.possession_date,
          run: run("RE Booking", "give_possession", "Possession given — letter issued") },
        { label: "Approve discount", icon: CheckCircle2, show: (x) => x.docstatus === 0 && Number(x.values.discount) > 0 && !x.values.discount_approved_by, run: run("RE Booking", "approve_discount", "Discount approved") },
        { label: "Transfer this plot…", icon: Repeat2, show: (x) => x.docstatus === 1 && x.values.status !== "Cancelled", run: (x) => go(`/re/operations?tab=transfers&wizard=transfer&booking=${encodeURIComponent(x.name ?? "")}`)() },
        { label: "Cancel booking & refund…", icon: Ban, show: (x) => x.docstatus === 1 && x.values.status !== "Cancelled", run: (x) => go(`/re/operations?tab=cancellations&wizard=cancel&booking=${encodeURIComponent(x.name ?? "")}`)() },
        ...sendActions("RE Booking", [["Installment Reminder", (c) => c.docstatus === 1 && Number(c.values.outstanding_amount) > 0],
          ["Overdue Notice", (c) => c.docstatus === 1 && Number(c.values.overdue_amount) > 0], ["Booking Confirmation"]]),
        ...docActions("RE Booking", ["Allotment Letter", "Payment Schedule", "Booking Application Form", "Sale Agreement", "Installment Reminder", "Final Notice",
          "No Demand Certificate", "Possession Letter", "Cancellation Letter"]),
      ],
    })),
  },
  "RE Payment": {
    icon: Wallet,
    subtitle: "Receipts against bookings and society bills — each posts a Payment Entry",
    extend: extend(() => ({
      insightsTab: false, // a receipt opens on its details
      summary: (v) => [{ label: "Amount", value: money(v.amount), tone: "emerald" }, { label: "Against", value: String(v.payment_against ?? "—"), tone: "sky" }],
      actions: [
        { label: "Open Payment Entry", icon: Receipt, show: (x) => Boolean(x.values.payment_entry), run: (x) => go(`/accounting/payment-entries/${encodeURIComponent(String(x.values.payment_entry))}`)() },
        { label: "Print receipt", icon: FileText, show: (x) => x.docstatus === 1, run: (x) => open(`/printview?doctype=RE%20Payment&name=${encodeURIComponent(x.name ?? "")}&format=RE%20Payment%20Receipt`)() },
        ...sendActions("RE Payment", [["Payment Receipt"]]),
        ...docActions("RE Payment", ["Payment Receipt"]),
      ],
    })),
  },
  "RE Society Bill": {
    icon: Receipt,
    subtitle: "Monthly society bills — billing, collection, arrears by age, blocks and defaulters",
    extend: extend((c) => ({
      topFilters: { searchLabel: "Plot # (e.g. A-003)", status: true, fields: [{ field: "block", label: "Block" }] },
      listHeaderExtra: <SocietyInsights />,
      listFields: Array.from(new Set([...c.listFields, "customer_name", "plot", "bill_month_label", "billing_month", "total_amount", "arrears", "paid_amount", "outstanding_amount", "status"])),
      // one row per bill: owner, plot, month, the charges that make up the bill, then the money
      columns: [
        c.columns[0],
        { key: "plot", label: "Plot", render: (r: Record<string, unknown>) => <span className="font-medium">{String(r.plot ?? "")}</span> },
        { key: "billing_month", label: "Month", render: (r: Record<string, unknown>) => String(r.bill_month_label ?? r.billing_month ?? "") },
        { key: "__charges", label: "Charges breakup", sortable: false, render: (r: Record<string, unknown>) => <BillBreakup name={String(r.name)} /> },
        { key: "total_amount", label: "Bill", align: "right" as const, getValue: (r: Record<string, unknown>) => Number(r.total_amount ?? 0),
          render: (r: Record<string, unknown>) => (
            <span className="flex flex-col items-end leading-tight"><span className="font-semibold tabular-nums">{money(Number(r.total_amount ?? 0))}</span>
              {Number(r.arrears) > 0 && Number(r.outstanding_amount) > 0 && <span className="text-[10px] text-red-600 dark:text-red-400" title="Unpaid earlier bills when this bill was issued">+ arrears {money(Number(r.arrears))}</span>}</span>) },
        { key: "paid_amount", label: "Paid", align: "right" as const, getValue: (r: Record<string, unknown>) => Number(r.paid_amount ?? 0),
          render: (r: Record<string, unknown>) => <span className="tabular-nums text-emerald-700 dark:text-emerald-400">{money(Number(r.paid_amount ?? 0))}</span> },
        { key: "outstanding_amount", label: "Outstanding", align: "right" as const, getValue: (r: Record<string, unknown>) => Number(r.outstanding_amount ?? 0),
          render: (r: Record<string, unknown>) => <span className={Number(r.outstanding_amount) > 0 ? "font-semibold tabular-nums text-red-600 dark:text-red-400" : "tabular-nums text-muted-foreground"}>{money(Number(r.outstanding_amount ?? 0))}</span> },
        ...c.columns.filter((x) => x.key === "status"),
      ],
      summary: (v) => [
        { label: "This month", value: money(v.total_amount), tone: "indigo" },
        { label: "Arrears", value: money(v.arrears), tone: Number(v.arrears) > 0 ? "rose" : "sky" },
        { label: "Payable", value: money(v.total_payable ?? v.outstanding_amount), tone: "amber" },
      ],
      actions: [
        { label: "Record payment", icon: Wallet, group: "create", show: (x) => Number(x.values.outstanding_amount) > 0,
          run: (x) => go(`${docBase("RE Payment")}/new?payment_against=Society%20Bill&society_bill=${encodeURIComponent(x.name ?? "")}&customer=${encodeURIComponent(String(x.values.customer ?? ""))}`)() },
        ...sendActions("RE Society Bill", [["Society Bill", (c) => !c.isNew]]),
        ...docActions("RE Society Bill", ["Maintenance Bill"]),
      ],
    })),
  },
  "RE Plot": {
    icon: Grid3x3,
    subtitle: "Plot inventory — status, blocks, sizes, premium plots, pricing and payment health",
    extend: extend(() => ({
      topFilters: { searchLabel: "Plot # (e.g. A-003)", status: true, fields: [{ field: "block", label: "Block" }, { field: "plot_size", label: "Plot size" }] },
      // plots merged into another (e.g. A-118 + A-119 → A-118/119) are superseded: hidden here, reachable from the merged plot
      baseFilters: [["merged_into", "is", "not set"]],
      listHeaderExtra: <PlotInsights />,
      insights: (ctx: ExtraContext) => (ctx.isNew ? null : <><PlotProfile plot={ctx.name} /><AreaMap plot={ctx.name} height={340} /></>),
      tabPanels: {
        Map: { before: (ctx: ExtraContext) => (<>
          <LocationCapture mode="shape" values={ctx.values} patch={ctx.patch} readOnly={ctx.readOnly} geoField="geojson" latField="centre_lat" lngField="centre_lng" title="Plot location & outline" />
          {!ctx.isNew && <AreaMap plot={ctx.name} height={480} />}
        </>) },
      },
      actions: [
        { label: "Show on map", icon: Map, run: (x) => go(`/re/plots/${encodeURIComponent(x.name ?? "")}`)() },
        { label: "Book this plot", icon: ClipboardList, show: (x) => x.values.status === "Available", run: (x) => go(`${docBase("RE Booking")}/new?plot=${encodeURIComponent(x.name ?? "")}`)() },
        ...docActions("RE Plot", ["Site Plan", "NOC for Construction"]),
      ],
    })),
  },
  "RE Map Import": {
    icon: Upload,
    subtitle: "Survey files (KML / GeoJSON) → boundary, blocks, plots or map features — preview on the map before importing",
    extend: extend(() => ({
      actions: [{ label: "Run import", icon: Upload, run: run("RE Map Import", "run_import", "Import finished") }],
      tabPanels: { Details: { before: (ctx: ExtraContext) => <ImportPreview values={ctx.values} patch={ctx.patch} readOnly={ctx.readOnly} /> } },
    })),
  },
  "RE Broadcast": {
    icon: Megaphone,
    extend: extend(() => ({
      actions: [
        { label: "Fetch recipients", icon: ListChecks, run: run("RE Broadcast", "fetch_recipients", "Recipients fetched") },
        { label: "Start broadcast", icon: Megaphone, show: (x) => x.values.status === "Draft", run: run("RE Broadcast", "start", "Broadcast queued") },
      ],
    })),
  },
  "RE Generated Document": {
    icon: FileBadge,
    extend: extend(() => ({ actions: [{ label: "Open PDF", icon: FileText, show: (x) => Boolean(x.values.file), run: (x) => open(String(x.values.file))() }] })),
  },
  "RE Plot Transfer": wf("RE Plot Transfer", Repeat2, "Transfer of a booked plot to a new owner — fee invoice, credit note and a new invoice on approval",
    ["Transfer Application", "Transfer Letter"]),
  "RE Booking Cancellation": wf("RE Booking Cancellation", Ban, "Booking cancellation with deduction and refund (Credit Notes + Payment Entry) on approval"),
  "RE Plot Merge": wf("RE Plot Merge", Combine, "Merge adjacent plots into one on approval"),
  "RE Surcharge Waiver": wf("RE Surcharge Waiver", BadgePercent, "Waive a late-payment surcharge (Credit Note) on approval"),
  "RE Re-allotment": wf("RE Re-allotment", Repeat2, "Re-allot a cancelled plot to a new buyer — new booking and fee invoice on approval"),
  "RE Surcharge": { icon: BadgePercent, subtitle: "Monthly late-payment surcharge on overdue installments — billed as a Sales Invoice" },
  "RE Commission": {
    icon: HandCoins,
    subtitle: "Agent & dealer commissions — accrue on booking, payable after the customer pays the set share, paid by Payment Entry with a printable voucher",
    extend: extend(() => ({
      tabPanels: { Details: { before: (ctx: ExtraContext) => <CommissionPay ctx={ctx} /> } },
    })),
  },

  "RE Maintenance Plan": {
    icon: Wrench,
    subtitle: "Planned upkeep — what is due, who does it and how reliably it gets done",
    extend: extend((c) => ({
      listHeaderExtra: <MaintenancePlanInsights />,
      listFields: Array.from(new Set([...c.listFields, "title", "maintenance_type", "frequency", "next_due", "enabled"])),
      columns: [
        c.columns[0],
        { key: "maintenance_type", label: "Type", render: (r: Record<string, unknown>) => <span className="inline-flex rounded-md border bg-muted/40 px-1.5 py-0.5 text-xs">{String(r.maintenance_type ?? "")}</span> },
        { key: "__who", label: "Assigned · frequency", sortable: false, render: (r: Record<string, unknown>) => <PlanCell name={String(r.name)} part="who" /> },
        { key: "next_due", label: "Next due", render: (r: Record<string, unknown>) => <PlanCell name={String(r.name)} part="due" /> },
        { key: "__rel", label: "Reliability (6 m)", sortable: false, render: (r: Record<string, unknown>) => <PlanCell name={String(r.name)} part="reliability" /> },
        { key: "__last", label: "Last job", sortable: false, render: (r: Record<string, unknown>) => <PlanCell name={String(r.name)} part="last" /> },
      ],
      actions: [{ label: "Create task now", icon: Wrench, run: run("RE Maintenance Plan", "create_task_now", "Task created") }],
    })),
  },
  "RE Charge Head": {
    icon: HandCoins,
    subtitle: "Society charge heads — rates, what each plot size pays, and what each head brings in",
    extend: extend((c) => ({
      listHeaderExtra: <ChargeHeadInsights />,
      listFields: Array.from(new Set([...c.listFields, "applies_to", "rate_type", "enabled", "sequence"])),
      columns: [
        c.columns[0],
        { key: "__rate", label: "Rate", sortable: false, render: (r: Record<string, unknown>) => <ChargeHeadCell name={String(r.name)} part="rate" /> },
        { key: "applies_to", label: "Applies to", render: (r: Record<string, unknown>) => <span className="text-xs">{String(r.applies_to ?? "")}</span> },
        { key: "__share", label: "Share of billing", sortable: false, render: (r: Record<string, unknown>) => <ChargeHeadCell name={String(r.name)} part="share" /> },
        { key: "__trend", label: "12-month trend", sortable: false, render: (r: Record<string, unknown>) => <ChargeHeadCell name={String(r.name)} part="trend" /> },
        { key: "__billed", label: "This month", sortable: false, align: "right" as const, render: (r: Record<string, unknown>) => <ChargeHeadCell name={String(r.name)} part="billed" /> },
        { key: "enabled", label: "Active", render: (r: Record<string, unknown>) => (Number(r.enabled) ? <span className="text-xs font-semibold text-emerald-600">Active</span> : <span className="text-xs text-muted-foreground">Off</span>) },
      ],
    })),
  },
};
