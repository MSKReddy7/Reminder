# Feasibility before implementation

A manual entry is a user assertion. Public visibility alone does not establish permission for automated collection. "Unconfirmed" means no suitable documented feed verified in this review, not evidence that no API exists.

| Platform | Decision | Evidence and limits |
|---|---|---|
| LeetCode | Submission calendar | User-supplied matchedUser GraphQL request. UTC day totals include attempts. No guaranteed third-party API contract. [Terms](https://leetcode.com/terms/) restrict crawling. |
| CodeChef | Public profile heatmap, unofficial | [Terms](https://www.codechef.com/terms) prohibit scraping. No authorized submission feed confirmed. |
| Codeforces | Automatic | [user.status](https://codeforces.com/apiHelp/methods) public handle, creationTimeSeconds, id, OK verdict. Throttle shared IP. |
| GeeksforGeeks | Submission calendar | User-supplied monthly practice API request. Only the requested month is loaded. |
| TakeUForward | Public profile heatmap, unofficial | [Automated access restrictions](https://takeuforward.org/terms-and-conditions) |
| Monkeytype | Conditional | [Results API](https://api.monkeytype.com/docs) supports a public profile counter. Full result access requires owner's ApeKey, key-wide limits. Never take account passwords. |
| HackerRank | Submission calendar | User-supplied submission_histories JSON request for the configured handle only. Availability may change. |
| HackerEarth | Manual | Assessment credentials do not grant general practice access |
| AtCoder | Manual | No first-party cross-contest feed confirmed. Third party mirror needs separate review |
| Codewars | Limited automatic | [Completed challenges](https://dev.codewars.com/) timestamps for kata completions only, repeat solutions unobservable |
| Exercism | Manual | [Community discussion](https://forum.exercism.org/t/is-there-an-public-api-for-exercism-or-some-sort-of-certificate-generator/2336), no verified public history contract |
| SPOJ | Manual | Status page automation unconfirmed |
| CSES | Manual | Personal submission history requires access |
| GitHub | Public repositories | [List commits](https://docs.github.com/en/rest/commits/commits#list-commits) uses the default branch and author filter. Issue and pull request goals use [public events](https://docs.github.com/en/rest/activity/events). |
| Code360 | Manual | Authorized personal feed unconfirmed |
| InterviewBit | Manual | Personal practice feed unconfirmed |
| Project Euler | Manual | Solve totals cannot date individual submissions |
| Custom | Manual | HTTPS practice link, reviewed adapter code only |

| Native surface | Feasibility and degradation |
|---|---|
| Android notification, actions, progress, dismissal | [Runtime permission](https://developer.android.com/develop/ui/views/notifications/notification-permission), ongoing is dismissible, reconcile at legitimate updates |
| Background, boot, clock and timezone | [WorkManager](https://developer.android.com/develop/background-work/background-tasks/persistent) deferred, periodic minimum 15 minutes. Recompute after unlock and reopen. Force-stop may suppress delivery. |
| Foreground service | Only for qualifying user-visible work, avoid perpetual polling |
| Floating pill, cutout, orientation, sizing and hide | [WindowManager](https://developer.android.com/reference/android/view/WindowManager.LayoutParams) application overlay needs special access, system may hide it. Insets may be missing. Fall back to notification and in-app UI. |
| Alarm, snooze, sound, vibration | [Exact alarms](https://developer.android.com/about/versions/14/changes/schedule-exact-alarms) special access or inexact delivery. Channels and DND take priority, omit full-screen intent |
| iOS island, lock screen, countdown and deep links | [ActivityKit](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities) WidgetKit extension, limited duration, eligible hardware, no arbitrary overlays |
| Activity updates, background refresh | APNs activity token and signed target required, BackgroundTasks opportunistic |
| iOS alarms and actions | [AlarmKit](https://developer.apple.com/documentation/alarmkit) iOS 26+ authorization and App Intents, otherwise UserNotifications with ordinary sounds |
| Widgets | AppWidgetProvider and WidgetKit need native targets, stale snapshots possible |
| Storage, transfer, themes, charts | SecureStore for secrets, SQLite for history, user-directed exports contain personal data |
| Push and sync | FCM/APNs require deployment credentials and consent. Delivery isn't guaranteed |

# Architecture

Use npm workspaces with [Expo native builds](https://docs.expo.dev/develop/development-builds/introduction/). The phone owns local goals and evidence. A pure shared package evaluates UTC instants in the selected IANA zone. Platform adapters convert trusted endpoints to evidence and never fetch arbitrary links. Keep errors separate from evidence. The optional [Fastify](https://fastify.dev/) service uses PostgreSQL as durable authority and [BullMQ](https://docs.bullmq.io/guide/job-schedulers/) on Redis for deferred checks. Use [versioned migrations](https://www.prisma.io/docs/orm/v6/prisma-client/deployment/deploy-database-changes-with-prisma-migrate). Native reminders consume snapshots and expire at the next calendar boundary. Android first. Require device and provider validation before distribution.
