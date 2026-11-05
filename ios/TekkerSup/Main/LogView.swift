import Charts
import SwiftUI

struct LogView: View {
    let onStart: () -> Void

    @EnvironmentObject private var store: AppStore
    @State private var pendingDelete: UUID?
    @State private var filter: String?

    private var shown: [SessionRecord] {
        guard let filter else { return store.sessions }
        return store.sessions.filter { $0.drillId == filter }
    }

    private var recent: [SessionRecord] {
        Array(shown.prefix(12).reversed())
    }

    var body: some View {
        Screen {
            VStack(alignment: .leading, spacing: Space.xs) {
                Eyebrow("Log / History")
                Headline("Session\nLog")
            }

            if store.sessions.isEmpty {
                emptyState
            } else {
                filterChips

                if !recent.isEmpty {
                    SectionHead("Progress", trailing: "last \(recent.count)")
                    progressChart
                }

                SectionHead("Sessions", trailing: "\(shown.count)")
                if shown.isEmpty {
                    Text("No sessions for this drill yet.")
                        .foregroundStyle(Theme.muted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, Space.xl)
                }
                VStack(spacing: 0) {
                    ForEach(shown) { session in
                        sessionRow(session)
                    }
                }

                Text("Tip: press and hold a session to delete it.")
                    .font(Typo.font(Typo.micro))
                    .foregroundStyle(Theme.muted)
            }
        }
        .animation(.default, value: filter)
        .confirmationDialog(
            "Delete this session?",
            isPresented: Binding(
                get: { pendingDelete != nil },
                set: { if !$0 { pendingDelete = nil } }
            ),
            titleVisibility: .visible
        ) {
            Button("Delete", role: .destructive) {
                if let id = pendingDelete {
                    store.delete(id)
                }
                pendingDelete = nil
            }
            Button("Cancel", role: .cancel) {
                pendingDelete = nil
            }
        }
    }

    private var emptyState: some View {
        VStack(alignment: .leading, spacing: Space.sm) {
            Eyebrow("Nothing logged yet", accent: true)
            Text("Every set you finish is saved here with its score, so you can watch your technique improve.")
                .foregroundStyle(Theme.body)
                .lineSpacing(Space.xxs)
                .fixedSize(horizontal: false, vertical: true)
            Button("Pick a drill", action: onStart)
                .buttonStyle(.tekker(.primary, fullWidth: true))
                .padding(.top, Space.xs)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Space.md)
        .background(Theme.panel)
        .overlay(Rectangle().strokeBorder(Theme.neon, lineWidth: 2))
    }

    private var filterChips: some View {
        ScrollView(.horizontal) {
            HStack(spacing: Space.xs) {
                chip("All", selected: filter == nil) { filter = nil }
                ForEach(DrillCatalog.all) { drill in
                    chip(drill.name, selected: filter == drill.id) { filter = drill.id }
                }
            }
        }
        .scrollIndicators(.hidden)
    }

    private func chip(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(Typo.font(Typo.micro, .black))
                .textCase(.uppercase)
                .foregroundStyle(selected ? Theme.neon : Theme.muted)
                .padding(.horizontal, Space.sm)
                .padding(.vertical, Space.xs)
                .background(Theme.panel)
                .overlay(Rectangle().strokeBorder(selected ? Theme.neon : Theme.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private var progressChart: some View {
        VStack(spacing: 0) {
            Chart {
                ForEach(Array(recent.enumerated()), id: \.offset) { index, session in
                    BarMark(
                        x: .value("Session", index),
                        y: .value("Score", session.score),
                        width: .fixed(28)
                    )
                    .foregroundStyle(Theme.neon)
                    .annotation(position: .top) {
                        Text("\(session.score)")
                            .font(Typo.font(Typo.micro))
                            .foregroundStyle(Theme.muted)
                    }
                }
            }
            .chartYScale(domain: 0...100)
            .chartXScale(domain: -0.5...11.5)
            .chartXAxis(.hidden)
            .chartYAxis(.hidden)
            .frame(height: 200)
            .padding(.top, Space.sm)
            Rule(weight: 2)
        }
    }

    private func sessionRow(_ session: SessionRecord) -> some View {
        let title = (session.drill?.name ?? "Drill") + (session.playerName.map { " / \($0)" } ?? "")
        return NavigationLink(value: session.id) {
            VStack(spacing: 0) {
                HStack(alignment: .center, spacing: Space.sm) {
                    VStack(alignment: .leading, spacing: Space.xs) {
                        Eyebrow(title, accent: true)
                        Text("\(session.startedAt.formatted(date: .abbreviated, time: .shortened)) / \(session.reps.count) reps")
                            .font(Typo.font(Typo.micro))
                            .foregroundStyle(Theme.muted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Text("\(session.score)")
                        .font(Typo.font(Typo.title))
                        .foregroundStyle(Theme.neon)
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(Theme.muted)
                }
                .padding(.vertical, Space.md)
                ListDivider()
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .contextMenu {
            Button("Delete session", systemImage: "trash", role: .destructive) {
                pendingDelete = session.id
            }
        }
    }
}
