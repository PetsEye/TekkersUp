import SwiftUI

/// Draws a coach drill from normalized coordinates. Landscape pitch, fitted to the available width.
struct DrillSchematicView: View {
    let setup: Schematic

    private let canvasWidth = 1000.0
    private let canvasHeight = 650.0
    private let pad = 36.0

    private let pitchPanel = Color(hex: 0x0B1205)
    private let pitchLine = Theme.neon.opacity(0.22)

    var body: some View {
        Canvas { context, size in
            draw(&context, size: size)
        }
        .aspectRatio(canvasWidth / canvasHeight, contentMode: .fit)
        .overlay(Rectangle().strokeBorder(Theme.line, lineWidth: 1))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Drill schematic")
    }

    private func draw(_ context: inout GraphicsContext, size: CGSize) {
        let s = size.width / canvasWidth
        let innerW = canvasWidth - pad * 2
        let innerH = canvasHeight - pad * 2

        func px(_ n: Double) -> CGFloat {
            CGFloat((pad + min(1, max(0, n)) * innerW) * s)
        }

        func py(_ n: Double) -> CGFloat {
            CGFloat((pad + min(1, max(0, n)) * innerH) * s)
        }

        func point(_ p: SchematicPoint) -> CGPoint {
            CGPoint(x: px(p.x), y: py(p.y))
        }

        func unit(_ value: Double) -> CGFloat {
            CGFloat(max(2, value * s))
        }

        context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(pitchPanel))

        // Pitch border.
        context.stroke(
            Path(CGRect(x: CGFloat(pad * s), y: CGFloat(pad * s),
                        width: CGFloat(innerW * s), height: CGFloat(innerH * s))),
            with: .color(pitchLine),
            lineWidth: unit(2)
        )

        let centerY = canvasHeight / 2

        if setup.view == "full" {
            var halfway = Path()
            halfway.move(to: CGPoint(x: CGFloat(canvasWidth / 2 * s), y: CGFloat(pad * s)))
            halfway.addLine(to: CGPoint(x: CGFloat(canvasWidth / 2 * s), y: CGFloat((canvasHeight - pad) * s)))
            context.stroke(halfway, with: .color(pitchLine), lineWidth: unit(2))

            let radius = 70.0 * s
            let circle = Path(ellipseIn: CGRect(
                x: CGFloat(canvasWidth / 2 * s) - radius,
                y: CGFloat(centerY * s) - radius,
                width: radius * 2,
                height: radius * 2
            ))
            context.stroke(circle, with: .color(pitchLine), lineWidth: unit(2))
        } else {
            let boxX = canvasWidth - pad - 150
            var edge = Path()
            edge.move(to: CGPoint(x: CGFloat(boxX * s), y: CGFloat(pad * s)))
            edge.addLine(to: CGPoint(x: CGFloat(boxX * s), y: CGFloat((canvasHeight - pad) * s)))
            context.stroke(
                edge,
                with: .color(pitchLine),
                style: StrokeStyle(lineWidth: unit(2), dash: [CGFloat(10 * s), CGFloat(8 * s)])
            )
            context.stroke(
                Path(CGRect(x: CGFloat(boxX * s), y: CGFloat((centerY - 150) * s),
                            width: CGFloat(150 * s), height: CGFloat(300 * s))),
                with: .color(pitchLine),
                lineWidth: unit(2)
            )
        }

        // Goals sit on the goal line, the same way the web schematic draws them.
        let goalH = 110.0
        let goalW = max(10.0, 18 * s)
        if setup.goals == "one" || setup.goals == "two" {
            context.fill(
                Path(CGRect(x: CGFloat((canvasWidth - pad) * s), y: CGFloat((centerY - goalH / 2) * s),
                            width: CGFloat(goalW), height: CGFloat(goalH * s))),
                with: .color(Theme.neon)
            )
        }
        if setup.goals == "two" {
            context.fill(
                Path(CGRect(x: CGFloat((pad - 18) * s), y: CGFloat((centerY - goalH / 2) * s),
                            width: CGFloat(goalW), height: CGFloat(goalH * s))),
                with: .color(Theme.neon)
            )
        }

        // Zones.
        for zone in setup.zones {
            let x1 = px(min(zone.x, zone.x + zone.w))
            let x2 = px(max(zone.x, zone.x + zone.w))
            let y1 = py(min(zone.y, zone.y + zone.h))
            let y2 = py(max(zone.y, zone.y + zone.h))
            let rect = CGRect(x: x1, y: y1, width: x2 - x1, height: y2 - y1)
            context.fill(Path(rect), with: .color(Theme.neon.opacity(0.10)))
            context.stroke(
                Path(rect),
                with: .color(Theme.neon),
                style: StrokeStyle(lineWidth: unit(1.5), dash: [CGFloat(8 * s), CGFloat(6 * s)])
            )
            if !zone.label.isEmpty {
                drawText(zone.label, in: &context, at: CGPoint(x: x1 + CGFloat(8 * s), y: y1 + CGFloat(7 * s)),
                         color: Theme.neon, size: 13, anchor: .topLeading)
            }
        }

        // Arrows.
        for arrow in setup.arrows where arrow.points.count >= 2 {
            var path = Path()
            path.move(to: point(arrow.points[0]))
            for next in arrow.points.dropFirst() {
                path.addLine(to: point(next))
            }

            let pass = arrow.style == "pass"
            let color = pass ? Color.white : Theme.neon
            let width: CGFloat = arrow.style == "shot" ? unit(5) : unit(3)
            var dash: [CGFloat] = []
            if pass {
                dash = [CGFloat(10 * s), CGFloat(8 * s)]
            } else if arrow.style == "dribble" {
                dash = [CGFloat(3 * s), CGFloat(7 * s)]
            }
            context.stroke(
                path,
                with: .color(arrow.style == "run" ? color.opacity(0.85) : color),
                style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round, dash: dash)
            )

            let last = point(arrow.points[arrow.points.count - 1])
            let previous = point(arrow.points[arrow.points.count - 2])
            drawArrowhead(&context, from: previous, to: last, color: color, size: max(10, CGFloat(14 * s)))

            if let label = arrow.label, !label.isEmpty {
                let nearRight = last.x > size.width - 90
                drawText(
                    label,
                    in: &context,
                    at: CGPoint(x: last.x + (nearRight ? -CGFloat(8 * s) : CGFloat(8 * s)), y: last.y - CGFloat(8 * s)),
                    color: color,
                    size: 13,
                    anchor: nearRight ? .bottomTrailing : .bottomLeading
                )
            }
        }

        // Cones.
        for cone in setup.cones {
            let c = point(cone)
            let w = max(5, CGFloat(8 * s))
            let h = max(6, CGFloat(9 * s))
            var triangle = Path()
            triangle.move(to: CGPoint(x: c.x, y: c.y - h))
            triangle.addLine(to: CGPoint(x: c.x - w, y: c.y + h * 0.75))
            triangle.addLine(to: CGPoint(x: c.x + w, y: c.y + h * 0.75))
            triangle.closeSubpath()
            context.fill(triangle, with: .color(Color.white.opacity(0.85)))
        }

        // Players.
        for player in setup.players {
            let c = CGPoint(x: px(player.x), y: py(player.y))
            let radius = max(13, CGFloat(21 * s))
            let teamA = player.team == "a"
            let circle = Path(ellipseIn: CGRect(x: c.x - radius, y: c.y - radius,
                                                width: radius * 2, height: radius * 2))
            context.fill(circle, with: .color(teamA ? Theme.neon : Color(hex: 0x141414)))
            context.stroke(circle, with: .color(teamA ? Theme.neon : Color.white), lineWidth: unit(2.5))
            drawText(player.label, in: &context, at: c,
                     color: teamA ? Color.black : Color.white, size: 13, weight: .bold, anchor: .center)
        }

        // Balls.
        for ball in setup.balls {
            let c = point(ball)
            let radius = max(6, CGFloat(10 * s))
            context.fill(
                Path(ellipseIn: CGRect(x: c.x - radius, y: c.y - radius, width: radius * 2, height: radius * 2)),
                with: .color(Color.white)
            )
            let inner = max(2.5, CGFloat(3.5 * s))
            context.fill(
                Path(ellipseIn: CGRect(x: c.x - inner, y: c.y - inner, width: inner * 2, height: inner * 2)),
                with: .color(pitchPanel)
            )
        }

        // Free labels.
        for label in setup.labels where !label.text.isEmpty {
            drawText(label.text, in: &context, at: CGPoint(x: px(label.x), y: py(label.y)),
                     color: Theme.text.opacity(0.85), size: 14, anchor: .center)
        }
    }

    private func drawArrowhead(
        _ context: inout GraphicsContext,
        from: CGPoint,
        to: CGPoint,
        color: Color,
        size: CGFloat
    ) {
        let angle = atan2(to.y - from.y, to.x - from.x)
        let spread = 0.45
        var head = Path()
        head.move(to: to)
        head.addLine(to: CGPoint(x: to.x - size * cos(angle - spread),
                                 y: to.y - size * sin(angle - spread)))
        head.addLine(to: CGPoint(x: to.x - size * cos(angle + spread),
                                 y: to.y - size * sin(angle + spread)))
        head.closeSubpath()
        context.fill(head, with: .color(color))
    }

    private func drawText(
        _ text: String,
        in context: inout GraphicsContext,
        at point: CGPoint,
        color: Color,
        size: CGFloat,
        weight: Font.Weight = .regular,
        anchor: UnitPoint = .center
    ) {
        let label = Text(text)
            .font(Typo.font(size, weight))
            .foregroundStyle(color)
        context.draw(label, at: point, anchor: anchor)
    }
}
