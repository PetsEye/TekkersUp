import Foundation

private let sessionsKey = "tekkersup.sessions"
private let configKey = "tekkersup.config"
private let planKey = "tekkersup.plan"
private let settingsAtKey = "tekkersup.settingsAt"
private let deletedKey = "tekkersup.deleted"
private let ownerKey = "tekkersup.owner"

struct DrillProgress {
    let count: Int
    let last: Int?
    let best: Int?
}

struct Config: Codable, Equatable {
    var kickingSide: Side = .right
    /// Speak the countdown and a short cue after each rep.
    var voiceCues = true
    /// Reps per set. 0 means open-ended: the set ends when the player stops.
    var repTarget = 0
    /// Sessions per week the player is aiming for.
    var weeklyGoal = 3

    init() {}

    // Older saved configs have no voiceCues key, so decode every field leniently.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        kickingSide = try c.decodeIfPresent(Side.self, forKey: .kickingSide) ?? .right
        voiceCues = try c.decodeIfPresent(Bool.self, forKey: .voiceCues) ?? true
        repTarget = try c.decodeIfPresent(Int.self, forKey: .repTarget) ?? 0
        weeklyGoal = try c.decodeIfPresent(Int.self, forKey: .weeklyGoal) ?? 3
    }
}

/// Saved sessions and settings, persisted as JSON in UserDefaults.
@MainActor
final class AppStore: ObservableObject {
    @Published var sessions: [SessionRecord] {
        didSet {
            save(sessions, key: sessionsKey)
            if !applyingRemote { onLocalChange?() }
        }
    }

    @Published var config: Config {
        didSet {
            save(config, key: configKey)
            if !applyingRemote, config != oldValue { markSettingsChanged() }
        }
    }

    // ---- Bookkeeping for cloud sync ----

    /// Called after a change the player made (not one applied by sync), so sync can be scheduled.
    var onLocalChange: (() -> Void)?
    private var applyingRemote = false

    /// When settings or the plan last changed on this device (ms). Sync uses it for last-write-wins.
    var settingsChangedAt: Double {
        get { defaults.double(forKey: settingsAtKey) }
        set { defaults.set(newValue, forKey: settingsAtKey) }
    }

    /// Ids of sessions deleted here that the cloud has not been told about yet.
    var pendingDeletes: [String] {
        get { defaults.stringArray(forKey: deletedKey) ?? [] }
        set { defaults.set(newValue, forKey: deletedKey) }
    }

    /// The cloud user whose data is on this device, so one player's sessions never upload into another's account.
    var dataOwner: String? {
        get { defaults.string(forKey: ownerKey) }
        set { defaults.set(newValue, forKey: ownerKey) }
    }

    private func markSettingsChanged() {
        settingsChangedAt = Date().timeIntervalSince1970 * 1000
        onLocalChange?()
    }

    /// Applies a sync result without counting it as an edit by the player.
    func applyRemote(sessions newSessions: [SessionRecord]? = nil, config newConfig: Config? = nil, plan newPlan: TrainingPlan?? = nil) {
        applyingRemote = true
        defer { applyingRemote = false }
        if let newSessions, newSessions != sessions { sessions = newSessions }
        if let newConfig, newConfig != config { config = newConfig }
        if let newPlan, newPlan != plan { plan = newPlan }
    }

    @Published var plan: TrainingPlan? {
        didSet {
            if let plan { save(plan, key: planKey) } else { defaults.removeObject(forKey: planKey) }
            if !applyingRemote, plan != oldValue { markSettingsChanged() }
        }
    }

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        self.sessions = Self.load([SessionRecord].self, key: sessionsKey, defaults: defaults) ?? []
        self.config = Self.load(Config.self, key: configKey, defaults: defaults) ?? Config()
        let saved = Self.load(TrainingPlan.self, key: planKey, defaults: defaults)
        // Drop plans that name drills this build doesn't have.
        self.plan = saved.flatMap { plan in plan.sessions.allSatisfy { Drill.find($0.drillId) != nil } ? plan : nil }
    }

    func add(_ records: [SessionRecord]) {
        sessions = records + sessions
    }

    func setCoach(_ note: CoachNote, for id: UUID) {
        guard let index = sessions.firstIndex(where: { $0.id == id }) else { return }
        sessions[index].coach = note
    }

    func delete(_ id: UUID) {
        if Cloud.enabled { pendingDeletes.append(id.uuidString.lowercased()) }
        sessions.removeAll { $0.id == id }
    }

    func clearSessions() {
        if Cloud.enabled { pendingDeletes += sessions.map { $0.id.uuidString.lowercased() } }
        sessions = []
    }

    func session(_ id: UUID) -> SessionRecord? {
        sessions.first { $0.id == id }
    }

    /// Score history for one drill, optionally for one foot. Sessions are stored newest first.
    func progress(for drillId: String, side: Side? = nil) -> DrillProgress {
        let mine = sessions.filter { $0.drillId == drillId && (side == nil || $0.side == side) }
        return DrillProgress(count: mine.count, last: mine.first?.score, best: mine.map(\.score).max())
    }

    /// Average of the last three scores on one foot, so the gap between strong and weak foot is visible.
    func footAverage(for drillId: String, side: Side) -> Int? {
        let scores = sessions
            .filter { $0.drillId == drillId && $0.side == side && !$0.reps.isEmpty }
            .prefix(3)
            .map(\.score)
        return scores.isEmpty ? nil : Int((Double(scores.reduce(0, +)) / Double(scores.count)).rounded())
    }

    /// The session of the same drill, foot and player recorded just before this one.
    func previous(to session: SessionRecord) -> SessionRecord? {
        sessions
            .filter {
                $0.id != session.id && $0.drillId == session.drillId && $0.side == session.side
                    && ($0.playerName ?? "") == (session.playerName ?? "")
                    && $0.startedAt < session.startedAt
            }
            .max { $0.startedAt < $1.startedAt }
    }

    /// Which planned sessions are done: each session trained since the plan was made ticks off the first
    /// unticked planned session of the same drill.
    func planProgress(_ plan: TrainingPlan) -> [Bool] {
        var done = Array(repeating: false, count: plan.sessions.count)
        for session in sessions where session.startedAt >= plan.createdAt && !session.reps.isEmpty {
            if let i = plan.sessions.indices.first(where: { !done[$0] && plan.sessions[$0].drillId == session.drillId }) {
                done[i] = true
            }
        }
        return done
    }

    /// Sessions since Monday 00:00 local time.
    func sessionsThisWeek(now: Date = Date()) -> Int {
        // Weeks run Monday to Sunday everywhere, to match the web app.
        var calendar = Calendar.current
        calendar.firstWeekday = 2
        guard let week = calendar.dateInterval(of: .weekOfYear, for: now) else { return 0 }
        return sessions.filter { $0.startedAt >= week.start }.count
    }

    /// Consecutive days trained, ending today (or yesterday, so the streak isn't lost before today's session).
    func streakDays(now: Date = Date()) -> Int {
        let calendar = Calendar.current
        let days = Set(sessions.map { calendar.startOfDay(for: $0.startedAt) })
        var day = calendar.startOfDay(for: now)
        if !days.contains(day), let yesterday = calendar.date(byAdding: .day, value: -1, to: day) {
            day = yesterday
        }
        var streak = 0
        while days.contains(day), let previous = calendar.date(byAdding: .day, value: -1, to: day) {
            streak += 1
            day = previous
        }
        return streak
    }

    /// Records this session set, compared with the same player's earlier sessions.
    func personalBests(for session: SessionRecord) -> [String] {
        guard !session.reps.isEmpty else { return [] }
        let earlier = sessions.filter {
            $0.id != session.id && ($0.playerName ?? "") == (session.playerName ?? "") && $0.startedAt < session.startedAt
        }
        let sameDrill = earlier.filter { $0.drillId == session.drillId && !$0.reps.isEmpty }
        var out: [String] = []

        if let top = sameDrill.map(\.score).max(), session.score > top {
            out.append("Best score yet")
        }
        func speeds(_ s: SessionRecord) -> [Double] { s.reps.compactMap { $0.shot?.speedKmh } }
        if let mine = speeds(session).max(), let before = earlier.flatMap(speeds).max(), mine > before {
            out.append("Fastest shot: \(Int(mine.rounded())) km/h")
        }
        if let most = sameDrill.map(\.reps.count).max(), session.reps.count > most {
            out.append("Most reps: \(session.reps.count)")
        }
        if session.reps.count >= 3, session.reps.allSatisfy({ $0.score == 100 }),
           !sameDrill.contains(where: { $0.score == 100 }) {
            out.append("First perfect set")
        }
        return out
    }

    private func save<T: Encodable>(_ value: T, key: String) {
        if let data = try? JSONEncoder().encode(value) {
            defaults.set(data, forKey: key)
        }
    }

    private static func load<T: Decodable>(_ type: T.Type, key: String, defaults: UserDefaults) -> T? {
        guard let data = defaults.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
}
