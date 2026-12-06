import Foundation

/// Custom drills the player saved from the coach chat, persisted as JSON in UserDefaults.
@MainActor
final class SavedDrillStore: ObservableObject {
    @Published private(set) var drills: [DrillBlueprint] = []

    private let defaults: UserDefaults
    private let key = "tekkersup.savedDrills"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        if let data = defaults.data(forKey: key),
           let saved = try? JSONDecoder().decode([DrillBlueprint].self, from: data) {
            drills = saved
        }
    }

    func contains(_ drill: DrillBlueprint) -> Bool {
        drills.contains { $0.matchesAnother == drill.matchesAnother }
    }

    func add(_ drill: DrillBlueprint) {
        guard !contains(drill) else { return }
        drills = [drill] + drills
        save()
    }

    func remove(_ id: UUID) {
        drills.removeAll { $0.id == id }
        save()
    }

    private func save() {
        if let data = try? JSONEncoder().encode(drills) {
            defaults.set(data, forKey: key)
        }
    }
}
