"""Server-side helpers for deploy/ scripts (run with `bench --site … execute realestate.production.…`)."""
import os

import frappe
from frappe.utils.password import update_password


def set_all_passwords():
	"""Give every enabled user the password in $USERS_PASSWORD (deploy/set-passwords.sh asks for it, hidden).
	Administrator only with $INCLUDE_ADMINISTRATOR=1. Their sessions are logged out."""
	pwd = os.environ.get("USERS_PASSWORD") or ""
	if len(pwd) < 8:
		frappe.throw("USERS_PASSWORD must be set (at least 8 characters).")
	skip = {"Guest"} if os.environ.get("INCLUDE_ADMINISTRATOR") == "1" else {"Guest", "Administrator"}
	users = [u for u in frappe.get_all("User", {"enabled": 1}, pluck="name") if u not in skip]
	for user in users:
		update_password(user, pwd, logout_all_sessions=True)
	frappe.db.commit()
	print(f"{len(users)} user(s) updated")


def configure_site():
	"""deploy/install-production.sh: point the development data's URLs at this domain ($BASE_URL) and set demo mode
	($DEMO_JOBS: 1 keeps RE Settings mock mode — daily demo activity, mock WhatsApp; 0 switches it off for a live company)."""
	base = (os.environ.get("BASE_URL") or "").rstrip("/")
	s = frappe.get_single("RE Settings")
	changed = []
	if base and s.meta.has_field("webhook_url"):
		url = f"{base}/api/method/realestate.whatsapp.webhook.handler"
		if s.webhook_url != url:
			s.webhook_url = url
			changed.append(f"WhatsApp webhook → {url}")
	if os.environ.get("DEMO_JOBS") == "0" and s.get("mock_mode"):
		s.mock_mode = 0
		changed.append("mock mode off (no demo days, real gateways)")
	if changed:
		s.flags.ignore_mandatory = True
		s.save(ignore_permissions=True)
		frappe.db.commit()
	print("RE Settings:", "; ".join(changed) or "nothing to change", f"· mock mode {'on' if s.get('mock_mode') else 'off'}")
