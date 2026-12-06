import SwiftUI

struct LibraryView: View {
    let onStart: (Drill) -> Void

    @EnvironmentObject private var saved: SavedDrillStore
    @State private var pendingDelete: DrillBlueprint?

    var body: some View {
        Screen {
            VStack(alignment: .leading, spacing: Space.xs) {
                Eyebrow("Library / Targets")
                Headline("Drill\nLibrary")
            }

            if !saved.drills.isEmpty {
                SectionHead("My drills", trailing: "\(saved.drills.count)")
                ForEach(saved.drills) { drill in
                    savedCard(drill)
                }
            }

            ForEach(DrillCatalog.all) { drill in
                VStack(alignment: .leading, spacing: Space.sm) {
                    Eyebrow(drill.category, accent: true)
                    Headline(drill.name, size: Typo.title)
                    Text(drill.blurb)
                        .foregroundStyle(Theme.muted)
                        .lineSpacing(Space.xxs)

                    SectionHead("Coaching cues")
                        .padding(.top, Space.xs)
                    VStack(alignment: .leading, spacing: Space.xs) {
                        ForEach(drill.cues, id: \.self) { cue in
                            BulletLine(text: cue)
                        }
                    }

                    SectionHead("Target ranges")
                        .padding(.top, Space.xs)
                    HStack {
                        Eyebrow("Metric")
                        Spacer()
                        Eyebrow("Target")
                    }
                    .padding(.top, Space.xs)
                    ForEach(drill.metrics, id: \.key) { metric in
                        VStack(spacing: 0) {
                            HStack(alignment: .firstTextBaseline, spacing: Space.sm) {
                                Text(metric.label)
                                    .foregroundStyle(Theme.body)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                Text("\(formatNumber(metric.min))-\(formatNumber(metric.max))\(metric.unit)")
                                    .foregroundStyle(Theme.neon)
                            }
                            .font(Typo.font(Typo.label))
                            .padding(.vertical, Space.sm)
                            Rule(weight: 1, color: Theme.line)
                        }
                    }

                    Button("Start \(drill.name)") { onStart(drill) }
                        .buttonStyle(.tekker(.primary, fullWidth: true))
                        .padding(.top, Space.sm)
                }
                .card()
            }
        }
        .confirmationDialog(
            "Delete this saved drill?",
            isPresented: Binding(
                get: { pendingDelete != nil },
                set: { if !$0 { pendingDelete = nil } }
            ),
            titleVisibility: .visible
        ) {
            Button("Delete drill", role: .destructive) {
                if let id = pendingDelete?.id {
                    saved.remove(id)
                }
                pendingDelete = nil
            }
            Button("Cancel", role: .cancel) {
                pendingDelete = nil
            }
        }
    }

    private func savedCard(_ drill: DrillBlueprint) -> some View {
        VStack(alignment: .leading, spacing: Space.sm) {
            Eyebrow(drill.category.isEmpty ? "Custom drill" : drill.category, accent: true)
            Headline(drill.name, size: Typo.title)

            if !drill.objective.isEmpty {
                Text(drill.objective)
                    .foregroundStyle(Theme.body)
                    .lineSpacing(Space.xxs)
                    .fixedSize(horizontal: false, vertical: true)
            }

            DrillSchematicView(setup: drill.setup)

            if !metaLine(drill).isEmpty {
                Text(metaLine(drill))
                    .font(Typo.font(Typo.micro))
                    .foregroundStyle(Theme.muted)
            }

            if !drill.equipment.isEmpty {
                LazyVGrid(
                    columns: [GridItem(.adaptive(minimum: 88), spacing: Space.xs, alignment: .leading)],
                    alignment: .leading,
                    spacing: Space.xs
                ) {
                    ForEach(drill.equipment, id: \.self) { item in
                        Tag(item)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }

            if !drill.steps.isEmpty {
                VStack(alignment: .leading, spacing: Space.xs) {
                    Eyebrow("How it runs", accent: true)
                    ForEach(Array(drill.steps.enumerated()), id: \.offset) { index, step in
                        HStack(alignment: .top, spacing: Space.xs) {
                            Text("\(index + 1)")
                                .foregroundStyle(Theme.neon)
                                .frame(minWidth: Space.md, alignment: .trailing)
                            Text(step)
                                .foregroundStyle(Theme.body)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .font(Typo.font(Typo.label))
                        .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }

            HStack(alignment: .center, spacing: Space.xs) {
                if let tracked = drill.trackedDrill {
                    Button {
                        onStart(tracked)
                    } label: {
                        Label("Train with camera", systemImage: "camera")
                    }
                    .buttonStyle(.tekker(.primary, small: true))
                }

                Button("Delete") {
                    pendingDelete = drill
                }
                .buttonStyle(.tekker(.danger, small: true))
            }
            .padding(.top, Space.xxs)
        }
        .card()
    }

    private func metaLine(_ drill: DrillBlueprint) -> String {
        var parts: [String] = []
        if drill.players > 0 {
            parts.append("\(drill.players) \(drill.players == 1 ? "player" : "players")")
        }
        if drill.durationMin > 0 {
            parts.append("\(drill.durationMin) min")
        }
        if !drill.reps.isEmpty {
            parts.append(drill.reps)
        }
        return parts.joined(separator: " · ")
    }
}
