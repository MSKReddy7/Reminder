# Release notes

## [1.3.8](https://github.com/MSKReddy7/Reminder/releases/tag/v1.3.8)

- Open Monkeytype’s ApeKey settings from the account editor. The editor confirms whether an ApeKey is saved without revealing it.

## [1.3.7](https://github.com/MSKReddy7/Reminder/releases/tag/v1.3.7)

- GitHub checks recently pushed repositories first and stops when the daily target is met. A target of one checks for the first verified commit.
- A saved token enables checks of accessible collaborator, organization and private repositories. Public checking remains available without a token.
- The GitHub editor shows whether a token is saved and links directly to GitHub’s personal access token settings.

## [1.3.6](https://github.com/MSKReddy7/Reminder/releases/tag/v1.3.6)

- GitHub automatically discovers owned public repositories and counts distinct authored commits by local date. Previous push and all-event goals switch to Commits. Saved historical activity remains available.
- Today shows the number of commits and active repositories. Open Activity for short commit IDs and subjects.
- The phone reuses results for unchanged repositories and can resume interrupted scans after GitHub resets its rate limit. A read-only token is optional.
- Android builds use the original release certificate. GitHub Actions verifies the package and publishes a signed ARM64 APK and SHA-256 file after checks pass.

## [1.3.5](https://github.com/MSKReddy7/Reminder/releases/tag/v1.3.5)

**Reminder for Android** brings daily practice goals, background profile checks and a floating countdown into one app. It works without a separate Reminder account.

### Install

Download **Reminder-1.3.5-arm64.apk** from Assets on a phone running Android 8.0 or newer with an ARM64 processor. The ZIP and tar.gz files contain source code. Existing users can install over a build signed by the same key.

### Highlights

- Follow public activity across coding platforms, GitHub and Monkeytype. Add manual goals for other sites.
- See a 52-week history, streaks and live countdowns to the next refresh and alarm.
- Set independent schedules for silent notifications, alarm notifications and the floating dock.
- Open the pill manually to see **Tap anywhere to close**. During an island alarm the hint changes to **Tap anywhere to snooze**. Snoozing preserves the next scheduled time.
- Review permissions together, customize the dock and export history as JSON or CSV.

### Before you start

Check your time zone and enabled goals. Android battery restrictions and provider rate limits can delay checks. Some calendar connections depend on unofficial public pages. The dock may be unavailable when locked, but the final alarm can still sound. Use **Settings → Daily schedule → Silence current alarm** if needed.

### Verify the download

- Package `app.theremainder.mobile` · version code `27` · ABI `arm64-v8a`
- APK SHA-256 `f90d18f49e6b1456f8ff30ab166b86aaf9c6ec146360bef78de552906fb937fa`
- Signing certificate SHA-256 `3790dd44a91eec804a98bf82b96953ea938d96e913eda930d368426e5b6d4fd0`

[Setup and screenshots](https://github.com/MSKReddy7/Reminder#install) · [Report an issue](https://github.com/MSKReddy7/Reminder/issues/new/choose)
