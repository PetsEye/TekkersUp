import SwiftUI

/// A result rendered as a 4:5 image for the share sheet. Mirrors src/lib/shareCard.ts.
struct ShareCard {
    struct Stat: Hashable {
        let label: String
        let value: String
    }

    let eyebrow: String
    let title: String
    /// The big number.
    let score: String
    let scoreLabel: String
    let stats: [Stat]
    let badges: [String]
    let footer: String

    @MainActor
    static func image(_ card: ShareCard) -> Image? {
        let renderer = ImageRenderer(content: ShareCardView(card: card).frame(width: 360, height: 450))
        renderer.scale = 3
        return renderer.uiImage.map(Image.init(uiImage:))
    }
}

private struct ShareCardView: View {
    let card: ShareCard

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("TEKKERSUP")
                .font(.system(size: 15, weight: .black))
                .foregroundStyle(Theme.text)
            Rule(weight: 2).padding(.top, 8)

            Text(card.eyebrow)
                .font(.system(size: 11).italic())
                .foregroundStyle(Theme.muted)
                .padding(.top, 14)
            Text(card.title)
                .font(.system(size: 38, weight: .black))
                .textCase(.uppercase)
                .foregroundStyle(Theme.neon)
                .lineLimit(1)
                .minimumScaleFactor(0.4)

            VStack(alignment: .leading, spacing: 0) {
                Text(card.scoreLabel)
                    .font(.system(size: 12).italic())
                Text(card.score)
                    .font(.system(size: 92, weight: .medium, design: .monospaced))
                    .lineLimit(1)
                    .minimumScaleFactor(0.3)
            }
            .foregroundStyle(Color.black)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(Theme.neon)
            .padding(.top, 12)

            HStack(spacing: 0) {
                ForEach(Array(card.stats.enumerated()), id: \.offset) { index, stat in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(stat.label)
                            .font(.system(size: 10).italic())
                            .foregroundStyle(Theme.muted)
                        Text(stat.value)
                            .font(.system(size: 18, weight: .medium, design: .monospaced))
                            .foregroundStyle(Theme.text)
                            .lineLimit(1)
                            .minimumScaleFactor(0.5)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(10)
                    .overlay(alignment: .leading) {
                        if index > 0 { Rectangle().fill(Theme.line).frame(width: 1) }
                    }
                }
            }
            .overlay(Rectangle().strokeBorder(Theme.rule, lineWidth: 1.5))

            VStack(alignment: .leading, spacing: 6) {
                ForEach(card.badges.prefix(3), id: \.self) { badge in
                    (Text("→ ").foregroundStyle(Theme.neon) + Text(badge).foregroundStyle(Theme.text))
                        .font(.system(size: 13, weight: .black))
                        .textCase(.uppercase)
                }
            }
            .padding(.top, 14)

            Spacer(minLength: 0)
            Text(card.footer)
                .font(.system(size: 10, design: .monospaced))
                .foregroundStyle(Theme.muted)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Theme.background)
    }
}
