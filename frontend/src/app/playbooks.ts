/**
 * Playbooks: a module's usual flow as numbered steps, shown when hovering its icon on the Desktop (/home) and on the
 * real-estate home (/re/home). Keyed by app id (Desktop tiles) and, for /re/home, mapped from each page's path.
 */
export interface Playbook {
  title: string;
  steps: { label: string; to: string }[];
}

/** Each module's usual flow, shown as numbered steps when hovering its card. Others use their sidebar links. */
export const PLAYBOOKS: Record<string, Playbook> = {
  dashboard: { title: "Executive Summary first", steps: [
    { label: "Executive Summary", to: "/dashboard" }, { label: "Accounts", to: "/analytics/accounts" },
    { label: "Sales", to: "/re/insights" }, { label: "Purchases", to: "/analytics/suite/purchase" },
    { label: "Assets", to: "/analytics/assets" }, { label: "Financial Statements", to: "/analytics/financials" }] },
  selling: { title: "Order to cash", steps: [
    { label: "Quotation", to: "/selling/quotations" }, { label: "Sales Order", to: "/selling/sales-orders" },
    { label: "Delivery Note", to: "/selling/delivery-notes" }, { label: "Sales Invoice", to: "/selling/sales-invoices" },
    { label: "Receive payment", to: "/accounting/payment-entries" }] },
  purchase: { title: "Procure to pay", steps: [
    { label: "Material Request", to: "/import/material-requests" }, { label: "Request for Quotation", to: "/import/rfqs" },
    { label: "Purchase Order", to: "/import/purchase-orders" }, { label: "Purchase Receipt", to: "/purchase/receipts" },
    { label: "Purchase Invoice", to: "/purchase/invoices" }, { label: "Pay supplier", to: "/accounting/payment-entries" }] },
  accounting: { title: "Record to report", steps: [
    { label: "Journal Entries", to: "/accounting/journal-entries" }, { label: "Payment Entries", to: "/accounting/payment-entries" },
    { label: "General Ledger", to: "/accounting/reports/general-ledger" }, { label: "Trial Balance", to: "/accounting/reports/trial-balance" },
    { label: "Profit and Loss", to: "/accounting/reports/profit-and-loss" }, { label: "Balance Sheet", to: "/accounting/reports/balance-sheet" }] },
  stock: { title: "Inventory flow", steps: [
    { label: "Items", to: "/masters/items" }, { label: "Stock Entries", to: "/inventory/stock-entries" },
    { label: "Stock levels", to: "/inventory/stock" }, { label: "Stock Ledger", to: "/inventory/reports/stock-ledger" }] },
  crm: { title: "Lead to deal", steps: [
    { label: "Leads", to: "/crm/leads" }, { label: "Follow-ups", to: "/crm/follow-ups" }, { label: "Tasks", to: "/crm/tasks" }] },
  // real estate and land: the order the work is done in
  "re-help": { title: "Learn the system", steps: [{ label: "Process flow & DFD", to: "/re/help?tab=guides" }, { label: "Getting started manual", to: "/re/help?m=getting-started" }, { label: "Land Manager manual", to: "/re/help?m=land-manager" }, { label: "Sales manual", to: "/re/help?m=sales" }, { label: "Accounts manual", to: "/re/help?m=accounts" }, { label: "Admin manual", to: "/re/help?m=admin" }] },
  "re-insights": { title: "Read the numbers", steps: [{ label: "Insights", to: "/re/insights" }, { label: "Dashboard", to: "/re" }, { label: "Land Overview", to: "/re/land" }, { label: "Reports", to: "/re/reports" }] },
  "re-land": { title: "Khasra to registry", steps: [{ label: "Add khasras & co-owners", to: "/re/d/re-land-parcel" }, { label: "Due diligence", to: "/re/land/legal" }, { label: "Land deal (iqrar nama)", to: "/re/d/re-land-deal" }, { label: "Pay sellers", to: "/re/land/payments" }, { label: "Plots in lieu", to: "/re/d/re-plot-adjustment" }, { label: "Land bank & registry", to: "/re/land" }, { label: "Land reports", to: "/re/reports?r=Land%20Purchase%20Status" }] },
  "re-land-reports": { title: "Land reports, most used first", steps: [{ label: "Land Purchase Status", to: "/re/reports?r=Land%20Purchase%20Status" }, { label: "Seller Payments Due", to: "/re/reports?r=Seller%20Payments%20Due" }, { label: "Land Owners Trial Balance", to: "/re/reports?r=Land%20Owners%20Trial%20Balance" }, { label: "Land Payables Aging", to: "/re/reports?r=Land%20Payables%20Aging" }, { label: "Land Cost per Kanal", to: "/re/reports?r=Land%20Cost%20per%20Kanal" }, { label: "Pending Registry and Mutation", to: "/re/reports?r=Pending%20Registry%20and%20Mutation" }, { label: "Litigation Register", to: "/re/reports?r=Litigation%20Register" }, { label: "Land Title Register", to: "/re/reports?r=Land%20Title%20Register" }] },
  "re-land-parcels": { title: "Khasra to acquired", steps: [{ label: "New khasra from the fard", to: "/re/d/re-land-parcel/new" }, { label: "Co-owners & shares", to: "/re/d/re-land-owner" }, { label: "Due diligence checks", to: "/re/land/legal" }, { label: "Into a land deal", to: "/re/d/re-land-deal" }, { label: "Pipeline on the map", to: "/re/land" }] },
  "re-land-deals": { title: "Deal to approval", steps: [{ label: "New land deal", to: "/re/d/re-land-deal/new" }, { label: "Owner lines & cost sheet", to: "/re/d/re-land-deal" }, { label: "Transfer cost rates", to: "/re/d/re-transfer-cost-rate" }, { label: "Submit for approval", to: "/re/operations?tab=approvals" }, { label: "Seller schedules", to: "/re/land/payments" }] },
  "re-land-sellers": { title: "Owed to paid", steps: [{ label: "Who is owed", to: "/re/land/payments" }, { label: "Record a payment", to: "/re/d/re-land-payment/new" }, { label: "Approve above the limit", to: "/re/operations?tab=approvals" }, { label: "Plots instead of cash", to: "/re/d/re-plot-adjustment" }, { label: "Owners trial balance", to: "/re/reports" }] },
  "re-land-payments": { title: "Cheque to ledger", steps: [{ label: "New seller payment", to: "/re/d/re-land-payment/new" }, { label: "Withholding tax", to: "/re/d/re-land-payment" }, { label: "Approval", to: "/re/operations?tab=approvals" }, { label: "Payment Entries", to: "/accounting/payment-entries" }, { label: "Seller balances", to: "/re/land/payments" }] },
  "re-land-adjust": { title: "Plots in lieu of cash", steps: [{ label: "Owner balance", to: "/re/land/payments" }, { label: "Pick a plot", to: "/re/plots" }, { label: "New plot adjustment", to: "/re/d/re-plot-adjustment/new" }, { label: "Posted to the owner", to: "/re/d/re-land-owner" }] },
  "re-land-owners": { title: "Seller records", steps: [{ label: "Land owners", to: "/re/d/re-land-owner" }, { label: "Their khasras", to: "/re/d/re-land-parcel" }, { label: "Their deals", to: "/re/d/re-land-deal" }, { label: "Balances & payments", to: "/re/land/payments" }] },
  "re-land-legal": { title: "Checks before paying", steps: [{ label: "Due diligence board", to: "/re/land/legal" }, { label: "Khasra records", to: "/re/d/re-land-parcel" }, { label: "Court cases", to: "/re/d/re-land-case" }, { label: "Hold or clear the deal", to: "/re/d/re-land-deal" }] },
  "re-land-cases": { title: "Dispute to decision", steps: [{ label: "New court case", to: "/re/d/re-land-case/new" }, { label: "Hearings", to: "/re/d/re-land-case" }, { label: "Due diligence", to: "/re/land/legal" }, { label: "Disputed land on the map", to: "/re/land" }] },
  "re": { title: "The society at a glance", steps: [{ label: "Today", to: "/re/today" }, { label: "Dashboard", to: "/re" }, { label: "Society map", to: "/re/map" }, { label: "Insights", to: "/re/insights" }, { label: "Reports", to: "/re/reports" }] },
  "re-map": { title: "Map to booking", steps: [{ label: "Society map", to: "/re/map" }, { label: "Available plots", to: "/re/plots" }, { label: "Plot records", to: "/re/d/re-plot" }, { label: "Map import", to: "/re/d/re-map-import" }, { label: "Infrastructure", to: "/re/d/re-map-feature" }] },
  "re-plots": { title: "Plot to installment", steps: [{ label: "Choose a plot", to: "/re/plots" }, { label: "Customer", to: "/re/customers" }, { label: "Booking & plan", to: "/re/d/re-booking/new" }, { label: "Receipt", to: "/re/d/re-payment/new" }, { label: "Allotment letter", to: "/re/documents" }] },
  "re-operations": { title: "After the sale", steps: [{ label: "Approvals", to: "/re/operations?tab=approvals" }, { label: "Transfers", to: "/re/d/re-plot-transfer" }, { label: "Cancellations", to: "/re/d/re-booking-cancellation" }, { label: "Re-allotments", to: "/re/d/re-re-allotment" }, { label: "Plot merges", to: "/re/d/re-plot-merge" }, { label: "Commissions", to: "/re/d/re-commission" }] },
  "re-collections": { title: "Due to collected", steps: [{ label: "Bookings due", to: "/re/d/re-booking" }, { label: "Receive a receipt", to: "/re/d/re-payment/new" }, { label: "Reminders", to: "/re/d/re-reminder-log" }, { label: "Surcharges", to: "/re/d/re-surcharge" }, { label: "Recovery reports", to: "/re/reports" }] },
  "re-society": { title: "Bill to collection", steps: [{ label: "Charge heads", to: "/re/d/re-charge-head" }, { label: "Monthly bills", to: "/re/d/re-society-bill" }, { label: "Bulk collection", to: "/re/society/collect" }, { label: "Maintenance plans", to: "/re/d/re-maintenance-plan" }, { label: "Infrastructure", to: "/re/d/re-map-feature" }] },
  "re-crm": { title: "Lead to booking", steps: [{ label: "WhatsApp inbox", to: "/re/inbox" }, { label: "Leads & deals", to: "/crm" }, { label: "Site visits", to: "/re/d/re-site-visit" }, { label: "Broadcasts", to: "/re/d/re-broadcast" }, { label: "Book a plot", to: "/re/plots" }] },
  "re-development": { title: "Budget to asset", steps: [{ label: "Cost heads & budgets", to: "/re/development" }, { label: "Material requests", to: "/import/material-requests" }, { label: "Purchase orders", to: "/import/purchase-orders" }, { label: "Receive into store", to: "/purchase/receipts" }, { label: "Stock issues", to: "/inventory/stock-entries" }, { label: "Assets", to: "/re/assets" }] },
  "re-documents": { title: "Generate to vault", steps: [{ label: "Documents", to: "/re/documents" }, { label: "Generated versions", to: "/re/d/re-generated-document" }, { label: "Vault", to: "/re/d/re-vault-document" }] },
  "re-reports": { title: "Pick, preview, export", steps: [{ label: "Report centre", to: "/re/reports" }, { label: "Insights", to: "/re/insights" }, { label: "Dashboard", to: "/re" }] },
};

// extra flows used only on /re/home
Object.assign(PLAYBOOKS, {
  "re-today": { title: "Start of the day", steps: [{ label: "Today's visits & follow-ups", to: "/re/today" }, { label: "WhatsApp inbox", to: "/re/inbox" }, { label: "Receive a receipt", to: "/re/d/re-payment/new" }, { label: "Approvals", to: "/re/operations?tab=approvals" }, { label: "Dashboard", to: "/re" }] },
  "re-customers": { title: "Owner to statement", steps: [{ label: "Customers", to: "/re/customers" }, { label: "Their bookings", to: "/re/d/re-booking" }, { label: "Receipts", to: "/re/d/re-payment" }, { label: "Society bills", to: "/re/d/re-society-bill" }, { label: "Documents", to: "/re/documents" }] },
  "re-quality": { title: "Test to non-conformance", steps: [{ label: "Receive material", to: "/purchase/receipts" }, { label: "Inspect at receipt", to: "/quality/inspections/new" }, { label: "Inspection templates", to: "/quality/templates" }, { label: "QA/QC analysis", to: "/quality" }] },
  "re-setup": { title: "Set up the scheme", steps: [{ label: "Project", to: "/re/d/re-project" }, { label: "Blocks", to: "/re/d/re-block" }, { label: "Plot sizes & prices", to: "/re/d/re-plot-size" }, { label: "Plot records", to: "/re/d/re-plot" }, { label: "Payment plans", to: "/re/d/re-payment-plan" }, { label: "Users & roles", to: "/re/settings/users" }] },
} satisfies Record<string, Playbook>);

/** /re/home: which playbook each page's icon shows (pages not listed fall back to their sidebar section). */
export const RE_PAGE_PLAYBOOK: Record<string, string> = {
  "/re": "re", "/re/today": "re-today", "/re/map": "re-map", "/re/plots": "re-plots", "/re/insights": "re-insights", "/re/reports": "re-reports",
  "/re/help": "re-help", "/re/land": "re-land", "/re/land/payments": "re-land-sellers", "/re/land/legal": "re-land-legal",
  "/re/d/re-land-parcel": "re-land-parcels", "/re/d/re-land-deal": "re-land-deals", "/re/d/re-land-payment": "re-land-payments",
  "/re/d/re-plot-adjustment": "re-land-adjust", "/re/d/re-land-owner": "re-land-owners", "/re/d/re-land-case": "re-land-cases",
  "/re/d/re-transfer-cost-rate": "re-land-deals", "/re/d/re-project": "re-setup", "/re/d/re-block": "re-setup", "/re/d/re-plot": "re-setup",
  "/re/d/re-plot-size": "re-setup", "/re/d/re-payment-plan": "re-setup", "/re/d/re-map-import": "re-map",
  "/re/d/re-booking": "re-plots", "/re/d/re-payment": "re-collections", "/re/customers": "re-customers", "/selling/sales-invoices": "re-collections",
  "/accounting/payment-entries": "accounting", "/re/operations": "re-operations", "/re/d/re-plot-transfer": "re-operations",
  "/re/d/re-booking-cancellation": "re-operations", "/re/d/re-re-allotment": "re-operations", "/re/d/re-plot-merge": "re-operations",
  "/re/d/re-surcharge": "re-collections", "/re/d/re-commission": "re-operations", "/re/inbox": "re-crm", "/crm": "re-crm",
  "/re/d/re-site-visit": "re-crm", "/re/d/re-conversation": "re-crm", "/re/d/re-broadcast": "re-crm", "/re/d/re-reminder-log": "re-collections",
  "/re/d/re-society-bill": "re-society", "/re/society/collect": "re-society", "/re/d/re-charge-head": "re-society",
  "/re/d/re-maintenance-plan": "re-society", "/re/d/re-map-feature": "re-society", "/re/development": "re-development",
  "/import/material-requests": "purchase", "/import/purchase-orders": "purchase", "/purchase/receipts": "purchase", "/purchase/invoices": "purchase",
  "/inventory/stock-entries": "re-development", "/re/assets": "re-development", "/re/documents": "re-documents",
  "/re/d/re-generated-document": "re-documents", "/re/d/re-vault-document": "re-documents", "/quality": "re-quality",
  "/quality/inspections": "re-quality", "/quality/templates": "re-quality",
};
