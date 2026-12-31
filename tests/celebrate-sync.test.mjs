// Tapping the special-day banner plays the fireworks on the partner's screen
// too, with a note saying who did it. Two tabs of the real app, one per person.
import { startServer } from "./lib/server.mjs";
import { launch, PAIRED_DB, configWith, checker } from "./lib/browser.mjs";

const { server, origin } = startServer();
const b = await launch();
const { check, done } = checker();
const errs = [];
const NEW_YEAR = "2027-01-01T06:00:00Z";

async function couple({ clockAt = NEW_YEAR, query = "" } = {}) {
  const ctx = await b.newContext({ viewport: { width: 420, height: 860 } });
  await ctx.clock.install({ time: new Date(clockAt) });
  const open = async (uid) => {
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
    await p.route("**/config.js", configWith([]));
    await p.addInitScript(PAIRED_DB);
    await p.addInitScript((id) => { window.__user = { id }; }, uid);
    await p.goto(`${origin}/index.html${query}`);
    await p.waitForFunction(() => !document.getElementById("paired-box").hidden, null, { timeout: 10000 });
    return p;
  };
  const [his, hers] = [await open("me"), await open("her")];
  return { ctx, his, hers };
}
const note = (p) => p.evaluate(() => { const n = document.querySelector(".cel-note"); return n && n.textContent; });
const showing = (p) => p.evaluate(() => !!document.querySelector(".cel-layer"));
const quiet = (p) => p.waitForFunction(() => !document.querySelector(".cel-layer") && !document.querySelector(".cel-note"), null, { timeout: 20000 });
const sent = (p) => p.evaluate(() => window.__mock.sent.filter((e) => e === "fireworks").length);

{
  const { ctx, his, hers } = await couple();
  await his.waitForTimeout(500);
  check("opening the app tells the partner nothing", !(await note(his)) && !(await note(hers)) && (await sent(his)) + (await sent(hers)) === 0);
  await Promise.all([quiet(his), quiet(hers)]);

  await hers.click("#cel-banner");
  await his.waitForSelector(".cel-note", { timeout: 5000 });
  check("she taps: fireworks on his screen, with her name", (await note(his)) === "ana set off fireworks ♡" && await showing(his), { note: await note(his) });
  check("she sees that it's shared", (await note(hers)) === "shared with dev ♡", { note: await note(hers) });
  if (process.env.SHOT) { await his.waitForTimeout(1800); await his.screenshot({ path: process.env.SHOT }); }
  await hers.click("#cel-banner"); await hers.click("#cel-banner");
  check("fast taps send one", (await sent(hers)) === 1 && (await sent(his)) === 0);
  await Promise.all([quiet(his), quiet(hers)]);

  await his.click("#cel-banner");
  await hers.waitForSelector(".cel-note", { timeout: 5000 });
  check("and the other way round", (await note(hers)) === "dev set off fireworks ♡" && await showing(hers), { note: await note(hers) });
  await ctx.close();
}
// Losing the live channel (what an expired login does) doesn't end the sync.
// Also: a preview stays on your own screen.
{
  const [a, c] = await Promise.all([couple(), couple({ clockAt: "2026-10-25T06:00:00Z", query: "?celebrate=01-01" })]);
  await a.his.evaluate(() => window.__mock.killChannels());
  await a.his.waitForTimeout(2500);
  await a.hers.click("#cel-banner");
  const back = await a.his.waitForSelector(".cel-note", { timeout: 5000 }).then(() => true, () => false);
  check("still synced after the channel drops", back);
  await c.hers.click("#cel-banner");
  await c.hers.waitForTimeout(600);
  check("a preview isn't sent", (await sent(c.hers)) === 0 && !(await note(c.his)));
  await a.ctx.close(); await c.ctx.close();
}
check("no page errors", errs.length === 0, errs);
await b.close(); server.close();
done();
