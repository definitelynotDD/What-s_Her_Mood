// Removing a to-do, a period date or an answer: it leaves her screen and his
// without a reload. The mock sends DELETEs the way Supabase does (primary key
// only), so a listener filtered on user_id alone never hears them.
import { startServer } from "./lib/server.mjs";
import { launch, checker } from "./lib/browser.mjs";

const { server, origin } = startServer();
const b = await launch();
const { check, done } = checker();
const errs = [];

const SETUP = (as) => {
  const d = new Date(); d.setDate(d.getDate() - 9);
  const start = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  window.__user = { id: as };
  window.__db = {
    users: [{ id: "me", display_name: "dev", role: "partner", paired_with: "her", pairing_code: "ABC234" },
            { id: "her", display_name: "ana", role: "her", paired_with: "me", pairing_code: "XYZ789" }],
    todos: [{ id: "t1", user_id: "her", title: "buy tea", done: false, created_at: "2026-01-01T00:00:00Z" }],
    cycle_settings: [{ user_id: "her", cycle_length: 28, period_length: 5 }],
    period_starts: [{ id: "p1", user_id: "her", start_date: start }],
    profile_entries: [{ id: "e1", user_id: "her", thing: "tulips", category: "little", source: "added-manually",
      question_id: null, phase_tags: [], created_at: "2026-01-01T00:00:00Z" }],
    question_history: [],
  };
};

async function open(as) {
  const ctx = await b.newContext({ viewport: { width: 420, height: 900 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
  await p.addInitScript(SETUP, as);
  await p.goto(`${origin}/index.html`);
  await p.waitForFunction(() => !document.getElementById("paired-box").hidden, null, { timeout: 10000 });
  await p.click('.app-tab[data-tab="today"]');
  await p.waitForFunction(() => document.querySelector(".todos-card .todo-row, .todos-card li")
    && document.querySelector(".about-card .about-row")
    && /^day 10 of /.test(document.querySelector(".cycle-day-line").textContent), null, { timeout: 5000 });
  // the live channels have to be open, or the re-read on joining hides the bug
  await p.waitForFunction(() => [...window.__mock.live].filter((c) => c.state === "joined").length >= 4, null, { timeout: 5000 });
  await p.waitForTimeout(200);
  return { p, ctx };
}
const gone = (p, what) => p.waitForFunction((w) => ({
  todo: () => !document.querySelector(".todos-card").textContent.includes("buy tea"),
  answer: () => !document.querySelector(".about-card").textContent.includes("tulips"),
  period: () => !/^day \d/.test(document.querySelector(".cycle-day-line").textContent),
})[w](), what, { timeout: 2000 }).then(() => true, () => false);

// 1) her phone: she taps remove
{
  const { p, ctx } = await open("her");
  await p.click(".todos-card .todo-rm");
  check("her to-do leaves her screen", await gone(p, "todo"));
  await p.click(".about-card .todo-rm");
  check("her answer leaves her screen", await gone(p, "answer"));
  await p.$eval(".cycle-hist-rm", (n) => n.click());   // sits in a folded section
  check("her period date leaves her screen", await gone(p, "period"));
  const left = await p.evaluate(() => ["todos", "profile_entries", "period_starts"].map((t) => window.__db[t].length));
  check("…and all three are really deleted", left.join() === "0,0,0", left);
  await ctx.close();
}

// 2) his phone: the same rows disappear from the database
{
  const { p, ctx } = await open("me");
  for (const [table, what] of [["todos", "todo"], ["profile_entries", "answer"], ["period_starts", "period"]]) {
    await p.evaluate((t) => {
      const [row] = window.__db[t];
      window.__db[t] = [];
      window.__mock.emitDelete(t, row);
    }, table);
    check(`her removed ${what} leaves his screen`, await gone(p, what));
  }
  await ctx.close();
}

check("no page errors", errs.length === 0, errs);
await b.close();
server.close();
done();
