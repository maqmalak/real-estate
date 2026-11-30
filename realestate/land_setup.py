"""Master data for a land deal (React "Before you start" panel): what exists already, and what the deal's owner lines are
missing before approval — a seller who isn't on the khasra's fard, a khasra with no co-owners recorded, an owner with no
CNIC or bank details, a khasra from another project. Each finding carries the fix the panel can apply in one click."""

import json

import frappe
from frappe import _
from frappe.utils import cint, flt

from realestate import land
from realestate import land_calc as L


def _rows(lines) -> list[dict]:
	if isinstance(lines, str):
		lines = json.loads(lines or "[]")
	return [r for r in (lines or []) if isinstance(r, dict)]


@frappe.whitelist(methods=["GET", "POST"])
def deal_masters(project: str | None = None, lines=None) -> dict:
	land.guard()
	ms = land.marla_sqft()
	counts = {
		"owners": frappe.db.count("RE Land Owner"),
		"khasras": frappe.db.count("RE Land Parcel", {"project": project} if project else None),
		"khasras_all": frappe.db.count("RE Land Parcel"),
		"brokers": frappe.db.count("Supplier", {"disabled": 0}),
	}
	issues: list[dict] = []
	fards: dict[str, dict] = {}
	for r in _rows(lines):
		if (r.get("status") or "") == "Cancelled":
			continue
		idx, owner, parcel = cint(r.get("idx")), r.get("land_owner"), r.get("parcel")
		sqft = flt(r.get("area_sqft")) or L.to_sqft(cint(r.get("kanal")), flt(r.get("marla")), flt(r.get("sqft")), ms=ms)
		if owner:
			o = frappe.db.get_value("RE Land Owner", owner, ["display_name", "cnic", "iban", "bank_name"], as_dict=True)
			if not o:
				continue
			if not o.cnic:
				issues.append({"kind": "owner_cnic", "level": "warn", "idx": idx, "land_owner": owner,
							   "text": _("{0} has no CNIC — the registry and the WHT certificate need it").format(o.display_name)})
			if not (o.iban or o.bank_name):
				issues.append({"kind": "owner_bank", "level": "info", "idx": idx, "land_owner": owner,
							   "text": _("{0} has no bank details — payments can only be cash or pay order").format(o.display_name)})
		if not parcel:
			continue
		if parcel not in fards:
			p = frappe.db.get_value("RE Land Parcel", parcel, ["khasra_nos", "project", "area_sqft", "owners_sqft"], as_dict=True)
			if not p:
				continue
			p.owners = {x.land_owner: x.share_sqft_total for x in frappe.get_all("RE Parcel Owner",
						{"parent": parcel, "parenttype": "RE Land Parcel"}, ["land_owner", "share_sqft_total"])}
			fards[parcel] = p
			if project and p.project and p.project != project:
				issues.append({"kind": "other_project", "level": "warn", "idx": idx, "parcel": parcel,
							   "text": _("Khasra {0} belongs to project {1}, not this deal's {2}").format(p.khasra_nos, p.project, project)})
			if not p.area_sqft:
				issues.append({"kind": "parcel_area", "level": "warn", "idx": idx, "parcel": parcel,
							   "text": _("Khasra {0} has no area per fard — the oversell check cannot run").format(p.khasra_nos)})
		p = fards[parcel]
		if owner and (r.get("line_type") or "Owner") == "Owner" and owner not in p.owners:
			free = max(flt(p.area_sqft) - flt(p.owners_sqft), 0) if p.area_sqft else sqft
			issues.append({"kind": "not_on_fard", "level": "error" if p.owners else "warn", "idx": idx, "parcel": parcel,
						   "land_owner": owner, "area_sqft": min(sqft, free) if sqft else free,
						   "text": _("{0} is not on the fard of khasra {1}{2}").format(
							   frappe.db.get_value("RE Land Owner", owner, "display_name"), p.khasra_nos,
							   "" if p.owners else _(" (no co-owners recorded yet)")),
						   "fix": _("Add to fard ({0})").format(L.fmt_area(min(sqft, free) if sqft else free, ms))
						   if (min(sqft, free) if sqft else free) > 0 else None})
	return {"counts": counts, "issues": issues}


@frappe.whitelist(methods=["POST"])
def add_to_fard(parcel: str, land_owner: str, area_sqft: float) -> dict:
	"""Record a seller as a co-owner of a khasra with the share the deal buys from them (the fard check needs it)."""
	land.guard()
	frappe.has_permission("RE Land Parcel", "write", parcel, throw=True)
	p = frappe.get_doc("RE Land Parcel", parcel)
	if any(o.land_owner == land_owner for o in p.owners):
		return {"added": False}
	k, m, s = L.split(flt(area_sqft), land.marla_sqft())
	p.append("owners", {"land_owner": land_owner, "share_kanal": k, "share_marla": m, "share_sqft": s})
	p.save()
	return {"added": True, "khasra": p.khasra_nos}


@frappe.whitelist(methods=["GET"])
def owner_summary(land_owner: str) -> dict:
	"""A land owner at a glance (React Insights): what they sell (deals, khasras, area), what they are owed and were paid
	(from the deal lines) next to their supplier ledger, tax withheld, last payment, and their latest ledger entries."""
	land.guard()
	frappe.has_permission("RE Land Owner", "read", land_owner, throw=True)
	from realestate import land_accounts as A

	o = frappe.db.get_value("RE Land Owner", land_owner, ["name", "display_name", "supplier", "customer", "cnic", "mobile_no", "iban", "bank_name"], as_dict=True)
	ms = land.marla_sqft()
	lines = frappe.db.sql("""select d.name deal, d.description, d.deal_date, d.status deal_status, d.workflow_state, l.ser, l.parcel, l.area_sqft,
		l.area_text, l.rate, l.unit, l.due_amount, l.extra_amount, l.net_due, l.paid_amount, l.adjusted_amount, l.balance, l.overdue, l.status,
		l.mature_date, l.date_ext, l.purchase_invoice from `tabRE Land Deal Line` l join `tabRE Land Deal` d on d.name=l.parent
		where l.land_owner=%s and d.status!='Cancelled' and l.status!='Cancelled' order by d.deal_date desc, l.ser""", land_owner, as_dict=True)
	for l in lines:
		l.khasra = frappe.db.get_value("RE Land Parcel", l.parcel, "khasra_nos") if l.parcel else ""
	creditors = frappe.db.get_single_value("RE Settings", "land_creditors_account")
	wht = frappe.db.get_single_value("RE Settings", "land_wht_account")
	pays = frappe.get_all("RE Land Payment", {"land_owner": land_owner, "docstatus": 1}, ["name", "posting_date", "amount", "wht_amount", "payment_kind"],
						  order_by="posting_date desc, creation desc")
	ledger = frappe.db.sql("""select posting_date, voucher_type, voucher_no, debit, credit, remarks from `tabGL Entry`
		where party_type='Supplier' and party=%s and account=%s and is_cancelled=0 order by posting_date desc, creation desc limit 8""",
						   (o.supplier, creditors), as_dict=True) if o.supplier else []
	invoiced = flt(frappe.db.sql("""select sum(grand_total) from `tabPurchase Invoice` where supplier=%s and docstatus=1 and credit_to=%s""",
								 (o.supplier, creditors))[0][0]) if o.supplier else 0
	area = sum(flt(l.area_sqft) for l in lines)
	balance = round(sum(flt(l.balance) for l in lines), 2)
	gl = round(A.owner_balance(o.supplier), 2) if o.supplier else 0
	return {
		"owner": o, "company": frappe.db.get_single_value("RE Settings", "company"), "creditors_account": creditors,
		"deals": len({l.deal for l in lines}), "khasras": len({l.parcel for l in lines if l.parcel}), "area_display": L.fmt_area(area, ms) if area else "—",
		"net_due": round(sum(flt(l.net_due) for l in lines), 2), "paid": round(sum(flt(l.paid_amount) for l in lines), 2),
		"adjusted": round(sum(flt(l.adjusted_amount) for l in lines), 2), "balance": balance, "gl_balance": gl,
		"matches": abs(gl - balance) <= 1, "invoiced": round(invoiced, 2),
		"wht": round(sum(flt(p.wht_amount) for p in pays), 2), "payments": len(pays), "last_payment": pays[0] if pays else None,
		"overdue_lines": sum(1 for l in lines if l.overdue), "registered_lines": sum(1 for l in lines if l.status in ("Registry Done", "Mutation Done")),
		"lines": len(lines), "ledger": ledger, "wht_account": wht, "deal_lines": lines,
		"unpaid": round(sum(max(flt(l.balance), 0) for l in lines), 2),
		"pending_approval": sum(1 for l in lines if l.workflow_state != "Approved"),
	}


@frappe.whitelist(methods=["GET"])
def checklist() -> list[dict]:
	"""The standard due-diligence checklist a new khasra starts with (React pre-fills it on the new form)."""
	return [{"item": item, "mandatory": mandatory, "status": "Pending"} for item, mandatory in land.CHECKLIST]


@frappe.whitelist(methods=["GET"])
def payment_lines(deal: str) -> list[dict]:
	"""A deal's owner lines for the seller-payment form's Ser# picker, with each owner's details and position — active
	lines, plus cancelled ones that still owe a refund (for "Refund Received")."""
	land.guard()
	frappe.has_permission("RE Land Deal", "read", deal, throw=True)
	out = []
	for r in frappe.get_all("RE Land Deal Line", {"parent": deal, "parenttype": "RE Land Deal"},
							["ser", "land_owner", "owner_name", "supplier", "parcel", "parcel_stage", "area_text", "rate", "unit", "net_due",
							 "paid_amount", "adjusted_amount", "balance", "status", "mature_date", "date_ext", "overdue", "bank_account"], order_by="idx"):
		if r.status == "Cancelled" and flt(r.balance) >= -0.5:
			continue
		o = frappe.db.get_value("RE Land Owner", r.land_owner, ["cnic", "mobile_no", "bank_name", "account_title", "iban", "attorney"], as_dict=True) or {}
		r.update(o)
		r.khasra = frappe.db.get_value("RE Land Parcel", r.parcel, "khasra_nos") if r.parcel else ""
		r.attorney_name = frappe.db.get_value("RE Land Owner", o.get("attorney"), "display_name") if o.get("attorney") else None
		out.append(r)
	return out


@frappe.whitelist(methods=["POST"])
def decide(deal: str, kind: str, row: str, approve: int) -> dict:
	"""Approve / reject a pending extension or amendment from the deal page (React buttons on the row)."""
	land.guard()
	d = frappe.get_doc("RE Land Deal", deal)
	d.check_permission("write")
	if kind == "extension":
		d.decide_extension(row, approve)
	elif kind == "amendment":
		d.decide_amendment(row, approve)
	else:
		frappe.throw(_("Unknown kind {0}").format(kind))
	d.reload()
	return {"deal": d.name, "net_due": d.net_due_amount, "balance": d.balance_amount}


@frappe.whitelist(methods=["GET"])
def line_defaults(parcel: str, land_owner: str | None = None, deal: str | None = None) -> dict:
	"""What a deal's owner line should start with when a khasra (and owner) is picked: the owner's share per the fard less
	what they already sold in other deals (or the khasra's unsold area when the owner isn't on the fard yet), and the
	khasra's asking rate and unit."""
	land.guard()
	ms = land.marla_sqft()
	p = frappe.db.get_value("RE Land Parcel", parcel, ["stage", "area_sqft", "asking_rate", "rate_unit", "khasra_nos"], as_dict=True)
	if not p:
		return {}
	fard = {o.land_owner: flt(o.share_sqft_total) for o in frappe.get_all("RE Parcel Owner", {"parent": parcel, "parenttype": "RE Land Parcel"},
																		 ["land_owner", "share_sqft_total"])}

	def sold(owner=None):
		cond, args = "", [parcel, deal or ""]
		if owner:
			cond, args = " and l.land_owner=%s", [parcel, deal or "", owner]
		return flt(frappe.db.sql(f"""select sum(l.area_sqft) from `tabRE Land Deal Line` l join `tabRE Land Deal` d on d.name=l.parent
			where l.parcel=%s and d.name!=%s and l.status!='Cancelled' and d.status!='Cancelled'{cond}""", args)[0][0])

	on_fard = bool(land_owner and land_owner in fard)
	available = max((fard[land_owner] - sold(land_owner)) if on_fard else (flt(p.area_sqft) - sold()), 0)
	k, m, s = L.split(available, ms)
	return {"stage": p.stage, "kanal": k, "marla": m, "sqft": s, "area_sqft": available, "area_text": L.fmt_area(available, ms),
			"rate": flt(p.asking_rate), "unit": p.rate_unit or "Kanal", "on_fard": on_fard, "khasra": p.khasra_nos}


DEFAULT_CLAUSES = {
	"payment_terms": "Token on signing, agreement amount within 15 days, balance in installments and at registry.",
	"penalty_clause": "Buyer delay: 1% per month on the late amount. Seller default: token refunded double (do guna bayana).",
	"cancellation_clause": "Either side may cancel before registry with the penalty above; amounts paid are refunded within 30 days.",
}
CLAUSE_FIELDS = ("payment_terms", "penalty_clause", "cancellation_clause", "jurisdiction", "installments", "installment_months", "stamp_paper_value")


@frappe.whitelist(methods=["GET"])
def new_deal_defaults() -> dict:
	"""What a new land deal starts with: the contract clauses and terms of the latest deal that has them (so the
	company's own wording carries forward), and transfer-cost rows from the current RE Transfer Cost Rate table
	(amounts are worked out on the form from the deal's value and area)."""
	land.guard()
	last = frappe.get_all("RE Land Deal", {"payment_terms": ("is", "set")}, list(CLAUSE_FIELDS), order_by="creation desc", limit=1)
	values = {k: v for k, v in (last[0] if last else {}).items() if v not in (None, "")}
	for k, v in DEFAULT_CLAUSES.items():
		values.setdefault(k, v)
	province = frappe.db.get_single_value("RE Settings", "land_province") or "Punjab"
	years = frappe.get_all("RE Transfer Cost Rate", {"province": province, "enabled": 1}, pluck="fiscal_year", order_by="fiscal_year desc", limit=1)
	from realestate.land_accounts import PAYEES

	costs = []
	for r in frappe.get_all("RE Transfer Cost Rate", {"province": province, "enabled": 1, "fiscal_year": years[0]} if years else {"name": ""},
							["cost_head", "basis", "rate"], order_by="idx asc, creation asc"):
		if r.cost_head == "Broker Commission":
			continue  # added by "Estimate transfer costs" once a broker is chosen
		payee = PAYEES.get(r.cost_head)
		kind = "pct" if r.basis == "% of value" else "kanal" if r.basis == "Per Kanal" else "fixed"
		costs.append({
			"cost_head": r.cost_head, "payee": payee if payee and frappe.db.exists("Supplier", payee) else None, "amount": flt(r.rate) if kind == "fixed" else 0,
			"basis": f"{r.rate:g}% of value" if kind == "pct" else f"Rs {r.rate:,.0f} per Kanal" if kind == "kanal" else "Fixed",
			"remarks": f"{province} {years[0]}" if years else province, "__kind": kind, "__rate": flt(r.rate),
		})
	return {"values": values, "costs": costs}
