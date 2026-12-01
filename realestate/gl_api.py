"""General Ledger filter choices for the React report (a realestate copy of micromax.api.gl_filter_options — the micromax
app is not installed on this site). Limited to what the company actually has in its ledger."""

import frappe


@frappe.whitelist()
def gl_filter_options(company: str, party_type: str | None = None, txt: str | None = None, voucher_types: int = 0) -> dict:
	"""Parties of `party_type` the company has posted against, its voucher numbers matching `txt`, and (voucher_types=1)
	the voucher types in its ledger — so the filter panel is filled before the ledger is generated."""
	frappe.has_permission("GL Entry", "read", throw=True)
	out = {"parties": [], "vouchers": [], "voucher_types": []}
	if party_type:
		out["parties"] = frappe.db.sql_list(
			"""select distinct party from `tabGL Entry` where company = %s and party_type = %s and is_cancelled = 0
			and ifnull(party, '') != '' order by party""", (company, party_type))
	if txt is not None:
		out["vouchers"] = frappe.db.sql(
			"""select voucher_no, max(voucher_type) voucher_type from `tabGL Entry` where company = %s and is_cancelled = 0
			and voucher_no like %s group by voucher_no order by max(posting_date) desc limit 20""",
			(company, f"%{txt}%"), as_dict=True)
	if frappe.utils.cint(voucher_types):
		out["voucher_types"] = frappe.db.sql_list(
			"""select distinct voucher_type from `tabGL Entry` where company = %s and is_cancelled = 0 order by voucher_type""", company)
	return out
