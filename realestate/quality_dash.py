"""QA/QC dashboard for a housing scheme (/analytics/quality): construction-material tests at receipt, site-works tests
(concrete cubes, compaction, asphalt cores, hydro / leakage tests) by block, suppliers, non-conformances, goal reviews
and CAPA. Same payload shape as mm_core.dashboards.get_dashboard, built with its helpers; mm_core is left unchanged
(its own quality dashboard is written for a spinning mill: fibre, yarn U%, CSP)."""

from collections import Counter, defaultdict

import frappe
from frappe import _
from frappe.utils import cint, flt, getdate

from mm_core import dashboards as D

AVG3 = D.AVG3
STAGE = {"Incoming": "Material at receipt", "In Process": "Site works", "Outgoing": "Handover"}
CUBE = "Cube strength 28-day (MPa)"
COMPACTION = "Field dry density (% of MDD)"


def _block(remarks):
	r = remarks or ""
	return r.split("Site:", 1)[1].strip() if "Site:" in r else _("Not set")


def _short(tpl):
	return (tpl or _("No template")).split(" — ")[0]


def build(ctx):
	qis = ctx.sql(f"""select q.name, q.report_date d, q.inspection_type itype, q.quality_inspection_template tpl, q.status, q.item_code, q.item_name,
			q.reference_type rtype, q.reference_name ref, q.remarks, pr.supplier
		from `tabQuality Inspection` q left join `tabPurchase Receipt` pr on q.reference_type = 'Purchase Receipt' and pr.name = q.reference_name
		where q.docstatus = 1 and q.report_date between %(f)s and %(t)s {ctx.co('q')}""")
	params = ctx.sql(f"""select r.specification spec, q.inspection_type itype, date_format(q.report_date, '%%Y-%%m') m,
			count(*) n, sum(r.status = 'Rejected') bad, avg({AVG3}) av
		from `tabQuality Inspection Reading` r join `tabQuality Inspection` q on q.name = r.parent
		where q.docstatus = 1 and q.report_date between %(f)s and %(t)s {ctx.co('q')} group by r.specification, q.inspection_type, m""")
	ncs = ctx.sql("select name, subject, `procedure`, status, creation from `tabNon Conformance` where date(creation) <= %(t)s")
	reviews = ctx.sql("select name, goal, date, status from `tabQuality Review` where date between %(f)s and %(t)s")
	actions = ctx.sql("select name, goal, date, status, corrective_preventive cp from `tabQuality Action` where date between %(f)s and %(t)s")
	ctx.qa = {"qis": qis, "ncs": ncs, "reviews": reviews, "actions": actions}

	pct = lambda a, b: round(a / b * 100, 1) if b else 0  # noqa: E731
	months = {k: {"n": 0, "ok": 0, "site": 0, "site_ok": 0} for k, _l in ctx.months}
	by_mat, by_block, by_sup, by_stage = {}, {}, {}, Counter()
	for q in qis:
		acc = q.status == "Accepted"
		mb = months.get(str(q.d)[:7])
		if mb:
			mb["n"] += 1
			mb["ok"] += acc
			if q.itype == "In Process":
				mb["site"] += 1
				mb["site_ok"] += acc
		by_stage[STAGE.get(q.itype, q.itype)] += 1
		if q.itype == "Incoming":
			m = by_mat.setdefault(q.item_name or q.item_code, [0, 0])
			m[0] += 1
			m[1] += not acc
			if q.supplier:
				s = by_sup.setdefault(q.supplier, [0, 0])
				s[0] += 1
				s[1] += not acc
		elif q.itype == "In Process":
			b = by_block.setdefault(_block(q.remarks), {"block": _block(q.remarks), "passed": 0, "failed": 0})
			b["passed" if acc else "failed"] += 1

	site_tests = Counter()
	site_fail = Counter()
	for q in qis:
		if q.itype == "In Process":
			site_tests[_short(q.tpl)] += 1
			site_fail[_short(q.tpl)] += q.status != "Accepted"

	spec_fail = Counter()
	trend = defaultdict(dict)
	for r in params:
		spec_fail[r.spec] += int(flt(r.bad))
		if r.spec in (CUBE, COMPACTION) and r.av is not None:
			trend[r.m][r.spec] = round(flt(r.av), 1)

	def spec_avg(spec):
		vals = [(flt(r.av), flt(r.n)) for r in params if r.spec == spec and r.av is not None]
		w = sum(n for _v, n in vals)
		return round(sum(v * n for v, n in vals) / w, 1) if w else 0

	monthly = []
	for k, lbl in ctx.months:
		mb, tr = months[k], trend.get(k, {})
		# months with no tests stay empty (None), so lines don't drop to 0 for months still to come
		monthly.append({"month": lbl, "n": mb["n"], "acc": pct(mb["ok"], mb["n"]) if mb["n"] else None,
						"site_acc": pct(mb["site_ok"], mb["site"]) if mb["site"] else None,
						"cube": tr.get(CUBE), "compaction": tr.get(COMPACTION)})

	n = len(qis)
	ok = sum(1 for q in qis if q.status == "Accepted")
	inc = [q for q in qis if q.itype == "Incoming"]
	site = [q for q in qis if q.itype == "In Process"]
	open_nc = [c for c in ncs if c.status == "Open"]
	rv_pass = sum(1 for r in reviews if r.status == "Passed")
	open_act = [a for a in actions if a.status == "Open"]
	goal_score = {}
	for r in reviews:
		g = goal_score.setdefault(r.goal, {"goal": r.goal, "passed": 0, "failed": 0})
		g["passed" if r.status == "Passed" else "failed"] += 1

	kpis = [
		D._kpi("inspections", _("Tests done"), n, "number", monthly=[r["n"] for r in monthly],
			   hint=_("{0} at receipt · {1} on site").format(len(inc), len(site))),
		D._kpi("acceptance", _("Pass rate"), pct(ok, n), "percent", monthly=[r["acc"] or 0 for r in monthly], hint=_("Passed ÷ tested")),
		D._kpi("rejected", _("Failed tests"), n - ok, "number", monthly=[r["n"] - round(r["n"] * (r["acc"] or 0) / 100) for r in monthly], invert=True),
		D._kpi("incoming", _("Material accepted at receipt"), pct(sum(1 for q in inc if q.status == "Accepted"), len(inc)), "percent",
			   hint=_("{0} lots of cement, steel, bricks, sand …").format(len(inc))),
		D._kpi("site_pass", _("Site tests passed"), pct(sum(1 for q in site if q.status == "Accepted"), len(site)), "percent",
			   monthly=[r["site_acc"] or 0 for r in monthly], hint=_("{0} cube, compaction, core and line tests").format(len(site))),
		D._kpi("cube", _("Average cube strength"), spec_avg(CUBE), "number", monthly=[r["cube"] or 0 for r in monthly], hint=_("MPa at 28 days · minimum 21")),
		D._kpi("compaction", _("Average compaction"), spec_avg(COMPACTION), "number", monthly=[r["compaction"] or 0 for r in monthly],
			   hint=_("% of maximum dry density · minimum 95")),
		D._kpi("open_nc", _("Open non-conformances"), len(open_nc), "number", invert=True,
			   hint=_("{0} raised, {1} resolved").format(len(ncs), sum(1 for c in ncs if c.status == "Resolved"))),
		D._kpi("goals", _("Goal reviews passed"), pct(rv_pass, len(reviews)), "percent", hint=_("{0} of {1} monthly reviews").format(rv_pass, len(reviews))),
		D._kpi("open_actions", _("Open CAPA actions"), len(open_act), "number", invert=True, hint=_("{0} actions in the period").format(len(actions))),
	]
	colour = lambda r: "hsl(351 95% 59%)" if r > 10 else "hsl(35 92% 50%)" if r > 4 else "hsl(160 84% 39%)"  # noqa: E731
	widgets = [
		D._w("volume", _("Tests & pass rate"), "combo", [{k: r[k] for k in ("month", "n", "acc")} for r in monthly], _("Tests per month with pass %"),
			 span=2, dualAxis=True, series=[{"key": "n", "label": _("Tests"), "color": "hsl(199 89% 48%)"},
											{"key": "acc", "label": _("Passed %"), "type": "line", "axis": "right", "color": "hsl(160 84% 39%)"}]),
		D._w("stages", _("Where tests are done"), "donut", [{"label": k, "value": v} for k, v in by_stage.most_common()]),
		D._w("materials", _("Rejection rate by material"), "bar",
			 [{"material": k, "rate": pct(v[1], v[0]), "color": colour(pct(v[1], v[0]))} for k, v in sorted(by_mat.items(), key=lambda x: -pct(x[1][1], x[1][0]))],
			 _("% of lots rejected at receipt"), xKey="material", percent=True, colorKey="color", angledLabels=True, span=2,
			 series=[{"key": "rate", "label": _("Rejected %")}]),
		D._w("params", _("Tests failing most"), "barlist", [{"label": k, "value": v} for k, v in spec_fail.most_common(8) if v], _("Out-of-limit readings")),
		D._w("strength", _("Concrete strength & compaction"), "combo", [{k: r[k] for k in ("month", "cube", "compaction")} for r in monthly],
			 _("Monthly averages: cube strength MPa (bars) and compaction % of MDD (line, right)"), span=2, dualAxis=True,
			 series=[{"key": "cube", "label": _("Cube strength (MPa)"), "color": "hsl(215 16% 65%)"},
					 {"key": "compaction", "label": _("Compaction (% MDD)"), "type": "line", "axis": "right", "color": "hsl(35 92% 50%)"}]),
		D._w("site_types", _("Site tests by type"), "barlist",
			 [{"label": k, "value": v} for k, v in site_tests.most_common()], _("Concrete, roads and services")),
		D._w("blocks", _("Site tests by block"), "bar", sorted(by_block.values(), key=lambda b: b["block"]), _("Passed vs failed per block"),
			 xKey="block", stacked=True, span=2,
			 series=[{"key": "passed", "label": _("Passed"), "color": "hsl(160 84% 39%)"}, {"key": "failed", "label": _("Failed"), "color": "hsl(351 95% 59%)"}])
		if len(by_block) > 1 else
		D._w("blocks", _("Site tests: passed vs failed"), "bar",
			 [{"test": k, "passed": v - site_fail[k], "failed": site_fail[k]} for k, v in site_tests.most_common()],
			 _("By type of test ({0})").format(next(iter(by_block), _("all areas"))), xKey="test", stacked=True, angledLabels=True, span=2,
			 series=[{"key": "passed", "label": _("Passed"), "color": "hsl(160 84% 39%)"}, {"key": "failed", "label": _("Failed"), "color": "hsl(351 95% 59%)"}]),
		D._w("suppliers", _("Suppliers by rejection rate"), "barlist",
			 [{"label": k, "value": pct(v[1], v[0])} for k, v in sorted(by_sup.items(), key=lambda x: -pct(x[1][1], x[1][0])) if v[0] >= 3][:8],
			 _("% of their lots rejected (3+ lots tested)"), percent=True),
		D._w("goals", _("Quality goal scorecard"), "bar", sorted(goal_score.values(), key=lambda x: -x["failed"]), _("Monthly reviews passed vs failed"),
			 xKey="goal", stacked=True, angledLabels=True, span=2,
			 series=[{"key": "passed", "label": _("Passed"), "color": "hsl(160 84% 39%)"}, {"key": "failed", "label": _("Failed"), "color": "hsl(351 95% 59%)"}]),
		D._w("nc_status", _("Non-conformance status"), "pie", [{"label": k, "value": v, "color": {"Open": "hsl(351 95% 59%)", "Resolved": "hsl(160 84% 39%)"}.get(k)}
																for k, v in Counter(c.status for c in ncs).most_common()]),
		D._w("nc_open", _("Open non-conformances"), "table",
			 [{"_nc": "Non Conformance", "nc": c.name, "subject": c.subject, "procedure": c.procedure, "raised": str(c.creation)[:10]} for c in open_nc],
			 _("{0} awaiting corrective action").format(len(open_nc)), span=3, xKey="",
			 columns=[{"key": "nc", "label": _("Non conformance"), "doctype_key": "_nc"}, {"key": "subject", "label": _("Subject")},
					  {"key": "procedure", "label": _("Procedure")}, {"key": "raised", "label": _("Raised")}]),
	]

	insights = []
	if inc:
		rate = pct(sum(1 for q in inc if q.status == "Accepted"), len(inc))
		insights.append({"level": "positive" if rate >= 95 else "warning", "title": _("Material acceptance"),
						 "text": _("{0}% of material lots passed at receipt (goal 95%).").format(rate), "metric": f"{rate}%", "module": "quality"})
	worst = max(((k, pct(v[1], v[0])) for k, v in by_sup.items() if v[0] >= 3), key=lambda x: x[1], default=None)
	if worst and worst[1] > 5:
		insights.append({"level": "warning", "title": _("Supplier to watch"), "text": _("{0}: {1}% of lots rejected.").format(worst[0], worst[1]),
						 "metric": f"{worst[1]}%", "module": "quality"})
	cube = spec_avg(CUBE)
	if cube:
		insights.append({"level": "positive" if cube >= 23 else "warning", "title": _("Concrete strength"),
						 "text": _("Cube tests average {0} MPa at 28 days (minimum 21).").format(cube), "metric": f"{cube} MPa", "module": "quality"})
	if open_nc:
		insights.append({"level": "critical" if len(open_nc) > 5 else "warning", "title": _("Open non-conformances"),
						 "text": (_("1 failed test still needs corrective action.") if len(open_nc) == 1
								  else _("{0} failed tests still need corrective action.").format(len(open_nc))), "metric": len(open_nc), "module": "quality"})
	bad_block = max(by_block.values(), key=lambda b: pct(b["failed"], b["passed"] + b["failed"]), default=None)
	if bad_block and bad_block["failed"]:
		insights.append({"level": "info", "title": _("Block with most failures"),
						 "text": _("{0}: {1} of {2} site tests failed.").format(bad_block["block"], bad_block["failed"], bad_block["passed"] + bad_block["failed"]),
						 "metric": None, "module": "quality"})
	return kpis, widgets, insights


@frappe.whitelist()
def get_dashboard(from_date: str, to_date: str, company: str | None = None, refresh: int | None = None, item: str | None = None, **_ignored) -> dict:
	frappe.has_permission("Quality Inspection", "read", throw=True)
	f, t = getdate(from_date), getdate(to_date)
	if f > t:
		frappe.throw(_("From date must be before To date"))
	dims = D._dims(item=item)
	key = f"re-quality-dashboard:{f}:{t}:{company or ''}:{D._dims_key(dims)}"
	if not cint(refresh):
		cached = frappe.cache.get_value(key)
		if cached:
			return cached
	ctx = D._Ctx(f, t, company or None, dims)
	kpis, widgets, insights = build(ctx)
	out = {"period": {"from": str(f), "to": str(t), "months": [lbl for _k, lbl in ctx.months]}, "kpis": kpis, "widgets": widgets,
		   "insights": insights, "generated_at": str(frappe.utils.now_datetime()), "filters": {"applied": dims, "used": sorted(ctx.dims_used)}}
	frappe.cache.set_value(key, out, expires_in_sec=D.CACHE_SECONDS)
	return out
