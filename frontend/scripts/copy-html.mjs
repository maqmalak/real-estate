// After `vite build`: copy the built index.html to realestate/www/re_app.html so Frappe serves the React app on the
// production site (hooks.py → website_route_rules sends /re/*, /accounting/*, /purchase/* … there). Jinja fills in the
// session's CSRF token and the site name (Socket.IO namespace) on every request.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const built = resolve(here, "../../realestate/public/frontend/index.html");
const target = resolve(here, "../../realestate/www/re_app.html");
const html = readFileSync(built, "utf8");
if (!html.includes("<!-- frappe-boot -->")) throw new Error("index.html has no <!-- frappe-boot --> marker");
writeFileSync(target, html.replace(
  "<!-- frappe-boot -->",
  "<script>window.csrf_token = '{{ frappe.session.csrf_token }}'; window.re_site = '{{ re_site }}';</script>",
));
console.log("wrote", target);
