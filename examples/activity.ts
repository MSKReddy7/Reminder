// npx tsx examples/activity.ts leetcode USERNAME
// npx tsx examples/activity.ts codechef USERNAME
import { adapter, catalog, rules } from "../packages/platform-adapters";
import { readAccount } from "../packages/platform-adapters/profiles";
import { clock, progress } from "../packages/reminder-engine";
import type { Account } from "../packages/shared-types";

async function main() {
  const [platform, handle] = process.argv.slice(2);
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
    throw Error("Pass a platform and username.");
  if (platform === "github" && !process.env.GITHUB_TOKEN)
    throw Error("GITHUB_TOKEN is missing!");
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
  const { events, info } = await readAccount(
    goal,
    zone,
    platform === "github"
      ? process.env.GITHUB_TOKEN
      : platform === "monkeytype"
        ? process.env.MONKEYTYPE_APEKEY
        : undefined,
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
        today.filter((e) => e.type === "Commit").map((e) => e.repository),
      ),
    ]);
  if (info.commitScan)
    console.log(
      "Repositories fetched",
      info.commitScan.total,
      "checked",
      info.commitScan.checked,
      "Committed today",
      today.length ? "YES" : "NO",
    );
  else console.log(info);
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
