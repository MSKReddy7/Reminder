import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const app = "apps/mobile/app.json";
const gradle = "apps/mobile/android/app/build.gradle";

function parts(value) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value) ||
      !value.split(".").map(Number).every(Number.isSafeInteger)) {
    throw new Error("Use a stable version such as 1.3.6");
  }
  return value.split(".").map(Number);
}

export function readVersion(json, build) {
  const version = JSON.parse(json).expo.version;
  parts(version);
  const name = build.match(/^\s*versionName\s+"([^"]+)"/m)?.[1];
  const code = Number(build.match(/^\s*versionCode\s+(\d+)\s*$/m)?.[1]);
  if (name !== version) throw new Error("Expo version and Android versionName must match");
  if (!Number.isInteger(code) || code < 1 || code > 2100000000)
    throw new Error("Invalid Android versionCode");
  return { version, code };
}

export function isUpgrade(current, previous) {
  const a = parts(current.version);
  const b = parts(previous.version);
  const i = a.findIndex((v, index) => v !== b[index]);
  if (i === -1 && current.code === previous.code) return false;
  if (i === -1 || a[i] < b[i] || current.code <= previous.code)
    throw new Error("Increase both the release version and Android versionCode");
  return true;
}

function main() {
  const [mode, arg] = process.argv.slice(2);
  const json = readFileSync(app, "utf8");
  const build = readFileSync(gradle, "utf8");
  const current = readVersion(json, build);
  if (mode === "bump") {
    if (!isUpgrade({ version: arg, code: current.code + 1 }, current)) throw new Error("Expected a newer version");
    const nextJson = json.replace(/("version"\s*:\s*)"[^"]+"/, `$1"${arg}"`);
    const nextBuild = build.replace(/versionName\s+"[^"]+"/, `versionName "${arg}"`)
      .replace(/versionCode\s+\d+/, `versionCode ${current.code + 1}`);
    const next = readVersion(nextJson, nextBuild);
    if (next.version !== arg || !isUpgrade(next, current)) throw new Error("Version update failed");
    writeFileSync(app, nextJson);
    writeFileSync(gradle, nextBuild);
    console.log(`Prepared v${next.version} (Android ${next.code}). Review and commit both files.`);
    return;
  }
  if (mode !== "plan" || !process.env.GITHUB_OUTPUT) throw new Error("Expected bump or plan");
  let publish = false;
  if (process.env.GITHUB_EVENT_NAME === "push") {
    const previous = process.env.BEFORE_SHA;
    if (!/^[a-f0-9]{40}$/.test(previous)) throw new Error("Invalid previous revision");
    const at = (ref, path) => execFileSync("git", ["show", ref + ":" + path], {encoding:"utf8"});
    const from = (ref) => readVersion(at(ref, app), at(ref, gradle));
    if (!/^0+$/.test(previous) && isUpgrade(current, from(previous))) {
      if (!/^v\d+\.\d+\.\d+$/.test(arg)) throw new Error("Expected a stable latest release tag");
      publish = isUpgrade(current, from("refs/tags/" + arg));
    }
  }
  const verify = process.env.GITHUB_EVENT_NAME === "workflow_dispatch";
  console.log(`v${current.version} (${current.code}) — ${publish ? "publish" : verify ? "verify only" : "unchanged"}`);
  appendFileSync(process.env.GITHUB_OUTPUT, `version=${current.version}\ncode=${current.code}\nbuild=${publish || verify}\npublish=${publish}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
