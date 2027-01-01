import ActivityKit
import SwiftUI
import WidgetKit

private struct PracticeProgress: View {
    let state: Practice.ContentState
    var body: some View {
        let total = max(1, state.done + state.remaining)
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("\(state.done) done · \(state.remaining) left")
                Spacer()
                Text("\(state.done * 100 / total)%").foregroundStyle(.mint)
            }.font(.subheadline.bold())
            ProgressView(value: Double(state.done), total: Double(total)).tint(.mint)
            Text(state.names).font(.caption).lineLimit(1)
            HStack {
                ForEach(Array((state.urls ?? []).enumerated()), id: \.offset) { index, value in
                    if let url = URL(string: value), url.scheme == "https" {
                        Link(destination: url) {
                            Image(systemName: "\(index + 1).circle.fill")
                        }.accessibilityLabel(url.host ?? "Platform")
                    }
                }
                Spacer()
                Text(timerInterval: Date.distantPast...state.end, countsDown: true)
                    .monospacedDigit().multilineTextAlignment(.trailing)
                    .frame(width: 98)
            }
        }
    }
}

@main
struct PracticeWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: Practice.self) { context in
            VStack(alignment: .leading, spacing: 6) {
                Text("The Remainder").font(.headline)
                PracticeProgress(state: context.state)
            }
            .padding().activityBackgroundTint(.black)
            .foregroundStyle(.white).widgetURL(URL(string:"remainder://today"))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Text("The Remainder").bold() }
                DynamicIslandExpandedRegion(.trailing) {
                    Link("Open", destination: URL(string:"remainder://today")!).tint(.mint)
                }
                DynamicIslandExpandedRegion(.bottom) { PracticeProgress(state: context.state) }
            } compactLeading: {
                ProgressView(value: Double(context.state.done), total: Double(max(1,context.state.done + context.state.remaining)))
                    .progressViewStyle(.circular).tint(.mint)
            } compactTrailing: {
                Text("\(context.state.remaining) left").monospacedDigit()
            } minimal: {
                Text("\(context.state.remaining)").foregroundStyle(.mint)
            }.widgetURL(URL(string:"remainder://today"))
        }
    }
}
