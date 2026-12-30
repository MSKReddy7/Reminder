import ActivityKit
import SwiftUI
import WidgetKit

@main
struct PracticeWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: Practice.self) { context in
            VStack(alignment: .leading) {
                Text("The Remainder · \(context.state.remaining) left").font(.headline)
                Text(context.state.names).lineLimit(2)
                ProgressView(value: Double(context.state.done), total: Double(max(1,context.state.done + context.state.remaining))).tint(.mint)
                Text(context.state.end, style: .timer).monospacedDigit()
            }.padding().widgetURL(URL(string:"remainder://today"))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Text("Practice").bold() }
                DynamicIslandExpandedRegion(.trailing) { Text("\(context.state.remaining) left") }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack {
                        Text(context.state.names).lineLimit(1)
                        Text(context.state.end, style: .timer).monospacedDigit()
                    }
                }
            } compactLeading: {
                Image(systemName:"checkmark.circle").foregroundStyle(.mint)
            } compactTrailing: {
                Text("\(context.state.remaining)")
            } minimal: {
                Text("\(context.state.remaining)").foregroundStyle(.mint)
            }.widgetURL(URL(string:"remainder://today"))
        }
    }
}
