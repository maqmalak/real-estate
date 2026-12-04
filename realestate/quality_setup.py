"""QA/QC for a housing scheme: construction-material tests on receipt, site-works tests on material issued to the
blocks, quality procedures and goals — and a demo generator for the Zarmeen Gardens data.

    bench --site <site> execute realestate.quality_setup.setup        # masters only (templates, procedures, goals) + access
    bench --site <site> execute realestate.quality_setup.grant_access # only the role permissions
    bench --site <site> execute realestate.quality_setup.demo         # + inspections, NCs, reviews, CAPA (demo sites)

Both are idempotent: masters are created once, and a receipt / issue that already has an inspection is skipped.
"""

import random

import frappe
from frappe.utils import add_days, getdate, nowdate

# --------------------------------------------------------------------------------------------- masters
# item -> (template, [(parameter, min, max, typical, spread)])  numeric readings; None = no limit on that side
MATERIAL_TESTS = {
	"CM-CEMENT": ("Cement (OPC) — receipt test", [
		("Initial setting time (min)", 45, None, 120, 30), ("Final setting time (min)", None, 600, 300, 60),
		("Compressive strength 28-day (MPa)", 42.5, None, 47, 3), ("Fineness (m²/kg)", 225, None, 320, 35)]),
	"CM-STEEL": ("Steel bars Grade 60 — mill test", [
		("Yield strength (MPa)", 420, None, 470, 25), ("Tensile strength (MPa)", 620, None, 680, 30),
		("Elongation (%)", 9, None, 14, 2.5), ("Weight deviation (%)", -6, 6, 0, 3)]),
	"CM-BRICKS": ("Bricks A class — sample test", [
		("Compressive strength (psi)", 1500, None, 2000, 280), ("Water absorption (%)", None, 20, 15, 3),
		("Size deviation (mm)", None, 3, 1.5, 1)]),
	"CM-SAND": ("Sand — sieve & silt test", [("Silt content (%)", None, 5, 3, 1.4), ("Fineness modulus", 2.3, 3.1, 2.7, 0.25)]),
	"CM-CRUSH": ("Crush / aggregate — lab test", [
		("Aggregate impact value (%)", None, 30, 22, 4), ("Flakiness index (%)", None, 25, 17, 5), ("Los Angeles abrasion (%)", None, 40, 28, 6)]),
	"CM-BITUMEN": ("Bitumen 60/70 — lab test", [("Penetration at 25°C (0.1 mm)", 60, 70, 65, 3), ("Softening point (°C)", 46, 56, 50, 3)]),
	"CM-PVC-PIPE": ("PVC pipe — pressure test", [("Hydrostatic test pressure (bar)", 6, None, 9, 1.5), ("Wall thickness (mm)", 3.2, None, 3.6, 0.25)]),
	"CM-RCC-PIPE": ("RCC pipe — load test", [("Three-edge bearing load (kN/m)", 50, None, 62, 7), ("Water absorption (%)", None, 6, 4, 1.2)]),
	"CM-CABLE": ("Aluminium cable — electrical test", [("Conductor resistance (Ω/km)", None, 0.641, 0.6, 0.025), ("Insulation resistance (MΩ)", 100, None, 400, 150)]),
	"CM-LED": ("LED street light — photometric test", [("Luminous flux (lm)", 7200, None, 7800, 400), ("Power factor", 0.95, None, 0.97, 0.015)]),
	"CM-PAVER": ("Paver tiles — strength test", [("Compressive strength (MPa)", 30, None, 36, 4), ("Water absorption (%)", None, 6, 4, 1.3)]),
	"PL-SAPLING": ("Saplings — nursery check", [("Height (ft)", 4, None, 5.5, 1), ("Survival after 30 days (%)", 85, None, 93, 5)]),
}
# material issued to site -> site-works test on that work (In Process, referenced to the Stock Entry)
SITE_TESTS = {
	"CM-CEMENT": ("Concrete cube test (28-day)", [("Cube strength 28-day (MPa)", 21, None, 25, 2.8), ("Slump (mm)", 75, 100, 88, 8)]),
	"CM-CRUSH": ("Sub-base compaction test", [("Field dry density (% of MDD)", 95, None, 97.5, 1.6), ("Layer thickness (mm)", 150, None, 158, 7)]),
	"CM-SAND": ("Backfill compaction test", [("Field dry density (% of MDD)", 95, None, 97, 1.8)]),
	"CM-BITUMEN": ("Asphalt core test", [("Core thickness (mm)", 50, None, 55, 4), ("Core density (% of Marshall)", 97, None, 98.3, 1)]),
	"CM-PVC-PIPE": ("Water line hydro test", [("Test pressure held 2 h (bar)", 10, None, 11, 0.8)]),
	"CM-RCC-PIPE": ("Sewer line leakage test", [("Leakage (litre/km/day)", None, 500, 320, 110)]),
	"CM-CABLE": ("Electrical installation test", [("Earth resistance (Ω)", None, 5, 2.8, 1.2)]),
	"CM-BRICKS": ("Masonry work check", [("Mortar cube strength (MPa)", 7.5, None, 9.5, 1.4)]),
}
PROCEDURES = {
	"Incoming material inspection": [
		"Sample every delivery of cement, steel, bricks, sand, crush, bitumen, pipes, cable and lights on arrival at the site store.",
		"Test against the material's template; accept the lot only when every reading is within limits.",
		"A rejected lot is kept apart, returned to the supplier and recorded as a non-conformance."],
	"Site works testing": [
		"Concrete: cast cubes from each pour, crush at 28 days (minimum 21 MPa).",
		"Roads: compaction of each sub-base layer (95% of MDD) and asphalt cores (thickness and density).",
		"Services: hydro test of water lines, leakage test of sewers and earth resistance of electrical work before handing over."],
	"Non-conformance handling": [
		"Raise a non-conformance for every failed test, naming the block, work and contractor or supplier.",
		"Agree the corrective action (rework, replace, return) and close it within 14 days.",
		"Review open non-conformances in the monthly quality meeting."],
}
GOALS = [
	("Material acceptance 95%", "Incoming material inspection", "Lots accepted at receipt", "95", "Percent"),
	("Concrete strength 21 MPa", "Site works testing", "Cube tests at or above 21 MPa", "100", "Percent"),
	("Road compaction 95% MDD", "Site works testing", "Compaction tests passed", "98", "Percent"),
	("Close NCs within 14 days", "Non-conformance handling", "Non-conformances closed in 14 days", "90", "Percent"),
]


def _param(name):
	if not frappe.db.exists("Quality Inspection Parameter", name):
		frappe.get_doc({"doctype": "Quality Inspection Parameter", "parameter": name}).insert(ignore_permissions=True)


def _template(name, specs):
	if frappe.db.exists("Quality Inspection Template", name):
		return name
	for s in specs:
		_param(s[0])
	frappe.get_doc({
		"doctype": "Quality Inspection Template", "quality_inspection_template_name": name,
		"item_quality_inspection_parameter": [
			{"specification": p, "numeric": 1, "min_value": lo if lo is not None else -1e9, "max_value": hi if hi is not None else 1e9}
			for p, lo, hi, _t, _s in specs],
	}).insert(ignore_permissions=True)
	return name


# Who works with QA/QC on a housing scheme. ERPNext gives Quality Inspection to "Quality Manager" only, so store,
# purchase and site staff could not even see the tests of the material they receive.
QA_USERS = ("Stock User", "Purchase User", "Projects User")
QA_MANAGERS = ("Stock Manager", "Purchase Manager", "Projects Manager")
QA_RECORDS = ("Non Conformance", "Quality Review", "Quality Action", "Quality Goal", "Quality Procedure")
QA_MASTERS = ("Quality Inspection Template", "Quality Inspection Parameter", "Quality Inspection Parameter Group")


def grant_access():
	"""Store / purchase / projects users: view, record and submit inspections, view the rest; their managers also cancel
	inspections and keep templates, procedures, goals, NCs and CAPA. Adds Custom DocPerms only (never removes any)."""
	from frappe.permissions import add_permission, update_permission_property

	def give(doctype, role, rights):
		if not frappe.db.exists("DocType", doctype) or not frappe.db.exists("Role", role):
			return
		add_permission(doctype, role, 0)  # copies the standard rules into Custom DocPerm the first time
		for right in rights:
			update_permission_property(doctype, role, 0, right, 1, validate=False)

	for role in QA_USERS:
		give("Quality Inspection", role, ("read", "write", "create", "submit", "print", "export", "report"))
		for dt in QA_MASTERS + QA_RECORDS:
			give(dt, role, ("read", "print", "export", "report"))
	for role in QA_MANAGERS:
		give("Quality Inspection", role, ("read", "write", "create", "submit", "cancel", "amend", "print", "export", "report"))
		for dt in QA_MASTERS + QA_RECORDS:
			give(dt, role, ("read", "write", "create", "delete", "print", "export", "report"))
	frappe.clear_cache()


def setup():
	"""Templates, procedures and goals. Links each material to its receipt template (inspection stays optional)."""
	grant_access()
	# Lab results come back after the receipt is posted: allow a test against a submitted receipt without making
	# "inspection required before purchase" block every receipt that has no test.
	frappe.db.set_single_value("Stock Settings", "allow_to_make_quality_inspection_after_purchase_or_delivery", 1)
	for item, (tpl, specs) in MATERIAL_TESTS.items():
		_template(tpl, specs)
		if frappe.db.exists("Item", item):
			frappe.db.set_value("Item", item, "quality_inspection_template", tpl, update_modified=False)
	for tpl, specs in SITE_TESTS.values():
		_template(tpl, specs)
	for name, steps in PROCEDURES.items():
		if not frappe.db.exists("Quality Procedure", name):
			frappe.get_doc({"doctype": "Quality Procedure", "quality_procedure_name": name,
							"processes": [{"process_description": s} for s in steps]}).insert(ignore_permissions=True)
	if not frappe.db.exists("UOM", "Percent"):
		frappe.get_doc({"doctype": "UOM", "uom_name": "Percent"}).insert(ignore_permissions=True)
	for goal, proc, objective, target, uom in GOALS:
		if not frappe.db.exists("Quality Goal", goal):
			frappe.get_doc({"doctype": "Quality Goal", "goal": goal, "procedure": proc, "frequency": "Monthly", "date": "1",
							"objectives": [{"objective": objective, "target": target, "uom": uom}]}).insert(ignore_permissions=True)
	frappe.db.commit()
	return {"templates": len(MATERIAL_TESTS) + len(SITE_TESTS), "procedures": len(PROCEDURES), "goals": len(GOALS)}


# --------------------------------------------------------------------------------------------- demo data
def _readings(rng, specs, fail_rate):
	"""Three readings per parameter around the typical value; now and then one parameter is pushed out of limits."""
	bad = rng.random() < fail_rate
	bad_idx = rng.randrange(len(specs)) if bad else -1
	rows = []
	for i, (p, lo, hi, typ, spread) in enumerate(specs):
		vals = []
		for _ in range(3):
			v = rng.gauss(typ, spread / 2)
			if lo is not None:
				v = max(v, lo + spread * 0.05)
			if hi is not None:
				v = min(v, hi - spread * 0.05)
			vals.append(v)
		if i == bad_idx:
			vals[rng.randrange(3)] = (lo - spread * rng.uniform(0.3, 1.2)) if lo is not None else (hi + spread * rng.uniform(0.3, 1.2))
		dec = 3 if abs(typ) < 2 else 1
		rows.append({"specification": p, "numeric": 1, "min_value": lo if lo is not None else -1e9, "max_value": hi if hi is not None else 1e9,
					 **{f"reading_{k + 1}": str(round(v, dec)) for k, v in enumerate(vals)}})
	return rows


def _qi(item, itype, rtype, rname, date, tpl, specs, rng, fail_rate, company, inspector, remarks=None):
	doc = frappe.get_doc({
		"doctype": "Quality Inspection", "naming_series": "MAT-QA-.YYYY.-", "report_date": date, "inspection_type": itype,
		"reference_type": rtype, "reference_name": rname, "item_code": item, "sample_size": rng.choice([3, 3, 5, 6]),
		"inspected_by": inspector, "quality_inspection_template": tpl, "company": company, "readings": _readings(rng, specs, fail_rate),
		"remarks": remarks, "status": "Accepted",
	})
	doc.flags.ignore_permissions = True
	doc.insert()
	doc.submit()  # status follows the readings (any reading out of limits -> Rejected)
	return doc


def demo(seed: int = 26):
	"""Inspections for the demo's receipts and site issues, then NCs, monthly goal reviews and CAPA actions."""
	setup()
	rng = random.Random(int(seed))
	today = getdate(nowdate())
	company = frappe.db.get_value("Company", {"abbr": "ZDL"}, "name") or frappe.defaults.get_global_default("company")
	inspector = "Administrator"
	# suppliers with a weaker record, so the supplier chart says something
	weak = {"Al-Noor Building Materials": 0.14, "Green Valley Nursery": 0.10}
	made = {"incoming": 0, "site": 0}
	rejected = []

	receipts = frappe.db.sql("""select p.name, p.posting_date, p.supplier, i.item_code from `tabPurchase Receipt Item` i
		join `tabPurchase Receipt` p on p.name = i.parent where p.docstatus = 1 and p.company = %s order by p.posting_date""", company, as_dict=True)
	for r in receipts:
		if r.item_code not in MATERIAL_TESTS or frappe.db.exists("Quality Inspection", {"reference_name": r.name, "item_code": r.item_code, "docstatus": 1}):
			continue
		tpl, specs = MATERIAL_TESTS[r.item_code]
		date = min(add_days(r.posting_date, rng.choice([0, 0, 1, 2])), today)
		qi = _qi(r.item_code, "Incoming", "Purchase Receipt", r.name, date, tpl, specs, rng, weak.get(r.supplier, 0.05), company, inspector,
				 f"Receipt from {r.supplier}")
		made["incoming"] += 1
		if qi.status == "Rejected":
			rejected.append((qi, f"{r.supplier}: {frappe.db.get_value('Item', r.item_code, 'item_name')} lot rejected at receipt", "Incoming material inspection"))

	issues = frappe.db.sql("""select e.name, e.posting_date, d.item_code, d.cost_center from `tabStock Entry Detail` d
		join `tabStock Entry` e on e.name = d.parent where e.docstatus = 1 and e.company = %s and e.stock_entry_type = 'Material Issue'
		order by e.posting_date""", company, as_dict=True)
	for s in issues:
		if s.item_code not in SITE_TESTS or frappe.db.exists("Quality Inspection", {"reference_name": s.name, "item_code": s.item_code, "docstatus": 1}):
			continue
		tpl, specs = SITE_TESTS[s.item_code]
		lag = 28 if s.item_code == "CM-CEMENT" else rng.choice([3, 5, 7, 10])
		date = add_days(s.posting_date, lag)
		if getdate(date) > today:
			continue  # not tested yet (e.g. cubes still curing)
		block = (s.cost_center or "").replace(" - ZDL", "").replace("ZG ", "")
		qi = _qi(s.item_code, "In Process", "Stock Entry", s.name, date, tpl, specs, rng, 0.07, company, inspector, f"Site: {block}")
		made["site"] += 1
		if qi.status == "Rejected":
			rejected.append((qi, f"{block}: {tpl} failed", "Site works testing"))

	# a non-conformance per failed test; older ones resolved
	ncs = 0
	for qi, subject, proc in rejected:
		age = (today - getdate(qi.report_date)).days
		resolved = age > 21 or (age > 7 and rng.random() < 0.6)
		bad = [r.specification for r in qi.readings if r.status == "Rejected"]
		nc = frappe.get_doc({
			"doctype": "Non Conformance", "subject": subject[:140], "procedure": proc, "status": "Resolved" if resolved else "Open",
			"details": f"<p>{qi.name}: out of limits — {', '.join(bad) or 'see readings'}.</p>",
			"corrective_action": "<p>Lot returned / work redone and re-tested.</p>" if resolved else "",
			"preventive_action": "<p>Supplier / contractor warned; extra sampling for the next three lots.</p>" if resolved else "",
		})
		nc.insert(ignore_permissions=True)
		frappe.db.set_value("Non Conformance", nc.name, "creation", f"{qi.report_date} 12:00:00", update_modified=False)
		ncs += 1

	# monthly goal reviews over the last 12 months, and a corrective action for each failed one
	reviews = actions = 0
	for i in range(12, 0, -1):
		d = getdate(add_days(today.replace(day=1), -30 * (i - 1)))
		for goal, proc, objective, target, uom in GOALS:
			if frappe.db.exists("Quality Review", {"goal": goal, "date": d}):
				continue
			passed = rng.random() < 0.8
			rv = frappe.get_doc({"doctype": "Quality Review", "goal": goal, "date": d, "procedure": proc, "status": "Passed" if passed else "Failed",
								 "reviews": [{"objective": objective, "target": target, "uom": uom, "status": "Passed" if passed else "Failed",
											  "review": "<p>On target.</p>" if passed else "<p>Below target this month.</p>"}]})
			rv.insert(ignore_permissions=True)
			reviews += 1
			if not passed:
				done = i > 1
				frappe.get_doc({"doctype": "Quality Action", "goal": goal, "date": d, "procedure": proc, "review": rv.name,
								"corrective_preventive": "Corrective", "status": "Completed" if done else "Open",
								"resolutions": [{"problem": f"{goal} missed", "resolution": "<p>Root cause found; extra checks added.</p>",
												 "status": "Completed" if done else "Open"}]}).insert(ignore_permissions=True)
				actions += 1
	frappe.db.commit()
	return {**made, "rejected": len(rejected), "non_conformances": ncs, "reviews": reviews, "actions": actions}
