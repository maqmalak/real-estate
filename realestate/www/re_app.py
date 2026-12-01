import frappe

no_cache = 1


def get_context(context):
	"""The React app on the production site (built by `npm run build` into public/frontend + this page). Signed-out
	visitors get the app's own login screen; the plot owners' portal works signed out."""
	context.no_cache = 1
	context.re_site = frappe.local.site
	return context
