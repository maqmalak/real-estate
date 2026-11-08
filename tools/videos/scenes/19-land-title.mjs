// 19 — Land title: the mauza / square / killa / khasra under every plot and block, from the map or picked by hand; the khasra
// and deal show the blocks and plots on them; title status, the Land Title Register and the booking guard.
export default async function (page, h) {
  await h.title("Land title — khasra & killa under every plot", "Land comes first: each plot and block knows the khasras it stands on, the deal that bought them and its land cost.");
  const tab = (name) => page.getByRole("tab", { name: new RegExp(`^${name}`) }).first();
  await h.go("/re/d/re-plot/A-001", 4500);
  await h.scrollTo(page.getByText("Land title — mauza / khasra / killa").first(), 900);
  await h.say("Plot A-001: Title status Clear, Mauza Bhaini, khasra 1354//2, killas 23–24 and its share of the land cost.", "Step 1 · A plot's land");
  await h.focus(page.getByText("Title status").first(), 2400, 1.5);
  await h.focus(page.getByText("Killa no(s)").first(), 2200, 1.5);
  await h.scrollTo(page.getByText("Khasras under it").first(), 900);
  await h.say("Khasras under it: filled from the map outline (Source = Map) with the area on each khasra, its stage and the deal. Add Row to pick a khasra by hand.");
  await h.focus(page.getByText("Khasras under it").first(), 2600, 1.4);
  await h.focus(h.button("Add Row"), 1800, 1.6);
  await h.go("/re/d/re-block/B%20Block", 4200);
  await h.scrollTo(page.getByText("Land title — mauza / khasra / killa").first(), 900);
  await h.say("A block shows every khasra under it, the share already acquired and the land cost — B Block stands on 9 khasras, 100% acquired.", "Step 2 · A block's land");
  await h.focus(page.getByText("Land acquired").first(), 2400, 1.5);
  await h.go("/re/d/re-land-parcel/RE-KH-00023", 4200);
  await h.scrollTo(page.getByText("On the project map").first(), 900);
  await h.say("The other way round: the khasra shows the blocks and the number of plots laid out on it.", "Step 3 · From the khasra");
  await h.focus(page.getByText("Plots on this land").first(), 2400, 1.5);
  await h.click(tab("Connections"), 2600);
  await h.say("Connections list those plots and blocks, the deal and any court case — click one to open it.");
  await h.go("/re/reports?r=Land%20Title%20Register", 5000);
  await h.say("The Land Title Register: every plot with its mauza, square, killa, khasra, deal, area and land cost — Excel or PDF.", "Step 4 · Title register");
  await h.focus(page.getByText("Title clear").first(), 2200, 1.5);
  const notClear = page.getByText("Title not clear only").first();
  if (await notClear.count()) { await h.click(notClear, 2600); await h.say("Tick 'Title not clear only' before selling: plots on disputed land or land still being bought."); }
  await h.go("/re/d/re-settings", 4500);
  const land = tab("Land");
  if (await land.count()) await h.click(land, 1600);
  const guard = page.getByText("Booking a plot whose land is not clear").first();
  if (await guard.count()) {
    await h.scrollTo(guard, 600);
    await h.say("Settings → Land: booking a plot whose land is not clear can Warn (default), Block or be Off. A court case on a khasra turns its plots Disputed at once.", "Step 5 · Booking guard");
    await h.focus(guard, 2600, 1.5);
  }
  await h.hush(); await h.pause(800);
}
