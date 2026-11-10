import SwiftUI

/// Looping skeleton replays of the best and weakest rep, side by side.
struct ReplaySection: View {
    let reps: [RepResult]
    @State private var playing = true

    var body: some View {
        if let pair = Replay.key(reps) {
            VStack(alignment: .leading, spacing: Space.sm) {
                VStack(spacing: 0) {
                    HStack {
                        Text("Replay")
                            .font(Typo.font(Typo.body, .black).italic())
                            .textCase(.uppercase)
                            .tracking(Tracking.tight)
                        Spacer()
                        Button {
                            playing.toggle()
                        } label: {
                            Label(playing ? "Pause" : "Play", systemImage: playing ? "pause.fill" : "play.fill")
                                .font(Typo.font(Typo.micro, .bold))
                                .textCase(.uppercase)
                                .foregroundStyle(Theme.neon)
                                .padding(.horizontal, Space.xs)
                                .padding(.vertical, Space.xxs)
                                .overlay(Rectangle().strokeBorder(Theme.neon, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(.vertical, Space.sm)
                    Rule(weight: 2)
                }

                TimelineView(.periodic(from: .now, by: Replay.frameMs / 1000)) { timeline in
                    let tick = Int(timeline.date.timeIntervalSinceReferenceDate * 1000 / Replay.frameMs)
                    HStack(alignment: .top, spacing: Space.xs) {
                        ReplayClip(rep: pair.best, label: pair.worst == nil ? "Your rep" : "Best rep", color: Theme.neon, tick: playing ? tick : nil)
                        if let worst = pair.worst {
                            ReplayClip(rep: worst, label: "Needs work", color: Theme.warn, tick: playing ? tick : nil)
                        } else {
                            Spacer().frame(maxWidth: .infinity)
                        }
                    }
                }

                Text("Skeleton only. No video is saved.")
                    .font(Typo.font(Typo.micro))
                    .foregroundStyle(Theme.muted)
            }
            .padding(.top, Space.md)
        }
    }
}

private struct ReplayClip: View {
    let rep: RepResult
    let label: String
    let color: Color
    /// nil while paused: the clip holds its last drawn frame.
    let tick: Int?

    @State private var lastIndex = 0
    private static let holdFrames = 8

    private var frames: [[Double]] { rep.frames ?? [] }

    var body: some View {
        let index = tick.map { $0 % (frames.count + Self.holdFrames) } ?? lastIndex
        VStack(spacing: 0) {
            Canvas { context, size in
                draw(in: &context, size: size, frameIndex: min(index, frames.count - 1))
            }
            .aspectRatio(1, contentMode: .fit)
            .background(Color(hex: 0x0A0A0B))
            .accessibilityLabel("\(label): skeleton replay of rep \(rep.index)")
            Rule(weight: 1, color: Theme.line)
            HStack {
                Eyebrow(label)
                Spacer()
                Text("#\(rep.index) · \(rep.score)")
                    .font(Typo.font(Typo.label, .bold))
                    .foregroundStyle(color)
            }
            .padding(Space.xs)
        }
        .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 1))
        .frame(maxWidth: .infinity)
        .onChange(of: tick) { _, new in
            if let new { lastIndex = new % (frames.count + Self.holdFrames) }
        }
    }

    private func draw(in context: inout GraphicsContext, size: CGSize, frameIndex: Int) {
        guard frameIndex >= 0, frameIndex < frames.count else { return }
        var minX = Double.infinity, minY = Double.infinity, maxX = -Double.infinity, maxY = -Double.infinity
        for f in frames {
            for i in stride(from: 0, to: f.count - 1, by: 2) where f[i] >= 0 {
                minX = min(minX, f[i]); maxX = max(maxX, f[i])
                minY = min(minY, f[i + 1]); maxY = max(maxY, f[i + 1])
            }
        }
        guard minX.isFinite else { return }
        let pad = 0.08 * Double(size.width)
        let side = Double(size.width)
        let scale = (side - pad * 2) / max(maxX - minX, maxY - minY, 0.01)
        let ox = (side - (maxX - minX) * scale) / 2 - minX * scale
        let oy = (side - (maxY - minY) * scale) / 2 - minY * scale
        let f = frames[frameIndex]

        func at(_ joint: Int) -> CGPoint? {
            guard let j = Replay.joints.firstIndex(of: joint) else { return nil }
            let i = j * 2
            guard i + 1 < f.count, f[i] >= 0 else { return nil }
            return CGPoint(x: f[i] * scale + ox, y: f[i + 1] * scale + oy)
        }

        // Ground line under the lowest point of the whole clip.
        var ground = Path()
        let gy = maxY * scale + oy + 6
        ground.move(to: CGPoint(x: pad / 2, y: gy))
        ground.addLine(to: CGPoint(x: side - pad / 2, y: gy))
        context.stroke(ground, with: .color(Theme.line), lineWidth: 2)

        var lines = Path()
        for (a, b) in Replay.bones {
            guard let p = at(a), let q = at(b) else { continue }
            lines.move(to: p)
            lines.addLine(to: q)
        }
        context.stroke(lines, with: .color(color), style: StrokeStyle(lineWidth: 3, lineCap: .round))
        for joint in Replay.joints {
            guard let p = at(joint) else { continue }
            context.fill(Path(ellipseIn: CGRect(x: p.x - 3.5, y: p.y - 3.5, width: 7, height: 7)), with: .color(color))
        }
    }
}
