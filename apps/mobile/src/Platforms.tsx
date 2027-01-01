import { Pencil, Plus, ChevronLeft } from "lucide-react-native";
import { Mark } from "./Marks";
import { Tap, IconButton, Caption } from "./ui";
import React, { useState } from "react";
import { Alert, View, Switch, Linking } from "react-native";
import * as Secure from "expo-secure-store";
import { catalog, adapter, rules } from "../../../packages/platform-adapters";
import { useModel, query, resetGitHubPoll } from "./store";
import { readAccount } from "../../../packages/platform-adapters/profiles";
import { Page, Card, Row, T, Button, Field, useColors } from "./ui";
export default function Platforms({ navigation }: any) {
  const m = useModel(),
    c = useColors();
  const [id, edit] = useState(""),
    [p, pick] = useState(""),
    [h, handle] = useState(""),
    [r, rule] = useState(""),
    [t, target] = useState("1"),
    [key, secret] = useState(""),
    [name, title] = useState(""),
    [link, url] = useState(""),
    [w, wpm] = useState("0"),
    [ac, acc] = useState("0"),
    [s, seconds] = useState("0");
  const [tokenState, setTokenState] = useState<
    "checking" | "saved" | "missing" | "error"
  >("missing");
  React.useEffect(() => {
    if ((p !== "github" && p !== "monkeytype") || !id) {
      setTokenState("missing");
      return;
    }
    let current = true;
    setTokenState("checking");
    Secure.getItemAsync("key." + id)
      .then((value) => {
        if (current) setTokenState(value ? "saved" : "missing");
      })
      .catch(() => {
        if (current) setTokenState("error");
      });
    return () => {
      current = false;
    };
  }, [p, id]);
  function choose(platform: string, existing = "") {
    const a = m.accounts.find((x) => x.id === existing);
    edit(existing);
    pick(platform);
    handle(a?.handle ?? "");
    rule(a?.rule ?? rules(platform)[0]);
    target(String(a?.target ?? 1));
    secret("");

    title(a?.name ?? "");
    url(a?.url ?? "");
    wpm(String(a?.wpm ?? 0));
    acc(String(a?.accuracy ?? 0));
    seconds(String(a?.seconds ?? 0));
  }
  async function save(test = false) {
    const source = adapter(p),
      user = h.trim() || (r === "manual" ? name.trim() || "Local" : "");
    if (
      !user ||
      !source.validate(user) ||
      !Number.isInteger(+t) ||
      +t < 1 ||
      +t > 500 ||
      ![w, ac, s].every((x) => Number.isFinite(+x) && +x >= 0) ||
      +ac > 100
    )
      return Alert.alert("Check username and goal values");
    if (
      p === "custom" &&
      (!name.trim() || !/^https:\/\/[a-z0-9.-]+(?:\/[^\s]*)?$/i.test(link))
    )
      return Alert.alert("Enter a name and an HTTPS website");
    if (
      m.accounts.some(
        (a) => a.platform === p && a.handle === user && a.id !== id,
      )
    )
      return Alert.alert("This account is already connected");
    const old = m.accounts.find((a) => a.id === id),
      uid = id || Date.now().toString();
    try {
      if (test) {
        const saved =
          key.trim() || (await Secure.getItemAsync("key." + uid)) || undefined;
        if (
          r === "Commits" ||
          r === "Daily submissions" ||
          (p === "monkeytype" && !saved)
        ) {
          const { info, events } = await readAccount(
            {
              platform: p,
              handle: user,
              id: uid,
              name: catalog[p][0],
              url: source.url,
              target: +t,
              rule: r,
              created: Date.now(),
              enabled: true,
            },
            m.options.zone,
            r === "Commits" ? saved : undefined,
          );
          if (info.error)
            return Alert.alert(
              "GitHub rate limit",
              "Try again after the quota resets.",
            );
          return Alert.alert(
            "Profile connected",
            r === "Commits"
              ? `${events.length} matching commits · ${info.commitScan?.checked} of ${info.commitScan?.total} repositories checked`
              : r === "Daily submissions"
                ? events.length + " active dates returned"
                : info.profileStats?.tests + " lifetime tests",
          );
        }
        const items = await source.recent(user, saved);
        return Alert.alert(
          "Connected",
          items.length + " recent records returned.",
        );
      }
      if (old && old.handle !== user)
        return Alert.alert("Add a separate account to keep history isolated.");
      if ((p === "monkeytype" || r === "Commits") && key.trim())
        await Secure.setItemAsync("key." + uid, key.trim());
      if (r === "Commits" && key.trim()) resetGitHubPoll(uid);
      const a = {
        ...old,
        commitScan: undefined,
        attempted: undefined,
        checked: undefined,
        error: undefined,
        platform: p,
        handle: user,
        name: p === "custom" ? name.trim() : catalog[p][0],
        id: uid,
        enabled: old?.enabled ?? true,
        rule: r,
        target: +t,
        wpm: +w,
        accuracy: +ac,
        seconds: +s,
        url: source.url || link,
        created: old?.created ?? Date.now(),
      };
      query.removeQueries({ queryKey: ["recent", uid] });
      m.save({ accounts: [...m.accounts.filter((x) => x.id !== uid), a] });
      choose("");
      void m.refresh(uid);
      navigation.navigate("Today");
    } catch (e) {
      Alert.alert("Connection failed", String(e));
    }
  }
  return (
    <Page key={p || "list"}>
      <Row>
        {!!p && (
          <IconButton
            label="Back to platforms"
            icon={ChevronLeft}
            on={() => choose("")}
          />
        )}
        <T size={30} bold>
          {p ? catalog[p][0] : "Platforms"}
        </T>
      </Row>
      {p ? (
        <Card>
          <T color={c.dim}>
            {r === "manual"
              ? "Manual verification only. Log each completed activity from Today."
              : r === "Daily submissions"
                ? "Uses the site’s submission calendar. All attempts count, regardless of verdict. LeetCode uses UTC dates."
                : p === "github"
                  ? r === "Commits"
                    ? "Checks recently pushed repositories for commits you authored today on the default branch. Stops when your daily target is met."
                    : "Track public pull requests or issues. Choose Commits for daily coding."
                  : p === "codewars"
                    ? "Unique kata completions only."
                    : p === "monkeytype"
                      ? "Without an ApeKey we track increases in your public test count after the first check each day. Add your own key for exact results and WPM."
                      : "Accepted includes fresh submissions to previously solved problems."}
          </T>
          {p === "custom" && (
            <>
              <Field label="Platform name" value={name} set={title} />
              <Field label="HTTPS website" value={link} set={url} />
            </>
          )}
          {id ? (
            <T bold>{h}</T>
          ) : (
            <Field
              label={
                r === "manual"
                  ? "Username or label (optional)"
                  : p === "monkeytype"
                    ? "Monkeytype username"
                    : "Public username"
              }
              value={h}
              set={handle}
            />
          )}

          {r === "Commits" && (
            <>
              <T bold>
                {tokenState === "checking"
                  ? "Checking for a saved token…"
                  : tokenState === "saved"
                    ? "GitHub token saved on this device"
                    : tokenState === "error"
                      ? "Could not check saved token"
                      : "No GitHub token saved"}
              </T>
              <Field
                label={
                  tokenState === "saved"
                    ? "Replacement token · leave blank to keep"
                    : "Optional GitHub token · device only"
                }
                secure
                value={key}
                set={secret}
              />
              <T color={c.dim}>
                Without a token, only your public repositories are checked. A
                read-only token adds accessible private, collaborator and
                organization repositories. Matching repository names and commit
                subjects appear in local history and exports. Leave blank to
                keep your saved token.
              </T>
              <Button
                label="GitHub personal access tokens ↗"
                on={() =>
                  void Linking.openURL(
                    "https://github.com/settings/personal-access-tokens/",
                  ).catch(() =>
                    Alert.alert(
                      "Could not open GitHub",
                      "https://github.com/settings/personal-access-tokens/",
                    ),
                  )
                }
              />
              {!!id && tokenState === "saved" && (
                <Button
                  label="Remove saved GitHub token"
                  on={() => {
                    void Secure.deleteItemAsync("key." + id)
                      .then(() => {
                        secret("");
                        resetGitHubPoll(id);
                        setTokenState("missing");
                        Alert.alert("GitHub token removed");
                      })
                      .catch(() => Alert.alert("Could not remove token"));
                  }}
                />
              )}
            </>
          )}
          {p === "monkeytype" && (
            <>
              <T bold>
                {tokenState === "checking"
                  ? "Checking for a saved ApeKey…"
                  : tokenState === "saved"
                    ? "ApeKey saved on this device"
                    : tokenState === "error"
                      ? "Could not check saved ApeKey"
                      : "No ApeKey saved"}
              </T>
              <Field
                label={tokenState === "saved"
                  ? "Replacement ApeKey · leave blank to keep"
                  : "Optional ApeKey (secure, device only)"}
                secure
                value={key}
                set={secret}
              />
              <Button
                label="Monkeytype ApeKey settings ↗"
                on={() => {
                  const settings = "https://monkeytype.com/account-settings?tab=apeKeys";
                  void Linking.openURL(settings).catch(() =>
                    Alert.alert("Could not open Monkeytype", settings),
                  );
                }}
              />
              <Field label="Minimum WPM" value={w} set={wpm} />
              <Field label="Minimum accuracy %" value={ac} set={acc} />
              <Field label="Minimum seconds per test" value={s} set={seconds} />
            </>
          )}
          <Row>
            {rules(p).map((x) => (
              <Button key={x} label={x} active={x === r} on={() => rule(x)} />
            ))}
          </Row>
          <Field label="Daily target · 1–500" value={t} set={target} />
          <Row>
            <Button label="Save goal" active on={() => save()} />
            {r !== "manual" && (
              <Button label="Test connection" on={() => save(true)} />
            )}
            <Button label="Cancel" on={() => choose("")} />
          </Row>
          {id && (
            <Button
              danger
              label="Remove account"
              on={() =>
                Alert.alert(
                  "Remove account and its local submissions?",
                  "Daily summaries are retained.",
                  [
                    { text: "Cancel" },
                    {
                      text: "Remove",
                      style: "destructive",
                      onPress: () => {
                        m.remove(id);
                        choose("");
                      },
                    },
                  ],
                )
              }
            />
          )}
        </Card>
      ) : (
        <>
          {!!m.accounts.length && (
            <>
              <Caption>My accounts · {m.accounts.length}</Caption>
              <Card style={{ gap: 0, paddingVertical: 3 }}>
                {m.accounts.map((a, i) => (
                  <View
                    key={a.id}
                    style={{
                      flexDirection: "row",
                      gap: 6,
                      alignItems: "center",
                      borderTopWidth: i ? 1 : 0,
                      borderColor: c.line,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Tap
                        label={"Edit " + a.name}
                        on={() => choose(a.platform, a.id)}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                          paddingVertical: 13,
                        }}
                      >
                        <Mark id={a.platform} />
                        <View style={{ flex: 1, gap: 3 }}>
                          <T bold lines={1}>
                            {a.name}
                          </T>
                          <T size={13} lines={1} color={c.dim}>
                            {a.handle}
                          </T>
                        </View>
                        <Pencil size={16} color={c.dim} />
                      </Tap>
                    </View>
                    <Switch
                      accessibilityLabel={"Track " + a.name}
                      trackColor={{ true: c.green, false: c.line }}
                      value={a.enabled}
                      onValueChange={(enabled) =>
                        m.save({
                          accounts: m.accounts.map((x) =>
                            x === a ? { ...x, enabled } : x,
                          ),
                        })
                      }
                    />
                  </View>
                ))}
              </Card>
            </>
          )}
          <Caption>Add an account</Caption>
          <Card style={{ gap: 0, paddingVertical: 3 }}>
            {Object.entries(catalog).map(([platform, [label]], i) => (
              <Tap
                key={platform}
                label={"Add " + label}
                on={() => choose(platform)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingVertical: 13,
                  borderTopWidth: i ? 1 : 0,
                  borderColor: c.line,
                }}
              >
                <Mark id={platform} />
                <View style={{ flex: 1, gap: 3 }}>
                  <T bold>{label}</T>
                  <T color={c.dim} size={13}>
                    {rules(platform)[0] === "Daily submissions"
                      ? "Submission calendar"
                      : platform === "monkeytype"
                        ? "Public profile or ApeKey"
                        : rules(platform)[0] === "manual"
                          ? "Manual"
                          : adapter(platform).auth === "public"
                            ? "Public API"
                            : "ApeKey"}
                  </T>
                </View>
                <Plus size={20} color={c.green} />
              </Tap>
            ))}
          </Card>
        </>
      )}
    </Page>
  );
}
