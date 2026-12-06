import SwiftUI

struct ConfigView: View {
    @EnvironmentObject private var account: AccountStore
    @EnvironmentObject private var store: AppStore
    @EnvironmentObject private var sync: CloudSync
    @EnvironmentObject private var pro: ProStore
    @State private var confirmClear = false

    var body: some View {
        Screen {
            VStack(alignment: .leading, spacing: Space.xs) {
                Eyebrow("Settings / Setup")
                Headline("Your\nSettings")
            }

            VStack(alignment: .leading, spacing: Space.sm) {
                Eyebrow("Kicking foot", accent: true)
                Text("Which leg the analysis tracks as the striking leg. You can also switch it from the Train tab.")
                    .foregroundStyle(Theme.muted)
                SideSegment(selection: $store.config.kickingSide)
                    .padding(.top, Space.xs)
            }
            .card()

            VStack(alignment: .leading, spacing: Space.sm) {
                Eyebrow("Weekly goal", accent: true)
                Text("How many sessions you want to get in each week. Your progress shows on the Train tab.")
                    .foregroundStyle(Theme.muted)
                HStack(spacing: 0) {
                    ForEach([2, 3, 4, 5], id: \.self) { n in
                        let selected = store.config.weeklyGoal == n
                        Button {
                            store.config.weeklyGoal = n
                        } label: {
                            Text("\(n)")
                                .font(Typo.font(Typo.label, .black))
                                .foregroundStyle(selected ? Color.black : Theme.muted)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, Space.sm)
                                .background(selected ? Theme.neon : Color.clear)
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(selected ? .isSelected : [])
                    }
                }
                .overlay(Rectangle().strokeBorder(Theme.rule, lineWidth: 2))
                .padding(.top, Space.xs)
            }
            .card()

            VStack(alignment: .leading, spacing: Space.sm) {
                Eyebrow("Spoken cues", accent: true)
                Text("Hear the countdown and a short cue after each rep, so you don't have to look at the screen.")
                    .foregroundStyle(Theme.muted)
                Toggle(isOn: $store.config.voiceCues) {
                    Text(store.config.voiceCues ? "On" : "Off")
                        .font(Typo.font(Typo.label, .black))
                        .textCase(.uppercase)
                }
                .tint(Theme.neon)
                .padding(.top, Space.xs)
            }
            .card()

            VStack(alignment: .leading, spacing: Space.sm) {
                Eyebrow("Player Pro", accent: true)
                HStack(alignment: .firstTextBaseline) {
                    Text(pro.statusLine)
                        .foregroundStyle(pro.active ? Theme.neon : Theme.muted)
                    Spacer()
                    Tag(pro.active ? "Pro" : "Locked", solid: pro.active)
                }
                Text(pro.active
                     ? "Coach chat and saved drill schematics are unlocked on this device."
                     : "Coach chat and custom drill schematics are part of Player Pro at $20 / month.")
                    .foregroundStyle(Theme.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if pro.isPreview {
                    Button("Turn off preview access") {
                        pro.deactivate()
                    }
                    .buttonStyle(.tekker(.ghost, fullWidth: true))
                    .padding(.top, Space.xs)
                }
            }
            .card()

            VStack(alignment: .leading, spacing: Space.sm) {
                Eyebrow("Camera setup", accent: true)
                VStack(alignment: .leading, spacing: Space.xs) {
                    BulletLine(text: "Prop the phone 2-3 m away at waist height.")
                    BulletLine(text: "Film from the side so the striking leg is visible.")
                    BulletLine(text: "Keep the full body in frame, head to feet.")
                    BulletLine(text: "Use good light and avoid strong backlight.")
                }
            }
            .card()

            VStack(alignment: .leading, spacing: Space.sm) {
                Eyebrow("Data", accent: true)
                Text("\(store.sessions.count) \(store.sessions.count == 1 ? "session" : "sessions")\(Cloud.enabled ? " in your account." : " stored on this device.")")
                    .foregroundStyle(Theme.muted)
                Button("Clear history") { confirmClear = true }
                    .buttonStyle(.tekker(.danger, fullWidth: true))
                    .disabled(store.sessions.isEmpty)
                    .padding(.top, Space.xs)
            }
            .card()

            VStack(alignment: .leading, spacing: Space.sm) {
                Eyebrow("Account", accent: true)
                Text("Signed in as \(account.user ?? "")")
                    .foregroundStyle(Theme.body)
                if Cloud.enabled {
                    Text(sync.statusLine)
                        .font(Typo.font(Typo.label))
                        .foregroundStyle({ if case .failed = sync.state { return Theme.warn } else { return Theme.muted } }())
                        .fixedSize(horizontal: false, vertical: true)
                    Button("Sync now") {
                        Task { await sync.sync(store: store, userId: account.userId) }
                    }
                    .buttonStyle(.tekker(.ghost, fullWidth: true))
                    .disabled(sync.state == .syncing)
                    .padding(.top, Space.xs)
                } else {
                    Text("This account and its sessions are saved on this device only.")
                        .font(Typo.font(Typo.label))
                        .foregroundStyle(Theme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Button("Sign out") { account.signOut() }
                    .buttonStyle(.tekker(.ghost, fullWidth: true))
                    .padding(.top, Space.xs)
            }
            .card()
        }
        .confirmationDialog(
            Cloud.enabled ? "Delete all \(store.sessions.count) sessions from your account, on every device? This can't be undone." : "Delete all \(store.sessions.count) saved sessions? This can't be undone.",
            isPresented: $confirmClear,
            titleVisibility: .visible
        ) {
            Button("Clear history", role: .destructive) {
                store.clearSessions()
            }
            Button("Cancel", role: .cancel) {}
        }
    }
}

struct SideSegment: View {
    @Binding var selection: Side

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Side.allCases, id: \.self) { side in
                Button {
                    selection = side
                } label: {
                    Text(side.label)
                        .font(Typo.font(Typo.label, .black))
                        .textCase(.uppercase)
                        .tracking(Tracking.wide)
                        .foregroundStyle(selection == side ? Color.black : Theme.muted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, Space.sm)
                        .background(selection == side ? Theme.neon : Color.clear)
                }
                .buttonStyle(.plain)
            }
        }
        .overlay(Rectangle().strokeBorder(Theme.rule, lineWidth: 2))
    }
}
