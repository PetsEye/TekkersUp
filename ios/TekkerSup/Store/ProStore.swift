import Foundation

/// Player Pro access, stored on this device. "stripe" means billing granted it,
/// "preview" means it was unlocked without billing.
@MainActor
final class ProStore: ObservableObject {
    struct Entitlement: Codable, Equatable {
        var active = false
        var source = ""
    }

    @Published private(set) var active: Bool
    @Published private(set) var source: String

    private let defaults: UserDefaults
    private let key = "tekkersup.pro"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        if let data = defaults.data(forKey: key),
           let saved = try? JSONDecoder().decode(Entitlement.self, from: data) {
            active = saved.active
            source = saved.source
        } else {
            active = false
            source = ""
        }
    }

    var isPreview: Bool {
        active && source == "preview"
    }

    var statusLine: String {
        guard active else { return "Not active" }
        return isPreview ? "Active on this device (preview)" : "Active"
    }

    func activatePreview() {
        set(active: true, source: "preview")
    }

    /// Billing granted access (the Stripe checkout completed).
    func activateStripe() {
        set(active: true, source: "stripe")
    }

    func deactivate() {
        set(active: false, source: "")
    }

    private func set(active: Bool, source: String) {
        self.active = active
        self.source = source
        if let data = try? JSONEncoder().encode(Entitlement(active: active, source: source)) {
            defaults.set(data, forKey: key)
        }
    }
}
