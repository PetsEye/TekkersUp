import SwiftUI

struct ReportView: View {
    let session: SessionRecord
    var backLabel = "Log"
    let onTrainAgain: () -> Void

    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss
    @State private var confirmDelete = false

    private var shots: [RepShot] {
        session.reps.compactMap(\.shot)
    }

    private var durationText: String {
        let total = session.durationSeconds
        return "\(total / 60):" + String(format: "%02d", total % 60)
    }

    var body: some View {
        Screen {
            HStack(alignment: .center) {
                Button("← \(backLabel)") { dismiss() }
                    .buttonStyle(.tekker(.ghost, small: true))
                Spacer()
                Eyebrow("Report / \(session.startedAt.formatted(.dateTime.day().month()))")
            }

            VStack(alignment: .leading, spacing: Space.xs) {
                if let drill = session.drill {
                    Eyebrow(drill.category + (session.playerName.map { " / \($0)" } ?? ""), accent: true)
                    Headline(drill.name)
                }
            }

            StatsRow(items: [
                StatItem("Score", "\(session.score)", accent: true),
                StatItem("Reps", "\(session.reps.count)"),
                StatItem("Duration", durationText),
            ])

            if let prev = store.previous(to: session) {
                deltaLine(prev)
            }

            if !session.reps.isEmpty {
                CoachCard(session: session)
            }

            if session.reps.isEmpty {
                Text("No reps were detected. Check that the full body is in frame and the striking leg is visible, then try again.")
                    .foregroundStyle(Theme.muted)
                    .lineSpacing(Space.xxs)
                    .card()
            } else {
                pointersSection
                metricsSection
                repsSection
            }

            VStack(spacing: Space.sm) {
                Button("Train again", action: onTrainAgain)
                    .buttonStyle(.tekker(.primary, fullWidth: true))
                Button(backLabel == "Done" ? "Done" : "Back to log") { dismiss() }
                    .buttonStyle(.tekker(.ghost, fullWidth: true))
                Button("Delete session", role: .destructive) { confirmDelete = true }
                    .font(Typo.font(Typo.label, .bold))
                    .foregroundStyle(Theme.warn)
                    .buttonStyle(.plain)
                    .padding(.top, Space.xs)
            }
            .padding(.top, Space.sm)
        }
        .confirmationDialog("Delete this session?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                dismiss()
                store.delete(session.id)
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("This can't be undone.")
        }
    }

    private func deltaLine(_ prev: SessionRecord) -> some View {
        let delta = session.score - prev.score
        let name = session.drill?.name ?? "session"
        let text: String
        let color: Color
        if delta > 0 {
            text = "▲ \(delta) vs your last \(name) (\(prev.score))"
            color = Theme.neon
        } else if delta < 0 {
            text = "▼ \(-delta) vs your last \(name) (\(prev.score))"
            color = Theme.warn
        } else {
            text = "= your last \(name) (\(prev.score))"
            color = Theme.muted
        }
        return Text(text)
            .font(Typo.font(Typo.label))
            .foregroundStyle(color)
    }

    private var metricsSection: some View {
        VStack(alignment: .leading, spacing: Space.xs) {
            SectionHead("Metrics vs target")
                .padding(.top, Space.md)
            HStack {
                Eyebrow("Metric")
                    .frame(maxWidth: .infinity, alignment: .leading)
                Eyebrow("Avg")
                    .frame(width: 72, alignment: .trailing)
                Eyebrow("Target")
                    .frame(width: 96, alignment: .trailing)
                Eyebrow("In range")
                    .frame(width: 72, alignment: .trailing)
            }
            .padding(.top, Space.xs)
            ForEach(session.summaries) { summary in
                VStack(spacing: 0) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(summary.label)
                            .foregroundStyle(Theme.body)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text(formatValue(summary.avg, decimals: summary.decimals, unit: summary.unit))
                            .foregroundStyle(summary.avg >= summary.min && summary.avg <= summary.max ? Theme.neon : Theme.warn)
                            .frame(width: 72, alignment: .trailing)
                        Text("\(formatNumber(summary.min))-\(formatNumber(summary.max))\(summary.unit)")
                            .foregroundStyle(Theme.muted)
                            .frame(width: 96, alignment: .trailing)
                        Text("\(summary.inRangePct)%")
                            .frame(width: 72, alignment: .trailing)
                    }
                    .font(Typo.font(Typo.label))
                    .padding(.vertical, Space.sm)
                    Rule(weight: 1, color: Theme.line)
                }
            }
        }
    }

    private var pointersSection: some View {
        VStack(alignment: .leading, spacing: 0) {
            SectionHead("Work on next")
            ForEach(session.pointers, id: \.self) { pointer in
                VStack(spacing: 0) {
                    (Text("→ ").foregroundStyle(Theme.neon) + Text(pointer).foregroundStyle(Theme.body))
                        .font(Typo.font(Typo.body))
                        .lineSpacing(Space.xxs)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, Space.sm)
                    Rule(weight: 1, color: Theme.line)
                }
            }
        }
    }

    private var repsSection: some View {
        VStack(alignment: .leading, spacing: Space.sm) {
            if !shots.isEmpty {
                SectionHead("Shots")
                    .padding(.top, Space.xl)
                let onTarget = shots.filter(\.onTarget).count
                let average = shots.reduce(0) { $0 + $1.speedKmh } / Double(shots.count)
                let fastest = shots.map(\.speedKmh).max() ?? 0
                KeyValueRow(label: "On target", value: "\(onTarget) of \(shots.count)", accent: true)
                KeyValueRow(label: "Average speed", value: "\(Int(average.rounded())) km/h")
                KeyValueRow(label: "Fastest shot", value: "\(Int(fastest.rounded())) km/h")
            }

            SectionHead("Reps")
                .padding(.top, Space.xl)

            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: Space.xs, alignment: .leading)], alignment: .leading, spacing: Space.xs) {
                ForEach(session.reps) { rep in
                    repChip(rep)
                }
            }
            .padding(.top, Space.xs)
        }
    }

    private func repChip(_ rep: RepResult) -> some View {
        HStack(spacing: Space.xs) {
            Text("#\(rep.index)")
                .foregroundStyle(Theme.muted)
            Text("\(rep.score)")
                .font(Typo.font(Typo.label, .black))
                .foregroundStyle(rep.score >= 75 ? Theme.neon : Theme.text)
            if let shot = rep.shot {
                Text("\(Int(shot.speedKmh.rounded())) km/h \(shot.onTarget ? "on target" : "off target")")
                    .foregroundStyle(Theme.muted)
            }
        }
        .font(Typo.font(Typo.label))
        .padding(.horizontal, Space.sm)
        .padding(.vertical, Space.xs)
        .overlay(Rectangle().strokeBorder(Theme.rule, lineWidth: 1))
    }
}

private struct KeyValueRow: View {
    let label: String
    let value: String
    var accent = false

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(label)
                    .foregroundStyle(Theme.body)
                Spacer()
                Text(value)
                    .foregroundStyle(accent ? Theme.neon : Theme.text)
            }
            .font(Typo.font(Typo.label))
            .padding(.vertical, Space.sm)
            Rule(weight: 1, color: Theme.line)
        }
    }
}

/// AI coaching note. Fetched once per session, then saved with it.
private struct CoachCard: View {
    let session: SessionRecord

    @EnvironmentObject private var store: AppStore
    @State private var error: String?
    @State private var loading = false

    var body: some View {
        VStack(alignment: .leading, spacing: Space.xs) {
            Label("AI coach", systemImage: "sparkles")
                .font(Typo.font(Typo.micro).italic())
                .foregroundStyle(Theme.neon)

            if let note = session.coach {
                Text(note.headline)
                    .font(Typo.font(Typo.title, .black))
                    .textCase(.uppercase)
                    .foregroundStyle(Theme.text)
                    .fixedSize(horizontal: false, vertical: true)
                Text(note.focus)
                    .font(Typo.font(Typo.body, .bold))
                    .foregroundStyle(Theme.neon)
                Text(note.why)
                    .foregroundStyle(Theme.body)
                Rule(weight: 1, color: Theme.line)
                    .padding(.top, Space.xxs)
                (Text("Next set: ").bold().foregroundStyle(Theme.text) + Text(note.nextSet).foregroundStyle(Theme.body))
            } else if let error {
                Text("\(error). The pointers below still apply.")
                    .foregroundStyle(Theme.body)
                Button("Try again") { Task { await load() } }
                    .buttonStyle(.tekker(.ghost, small: true))
                    .padding(.top, Space.xxs)
            } else {
                HStack(spacing: Space.sm) {
                    ProgressView().tint(Theme.neon)
                    Text("Reading your set…")
                        .foregroundStyle(Theme.muted)
                }
                .padding(.vertical, Space.xs)
            }
        }
        .font(Typo.font(Typo.label))
        .lineSpacing(Space.xxs)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Space.md)
        .background(Theme.panel)
        .overlay(Rectangle().strokeBorder(Theme.neon, lineWidth: 2))
        .accessibilityElement(children: .combine)
        .task(id: session.id) {
            if session.coach == nil { await load() }
        }
    }

    private func load() async {
        guard !loading else { return }
        loading = true
        error = nil
        defer { loading = false }
        do {
            let note = try await CoachClient.note(for: session, history: store.sessions)
            store.setCoach(note, for: session.id)
        } catch {
            self.error = error.localizedDescription
        }
    }
}
