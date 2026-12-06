import Foundation

/// One turn in the coach chat.
struct ChatMessage: Identifiable, Hashable {
    let id: UUID
    let role: String
    let content: String
    var drill: DrillBlueprint?

    init(id: UUID = UUID(), role: String, content: String, drill: DrillBlueprint? = nil) {
        self.id = id
        self.role = role
        self.content = content
        self.drill = drill
    }
}

/// Calls /api/chat. Only drill ids, numbers and metric labels leave the device:
/// no video, no email, no player names.
enum ChatClient {
    struct Failure: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    struct Reply {
        let reply: String
        let drill: DrillBlueprint?
    }

    private struct WireMessage: Encodable {
        let role: String
        let content: String
    }

    private struct Recent: Encodable {
        let drillId: String
        let daysAgo: Int
        let score: Int
    }

    private struct Context: Encodable {
        let side: String
        let weeklyGoal: Int
        let recent: [Recent]
        let weakest: [String]
    }

    private struct Request: Encodable {
        let messages: [WireMessage]
        let context: Context
    }

    private struct Response: Decodable {
        let reply: String?
        let hasDrill: Bool?
        let drill: DrillBlueprint?
        let error: String?
    }

    /// The chat endpoint sits next to the coach endpoint: .../api/coach -> .../api/chat.
    static var endpoint: URL? {
        CoachClient.endpoint.map { $0.deletingLastPathComponent().appendingPathComponent("chat") }
    }

    static func send(
        messages: [ChatMessage],
        sessions: [SessionRecord],
        side: Side,
        weeklyGoal: Int
    ) async throws -> Reply {
        guard let endpoint else { throw Failure(message: "Coach is not set up yet") }

        let body = Request(
            messages: messages.suffix(12).map { WireMessage(role: $0.role, content: $0.content) },
            context: context(sessions: sessions, side: side, weeklyGoal: weeklyGoal)
        )

        let data = try await post(body, to: endpoint)
        let decoded = try? JSONDecoder().decode(Response.self, from: data)
        guard let reply = decoded?.reply else {
            throw Failure(message: friendly(decoded?.error))
        }
        return Reply(reply: reply, drill: decoded?.hasDrill == true ? decoded?.drill : nil)
    }

    /// Mirrors src/lib/chat.ts: the recent sessions plus metrics that most often fall outside target.
    private static func context(sessions: [SessionRecord], side: Side, weeklyGoal: Int) -> Context {
        let now = Date()
        let recent = sessions
            .filter { !$0.reps.isEmpty }
            .prefix(8)
            .map {
                Recent(
                    drillId: $0.drillId,
                    daysAgo: max(0, Int(now.timeIntervalSince($0.startedAt) / 86_400)),
                    score: $0.score
                )
            }

        struct Row {
            var inRange = 0.0
            var count = 0
            var label = ""
        }
        var byMetric: [MetricKey: Row] = [:]
        for session in sessions.prefix(12) {
            for summary in session.summaries {
                var row = byMetric[summary.key] ?? Row()
                row.inRange += Double(summary.inRangePct)
                row.count += 1
                row.label = summary.label
                byMetric[summary.key] = row
            }
        }
        let weakest = byMetric.values
            .compactMap { row -> (label: String, pct: Double)? in
                guard row.count > 0 else { return nil }
                return (row.label, row.inRange / Double(row.count))
            }
            .filter { $0.pct < 80 }
            .sorted { $0.pct < $1.pct }
            .prefix(4)
            .map { "\($0.label) (\(Int($0.pct.rounded()))% in range)" }

        return Context(
            side: side.rawValue,
            weeklyGoal: weeklyGoal,
            recent: Array(recent),
            weakest: Array(weakest)
        )
    }

    private static func post<Body: Encodable>(_ body: Body, to url: URL) async throws -> Data {
        var request = URLRequest(url: url, timeoutInterval: 60)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let token = await Cloud.accessToken() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        request.httpBody = try JSONEncoder().encode(body)
        do {
            return try await URLSession.shared.data(for: request).0
        } catch {
            throw Failure(message: "Can't reach the coach")
        }
    }

    /// The server's error text is shown as is, except for a missing key where a plain hint is clearer.
    private static func friendly(_ raw: String?) -> String {
        guard let raw, !raw.isEmpty else { return "Coach unavailable" }
        let lower = raw.lowercased()
        if lower.contains("api key") || lower.contains("claude") || lower.contains("not set up") {
            return "Coach is not set up yet (no Claude API key on the server)"
        }
        return raw
    }
}
