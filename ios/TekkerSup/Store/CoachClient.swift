import Foundation

/// Calls the TEKKERSUP coach API. Only numbers are sent: no video, no email, no names.
enum CoachClient {
    struct Failure: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    private struct Metric: Encodable {
        let key: String
        let avg: Double
        let inRangePct: Int
    }

    private struct Shots: Encodable {
        let count: Int
        let onTarget: Int
        let avgKmh: Double
    }

    private struct History: Encodable {
        let daysAgo: Int
        let score: Int
        let summaries: [Metric]
    }

    private struct Request: Encodable {
        let drillId: String
        let side: String
        let score: Int
        let repScores: [Int]
        let summaries: [Metric]
        let shots: Shots?
        let history: [History]
    }

    private struct Response: Decodable {
        let note: CoachNote?
        let error: String?
    }

    private struct PlanDrill: Encodable {
        let drillId: String
        let sessions: Int
        let lastScore: Int?
        let bestScore: Int?
        let daysSinceLast: Int?
        let summaries: [Metric]
    }

    private struct PlanRequest: Encodable {
        let weeklyGoal: Int
        let side: String
        let drills: [PlanDrill]
    }

    private struct PlanBody: Decodable {
        let summary: String
        let sessions: [PlanSession]
    }

    private struct PlanResponse: Decodable {
        let plan: PlanBody?
        let error: String?
    }

    /// The plan endpoint sits next to the coach endpoint: .../api/coach -> .../api/plan.
    static var planEndpoint: URL? {
        endpoint.map { $0.deletingLastPathComponent().appendingPathComponent("plan") }
    }

    static func plan(from all: [SessionRecord], weeklyGoal: Int, side: Side) async throws -> TrainingPlan {
        guard let planEndpoint else { throw Failure(message: "Coach is not set up yet") }
        let now = Date()
        let drills = DrillCatalog.all.map { drill -> PlanDrill in
            let mine = all.filter { $0.drillId == drill.id && !$0.reps.isEmpty }
            let last = mine.first
            return PlanDrill(
                drillId: drill.id,
                sessions: mine.count,
                lastScore: last?.score,
                bestScore: mine.map(\.score).max(),
                daysSinceLast: last.map { max(0, Int(now.timeIntervalSince($0.startedAt) / 86_400)) },
                summaries: (last?.summaries ?? []).map { Metric(key: $0.key.rawValue, avg: $0.avg, inRangePct: $0.inRangePct) }
            )
        }
        let data = try await post(PlanRequest(weeklyGoal: weeklyGoal, side: side.rawValue, drills: drills), to: planEndpoint)
        let decoded = try? JSONDecoder().decode(PlanResponse.self, from: data)
        guard let plan = decoded?.plan, !plan.sessions.isEmpty else {
            throw Failure(message: decoded?.error ?? "Coach unavailable")
        }
        return TrainingPlan(summary: plan.summary, sessions: plan.sessions, createdAt: now)
    }

    private static func post<Body: Encodable>(_ body: Body, to url: URL) async throws -> Data {
        var request = URLRequest(url: url, timeoutInterval: 60)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        // The server can require a signed-in player; send the cloud session when there is one.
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

    static var endpoint: URL? {
        (Bundle.main.object(forInfoDictionaryKey: "CoachAPIURL") as? String).flatMap(URL.init(string:))
    }

    static func note(for session: SessionRecord, history all: [SessionRecord]) async throws -> CoachNote {
        guard let endpoint else { throw Failure(message: "Coach is not set up yet") }

        func metrics(_ s: SessionRecord) -> [Metric] {
            s.summaries.map { Metric(key: $0.key.rawValue, avg: $0.avg, inRangePct: $0.inRangePct) }
        }
        let shots = session.reps.compactMap(\.shot)
        let history = all
            .filter {
                $0.id != session.id && $0.drillId == session.drillId
                    && ($0.playerName ?? "") == (session.playerName ?? "")
                    && $0.startedAt < session.startedAt && !$0.reps.isEmpty
            }
            .sorted { $0.startedAt > $1.startedAt }
            .prefix(8)
            .map {
                History(
                    daysAgo: max(0, Int(session.startedAt.timeIntervalSince($0.startedAt) / 86_400)),
                    score: $0.score,
                    summaries: metrics($0)
                )
            }

        let body = Request(
            drillId: session.drillId,
            side: session.side.rawValue,
            score: session.score,
            repScores: session.reps.map(\.score),
            summaries: metrics(session),
            shots: shots.isEmpty ? nil : Shots(
                count: shots.count,
                onTarget: shots.filter(\.onTarget).count,
                avgKmh: shots.map(\.speedKmh).reduce(0, +) / Double(shots.count)
            ),
            history: Array(history)
        )

        let data = try await post(body, to: endpoint)
        let decoded = try? JSONDecoder().decode(Response.self, from: data)
        guard let note = decoded?.note else {
            throw Failure(message: decoded?.error ?? "Coach unavailable")
        }
        return note
    }
}
