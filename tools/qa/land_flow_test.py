"""End-to-end land acquisition QA (rolled back): master data → deal → token → approval → payments with WHT → extension →
amendments → plot adjustment → registry → transfer costs → capitalisation, checking every calculation and the GL each
step posts. Nothing is kept: the whole run is one transaction rolled back at the end (PDFs and background jobs stubbed).

    cd sites && ../env/bin/python ../apps/realestate/tools/qa/land_flow_test.py
"""
import json

import frappe

frappe.init("realestate", sites_path=".")
frappe.connect()
frappe.set_user("Administrator")

from frappe.model.workflow import apply_workflow  # noqa: E402
from frappe.utils import add_days, flt, nowdate  # noqa: E402

import realestate.documents as documents  # noqa: E402
from realestate import land_accounts as A  # noqa: E402
from realestate import land_calc as L  # noqa: E402
from realestate import land_setup  # noqa: E402

documents.generate = lambda *a, **k: {}  # no PDFs on disk for a rolled-back run
frappe.enqueue = lambda *a, **k: None
frappe.flags.mute_emails = True

ok: list[bool] = []


def check(label, cond, detail=""):
	ok.append(bool(cond))
	print(("  PASS " if cond else "  FAIL ") + label + (f"  [{detail}]" if detail and not cond else ""))


def near(a, b, tol=1.0):
	return abs(flt(a) - flt(b)) <= tol


def gl(voucher_no):
	out: dict[str, list[float]] = {}
	for g in frappe.get_all("GL Entry", {"voucher_no": voucher_no, "is_cancelled": 0}, ["account", "debit", "credit"]):
		r = out.setdefault(g.account, [0.0, 0.0])
		r[0] += flt(g.debit)
		r[1] += flt(g.credit)
	return out


def throws(fn, needle=""):
	try:
		fn()
	except Exception as e:  # noqa: BLE001
		frappe.db.rollback(save_point="qa_sp")
		return needle.lower() in str(e).lower()
	frappe.db.rollback(save_point="qa_sp")
	return False


def line(deal, ser):
	return next(r for r in deal.lines if r.ser == ser)


s = A.settings()
CWIP, CRED, WHT = s.land_cwip_account, s.land_creditors_account, s.land_wht_account
MS = flt(s.land_marla_sqft) or 272
PROJECT = frappe.get_all("RE Project", pluck="name", limit=1)[0]
recon0 = A.reconciliation()
RATE = 5_000_000  # per Kanal

try:
	print("1. Master data")
	owners = {}
	for key, name, cnic in (("A", "QA Owner Alpha", "35202-9000001-1"), ("B", "QA Owner Bravo", "35202-9000002-3"), ("C", "QA Owner Charlie", "")):
		o = frappe.get_doc({"doctype": "RE Land Owner", "owner_name": name, "relation": "S/O", "father_name": "QA Father", "cnic": cnic,
							"bank_name": "HBL" if key != "C" else None, "iban": "PK00HABB0000000000000001" if key == "A" else None}).insert()
		o.reload()
		owners[key] = o
	sup = frappe.db.get_value("Supplier", owners["A"].supplier, ["supplier_group", "supplier_name"], as_dict=True)
	check("Owner → Supplier created in the Land Owners group", owners["A"].supplier and sup and sup.supplier_group == frappe.db.get_value("Supplier Group", {"name": ("like", "%Land Owner%")}, "name"), str(sup))
	check("Supplier group posts to Creditors - Land Owners", frappe.db.get_value("Party Account", {"parent": sup.supplier_group, "parenttype": "Supplier Group"}, "account") == CRED)

	parcel = frappe.get_doc({"doctype": "RE Land Parcel", "khasra_nos": "QA-901", "project": PROJECT, "mauza": "QA Mauza", "area_kanal": 12, "area_marla": 0,
							 "owners": [{"land_owner": owners["A"].name, "share_kanal": 6}, {"land_owner": owners["B"].name, "share_kanal": 4}]}).insert()
	check("Khasra area 12K = 12×20×272 sqft", near(parcel.area_sqft, 12 * 20 * MS), parcel.area_sqft)
	check("Co-owner shares 50% / 33.33%", near(parcel.owners[0].share_pct, 50, 0.01) and near(parcel.owners[1].share_pct, 33.3333, 0.01),
		  [o.share_pct for o in parcel.owners])
	frappe.db.savepoint("qa_sp")
	check("Shares above the fard are refused", throws(lambda: (parcel.append("owners", {"land_owner": owners["C"].name, "share_kanal": 3}), parcel.save()), "exceed"))
	parcel.reload()

	print("2. Deal and owner-line check")
	deal = frappe.get_doc({
		"doctype": "RE Land Deal", "deal_date": nowdate(), "description": "QA land flow", "project": PROJECT, "rate_unit": "Kanal", "default_rate": RATE,
		"token_amount": 1_000_000, "token_date": nowdate(), "agreement_amount": 3_000_000, "agreement_date": add_days(nowdate(), 10),
		"installments": 2, "first_installment_date": add_days(nowdate(), 40), "installment_months": 1, "registry_deadline": add_days(nowdate(), 120),
		"lines": [{"land_owner": owners["A"].name, "parcel": parcel.name, "kanal": 6, "unit": "Kanal", "rate": RATE},
				  {"land_owner": owners["B"].name, "parcel": parcel.name, "kanal": 3, "marla": 10, "unit": "Kanal", "rate": RATE},
				  {"land_owner": owners["C"].name, "parcel": parcel.name, "kanal": 1, "unit": "Kanal", "rate": RATE}],
	})
	m = land_setup.deal_masters(PROJECT, json.dumps([dict(idx=i + 1, **{k: r.get(k) for k in ("land_owner", "parcel", "kanal", "marla", "unit")}) for i, r in enumerate(deal.lines)]))
	kinds = {(i["kind"], i["idx"]) for i in m["issues"]}
	check("Pre-check: C not on the fard (with an Add-to-fard fix)", ("not_on_fard", 3) in kinds and any(i.get("fix") for i in m["issues"] if i["kind"] == "not_on_fard"), m["issues"])
	check("Pre-check: C has no CNIC, no bank", ("owner_cnic", 3) in kinds and ("owner_bank", 3) in kinds)
	check("Pre-check: A and B clean", not any(i["idx"] in (1, 2) and i["level"] != "info" for i in m["issues"]), m["issues"])
	r = land_setup.add_to_fard(parcel.name, owners["C"].name, L.to_sqft(1, 0, ms=MS))
	parcel.reload()
	check("Add to fard: C recorded with 1K", r["added"] and any(o.land_owner == owners["C"].name and o.share_kanal == 1 for o in parcel.owners))
	deal.insert()
	a, b, c = (line(deal, n) for n in (1, 2, 3))
	check("Due A = 6K × 5,000,000 = 30,000,000", near(a.due_amount, 30_000_000), a.due_amount)
	check("Due B = 3K-10M × 5,000,000 = 17,500,000", near(b.due_amount, 17_500_000), b.due_amount)
	check("Deal area 10K-10M, due 52,500,000", deal.total_kanal == 10 and flt(deal.total_marla) == 10 and near(deal.due_amount, 52_500_000), (deal.deal_area_display, deal.due_amount))
	check("Share % of deal (A 57.14%)", near(a.share_pct, 6 / 10.5 * 100, 0.01), a.share_pct)
	check("Owner type MULTI", deal.land_owners_type == "MULTI")
	frappe.db.savepoint("qa_sp")
	check("Seller above their fard share refused", throws(lambda: (setattr(line(deal, 2), "kanal", 4), setattr(line(deal, 2), "marla", 5), deal.save()), "per fard"))
	deal.reload()
	frappe.db.savepoint("qa_sp")
	check("Agreed total mismatch refused", throws(lambda: (setattr(deal, "contract_total", 50_000_000), deal.save()), "agreed total"))
	deal.reload()

	n = deal.make_schedule()
	deal.reload()
	per = {}
	for row in deal.schedule:
		per[row.ser] = per.get(row.ser, 0) + flt(row.amount)
	check("Seller schedules add up to each owner's due", all(near(per.get(x.ser), x.due_amount, 2) for x in deal.lines), per)
	tok = sum(flt(r.amount) for r in deal.schedule if "oken" in (r.label or ""))
	check("Token split across owners = 1,000,000", near(tok, 1_000_000, 3), tok)

	def pay(ser, amount, kind="Installment", wht_rate=0, mode="Cash"):
		p = frappe.get_doc({"doctype": "RE Land Payment", "deal": deal.name, "ser": ser, "payment_kind": kind, "mode_of_payment": mode,
							"amount": amount, "wht_rate": wht_rate, "posting_date": nowdate()}).insert()
		p = apply_workflow(p, "Submit for Approval") if p.approval_required else p
		p = apply_workflow(p, "Approve" if p.workflow_state == "Pending Approval" else "Pay")
		p.reload()
		deal.reload()
		return p

	print("3. Token before approval (advance)")
	frappe.db.savepoint("qa_sp")
	check("Installment before approval refused", throws(lambda: pay(1, 100_000), "only the token"))
	deal.reload()
	t = pay(1, 500_000, "Token")
	g = gl(t.payment_entry)
	check("Token PE: Dr Creditors 500,000 / Cr cash", near(g.get(CRED, [0])[0], 500_000) and near(sum(v[1] for k, v in g.items() if k != CRED), 500_000), g)
	check("Token is an unallocated advance (no invoice yet)", not frappe.get_all("Payment Entry Reference", {"parent": t.payment_entry}))
	check("Deal before approval: A paid 500,000", near(line(deal, 1).paid_amount, 500_000), line(deal, 1).paid_amount)
	check("Reconciliation still matches after an advance", A.reconciliation()["matches"], A.reconciliation()["difference"])

	print("4. Approval → purchase invoice per owner")
	apply_workflow(deal, "Submit for Approval")
	deal.reload()
	deal = apply_workflow(deal, "Approve")
	deal.reload()
	for x in deal.lines:
		pi = frappe.get_doc("Purchase Invoice", x.purchase_invoice) if x.purchase_invoice else None
		gp = gl(pi.name) if pi else {}
		check(f"Ser {x.ser}: PI {pi and pi.name} = due {x.due_amount:,.0f}; Dr CWIP / Cr Creditors",
			  pi and near(pi.grand_total, x.due_amount) and near(gp.get(CWIP, [0])[0], x.due_amount) and near(gp.get(CRED, [0, 0])[1], x.due_amount)
			  and pi.supplier == x.supplier and pi.re_land_ser == x.ser, gp)
	a = line(deal, 1)
	check("A balance = 30,000,000 − 500,000 token", near(a.balance, 29_500_000), a.balance)
	check("Supplier ledger A = deal balance A", near(A.owner_balance(a.supplier), a.balance), (A.owner_balance(a.supplier), a.balance))
	pi_out = flt(frappe.db.get_value("Purchase Invoice", a.purchase_invoice, "outstanding_amount"))
	check("Token advance allocated to A's invoice (AP aging = deal balance)", near(pi_out, a.balance), f"PI outstanding {pi_out:,.0f} vs balance {a.balance:,.0f}")
	frappe.db.savepoint("qa_sp")
	check("Approved deal: rate locked", throws(lambda: (setattr(line(deal, 1), "rate", 6_000_000), deal.save()), "cannot change"))
	deal.reload()
	check("Reconciliation matches after approval", A.reconciliation()["matches"], A.reconciliation()["difference"])

	print("5. Seller payment with WHT (above the approval limit)")
	before = line(deal, 1).balance
	p = pay(1, 6_000_000, "Installment", wht_rate=1)
	pe = frappe.get_doc("Payment Entry", p.payment_entry)
	g = gl(pe.name)
	check("Approval required above 5,000,000", p.approval_required == 1 and p.workflow_state == "Paid", (p.approval_required, p.workflow_state))
	check("WHT 1% = 60,000, net 5,940,000", near(p.wht_amount, 60_000) and near(p.net_paid, 5_940_000))
	check("PE: Dr Creditors 6,000,000 · Cr cash 5,940,000 · Cr WHT 60,000",
		  near(g.get(CRED, [0])[0], 6_000_000) and near(g.get(WHT, [0, 0])[1], 60_000) and near(pe.paid_amount, 5_940_000), g)
	check("A balance down by the gross 6,000,000", near(line(deal, 1).balance, before - 6_000_000), line(deal, 1).balance)
	frappe.db.savepoint("qa_sp")
	check("Over-payment refused", throws(lambda: pay(3, 99_000_000), "more than"))
	deal.reload()

	print("6. Extension (extra amount) on B")
	deal.request_extension(2, 300_000, add_days(nowdate(), 150), "QA: late registry")
	deal.reload()
	deal.decide_extension(deal.extensions[-1].name, 1)
	deal.reload()
	ext = deal.extensions[-1]
	b = line(deal, 2)
	check("Extension PI 300,000 (Dr extension account)", ext.purchase_invoice and near(gl(ext.purchase_invoice).get(s.land_extension_account or CWIP, [0])[0], 300_000))
	check("B net due = 17,500,000 + 300,000", near(b.net_due, 17_800_000) and near(b.extra_amount, 300_000), (b.net_due, b.extra_amount))
	check("Schedule gets the extension row", any(r.label == "Extension" and r.ser == 2 and near(r.amount, 300_000) for r in deal.schedule))

	print("7. Amendments: change share up (B) and down (C)")
	deal.request_amendment("Change Share", "QA: B buys 4K", 2, {"kanal": 4, "marla": 0})
	deal.reload()
	deal.decide_amendment(deal.amendments[-1].name, 1)
	deal.reload()
	b = line(deal, 2)
	inv = frappe.get_all("Purchase Invoice", {"re_land_deal": deal.name, "re_land_ser": 2, "docstatus": 1, "is_return": 0}, pluck="grand_total")
	check("B due 4K = 20,000,000; extra PI 2,500,000", near(b.due_amount, 20_000_000) and any(near(x, 2_500_000) for x in inv), (b.due_amount, inv))
	deal.request_amendment("Change Share", "QA: C sells 15M", 3, {"kanal": 0, "marla": 15})
	deal.reload()
	deal.decide_amendment(deal.amendments[-1].name, 1)
	deal.reload()
	c = line(deal, 3)
	dn = frappe.get_all("Purchase Invoice", {"re_land_deal": deal.name, "re_land_ser": 3, "docstatus": 1, "is_return": 1}, ["name", "grand_total"])
	check("C due 15M = 3,750,000; debit note −1,250,000", near(c.due_amount, 3_750_000) and dn and near(dn[0].grand_total, -1_250_000), (c.due_amount, dn))
	check("Debit note: Dr Creditors / Cr CWIP 1,250,000", dn and near(gl(dn[0].name).get(CRED, [0])[0], 1_250_000) and near(gl(dn[0].name).get(CWIP, [0, 0])[1], 1_250_000))
	check("C balance = new due (nothing paid)", near(c.balance, 3_750_000), c.balance)
	check("Supplier ledger C = deal balance C", near(A.owner_balance(c.supplier), c.balance), (A.owner_balance(c.supplier), c.balance))
	check("Reconciliation matches after amendments", A.reconciliation()["matches"], A.reconciliation()["difference"])

	print("8. Plot adjustment (A takes a plot)")
	plot = frappe.get_all("RE Plot", {"status": "Available", "project": PROJECT}, ["name", "list_price"], order_by="list_price asc", limit=1)[0]
	bal = line(deal, 1).balance
	pa = frappe.get_doc({"doctype": "RE Plot Adjustment", "deal": deal.name, "ser": 1, "posting_date": nowdate(), "plots": [{"plot": plot.name}]}).insert()
	pa = apply_workflow(pa, "Submit for Approval")
	pa = apply_workflow(pa, "Approve")
	pa.reload()
	deal.reload()
	rc = pa.plots[0].receipt
	je = frappe.db.get_value("RE Payment", rc, "journal_entry") if rc and frappe.get_meta("RE Payment").has_field("journal_entry") else None
	je = je or frappe.db.get_value("Journal Entry", {"re_land_deal": deal.name, "re_land_ser": 1, "docstatus": 1}, "name")
	gj = gl(je) if je else {}
	check(f"Applied = plot value {plot.list_price:,.0f}", near(pa.applied_amount, plot.list_price) and near(pa.remaining_payable, bal - plot.list_price))
	check("JE: Dr Creditors (owner) / Cr Debtors (customer)", je and near(gj.get(CRED, [0])[0], plot.list_price) and near(sum(v[1] for k, v in gj.items() if k != CRED), plot.list_price), gj)
	check("A adjusted / balance updated", near(line(deal, 1).adjusted_amount, plot.list_price) and near(line(deal, 1).balance, bal - plot.list_price))
	out1 = sum(flt(x) for x in frappe.get_all("Purchase Invoice", {"re_land_deal": deal.name, "re_land_ser": 1, "docstatus": 1}, pluck="outstanding_amount"))
	check("Adjustment allocated to A's invoice (AP aging = deal balance)", near(out1, line(deal, 1).balance), (out1, line(deal, 1).balance))
	si = frappe.db.get_value("RE Booking", pa.plots[0].booking, "sales_invoice")
	check("Plot booked to the owner, invoice settled", si and near(frappe.db.get_value("Sales Invoice", si, "outstanding_amount"), 0), si)
	check("Plot status no longer Available", frappe.db.get_value("RE Plot", plot.name, "status") != "Available")

	print("8b. Payment made straight from ERPNext (Accounts → Pay)")
	from erpnext.accounts.doctype.payment_entry.payment_entry import get_payment_entry
	b_bal = line(deal, 2).balance
	bpi = frappe.get_all("Purchase Invoice", {"re_land_deal": deal.name, "re_land_ser": 2, "docstatus": 1, "is_return": 0, "outstanding_amount": (">", 0)}, pluck="name")[0]
	dpe = get_payment_entry("Purchase Invoice", bpi, party_amount=1_000_000)
	dpe.mode_of_payment, dpe.reference_no, dpe.reference_date = "Cash", "QA-DIRECT", nowdate()
	dpe.insert()
	dpe.submit()
	deal.reload()
	check("Direct PE auto-tagged with deal / Ser 2", dpe.re_land_deal == deal.name and dpe.re_land_ser == 2, (dpe.re_land_deal, dpe.re_land_ser))
	check("Deal B balance picked up the direct payment", near(line(deal, 2).balance, b_bal - 1_000_000), (b_bal, line(deal, 2).balance))
	check("Reconciliation matches after a direct payment", A.reconciliation()["matches"], A.reconciliation()["difference"])

	print("9. Pay off, sign, register → Completed")
	for x in list(deal.lines):
		bal = line(deal, x.ser).balance
		if bal > 0.5:
			pay(x.ser, bal, "Final", wht_rate=1)
	check("Every owner balance 0", all(near(r.balance, 0) for r in deal.lines), [r.balance for r in deal.lines])
	open_pi = sum(flt(x) for x in frappe.get_all("Purchase Invoice", {"re_land_deal": deal.name, "docstatus": 1, "credit_to": CRED}, pluck="outstanding_amount"))
	check("No land-owner invoice left outstanding in AP", near(open_pi, 0), open_pi)
	parcel.reload()
	parcel.diligence_override, parcel.override_reason = 1, "QA run"
	parcel.save()
	deal.flags.ignore_permissions = True
	for x in deal.lines:
		x.signed, x.status = 1, "Registry Done"
	deal.witness_1_signed = deal.witness_2_signed = 1
	deal.save()
	deal.reload()
	check("Status Completed", deal.status == "Completed", deal.status)
	check("Khasra moved to Registry / Mutation Done", frappe.db.get_value("RE Land Parcel", parcel.name, "stage") == "Registry / Mutation Done")

	print("10. Transfer costs and capitalisation")
	added = deal.estimate_transfer_costs()
	deal.reload()
	check("Transfer costs estimated", added > 0 and deal.transfer_cost_total > 0, (added, deal.transfer_cost_total))
	posted = deal.post_transfer_costs()
	deal.reload()
	check("Transfer-cost PIs: Dr CWIP / Cr payee (not the land owners' creditors)",
		  posted and all(CRED not in gl(n) and CWIP in gl(n) for n in posted), posted)
	cwip_deal = flt(frappe.db.sql("""select sum(g.debit-g.credit) from `tabGL Entry` g where g.account=%s and g.is_cancelled=0 and g.voucher_no in
		(select name from `tabPurchase Invoice` where re_land_deal=%s and docstatus=1)""", (CWIP, deal.name))[0][0])
	je = deal.capitalise()
	gj = gl(je)
	check("Capitalisation JE = CWIP held for the deal", near(gj.get(s.land_cost_account, [0])[0], cwip_deal) and near(gj.get(CWIP, [0, 0])[1], cwip_deal), (cwip_deal, gj))
	expect = 30_000_000 + 20_000_000 + 3_750_000 + 300_000 + deal.transfer_cost_total
	check(f"Land cost = dues + extension + transfer costs = {expect:,.0f}", near(cwip_deal, expect), cwip_deal)
	frappe.db.savepoint("qa_sp")
	check("Second capitalisation refused", throws(lambda: frappe.get_doc("RE Land Deal", deal.name).capitalise(), "already"))
	wht_total = flt(frappe.db.sql("select sum(credit-debit) from `tabGL Entry` where account=%s and is_cancelled=0 and voucher_no in (select payment_entry from `tabRE Land Payment` where deal=%s and docstatus=1)", (WHT, deal.name))[0][0])
	wht_docs = sum(flt(x) for x in frappe.get_all("RE Land Payment", {"deal": deal.name, "docstatus": 1}, pluck="wht_amount"))
	check("WHT payable in GL = WHT on the payments", near(wht_total, wht_docs), (wht_total, wht_docs))
	r = A.reconciliation()
	check("Final reconciliation matches", r["matches"] and near(r["difference"], recon0["difference"]), (r["difference"], recon0["difference"]))
finally:
	frappe.db.rollback()
print(f"\n{sum(ok)}/{len(ok)} passed (rolled back)")
