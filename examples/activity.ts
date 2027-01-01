// npx tsx examples/activity.ts leetcode USERNAME
// npx tsx examples/activity.ts codechef USERNAME saved-profile.html
import { readFile } from "node:fs/promises";
import { adapter, catalog, rules } from "../packages/platform-adapters";
import {
  profileOnly,
  readAccount,
} from "../packages/platform-adapters/profiles";
import { savedHeatmap } from "../packages/platform-adapters/calendar";
import { clock, progress } from "../packages/reminder-engine";
import type { Account } from "../packages/shared-types";

async function main() {
  const [platform, handle, file] = process.argv.slice(2);
  if (
    ![
      "github",
      "leetcode",
      "codechef",
      "codeforces",
      "hackerrank",
      "gfg",
      "tuf",
      "monkeytype",
    ].includes(platform) ||
    !handle
  )
    throw Error(
      "Pass a platform and username. For codechef or tuf also pass the saved profile HTML path.",
    );
  const now = Date.now(),
    zone = "Asia/Kolkata";
  const goal: Account = {
    id: "1",
    platform,
    handle,
    enabled: true,
    target: 1,
    name: catalog[platform][0],
    url: adapter(platform).url,
    rule: platform === "codeforces" ? "any" : rules(platform)[0],
    created: now,
  };
  if (profileOnly(goal) && !file)
    throw Error("Provide a saved profile page as the third argument.");
  const { events, info } = profileOnly(goal)
    ? {
        events: savedHeatmap(goal, await readFile(file, "utf8"), zone, now),
        info: {},
      }
    : await readAccount(
        goal,
        zone,
        platform === "monkeytype" ? process.env.MONKEYTYPE_APEKEY : undefined,
        fetch,
        now,
      );
  const day = clock(now, zone).day;
  const today = events.filter((e) => (e.day ?? clock(e.at, zone).day) === day);
  console.log(goal.name, handle, day, goal.rule);
  if (platform === "monkeytype" && !process.env.MONKEYTYPE_APEKEY)
    console.log(
      "This run establishes a baseline only. Set MONKEYTYPE_APEKEY for dated results.",
    );
  else console.log(progress(goal, events, now, zone));
  if (platform === "github")
    console.log("Repositories", [
      ...new Set(
        today.filter((e) => e.type === "PushEvent").map((e) => e.title),
      ),
    ]);
  console.log(info);
  console.log(
    "Latest",
    events
      .filter((e) => e.units !== 0)
      .sort((a, b) => b.at - a.at)
      .slice(0, 3)
      .map((e) => [e.day ?? new Date(e.at).toISOString(), e.title]),
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
