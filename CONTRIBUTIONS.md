# Where to contribute

Start with the [setup and pull request guide](CONTRIBUTING.md). These examples are ideas for contributions, not assigned tasks. Check [open issues](https://github.com/MSKReddy7/Reminder-/issues) to see what others are working on.

| Area | Start here | Example contribution |
| --- | --- | --- |
| Today and History | [Mobile views](apps/mobile/src/App.tsx) | Check that long usernames, large fonts and countdowns fit narrow phones. |
| Profile checks | [Platform adapters](packages/platform-adapters) | Add a synthetic fixture for a changed public calendar format. |
| Scheduling | [Reminder engine](packages/reminder-engine) and [Android policy](apps/mobile/android/app/src/main/java/app/theremainder/mobile/Policy.kt) | Cover a time-zone transition or an interval that does not divide an hour evenly. |
| Floating dock | [Native view](apps/mobile/android/app/src/main/java/app/theremainder/mobile/FloatingDockView.kt) and [dock guide](docs/floating-dock.md) | Verify cutouts, landscape rotation and disabled animations. |
| Local data | [Store](apps/mobile/src/store.ts) and [storage tests](tests/storage.test.ts) | Check a restore from an older backup using fictional accounts. |
| Optional server | [Server](apps/server/src) and [API guide](docs/api.md) | Test service outages, delayed submissions or isolation between users. |
| Documentation | [README](README.md) and [device checklist](docs/testing.md) | Reproduce setup on a clean machine or clarify a permission prompt. |

## Proposing a platform

Explain what the game or platform exposes publicly and what counts toward a goal. Include an example with fictional data, the time zone used by the source, rate limits and how to distinguish a failed request from an empty day. Flag any sign-in requirement before implementation.

Use the platform's own data and respect its access controls. Avoid collecting passwords, browser cookies or private session tokens. If verification is unavailable, describe a manual goal instead.

## Reporting a device issue

Include the Reminder version, phone model, Android version, time zone and relevant permissions. For missed reminders, give the planned and actual times and say whether the screen was locked or the app was force-stopped. For a dock layout issue, include a cropped screenshot without private notifications or account information.
