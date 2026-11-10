import Foundation

enum Side: String, Codable, CaseIterable, Hashable {
    case right
    case left

    var label: String {
        self == .right ? "Right" : "Left"
    }
}

struct RepShot: Codable, Hashable {
    var speedKmh: Double
    var onTarget: Bool
}

struct RepResult: Codable, Identifiable, Hashable {
    var index: Int
    var values: [MetricKey: Double]
    var passed: [MetricKey: Bool]
    var score: Int
    /// Milliseconds on the monotonic clock when the rep was detected.
    var t: Double?
    var shot: RepShot?
    /// Skeleton replay frames (see Replay.swift). Only kept for the best and weakest rep.
    var frames: [[Double]]?

    var id: Int { index }
}

struct MetricSummary: Codable, Identifiable, Hashable {
    let key: MetricKey
    let label: String
    let unit: String
    let decimals: Int
    let min: Double
    let max: Double
    let avg: Double
    let inRangePct: Int

    var id: MetricKey { key }
}

/// AI coaching note from /api/coach, saved with the session so it's generated once.
struct CoachNote: Codable, Hashable {
    var headline: String
    var focus: String
    var why: String
    var nextSet: String
}

/// AI weekly training plan from /api/plan, kept on the device.
struct PlanSession: Codable, Hashable {
    var title: String
    var drillId: String
    var reps: Int
    var focus: String
    var cue: String
}

struct TrainingPlan: Codable, Hashable {
    var summary: String
    var sessions: [PlanSession]
    var createdAt: Date

    var expired: Bool {
        Date().timeIntervalSince(createdAt) > 7 * 86_400
    }
}

struct SessionRecord: Codable, Identifiable, Hashable {
    var id: UUID
    var drillId: String
    var side: Side
    var startedAt: Date
    var endedAt: Date
    var reps: [RepResult]
    var score: Int
    var summaries: [MetricSummary]
    var pointers: [String]
    var playerName: String?
    var coach: CoachNote?

    var drill: Drill? {
        Drill.find(drillId)
    }

    var durationSeconds: Int {
        max(0, Int((endedAt.timeIntervalSince(startedAt)).rounded()))
    }
}
