import SwiftUI

enum MainTab: Hashable {
    case focus
    case coach
    case library
    case log
    case config
}

enum SessionCover: Identifiable {
    case solo(Drill, from: MainTab)
    case battle

    var id: String {
        switch self {
        case .solo(let drill, _): return "solo-\(drill.id)"
        case .battle: return "battle"
        }
    }
}

struct MainTabView: View {
    @EnvironmentObject private var account: AccountStore
    @EnvironmentObject private var store: AppStore

    @State private var tab: MainTab = .focus
    @State private var focusPath: [UUID] = []
    @State private var coachPath: [UUID] = []
    @State private var libraryPath: [UUID] = []
    @State private var logPath: [UUID] = []
    @State private var cover: SessionCover?
    /// The report for a set that just finished: its coach note is read aloud when it arrives.
    @State private var freshReport: UUID?

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack(path: $focusPath) {
                FocusView(
                    onStart: { drill in cover = .solo(drill, from: .focus) },
                    onOpenReport: { id in focusPath = [id] },
                    onBattle: { cover = .battle }
                )
                .navigationDestination(for: UUID.self) { id in report(id, from: .focus) }
            }
            .tabItem { Label("Train", systemImage: "figure.soccer") }
            .tag(MainTab.focus)

            NavigationStack(path: $coachPath) {
                CoachView(onTrain: { drill in cover = .solo(drill, from: .coach) })
                    .navigationDestination(for: UUID.self) { id in report(id, from: .coach) }
            }
            .tabItem { Label("Coach", systemImage: "sparkles") }
            .tag(MainTab.coach)

            NavigationStack(path: $libraryPath) {
                LibraryView(onStart: { drill in cover = .solo(drill, from: .library) })
                    .navigationDestination(for: UUID.self) { id in report(id, from: .library) }
            }
            .tabItem { Label("Library", systemImage: "book") }
            .tag(MainTab.library)

            NavigationStack(path: $logPath) {
                LogView(onStart: { tab = .focus })
                    .navigationDestination(for: UUID.self) { id in report(id, from: .log) }
            }
            .tabItem { Label("Log", systemImage: "clock") }
            .tag(MainTab.log)

            NavigationStack {
                ConfigView()
            }
            .tabItem { Label("Settings", systemImage: "gearshape") }
            .tag(MainTab.config)
        }
        .fullScreenCover(item: $cover) { active in
            switch active {
            case .solo(let drill, let origin):
                SessionView(
                    drill: drill,
                    side: store.config.kickingSide,
                    playerName: account.playerName,
                    onFinish: { record in
                        store.add([record])
                        freshReport = record.id
                        self.cover = nil
                        // Open the report on the tab the set was started from.
                        setPath([record.id], for: origin)
                    },
                    onExit: { self.cover = nil }
                )
            case .battle:
                BattleView(
                    defaultName: account.playerName,
                    side: store.config.kickingSide,
                    onSave: { records in store.add(records) },
                    onExit: { self.cover = nil }
                )
            }
        }
    }

    @ViewBuilder
    private func report(_ id: UUID, from origin: MainTab) -> some View {
        if let session = store.session(id), let drill = session.drill {
            ReportView(
                session: session,
                backLabel: origin == .log ? "Log" : "Done",
                announceCoach: id == freshReport,
                onTrainAgain: { cover = .solo(drill, from: origin) }
            )
        } else {
            EmptyView()
        }
    }

    private func setPath(_ path: [UUID], for origin: MainTab) {
        switch origin {
        case .library: libraryPath = path
        case .log: logPath = path
        case .coach: coachPath = path
        default: focusPath = path
        }
    }
}
