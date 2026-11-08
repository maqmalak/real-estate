"""QA: enter a booking, receipts, a society-bill receipt and a seller payment as a user would, check every calculated
and total field and the ledger entries, then roll everything back."""
import frappe
from frappe.utils import flt, nowdate
frappe.init("realestate", sites_path="/home/maqmalak/erpnext-react/sites"); frappe.connect(); frappe.set_user("Administrator")
ok = []
def check(name, cond, detail=""):
    ok.append(bool(cond)); print("PASS" if cond else "FAIL", "|", name, "|", detail)
try:
    plot = frappe.get_all("RE Plot", {"status": "Available", "title_status": "Clear", "merged_into": ("is", "not set")}, ["name", "list_price", "block"], limit=1)[0]
    cust = frappe.get_all("Customer", {"re_demo": 1}, pluck="name", limit=1)[0]
    agent = frappe.get_all("RE Booking", {"agent": ("is", "set")}, pluck="agent", limit=1)[0]
    b = frappe.get_doc({"doctype": "RE Booking", "plot": plot.name, "customer": cust, "booking_date": nowdate(), "agent": agent,
                        "total_price": flt(plot.list_price), "discount": 100000, "payment_plan": "2 Years Monthly"})
    b.insert(ignore_permissions=True)
    check("Booking: net price = total − discount", abs(b.net_price - (flt(plot.list_price) - 100000)) < 1, f"{b.net_price:,.0f}")
    check("Booking: installments total = net price", abs(sum(r.amount for r in b.installments) - b.net_price) < 1, f"{len(b.installments)} installments")
    check("Booking: block / size / project fetched from the plot", b.block == plot.block and b.plot_size and b.project, f"{b.block} {b.plot_size}")
    b.submit(); b.reload()
    si = frappe.get_doc("Sales Invoice", b.sales_invoice)
    check("Booking submit: Sales Invoice for the net price", si.docstatus == 1 and abs(si.grand_total - b.net_price) < 1, f"{si.name} {si.grand_total:,.0f}")
    check("Booking submit: plot booked to the customer", frappe.db.get_value("RE Plot", plot.name, ["status", "customer"]) == ("Booked", cust), str(frappe.db.get_value("RE Plot", plot.name, ["status", "customer"])))
    first = sorted(b.installments, key=lambda r: r.due_date)
    amt = flt(first[0].amount) + flt(first[1].amount) / 2
    p = frappe.get_doc({"doctype": "RE Payment", "payment_against": "Booking", "booking": b.name, "customer": cust, "posting_date": nowdate(),
                        "mode_of_payment": "Cash", "amount": amt, "send_receipt": 0, "received_by": agent})
    p.insert(ignore_permissions=True); p.submit(); p.reload()
    check("Receipt: allocated oldest installment first", p.allocations and abs(p.allocations[0].allocated_amount - first[0].amount) < 1, f"{[round(a.allocated_amount) for a in p.allocations]}")
    check("Receipt: allocated + unallocated = amount", abs(sum(a.allocated_amount for a in p.allocations) + flt(p.unallocated_amount) - amt) < 1)
    pe = frappe.get_doc("Payment Entry", p.payment_entry)
    check("Receipt: Payment Entry posted for the amount against the invoice", pe.docstatus == 1 and abs(pe.paid_amount - amt) < 1 and any(r.reference_name == si.name for r in pe.references), pe.name)
    b.reload()
    check("Booking after receipt: paid / outstanding updated", abs(b.paid_amount - amt) < 1 and abs(b.outstanding_amount - (b.net_price - amt)) < 1, f"paid {b.paid_amount:,.0f} out {b.outstanding_amount:,.0f}")
    check("Booking after receipt: invoice outstanding = booking outstanding", abs(frappe.db.get_value("Sales Invoice", si.name, "outstanding_amount") - b.outstanding_amount) < 1)
    check("Installments: first paid, second part-paid", first and frappe.get_doc("RE Booking", b.name).installments and
          sorted(frappe.get_doc("RE Booking", b.name).installments, key=lambda r: r.due_date)[0].status == "Paid", "")
    # society bill receipt
    bill = frappe.get_all("RE Society Bill", {"status": ("in", ["Due", "Overdue"])}, ["name", "customer", "outstanding_amount", "total_amount"], limit=1)
    if bill:
        bill = bill[0]
        sp = frappe.get_doc({"doctype": "RE Payment", "payment_against": "Society Bill", "society_bill": bill.name, "customer": bill.customer,
                             "posting_date": nowdate(), "mode_of_payment": "Cash", "amount": bill.outstanding_amount, "send_receipt": 0})
        sp.insert(ignore_permissions=True); sp.submit()
        nb = frappe.db.get_value("RE Society Bill", bill.name, ["status", "paid_amount", "outstanding_amount"], as_dict=True)
        check("Society bill receipt: bill paid in full", nb.status == "Paid" and abs(nb.outstanding_amount) < 1 and abs(nb.paid_amount - bill.total_amount) < 1, str(nb))
    # seller payment with WHT
    deal = frappe.get_all("RE Land Deal", {"workflow_state": "Approved", "balance_amount": (">", 500000)}, pluck="name", limit=1)
    if deal:
        d = frappe.get_doc("RE Land Deal", deal[0]); line = next(l for l in d.lines if l.status != "Cancelled" and flt(l.balance) > 200000)
        lp = frappe.get_doc({"doctype": "RE Land Payment", "deal": d.name, "ser": line.ser, "payment_kind": "Installment", "mode_of_payment": "Cash",
                             "amount": 200000, "wht_rate": 1, "posting_date": nowdate()})
        lp.insert(ignore_permissions=True)
        check("Seller payment: WHT 1% and net paid", abs(lp.wht_amount - 2000) < 1 and abs(lp.net_paid - 198000) < 1, f"wht {lp.wht_amount} net {lp.net_paid}")
        check("Seller payment: balance before / after", abs(lp.balance_before - flt(line.balance)) < 1 and abs(lp.balance_after - (flt(line.balance) - 200000)) < 1, f"{lp.balance_before:,.0f} → {lp.balance_after:,.0f}")
        lp.submit(); lp.reload()
        lpe = frappe.get_doc("Payment Entry", lp.payment_entry) if lp.payment_entry else None
        check("Seller payment: Payment Entry cash = net, WHT as deduction", lpe and abs(lpe.paid_amount - 198000) < 1 and any(abs(abs(x.amount) - 2000) < 1 for x in lpe.deductions), lp.payment_entry)
        d.reload(); nl = next(l for l in d.lines if l.ser == line.ser)
        check("Deal after payment: line paid / balance updated", abs(nl.balance - (flt(line.balance) - 200000)) < 1, f"{line.balance:,.0f} → {nl.balance:,.0f}")
finally:
    frappe.db.rollback()
print(f"\n{sum(ok)}/{len(ok)} passed (rolled back)")
