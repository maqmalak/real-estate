// 20 — Deal revisions: owner lines with block, plots and purchase invoice (click to open, Back returns), amendments, a
// change saved with a reason as a new revision, the red / green comparison and the Revised badge in the list.
export default async function (page, h) {
  await h.title("Deal revisions & comparison", "Every saved change to a deal's terms is a numbered revision — who, when, why, before and after.");
  const tab = (name) => page.getByRole("tab", { name: new RegExp(`^${name}`) }).first();
  await h.go("/re/d/re-land-deal", 4500);
  await h.say("Land deals: a purple 'Revised · R7' badge marks deals changed since they were recorded.", "Step 1 · Revised deals");
  const cards = page.locator("button", { hasText: "Cards" }).first();
  if (await cards.count()) await h.click(cards, 1800);
  await h.click(page.getByRole("link", { name: /Revised deals/ }).first(), 3000);
  await h.focus(page.getByText(/Revised · R/).first(), 2200, 1.6);
  await h.go("/re/d/re-land-deal/LD-00002", 5000);
  await h.scrollTo(page.getByText("Configure columns").first(), 900);
  await h.say("Owner lines show each owner, khasra, area, the block and plots laid out on that khasra, and the purchase invoice.", "Step 2 · Owner lines");
  await h.focus(page.getByText("Plots").nth(1), 2200, 1.4);
  const pi = page.locator("a[aria-label^='Open Purchase invoice']").first();
  if (await pi.count()) {
    await h.say("Every linked field has an open arrow — here the owner's purchase invoice.");
    await h.click(pi, 4200);
    await h.say("The invoice opens with 'Back to Land Deal' — one click returns to the deal.", "Step 3 · Linked records");
    await h.focus(page.getByRole("button", { name: /Back to/ }).first(), 2000, 1.6);
    await h.click(page.getByRole("button", { name: /Back to/ }).first(), 4200);
  }
  await h.click(tab("Extensions"), 2200);
  await h.say("Approved deals change only through amendments: a Change Share moved 2 marla between co-owners and revised the rate; approval posts the difference.", "Step 4 · Amendments");
  await h.scroll(500, 1600);
  // a live change with a reason: the contract's jurisdiction
  await h.click(tab("Revisions"), 2000);
  const reason = page.locator("label", { hasText: /^Reason for this change/ }).locator("xpath=following::textarea[1]").first();
  await h.type(reason, "Jurisdiction clarified on the stamp paper", 900);
  await h.click(tab("Contract"), 1800);
  const jur = page.locator("label", { hasText: /^Jurisdiction/ }).locator("xpath=following::input[1]").first();
  await h.type(jur, "Civil Courts, Raiwind (Lahore)", 900);
  await h.say("Type a reason, change the term, Update — the change becomes the next revision.", "Step 5 · A new revision");
  await h.click(h.button("Update"), 4500);
  await h.click(tab("Revisions"), 3000);
  await h.say("The timeline: each revision with who, when, the reason and the change list — before in red, after in green.", "Step 6 · Revision history");
  await h.scrollTo(page.getByText("Compare versions").first(), 900);
  await h.say("Compare any two versions — here R1 with today: changed marlas and rates highlighted, owners added in green, removed in red.", "Step 7 · Compare");
  await h.scroll(450, 2400);
  await h.focus(page.getByText("Owner lines").last(), 2600, 1.4);
  const view = page.getByText(/View deal at R/).first();
  if (await view.count()) {
    await h.scrollTo(view, 600);
    await h.click(view, 3200);
    await h.say("View deal at any revision: its owner lines, schedule and every term exactly as they stood.");
    await h.pause(1800);
    await page.keyboard.press("Escape").catch(() => {});
  }
  await h.hush(); await h.pause(800);
}
