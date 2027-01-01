<div align="center">
  <img src="docs/screenshots/mark.svg" width="84" alt="">
  <h1>Reminder</h1>
  <p><strong>See what’s left to practise today.</strong><br>
  Track coding, GitHub activity and typing goals on Android. Reminders stop when you finish.</p>
  <p>
    <a href="https://github.com/MSKReddy7/Reminder/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/MSKReddy7/Reminder?color=49c998&amp;label=Download"></a>
    <img alt="Android 8 and later" src="https://img.shields.io/badge/Android-8%2B-49c998">
    <a href="https://github.com/MSKReddy7/Reminder/actions/workflows/check.yml"><img alt="Build and tests" src="https://github.com/MSKReddy7/Reminder/actions/workflows/check.yml/badge.svg"></a>
  </p>
  <p><a href="#install">Install</a> · <a href="#platforms">Platforms</a> · <a href="#daily-schedule">Schedule</a> · <a href="#privacy-and-permissions">Privacy</a> · <a href="CONTRIBUTING.md">Contribute</a></p>
</div>

| Today | History |
|:---:|:---:|
| <img src="docs/screenshots/today.png" width="365" alt="Today with seven of eight goals complete and the compact countdown at the camera"> | <img src="docs/screenshots/history.png" width="365" alt="History showing a 52-week activity calendar, streaks and completion rates"> |
| Filter goals by pending or done. | Review streaks and weekly, monthly and yearly totals. |

## Install

1. Download the **ARM64 APK** from [Releases](https://github.com/MSKReddy7/Reminder/releases/latest) on an Android 8.0+ phone. Choose the APK under **Assets**. The source archives are for developers.
2. Open the file. If Android asks, allow installation from the browser or file manager you used. You can turn that permission off afterward.
3. Open **Reminder**. The setup screen skips permissions you already granted. You can return to **Settings → Permissions** later.
4. In **Platforms**, add a public username, choose what counts and set a daily target. Repeat for each goal. Disable accounts you want to leave out.
5. Check your time zone under **Settings → Daily schedule**. The default is `Asia/Kolkata`. Open **Today** and tap refresh to check the first results.

To update, install a newer signed APK over the existing app. If Android reports a signing conflict, export a JSON backup before considering an uninstall. Uninstalling removes local data.

## Platforms

Reminder checks each supported service directly. You can track several accounts on one platform. No Reminder account or self-hosted server is required.

| Platform | What counts |
| --- | --- |
| LeetCode, CodeChef, GeeksforGeeks, HackerRank, TakeUForward | Daily activity from each site's public submission calendar. A submission count does not guarantee an accepted solution. |
| Codeforces | Accepted submissions, all submissions or unique problems. |
| GitHub | **Commits** checks for commits you authored today on a default branch, newest pushes first. Separate issue and pull request goals are also available. |
| Monkeytype | Increases in the public completed-test count after the first daily reading. An optional ApeKey enables timestamped results and speed, accuracy and duration filters. |
| Codewars | Unique completed kata. |
| Manual goals | HackerEarth, AtCoder, Exercism, SPOJ, CSES, Code360, InterviewBit, Project Euler and custom practice links. |

Some calendars use unofficial public pages. Review [provider restrictions](docs/feasibility.md) before enabling those checks. Public results can arrive late. A hidden profile, a changed site layout or a provider rate limit can delay verification.

**GitHub setup.** Choose **Platforms → GitHub → Commits** and enter your username. No repository list is needed. Reminder uses your selected time zone and the commit author date. It skips repositories without a push today and stops once your target is met. A target of one verifies the first match instead of counting every commit. GitHub activity never counts toward other platforms.

If you hit a GitHub quota, Reminder respects the retry window. Without a token, checks cover your public repositories. A read-only token also checks accessible private, collaborator and organization repositories. Matching repository names and commit subjects are stored in local history and included in exports. The token stays in the device's secure storage and is excluded from backups. The command-line example requires the `GITHUB_TOKEN` environment variable.

## Daily schedule

Android checks unfinished automatic goals one after another, even when the app is closed. Set a whole-minute interval in **Settings → Profile refresh**. The default is one minute. Values of 1,440 minutes or more schedule the next check at midnight. Completed profiles rest until the calendar date changes in your selected time zone. You can still refresh manually.

| Default time | What happens while a goal is pending | Repeat |
| --- | --- | --- |
| Noon to 5:30 PM | A silent notification shows progress. Swipe it away to clear it. | 60 minutes |
| 5:30 PM to 11 PM | A notification rings. Clearing it silences that alarm. | 60 minutes |
| 11 PM to midnight | The floating dock expands and rings without a reminder notification. Tap to snooze. | 10 minutes |

Edit all three starts and intervals in **Daily schedule**. Intervals under an hour follow clock multiples. For example, a 20-minute interval rings at :00, :20 and :40 within its period. Longer intervals start at the period boundary. Snoozing at 11:03 PM leaves the next 11:10 PM alarm in place.

All selected goals complete? Alerts stop. You can also set quiet hours, weekly rest days, vacation mode or a one-hour pause. If the screen is locked, the last alarm can sound even when the dock cannot appear. Open **Settings → Daily schedule → Silence current alarm** to stop it.

| Floating dock | Live countdowns |
|:---:|:---:|
| <img src="docs/screenshots/dock.png" width="365" alt="Manually opened dock showing one unfinished platform, progress and Tap anywhere to close"> | <img src="docs/screenshots/countdown.png" width="365" alt="Next alarm and next refresh showing the scheduled time and seconds remaining"> |
| Tap the pill to expand. The clock separators blink and the icons show unfinished goals. | The bottom of Today shows each scheduled time and a countdown in seconds. |

The dock says **close** when you open it and **snooze** while an alarm is ringing. Both return to the compact pill. Adjust the position, size, typography, colors, icons, progress bar, animation and tap behavior in [Floating dock settings](docs/floating-dock.md). Preview changes without changing your goals.

<details>
<summary><strong>See phone screenshots of Settings and Daily schedule</strong></summary>

<p align="center">
  <img src="docs/screenshots/settings.png" width="39%" alt="Settings showing permissions, refresh, rest days, floating dock and data controls">
  <img src="docs/screenshots/schedule.png" width="39%" alt="Daily schedule with three editable periods and a time zone selector">
</p>

Choose AMOLED, dark, light or system appearance. Screenshots are cropped from a physical Android phone. They show different days and times.

</details>

## Privacy and permissions

| Android access | What it enables |
| --- | --- |
| Notifications | Progress and alarm notifications during the first two periods. |
| Alarms & reminders | Scheduling alerts at the selected times. |
| Display over other apps | Showing the dock outside Reminder. |
| Island accessibility | Optional overlay above the status bar for easier taps. The service does not read screen content or perform gestures. |
| Battery exemption | May reduce background delays at the cost of battery life. |

Android can delay background jobs or interrupt playback. After a force-stop, reopen Reminder. If checks are late, review battery restrictions and the last successful refresh before shortening the interval.

Goals, settings and history are stored locally. Automatic checks send the relevant handle to the selected service. The optional [verification server](docs/api.md) requires separate configuration. **Settings → Local data** exports CSV summaries or a JSON backup. Backups contain personal activity. Restoring JSON replaces local records and requires re-entering credentials. Keep exports private.

## Development

The Android client uses React Native, Expo, TypeScript and Kotlin. WorkManager handles background checks and AlarmManager schedules reminders. SQLite stores activity history. The optional Fastify service uses PostgreSQL, Redis and BullMQ.

- [Build locally and run checks](CONTRIBUTING.md) · [Contribution ideas](CONTRIBUTIONS.md)
- [Architecture and data storage](docs/architecture.md) · [Platform limitations](docs/feasibility.md)
- [Testing and device checklist](docs/testing.md) · [Release notes](CHANGELOG.md)

The downloadable build is for Android ARM64. The repository also contains experimental iOS and Live Activity code that requires separate device validation.

[Report a bug](https://github.com/MSKReddy7/Reminder/issues/new/choose) · [Request a feature](https://github.com/MSKReddy7/Reminder/issues/new/choose)
