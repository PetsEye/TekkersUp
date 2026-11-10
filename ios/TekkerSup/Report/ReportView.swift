import AVFoundation
import SwiftUI

private let coachSpeech = AVSpeechSynthesizer()

struct ReportView: View {
    let session: SessionRecord
    var backLabel = "Log"
    /// Read the coach note aloud when it arrives: on for a set that just finished.
    var announceCoach = false
    let onTrainAgain: () -> Void

    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss
    @State private var confirmDelete = false
    @State private var shareImage: Image?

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
                    Eyebrow(drill.category + " / \(session.side.label) foot" + (session.playerName.map { " / \($0)" } ?? ""), accent: true)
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

            let bests = store.personalBests(for: session)
            if !bests.isEmpty {
                FlowBadges(items: bests)
            }

            if !session.reps.isEmpty {
                CoachCard(session: session, announce: announceCoach)
            }

            if session.reps.isEmpty {
                Text("No reps were detected. Check that the full body is in frame and the striking leg is visible, then try again.")
                    .foregroundStyle(Theme.muted)
                    .lineSpacing(Space.xxs)
                    .card()
            } else {
                pointersSection
                metricsSection
                ReplaySection(reps: session.reps)
                repsSection
            }

            VStack(spacing: Space.sm) {
                Button("Train again", action: onTrainAgain)
                    .buttonStyle(.tekker(.primary, fullWidth: true))
                if let shareImage {
                    ShareLink(
                        item: shareImage,
                        preview: SharePreview("\(session.drill?.name ?? "TEKKERSUP"): \(session.score)", image: shareImage)
                    ) {
                        Label("Share result", systemImage: "square.and.arrow.up")
                    }
                    .buttonStyle(.tekker(.ghost, fullWidth: true))
                }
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
        .task(id: session.id) {
            shareImage = session.reps.isEmpty ? nil : ShareCard.image(shareCard)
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

    private var shareCard: ShareCard {
        var stats = [ShareCard.Stat(label: "Reps", value: "\(session.reps.count)")]
        if let top = shots.map(\.speedKmh).max() {
            stats.append(.init(label: "Top speed", value: "\(Int(top.rounded())) km/h"))
        }
        if let prev = store.previous(to: session) {
            let delta = session.score - prev.score
            stats.append(.init(label: "vs last", value: delta > 0 ? "+\(delta)" : "\(delta)"))
        }
        return ShareCard(
            eyebrow: session.drill?.category ?? "",
            title: session.drill?.name ?? "Session",
            score: "\(session.score)",
            scoreLabel: "Technique score / 100",
            stats: stats,
            badges: store.personalBests(for: session),
            footer: session.startedAt.formatted(date: .abbreviated, time: .omitted)
        )
    }

    private func deltaLine(_ prev: SessionRecord) -> some View {
        let delta = session.score - prev.score
        let name = session.drill?.name ?? "session"
        let text: String
        let color: Color
        if delta > 0 {
            text = "▲ \(delta) vs your last \(session.side.rawValue)-foot \(name) (\(prev.score))"
            color = Theme.neon
        } else if delta < 0 {
            text = "▼ \(-delta) vs your last \(session.side.rawValue)-foot \(name) (\(prev.score))"
            color = Theme.warn
        } else {
            text = "= your last \(session.side.rawValue)-foot \(name) (\(prev.score))"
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
    var announce = false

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
        .onDisappear { coachSpeech.stopSpeaking(at: .immediate) }
    }

    private func load() async {
        guard !loading else { return }
        loading = true
        error = nil
        defer { loading = false }
        do {
            let note = try await CoachClient.note(for: session, history: store.sessions)
            store.setCoach(note, for: session.id)
            // The player is still out by the ball: tell them the next cue without a walk to the phone.
            if announce, store.config.voiceCues {
                let utterance = AVSpeechUtterance(string: "Coach says: \(note.headline). \(note.focus) Next set: \(note.nextSet)")
                utterance.rate = AVSpeechUtteranceDefaultSpeechRate * 1.05
                coachSpeech.speak(utterance)
            }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Personal-best badges under the score.
private struct FlowBadges: View {
    let items: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: Space.xxs) {
            ForEach(items, id: \.self) { item in
                Label(item, systemImage: "trophy.fill")
                    .font(Typo.font(Typo.micro, .black))
                    .textCase(.uppercase)
                    .foregroundStyle(Color.black)
                    .padding(.horizontal, Space.xs)
                    .padding(.vertical, Space.xxs)
                    .background(Theme.neon)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Personal bests: " + items.joined(separator: ", "))
    }
}
