"""Revision history of land deals: every saved change to a deal's terms becomes a numbered revision (RE Land Deal
Revision) with who, when, why, a readable list of what changed and a full snapshot of the deal at that point.

Only the terms count — owners, khasra, area, rate, extra amounts, dates, schedule, costs, contract text, approval and
status. What the system recalculates (paid, adjusted, balance, overdue, ledger refreshes) does not make a revision."""

import json

import frappe
from frappe import _
from frappe.utils import cstr, flt, now_datetime

HEADER = [
	"deal_date", "description", "land_for", "land_owners_type", "project", "status", "workflow_state", "khewat_no", "khatooni_no",
	"square_no", "killa_nos", "khasras", "buyer_company", "buyer_signatory", "rate_unit", "default_rate", "contract_total",
	"token_amount", "token_date", "agreement_amount", "agreement_date", "installments", "installment_months", "first_installment_date",
	"possession_date", "registry_deadline", "jurisdiction", "payment_terms", "penalty_clause", "cancellation_clause", "broker",
	"commission_pct", "witness_1_name", "witness_1_cnic", "witness_1_signed", "witness_2_name", "witness_2_cnic", "witness_2_signed",
	"stamp_paper_value", "status_reason",
]
# child tables: (table, key fields, compared fields, row label)
TABLES = {
	"lines": (("ser",), ["ser", "land_owner", "owner_name", "line_type", "attorney", "parcel", "khasra_nos", "kanal", "marla", "sqft", "unit", "rate",
						 "extra_amount", "mature_date", "date_ext", "status", "signed", "thumb_impression", "bank_account"], "Owner line"),
	"schedule": (("ser", "label"), ["label", "due_date", "amount"], "Schedule"),
	"costs": (("cost_head",), ["cost_head", "payee", "amount", "remarks"], "Cost"),
	"extensions": (("ser", "new_date"), ["ser", "extra_amount", "new_date", "reason", "status"], "Extension"),
	"amendments": (("amendment_type", "ser", "requested_on"), ["amendment_type", "ser", "details", "status"], "Amendment"),
}
TOTALS = ["deal_area_display", "net_due_amount", "due_amount", "extra_amount", "transfer_cost_total"]


def _v(value):
	if value is None:
		return ""
	if isinstance(value, float):
		return round(value, 2)
	return value if isinstance(value, (int, str)) else cstr(value)


def snapshot(doc) -> dict:
	snap = {"header": {f: _v(doc.get(f)) for f in HEADER}, "totals": {f: _v(doc.get(f)) for f in TOTALS}}
	for table, (_key, fields, _label) in TABLES.items():
		snap[table] = [{f: _v(r.get(f)) for f in fields} for r in doc.get(table) or []]
	return snap


def _label(field: str) -> str:
	df = frappe.get_meta("RE Land Deal").get_field(field)
	return _(df.label) if df and df.label else field.replace("_", " ").capitalize()


def _child_label(table: str, field: str) -> str:
	opts = frappe.get_meta("RE Land Deal").get_field(table).options
	df = frappe.get_meta(opts).get_field(field)
	return _(df.label) if df and df.label else field.replace("_", " ").capitalize()


def _key(table, row, i):
	if table == "lines":  # owner lines by serial (older snapshots without one: by position, serials start at 1)
		return (cstr(row.get("ser") or i + 1),)
	keys, *_rest = TABLES[table]
	k = tuple(cstr(row.get(f)) for f in keys)
	return k if any(k) else (f"#{i}",)


def _row_name(table, row):
	label = TABLES[table][2]
	if table == "lines":
		who = row.get("owner_name") or row.get("land_owner") or ""
		return f"{label} {row.get('ser') or ''} ({who})".replace("  ", " ")
	if table == "schedule":
		return f"{label}: {row.get('label') or row.get('ser')}"
	if table == "costs":
		return f"{label}: {row.get('cost_head')}"
	return f"{label} {row.get('ser') or ''}".strip()


def diff(old: dict, new: dict) -> list[dict]:
	out = []
	for f in HEADER:
		a, b = (old.get("header") or {}).get(f, ""), (new.get("header") or {}).get(f, "")
		if a != b:
			out.append({"area": "Deal", "field": _label(f), "old": a, "new": b})
	for table in TABLES:
		old_rows = {_key(table, r, i): r for i, r in enumerate(old.get(table) or [])}
		new_rows = {_key(table, r, i): r for i, r in enumerate(new.get(table) or [])}
		for k, r in new_rows.items():
			if k not in old_rows:
				out.append({"area": _row_name(table, r), "field": _("Added"), "old": "", "new": _summ(table, r)})
				continue
			for f in TABLES[table][1]:
				a, b = old_rows[k].get(f, ""), r.get(f, "")
				if a != b:
					out.append({"area": _row_name(table, r), "field": _child_label(table, f), "old": a, "new": b})
		for k, r in old_rows.items():
			if k not in new_rows:
				out.append({"area": _row_name(table, r), "field": _("Removed"), "old": _summ(table, r), "new": ""})
	return out


def _summ(table, r):
	if table == "lines":
		return f"{r.get('owner_name') or r.get('land_owner')} · khasra {r.get('khasra_nos') or r.get('parcel') or '—'} · " \
			   f"{r.get('kanal') or 0}K-{r.get('marla') or 0}M @ {r.get('rate') or 0}/{r.get('unit') or ''}"
	if table == "schedule":
		return f"{r.get('label')} · {r.get('due_date') or ''} · {r.get('amount') or 0}"
	if table == "costs":
		return f"{r.get('cost_head')} · {r.get('amount') or 0}"
	return ", ".join(cstr(v) for v in r.values() if v)


def _text(c) -> str:
	if c["field"] in (_("Added"), _("Removed")):
		return f"{c['area']} {c['field'].lower()}"
	return f"{c['area'] + ' · ' if c['area'] != 'Deal' else ''}{c['field']}: {c['old'] if c['old'] != '' else '—'} → {c['new'] if c['new'] != '' else '—'}"


def _last(deal: str):
	r = frappe.get_all("RE Land Deal Revision", {"deal": deal}, ["name", "revision_no", "snapshot"], order_by="revision_no desc", limit=1)
	return r[0] if r else None


def record(doc, method=None, event: str | None = None, reason: str | None = None):
	"""doc_events on_update of RE Land Deal: a new revision when the terms changed since the last one."""
	if (frappe.flags.in_install or frappe.flags.in_migrate) and method != "backfill":
		return
	last = _last(doc.name)
	if not last and (doc.get("workflow_state") or "Draft") == "Draft":
		return  # drafts are worked freely; the history starts when the deal is first submitted for approval
	snap = snapshot(doc)
	old = json.loads(last.snapshot) if last and last.snapshot else None
	if old is not None and old.get("header") == snap["header"] and all(old.get(t) == snap[t] for t in TABLES):
		return
	changes = diff(old, snap) if old is not None else []
	if not event:
		state_change = old is not None and (old.get("header") or {}).get("workflow_state") != snap["header"].get("workflow_state")
		event = _("Submitted for approval") if old is None and snap["header"].get("workflow_state") == "Pending Approval" else \
			_("Created") if old is None and not method == "backfill" else (
			_("History starts") if old is None else (cstr(snap["header"].get("workflow_state")) if state_change else _("Edited")))
	n = (last.revision_no if last else 0) + 1
	rev = frappe.get_doc({
		"doctype": "RE Land Deal Revision", "deal": doc.name, "revision_no": n, "event": event, "revised_on": now_datetime(),
		"revised_by": frappe.session.user, "reason": reason if reason is not None else (doc.get("revision_reason") or ""),
		"change_count": len(changes), "summary": "\n".join(_text(c) for c in changes[:12]) + (f"\n… {len(changes) - 12} more" if len(changes) > 12 else "")
		if changes else (_("Deal created") if event == _("Created") else _("Deal as submitted for approval") if event == _("Submitted for approval")
						 else _("Snapshot of the deal as it stood")),
		"workflow_state": snap["header"].get("workflow_state"), "status": snap["header"].get("status"),
		"deal_area_display": snap["totals"].get("deal_area_display"), "net_due_amount": flt(snap["totals"].get("net_due_amount")),
		"owner_count": len(snap["lines"]), "changes": json.dumps(changes, default=str), "snapshot": json.dumps(snap, default=str),
	})
	rev.flags.ignore_permissions = True
	rev.insert()
	frappe.db.set_value("RE Land Deal", doc.name, {"revision_no": n, "revision_reason": ""}, update_modified=False)
	doc.revision_no, doc.revision_reason = n, ""


def backfill():
	"""Revision 1 ("History starts") for deals that have none yet — run on migrate."""
	if not frappe.db.exists("DocType", "RE Land Deal Revision"):
		return
	done = set(frappe.get_all("RE Land Deal Revision", pluck="deal", distinct=True))
	for name in frappe.get_all("RE Land Deal", pluck="name"):
		if name not in done:
			record(frappe.get_doc("RE Land Deal", name), method="backfill")


@frappe.whitelist(methods=["GET"])
def revisions(deal: str) -> list[dict]:
	frappe.get_doc("RE Land Deal", deal).check_permission("read")
	rows = frappe.get_all("RE Land Deal Revision", {"deal": deal},
						  ["name", "revision_no", "event", "revised_on", "revised_by", "reason", "change_count", "workflow_state", "status",
						   "deal_area_display", "net_due_amount", "owner_count", "changes"], order_by="revision_no desc")
	names = {u: frappe.utils.get_fullname(u) for u in {r.revised_by for r in rows if r.revised_by}}
	for r in rows:
		r.changes = json.loads(r.changes or "[]")
		r.revised_by_name = names.get(r.revised_by, r.revised_by)
		r.revised_on = cstr(r.revised_on)
	return rows


@frappe.whitelist(methods=["GET"])
def revision(name: str) -> dict:
	"""One revision's snapshot (deal terms, owner lines, schedule, costs) for the viewer."""
	r = frappe.get_doc("RE Land Deal Revision", name)
	frappe.get_doc("RE Land Deal", r.deal).check_permission("read")
	snap = json.loads(r.snapshot or "{}")
	header = [{"field": f, "label": _label(f), "value": v} for f, v in (snap.get("header") or {}).items() if v not in ("", None, 0)]
	return {"name": r.name, "deal": r.deal, "revision_no": r.revision_no, "event": r.event, "revised_on": cstr(r.revised_on),
			"revised_by": frappe.utils.get_fullname(r.revised_by), "reason": r.reason, "header": header, "totals": snap.get("totals") or {},
			"lines": snap.get("lines") or [], "schedule": snap.get("schedule") or [], "costs": snap.get("costs") or []}


@frappe.whitelist(methods=["GET"])
def compare(deal: str, a: int, b: int | None = None) -> list[dict]:
	"""What changed between revision a and revision b (default: the deal as it is now)."""
	doc = frappe.get_doc("RE Land Deal", deal)
	doc.check_permission("read")
	ra = frappe.db.get_value("RE Land Deal Revision", {"deal": deal, "revision_no": int(a)}, "snapshot")
	if not ra:
		frappe.throw(_("No revision {0}").format(a))
	rb = frappe.db.get_value("RE Land Deal Revision", {"deal": deal, "revision_no": int(b)}, "snapshot") if b else None
	return diff(json.loads(ra), json.loads(rb) if rb else snapshot(doc))


@frappe.whitelist(methods=["GET"])
def side_by_side(deal: str, a: int, b: int | None = None) -> dict:
	"""Two versions of a deal for the comparison view: revision a and revision b (or the deal as it is now)."""
	doc = frappe.get_doc("RE Land Deal", deal)
	doc.check_permission("read")

	def load(n):
		r = frappe.db.get_value("RE Land Deal Revision", {"deal": deal, "revision_no": int(n)}, ["snapshot", "event", "revised_on", "revised_by"], as_dict=True)
		if not r:
			frappe.throw(_("No revision {0}").format(n))
		return {"label": f"R{int(n)}", "event": r.event, "when": cstr(r.revised_on), "by": frappe.utils.get_fullname(r.revised_by), "snapshot": json.loads(r.snapshot)}

	left = load(a)
	right = load(b) if b else {"label": _("Now"), "event": _("Current"), "when": cstr(doc.modified), "by": frappe.utils.get_fullname(doc.modified_by),
							   "snapshot": snapshot(doc)}
	labels = {f: _label(f) for f in HEADER}
	cols = {t: {f: _child_label(t, f) for f in TABLES[t][1]} for t in TABLES}
	keys = {t: list(TABLES[t][0]) for t in TABLES}
	return {"a": left, "b": right, "labels": labels, "columns": cols, "keys": keys, "changes": diff(left["snapshot"], right["snapshot"])}


def add_line_serials():
	"""One-off: owner-line serials into snapshots taken before they were recorded (position + 1)."""
	for r in frappe.get_all("RE Land Deal Revision", ["name", "snapshot"]):
		snap = json.loads(r.snapshot or "{}")
		lines = snap.get("lines") or []
		if lines and any("ser" not in l for l in lines):
			for i, l in enumerate(lines):
				l.setdefault("ser", i + 1)
			frappe.db.set_value("RE Land Deal Revision", r.name, "snapshot", json.dumps(snap, default=str), update_modified=False)


def on_trash(doc, method=None):
	"""Deleting a deal (only possible while nothing is posted on it) takes its revision history with it — the history
	belongs to the deal and would otherwise block the delete. A deal with vouchers is refused with a clear reason."""
	posted = [dt for dt, f in (("Purchase Invoice", "re_land_deal"), ("Payment Entry", "re_land_deal"), ("Journal Entry", "re_land_deal"),
							   ("RE Land Payment", "deal"), ("RE Plot Adjustment", "deal"))
			  if frappe.db.exists(dt, {f: doc.name, "docstatus": ("!=", 2)})]
	if posted:
		frappe.throw(frappe._("{0} has {1} — cancel the deal (Actions → Cancel deal) instead of deleting it").format(doc.name, ", ".join(posted)),
					 title=frappe._("Deal has accounting"))
	frappe.db.delete("RE Land Deal Revision", {"deal": doc.name})
