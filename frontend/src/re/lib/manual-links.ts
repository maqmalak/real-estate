/**
 * Links from the user manuals to the app's own pages. The manuals name screens in bold ("**Land Acquisition → Land
 * Overview**", "**Khasras (records) → New**", "**Sellers & Payments**"); each name that matches an app tile or a sidebar
 * entry gets a small link icon after it that opens that page. (Same approach as the sugarcane help centre.)
 */
import { APPS } from "@/app/apps";
import { APP_NAVIGATION, NAVIGATION } from "@/app/navigation";

export interface RouteLink { label: string; to: string; apps: Set<string> }

/** Words that are buttons or generic headings, never a page of their own. */
const SKIP = new Set([
  "new", "save", "update", "print", "submit", "search", "settings", "preview", "post", "pay", "reject", "approve", "actions", "overview",
  "dashboard", "insights", "general", "accounts", "setup", "reports", "pdf", "add row", "revise", "cancel", "delete", "revisions",
]);

/** Names the manuals use that differ from the menu labels. */
const ALIASES: Record<string, string> = {
  desktop: "/home", help: "/re/help", "help & guides": "/re/help", "guides & videos": "/re/help?tab=guides", "report centre": "/re/reports",
  "land acquisition": "/re/land", "land overview": "/re/land", khasras: "/re/d/re-land-parcel", "khasras (records)": "/re/d/re-land-parcel",
  "land deals": "/re/d/re-land-deal", "sellers & payments": "/re/land/payments", "due diligence": "/re/land/legal",
  "due diligence & cases": "/re/land/legal", "society map": "/re/map", "operations hub": "/re/operations", "re settings": "/re/d/re-settings",
  "land title register": "/re/reports?r=Land%20Title%20Register", "land purchase status": "/re/reports?r=Land%20Purchase%20Status",
};

const norm = (s: string) => s.toLowerCase().replace(/&amp;/g, "&").replace(/[:.]+$/, "").replace(/\s+/g, " ").trim();

let INDEX: Map<string, RouteLink> | null = null;
function index() {
  if (INDEX) return INDEX;
  const m = new Map<string, RouteLink>();
  const seg = (to: string) => to.split(/[/?]/).filter(Boolean)[0] ?? "";
  const add = (label: string, to: string, app?: string) => {
    for (const k of [norm(label), norm(label).replace(/s$/, "")]) {
      if (!k) continue;
      if (!m.has(k)) m.set(k, { label, to, apps: new Set([seg(to)]) });
      if (app) m.get(k)!.apps.add(app);
    }
  };
  for (const [k, to] of Object.entries(ALIASES)) m.set(k, { label: k, to, apps: new Set([seg(to)]) });
  for (const a of APPS) if (a.to.startsWith("/re")) add(a.label, a.to);
  for (const [app, groups] of Object.entries(APP_NAVIGATION)) if (app === "re") for (const g of groups) for (const i of g.items) add(i.label, i.to, app);
  INDEX = m;
  return m;
}

/** The page a bold phrase names, if any: the deepest part of an "A → B → C" path that is a page. */
export function resolve(text: string): RouteLink | null {
  const t = norm(text);
  if (!t || !/^[A-Z/]/.test(text.trim())) return null;
  const ix = index();
  if (ix.has(t) && !SKIP.has(t)) return ix.get(t)!;
  const parts = t.split(/\s*(?:→|›|>|&gt;)\s*/).map(norm).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (SKIP.has(p)) continue;
    const hit = ix.get(p) ?? ix.get(p.replace(/s$/, ""));
    if (hit) return hit;
  }
  return null;
}

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';

function anchor(doc: Document, link: RouteLink) {
  const a = doc.createElement("a");
  a.href = link.to;
  a.dataset.route = link.to;
  a.className = "route-link";
  a.title = `Open — ${window.location.origin}${link.to}`;
  a.innerHTML = ICON;
  return a;
}

/** Add a link icon after every bold screen name. */
export function linkScreens(html: string): string {
  if (!html || typeof DOMParser === "undefined") return html;
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild!;
  root.querySelectorAll("strong").forEach((el) => {
    if (el.closest("a")) return;
    const hit = resolve(el.textContent ?? "");
    if (hit) el.after(anchor(doc, hit));
  });
  return root.innerHTML;
}

/** The app pages each manual is about, shown as buttons at the top of the manual. */
export const MANUAL_PAGES: Record<string, string[]> = {
  "getting-started": ["/home", "/re", "/re/today", "/re/help?tab=guides"],
  "land-manager": ["/re/land", "/re/d/re-land-parcel", "/re/d/re-land-deal", "/re/land/payments", "/re/land/legal", "/re/reports?r=Land%20Title%20Register"],
  sales: ["/re/plots", "/re/map", "/crm", "/re/d/re-booking", "/re/operations"],
  accounts: ["/re/d/re-payment", "/re/land/payments", "/re/d/re-commission", "/re/reports"],
  recovery: ["/re/d/re-booking", "/re/d/re-surcharge", "/re/d/re-reminder-log", "/re/reports"],
  society: ["/re/d/re-society-bill", "/re/society/collect", "/re/d/re-maintenance-plan", "/re/d/re-map-feature"],
  projects: ["/re/development", "/re/d/re-block", "/re/d/re-plot", "/re/assets"],
  admin: ["/re/d/re-settings", "/re/settings/users", "/re/d/re-project", "/re/acceptance"],
};

/** A readable name for a route (app or sidebar label). */
export function routeLabel(to: string): string {
  if (to === "/home") return "Desktop";
  for (const [k, v] of Object.entries(ALIASES)) if (v === to && to.includes("?r=")) return k.replace(/\b\w/g, (c) => c.toUpperCase());
  for (const a of APPS) if (a.to === to) return a.label;
  for (const g of NAVIGATION) for (const i of g.items) if (i.to === to) return i.label;
  if (to === "/re/help?tab=guides") return "Guides & videos";
  return to;
}
