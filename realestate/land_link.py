"""Land acquisition ↔ project: which khasras each plot and block stands on (mauza / square / killa / khasra), the deal that
bought them, the land-cost share and the title status. Rows come from the map outlines (Source = Map, refreshed whenever a
khasra, plot, block, deal or court case changes) or are picked by hand (Source = Manual, kept as entered)."""

import json

import frappe
from frappe.utils import flt

M2_TO_SQFT = 10.7639
MIN_SHARE = 0.01  # ignore slivers under 1% of the plot / block (outlines drawn edge to edge)
CLEAR = {"Registry / Mutation Done", "Possession Taken", "Acquired"}
PARENTS = {"RE Plot": "land_parcels", "RE Block": "land_parcels"}


# ---------- geometry ----------

def _shape(geojson):
	if not geojson:
		return None
	try:
		from shapely.geometry import shape
		from shapely.validation import make_valid

		g = shape(json.loads(geojson) if isinstance(geojson, str) else geojson)
		return g if g.is_valid else make_valid(g)
	except Exception:
		return None


def _sqft(geom, lat: float) -> float:
	"""Area of a lng/lat shape in sqft (local equirectangular scale — plots and khasras are a few hundred metres)."""
	import math

	from realestate.geo import M_PER_DEG_LAT

	return geom.area * M_PER_DEG_LAT * M_PER_DEG_LAT * math.cos(math.radians(lat)) * M2_TO_SQFT


# ---------- what the khasras are ----------

def _parcels(project=None):
	filters = {"geojson": ("is", "set"), "stage": ("!=", "Dropped")}
	if project:
		filters["project"] = project
	rows = frappe.get_all("RE Land Parcel", filters, ["name", "geojson", "stage", "mauza", "square_no", "killa_nos", "khasra_nos", "area_sqft", "project"])
	disputed = _disputed()
	deals = _deal_by_parcel()
	out = {}
	for r in rows:
		g = _shape(r.geojson)
		if not g:
			continue
		d = deals.get(r.name) or {}
		r.update(shape=g, deal=d.get("deal"), cost_per_sqft=(flt(d.get("cost")) / flt(r.area_sqft)) if flt(r.area_sqft) else 0,
				 disputed=r.stage == "Disputed" or r.name in disputed)
		out[r.name] = r
	return out


OPEN_CASE = ("Pending", "Under Hearing", "Stay Order", "Decided - Against")


def _disputed() -> set:
	"""Khasras under an open court case (or one decided against the scheme)."""
	return {r[0] for r in frappe.db.sql("""select cp.parcel from `tabRE Land Case Parcel` cp join `tabRE Land Case` c on c.name = cp.parent
		where c.status in %s and ifnull(cp.parcel, '') != ''""", (OPEN_CASE,))}


def _deal_by_parcel() -> dict:
	"""Latest live deal per khasra and what it costs (owner lines' net due)."""
	rows = frappe.db.sql("""select l.parcel, d.name deal, sum(l.net_due) cost from `tabRE Land Deal Line` l
		join `tabRE Land Deal` d on d.name = l.parent
		where ifnull(l.parcel, '') != '' and d.status != 'Cancelled' and ifnull(l.status, '') != 'Cancelled'
		group by l.parcel, d.name order by min(d.deal_date), d.name""", as_dict=True)
	out = {}
	for r in rows:  # later deals win; costs of all live deals on the khasra add up
		prev = out.get(r.parcel)
		out[r.parcel] = {"deal": r.deal, "cost": flt(r.cost) + (flt(prev["cost"]) if prev else 0)}
	return out


# ---------- one plot / block ----------

def _status(rows, covered: float) -> str:
	if not rows:
		return "Not on acquired land"
	if any(r["disputed"] for r in rows):
		return "Disputed"
	if covered < 0.95:
		return "Not on acquired land"
	if all(r["stage"] in CLEAR for r in rows):
		return "Clear"
	return "In Acquisition"


def _compute(doctype: str, name: str, parcels: dict) -> None:
	doc = frappe.get_doc(doctype, name)
	field = PARENTS[doctype]
	manual = [r for r in doc.get(field) or [] if (r.source or "Manual") == "Manual"]
	manual_names = {r.parcel for r in manual}
	killa_edit = {r.parcel: r.killa_nos for r in doc.get(field) or [] if r.source == "Map" and r.killa_nos}  # narrowed by hand
	g = _shape(doc.geojson)
	rows = []
	total = 0.0
	if g is not None and not g.is_empty:
		lat = g.centroid.y
		total = _sqft(g, lat)
		for p in parcels.values():
			if p.name in manual_names or not p.shape.intersects(g):
				continue
			sq = _sqft(p.shape.intersection(g), lat)
			if total and sq / total >= MIN_SHARE:
				rows.append({"parcel": p.name, "area_sqft": round(sq), "source": "Map", "killa_nos": killa_edit.get(p.name)})
	# manual rows: area as entered (or the whole plot when there is one khasra and no area)
	for r in manual:
		rows.append({"parcel": r.parcel, "area_sqft": flt(r.area_sqft) or (total if len(manual) == 1 and not rows else 0), "source": "Manual",
					 "killa_nos": r.killa_nos, "mauza": r.mauza, "square_no": r.square_no, "khasra_nos": r.khasra_nos})
	base = total or sum(flt(r["area_sqft"]) for r in rows)
	enriched = []
	for r in rows:
		p = parcels.get(r["parcel"]) or _parcel_row(r["parcel"])
		if not p:
			continue
		share = flt(r["area_sqft"]) / base if base else 0
		enriched.append({**r, "mauza": r.get("mauza") or p.mauza, "square_no": r.get("square_no") or p.square_no,
						 "killa_nos": r.get("killa_nos") or p.killa_nos, "khasra_nos": r.get("khasra_nos") or p.khasra_nos,
						 "stage": p.stage, "deal": p.deal, "share_pct": min(100.0, round(share * 100, 2)),
						 "land_cost": round(flt(r["area_sqft"]) * flt(p.cost_per_sqft)), "disputed": p.disputed})
	enriched.sort(key=lambda r: -flt(r["area_sqft"]))
	covered = (sum(flt(r["area_sqft"]) for r in enriched) / base) if base else (1 if enriched else 0)
	_write(doctype, name, field, enriched, {
		"title_status": _status(enriched, covered),
		"mauza": ", ".join(dict.fromkeys(r["mauza"] for r in enriched if r["mauza"])),
		"khasra_nos": ", ".join(dict.fromkeys(r["khasra_nos"] for r in enriched if r["khasra_nos"])),
		"killa_nos": ", ".join(dict.fromkeys(r["killa_nos"] for r in enriched if r["killa_nos"])),
		"land_cost": sum(flt(r["land_cost"]) for r in enriched),
		**({"acquired_pct": round(100 * sum(flt(r["area_sqft"]) for r in enriched if r["stage"] in CLEAR and not r["disputed"]) / base, 1) if base else 0}
		   if doctype == "RE Block" else {}),
	})


def _parcel_row(name):
	r = frappe.db.get_value("RE Land Parcel", name, ["name", "stage", "mauza", "square_no", "killa_nos", "khasra_nos", "area_sqft"], as_dict=True)
	if r:
		d = _deal_by_parcel().get(name) or {}
		r.update(deal=d.get("deal"), cost_per_sqft=(flt(d.get("cost")) / flt(r.area_sqft)) if flt(r.area_sqft) else 0,
				 disputed=r.stage == "Disputed" or name in _disputed())
	return r


def _write(doctype, name, field, rows, values):
	child = "RE Land Footprint"
	frappe.db.delete(child, {"parent": name, "parenttype": doctype, "parentfield": field})
	for i, r in enumerate(rows, 1):
		frappe.get_doc({"doctype": child, "parent": name, "parenttype": doctype, "parentfield": field, "idx": i,
						**{k: r.get(k) for k in ("parcel", "mauza", "square_no", "killa_nos", "khasra_nos", "stage", "deal", "area_sqft",
												  "share_pct", "land_cost", "source")}}).db_insert()
	frappe.db.set_value(doctype, name, values, update_modified=False)


def _summaries(parcel_names=None):
	"""Blocks and plot count on each khasra and deal, from the footprint rows."""
	rows = frappe.db.sql("""select f.parcel, f.parenttype, f.parent, p.block from `tabRE Land Footprint` f
		left join `tabRE Plot` p on f.parenttype = 'RE Plot' and p.name = f.parent and ifnull(p.merged_into, '') = ''
		where f.parenttype in ('RE Plot', 'RE Block')""", as_dict=True)
	by = {}
	for r in rows:
		s = by.setdefault(r.parcel, {"blocks": set(), "plots": 0})
		if r.parenttype == "RE Block":
			s["blocks"].add(r.parent)
		elif r.block:
			s["plots"] += 1
			s["blocks"].add(r.block)
	targets = parcel_names or frappe.get_all("RE Land Parcel", pluck="name")
	for name in targets:
		s = by.get(name, {"blocks": set(), "plots": 0})
		frappe.db.set_value("RE Land Parcel", name, {"blocks": ", ".join(sorted(s["blocks"])), "plot_count": s["plots"]}, update_modified=False)
	_deal_lines(by)
	deal_parcels = {}
	for parcel, deal in frappe.db.sql("""select l.parcel, l.parent from `tabRE Land Deal Line` l where ifnull(l.parcel, '') != ''"""):
		deal_parcels.setdefault(deal, set()).add(parcel)
	for deal, ps in deal_parcels.items():
		blocks = sorted(set().union(*(by.get(p, {"blocks": set()})["blocks"] for p in ps)))
		frappe.db.set_value("RE Land Deal", deal, {"blocks": ", ".join(blocks), "plot_count": sum(by.get(p, {"plots": 0})["plots"] for p in ps)},
							update_modified=False)


# ---------- entry points ----------

def rebuild(project: str | None = None) -> dict:
	"""Every plot and block (of one project, or all). Used on migrate, by the daily job and by the Land Overview button."""
	parcels = _parcels()
	f = {"project": project} if project else {}
	blocks = frappe.get_all("RE Block", f, pluck="name")
	plots = frappe.get_all("RE Plot", {**f, "merged_into": ("is", "not set")}, pluck="name")
	for b in blocks:
		_compute("RE Block", b, parcels)
	for p in plots:
		_compute("RE Plot", p, parcels)
	_summaries()
	return {"blocks": len(blocks), "plots": len(plots), "khasras": len(parcels)}


def refresh_doc(doc, method=None):
	"""doc_events hook: recompute what this change touches."""
	if frappe.flags.in_install or frappe.flags.in_migrate or frappe.flags.in_import or frappe.flags.re_land_link:
		return
	frappe.flags.re_land_link = True
	try:
		if doc.doctype in PARENTS:
			if doc.doctype == "RE Plot" and doc.get("merged_into"):
				return
			_compute(doc.doctype, doc.name, _parcels())
			parcels = {r.parcel for r in doc.get(PARENTS[doc.doctype]) or []} | set(frappe.get_all(
				"RE Land Footprint", {"parent": doc.name, "parenttype": doc.doctype}, pluck="parcel"))
			_summaries(list(parcels) or None)
		else:
			names = _touched_parcels(doc)
			parcels = _parcels()
			hits = set(frappe.get_all("RE Land Footprint", {"parcel": ("in", names or ["-"]), "parenttype": ("in", list(PARENTS))},
									  ["parenttype", "parent"], as_list=True))
			# a moved / redrawn khasra may now sit under other plots: add the ones its outline overlaps
			for n in names:
				p = parcels.get(n)
				if p is None:
					continue
				minx, miny, maxx, maxy = p.shape.bounds
				for dt in PARENTS:
					for r in frappe.get_all(dt, {"geojson": ("is", "set"), **({"merged_into": ("is", "not set")} if dt == "RE Plot" else {})}, ["name", "geojson"]):
						g = _shape(r.geojson)
						if g is not None and g.intersects(p.shape):
							hits.add((dt, r.name))
			for dt, name in hits:
				_compute(dt, name, parcels)
			_summaries(names or None)
	finally:
		frappe.flags.re_land_link = False


def _touched_parcels(doc) -> list[str]:
	if doc.doctype == "RE Land Parcel":
		return [doc.name]
	if doc.doctype == "RE Land Deal":
		return [l.parcel for l in doc.get("lines") or [] if l.parcel]
	if doc.doctype == "RE Land Case":
		return [r.parcel for r in doc.get("parcels") or [] if r.parcel]
	return []


def daily():
	rebuild()


@frappe.whitelist(methods=["POST"])
def rebuild_now(project: str | None = None) -> dict:
	frappe.only_for(("System Manager", "Land Manager", "Projects Manager"))
	return rebuild(project)


@frappe.whitelist(methods=["GET"])
def footprint(doctype: str, name: str) -> dict:
	"""The land under one plot or block, for the forms and the map popup."""
	if doctype not in PARENTS:
		frappe.throw("Plots and blocks only")
	frappe.get_doc(doctype, name).check_permission("read")
	d = frappe.db.get_value(doctype, name, ["title_status", "mauza", "khasra_nos", "killa_nos", "land_cost"], as_dict=True)
	d["rows"] = frappe.get_all("RE Land Footprint", {"parent": name, "parenttype": doctype},
							   ["parcel", "mauza", "square_no", "killa_nos", "khasra_nos", "stage", "deal", "area_sqft", "share_pct", "land_cost", "source"],
							   order_by="idx")
	return d


def booking_title_check(doc, method=None):
	"""RE Booking validate: say so when the plot's land is not clear (Settings → Land: Warn / Block / Off)."""
	mode = frappe.db.get_single_value("RE Settings", "land_title_check") or "Warn"
	if mode == "Off" or not doc.get("plot"):
		return
	status = frappe.db.get_value("RE Plot", doc.plot, "title_status")
	if not status or status == "Clear":
		return
	msg = frappe._("Plot {0}: land title is {1} (khasra {2}).").format(doc.plot, frappe.bold(status),
		frappe.db.get_value("RE Plot", doc.plot, "khasra_nos") or "—")
	if mode == "Block" and status in ("Disputed", "Not on acquired land"):
		frappe.throw(msg + " " + frappe._("Book it once the land is acquired and clear."))
	frappe.msgprint(msg, indicator="orange", alert=True)


def plot_ranges(names: list[str]) -> str:
	"""A-001, A-002, A-003, A-007 -> "A-001–A-003, A-007 (4)": short enough for a grid cell."""
	import re

	parts, runs = sorted(set(names)), []
	for n in parts:
		m = re.fullmatch(r"(.*?)(\d+)", n)
		if runs and m and runs[-1][0] == m.group(1) and runs[-1][2] + 1 == int(m.group(2)):
			runs[-1][2] = int(m.group(2))
			runs[-1][3] = n
		else:
			runs.append([m.group(1), int(m.group(2)), int(m.group(2)), n, n] if m else [n, None, None, n, n])
	out = []
	for pre, a, b, last, first in runs:
		out.append(first if a is None or a == b else f"{first}–{last}")
	return f"{', '.join(out)} ({len(parts)})" if parts else ""


def _deal_lines(by=None):
	"""Each deal owner line: the blocks and plots on its khasra, and its area text."""
	from realestate.re_land.doctype.re_land_deal.re_land_deal import area_text

	plots_on = {}
	for parcel, plot in frappe.db.sql("""select f.parcel, f.parent from `tabRE Land Footprint` f join `tabRE Plot` p on p.name = f.parent
		where f.parenttype = 'RE Plot' and ifnull(p.merged_into, '') = ''"""):
		plots_on.setdefault(parcel, []).append(plot)
	khasra = dict(frappe.db.sql("select name, khasra_nos from `tabRE Land Parcel`"))
	for r in frappe.db.sql("""select name, parcel, kanal, marla, sqft from `tabRE Land Deal Line`""", as_dict=True):
		blocks = ", ".join(sorted((by or {}).get(r.parcel, {"blocks": set()})["blocks"])) if r.parcel else ""
		frappe.db.set_value("RE Land Deal Line", r.name, {"blocks": blocks, "plots": plot_ranges(plots_on.get(r.parcel, [])),
														  "area_text": area_text(r), "khasra_nos": khasra.get(r.parcel) or ""}, update_modified=False)


def refresh_summaries(doc=None, method=None):
	"""After a plot merge (old plots marked merged in the database) or a plot / block deletion: recount the khasra and
	deal summaries and the deal owner lines' blocks / plots."""
	if frappe.flags.in_install or frappe.flags.in_migrate:
		return
	if doc is not None and doc.doctype == "RE Plot Merge" and method == "on_submit" and doc.get("new_plot"):
		_compute("RE Plot", doc.new_plot, _parcels())
	_summaries()
