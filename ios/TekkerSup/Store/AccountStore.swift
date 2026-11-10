import CryptoKit
import Foundation
import Supabase

private let usersKey = "tekkersup.users"
private let sessionKey = "tekkersup.session"

private struct Account: Codable {
    let email: String
    let passwordHash: String
}

enum AuthOutcome {
    case ok(String)
    case failed(String)
    /// Cloud sign-up worked but the address must be confirmed from the email before logging in.
    case confirmEmail
}

/// Accounts. With Supabase configured these are real cloud accounts; otherwise they are on-device accounts
/// (hashes stored in UserDefaults, never leaving the phone), which is how the app started out.
@MainActor
final class AccountStore: ObservableObject {
    @Published private(set) var user: String?
    /// The cloud user's id (lowercased UUID). Nil in on-device mode or when signed out.
    @Published private(set) var userId: String?

    private let defaults: UserDefaults
    /// After registering, the main app is held back until onboarding finishes.
    private var pendingOnboarding = false

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        // The cached email lets the app open straight to the right screen; the cloud session confirms it below.
        self.user = defaults.string(forKey: sessionKey)
        if let client = Cloud.client {
            Task { [weak self] in
                for await (_, session) in client.auth.authStateChanges {
                    self?.cloudSessionChanged(email: session?.user.email, id: session?.user.id.uuidString.lowercased())
                }
            }
        }
    }

    var playerName: String {
        guard let user else { return "" }
        return user.split(separator: "@", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? user
    }

    private func cloudSessionChanged(email: String?, id: String?) {
        userId = id
        guard let email else {
            // Signed out, or the session expired.
            defaults.removeObject(forKey: sessionKey)
            user = nil
            return
        }
        defaults.set(email, forKey: sessionKey)
        if !pendingOnboarding { user = email }
    }

    func register(email: String, password: String) async -> AuthOutcome {
        let normalized = normalize(email)

        if let client = Cloud.client {
            do {
                pendingOnboarding = true
                let response = try await client.auth.signUp(email: normalized, password: password)
                // Supabase hides whether an address is taken: an existing user comes back with no identities.
                if response.user.identities?.isEmpty == true {
                    pendingOnboarding = false
                    return .failed("An account with this email already exists.")
                }
                if response.session == nil {
                    pendingOnboarding = false
                    return .confirmEmail
                }
                return .ok(normalized)
            } catch {
                pendingOnboarding = false
                return .failed(Self.friendly(error))
            }
        }

        var accounts = loadAccounts()
        if accounts.contains(where: { $0.email == normalized }) {
            return .failed("An account with this email already exists.")
        }
        accounts.append(Account(email: normalized, passwordHash: Self.hash(password)))
        saveAccounts(accounts)
        defaults.set(normalized, forKey: sessionKey)
        return .ok(normalized)
    }

    func login(email: String, password: String) async -> AuthOutcome {
        let normalized = normalize(email)

        if let client = Cloud.client {
            do {
                try await client.auth.signIn(email: normalized, password: password)
                return .ok(normalized)
            } catch {
                return .failed(Self.friendly(error))
            }
        }

        guard let account = loadAccounts().first(where: { $0.email == normalized }),
              account.passwordHash == Self.hash(password) else {
            return .failed("Email or password is incorrect.")
        }
        defaults.set(normalized, forKey: sessionKey)
        return .ok(normalized)
    }

    /// Makes the account the active user and shows the app.
    func signIn(_ email: String) {
        let normalized = normalize(email)
        pendingOnboarding = false
        defaults.set(normalized, forKey: sessionKey)
        user = normalized
    }

    func signOut() {
        defaults.removeObject(forKey: sessionKey)
        user = nil
        userId = nil
        if let client = Cloud.client {
            Task { try? await client.auth.signOut() }
        }
    }

    /// Emails a password-reset link. Cloud accounts only. Returns an error message, or nil on success.
    func sendPasswordReset(email: String) async -> String? {
        guard let client = Cloud.client else {
            return "Password reset needs cloud accounts, which are not set up on this build."
        }
        do {
            try await client.auth.resetPasswordForEmail(normalize(email))
            return nil
        } catch {
            return Self.friendly(error)
        }
    }

    /// Plain-language versions of the errors players actually hit.
    private static func friendly(_ error: Error) -> String {
        let message = error.localizedDescription
        let lower = message.lowercased()
        if lower.contains("invalid login credentials") { return "Email or password is incorrect." }
        if lower.contains("already registered") || lower.contains("already exists") {
            return "An account with this email already exists."
        }
        if lower.contains("email not confirmed") { return "Confirm your email first: check your inbox for the link." }
        if lower.contains("rate limit") || lower.contains("too many") { return "Too many attempts. Wait a minute and try again." }
        if (error as? URLError) != nil || lower.contains("network") || lower.contains("offline") {
            return "Can't reach the server. Check your connection."
        }
        return message
    }

    private func normalize(_ email: String) -> String {
        email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private func loadAccounts() -> [Account] {
        guard let data = defaults.data(forKey: usersKey),
              let accounts = try? JSONDecoder().decode([Account].self, from: data) else {
            return []
        }
        return accounts
    }

    private func saveAccounts(_ accounts: [Account]) {
        if let data = try? JSONEncoder().encode(accounts) {
            defaults.set(data, forKey: usersKey)
        }
    }

    static func hash(_ password: String) -> String {
        SHA256.hash(data: Data(password.utf8))
            .map { String(format: "%02x", $0) }
            .joined()
    }
}
