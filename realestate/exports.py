"""Phase G — report centre for the React app: run any Real Estate / CRM script report with simple filters, preview it,
and download it as Excel (.xlsx) or PDF (on the project letterhead). Permissions are the report's own roles
(frappe.desk.query_report.run checks them), so each role only gets the reports it may open in the desk."""

import json

import frappe
from frappe import _
from frappe.utils import add_months, cstr, flt, fmt_money, formatdate, nowdate

# report -> (group, filters it accepts). Dates default to the last 12 months.
REPORTS = {
	"Collection Summary": ("Sales & Collections", []),
	"Installment Dues": ("Sales & Collections", []),
	"Plot Inventory": ("Sales & Collections", []),
	"Recovery Promised vs Received": ("Sales & Collections", []),
	"Sales by Block": ("Sales & Collections", ["from_date", "to_date"]),
	"Receivables Aging": ("Sales & Collections", ["block"]),
	"Commission Report": ("Sales & Collections", []),
	"Society Bill Status": ("Society", []),
	"Society Defaulters": ("Society", ["block", "min_months"]),
	"Society Dues by Charge Head": ("Society", ["block"]),
	"Society Income vs Expense": ("Society", ["from_date", "to_date"]),
	"Maintenance Tasks": ("Society", ["from_date", "to_date", "group_by"]),
	"Development Budget vs Actual": ("Development & Costs", ["from_date", "to_date"]),
	"Development Cost and Profitability": ("Development & Costs", []),
	"Land Purchase Status": ("Land", ["from_date", "to_date", "land_for", "owners_type", "deal_status", "balance_only", "matured_unpaid"]),
	"Land Owner Ledger": ("Land", ["land_owner", "from_date", "to_date"]),
	"Land Payables Aging": ("Land", ["land_for"]),
	"Seller Payments Due": ("Land", ["window"]),
	"Seller Payment Schedule": ("Land", ["from_date", "to_date", "land_for", "deal_status"]),
	"Payments by Seller": ("Land", ["from_date", "to_date"]),
	"Land Owners Trial Balance": ("Land", ["from_date", "to_date"]),
	"Plots Adjusted Against Land": ("Land", ["block"]),
	"Land Cost Cash vs Plots": ("Land", ["from_date", "to_date", "land_for"]),
	"Land Acquisition by Stage": ("Land", []),
	"Land Cost per Kanal": ("Land", []),
	"Transfer Cost Summary": ("Land", ["from_date", "to_date"]),
	"Pending Registry and Mutation": ("Land", []),
	"Litigation Register": ("Land", ["open_only"]),
	"Land Title Register": ("Land", ["block", "not_clear_only"]),
	"Lead Conversion": ("CRM", []),
	"Leads by Source": ("CRM", []),
	"Agent Activity": ("CRM", []),
	"Agent Response Time": ("CRM", []),
	"Missed Follow-ups": ("CRM", []),
}
MAX_PREVIEW = 300
DESCRIPTIONS = {
	"Collection Summary": "Money received by month and mode, against what was due",
	"Installment Dues": "Every installment due — paid, partly paid or overdue — by booking",
	"Plot Inventory": "All plots with block, size, status, price and owner",
	"Recovery Promised vs Received": "Promise-to-pay calls and what actually came in",
	"Sales by Block": "Bookings, value and collections for each block",
	"Receivables Aging": "Overdue installments bucketed by days late",
	"Commission Report": "Agent and dealer commissions — accrued, payable and paid",
	"Society Bill Status": "Monthly society bills — billed, paid and outstanding",
	"Society Defaulters": "Owners behind on society bills for N months or more",
	"Society Dues by Charge Head": "Outstanding society dues split by charge head",
	"Society Income vs Expense": "Society income against running costs by month",
	"Maintenance Tasks": "Maintenance and complaint tasks by type, block, assignee or source",
	"Development Budget vs Actual": "Each development head — budget, spent, committed and payable",
	"Development Cost and Profitability": "Development cost against plot sales — margin by head",
	"Land Purchase Status": "The deal sheet: each deal's owner lines, deal subtotals and grand totals (client layout)",
	"Land Owner Ledger": "One owner's statement from Creditors - Land Owners, or every owner summarised",
	"Land Payables Aging": "What is owed to sellers by days past the mature / extended date",
	"Seller Payments Due": "Seller payments overdue or due this week, month or quarter",
	"Seller Payment Schedule": "Every seller's schedule with paid, pending, status and days late",
	"Payments by Seller": "Payments, tax withheld, bank vs cash and refunds per land owner",
	"Land Owners Trial Balance": "Opening, invoiced, paid, adjusted and closing per owner, checked against the account",
	"Plots Adjusted Against Land": "Plots given to land owners instead of cash, with values and bookings",
	"Land Cost Cash vs Plots": "Per deal: land cost settled in cash, settled with plots and still payable",
	"Land Acquisition by Stage": "Khasras and Kanal at each acquisition stage against the target",
	"Land Cost per Kanal": "Cost per Kanal and per marla by khasra",
	"Transfer Cost Summary": "Stamp duty, registration, mutation, CVT, 236K and fees per deal (estimated from the rate table)",
	"Pending Registry and Mutation": "Owners not yet registered, with the registry deadline and readiness",
	"Litigation Register": "Court cases over khasras with the area affected and the next hearing",
	"Land Title Register": "Every plot with the mauza, square, killa and khasra it stands on, the deal, land cost and title status",
	"Lead Conversion": "Leads through the pipeline to deals and bookings",
	"Leads by Source": "Where leads come from and how they convert",
	"Agent Activity": "Calls, visits, chats and bookings per agent",
	"Agent Response Time": "How fast agents answer WhatsApp conversations",
	"Missed Follow-ups": "Follow-ups that passed their due date without action",
}


def _filters(report, raw):
	given = json.loads(raw) if isinstance(raw, str) else (raw or {})
	accepted = REPORTS[report][1]
	f = {k: v for k, v in given.items() if k in accepted and v not in (None, "")}
	if "from_date" in accepted and REPORTS[report][0] != "Land":  # land deals go back years: no default start date
		f.setdefault("from_date", add_months(nowdate(), -12))
	if "from_date" in accepted:
		f.setdefault("to_date", nowdate())
	if "window" in accepted:
		f.setdefault("window", "Month")
	for flag in ("balance_only", "matured_unpaid", "open_only", "not_clear_only"):
		if flag in f:
			f[flag] = 1 if str(f[flag]).lower() in ("1", "true", "yes", "on") else 0
	if "min_months" in accepted:
		f.setdefault("min_months", 1)
	if "group_by" in accepted:
		f.setdefault("group_by", "Type")
	return f


def _run(report, filters):
	from frappe.desk.query_report import run

	from realestate import scope

	if scope.agent():  # scheme-wide reports are for managers; agents see their own business on the dashboard
		frappe.throw(_("Reports cover the whole scheme and are for managers."), frappe.PermissionError)
	if report not in REPORTS:
		frappe.throw(_("Unknown report {0}").format(report))
	result = run(report, filters=filters, ignore_prepared_report=True)
	frappe.local.re_report_extras = {"chart": result.get("chart"), "summary": result.get("report_summary"), "message": result.get("message")}
	columns = []
	for c in result.get("columns") or []:
		if isinstance(c, str):  # "Label:Type/Options:Width"
			label, _sep, rest = c.partition(":")
			c = {"label": label, "fieldname": frappe.scrub(label), "fieldtype": (rest.split(":")[0].split("/")[0] or "Data")}
		columns.append({"label": c.get("label"), "fieldname": c.get("fieldname"), "fieldtype": c.get("fieldtype") or "Data"})
	rows = []
	for r in result.get("result") or []:
		if isinstance(r, (list, tuple)):
			r = {columns[i]["fieldname"]: v for i, v in enumerate(r) if i < len(columns)}
		if isinstance(r, dict):
			rows.append(r)
	return columns, rows


@frappe.whitelist(methods=["GET"])
def catalogue() -> list[dict]:
	"""Reports this user may open, grouped, with the filters each accepts."""
	from realestate import scope

	if scope.agent():
		return []
	out = []
	for name, (group, accepted) in REPORTS.items():
		if not frappe.db.exists("Report", name):
			continue
		if not frappe.get_doc("Report", name).is_permitted():
			continue
		out.append({"name": name, "group": group, "filters": accepted, "description": DESCRIPTIONS.get(name, "")})
	return out


@frappe.whitelist(methods=["GET"])
def preview(report: str, filters: str | None = None) -> dict:
	f = _filters(report, filters)
	columns, rows = _run(report, f)
	extras = getattr(frappe.local, "re_report_extras", {}) or {}
	summary = [{"label": cstr(x.get("label")), "value": x.get("value"), "datatype": x.get("datatype"), "indicator": x.get("indicator")}
			   for x in (extras.get("summary") or []) if isinstance(x, dict)]
	return {"columns": columns, "rows": rows[:MAX_PREVIEW], "total": len(rows), "filters": f, "summary": summary,
			"chart": extras.get("chart"), "message": cstr(extras.get("message") or "") or None,
			"blocks": frappe.get_all("RE Block", pluck="name", order_by="name") if "block" in REPORTS[report][1] else [],
			"owners": frappe.get_all("RE Land Owner", fields=["name as value", "display_name as label"], order_by="display_name", limit=0)
			if "land_owner" in REPORTS[report][1] else []}


def _cell(value, fieldtype, for_pdf=False):
	if value is None:
		return ""
	if fieldtype == "Currency":
		return fmt_money(flt(value), precision=0, currency="PKR") if for_pdf else flt(value)
	if fieldtype in ("Float", "Percent"):
		return flt(value, 2)
	if fieldtype == "Int":
		return int(flt(value))
	if fieldtype == "Date" and for_pdf:
		return formatdate(value)
	return cstr(value) if for_pdf or not isinstance(value, (int, float)) else value


@frappe.whitelist(methods=["GET"])
def download(report: str, file_format: str = "xlsx", filters: str | None = None):
	"""Stream the whole report (not just the preview) as .xlsx or .pdf."""
	f = _filters(report, filters)
	columns, rows = _run(report, f)
	stamp = nowdate()
	if file_format == "xlsx":
		from frappe.utils.xlsxutils import make_xlsx

		data = [[c["label"] for c in columns]] + [[_cell(r.get(c["fieldname"]), c["fieldtype"]) for c in columns] for r in rows]
		frappe.local.response.filecontent = make_xlsx(data, report[:31]).getvalue()
		frappe.local.response.filename = f"{report} {stamp}.xlsx"
	elif file_format == "pdf" and report in CUSTOM_PDF:
		CUSTOM_PDF[report](report, f, columns, rows, stamp)
	elif file_format == "pdf":
		from frappe.utils.pdf import get_pdf

		letter_head = frappe.render_template(frappe.db.get_value("Letter Head", "Zarmeen Gardens", "content") or "", {"doc": frappe._dict()})
		html = frappe.render_template("realestate/templates/docs/report_export.html", {
			"title": report, "letter_head": letter_head, "columns": columns, "filters": f, "generated": frappe.utils.now_datetime(),
			"rows": [[_cell(r.get(c["fieldname"]), c["fieldtype"], True) for c in columns] for r in rows],
			"numeric": [c["fieldtype"] in ("Currency", "Float", "Int", "Percent") for c in columns],
			"nowrap": [c["fieldtype"] in ("Currency", "Float", "Int", "Percent", "Date", "Link", "Datetime") for c in columns],
			"user": frappe.utils.get_fullname(frappe.session.user),
		})
		frappe.local.response.filecontent = get_pdf(html, {"orientation": "Landscape" if len(columns) > 6 else "Portrait"})
		frappe.local.response.filename = f"{report} {stamp}.pdf"
	else:
		frappe.throw(_("Format must be xlsx or pdf"))
	frappe.local.response.type = "download"


def _land_purchase_status_pdf(report, f, columns, rows, stamp):
	"""The client's Land Purchase Status layout: logo and company, title, date range, report no, user, print date,
	page x of y; legal size, landscape; a section per deal with its owner lines, subtotals and the grand total."""
	from frappe.utils.pdf import get_pdf

	company = frappe.db.get_single_value("RE Settings", "company") or frappe.db.get_single_value("Global Defaults", "default_company")
	logo = frappe.db.get_value("Company", company, "company_logo") or frappe.db.get_single_value("Website Settings", "app_logo")
	html = frappe.render_template("realestate/templates/docs/land_purchase_status.html", {
		"company": company, "logo": frappe.utils.get_url(logo) if logo else None, "filters": f, "rows": rows,
		"report_no": f"LPS-{frappe.utils.now_datetime().strftime('%Y%m%d-%H%M')}", "user": frappe.session.user,
		"printed": frappe.utils.now_datetime(), "fmt": lambda v: fmt_money(flt(v), precision=0) if v not in (None, "") else "",
		"num": lambda v: (f"{flt(v):,.2f}".rstrip("0").rstrip(".") if flt(v) else "") if v not in (None, "") else "",
	})
	frappe.local.response.filecontent = get_pdf(html, {"page-size": "Legal", "orientation": "Landscape", "margin-top": "34mm", "margin-bottom": "14mm",
													   "margin-left": "8mm", "margin-right": "8mm"})
	frappe.local.response.filename = f"{report} {stamp}.pdf"


CUSTOM_PDF = {"Land Purchase Status": _land_purchase_status_pdf}
