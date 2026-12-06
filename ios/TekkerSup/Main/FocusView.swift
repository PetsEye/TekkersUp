import SwiftUI

struct FocusView: View {
    let onStart: (Drill) -> Void
    @State private var planLoading = false
    @State private var planError: String?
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
                weekCard
                resumeCard(last)
            } else {
                firstSetCard
            }

            planCard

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

    private var planCard: some View {
        let plan = store.plan
        let done = plan.map(store.planProgress) ?? []
        let nextIndex = done.firstIndex(of: false)
        let finished = plan != nil && nextIndex == nil
        return VStack(alignment: .leading, spacing: Space.xs) {
            HStack {
                Label("This week's plan", systemImage: "sparkles")
                    .font(Typo.font(Typo.micro).italic())
                    .foregroundStyle(Theme.neon)
                Spacer()
                if let plan, !planLoading {
                    Button(plan.expired || finished ? "Build next week" : "Rebuild") { Task { await buildPlan() } }
                        .font(Typo.font(Typo.micro, .black))
                        .textCase(.uppercase)
                        .foregroundStyle(Theme.neon)
                        .buttonStyle(.plain)
                }
            }

            if planLoading {
                HStack(spacing: Space.sm) {
                    ProgressView().tint(Theme.neon)
                    Text("Building your week…").foregroundStyle(Theme.muted)
                }
                .padding(.vertical, Space.xs)
            } else if let plan {
                Text(finished ? "Plan complete. Nice work this week." : plan.summary)
                    .foregroundStyle(Theme.body)
                    .fixedSize(horizontal: false, vertical: true)
                Rule(weight: 1, color: Theme.line).padding(.top, Space.xxs)
                ForEach(Array(plan.sessions.enumerated()), id: \.offset) { index, item in
                    planRow(item, index: index, done: done[index], isNext: index == nextIndex)
                }
            } else {
                Text("Get a \(store.config.weeklyGoal)-session plan built around your weakest numbers\(store.sessions.isEmpty ? ", or a starter week if you have not trained yet" : "").")
                    .foregroundStyle(Theme.body)
                    .fixedSize(horizontal: false, vertical: true)
                Button("Build my plan") { Task { await buildPlan() } }
                    .buttonStyle(.tekker(.primary, small: true))
                    .padding(.top, Space.xxs)
            }

            if let planError {
                Text(planError)
                    .foregroundStyle(Theme.warn)
            }
        }
        .font(Typo.font(Typo.label))
        .lineSpacing(Space.xxs)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Space.md)
        .background(Theme.panel)
        .overlay(Rectangle().strokeBorder(Theme.neon, lineWidth: 1))
    }

    private func planRow(_ item: PlanSession, index: Int, done: Bool, isNext: Bool) -> some View {
        HStack(alignment: .top, spacing: Space.sm) {
            Group {
                if done {
                    Image(systemName: "checkmark").font(.system(size: 11, weight: .black))
                } else {
                    Text("\(index + 1)")
                }
            }
            .font(Typo.font(Typo.label))
            .foregroundStyle(done ? Color.black : (isNext ? Theme.neon : Theme.muted))
            .frame(width: 24, height: 24)
            .background(done ? Theme.neon : Color.clear)
            .overlay(Rectangle().strokeBorder(done || isNext ? Theme.neon : Theme.line, lineWidth: 1))

            VStack(alignment: .leading, spacing: Space.xxs) {
                Text(item.title)
                    .font(Typo.font(Typo.label, .black))
                    .textCase(.uppercase)
                    .strikethrough(done)
                    .foregroundStyle(isNext ? Theme.text : Theme.muted)
                Text("\(Drill.find(item.drillId)?.name ?? "Drill") · \(item.reps) reps")
                    .font(Typo.font(Typo.micro))
                    .foregroundStyle(Theme.muted)
                if isNext, let drill = Drill.find(item.drillId) {
                    Text("\(item.focus) \(item.cue)")
                        .foregroundStyle(Theme.body)
                        .fixedSize(horizontal: false, vertical: true)
                    Button("Start session \(index + 1)") {
                        store.config.repTarget = item.reps
                        onStart(drill)
                    }
                    .buttonStyle(.tekker(.primary, small: true))
                    .padding(.top, Space.xxs)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, Space.xxs)
    }

    private func buildPlan() async {
        guard !planLoading else { return }
        planLoading = true
        planError = nil
        defer { planLoading = false }
        do {
            store.plan = try await CoachClient.plan(
                from: store.sessions,
                weeklyGoal: store.config.weeklyGoal,
                side: store.config.kickingSide
            )
        } catch {
            planError = error.localizedDescription
        }
    }

    private var weekCard: some View {
        let week = store.sessionsThisWeek()
        let goal = store.config.weeklyGoal
        let streak = store.streakDays()
        let status = (week >= goal ? "Goal hit · " : "") + "\(week) / \(goal)" + (streak >= 2 ? " · \(streak)-day streak" : "")
        return VStack(spacing: Space.xs) {
            HStack(alignment: .firstTextBaseline) {
                Eyebrow("This week")
                Spacer()
                Text(status)
                    .font(Typo.font(Typo.label))
                    .foregroundStyle(Theme.neon)
            }
            HStack(spacing: Space.xxs) {
                ForEach(0..<goal, id: \.self) { i in
                    Rectangle()
                        .fill(i < week ? Theme.neon : Theme.panel)
                        .overlay(Rectangle().strokeBorder(i < week ? Theme.neon : Theme.line, lineWidth: 1))
                        .frame(height: 8)
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(week) of \(goal) sessions this week")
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

    @ViewBuilder
    private func feetLine(_ drill: Drill, side: Side) -> some View {
        let right = store.footAverage(for: drill.id, side: .right)
        let left = store.footAverage(for: drill.id, side: .left)
        if right != nil || left != nil {
            let other: Side = side == .right ? .left : .right
            let mine = side == .right ? right : left
            let theirs = side == .right ? left : right
            let note: String = {
                guard let mine, let theirs else { return "\(other.label) foot not tried" }
                if mine == theirs { return "Feet level" }
                return "\((mine > theirs ? other : side).label) foot \(abs(mine - theirs)) behind"
            }()
            HStack(spacing: Space.xs) {
                Text("R \(right.map(String.init) ?? "-")")
                    .foregroundStyle(side == .right ? Theme.neon : Theme.muted)
                Text("L \(left.map(String.init) ?? "-")")
                    .foregroundStyle(side == .left ? Theme.neon : Theme.muted)
                Text(note).italic().foregroundStyle(Theme.muted)
            }
            .font(Typo.font(Typo.micro))
            .accessibilityElement(children: .combine)
        }
    }

    private func drillRow(_ drill: Drill, index: Int) -> some View {
        let side = store.config.kickingSide
        let progress = store.progress(for: drill.id, side: side)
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
                    feetLine(drill, side: side)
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
