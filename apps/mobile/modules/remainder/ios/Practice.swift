import ActivityKit

@available(iOS 16.2, *)
struct Practice: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var remaining: Int
        var done: Int
        var end: Date
        var names: String
    }
    var day: String
}
