import frappe
from frappe import _
from frappe.model.document import Document


class RELandDealRevision(Document):
	"""A numbered revision of a land deal's terms: who changed what and when, with a snapshot (realestate.land_revisions).
	Written by the system on every saved change; never edited or deleted."""

	def on_trash(self):
		if not frappe.flags.in_test:
			frappe.throw(_("Deal revisions are the deal's history and cannot be deleted"))
