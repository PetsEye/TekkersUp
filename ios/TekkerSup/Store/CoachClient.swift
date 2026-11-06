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

        var request = URLRequest(url: endpoint, timeoutInterval: 60)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(body)

        let data: Data
        do {
            (data, _) = try await URLSession.shared.data(for: request)
        } catch {
            throw Failure(message: "Can't reach the coach")
        }
        let decoded = try? JSONDecoder().decode(Response.self, from: data)
        guard let note = decoded?.note else {
            throw Failure(message: decoded?.error ?? "Coach unavailable")
        }
        return note
    }
}
