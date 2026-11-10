import SwiftUI

struct SessionView: View {
    @StateObject private var model: SessionModel
    @EnvironmentObject private var store: AppStore
    let onExit: () -> Void
    @State private var confirmExit = false
    @State private var showTips = true

    init(
        drill: Drill,
        side: Side,
        playerName: String?,
        shotTarget: Int? = nil,
        onFinish: @escaping (SessionRecord) -> Void,
        onExit: @escaping () -> Void
    ) {
        _model = StateObject(wrappedValue: SessionModel(
            drill: drill,
            side: side,
            playerName: playerName,
            shotTarget: shotTarget,
            onFinish: onFinish
        ))
        self.onExit = onExit
    }

    var body: some View {
        Screen {
            HStack(alignment: .center) {
                Button("← Exit") {
                    if model.hasUnsavedReps { confirmExit = true } else { onExit() }
                }
                .buttonStyle(.tekker(.ghost, small: true))
                Spacer()
                Eyebrow("\(model.drill.name) / \(model.side.label) foot")
                Button {
                    store.config.voiceCues.toggle()
                } label: {
                    Image(systemName: store.config.voiceCues ? "speaker.wave.2.fill" : "speaker.slash.fill")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundStyle(store.config.voiceCues ? Theme.neon : Theme.muted)
                        .frame(width: 32, height: 32)
                        .overlay(Rectangle().strokeBorder(store.config.voiceCues ? Theme.neon : Theme.line, lineWidth: 1))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(store.config.voiceCues ? "Mute spoken cues" : "Turn on spoken cues")
            }

            videoFrame

            if model.status == .ready, !model.recording, model.countdown == nil, let framing = model.framing {
                framingRow(framing)
            }

            if model.drill.tracksBall {
                goalBar
            }

            liveGrid

            if let rep = model.lastRep {
                Text("Last rep #\(rep.index): \(rep.score)/100")
                    .font(Typo.font(Typo.label))
                    .foregroundStyle(rep.score >= 75 ? Theme.neon : Theme.warn)
            }
            if let shot = model.lastShot {
                Text("Last shot: \(Int(shot.speedKmh.rounded())) km/h, \(shot.onTarget ? "on target" : "off target")")
                    .font(Typo.font(Typo.label))
                    .foregroundStyle(shot.onTarget ? Theme.neon : Theme.warn)
            }
            if !model.notice.isEmpty {
                Text(model.notice)
                    .font(Typo.font(Typo.label))
                    .foregroundStyle(Theme.warn)
            }

            if model.shotTarget == nil && !model.recording && model.countdown == nil {
                repTargetRow
            }

            Button(primaryTitle, action: model.toggleSet)
                .buttonStyle(.tekker(model.recording || model.countdown != nil ? .danger : .primary, fullWidth: true))
                .disabled(model.status != .ready || model.calibrating)

            if !model.recording && model.countdown == nil && model.reps.isEmpty {
                setupTips
            }
        }
        .onAppear {
            UIApplication.shared.isIdleTimerDisabled = true
            model.setVoice(store.config.voiceCues)
            model.repTarget = store.config.repTarget
            model.start()
        }
        .onChange(of: store.config.voiceCues) { _, on in model.setVoice(on) }
        .onDisappear {
            UIApplication.shared.isIdleTimerDisabled = false
            model.stop()
        }
        .sensoryFeedback(.impact(weight: .heavy), trigger: model.countdown)
        .sensoryFeedback(.success, trigger: model.reps.count) { old, new in new > old }
        .confirmationDialog("Leave now?", isPresented: $confirmExit, titleVisibility: .visible) {
            Button("Leave without saving", role: .destructive, action: onExit)
            Button("Keep training", role: .cancel) {}
        } message: {
            Text("This set has \(model.reps.count) reps that won't be saved.")
        }
    }

    private func framingRow(_ framing: Framing) -> some View {
        var items: [(text: String, ok: Bool)] = [
            (framing.body ? "Whole body in frame" : "Get your whole body in frame", framing.body),
        ]
        if framing.body {
            items.append((framing.sideOn ? "Side-on" : "Turn side-on to the camera", framing.sideOn))
            let distance: String
            switch framing.distance {
            case .ok: distance = "Good distance"
            case .close: distance = "Step back"
            case .far: distance = "Come closer"
            }
            items.append((distance, framing.distance == .ok))
        }
        return VStack(alignment: .leading, spacing: Space.xxs) {
            ForEach(items, id: \.text) { item in
                Label(item.text, systemImage: item.ok ? "checkmark" : "exclamationmark")
                    .font(Typo.font(Typo.micro, .bold))
                    .foregroundStyle(item.ok ? Theme.neon : Theme.warn)
                    .padding(.horizontal, Space.xs)
                    .padding(.vertical, Space.xxs)
                    .overlay(Rectangle().strokeBorder(item.ok ? Theme.neon : Theme.warn, lineWidth: 1))
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var primaryTitle: String {
        if model.countdown != nil { return "Cancel" }
        if model.recording { return model.target != nil ? "Stop early" : "End set" }
        return "Start set"
    }

    private var repTargetRow: some View {
        HStack(spacing: Space.xs) {
            Eyebrow("Reps this set")
            Spacer()
            ForEach([0, 5, 10, 20], id: \.self) { n in
                let selected = model.repTarget == n
                Button {
                    model.repTarget = n
                    store.config.repTarget = n
                } label: {
                    Text(n == 0 ? "Open" : "\(n)")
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
        }
    }

    private var setupTips: some View {
        DisclosureGroup(isExpanded: $showTips) {
            VStack(alignment: .leading, spacing: Space.xs) {
                BulletLine(text: "Phone 2-3 m away, waist height, side-on to you.")
                BulletLine(text: "Whole body in frame, head to feet.")
                if model.drill.tracksBall {
                    BulletLine(text: "Set the goal first if you want shot speed and accuracy.")
                }
                BulletLine(text: "After you tap Start you get 3 seconds to get set. Reps count on their own.")
                if model.shotTarget == nil {
                    BulletLine(text: model.target.map { "The set ends by itself after \($0) reps." }
                        ?? "An open set ends by itself about 20 seconds after your last rep.")
                }
            }
            .font(Typo.font(Typo.label))
            .padding(.top, Space.xs)
        } label: {
            Text("Setup checklist")
                .font(Typo.font(Typo.label, .black))
                .textCase(.uppercase)
                .foregroundStyle(Theme.neon)
        }
        .tint(Theme.neon)
        .padding(Space.md)
        .background(Theme.panel)
        .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 1))
    }

    private var videoFrame: some View {
        Color.clear
            .aspectRatio(3.0 / 4.0, contentMode: .fit)
            .frame(maxWidth: .infinity)
            .overlay {
                GeometryReader { geo in
                    ZStack {
                        Color.black
                        CameraPreview(session: model.capture.session)
                        SkeletonOverlay(
                            size: geo.size,
                            aspect: model.aspect,
                            pose: model.pose,
                            goal: model.goal,
                            posts: model.posts,
                            ballBox: model.ballBox
                        )
                        statusOverlay
                        countdownOverlay
                        recPill
                    }
                    .contentShape(Rectangle())
                    .gesture(
                        SpatialTapGesture().onEnded { value in
                            model.tap(at: value.location, in: geo.size)
                        }
                    )
                }
            }
            .clipShape(Rectangle())
            .overlay(Rectangle().strokeBorder(Theme.rule, lineWidth: 2))
    }

    @ViewBuilder
    private var statusOverlay: some View {
        switch model.status {
        case .loading:
            overlayMessage("Starting camera…", detail: nil)
        case .unavailable(let text):
            overlayMessage(text, detail: "Run TEKKERSUP on an iPhone to track your drills.")
        case .failed(let text):
            overlayMessage(text, detail: nil)
        case .ready:
            if model.live == nil && model.countdown == nil {
                overlayMessage("Step back. Full body in frame.", detail: nil)
            }
        }
    }

    @ViewBuilder
    private var countdownOverlay: some View {
        if let count = model.countdown {
            VStack(spacing: Space.xxs) {
                Text("\(count)")
                    .font(.system(size: 120, weight: .regular, design: .monospaced))
                    .foregroundStyle(Theme.neon)
                    .contentTransition(.numericText(countsDown: true))
                Text("Get set")
                    .font(Typo.font(Typo.body, .black))
                    .textCase(.uppercase)
                    .tracking(Tracking.wide)
                    .foregroundStyle(Theme.text)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.black.opacity(0.45))
            .animation(.snappy, value: count)
            .accessibilityLabel("Starting in \(count)")
        }
    }

    private func overlayMessage(_ title: String, detail: String?) -> some View {
        VStack(spacing: Space.sm) {
            Text(title)
                .font(Typo.font(Typo.body, .black))
                .textCase(.uppercase)
                .tracking(Tracking.wide)
                .multilineTextAlignment(.center)
            if let detail {
                Text(detail)
                    .font(Typo.font(Typo.label))
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
            }
        }
        .foregroundStyle(Theme.text)
        .padding(Space.xl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black.opacity(0.6))
    }

    @ViewBuilder
    private var recPill: some View {
        if model.recording {
            Text("● REC · \(model.reps.count)\(model.target.map { " / \($0)" } ?? "") reps")
                .font(Typo.font(Typo.micro, .black))
                .foregroundStyle(Color.black)
                .padding(.horizontal, Space.xs)
                .padding(.vertical, Space.xxs)
                .background(Theme.warn)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .padding(Space.sm)
        }
    }

    private var goalBar: some View {
        VStack(alignment: .leading, spacing: Space.xs) {
            HStack(spacing: Space.sm) {
                Text(goalStatus)
                    .font(Typo.font(Typo.label))
                    .foregroundStyle(Theme.muted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button(goalButtonTitle) { model.toggleCalibration() }
                    .buttonStyle(.tekker(.ghost, small: true))
                    .disabled(model.status != .ready || model.recording || model.countdown != nil)
            }
            if !model.ballModelInstalled {
                Text("Ball model not installed: shot speed and accuracy are off")
                    .font(Typo.font(Typo.label))
                    .foregroundStyle(Theme.warn)
            }
        }
        .padding(Space.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.panel)
        .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 1))
    }

    private var goalStatus: String {
        if model.calibrating {
            return model.posts.isEmpty ? "Tap the base of the left post." : "Now tap the base of the right post."
        }
        if model.goal != nil {
            return "Goal set. Shot speed and accuracy are measured."
        }
        return "Set the goal to measure shot speed and accuracy."
    }

    private var goalButtonTitle: String {
        if model.calibrating { return "Cancel" }
        return model.goal != nil ? "Reset goal" : "Set goal"
    }

    private var liveGrid: some View {
        LazyVGrid(
            columns: [GridItem(.flexible(), spacing: 0), GridItem(.flexible(), spacing: 0)],
            spacing: 0
        ) {
            ForEach(model.drill.metrics, id: \.key) { target in
                LiveCell(target: target, value: model.live.map { liveValue($0, key: target.key) })
            }
        }
        .overlay(alignment: .top) {
            Rule(weight: 2)
        }
    }
}

private struct LiveCell: View {
    let target: MetricTarget
    let value: Double?

    private var inRange: Bool? {
        value.map { $0 >= target.min && $0 <= target.max }
    }

    private var color: Color {
        switch inRange {
        case .none: return Theme.text
        case .some(true): return Theme.neon
        case .some(false): return Theme.warn
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: Space.xs) {
            Text(target.label)
                .font(Typo.font(Typo.micro).italic())
                .foregroundStyle(Theme.muted)
            Text(value.map { formatValue($0, decimals: target.decimals, unit: target.unit) } ?? "--")
                .font(Typo.font(Typo.title))
                .foregroundStyle(color)
                .contentTransition(.numericText(value: value ?? 0))
                .lineLimit(1)
            Text("target \(formatNumber(target.min))-\(formatNumber(target.max))\(target.unit)")
                .font(Typo.font(Typo.micro))
                .foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Space.sm)
        .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 1))
    }
}
