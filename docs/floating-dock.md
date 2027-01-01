# Reminder floating dock

## Android

The release targets SDK 36 and requires Android 8.0 (API 26) or later. Use Settings → Permissions → Display over other apps to grant overlay access. Settings → Floating dock controls daily visibility. The daily schedule keeps its own notification and alarm switches. Preview pill and Preview panel show sample progress for up to five minutes without changing goal evidence. The preview pauses the auto-collapse timer. Outside taps minimize the panel in both preview and daily use when Collapse on outside touch is enabled.

The expanded panel shows the countdown with blinking separators, unfinished platforms, and a remaining count. For example, 2/7 left means two of seven selected goals are unfinished. The bar fills as you finish goals. Clock separators stay steady when Android animations are disabled.

During an island alarm, tapping the panel or an icon silences the current alarm and collapses the panel. Outside taps do the same when enabled. The next alarm stays on the fixed schedule. When the alarm is silent, platform icons can open their websites.

## Editing and reusing settings

In Settings → Floating dock, switch between Pill, Panel, Timers, Icons, Bar, Motion and Behavior. Numeric controls use physical pixels unless a time or percentage unit is shown. Tap a number to enter a value and finish editing to save it. Use the step buttons to adjust by one. Hex colors use six digits. Left edge and top margin are absolute positions. A shift moves the item relative to its automatic placement. Automatic height reserves space below the status bar. An explicit height can place the entire pill in the status bar region, where Android may intercept touches. New installations use a centered 365 × 89 pill and 1039 × 500 panel with a 25-pixel expanded top margin. Island preset restores the base layout and exact overrides without changing whether the dock is enabled. Existing installations keep their saved settings. Android requires overlay permission before display.

Each change saves locally and is included in backup and restore. Reset removes an individual override. Undo reverses recent adjustments during editing. Reset adjustments clears overrides and keeps the base settings. Values shows the base, overrides, density and screen dimensions without account details. To reuse the selected appearance in a subsequent build, read this view on the connected phone and use the saved overrides as the new defaults. Keep existing local edits on upgrade.

The panel uses the saved top margin from the screen edge and can overlap status icons without changing system bar visibility. For easier taps over the home screen and other apps, use Settings → Permissions → Island accessibility and enable Reminder island. Disable the service in Android Accessibility to return to ordinary overlays.

By default, the dock runs from 23:00 until midnight with unfinished goals. Each scheduled alarm expands the island. Tap the countdown or outside it to collapse and silence the current alarm. Long-pressing cannot dismiss the dock. Disable it in Settings → Daily schedule or Settings → Floating dock. When the screen is locked, the alarm still plays without a notification. Unlock to see the island or use Silence current alarm in Daily schedule. Quiet hours, pauses, rest days, completion and midnight stop alerts.

The preset uses Smooth with 100 ms opening and closing durations at 50% speed, or 200 ms each. In Motion, Slide widens the pill before moving the panel downward. Collapse reverses this path. At 200% speed the unmodified Slide transition opens in 320 ms and closes in 260 ms. Choose Clock, Smooth or Linear for the previous transitions.

Match Clock is enabled by default. The compact pill shows the app icon on the left and a live countdown on the right. The panel places the countdown above the unfinished platform icons and progress bar. The 576-pixel reference uses a 212 × 51 pill, a 9-pixel top inset and 6-pixel expanded side insets. At 1080 pixels this gives 398 × 96 and 1058 × 266, both starting at Y = 17. Overrides take precedence over the Clock preset. Manual X and Y use density-independent pixels. Camera bounds are physical pixels. The collapsed pill and expanded panel have separate opacity settings. Width and height are constrained for available space and camera clearance. The config uses percentages for opacity and animation speed. The imperative setOpacity method takes a fraction between 0.5 and 1.

An [ordinary overlay](https://developer.android.com/reference/android/view/WindowManager.LayoutParams#TYPE_APPLICATION_OVERLAY) stays below the status bar. Android may intercept taps there. The optional [accessibility overlay](https://developer.android.com/reference/android/view/WindowManager.LayoutParams#TYPE_ACCESSIBILITY_OVERLAY) needs no screen content, event subscriptions or gesture permissions. Android still controls protected surfaces, privacy indicators, lock screen and system gestures.

The island has no foreground-service notification. Android may terminate the process, which interrupts playback and removes the overlay until a later reconciliation. WorkManager handles polling separately. Exact alarm permission, battery limits, force-stop, overlay access and manufacturer restrictions affect timing and visibility.

The native bridge and event types live in apps/mobile/src/useFloatingDock.ts. Normal reminders update the native snapshot independently of React component lifetime. Direct show accepts an explicit set of goals and a future end timestamp in milliseconds. Use preview for temporary samples. React Native listeners may be absent when the app is closed. Native platform links and minimization work independently.

## iOS

The Expo config plugin adds the WidgetKit extension with shared ActivityKit attributes. A running app can request a Live Activity on eligible devices. SwiftUI supplies the Lock Screen view and Dynamic Island compact, minimal and expanded presentations. iOS manages visibility and dismissal. Starting exactly at the scheduled time while terminated requires additional push-to-start infrastructure. Xcode signing, provisioning and real hardware validation are required on macOS.
