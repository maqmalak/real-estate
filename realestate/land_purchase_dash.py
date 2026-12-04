"""Land Purchases dashboard (/analytics/land_purchase): land is bought through land deals, not purchase orders, so
this page stands apart from the store purchase dashboards. Sources: seller invoices and transfer-cost invoices
(Purchase Invoices linked to a land deal), seller payments (RE Land Payment, with WHT), deals and khasras.
Same payload shape as mm_core.dashboards.get_dashboard, so the generic dashboard page renders it."""

from collections import Counter

import frappe
from frappe import _
from frappe.utils import add_days, cint, flt, getdate

from mm_core import dashboards as D


def _owners_suppliers():
	return {s for s in frappe.get_all("RE Land Owner", {"supplier": ("is", "set")}, pluck="supplier", limit=0)}


def build(ctx):
	f, t = ctx.f, ctx.t
	sellers = _owners_suppliers()
	invoices = ctx.sql(f"""select p.name, p.posting_date d, p.supplier, p.base_net_total v, p.outstanding_amount o, p.re_land_deal deal
		from `tabPurchase Invoice` p where p.docstatus = 1 and ifnull(p.re_land_deal, '') != ''
		and p.posting_date between %(f)s and %(t)s {ctx.co('p')}""")
	payable = ctx.sql(f"""select p.supplier, sum(p.outstanding_amount) o from `tabPurchase Invoice` p where p.docstatus = 1
		and ifnull(p.re_land_deal, '') != '' and p.outstanding_amount != 0 and p.posting_date <= %(t)s {ctx.co('p')} group by p.supplier""")
	pays = frappe.db.sql("""select name, posting_date d, deal, owner_name, payment_kind kind, amount, wht_amount wht, mode_of_payment mode
		from `tabRE Land Payment` where docstatus = 1 and posting_date between %s and %s""", (f, t), as_dict=True)
	deals = frappe.db.sql("""select name, description, deal_date, status, deal_area_sqft, net_due_amount, paid_amount, balance_amount, overdue_lines
		from `tabRE Land Deal` where status != 'Cancelled'""", as_dict=True)
	today = getdate()
	lines = frappe.db.sql("""select d.name deal, d.description, l.ser, l.owner_name, l.balance, coalesce(l.date_ext, l.mature_date) due
		from `tabRE Land Deal Line` l join `tabRE Land Deal` d on d.name = l.parent
		where d.status not in ('Cancelled', 'Closed') and l.status != 'Cancelled' and l.balance > 0.5""", as_dict=True)
	overdue = sorted([r for r in lines if r.due and getdate(r.due) < today], key=lambda r: getdate(r.due))
	due30 = [r for r in lines if r.due and today <= getdate(r.due) <= add_days(today, 30)]
	try:
		from realestate import land_api

		land = land_api.overview()
	except frappe.PermissionError:
		frappe.clear_last_message()
		land = None

	months = {k: {"seller": 0.0, "costs": 0.0, "paid": 0.0, "wht": 0.0} for k, _l in ctx.months}
	by_seller, by_cost = Counter(), Counter()
	for i in invoices:
		m = months.get(str(i.d)[:7])
		is_seller = i.supplier in sellers
		if m:
			m["seller" if is_seller else "costs"] += flt(i.v)
		(by_seller if is_seller else by_cost)[i.supplier] += flt(i.v)
	kinds, modes = Counter(), Counter()
	for p in pays:
		m = months.get(str(p.d)[:7])
		if m:
			m["paid"] += flt(p.amount)
			m["wht"] += flt(p.wht)
		kinds[p.kind or _("Not set")] += flt(p.amount)
		modes[p.mode or _("Not set")] += flt(p.amount)
	monthly = [{"month": lbl, **{k: round(v) for k, v in months[k_].items()}} for k_, lbl in ctx.months]

	seller_inv = sum(by_seller.values())
	costs = sum(by_cost.values())
	paid = sum(flt(p.amount) for p in pays)
	wht = sum(flt(p.wht) for p in pays)
	owed_sellers = sum(flt(r.o) for r in payable if r.supplier in sellers)
	owed_costs = sum(flt(r.o) for r in payable if r.supplier not in sellers)
	deal_balance = sum(flt(d.balance_amount) for d in deals)
	active = [d for d in deals if d.status not in ("Closed",)]
	status = Counter(d.status or _("Draft") for d in deals)
	acquired_pct = round(flt(land["acquired_kanal"]) * 100 / flt(land["target_kanal"]), 1) if land and flt(land["target_kanal"]) else 0
	deal_kanal = sum(flt(d.deal_area_sqft) for d in deals) / 4500 if deals else 0  # 1 kanal = 20 marla × 225 sq ft
	net_due = sum(flt(d.net_due_amount) for d in deals)

	kpis = [
		D._kpi("invoiced", _("Land invoiced (sellers)"), seller_inv, monthly=[r["seller"] for r in monthly], invert=True,
			   hint=_("{0} seller invoices").format(sum(1 for i in invoices if i.supplier in sellers))),
		D._kpi("paid", _("Paid to sellers"), paid, monthly=[r["paid"] for r in monthly], hint=_("{0} seller payments").format(len(pays))),
		D._kpi("wht", _("WHT deducted"), wht, monthly=[r["wht"] for r in monthly], hint=_("Withheld from seller payments")),
		D._kpi("costs", _("Transfer costs"), costs, monthly=[r["costs"] for r in monthly], invert=True, hint=_("Stamp duty, CVT, FBR and other charges")),
		D._kpi("owed", _("Owed to sellers"), owed_sellers, invert=True, hint=_("Invoiced, unpaid on {0} · deals still to invoice {1}").format(
			frappe.format(t, "Date"), frappe.format(max(deal_balance - owed_sellers, 0), "Currency"))),
		D._kpi("owed_costs", _("Transfer costs unpaid"), owed_costs, invert=True),
		D._kpi("deals", _("Active land deals"), len(active), "number", hint=_("{0} deals in all").format(len(deals))),
		D._kpi("acquired", _("Land acquired"), acquired_pct, "percent",
			   hint=_("{0} of {1} kanal").format(round(flt(land["acquired_kanal"]), 1), round(flt(land["target_kanal"]), 1)) if land else None),
		D._kpi("overdue", _("Seller payments overdue"), len(overdue), "number", invert=True,
			   hint=_("{0} owed · {1} more due in 30 days").format(frappe.format(sum(flt(r.balance) for r in overdue), "Currency"), len(due30))),
		D._kpi("per_kanal", _("Average cost per kanal"), net_due / deal_kanal if deal_kanal else 0, hint=_("All deals: net amount ÷ area")),
	]
	widgets = [
		D._w("flow", _("Land invoiced vs paid"), "combo", monthly, _("Monthly: seller invoices and transfer costs (bars), payments to sellers (line)"),
			 money=True, span=2, series=[{"key": "seller", "label": _("Seller invoices"), "color": "hsl(142 71% 35%)"},
										 {"key": "costs", "label": _("Transfer costs"), "color": "hsl(35 92% 50%)"},
										 {"key": "paid", "label": _("Paid to sellers"), "type": "line", "color": "hsl(221 83% 53%)"}]),
		D._w("deal_status", _("Land deals by status"), "donut", [{"label": k, "value": v} for k, v in status.most_common()]),
		D._w("stages", _("Land by stage"), "bar", [{"stage": b["layer"], "kanal": round(b["kanal"], 1), "color": b["color"]} for b in (land or {}).get("bank", [])],
			 _("Kanal of khasras in each acquisition stage"), xKey="stage", colorKey="color", angledLabels=True, span=2,
			 series=[{"key": "kanal", "label": _("Kanal")}]),
		D._w("kinds", _("Payments by stage of deal"), "donut", [{"label": k, "value": round(v)} for k, v in kinds.most_common()], _("Token, agreement, installments, final"),
			 money=True),
		D._w("sellers", _("Largest sellers"), "barlist", D._pairs([{"label": k, "v": v} for k, v in by_seller.items()], limit=8, other=False),
			 _("Invoiced in the period"), money=True),
		D._w("costs_by", _("Transfer costs by authority"), "barlist", D._pairs([{"label": k, "v": v} for k, v in by_cost.items()], limit=8, other=False),
			 _("Charges billed on land deals"), money=True),
		D._w("modes", _("Payment modes"), "pie", [{"label": k, "value": round(v)} for k, v in modes.most_common()], money=True),
		D._w("overdue", _("Overdue seller payments"), "table",
			 [{"_deal": "RE Land Deal", "deal": r.deal, "description": r.description, "ser": r.ser, "owner": r.owner_name,
			   "due": str(r.due), "days": (today - getdate(r.due)).days, "balance": flt(r.balance)} for r in overdue[:25]],
			 _("{0} lines past their due date").format(len(overdue)), span=3, xKey="",
			 columns=[{"key": "deal", "label": _("Deal"), "doctype_key": "_deal"}, {"key": "description", "label": _("Description")},
					  {"key": "ser", "label": _("Ser#"), "align": "right", "format": "number"}, {"key": "owner", "label": _("Seller")},
					  {"key": "due", "label": _("Due")}, {"key": "days", "label": _("Days late"), "align": "right", "format": "days"},
					  {"key": "balance", "label": _("Balance"), "align": "right", "format": "money"}]),
	]
	insights = []
	if land:
		insights.append({"level": "positive" if acquired_pct >= 75 else "info", "title": _("Land acquired"),
						 "text": _("{0} of {1} kanal acquired; {2} kanal still in process.").format(round(flt(land["acquired_kanal"]), 1),
							round(flt(land["target_kanal"]), 1), round(flt(land["process_kanal"]), 1)), "metric": f"{acquired_pct}%", "module": "land_purchase"})
	if overdue:
		insights.append({"level": "critical", "title": _("Seller payments overdue"),
						 "text": _("{0} lines are past due, {1} owed.").format(len(overdue), frappe.format(sum(flt(r.balance) for r in overdue), "Currency")),
						 "metric": len(overdue), "module": "land_purchase"})
	if wht:
		insights.append({"level": "warning", "title": _("WHT to deposit"),
						 "text": _("{0} withheld from sellers in the period must be deposited with FBR.").format(frappe.format(wht, "Currency")),
						 "metric": None, "module": "land_purchase"})
	if seller_inv and costs:
		insights.append({"level": "info", "title": _("Transfer costs"),
						 "text": _("Transfer costs add {0}% on top of the land price.").format(round(costs * 100 / seller_inv, 1)), "metric": None, "module": "land_purchase"})
	return kpis, widgets, insights


@frappe.whitelist()
def get_dashboard(from_date: str, to_date: str, company: str | None = None, refresh: int | None = None, **_ignored) -> dict:
	frappe.has_permission("RE Land Deal", "read", throw=True)
	f, t = getdate(from_date), getdate(to_date)
	if f > t:
		frappe.throw(_("From date must be before To date"))
	key = f"re-land-purchase-dashboard:{f}:{t}:{company or ''}"
	if not cint(refresh):
		cached = frappe.cache.get_value(key)
		if cached:
			return cached
	ctx = D._Ctx(f, t, company or None, {})
	kpis, widgets, insights = build(ctx)
	out = {"period": {"from": str(f), "to": str(t), "months": [lbl for _k, lbl in ctx.months]}, "kpis": kpis, "widgets": widgets,
		   "insights": insights, "generated_at": str(frappe.utils.now_datetime()), "filters": {"applied": {}, "used": []}}
	frappe.cache.set_value(key, out, expires_in_sec=D.CACHE_SECONDS)
	return out
