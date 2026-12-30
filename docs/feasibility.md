# Feasibility before implementation

A manual entry is a user assertion. Public visibility alone does not establish permission for automated collection. "Unconfirmed" means no suitable documented feed verified in this review, not evidence that no API exists.

| Platform | Decision | Evidence and limits |
|---|---|---|
| LeetCode | Public LeetHub mirror or manual | [Terms](https://leetcode.com/terms/) prohibit scraping. No sanctioned third-party GraphQL submission calendar access established. Calendar totals alone cannot verify verdicts. The app can instead read [GitHub commits](https://docs.github.com/en/rest/commits/commits), an indirect signal using commit time. |
| CodeChef | Manual | [FAQ](https://www.codechef.com/faq) does not establish authorized submission access |
| Codeforces | Automatic | [user.status](https://codeforces.com/apiHelp/methods) public handle, creationTimeSeconds, id, OK verdict. Throttle shared IP. |
| GeeksforGeeks | Manual | Practice history API unconfirmed |
| TakeUForward | Manual | Sheet ticks cannot establish submission time |
| Monkeytype | Conditional | [Results API](https://api.monkeytype.com/docs) supports a public profile counter. Full result access requires owner's ApeKey, key-wide limits. Never take account passwords. |
| HackerRank | Manual | [Work API](https://www.hackerrank.com/work/apidocs/v4) covers hiring |
| HackerEarth | Manual | Assessment credentials do not grant general practice access |
| AtCoder | Manual | No first-party cross-contest feed confirmed. Third party mirror needs separate review |
| Codewars | Limited automatic | [Completed challenges](https://dev.codewars.com/) timestamps for kata completions only, repeat solutions unobservable |
| Exercism | Manual | [Community discussion](https://forum.exercism.org/t/is-there-an-public-api-for-exercism-or-some-sort-of-certificate-generator/2336), no verified public history contract |
| SPOJ | Manual | Status page automation unconfirmed |
| CSES | Manual | Personal submission history requires access |
| GitHub | Limited automatic | [Public events](https://docs.github.com/en/rest/activity/events) can lag, respect X-Poll-Interval, pushes are events, not private contributions |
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
