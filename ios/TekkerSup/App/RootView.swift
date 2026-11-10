import SwiftUI

struct RootView: View {
    @EnvironmentObject private var account: AccountStore
    @EnvironmentObject private var store: AppStore
    @EnvironmentObject private var sync: CloudSync
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if account.user == nil {
                AuthFlowView()
            } else {
                MainTabView()
            }
        }
        .background(Theme.background.ignoresSafeArea())
        // Cloud sync: on sign-in, when the app comes back to the front, and shortly after any change.
        .task(id: account.userId) {
            guard let userId = account.userId else {
                sync.signedOut()
                return
            }
            store.onLocalChange = { [weak store, weak sync] in
                guard let store, let sync else { return }
                sync.schedule(store: store, userId: userId)
            }
            await sync.sync(store: store, userId: userId)
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active, let userId = account.userId {
                Task { await sync.sync(store: store, userId: userId) }
            }
        }
    }
}
