/**
 * Today (/re/today): the day's work for the signed-in person — site visits (today & tomorrow) as a timeline, follow-ups grouped
 * overdue / today / coming up, and on the side urgent complaints, approvals waiting, land items (seller payments due, court
 * hearings) and documents about to expire. Quick actions on top. Data: realestate.spa.dashboard.
 */
import { useQuery } from "@tanstack/react-query";
import {
  AlarmClock, ArrowRight, CalendarCheck, CalendarClock, CheckCircle2, ClipboardCheck, FileWarning, Gavel, HandCoins, Inbox, MapPin, MessageCircle,
  Plus, Receipt, Siren, Sparkles, UserPlus, Wrench, type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Empty, Skeleton } from "@/re/components/ui/skeleton";
import { get } from "@/re/lib/api";
import type { Dashboard, FollowUp, ScheduleVisit } from "@/re/lib/types";
import { cn, followUpUrl } from "@/re/lib/utils";
import { CallButtons } from "./Dashboard";

const day = (iso: string) => iso.slice(0, 10);
const todayISO = () => new Date().toLocaleDateString("en-CA");
const time = (iso: string) => new Date(iso.replace(" ", "T")).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const shortDate = (iso: string) => new Date(iso.replace(" ", "T")).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
const daysLate = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso.replace(" ", "T")).getTime()) / 86_400_000));
const crore = (n: number) => (n >= 1e7 ? `Rs ${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `Rs ${(n / 1e5).toFixed(1)} Lac` : `Rs ${Math.round(n).toLocaleString("en-PK")}`);
const money = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
const PRIORITY: Record<string, string> = { Urgent: "border-l-rose-500", High: "border-l-orange-500", Medium: "border-l-amber-400", Low: "border-l-slate-300" };
const PRIORITY_PILL: Record<string, string> = { Urgent: "bg-rose-500/10 text-rose-700", High: "bg-orange-500/10 text-orange-700", Medium: "bg-amber-500/10 text-amber-700", Low: "bg-slate-500/10 text-slate-600" };

function Panel({ icon: I, title, count, tone, to, children }: { icon: LucideIcon; title: string; count?: number; tone: string; to?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <header className="flex items-center gap-2.5 border-b px-4 py-3">
        <span className={cn("grid size-8 place-items-center rounded-lg bg-gradient-to-br text-white shadow-sm", tone)}><I className="size-4" /></span>
        <h2 className="font-semibold">{title}</h2>
        {count !== undefined && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">{count}</span>}
        {to && <Link to={to} className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Open all<ArrowRight className="size-3.5" /></Link>}
      </header>
      <div className="p-3">{children}</div>
    </section>
  );
}

function VisitRow({ v }: { v: ScheduleVisit }) {
  return (
    <li className="relative flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-muted/50">
      <span className="z-10 grid w-16 shrink-0 place-items-center rounded-lg bg-sky-500/10 py-1.5 text-sm font-bold tabular-nums text-sky-700">{time(v.visit_on)}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{v.party_name}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {v.interested_plot && <Link to={`/re/plots?plot=${encodeURIComponent(v.interested_plot)}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline"><MapPin className="size-3" />Plot {v.interested_plot}</Link>}
          <Link to={`/re/d/re-site-visit/${encodeURIComponent(v.name)}`} className="hover:underline">{v.name}</Link>
        </p>
      </div>
      <CallButtons phone={v.mobile_no} partyType={v.party_type} party={v.party} />
    </li>
  );
}

function FollowRow({ t, late }: { t: FollowUp; late?: boolean }) {
  return (
    <li className={cn("flex items-center gap-3 rounded-xl border border-l-4 bg-background px-3 py-2.5 transition hover:shadow-sm", PRIORITY[t.priority] ?? "border-l-slate-300")}>
      <div className="min-w-0 flex-1">
        <Link className="block truncate font-medium hover:text-primary hover:underline" to={followUpUrl(t)}>{t.title}</Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-bold", PRIORITY_PILL[t.priority] ?? "bg-muted")}>{t.priority}</span>
          <span>{shortDate(t.due_date)} · {time(t.due_date)}</span>
          {late && <span className="font-semibold text-rose-600">{daysLate(t.due_date)}d late</span>}
        </p>
      </div>
      <CallButtons phone={t.mobile_no} partyType={t.reference_doctype} party={t.reference_docname} />
    </li>
  );
}

export function TodayPage() {
  const { data, isLoading } = useQuery({ queryKey: ["dashboard", "week", "installments"], queryFn: () => get<Dashboard>("realestate.spa.dashboard") });
  const today = todayISO();
  const visits = data?.schedule.visits ?? [];
  const vToday = visits.filter((v) => day(v.visit_on) === today), vLater = visits.filter((v) => day(v.visit_on) !== today);
  const fu = data?.schedule.follow_ups ?? [];
  const overdue = fu.filter((t) => day(t.due_date) < today), dueToday = fu.filter((t) => day(t.due_date) === today), soon = fu.filter((t) => day(t.due_date) > today);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const kpis: [string, number | string, LucideIcon, string, string][] = [
    ["Visits", vToday.length, CalendarCheck, "from-sky-500 to-blue-600", "#visits"],
    ["Follow-ups today", dueToday.length, AlarmClock, "from-amber-400 to-orange-500", "#follow-ups"],
    ["Overdue follow-ups", overdue.length, Siren, "from-rose-500 to-red-600", "#follow-ups"],
    ["Unread chats", data?.kpis.unread_chats ?? 0, MessageCircle, "from-emerald-500 to-teal-600", "/re/inbox"],
    ["Approvals", data?.approvals?.count ?? 0, ClipboardCheck, "from-violet-500 to-purple-600", "/re/operations?tab=approvals"],
    ["Overdue installments", crore(data?.kpis.overdue_installments ?? 0), Receipt, "from-fuchsia-500 to-pink-600", "/re/d/re-booking?status=Overdue"],
  ];
  const actions: [string, string, LucideIcon][] = [
    ["New site visit", "/re/d/re-site-visit/new", CalendarClock], ["New lead", "/crm", UserPlus], ["Book a plot", "/re/plots", Plus],
    ["Record a receipt", "/re/d/re-payment/new", Receipt], ["WhatsApp inbox", "/re/inbox", Inbox],
  ];

  return (
    <div className="space-y-5 p-4 sm:p-6">
      {/* header */}
      <section className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/15 via-primary/5 to-transparent px-4 py-4 sm:px-5">
        <div className="pointer-events-none absolute -right-12 -top-16 size-48 rounded-full bg-gradient-to-br from-sky-500/20 to-emerald-500/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-md"><Sparkles className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold tracking-tight">{hello}{data?.scope?.name ? `, ${data.scope.name.split(" ")[0]}` : ""}</h1>
            <p className="text-sm text-muted-foreground">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · your visits, follow-ups and what needs you</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {actions.map(([l, to, I]) => (
              <Link key={l} to={to} className="inline-flex items-center gap-1.5 rounded-lg border bg-background/80 px-2.5 py-1.5 text-xs font-semibold shadow-sm transition hover:border-primary/40 hover:text-primary"><I className="size-3.5" />{l}</Link>
            ))}
          </div>
        </div>
        <div className="relative mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {kpis.map(([l, n, I, tone, to]) => {
            const inner = (
              <>
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white shadow-sm", tone)}><I className="size-4" /></span>
                <div className="min-w-0 leading-tight"><div className="text-xl font-bold tabular-nums">{isLoading ? "…" : n}</div><div className="truncate text-[11px] text-muted-foreground">{l}</div></div>
              </>
            );
            const cls = "flex items-center gap-2.5 rounded-xl border bg-background/80 px-3 py-2 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md";
            return to.startsWith("#") ? <a key={l} href={to} className={cls}>{inner}</a> : <Link key={l} to={to} className={cls}>{inner}</Link>;
          })}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {/* visits */}
          <div id="visits" className="scroll-mt-20">
            <Panel icon={CalendarCheck} title="Site visits" count={visits.length} tone="from-sky-500 to-blue-600" to="/re/d/re-site-visit">
              {isLoading ? <Skeleton className="h-40" /> : !visits.length ? <Empty title="No visits scheduled today or tomorrow" /> : (
                <div className="space-y-3">
                  {([["Today", vToday], ["Tomorrow", vLater]] as const).filter(([, rows]) => rows.length).map(([label, rows]) => (
                    <div key={label}>
                      <p className="mb-1 px-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label} · {rows.length}</p>
                      <ol className="relative before:absolute before:bottom-3 before:left-[2.6rem] before:top-3 before:w-px before:bg-sky-200">{rows.map((v) => <VisitRow key={v.name} v={v} />)}</ol>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          {/* follow-ups */}
          <div id="follow-ups" className="scroll-mt-20">
            <Panel icon={AlarmClock} title="Follow-ups" count={fu.length} tone="from-amber-400 to-orange-500" to="/crm">
              {isLoading ? <Skeleton className="h-48" /> : !fu.length ? (
                <div className="grid place-items-center py-8 text-center"><CheckCircle2 className="mb-2 size-9 text-emerald-500" /><p className="font-semibold">All caught up</p><p className="text-sm text-muted-foreground">No follow-ups due.</p></div>
              ) : (
                <div className="space-y-4">
                  {([["Overdue", overdue, "text-rose-600", true], ["Due today", dueToday, "text-amber-600", false], ["Coming up", soon, "text-muted-foreground", false]] as const).filter(([, rows]) => rows.length).map(([label, rows, tone, late]) => (
                    <div key={label}>
                      <p className={cn("mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider", tone)}>{label} · {rows.length}</p>
                      <ul className="space-y-1.5">{rows.map((t) => <FollowRow key={t.name} t={t} late={late} />)}</ul>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>

        {/* side column */}
        <div className="space-y-5">
          <Panel icon={Wrench} title="Urgent complaints" count={data?.urgent.length ?? 0} tone="from-rose-500 to-red-600" to="/projects/tasks">
            {isLoading ? <Skeleton className="h-24" /> : !data?.urgent.length ? <p className="px-1 py-2 text-sm text-muted-foreground">No urgent complaints.</p> : (
              <ul className="space-y-1.5">{data.urgent.slice(0, 6).map((u) => (
                <li key={u.name}><Link to={`/projects/tasks/${encodeURIComponent(u.name)}`} className={cn("block rounded-lg border border-l-4 px-3 py-2 text-sm hover:bg-muted/50", PRIORITY[u.priority] ?? "border-l-rose-400")}>
                  <span className="block truncate font-medium">{u.subject}</span>
                  <span className="text-xs text-muted-foreground">{[u.re_plot && `Plot ${u.re_plot}`, u.type, u.status].filter(Boolean).join(" · ")}</span>
                </Link></li>
              ))}</ul>
            )}
          </Panel>

          {!!data?.approvals?.count && (
            <Panel icon={ClipboardCheck} title="Waiting for approval" count={data.approvals.count} tone="from-violet-500 to-purple-600" to="/re/operations?tab=approvals">
              <ul className="space-y-1.5">{data.approvals.rows.slice(0, 6).map((a) => (
                <li key={a.name}><Link to={`/re/d/${a.doctype.toLowerCase().replace(/ /g, "-")}/${encodeURIComponent(a.name)}`} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted/50">
                  <span className="min-w-0"><span className="block truncate font-medium">{a.name}</span><span className="text-xs text-muted-foreground">{a.doctype.replace(/^RE /, "")}{a.who ? ` · ${a.who}` : ""}</span></span>
                  <span className="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700">{a.state}</span>
                </Link></li>
              ))}</ul>
            </Panel>
          )}

          {!!data?.land?.count && (
            <Panel icon={HandCoins} title="Land — due this week" count={data.land.count} tone="from-lime-500 to-emerald-600" to="/re/land/payments">
              <ul className="space-y-1.5">
                {data.land.payments.slice(0, 5).map((p) => (
                  <li key={`${p.deal}-${p.ser}-${p.label}`}><Link to={`/re/d/re-land-deal/${encodeURIComponent(p.deal)}`} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted/50">
                    <span className="min-w-0"><span className="block truncate font-medium">{p.owner_name}</span><span className="text-xs text-muted-foreground">{p.deal} · {p.label} · {shortDate(p.due_date)}</span></span>
                    <b className={cn("shrink-0 tabular-nums", day(p.due_date) < today ? "text-rose-600" : "")}>{money(p.pending)}</b>
                  </Link></li>
                ))}
                {data.land.hearings.map((h) => (
                  <li key={h.name}><Link to={`/re/d/re-land-case/${encodeURIComponent(h.name)}`} className="flex items-center gap-2 rounded-lg border border-l-4 border-l-rose-400 px-3 py-2 text-sm hover:bg-muted/50">
                    <Gavel className="size-4 shrink-0 text-rose-600" /><span className="min-w-0"><span className="block truncate font-medium">{h.case_title}</span><span className="text-xs text-muted-foreground">Hearing {shortDate(h.next_hearing)} · {h.court}</span></span>
                  </Link></li>
                ))}
              </ul>
            </Panel>
          )}

          {!!data?.expiring?.length && (
            <Panel icon={FileWarning} title="Documents expiring" count={data.expiring.length} tone="from-slate-500 to-slate-700" to="/re/documents">
              <ul className="space-y-1.5">{data.expiring.slice(0, 5).map((d) => (
                <li key={d.name}><Link to={`/re/d/re-vault-document/${encodeURIComponent(d.name)}`} className="block rounded-lg border px-3 py-2 text-sm hover:bg-muted/50">
                  <span className="block truncate font-medium">{d.title}</span><span className="text-xs text-muted-foreground">{d.document_type} · expires {shortDate(d.expiry_date)}</span>
                </Link></li>
              ))}</ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
