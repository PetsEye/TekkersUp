import SwiftUI

enum CoachCopy {
    static let greeting = "I am Coach. Ask me about your technique, or tell me what you want to work on and I will design a drill and draw the setup for you."

    static let suggestions = [
        "Design a 15 minute finishing drill for one player and a goal.",
        "How do I stop leaning back when I shoot for power?",
        "Make me a first touch drill in a tight space.",
        "Build a two player pressing game for the final third.",
    ]

    static let features = [
        "Chat with the AI coach about your session numbers",
        "Custom drills drawn as a pitch schematic",
        "Save drills to your library and train them with the camera",
        "Cancel anytime",
    ]
}

struct CoachView: View {
    let onTrain: (Drill) -> Void

    @EnvironmentObject private var pro: ProStore

    var body: some View {
        if pro.active {
            CoachChatView(onTrain: onTrain)
        } else {
            ProPaywallView()
        }
    }
}

struct ProPaywallView: View {
    @EnvironmentObject private var pro: ProStore
    @Environment(\.openURL) private var openURL

    private var stripeLink: URL? {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "StripePaymentLink") as? String else {
            return nil
        }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        return URL(string: trimmed)
    }

    var body: some View {
        Screen {
            VStack(alignment: .leading, spacing: Space.xs) {
                Eyebrow("Coach / Player Pro")
                Headline("Coach")
            }

            VStack(alignment: .leading, spacing: Space.sm) {
                Eyebrow("Player Pro", accent: true)
                HStack(alignment: .firstTextBaseline, spacing: Space.xs) {
                    Text("$20")
                        .font(Typo.font(Typo.display, .black))
                        .foregroundStyle(Theme.neon)
                    Text("/ month")
                        .font(Typo.font(Typo.title))
                        .foregroundStyle(Theme.muted)
                }
                Text("Chat with the AI coach, then turn the conversation into a custom drill with a drawn setup you can take to the pitch.")
                    .foregroundStyle(Theme.body)
                    .lineSpacing(Space.xxs)
                    .fixedSize(horizontal: false, vertical: true)
            }

            VStack(alignment: .leading, spacing: Space.sm) {
                ForEach(CoachCopy.features, id: \.self) { feature in
                    HStack(alignment: .top, spacing: Space.xs) {
                        Image(systemName: "checkmark")
                            .font(Typo.font(Typo.label, .black))
                            .foregroundStyle(Theme.neon)
                        Text(feature)
                            .foregroundStyle(Theme.body)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .font(Typo.font(Typo.body))
                    .lineSpacing(Space.xxs)
                }
            }

            VStack(alignment: .leading, spacing: Space.sm) {
                if let stripeLink {
                    Button("Subscribe for $20 / month") {
                        openURL(stripeLink)
                    }
                    .buttonStyle(.tekker(.primary, fullWidth: true))

                    Text("Checkout opens in Stripe. Access is checked against your account once billing is connected.")
                        .font(Typo.font(Typo.label))
                        .foregroundStyle(Theme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                } else {
                    Button("Try Pro free") {
                        pro.activatePreview()
                    }
                    .buttonStyle(.tekker(.primary, fullWidth: true))

                    Text("Billing is not connected in this build, so Pro unlocks on this device for preview. No card is charged.")
                        .font(Typo.font(Typo.label))
                        .foregroundStyle(Theme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }
}

struct CoachChatView: View {
    let onTrain: (Drill) -> Void

    @EnvironmentObject private var store: AppStore
    @EnvironmentObject private var saved: SavedDrillStore

    @State private var messages = [ChatMessage(role: "assistant", content: CoachCopy.greeting)]
    @State private var input = ""
    @State private var sending = false
    @State private var error: String?

    private let bottomID = "coach-bottom"

    var body: some View {
        VStack(spacing: 0) {
            header

            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: Space.md) {
                        ForEach(messages) { message in
                            messageRow(message)
                                .id(message.id)
                        }

                        if messages.count == 1, !sending {
                            suggestions
                        }

                        if sending {
                            typing
                        }

                        Color.clear
                            .frame(height: 1)
                            .id(bottomID)
                    }
                    .padding(.horizontal, Space.lg)
                    .padding(.vertical, Space.md)
                }
                .scrollIndicators(.hidden)
                .scrollDismissesKeyboard(.interactively)
                .onChange(of: messages.count) { _, _ in
                    scrollToBottom(proxy)
                }
                .onChange(of: sending) { _, _ in
                    scrollToBottom(proxy)
                }
            }

            if let error {
                Text(error)
                    .font(Typo.font(Typo.label))
                    .foregroundStyle(Theme.warn)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, Space.lg)
                    .padding(.bottom, Space.xs)
            }

            inputBar
        }
        .background(Theme.background.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
    }

    private var header: some View {
        VStack(spacing: 0) {
            HStack(alignment: .center, spacing: Space.sm) {
                VStack(alignment: .leading, spacing: Space.xxs) {
                    Eyebrow("Coach / Pro")
                    Headline("Coach", size: Typo.title)
                }
                Spacer(minLength: Space.sm)
                Button("New chat") {
                    newChat()
                }
                .buttonStyle(.tekker(.ghost, small: true))
            }
            .padding(.horizontal, Space.lg)
            .padding(.top, Space.xl)
            .padding(.bottom, Space.sm)

            Rule(weight: 2, color: Theme.line)
                .padding(.horizontal, Space.lg)
        }
    }

    private func messageRow(_ message: ChatMessage) -> some View {
        let isUser = message.role == "user"
        return HStack(alignment: .top, spacing: 0) {
            if isUser {
                Spacer(minLength: Space.xxl)
            }
            VStack(alignment: .leading, spacing: Space.sm) {
                Text(isUser ? "You" : "Coach")
                    .font(Typo.font(Typo.micro).italic())
                    .foregroundStyle(isUser ? Theme.neon : Theme.muted)
                    .textCase(.uppercase)

                Text(message.content)
                    .font(Typo.font(Typo.body))
                    .foregroundStyle(Theme.text)
                    .lineSpacing(Space.xxs)
                    .fixedSize(horizontal: false, vertical: true)

                if let drill = message.drill {
                    DrillCardView(drill: drill, onTrain: onTrain)
                }
            }
            .padding(Space.sm)
            .background(isUser ? Theme.neonDim.opacity(0.35) : Theme.panel)
            .overlay(Rectangle().strokeBorder(isUser ? Theme.neon : Theme.line, lineWidth: isUser ? 1 : 2))

            if !isUser, message.drill == nil {
                Spacer(minLength: Space.xxl)
            }
        }
    }

    private var suggestions: some View {
        VStack(alignment: .leading, spacing: Space.xs) {
            Eyebrow("Try asking")
            ForEach(CoachCopy.suggestions, id: \.self) { suggestion in
                Button {
                    send(suggestion)
                } label: {
                    Text(suggestion)
                        .font(Typo.font(Typo.label))
                        .foregroundStyle(Theme.body)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(Space.sm)
                        .background(Theme.panel)
                        .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var typing: some View {
        HStack(alignment: .top, spacing: 0) {
            VStack(alignment: .leading, spacing: Space.xs) {
                Text("Coach")
                    .font(Typo.font(Typo.micro).italic())
                    .foregroundStyle(Theme.muted)
                    .textCase(.uppercase)
                HStack(spacing: Space.xxs) {
                    ForEach(0..<3, id: \.self) { _ in
                        Circle()
                            .fill(Theme.neon)
                            .frame(width: Space.xs, height: Space.xs)
                    }
                }
                .padding(.vertical, Space.xxs)
            }
            .padding(Space.sm)
            .background(Theme.panel)
            .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 2))
            Spacer(minLength: Space.xxl)
        }
        .accessibilityLabel("Coach is typing")
    }

    private var inputBar: some View {
        VStack(spacing: 0) {
            Rule(weight: 2, color: Theme.line)
            HStack(alignment: .bottom, spacing: Space.xs) {
                TextField("Ask about your technique or describe a drill", text: $input, axis: .vertical)
                    .font(Typo.font(Typo.body))
                    .foregroundStyle(Theme.text)
                    .tint(Theme.neon)
                    .lineLimit(1...4)
                    .textInputAutocapitalization(.sentences)
                    .padding(Space.sm)
                    .background(Theme.panel)
                    .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 2))
                    .disabled(sending)
                    .onSubmit {
                        send(input)
                    }

                Button {
                    send(input)
                } label: {
                    Image(systemName: "arrow.up")
                        .font(Typo.font(Typo.label, .black))
                }
                .buttonStyle(.tekker(.primary))
                .disabled(sending || input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityLabel("Send message")
            }
            .padding(.horizontal, Space.lg)
            .padding(.vertical, Space.sm)
        }
        .background(Theme.background)
    }

    private func send(_ text: String) {
        let content = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !content.isEmpty, !sending else { return }

        let outgoing = messages + [ChatMessage(role: "user", content: content)]
        messages = outgoing
        input = ""
        error = nil
        sending = true

        let sessions = store.sessions
        let side = store.config.kickingSide
        let weeklyGoal = store.config.weeklyGoal

        Task {
            do {
                let reply = try await ChatClient.send(
                    messages: outgoing,
                    sessions: sessions,
                    side: side,
                    weeklyGoal: weeklyGoal
                )
                await MainActor.run {
                    messages.append(ChatMessage(role: "assistant", content: reply.reply, drill: reply.drill))
                    sending = false
                }
            } catch {
                await MainActor.run {
                    self.error = error.localizedDescription
                    sending = false
                }
            }
        }
    }

    private func newChat() {
        messages = [ChatMessage(role: "assistant", content: CoachCopy.greeting)]
        input = ""
        error = nil
        sending = false
    }

    private func scrollToBottom(_ proxy: ScrollViewProxy) {
        withAnimation(.easeOut(duration: 0.2)) {
            proxy.scrollTo(bottomID, anchor: .bottom)
        }
    }
}

struct DrillCardView: View {
    let drill: DrillBlueprint
    let onTrain: (Drill) -> Void

    @EnvironmentObject private var saved: SavedDrillStore

    private var isSaved: Bool {
        saved.contains(drill)
    }

    private var meta: String {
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

    var body: some View {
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

            if !meta.isEmpty {
                Text(meta)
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

            if !drill.coachingPoints.isEmpty {
                VStack(alignment: .leading, spacing: Space.xs) {
                    Eyebrow("Coaching points", accent: true)
                    ForEach(drill.coachingPoints, id: \.self) { point in
                        BulletLine(text: point)
                            .font(Typo.font(Typo.label))
                    }
                }
            }

            VStack(alignment: .leading, spacing: Space.xs) {
                Button(isSaved ? "Saved" : "Save drill") {
                    saved.add(drill)
                }
                .buttonStyle(.tekker(.ghost, fullWidth: true))
                .disabled(isSaved)

                if let tracked = drill.trackedDrill {
                    Button {
                        onTrain(tracked)
                    } label: {
                        Label("Train with camera", systemImage: "camera")
                    }
                    .buttonStyle(.tekker(.primary, fullWidth: true))
                }
            }
            .padding(.top, Space.xxs)
        }
        .padding(Space.sm)
        .background(Theme.background)
        .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 1))
    }
}
