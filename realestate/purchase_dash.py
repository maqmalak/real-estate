"""Purchase dashboards split into Land and Store for the real-estate site (/analytics/purchase, /analytics/procurement).

Wraps mm_core.dashboards (shared with other sites, left unchanged): the same KPIs, charts and insights, with every
document query limited to
  land  = invoices / payments / journals linked to a land deal (custom field `re_land_deal`: seller invoices,
          transfer costs, seller payments);
  store = everything else (material, contractors, utilities …), including all purchase orders, receipts and
          material requests (land deals never raise those).
"""

import frappe
from frappe import _
from frappe.utils import cint, flt, getdate

from mm_core import dashboards as D

KINDS = ("land", "store")
# documents with no land-deal link: land purchases never use them
NON_LAND = {"Purchase Order", "Purchase Receipt", "Material Request", "Supplier Quotation", "Request for Quotation"}


class _KindCtx(D._Ctx):
	def __init__(self, f, t, company, dims, kind):
		super().__init__(f, t, company, dims)
		self.kind = kind

	def co(self, alias: str = "") -> str:
		# always leave the marker, so _dim_cond can add the land / store condition even with no other filter set
		cond = f" and {alias + '.' if alias else ''}company = %(co)s" if self.company else ""
		return cond + f" /*mmdim:{alias}*/"

	def sql(self, q: str, extra: dict | None = None):
		if "/*mmdim:" in q:
			q = self._apply_dims(q)
		return frappe.db.sql(q, {**self.p, **(extra or {})}, as_dict=True)

	def _dim_cond(self, alias, doctype, tables=None):
		base = super()._dim_cond(alias, doctype, tables) if self.dims else ""
		if not doctype:
			return base
		a = f"{alias}."
		cond = ""
		if "re_land_deal" in set(frappe.db.get_table_columns(doctype)):
			cond = f"ifnull({a}re_land_deal, '') {'!=' if self.kind == 'land' else '='} ''"
		elif doctype in NON_LAND and self.kind == "land":
			cond = "1 = 0"
		return base + (f" and {cond}" if cond else "")


@frappe.whitelist()
def get_dashboard(kind: str, module: str, from_date: str, to_date: str, company: str | None = None, refresh: int | None = None,
				  tolerance: float | None = None, cost_center: str | None = None, supplier: str | None = None, item: str | None = None,
				  item_group: str | None = None, **_ignored) -> dict:
	if kind not in KINDS:
		return D.get_dashboard(module, from_date, to_date, company=company, refresh=refresh, tolerance=tolerance,
							   cost_center=cost_center, supplier=supplier, item=item, item_group=item_group)
	if module not in ("purchase", "procurement"):
		frappe.throw(_("Land / store split is only for the purchase dashboards"))
	D._check_module(module)
	fn = D.MODULES[module][1]
	f, t = getdate(from_date), getdate(to_date)
	if f > t:
		frappe.throw(_("From date must be before To date"))
	tol = flt(tolerance) if tolerance not in (None, "") else 5.0
	dims = D._dims(cost_center=cost_center, supplier=supplier, item=item, item_group=item_group)
	dims = {k: v for k, v in dims.items() if k in D.MODULE_FILTERS.get(module, ())}
	key = f"re-purchase-dashboard:{kind}:{module}:{f}:{t}:{company or ''}:{tol}:{D._dims_key(dims)}"
	if not cint(refresh):
		cached = frappe.cache.get_value(key)
		if cached:
			return cached
	ctx = _KindCtx(f, t, company or None, dims, kind)
	ctx.tolerance = tol
	kpis, widgets = getattr(D, fn)(ctx)
	try:
		insights = D._insights(module, {k["key"]: k for k in kpis}, {w["id"]: w for w in widgets})
	except Exception:
		frappe.log_error(title=f"Dashboard insights failed: {module} ({kind})")
		insights = []
	out = {"period": {"from": str(f), "to": str(t), "months": [lbl for _k, lbl in ctx.months]}, "kpis": kpis, "widgets": widgets,
		   "insights": insights, "generated_at": str(frappe.utils.now_datetime()),
		   "filters": {"applied": dims, "used": sorted(ctx.dims_used)}, "kind": kind}
	frappe.cache.set_value(key, out, expires_in_sec=D.CACHE_SECONDS)
	return out
