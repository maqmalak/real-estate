"""QA/QC: every real-estate transaction against its own totals and the ERPNext ledger. Read-only.

	cd sites && ../env/bin/python ../apps/realestate/tools/qa/fin_audit.py [--json out.json]
"""
import json
import sys
from collections import defaultdict

import frappe
from frappe.utils import flt

frappe.init("realestate", sites_path="/home/maqmalak/erpnext-react/sites")
frappe.connect()
frappe.set_user("Administrator")
TOL = 1.0
results = []


def check(area, name, bad, total, examples=()):
	results.append({"area": area, "check": name, "bad": len(bad) if isinstance(bad, list) else bad, "total": total,
					"examples": list(bad[:6]) if isinstance(bad, list) else list(examples)[:6]})


def ne(a, b, tol=TOL):
	return abs(flt(a) - flt(b)) > tol


company = frappe.db.get_single_value("RE Settings", "company")

# ---------------- Bookings ----------------
bk = frappe.get_all("RE Booking", {"docstatus": 1}, ["name", "plot", "customer", "status", "total_price", "discount", "net_price", "paid_amount",
	"outstanding_amount", "overdue_amount", "sales_invoice", "cancellation"])
live = [b for b in bk if not b.cancellation and b.status != "Cancelled"]
inst = defaultdict(lambda: [0.0, 0.0])
for r in frappe.db.sql("select parent, amount, paid_amount from `tabRE Installment` where parenttype='RE Booking'", as_dict=True):
	inst[r.parent][0] += flt(r.amount); inst[r.parent][1] += flt(r.paid_amount)
si = {r.name: r for r in frappe.get_all("Sales Invoice", {"name": ("in", [b.sales_invoice for b in bk if b.sales_invoice] or ["-"])},
	["name", "docstatus", "grand_total", "outstanding_amount", "customer", "is_return"])}
check("Bookings", "net price = total − discount", [b.name for b in live if ne(b.net_price, flt(b.total_price) - flt(b.discount))], len(live))
check("Bookings", "installments add up to net price", [f"{b.name}: {inst[b.name][0]:,.0f} vs {b.net_price:,.0f}" for b in live if ne(inst[b.name][0], b.net_price)], len(live))
check("Bookings", "paid + outstanding = net price", [f"{b.name}: {b.paid_amount:,.0f}+{b.outstanding_amount:,.0f} vs {b.net_price:,.0f}" for b in live if ne(flt(b.paid_amount) + flt(b.outstanding_amount), b.net_price)], len(live))
check("Bookings", "installment paid = booking paid", [f"{b.name}: {inst[b.name][1]:,.0f} vs {b.paid_amount:,.0f}" for b in live if ne(inst[b.name][1], b.paid_amount)], len(live))
check("Bookings", "has a submitted Sales Invoice", [b.name for b in live if not b.sales_invoice or si.get(b.sales_invoice, {}).get("docstatus") != 1], len(live))
trf_by_bk = {t.booking: t for t in frappe.get_all("RE Plot Transfer", {"docstatus": 1}, ["booking", "outstanding_at_transfer", "new_invoice", "from_customer", "to_customer"], order_by="creation")}
# a transfer with money owed re-invoices the outstanding to the new owner; a fully paid one keeps the original (paid) invoice
expect_si = lambda b: flt(trf_by_bk[b.name].outstanding_at_transfer) if b.name in trf_by_bk and trf_by_bk[b.name].new_invoice == b.sales_invoice else flt(b.net_price)
check("Bookings", "invoice total = net price (or outstanding at transfer)", [f"{b.name}: SI {si[b.sales_invoice].grand_total:,.0f} vs {expect_si(b):,.0f}" for b in live if b.sales_invoice in si and ne(si[b.sales_invoice].grand_total, expect_si(b))], len(live))
check("Bookings", "invoice outstanding = booking outstanding", [f"{b.name}: SI {si[b.sales_invoice].outstanding_amount:,.0f} vs {b.outstanding_amount:,.0f}" for b in live if b.sales_invoice in si and ne(si[b.sales_invoice].outstanding_amount, b.outstanding_amount)], len(live))
check("Bookings", "invoice customer = booking customer (paid-up transfers keep the buyer's invoice)", [f"{b.name}: {si[b.sales_invoice].customer} vs {b.customer}" for b in live if b.sales_invoice in si and si[b.sales_invoice].customer != b.customer and not (b.name in trf_by_bk and not trf_by_bk[b.name].new_invoice)], len(live))
check("Bookings", "status Paid ⇔ nothing outstanding", [f"{b.name}: {b.status} / {b.outstanding_amount:,.0f}" for b in live if (b.status == "Paid") != (flt(b.outstanding_amount) <= TOL)], len(live))

# ---------------- Plots ----------------
plots = {p.name: p for p in frappe.get_all("RE Plot", {"merged_into": ("is", "not set")}, ["name", "status", "customer", "booking", "title_status"])}
live_by_plot = {b.plot: b for b in live}
check("Plots", "booked/sold plot has a live booking", [f"{p.name} {p.status}" for p in plots.values() if p.status in ("Booked", "Sold") and p.name not in live_by_plot and not p.customer], len(plots))
check("Plots", "plot with a live booking is not Available", [f"{n} ({plots[n].status}) {b.name}" for n, b in live_by_plot.items() if n in plots and plots[n].status in ("Available", "Blocked")], len(live_by_plot))
check("Plots", "plot customer = booking customer", [f"{n}: {plots[n].customer} vs {b.customer}" for n, b in live_by_plot.items() if n in plots and plots[n].customer and plots[n].customer != b.customer], len(live_by_plot))
check("Plots", "plot points at its live booking", [f"{n}: {plots[n].booking} vs {b.name}" for n, b in live_by_plot.items() if n in plots and plots[n].booking and plots[n].booking != b.name], len(live_by_plot))
check("Plots", "one live booking per plot", [p for p, c in __import__("collections").Counter(b.plot for b in live).items() if c > 1], len(live))
check("Plots", "title status worked out", [n for n, p in plots.items() if not p.title_status], len(plots))

# ---------------- Receipts ----------------
pays = frappe.get_all("RE Payment", {"docstatus": 1}, ["name", "payment_against", "booking", "customer", "amount", "unallocated_amount", "payment_entry", "journal_entry", "land_adjustment"])
alloc = defaultdict(float)
for r in frappe.db.sql("select parent, allocated_amount from `tabRE Payment Allocation`", as_dict=True):
	alloc[r.parent] += flt(r.allocated_amount)
pe = {r.name: r for r in frappe.get_all("Payment Entry", {"name": ("in", [p.payment_entry for p in pays if p.payment_entry] or ["-"])}, ["name", "docstatus", "paid_amount", "party"])}
check("Receipts", "posted to a Payment Entry (or JE for plots in lieu)", [p.name for p in pays if not (p.payment_entry and pe.get(p.payment_entry, {}).get("docstatus") == 1) and not p.journal_entry], len(pays))
check("Receipts", "Payment Entry amount = receipt", [f"{p.name}: PE {pe[p.payment_entry].paid_amount:,.0f} vs {p.amount:,.0f}" for p in pays if p.payment_entry in pe and ne(pe[p.payment_entry].paid_amount, p.amount)], len(pays))
check("Receipts", "Payment Entry party = customer", [f"{p.name}: {pe[p.payment_entry].party} vs {p.customer}" for p in pays if p.payment_entry in pe and pe[p.payment_entry].party != p.customer], len(pays))
check("Receipts", "allocated + unallocated = amount", [f"{p.name}: {alloc[p.name]:,.0f}+{flt(p.unallocated_amount):,.0f} vs {p.amount:,.0f}" for p in pays if p.payment_against == "Booking" and ne(alloc[p.name] + flt(p.unallocated_amount), p.amount)], len([p for p in pays if p.payment_against == "Booking"]))

# ---------------- Society bills ----------------
bills = frappe.get_all("RE Society Bill", {"docstatus": ("<", 2)}, ["name", "status", "total_amount", "paid_amount", "outstanding_amount", "arrears", "total_payable", "sales_invoice"])
charges = defaultdict(float)
for r in frappe.db.sql("select parent, amount from `tabRE Society Bill Charge`", as_dict=True) if frappe.db.exists("DocType", "RE Society Bill Charge") else []:
	charges[r.parent] += flt(r.amount)
sbi = {r.name: r for r in frappe.get_all("Sales Invoice", {"name": ("in", [b.sales_invoice for b in bills if b.sales_invoice] or ["-"])}, ["name", "grand_total", "outstanding_amount", "docstatus"])}
if charges:
	check("Society bills", "charges add up to bill total", [f"{b.name}: {charges[b.name]:,.0f} vs {b.total_amount:,.0f}" for b in bills if ne(charges[b.name], b.total_amount)], len(bills))
check("Society bills", "paid + outstanding = bill total", [f"{b.name}: {b.paid_amount:,.0f}+{b.outstanding_amount:,.0f} vs {b.total_amount:,.0f}" for b in bills if ne(flt(b.paid_amount) + flt(b.outstanding_amount), b.total_amount)], len(bills))
check("Society bills", "invoice outstanding = bill outstanding", [f"{b.name}: SI {sbi[b.sales_invoice].outstanding_amount:,.0f} vs {b.outstanding_amount:,.0f}" for b in bills if b.sales_invoice in sbi and ne(sbi[b.sales_invoice].outstanding_amount, b.outstanding_amount)], len(bills))
check("Society bills", "invoice total = bill total", [f"{b.name}: SI {sbi[b.sales_invoice].grand_total:,.0f} vs {b.total_amount:,.0f}" for b in bills if b.sales_invoice in sbi and ne(sbi[b.sales_invoice].grand_total, b.total_amount)], len(bills))
check("Society bills", "status Paid ⇔ nothing outstanding", [f"{b.name}: {b.status}/{b.outstanding_amount:,.0f}" for b in bills if b.status != "Cancelled" and (b.status == "Paid") != (flt(b.outstanding_amount) <= TOL)], len(bills))

# ---------------- Surcharges ----------------
sur = frappe.get_all("RE Surcharge", {"docstatus": ("<", 2)}, ["name", "status", "amount", "paid_amount", "waived_amount", "outstanding_amount", "sales_invoice"])
check("Surcharges", "amount − paid − waived = outstanding", [f"{s.name}: {s.amount:,.0f}-{s.paid_amount:,.0f}-{s.waived_amount:,.0f} vs {s.outstanding_amount:,.0f}" for s in sur if ne(flt(s.amount) - flt(s.paid_amount) - flt(s.waived_amount), s.outstanding_amount)], len(sur))
ssi = {r.name: r for r in frappe.get_all("Sales Invoice", {"name": ("in", [s.sales_invoice for s in sur if s.sales_invoice] or ["-"])}, ["name", "outstanding_amount", "grand_total"])}
check("Surcharges", "invoice outstanding = surcharge outstanding", [f"{s.name}: SI {ssi[s.sales_invoice].outstanding_amount:,.0f} vs {s.outstanding_amount:,.0f}" for s in sur if s.sales_invoice in ssi and ne(ssi[s.sales_invoice].outstanding_amount, s.outstanding_amount)], len(sur))

# ---------------- Cancellations / transfers ----------------
can = frappe.get_all("RE Booking Cancellation", {"docstatus": 1}, ["name", "booking", "plot", "paid_amount", "deduction_amount", "refund_amount", "credit_note"])
check("Cancellations", "refund = paid − deduction", [f"{c.name}: {c.refund_amount:,.0f} vs {c.paid_amount:,.0f}-{c.deduction_amount:,.0f}" for c in can if ne(c.refund_amount, flt(c.paid_amount) - flt(c.deduction_amount))], len(can))
check("Cancellations", "credit note posted", [c.name for c in can if not c.credit_note], len(can))
bkst = {b.name: b for b in bk}
check("Cancellations", "booking marked cancelled", [f"{c.name} → {c.booking} {bkst.get(c.booking, {}).get('status')}" for c in can if bkst.get(c.booking) and bkst[c.booking].status != "Cancelled"], len(can))
trf = frappe.get_all("RE Plot Transfer", {"docstatus": 1}, ["name", "booking", "to_customer", "plot"])
check("Transfers", "booking now belongs to the new owner", [f"{t.name}: {t.booking} {bkst.get(t.booking, {}).get('customer')} vs {t.to_customer}" for t in trf if bkst.get(t.booking) and not bkst[t.booking].cancellation and bkst[t.booking].customer != t.to_customer], len(trf))

# ---------------- Commissions ----------------
com = frappe.get_all("RE Commission", fields=["name", "booking", "status", "amount", "accrual_entry"])
check("Commissions", "accrued / payable / paid has an accrual entry", [c.name for c in com if c.status in ("Accrued", "Payable", "Paid") and not c.accrual_entry], len(com))
check("Commissions", "amount is positive", [c.name for c in com if flt(c.amount) <= 0 and c.status != "Cancelled"], len(com))

# ---------------- Land deals ----------------
deals = frappe.get_all("RE Land Deal", fields=["name", "status", "workflow_state", "net_due_amount", "paid_amount", "adjusted_amount", "balance_amount", "due_amount", "extra_amount"])
lines = defaultdict(list)
for r in frappe.db.sql("select parent, ser, net_due, due_amount, extra_amount, paid_amount, adjusted_amount, balance, status, purchase_invoice from `tabRE Land Deal Line`", as_dict=True):
	lines[r.parent].append(r)
live_lines = lambda d: [l for l in lines[d] if l.status != "Cancelled"]
check("Land deals", "lines add up to net due", [f"{d.name}: {sum(flt(l.net_due) for l in live_lines(d.name)):,.0f} vs {d.net_due_amount:,.0f}" for d in deals if ne(sum(flt(l.net_due) for l in live_lines(d.name)), d.net_due_amount)], len(deals))
check("Land deals", "net due = due + extra", [f"{d.name}" for d in deals if ne(d.net_due_amount, flt(d.due_amount) + flt(d.extra_amount))], len(deals))
# removed owners keep their line (status Cancelled): what they were paid is owed back, so it nets into the deal balance
all_bal = lambda d: sum(flt(l.balance) for l in lines[d])
check("Land deals", "balance = sum of line balances (incl. refunds from removed owners)", [f"{d.name}: {d.balance_amount:,.0f} vs {all_bal(d.name):,.0f}" for d in deals if ne(d.balance_amount, all_bal(d.name))], len(deals))
check("Land deals", "line balance = net − paid − adjusted", [f"{p}#{l.ser}" for p, ls in lines.items() for l in ls if l.status != "Cancelled" and ne(l.balance, flt(l.net_due) - flt(l.paid_amount) - flt(l.adjusted_amount))], sum(len(v) for v in lines.values()))
appr = [d for d in deals if d.workflow_state == "Approved"]
check("Land deals", "approved: every owner line invoiced", [f"{d.name}#{l.ser}" for d in appr for l in live_lines(d.name) if not l.purchase_invoice], sum(len(live_lines(d.name)) for d in appr))
pi = defaultdict(float)
for r in frappe.db.sql("select re_land_deal, sum(grand_total) t from `tabPurchase Invoice` where docstatus=1 and ifnull(re_land_deal,'')!='' and ifnull(is_return,0) in (0,1) group by re_land_deal", as_dict=True):
	pi[r.re_land_deal] = flt(r.t)
# transfer-cost invoices also carry the deal: compare owner invoices only
own = defaultdict(float)
for r in frappe.db.sql("""select re_land_deal, sum(grand_total) t from `tabPurchase Invoice` where docstatus=1 and ifnull(re_land_deal,'')!='' and ifnull(re_land_ser,0)>0 group by re_land_deal""", as_dict=True):
	own[r.re_land_deal] = flt(r.t)
check("Land deals", "owner invoices (incl. debit notes) = net due", [f"{d.name}: PI {own[d.name]:,.0f} vs {d.net_due_amount:,.0f}" for d in appr if ne(own[d.name], d.net_due_amount)], len(appr))
lp = frappe.get_all("RE Land Payment", {"docstatus": 1}, ["name", "deal", "amount", "wht_amount", "net_paid", "payment_entry"])
lpe = {r.name: r for r in frappe.get_all("Payment Entry", {"name": ("in", [p.payment_entry for p in lp if p.payment_entry] or ["-"])}, ["name", "docstatus", "paid_amount", "total_allocated_amount", "difference_amount"])}
check("Land payments", "net paid = amount − WHT", [f"{p.name}: {p.net_paid:,.0f} vs {p.amount:,.0f}-{p.wht_amount:,.0f}" for p in lp if ne(p.net_paid, flt(p.amount) - flt(p.wht_amount))], len(lp))
check("Land payments", "posted to a submitted Payment Entry", [p.name for p in lp if not p.payment_entry or lpe.get(p.payment_entry, {}).get("docstatus") != 1], len(lp))
check("Land payments", "Payment Entry cash = net paid", [f"{p.name}: PE {lpe[p.payment_entry].paid_amount:,.0f} vs {p.net_paid:,.0f}" for p in lp if p.payment_entry in lpe and ne(lpe[p.payment_entry].paid_amount, p.net_paid)], len(lp))
paid_by_deal = defaultdict(float)
for p in lp: paid_by_deal[p.deal] += flt(p.amount)
check("Land deals", "every owner line's paid = its seller payments", [f"{d.name}: lines {sum(flt(l.paid_amount) for l in lines[d.name]):,.0f} vs payments {paid_by_deal[d.name]:,.0f}" for d in deals if ne(sum(flt(l.paid_amount) for l in lines[d.name]), paid_by_deal[d.name], 2)], len(deals))
adj = frappe.get_all("RE Plot Adjustment", {"docstatus": 1}, ["name", "deal", "applied_amount", "total_value"])
check("Plot adjustments", "applied ≤ plot value", [a.name for a in adj if flt(a.applied_amount) - flt(a.total_value) > TOL], len(adj))
adj_by_deal = defaultdict(float)
for a in adj: adj_by_deal[a.deal] += flt(a.applied_amount)
check("Land deals", "deal adjusted = its plot adjustments", [f"{d.name}: {d.adjusted_amount:,.0f} vs {adj_by_deal[d.name]:,.0f}" for d in deals if ne(d.adjusted_amount, adj_by_deal[d.name], 2)], len(deals))

# ---------------- Ledger control accounts ----------------
def gl_balance(account):
	return flt(frappe.db.sql("select sum(credit)-sum(debit) from `tabGL Entry` where account=%s and is_cancelled=0", account)[0][0])
cred = frappe.db.get_single_value("RE Settings", "land_creditors_account")
if cred:
	ledger, deals_bal = gl_balance(cred), sum(flt(d.balance_amount) for d in appr)
	advances = sum(paid_by_deal[d.name] for d in deals if d.workflow_state != "Approved")  # tokens before approval: advances
	check("Ledger", f"{cred} = approved deals' balances − advances", 1 if ne(ledger, deals_bal - advances, 5) else 0, 1, [f"ledger {ledger:,.0f} vs deals {deals_bal:,.0f} − advances {advances:,.0f}"])
recv = frappe.db.get_value("Company", company, "default_receivable_account")
if recv:
	ledger = -gl_balance(recv)
	modules = sum(flt(b.outstanding_amount) for b in live) + sum(flt(b.outstanding_amount) for b in bills if b.status != "Cancelled") + sum(flt(s.outstanding_amount) for s in sur)
	other = flt(frappe.db.sql("""select sum(outstanding_amount) from `tabSales Invoice` where docstatus=1 and company=%s and ifnull(re_booking,'')='' and ifnull(re_society_bill,'')=''
		and name not in (select ifnull(sales_invoice,'') from `tabRE Surcharge`)""", company)[0][0])
	check("Ledger", f"{recv} = bookings + society + surcharges (+ other invoices)", 1 if ne(ledger, modules + other, 50) else 0, 1,
		  [f"ledger {ledger:,.0f} vs modules {modules:,.0f} + other invoices {other:,.0f} (diff {ledger - modules - other:,.0f})"])

# ---------------- Data integrity: broken links on RE documents ----------------
broken = []
for dt in frappe.get_all("DocType", {"module": ("in", ["Real Estate", "RE CRM", "RE Land"]), "istable": 0, "issingle": 0, "custom": 0}, pluck="name"):
	for f in frappe.get_meta(dt).fields:
		if f.fieldtype != "Link" or not f.options or not frappe.db.exists("DocType", f.options) or frappe.get_meta(f.options).issingle:
			continue
		try:
			n = frappe.db.sql(f"""select count(*) from `tab{dt}` t where t.docstatus < 2 and ifnull(t.`{f.fieldname}`,'')!='' and not exists (select 1 from `tab{f.options}` x where x.name=t.`{f.fieldname}`)""")[0][0]
		except Exception:
			continue
		if n:
			broken.append(f"{dt}.{f.fieldname} → {f.options}: {n}")
check("Data integrity", "links point at existing records", broken, 0)

bad_total = 0
for r in results:
	flag = "OK " if not r["bad"] else "BAD"
	bad_total += 1 if r["bad"] else 0
	print(f"{flag} {r['area']:<16} {r['check']:<58} {r['bad']}/{r['total']}  {'; '.join(map(str, r['examples'][:3])) if r['bad'] else ''}")
print(f"\n{len(results)} checks · {bad_total} with findings")
if "--json" in sys.argv:
	json.dump(results, open(sys.argv[sys.argv.index("--json") + 1], "w"), indent=1, default=str)
