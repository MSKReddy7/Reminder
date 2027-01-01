# The Remainder

Android-first development build for daily practice accountability. The local app works without a server account. An optional self-hosted service checks public accounts when the phone is closed. This repository is under development. See [validation and remaining work](docs/testing.md) before using alarms or deploying.

- [Platform and native feasibility, architectural decisions and references](docs/feasibility.md)
- [Local storage, verification, platform adapters and permissions](docs/architecture.md)
- [Backend deployment and API](docs/api.md)
- [Test commands, limitations and device test plan](docs/testing.md)

## Windows development

Use a short path on an NTFS drive. Install Git, Node 22 LTS or compatible newer Node with npm, Android Studio, JDK 17, Android platform 36, build tools 36.0.0, platform tools, CMake 3.22.1 and NDK 27.1.12297006. Use SDK Manager to accept required licenses. Enable hardware virtualization for the emulator or connect an authorized USB debug device.

Run from the repository root in PowerShell. Set JAVA_HOME to your actual JDK 17 directory.

```powershell
$env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
$env:JAVA_HOME="C:\Program Files\Java\jdk-17"
$env:Path="$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
npm.cmd ci
npm.cmd run generate
npm.cmd run check
npm.cmd test
adb devices
npm.cmd run android
```

Use `npm.cmd start -w mobile` to restart Metro for an installed development build. Expo Go cannot load these bridges. Keep the checked-in Android project. A clean Expo prebuild would replace native edits. Do not commit generated credentials.

On first launch, review missing permissions one at a time or choose Set up later. Then choose platforms. Set a public username or manual label, rule and target. Open Settings to configure the IANA time zone, stage times, quiet hours and permissions. Test on the actual device before relying on delivery. Defaults are Asia/Kolkata and 12:00, 18:00 and 23:00. Generic builds start with the daily island enabled, subject to overlay access. Notification and alarm schedules can be enabled separately. The personal update enables the requested schedule once. Android checks pending automatic goals sequentially each minute. Completed accounts rest until the configured calendar date changes in either direction. Manual refresh remains available. Pending goals get one clearable noon notice, half-hourly notifications from 18:00 through 22:30, then a countdown dock and alarm every five minutes from 23:00 through 23:55. The [native floating dock](docs/floating-dock.md) starts at 17:00 with pending goals. Tap the pill to expand it and tap outside to collapse it. Completion silences reminders. Android may delay background work and alarms in idle mode. Providers may limit requests. Force-stopping the app suspends work until it is reopened. Without overlay access the alarm notification still works. Use Settings to manage special access, change timing or turn reminders off.

## APK and AAB

```powershell
Set-Location apps/mobile/android
$env:NODE_ENV="development"
.\gradlew.bat :app:assembleDebug
$env:NODE_ENV="production"
.\gradlew.bat :app:assembleRelease :app:bundleRelease
```

Find artifacts in `app/build/outputs/apk` and `app/build/outputs/bundle`. Debug requires Metro. For a single emulator use `-PreactNativeArchitectures=x86_64`. Release outputs are unsigned by default. Use Android Studio's Generate Signed Bundle or APK with an external upload key, store credentials outside Git and verify the signing certificate and application ID before internal testing. Do not distribute debug builds.

## iOS development on macOS

Install Xcode with iOS 26 SDK, CocoaPods and the same Node dependencies. In apps/mobile run `npx expo prebuild --platform ios`. The local PracticeKit module lives under modules/remainder/ios. The Expo plugin adds the PracticeWidget Live Activity extension. Open the generated workspace and verify its source membership and embedding. Select a development team, assign unique bundle identifiers, embed the extension, and verify NSSupportsLiveActivities and NSAlarmKitUsageDescription in the app Info.plist. For push also enable Push Notifications and Background Modes → Remote notifications. Run `npx expo run:ios --device` and test on supported hardware. Archive through Xcode after validation. Do not regenerate the extension project after configuring it without saving your work.

## Repository

npm workspaces hold the React Native app, Fastify process, shared evidence types, adapter registry and pure reminder engine. PostgreSQL migrations live in prisma/migrations. The Windows workspace uses local Git on main. No GitHub destination or distribution signing identity is assumed.
