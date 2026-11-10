import Foundation
import Supabase

/// Two-way sync with Supabase. Mirrors src/lib/sync.ts.
///
/// Sessions are merged by id: anything on one side and not the other is copied across, and a deletion on any
/// device leaves a tombstone so the others remove it too. Settings and the weekly plan are one row per player,
/// last write wins. The device stays the source of truth while offline; sync just reconciles when it can.
@MainActor
final class CloudSync: ObservableObject {
    enum State: Equatable {
        /// On-device mode, or signed out.
        case off
        case idle
        case syncing
        case failed(String)
    }

    @Published private(set) var state: State = .off
    @Published private(set) var lastSyncedAt: Date?

    private var running = false
    private var again = false
    private var debounce: Task<Void, Never>?

    var statusLine: String {
        switch state {
        case .off: return "Waiting to sync."
        case .syncing: return "Syncing…"
        case .failed(let message): return message
        case .idle:
            guard let lastSyncedAt else { return "Waiting to sync." }
            let mins = Int(Date().timeIntervalSince(lastSyncedAt) / 60)
            let when = mins < 1 ? "just now" : (mins == 1 ? "1 minute ago" : "\(mins) minutes ago")
            return "Synced \(when). Your sessions are backed up and follow you to other devices."
        }
    }

    func signedOut() {
        debounce?.cancel()
        state = .off
        lastSyncedAt = nil
    }

    /// Syncs shortly after a change, so a burst of edits becomes one request.
    func schedule(store: AppStore, userId: String?) {
        guard Cloud.enabled, let userId else { return }
        debounce?.cancel()
        debounce = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(1500))
            guard !Task.isCancelled else { return }
            await self?.sync(store: store, userId: userId)
        }
    }

    func sync(store: AppStore, userId: String?) async {
        guard let client = Cloud.client, let userId else { return }
        if running {
            again = true
            return
        }
        running = true
        state = .syncing
        do {
            try await run(client: client, store: store, userId: userId)
            state = .idle
            lastSyncedAt = Date()
        } catch {
            let offline = (error as? URLError) != nil
            state = .failed(offline
                ? "Offline. Changes are saved here and will sync when you reconnect."
                : "Sync failed: \(error.localizedDescription)")
        }
        running = false
        if again {
            again = false
            await sync(store: store, userId: userId)
        }
    }

    private func run(client: SupabaseClient, store: AppStore, userId: String) async throws {
        // Data left on this device by a different account is not ours to upload: start from the cloud copy instead.
        let foreign = store.dataOwner != nil && store.dataOwner != userId
        let before = foreign ? [] : store.sessions
        var local = before
        var deletes = foreign ? [] : store.pendingDeletes
        if foreign {
            store.applyRemote(plan: .some(nil))
            store.settingsChangedAt = 0
        }

        let rows: [SessionRow] = try await client.from("sessions").select("id, data, deleted_at").execute().value
        var remote = Dictionary(rows.map { ($0.id.lowercased(), $0) }, uniquingKeysWith: { first, _ in first })
        let now = Wire.iso(Date())

        // 1. Tell the cloud about sessions deleted here.
        if !deletes.isEmpty {
            let tombstones = deletes.map { Tombstone(user_id: userId, id: $0, data: [:], deleted_at: now, updated_at: now) }
            try await client.from("sessions").upsert(tombstones, onConflict: "user_id,id").execute()
            for id in deletes { remote[id] = SessionRow(id: id, data: nil, deleted_at: now) }
            deletes = []
        }

        // 2. Drop sessions another device deleted.
        local.removeAll { remote[$0.id.uuidString.lowercased()]?.deleted_at != nil }

        // 3. Upload what the cloud is missing (or has without the coach note), and take coach notes it has that we lack.
        var upload: [SessionRecord] = []
        for index in local.indices {
            let session = local[index]
            guard let row = remote[session.id.uuidString.lowercased()] else {
                upload.append(session)
                continue
            }
            let theirs = row.data?.value
            if session.coach != nil, theirs?.coach == nil { upload.append(session) }
            if session.coach == nil, let coach = theirs?.coach { local[index].coach = coach }
        }
        if !upload.isEmpty {
            let payload = upload.map {
                UploadRow(user_id: userId, id: $0.id.uuidString.lowercased(), data: WireSession($0),
                          started_at: Wire.iso($0.startedAt), updated_at: now)
            }
            try await client.from("sessions").upsert(payload, onConflict: "user_id,id").execute()
        }

        // 4. Download what this device is missing.
        let have = Set(local.map { $0.id.uuidString.lowercased() })
        for (id, row) in remote where row.deleted_at == nil && !have.contains(id) {
            if let session = row.data?.value?.record { local.append(session) }
        }
        // Keep anything recorded while the requests were in flight.
        let during = store.sessions.filter { current in !foreign && !before.contains { $0.id == current.id } }
        local.append(contentsOf: during)
        local.sort { $0.startedAt > $1.startedAt }
        store.applyRemote(sessions: local)

        // 5. Settings and plan: newest wins.
        let profiles: [ProfileRow] = try await client.from("profiles").select("settings, plan, updated_at").limit(1).execute().value
        let profile = profiles.first
        let localAt = store.settingsChangedAt
        let remoteAt = profile.flatMap { Wire.date($0.updated_at) }.map { $0.timeIntervalSince1970 * 1000 } ?? 0
        if let profile, remoteAt > localAt {
            var config = store.config
            profile.settings?.apply(to: &config)
            let plan = profile.plan?.value?.plan
            store.applyRemote(config: config, plan: .some(plan))
            store.settingsChangedAt = remoteAt
        } else if profile == nil || localAt > remoteAt {
            let at = localAt > 0 ? localAt : Date().timeIntervalSince1970 * 1000
            let row = ProfileUpload(
                user_id: userId,
                settings: WireSettings(store.config),
                plan: store.plan.map(WirePlan.init),
                updated_at: Wire.iso(Date(timeIntervalSince1970: at / 1000))
            )
            try await client.from("profiles").upsert(row, onConflict: "user_id").execute()
            store.settingsChangedAt = at
        }

        store.pendingDeletes = deletes
        store.dataOwner = userId
        if !during.isEmpty { again = true }
    }
}

// MARK: - Wire format
// The cloud stores sessions in the web app's JSON shape (see src/lib/analyzer.ts): millisecond timestamps,
// string ids, and metric maps as objects. These types translate to and from the app's own models.

enum Wire {
    static func iso(_ date: Date) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.string(from: date)
    }

    static func date(_ string: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: string) { return date }
        // Postgres sends microseconds, which some OS versions reject: retry without the fraction.
        let trimmed = string.replacingOccurrences(of: #"\.\d+"#, with: "", options: .regularExpression)
        return ISO8601DateFormatter().date(from: trimmed)
    }
}

/// Decodes to nil instead of failing, so one odd row (or a tombstone's empty object) never breaks a sync.
struct Lenient<T: Decodable>: Decodable {
    let value: T?

    init(from decoder: Decoder) throws {
        value = try? T(from: decoder)
    }
}

private struct SessionRow: Decodable {
    let id: String
    let data: Lenient<WireSession>?
    let deleted_at: String?
}

private struct UploadRow: Encodable {
    let user_id: String
    let id: String
    let data: WireSession
    let started_at: String
    let updated_at: String
}

private struct Tombstone: Encodable {
    let user_id: String
    let id: String
    let data: [String: String]
    let deleted_at: String
    let updated_at: String
}

private struct ProfileRow: Decodable {
    let settings: WireSettings?
    let plan: Lenient<WirePlan>?
    let updated_at: String
}

private struct ProfileUpload: Encodable {
    let user_id: String
    let settings: WireSettings
    let plan: WirePlan?
    let updated_at: String

    // Send an explicit null when there is no plan, so clearing it on one device clears it everywhere.
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(user_id, forKey: .user_id)
        try c.encode(settings, forKey: .settings)
        try c.encode(plan, forKey: .plan)
        try c.encode(updated_at, forKey: .updated_at)
    }

    enum CodingKeys: String, CodingKey { case user_id, settings, plan, updated_at }
}

struct WireSettings: Codable {
    var kickingSide: String?
    var voiceCues: Bool?
    var repTarget: Int?
    var weeklyGoal: Int?

    init(_ config: Config) {
        kickingSide = config.kickingSide.rawValue
        voiceCues = config.voiceCues
        repTarget = config.repTarget
        weeklyGoal = config.weeklyGoal
    }

    func apply(to config: inout Config) {
        if let side = kickingSide.flatMap(Side.init(rawValue:)) { config.kickingSide = side }
        if let voiceCues { config.voiceCues = voiceCues }
        if let repTarget { config.repTarget = repTarget }
        if let weeklyGoal { config.weeklyGoal = weeklyGoal }
    }
}

struct WirePlan: Codable {
    let summary: String
    let sessions: [PlanSession]
    let createdAt: Double

    init(_ plan: TrainingPlan) {
        summary = plan.summary
        sessions = plan.sessions
        createdAt = plan.createdAt.timeIntervalSince1970 * 1000
    }

    /// Nil when the plan names a drill this build doesn't have.
    var plan: TrainingPlan? {
        guard !sessions.isEmpty, sessions.allSatisfy({ Drill.find($0.drillId) != nil }) else { return nil }
        return TrainingPlan(summary: summary, sessions: sessions, createdAt: Date(timeIntervalSince1970: createdAt / 1000))
    }
}

struct WireSession: Codable {
    struct Rep: Codable {
        let index: Int
        let values: [String: Double]
        let passed: [String: Bool]
        let score: Double
        let t: Double?
        let shot: RepShot?
        let frames: [[Double]]?
    }

    struct Summary: Codable {
        let key: String
        let label: String
        let unit: String
        let decimals: Int
        let min: Double
        let max: Double
        let avg: Double
        let inRangePct: Double
    }

    let id: String
    let drillId: String
    let side: String
    let startedAt: Double
    let endedAt: Double
    let reps: [Rep]
    let score: Double
    let summaries: [Summary]
    let pointers: [String]
    let playerName: String?
    let coach: CoachNote?

    init(_ s: SessionRecord) {
        id = s.id.uuidString.lowercased()
        drillId = s.drillId
        side = s.side.rawValue
        startedAt = (s.startedAt.timeIntervalSince1970 * 1000).rounded()
        endedAt = (s.endedAt.timeIntervalSince1970 * 1000).rounded()
        reps = s.reps.map { rep in
            Rep(
                index: rep.index,
                values: Dictionary(uniqueKeysWithValues: rep.values.map { ($0.key.rawValue, $0.value) }),
                passed: Dictionary(uniqueKeysWithValues: rep.passed.map { ($0.key.rawValue, $0.value) }),
                score: Double(rep.score),
                t: rep.t,
                shot: rep.shot,
                frames: rep.frames
            )
        }
        score = Double(s.score)
        summaries = s.summaries.map {
            Summary(key: $0.key.rawValue, label: $0.label, unit: $0.unit, decimals: $0.decimals,
                    min: $0.min, max: $0.max, avg: $0.avg, inRangePct: Double($0.inRangePct))
        }
        pointers = s.pointers
        playerName = s.playerName
        coach = s.coach
    }

    /// Nil when the session can't be shown on this build (unknown drill, or an id that isn't a UUID).
    var record: SessionRecord? {
        guard let uuid = UUID(uuidString: id), let side = Side(rawValue: side), Drill.find(drillId) != nil else {
            return nil
        }
        func keyed<V>(_ map: [String: V]) -> [MetricKey: V] {
            Dictionary(uniqueKeysWithValues: map.compactMap { key, value in MetricKey(rawValue: key).map { ($0, value) } })
        }
        return SessionRecord(
            id: uuid,
            drillId: drillId,
            side: side,
            startedAt: Date(timeIntervalSince1970: startedAt / 1000),
            endedAt: Date(timeIntervalSince1970: endedAt / 1000),
            reps: reps.map {
                RepResult(index: $0.index, values: keyed($0.values), passed: keyed($0.passed),
                          score: Int($0.score.rounded()), t: $0.t, shot: $0.shot, frames: $0.frames)
            },
            score: Int(score.rounded()),
            summaries: summaries.compactMap { s in
                MetricKey(rawValue: s.key).map {
                    MetricSummary(key: $0, label: s.label, unit: s.unit, decimals: s.decimals,
                                  min: s.min, max: s.max, avg: s.avg, inRangePct: Int(s.inRangePct.rounded()))
                }
            },
            pointers: pointers,
            playerName: playerName,
            coach: coach
        )
    }
}
