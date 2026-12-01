app_name = "realestate"
app_title = "Real Estate"
app_publisher = "MicroMax"
app_description = "Housing scheme management: site map, plots, bookings, installments, society bills, CRM with WhatsApp"
app_email = "maqmalak@gmail.com"
app_license = "mit"

required_apps = ["erpnext", "crm", "whatsapp"]

app_include_js = ["/assets/realestate/js/re_engage.js"]
app_include_css = ["/assets/realestate/css/realestate.css"]

doctype_js = {
	"Customer": "public/js/party_engage.js",
	"CRM Lead": "public/js/party_engage.js",
	"CRM Deal": "public/js/party_engage.js",
	"Task": "public/js/task.js",
}

after_install = "realestate.setup.after_install"
after_migrate = "realestate.setup.after_migrate"

# mock-mode Graph API patch (per site, checked on each call)
before_request = ["realestate.whatsapp.mock.install"]
before_job = ["realestate.whatsapp.mock.install"]

extend_doctype_class = {"WhatsApp Message": "realestate.whatsapp.location.LocationMessageMixin"}

doc_events = {
	"WhatsApp Message": {
		"validate": "realestate.whatsapp.inbox.link_party",
		"after_insert": "realestate.whatsapp.inbox.on_message",
	},
	"CRM Call Log": {
		"after_insert": "realestate.whatsapp.calls.on_call_log",
		"on_update": "realestate.whatsapp.calls.on_call_log_update",
	},
	"CRM Deal": {
		"on_update": "realestate.crm.on_deal_update",
	},
	"Task": {
		"validate": "realestate.maintenance.sync_priority",
		"on_update": "realestate.maintenance.on_task_update",
	},
	"Customer": {"validate": "realestate.identity.validate_customer"},
	"CRM Lead": {"validate": "realestate.identity.validate_lead"},
	# land acquisition <-> project: khasras under each plot / block (realestate.land_link)
	**{dt: {"on_update": "realestate.land_link.refresh_doc"} for dt in ("RE Land Parcel", "RE Land Deal", "RE Land Case", "RE Block")},
	"RE Plot": {"on_update": "realestate.land_link.refresh_doc", "after_delete": "realestate.land_link.refresh_summaries"},
	**{dt: {"on_trash": "realestate.audit.keep_financial_records"} for dt in (
		"Sales Invoice", "Payment Entry", "Journal Entry", "Purchase Invoice", "Purchase Receipt", "Purchase Order", "Stock Entry",
		"Dunning", "Asset", "RE Booking", "RE Payment", "RE Plot Transfer", "RE Booking Cancellation", "RE Plot Merge",
		"RE Surcharge Waiver", "RE Re-allotment")},
	# keeps the audit guard above; cancelling a commission's Payment Entry makes the commission payable again
	# a payment made straight from ERPNext against a land owner's invoice is tagged with its deal and refreshes it
	"Payment Entry": {"on_trash": "realestate.audit.keep_financial_records",
					  "before_validate": "realestate.land_accounts.tag_payment_entry",
					  "on_submit": "realestate.land_accounts.refresh_tagged_deal",
					  "on_cancel": ["realestate.commissions.on_payment_entry_cancel", "realestate.land_accounts.refresh_tagged_deal"]},
}

# plot merge: the merged-away plots leave the khasra / deal plot lists (kept with the audit guard above)
doc_events["RE Plot Merge"] = {**doc_events.get("RE Plot Merge", {}), "on_submit": "realestate.land_link.refresh_summaries",
							   "on_cancel": "realestate.land_link.refresh_summaries"}
doc_events["RE Block"] = {**doc_events.get("RE Block", {}), "after_delete": "realestate.land_link.refresh_summaries"}
# land deal: every saved change to its terms becomes a numbered revision (realestate.land_revisions)
doc_events["RE Land Deal"] = {**doc_events.get("RE Land Deal", {}),
							  "on_update": ["realestate.land_link.refresh_doc", "realestate.land_revisions.record"],
							  "on_trash": "realestate.land_revisions.on_trash"}
# booking: also warn (or block) when the plot's land is not clear — merged so the audit guard above stays
doc_events["RE Booking"] = {**doc_events.get("RE Booking", {}), "validate": "realestate.land_link.booking_title_check"}

scheduler_events = {
	"cron": {
		"* * * * *": [
			"realestate.whatsapp.mock.progress_statuses",
			"realestate.whatsapp.channel.sms_fallback_for_failed",
		],
	},
	"daily": [
		"realestate.tasks.daily",
		"realestate.tasks.phase_b_daily",
		"realestate.maintenance.generate_planned_tasks",
		"realestate.maintenance.mark_overdue",
		"realestate.land_api.daily_reminders",  # land: seller dues, registry / possession dates, court hearings
		"realestate.land_link.daily",  # khasras under every plot / block, title status (safety net for the save hooks)
		"realestate.demo.daily.scheduled",  # demo only: a live day of activity (no-op unless mock mode + demo project)
	],
}




permission_query_conditions = {
	"RE Booking": "realestate.permissions.booking_query",
	"RE Payment": "realestate.permissions.payment_query",
	"RE Site Visit": "realestate.permissions.agent_query",
	"RE Conversation": "realestate.permissions.agent_query",
	"RE Commission": "realestate.permissions.agent_query",
	"RE Plot Transfer": "realestate.permissions.owner_query",
	"RE Booking Cancellation": "realestate.permissions.owner_query",
	"Customer": "realestate.permissions.party_query",
	"RE Society Bill": "realestate.permissions.society_bill_query",
	"CRM Lead": "realestate.permissions.party_query",
	"CRM Deal": "realestate.permissions.party_query",
}
has_permission = {
	"RE Booking": "realestate.permissions.booking_has_permission",
	"Customer": "realestate.permissions.party_has_permission",
	"CRM Lead": "realestate.permissions.party_has_permission",
	"CRM Deal": "realestate.permissions.party_has_permission",
}

jinja = {
	"methods": [
		"realestate.documents.qr_svg",
		"realestate.documents.plot_svg",
		"realestate.documents.verify_url",
		"realestate.documents.society_dues",
		"realestate.doc_ur.ur",
		"realestate.doc_ur.ur_date",
		"realestate.doc_ur.ur_money",
		"realestate.doc_ur.ur_ltr",
		"realestate.land_reports.owner_statement",
	],
}

export_python_type_annotations = True

# React "Connections" tab: add schema-discovered links (RE DocTypes have no desk dashboard definitions) — this site only
override_whitelisted_methods = {"mm_core.connections.get_connections": "realestate.connections.get_connections"}


# ---------------------------------------------------------------- production URLs (deploy/, React built into the app)
# realestate.micromaxonline.uk/re   → the React app (www/re_app.html, built by `npm run build` in frontend/)
# realestate.micromaxonline.uk/app  → the Frappe desk; /apps is a friendly alias for it
# The React app also owns these top-level paths (its accounting, purchase, masters … screens): a reload or a shared
# link to any of them opens the app too. /app, /api, /assets, /files, /login and the rest stay Frappe's.
RE_APP_ROUTES = (
	"re", "portal", "accounting", "purchase", "selling", "masters", "crm", "hr", "payroll", "import", "export", "analytics",
	"reports", "inventory", "admin", "settings", "todos", "dashboard", "account", "support", "subcontracting", "quality",
	"projects", "production", "pos", "hospital", "home", "education", "asset-management", "approvals",
)
website_route_rules = [r for p in RE_APP_ROUTES for r in (
	{"from_route": f"/{p}", "to_route": "re_app"},
	{"from_route": f"/{p}/<path:app_path>", "to_route": "re_app"},
)]
website_redirects = [
	{"source": "/", "target": "/re", "redirect_http_status": 302},      # the bare domain opens the real-estate app
	{"source": "/apps", "target": "/app", "redirect_http_status": 302},  # /apps → Frappe desk
]
