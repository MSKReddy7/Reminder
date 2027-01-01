# Verification and remaining work

Use a dedicated development database. The integration tests create temporary users and delete them. The stack test uses the public GitHub account octocat and requires outbound access.

```powershell
npm.cmd run generate
npm.cmd run check
npm.cmd test
node --env-file=.env --import tsx --test tests/api.integration.ts
node --env-file=.env --import tsx --test tests/stack.e2e.ts
.\tests\policy.ps1
Set-Location apps/mobile
npx.cmd expo export --platform android --platform ios
```

The Kotlin policy script uses the Gradle 9.3.1 wrapper's cached compiler and JDK 17. Run the wrapper once to populate the cache. Node's built-in SQLite driver exercises actual SQL with substitutes for the Expo, MMKV and SecureStore bridges. These checks cover midnight, delayed recovery, DST transitions, acceptance and duplicate IDs, manual history, invalid restore rollback, quiet hours, stage boundaries, outages, throttling, authentication, device isolation, delayed verdicts, overlay geometry and snooze boundaries.

## Device validation before release

On a clean standalone installation with Maestro available run `maestro test tests/mobile.yaml`. This covers a manual goal and process restart. For development builds connect Metro first. Additional physical-device checks are required.

1. Set the three stages a few minutes apart and leave one platform pending. Deny each permission in turn, verify dashboard access and confirm the last period has no notification fallback when the dock is unavailable.
2. Enable notifications, dismiss the progress notification, confirm it stays dismissed until a legitimate update. Rotate, change display scale and test cutout and manual positioning. Verify tapping outside the pill reaches the other app.
3. Test alarm channel sound, DND, vibration, stop and each snooze. Check end-of-day cancellation and completion while snoozed. Reboot, change timezone and clock, go offline and test the next unlock.
4. Check rest, vacation, unknown-provider and late-evidence history. Compare foreground, system-killed and force-stopped delivery. Inspect screen-reader labels, large type and theme contrast.
5. Pair two physical devices. Test permission revocation, expired keys, rate limits, encrypted token storage, push delivery and account deletion.
6. On iOS test the extension target, lock screen, island sizes, authorization, expiration and fallback notification on pre-26 hardware.

## Release coverage

The ARM64 APK is signed for direct installation. The Android 1.3.5 checks included build and signature verification, a physical phone upgrade, manual opening and closing of the dock, and automated tests of the alarm and preview hints. A complete device matrix, store permission review, end-to-end push setup and iOS device validation remain outstanding.

Provider checks use bounded public data and can be delayed or rate limited. Android may interrupt an overlay or alarm. Test your own device and inspect dependency advisories before deploying the optional server.

## Earlier development builds

The Windows build completed 511 Gradle tasks for the debug x86_64 APK. apksigner verified its v2 debug signature. On the Android API 37 emulator the app started via Metro, saved two manual accounts, changed from [50%](android-dashboard.png) to [100%](android-complete.png), and retained both entries and a one-day streak after a forced app restart. The floating gear in the screenshots belongs to the Expo development client. This was an ADB smoke test. The full physical-device checklist and Maestro suite have not run.

Strict TypeScript, nine local tests, PostgreSQL integration, JVM policy checks and an end-to-end Compose check of public GitHub activity passed locally. Metro exported both Android and iOS bundles. Swift, device push, overlay, audible alarms and release builds still require validation. GitHub Actions is configured but has not run remotely.
