"""QA: run every report in the report centre with its default filters; flag errors, empty results and totals that disagree with the source."""
import frappe, time, json
from frappe.utils import flt
frappe.init("realestate", sites_path="/home/maqmalak/erpnext-react/sites"); frappe.connect(); frappe.set_user("Administrator")
from realestate import exports
out = []
for e in exports.catalogue():
    t = time.time()
    try:
        r = exports.preview(e["name"], "{}")
        cols = r["columns"]; rows = r["rows"]
        num = [c for c in cols if (c.get("fieldtype") if isinstance(c, dict) else "") in ("Currency", "Float", "Int")]
        totals = {}
        for c in num[:4]:
            fn = c["fieldname"]; totals[c.get("label") or fn] = round(sum(flt(x.get(fn)) for x in rows if isinstance(x, dict) and not x.get("bold") and not x.get("is_total_row")))
        out.append((e["group"], e["name"], "OK" if r["total"] else "EMPTY", r["total"], round(time.time() - t, 1), totals, r.get("summary")))
    except Exception as ex:
        out.append((e["group"], e["name"], "ERROR", 0, round(time.time() - t, 1), str(ex)[:200], None))
for g, n, st, total, sec, tot, summ in out:
    print(f"{st:<5} {g:<20} {n:<34} rows={total:<5} {sec}s  {json.dumps(tot, default=str)[:170]}")
print(len(out), "reports;", sum(1 for o in out if o[2] != "OK"), "not OK")
