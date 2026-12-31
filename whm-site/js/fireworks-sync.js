// ─────────────────────────────────────────────────────────────
// fireworks-sync.js — tapping the special-day banner sets the fireworks off on
// your partner's screen too, with a note saying who did it (celebrate.js).
//
// A broadcast, like the cozy-room hearts: nothing is stored, so it only
// reaches a partner who has the app open. Only taps are sent, never "opened
// the app", and it works the same in both directions.
//
// Kept apart from celebrate.js so that file still loads in plain Node
// (tests/celebrate-dates.test.mjs) without supabase-js.
// ─────────────────────────────────────────────────────────────
import { keepSubscribed } from "./realtime.js";

// pair: { me, partner } user ids. onPartner() runs when the partner taps.
export function openFireworksSync({ me, partner }, onPartner) {
  const sub = keepSubscribed("fireworks:" + [me, partner].sort().join("_"), {
    params: { config: { broadcast: { self: false } } },
    setup: (ch) => ch.on("broadcast", { event: "fireworks" }, ({ payload }) => {
      if (payload && payload.from === partner) onPartner();
    }),
  });
  return {
    send: () => sub.send({ type: "broadcast", event: "fireworks", payload: { from: me } }),
    close: () => sub.close(),
  };
}
