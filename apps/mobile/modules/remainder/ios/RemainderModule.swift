import ExpoModulesCore
import ActivityKit
import SwiftUI
#if canImport(AlarmKit)
import AlarmKit
@available(iOS 26.0, *)
struct PracticeMetadata: AlarmMetadata {}
#endif

public class RemainderModule: Module {
    private let alarmID = UUID(uuidString: "03718693-43AF-43E8-9FBE-7F0D932F5546")!
    public func definition() -> ModuleDefinition {
        Name("PracticeKit")
        AsyncFunction("end") { () async in
            for activity in Activity<Practice>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
        AsyncFunction("show") { (day: String, remaining: Int, done: Int, end: Double, names: String, urls: [String]) async throws in
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
            let expiry = Date(timeIntervalSince1970: end / 1000)
            let state = Practice.ContentState(remaining: remaining, done: done, end: expiry, names: names, urls: urls)
            let content = ActivityContent(state: state, staleDate: expiry)
            var found = false
            for activity in Activity<Practice>.activities {
                if activity.attributes.day == day {
                    await activity.update(content)
                    found = true
                } else {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
            }
            if !found && UserDefaults.standard.string(forKey: "dismissedDock") != day {
                let activity = try Activity.request(attributes: Practice(day: day), content: content, pushType: nil)
                Task {
                    for await status in activity.activityStateUpdates {
                        if status == .ended { break }
                        if status == .dismissed {
                            UserDefaults.standard.set(day, forKey: "dismissedDock")
                            break
                        }
                    }
                }
            }
        }
        AsyncFunction("alarm") { (timestamp: Double) async throws -> Bool in
            #if canImport(AlarmKit)
            if #available(iOS 26.0, *) {
                let manager = AlarmManager.shared
                try? manager.cancel(id: self.alarmID)
                guard timestamp > 0 else { return false }
                let authorization = try await manager.requestAuthorization()
                guard authorization == .authorized else { return false }
                let button = AlarmButton(text: "Stop", textColor: .white, systemImageName: "stop.fill")
                let alert = AlarmPresentation.Alert(title: "Time to practise", stopButton: button)
                let attributes = AlarmAttributes(presentation: AlarmPresentation(alert: alert), metadata: PracticeMetadata(), tintColor: .mint)
                let configuration = AlarmManager.AlarmConfiguration<PracticeMetadata>.alarm(
                    schedule: .fixed(Date(timeIntervalSince1970: timestamp / 1000)), attributes: attributes)
                _ = try await manager.schedule(id: self.alarmID, configuration: configuration)
                return true
            }
            #endif
            return false
        }
    }
}
