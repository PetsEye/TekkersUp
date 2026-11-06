import Foundation

private let sessionsKey = "tekkersup.sessions"
private let configKey = "tekkersup.config"

struct DrillProgress {
    let count: Int
    let last: Int?
    let best: Int?
}

struct Config: Codable, Equatable {
    var kickingSide: Side = .right
    /// Speak the countdown and a short cue after each rep.
    var voiceCues = true

    init() {}

    // Older saved configs have no voiceCues key, so decode every field leniently.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        kickingSide = try c.decodeIfPresent(Side.self, forKey: .kickingSide) ?? .right
        voiceCues = try c.decodeIfPresent(Bool.self, forKey: .voiceCues) ?? true
    }
}

/// Saved sessions and settings, persisted as JSON in UserDefaults.
@MainActor
final class AppStore: ObservableObject {
    @Published var sessions: [SessionRecord] {
        didSet { save(sessions, key: sessionsKey) }
    }

    @Published var config: Config {
        didSet { save(config, key: configKey) }
    }

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        self.sessions = Self.load([SessionRecord].self, key: sessionsKey, defaults: defaults) ?? []
        self.config = Self.load(Config.self, key: configKey, defaults: defaults) ?? Config()
    }

    func add(_ records: [SessionRecord]) {
        sessions = records + sessions
    }

    func setCoach(_ note: CoachNote, for id: UUID) {
        guard let index = sessions.firstIndex(where: { $0.id == id }) else { return }
        sessions[index].coach = note
    }

    func delete(_ id: UUID) {
        sessions.removeAll { $0.id == id }
    }

    func clearSessions() {
        sessions = []
    }

    func session(_ id: UUID) -> SessionRecord? {
        sessions.first { $0.id == id }
    }

    /// Score history for one drill. Sessions are stored newest first.
    func progress(for drillId: String) -> DrillProgress {
        let mine = sessions.filter { $0.drillId == drillId }
        return DrillProgress(count: mine.count, last: mine.first?.score, best: mine.map(\.score).max())
    }

    /// The session of the same drill and player recorded just before this one.
    func previous(to session: SessionRecord) -> SessionRecord? {
        sessions
            .filter {
                $0.id != session.id && $0.drillId == session.drillId
                    && ($0.playerName ?? "") == (session.playerName ?? "")
                    && $0.startedAt < session.startedAt
            }
            .max { $0.startedAt < $1.startedAt }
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
