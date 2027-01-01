# Contributing to Reminder

Thanks for helping people keep track of daily practice. Fixes to platform adapters, Android behavior, accessibility, tests and documentation are welcome. See [contribution ideas](CONTRIBUTIONS.md) for a map of the project.

## Before you start

Search [issues](https://github.com/MSKReddy7/Reminder-/issues) for the same problem. Small fixes can go straight to a pull request. For changes to permissions, storage, data collection or reminder behavior, describe the intended experience and trade-offs in an issue first.

Use synthetic handles and responses. Keep account activity, tokens, signed builds, keystores, database exports and unredacted logs out of commits and reports. For security issues, use GitHub's private vulnerability reporting option if available. Otherwise ask a maintainer for a private contact without posting sensitive details.

## Local setup

Use Node.js 22 LTS with npm, Git and JDK 17. For Android, install Android Studio, platform 36, build tools 36.0.0, platform tools, CMake 3.22.1 and NDK 27.1.12297006. Accept the SDK licenses. A short checkout path helps avoid Windows native build path limits.

Fork [MSKReddy7/Reminder-](https://github.com/MSKReddy7/Reminder-/fork) and substitute your GitHub username below.

```sh
git clone https://github.com/YOUR-USERNAME/Reminder-.git
cd Reminder-
git remote add upstream https://github.com/MSKReddy7/Reminder-.git
git switch -c fix/dock-hint
npm ci
npm run generate
npm run check
npm test
```

The mobile app runs without PostgreSQL or Redis. For server changes, follow [the service setup guide](docs/api.md) and use a disposable development database. Integration tests create and delete test accounts.

### Android

Set `JAVA_HOME` and `ANDROID_HOME` for your machine. In PowerShell, adjust these example paths if needed.

```powershell
$env:JAVA_HOME="C:\Program Files\Java\jdk-17"
$env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
$env:Path="$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
adb devices
npm.cmd run android
```

Start an emulator or authorize USB debugging on a test phone first. Use a separate test device if the signed release is already installed. A debug build may have a different signing key. Do not uninstall a personal copy without exporting your data.

Run `npm start -w mobile` to restart Metro. Expo Go cannot load the Kotlin bridges. Keep the checked-in Android project intact. A clean Expo prebuild can overwrite native changes.

### What to test

| Change | Checks |
| --- | --- |
| All code changes | Run `npm run check` and `npm test` from the root. |
| Android or schedule | Build with the Gradle wrapper, then run `pwsh -File tests/policy.ps1` from the root. Test on a phone or emulator. |
| Platform adapter | Add fixtures for successful activity, an empty day, duplicate data, provider failure and throttling. Test date boundaries. |
| UI or dock | Show before and after screenshots using test data. Include Android version, screen size, theme and permission state. |
| API or storage | Apply migrations to a disposable database, then run `node --env-file=.env --import tsx --test tests/api.integration.ts`. Exercise restore and failure paths. |

For an Android emulator build from the repository root on Linux or macOS, run the following commands. On Windows, use `gradlew.bat` from the same directory.

```sh
cd apps/mobile/android
./gradlew :app:assembleDebug -PreactNativeArchitectures=x86_64 --max-workers=2
cd ../../..
pwsh -File tests/policy.ps1
```

For a schedule change, leave one test goal unfinished, close the app and verify each stage. Check that clearing an alert preserves the next scheduled time. Finish the last goal and confirm alerts stop. Repeat across midnight, a backward clock change and a denied permission. See [device validation](docs/testing.md).

### Optional iOS development

On macOS, install Xcode with the iOS 26 SDK and CocoaPods. From `apps/mobile`, run `npx expo prebuild --platform ios`. Verify the PracticeKit module, PracticeWidget embedding, app identifiers, signing, Live Activities and AlarmKit usage description in Xcode. Push notifications require the corresponding capability and remote notification background mode. Run `npx expo run:ios --device` on supported hardware. Save native changes before regenerating projects. iOS remains experimental.

## Submit a pull request

1. Keep the change focused and follow the style of neighboring files. Explain any new dependency or permission.
2. Add regression coverage and update user-facing docs where behavior changes. Avoid unrelated lockfile edits.
3. Run `git diff --check`. Review the staged diff, including generated files and images.
4. Commit with a descriptive message and push your branch to your fork. Open a pull request against `main`.
5. Describe the problem, solution and how to reproduce or verify it. Separate checks you ran from checks still needed. Link related issues.

## Building a release

From `apps/mobile/android`, set `NODE_ENV` to `production`. Run `./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a` for the phone APK or `./gradlew :app:bundleRelease` for an app bundle. Outputs are under `app/build/outputs`. Release builds are unsigned by default.

Maintainers should check the version in `apps/mobile/app.json` and `android/app/build.gradle` under the mobile workspace, verify the version code increases, sign outside Git and verify with `apksigner verify --print-certs`. Confirm the application ID, ABI and upgrade path. Update [the changelog](CHANGELOG.md), tag the tested revision and attach the signed APK and SHA-256 checksum to the GitHub release.
