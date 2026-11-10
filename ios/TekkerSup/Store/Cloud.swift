import Foundation
import Supabase

/// Cloud accounts and sync. `client` is nil until SupabaseURL and SupabaseAnonKey are set in Info.plist
/// (via ios/project.yml), in which case the app runs with on-device accounts exactly as before.
enum Cloud {
    static let client: SupabaseClient? = {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "SupabaseURL") as? String,
              let key = Bundle.main.object(forInfoDictionaryKey: "SupabaseAnonKey") as? String,
              !raw.isEmpty, !key.isEmpty, let url = URL(string: raw) else { return nil }
        return SupabaseClient(supabaseURL: url, supabaseKey: key)
    }()

    static var enabled: Bool { client != nil }

    /// Access token for calls to our own API (coach, plan). Nil when signed out or in on-device mode.
    static func accessToken() async -> String? {
        guard let client else { return nil }
        return try? await client.auth.session.accessToken
    }
}
