import SwiftUI

struct FocusView: View {
    let onStart: (Drill) -> Void
    let onOpenReport: (UUID) -> Void
    let onBattle: () -> Void

    @EnvironmentObject private var store: AppStore
    @EnvironmentObject private var account: AccountStore

    var body: some View {
        let sessions = store.sessions
        let avg = sessions.isEmpty ? 0 : Int(mean(sessions.map { Double($0.score) }).rounded())
        let best = sessions.map(\.score).max() ?? 0

        Screen {
            VStack(alignment: .leading, spacing: Space.xs) {
                Eyebrow("Hey \(account.playerName)")
                Headline("Training\nSession")
            }

            if let last = sessions.first {
                StatsRow(items: [
                    StatItem("Sessions", "\(sessions.count)"),
                    StatItem("Avg score", "\(avg)"),
                    StatItem("Best", "\(best)", accent: true),
                ])
                resumeCard(last)
            } else {
                firstSetCard
            }

            VStack(spacing: 0) {
                HStack(alignment: .center) {
                    Text("Drills")
                        .font(Typo.font(Typo.body, .black).italic())
                        .textCase(.uppercase)
                        .tracking(Tracking.tight)
                    Spacer()
                    footToggle
                }
                .padding(.vertical, Space.sm)
                Rule(weight: 2)
            }

            ForEach(Array(DrillCatalog.all.enumerated()), id: \.element.id) { index, drill in
                drillRow(drill, index: index)
            }

            SectionHead("Battle")
                .padding(.top, Space.sm)
            VStack(alignment: .leading, spacing: Space.md) {
                Text("Two players, two shots each, one phone. The app picks who has the better technique.")
                    .foregroundStyle(Theme.body)
                    .lineSpacing(Space.xxs)
                Button("Start a battle", action: onBattle)
                    .buttonStyle(.tekker(.ghost, fullWidth: true))
            }
        }
    }

    private var firstSetCard: some View {
        VStack(alignment: .leading, spacing: Space.xs) {
            Eyebrow("First set", accent: true)
            Text("Pick a drill below. Prop your phone 2-3 m away at waist height, side-on, with your whole body in frame. A 3-second countdown gives you time to get set.")
                .foregroundStyle(Theme.body)
                .lineSpacing(Space.xxs)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Space.md)
        .background(Theme.panel)
        .overlay(Rectangle().strokeBorder(Theme.neon, lineWidth: 2))
    }

    private func resumeCard(_ last: SessionRecord) -> some View {
        HStack(spacing: Space.sm) {
            Button {
                onOpenReport(last.id)
            } label: {
                VStack(alignment: .leading, spacing: Space.xxs) {
                    Eyebrow("Last session / \(last.startedAt.formatted(.relative(presentation: .named)))")
                    Text(last.drill?.name ?? "Drill")
                        .font(Typo.font(Typo.body, .black))
                        .textCase(.uppercase)
                        .foregroundStyle(Theme.text)
                    HStack(alignment: .firstTextBaseline, spacing: Space.xxs) {
                        Text("\(last.score)")
                            .font(Typo.font(Typo.title))
                            .foregroundStyle(Theme.neon)
                        Text("/100 · view report")
                            .font(Typo.font(Typo.micro))
                            .foregroundStyle(Theme.muted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            if let drill = last.drill {
                Button("Go again") { onStart(drill) }
                    .buttonStyle(.tekker(.primary))
            }
        }
        .padding(Space.sm)
        .background(Theme.panel)
        .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 1))
    }

    private var footToggle: some View {
        let side = store.config.kickingSide
        return Button {
            store.config.kickingSide = side == .right ? .left : .right
        } label: {
            HStack(spacing: Space.xxs) {
                Text("\(side.label) foot")
                Image(systemName: "arrow.left.arrow.right")
            }
            .font(Typo.font(Typo.micro, .bold))
            .textCase(.uppercase)
            .foregroundStyle(Theme.neon)
            .padding(.horizontal, Space.xs)
            .padding(.vertical, Space.xxs)
            .overlay(Rectangle().strokeBorder(Theme.neon, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Kicking foot: \(side.label). Double tap to switch.")
        .sensoryFeedback(.selection, trigger: side)
    }

    private func drillRow(_ drill: Drill, index: Int) -> some View {
        let progress = store.progress(for: drill.id)
        return VStack(spacing: 0) {
            HStack(alignment: .top, spacing: Space.md) {
                DrillThumb(index: index)
                VStack(alignment: .leading, spacing: Space.xs) {
                    Eyebrow(drill.category, accent: true)
                    Headline(drill.name, size: Typo.title)
                    HStack(spacing: Space.xs) {
                        if let best = progress.best, let last = progress.last {
                            Tag("Best \(best)", solid: true)
                            Tag("Last \(last)")
                        } else {
                            Tag("New")
                        }
                        if drill.tracksBall {
                            Tag("Ball")
                        }
                    }
                    Button {
                        onStart(drill)
                    } label: {
                        Label("Start drill", systemImage: "play.fill")
                    }
                    .buttonStyle(.tekker(.primary, small: true))
                    .padding(.top, Space.xs)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.vertical, Space.md)
            Rule(weight: 1, color: Theme.line)
        }
    }
}
