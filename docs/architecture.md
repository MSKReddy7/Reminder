# Practice tracking and permission model

## Evidence

Each account has a platform, handle, target and rule. Multiple handles can share a platform. Account edits preserve identity. To change handles add the new one separately. Activity keys combine account and external submission ID. A second acceptance with a different ID counts again unless the unique rule is selected. UTC milliseconds are grouped by calendar date using Intl with the selected IANA zone. Midnight is the first instant with a different calendar date. History includes archived counts and separate unknown, rest, done and missed states. Unknown and rest days do not break a streak. Data received late can upgrade a previous partial record.

SQLite stores evidence and daily summaries. MMKV holds goals and preferences. The app uses OS sandbox storage for these records, without an additional app-level history encryption key. SecureStore holds the server session, optional GitHub token and ApeKeys. Android backup is disabled. JSON contains handles and activity, CSV contains archived summaries. Never publish these files. Restoring JSON replaces local records and requires re-entering credentials. Local erase is separate from deleting a server account. Server retention is 90 days for submissions. Local evidence is pruned after 366 days on rollover. Daily aggregates persist until erasure.

## Adapters

See [matrix](feasibility.md) for platform-specific evidence and exclusions. The catalog includes 18 choices. LeetCode, HackerRank and GeeksforGeeks use the supplied GraphQL and JSON calendar requests. Their counts represent submissions without a verdict. The app associates each named date with the same local calendar date. LeetCode buckets originate in UTC, so a solve before 05:30 in India can be attributed to the previous day. CodeChef and TakeUForward read the configured public profile heatmap during scheduled checks. User refreshes have a separate cache. These are unofficial page formats with automated access restrictions. A detected denial pauses automatic checks. The app does not solve challenges or use authenticated sessions. Prior mirror records stay in History and cannot satisfy calendar goals. GitHub contributes only to GitHub. Codeforces reads the latest 500 submissions, GitHub up to 1,000 owned public repositories with up to 1,000 filtered commits each or 300 public events for event goals, Codewars the first 200 completed kata and Monkeytype up to 1000 results for the supplied ApeKey owner. These are bounded windows. Extremely active accounts or delayed feeds can undercount. GitHub commit goals filter by author date and deduplicate by SHA. The app stores repository push timestamps only after successful scans. It rechecks recent pushes for indexing delays. Codewars cannot attest repeat solves. Without an ApeKey the phone compares same-day public Monkeytype completed-test totals. The first sample establishes a baseline. Earlier activity and thresholds cannot be verified that way. An ApeKey retrieves timestamped results for its owner. A Monkeytype label does not validate ownership of a public handle. Its key stays on the device. Tests must meet all speed, accuracy and duration thresholds individually.

Add reviewed integrations in packages/platform-adapters. Supply a catalog entry, rules, validation, a fixed official HTTPS URL, limit policy and a mapper to Evidence. Add schema allowlisting for server publishing and cloud import, plus fixture tests. Custom sites use user-opened HTTPS links only. Manual entries are tagged reported, never silently elevated to API evidence. Exceptions preserve saved submissions. A refresh during cooldown can report rate limited.

## Scheduling

Android schedules one short WorkManager job for the next refresh boundary and a unique headless check for the current interval. Intervals start at local midnight and default to one minute. Enabled automatic sources run in sequence until their targets are met. When none remain, minute jobs and periodic recovery stop. A midnight alarm or a change of calendar date in either direction triggers a fresh pass in the configured time zone. An explicit user refresh can still query completed accounts. A slow pass does not overlap the next. A separate periodic WorkManager job can restore the refresh schedule after an interrupted handoff. GitHub issue and pull request checks use the saved ETag after a successful SQLite write and respect the server’s polling interval, retry instructions and quota reset. A deferred request preserves the previous result until a later pass. Provider throttles, network latency, Android job quotas and [idle limits](https://developer.android.com/training/monitoring-device-state/doze-standby) can delay or skip checks. Force-stop disables scheduled work until the app is reopened.

AlarmManager calculates the current period and its next boundary from three editable start times and intervals. Each occurrence has a period and a scheduled timestamp. Clearing a notification or minimizing the island silences the current occurrence without shifting later ones. The server scans due records via BullMQ each minute, with a shared queue limiter and exponential retries. The target interval is five minutes during the active window. Completed accounts defer until the next midnight. This is a small-instance design. Provider limits and backlog can extend those intervals.

Android stores a minimal reminder snapshot, reconciles on boot, clock changes, WorkManager and AlarmManager broadcasts, and clears reminders on completion. The receiver rebuilds the next day from enabled goals. A floating panel is best effort while the app process lives. An optional accessibility overlay positions the dock above the status bar. There is no foreground-service notification. The native player uses the default alarm sound and does not change system volume. Process termination can interrupt playback.

iOS schedules ordinary local notifications for remaining stages of the current day. ActivityKit starts when the running app can request an activity. AlarmKit is attempted when supported and authorized. The island period has no notification fallback. System policies control dismissal, delivery and expiration. The app cannot independently guarantee future-day alarms while terminated.

## Permissions and privacy

| Access | Reason | If denied |
|---|---|---|
| Network | Provider requests, optional private backend | Read saved history, use manual logging |
| Notifications | User-enabled reminders and tests | Dashboard remains usable |
| Android draw over apps | Optional floating pill, granted in system settings | Progress notification |
| Android schedule exact alarms | Optional user-selected final stage | Inexact scheduling, possible delay |
| Android boot and vibration | Reconcile after unlock and use allowed channel vibration | Reopen to reconcile |
| iOS Live Activities | Lock screen and island on eligible devices | Ordinary notification |
| iOS alarms | Explicit scheduled practice alarm | Local notification |
| Document picker and share sheet | Explicit backup and restore | Local operation |

Revoke special access from system settings. Disable push before disconnecting or delete the server account to invalidate all its tokens. Do not input platform passwords. For a shared device consider lock-screen notification privacy and hiding the overlay. Battery restrictions, Doze, Focus and DND remain in effect.

Run `npx tsx examples/activity.ts github USERNAME` or `npx tsx examples/activity.ts leetcode USERNAME` for a direct check using the same adapters as the app. For public heatmaps use `codechef` or `tuf` followed by a username. No credentials or account handles belong in source control. In the mobile app, use Platforms to store your own Monkeytype ApeKey in SecureStore. The example reads MONKEYTYPE_APEKEY from the process environment.

### First launch

New installs offer one permission at a time, skipping granted access. Users can skip an individual permission or finish setup later in Settings → Permissions. Existing installations retain their settings. Floating dock previews are available in the editor.

### Scheduled reminders

By default, clearable progress notifications start at 12:00 and alarm notifications at 17:30. Both repeat hourly. From 23:00 the island expands and rings every ten minutes until midnight without posting notifications. The last alarm can sound while locked and the island expands on unlock. Users can silence it from Daily schedule even without overlay access. Clearing or minimizing never changes the next scheduled time. Android may defer alarms in idle mode.
