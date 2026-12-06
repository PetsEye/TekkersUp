import Foundation

/// A point in a drill schematic. Coordinates are normalized to 0...1.
struct SchematicPoint: Codable, Hashable {
    var x: Double
    var y: Double
}

struct SchematicPlayer: Codable, Hashable {
    var x: Double
    var y: Double
    var label: String
    var team: String
}

struct SchematicZone: Codable, Hashable {
    var x: Double
    var y: Double
    var w: Double
    var h: Double
    var label: String
}

struct SchematicArrow: Codable, Hashable {
    var points: [SchematicPoint]
    var style: String
    var label: String?
}

struct SchematicLabel: Codable, Hashable {
    var x: Double
    var y: Double
    var text: String
}

/// The drawing a coach sends back. Only typed data, never SVG or HTML.
struct Schematic: Codable, Hashable {
    var view: String = "half"
    var goals: String = "none"
    var cones: [SchematicPoint] = []
    var players: [SchematicPlayer] = []
    var balls: [SchematicPoint] = []
    var zones: [SchematicZone] = []
    var arrows: [SchematicArrow] = []
    var labels: [SchematicLabel] = []

    init() {}

    private enum CodingKeys: String, CodingKey {
        case view, goals, cones, players, balls, zones, arrows, labels
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        view = try c.decodeIfPresent(String.self, forKey: .view) ?? "half"
        goals = try c.decodeIfPresent(String.self, forKey: .goals) ?? "none"
        cones = try c.decodeIfPresent([SchematicPoint].self, forKey: .cones) ?? []
        players = try c.decodeIfPresent([SchematicPlayer].self, forKey: .players) ?? []
        balls = try c.decodeIfPresent([SchematicPoint].self, forKey: .balls) ?? []
        zones = try c.decodeIfPresent([SchematicZone].self, forKey: .zones) ?? []
        arrows = try c.decodeIfPresent([SchematicArrow].self, forKey: .arrows) ?? []
        labels = try c.decodeIfPresent([SchematicLabel].self, forKey: .labels) ?? []
    }
}

/// A custom drill returned by /api/chat, optionally saved to the library.
struct DrillBlueprint: Codable, Identifiable, Hashable {
    var id: UUID = UUID()
    var name: String
    var objective: String
    var category: String
    var players: Int
    var durationMin: Int
    var equipment: [String]
    var trackedDrillId: String
    var setup: Schematic
    var steps: [String]
    var coachingPoints: [String]
    var reps: String

    private enum CodingKeys: String, CodingKey {
        case id, name, objective, category, players, durationMin, equipment
        case trackedDrillId, setup, steps, coachingPoints, reps
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(UUID.self, forKey: .id) ?? UUID()
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? "Custom drill"
        objective = try c.decodeIfPresent(String.self, forKey: .objective) ?? ""
        category = try c.decodeIfPresent(String.self, forKey: .category) ?? "Custom drill"
        players = try c.decodeIfPresent(Int.self, forKey: .players) ?? 1
        durationMin = try c.decodeIfPresent(Int.self, forKey: .durationMin) ?? 0
        equipment = try c.decodeIfPresent([String].self, forKey: .equipment) ?? []
        trackedDrillId = try c.decodeIfPresent(String.self, forKey: .trackedDrillId) ?? ""
        setup = try c.decodeIfPresent(Schematic.self, forKey: .setup) ?? Schematic()
        steps = try c.decodeIfPresent([String].self, forKey: .steps) ?? []
        coachingPoints = try c.decodeIfPresent([String].self, forKey: .coachingPoints) ?? []
        reps = try c.decodeIfPresent(String.self, forKey: .reps) ?? ""
    }

    /// The catalog drill this blueprint can be trained with, when there is one.
    var trackedDrill: Drill? {
        trackedDrillId.isEmpty ? nil : Drill.find(trackedDrillId)
    }

    var matchesAnother: String {
        "\(name)::\(objective)"
    }
}
