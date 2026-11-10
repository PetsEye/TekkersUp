import Foundation

/// Rep replays are stored as skeleton frames, not video: 12 joints per frame, flattened to
/// [x0, y0, x1, y1, ...] in analysis space. -1 marks a hidden joint. Mirrors src/lib/replay.ts.
enum Replay {
    static let joints = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]
    static let bones: [(Int, Int)] = [
        (11, 12), (11, 23), (12, 24), (23, 24), (23, 25), (25, 27), (24, 26), (26, 28),
        (11, 13), (13, 15), (12, 14), (14, 16),
    ]
    static let frameMs = 66.0
    /// Frames kept before the strike is detected (~1.6 s) and how long to keep recording after it.
    static let preFrames = 24
    static let postMs = 600.0

    static func frame(from pose: [Int: Point]) -> [Double] {
        var out: [Double] = []
        out.reserveCapacity(joints.count * 2)
        for j in joints {
            if let p = pose[j] {
                out.append((p.x * 1000).rounded() / 1000)
                out.append((p.y * 1000).rounded() / 1000)
            } else {
                out.append(-1)
                out.append(-1)
            }
        }
        return out
    }

    /// The best and weakest reps that have a replay. `worst` is nil when there is only one, or they tie.
    static func key(_ reps: [RepResult]) -> (best: RepResult, worst: RepResult?)? {
        let withFrames = reps.filter { ($0.frames?.count ?? 0) > 4 }
        guard let best = withFrames.max(by: { $0.score < $1.score }),
              let worst = withFrames.min(by: { $0.score < $1.score }) else { return nil }
        return (best, worst.index == best.index ? nil : worst)
    }

    /// Keeps replay frames only for the best and the weakest rep, so a saved session stays small.
    static func keepKey(_ reps: [RepResult]) -> [RepResult] {
        let pair = key(reps)
        return reps.map { rep in
            if rep.index == pair?.best.index || rep.index == pair?.worst?.index { return rep }
            var slim = rep
            slim.frames = nil
            return slim
        }
    }
}
