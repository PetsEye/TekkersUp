import SwiftUI

struct OnboardingView: View {
    let primaryLabel: String
    let showsBack: Bool
    var showsFootPicker = false
    let onPrimary: () -> Void

    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss

    private let steps: [(title: String, body: String)] = [
        ("Set up", "Prop your phone 2-3 m away at waist height, side-on, so your whole body is in frame."),
        ("Train", "Pick a drill and tap Start. After a 3-second countdown, every strike counts as a rep. No buttons between reps."),
        ("Get your read", "Each set gives you a score, how each angle compared to target, and plain pointers on what to fix next."),
        ("Track progress", "Every set is saved to your log, so you can see your scores climb over time."),
    ]

    var body: some View {
        Screen {
            if showsBack {
                Button("← Back") { dismiss() }
                    .buttonStyle(.tekker(.ghost, small: true))
            }

            BrandMark()

            Eyebrow("How it works", accent: true)

            Headline("Train smarter,\none rep at a time", size: Typo.title, color: Theme.text)

            VStack(spacing: 0) {
                Rule(weight: 2)
                ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                    HStack(alignment: .top, spacing: Space.sm) {
                        Text(String(format: "%02d", index + 1))
                            .font(Typo.font(Typo.title))
                            .foregroundStyle(Theme.neon)
                            .frame(width: 40, alignment: .leading)
                        VStack(alignment: .leading, spacing: Space.xxs) {
                            Text(step.title)
                                .font(Typo.font(Typo.body, .black))
                                .textCase(.uppercase)
                                .foregroundStyle(Theme.text)
                            Text(step.body)
                                .font(Typo.font(Typo.label))
                                .foregroundStyle(Theme.body)
                                .lineSpacing(Space.xxs)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(.vertical, Space.md)
                    Rule(weight: 1, color: Theme.line)
                }
            }

            if showsFootPicker {
                OnboardSection(title: "Which is your kicking foot?") {
                    VStack(alignment: .leading, spacing: Space.sm) {
                        Text("The app tracks this leg as the striking leg. You can change it any time.")
                        SideSegment(selection: $store.config.kickingSide)
                    }
                }
            }

            DisclosureGroup {
                Text("Video is analysed on your device and never uploaded. Sessions and your account are saved on this phone. Measurements come from a single camera, so they're estimates. Treat pointers as coaching guidance, not a medical assessment.")
                    .font(Typo.font(Typo.label))
                    .foregroundStyle(Theme.muted)
                    .lineSpacing(Space.xxs)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, Space.xs)
            } label: {
                Text("About your data")
                    .font(Typo.font(Typo.label, .black))
                    .textCase(.uppercase)
                    .foregroundStyle(Theme.neon)
            }
            .tint(Theme.neon)
            .padding(Space.md)
            .background(Theme.panel)
            .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 1))

            Button(primaryLabel, action: onPrimary)
                .buttonStyle(.tekker(.primary, fullWidth: true))
                .padding(.top, Space.xs)
        }
    }
}

struct OnboardSection<Content: View>: View {
    let title: String
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: Space.sm) {
            Rule(weight: 1, color: Theme.line)
            Text(title)
                .font(Typo.font(Typo.body, .black).italic())
                .textCase(.uppercase)
                .tracking(Tracking.tight)
                .foregroundStyle(Theme.neon)
                .padding(.top, Space.md)
            content
                .font(Typo.font(Typo.body))
                .foregroundStyle(Theme.body)
                .lineSpacing(Space.xxs)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

struct BulletLine: View {
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: Space.xs) {
            Text("•")
                .foregroundStyle(Theme.neon)
            Text(text)
                .foregroundStyle(Theme.body)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .font(Typo.font(Typo.body))
        .lineSpacing(Space.xxs)
    }
}
