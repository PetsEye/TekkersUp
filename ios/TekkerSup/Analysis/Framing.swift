import Foundation

/// Live camera-setup check shown before a set: is the whole body visible, side-on, and at a good distance?
/// Mirrors src/lib/framing.ts.
struct Framing: Equatable {
    enum Distance { case ok, close, far }

    var body: Bool
    var sideOn: Bool
    var distance: Distance

    /// Shoulder width over torso length. Facing the camera this is about 0.6+; side-on it collapses toward 0.
    private static let sideOnMax = 0.45
    /// Shoulder-to-ankle height as a share of the frame.
    private static let minHeight = 0.35
    private static let maxHeight = 0.8

    static func check(_ pose: [Int: Point]) -> Framing {
        guard let ls = pose[11], let rs = pose[12], let lh = pose[23], let rh = pose[24],
              let la = pose[27], let ra = pose[28] else {
            return Framing(body: false, sideOn: false, distance: .ok)
        }
        let torso = dist(midpoint(ls, rs), midpoint(lh, rh))
        let shoulders = dist(ls, rs)
        let height = max(la.y, ra.y) - min(ls.y, rs.y)
        return Framing(
            body: true,
            sideOn: torso > 0 && shoulders / torso < sideOnMax,
            distance: height > maxHeight ? .close : (height < minHeight ? .far : .ok)
        )
    }
}
