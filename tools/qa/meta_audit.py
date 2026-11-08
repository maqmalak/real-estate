"""QA: DocType definitions of the real-estate app — links, selects, fetches, reqd, computed fields, child totals, list view."""
import frappe, json, re
frappe.init("realestate", sites_path="/home/maqmalak/erpnext-react/sites"); frappe.connect(); frappe.set_user("Administrator")
mods = ("Real Estate", "RE CRM", "RE Land")
dts = frappe.get_all("DocType", {"module": ("in", mods), "custom": 0}, ["name", "istable", "issingle", "is_submittable"], order_by="module, name")
issues = []
def add(dt, kind, msg): issues.append((dt, kind, msg))
for d in dts:
    m = frappe.get_meta(d.name)
    names = {f.fieldname for f in m.fields}
    for f in m.fields:
        if f.fieldtype in ("Link", "Table", "Table MultiSelect") and f.options and not frappe.db.exists("DocType", f.options):
            add(d.name, "link-target", f"{f.fieldname} → {f.options} missing")
        if f.fieldtype == "Select" and not (f.options or "").strip() and not f.read_only:
            add(d.name, "select-empty", f.fieldname)
        if f.fetch_from:
            src, _, tgt = f.fetch_from.partition(".")
            sf = m.get_field(src)
            if not sf or sf.fieldtype not in ("Link", "Dynamic Link"):
                add(d.name, "fetch-src", f"{f.fieldname} fetch_from {f.fetch_from}: {src} is not a link")
            elif sf.fieldtype == "Link" and frappe.db.exists("DocType", sf.options) and tgt not in [x.fieldname for x in frappe.get_meta(sf.options).fields] + ["name", "owner"]:
                add(d.name, "fetch-tgt", f"{f.fieldname} fetch_from {f.fetch_from}: {sf.options} has no {tgt}")
        if f.depends_on and f.depends_on.startswith("eval:"):
            for ref in re.findall(r"doc\.(\w+)", f.depends_on):
                if ref not in names and ref not in ("name", "docstatus", "__islocal"):
                    add(d.name, "depends-on", f"{f.fieldname}: depends_on uses unknown {ref}")
        if f.reqd and f.read_only and not f.default and not f.fetch_from:
            add(d.name, "reqd-readonly", f"{f.fieldname} is required but read-only with no default/fetch")
        if f.fieldtype in ("Currency", "Float", "Int", "Percent") and re.search(r"total|balance|outstanding|net_|_amount_total|paid_amount|due_amount", f.fieldname) and not f.read_only and not d.istable:
            add(d.name, "calc-editable", f"{f.fieldname} ({f.label}) looks computed but is editable")
    if not d.istable and not d.issingle:
        if m.title_field and m.title_field not in names: add(d.name, "title-field", m.title_field)
        for sf in (m.search_fields or "").split(","):
            sf = sf.strip()
            if sf and sf not in names: add(d.name, "search-field", sf)
        if not any(f.in_list_view for f in m.fields): add(d.name, "list-view", "no in_list_view fields")
        if not m.get_permissions(): add(d.name, "perms", "no permissions")
print(len(dts), "doctypes;", len(issues), "issues")
from collections import Counter
print(Counter(k for _, k, _ in issues))
for i in issues: print(" ", i)
