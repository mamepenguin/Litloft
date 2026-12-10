import UIKit

/// Where the page puts the app's box while a shell video is Detached: the
/// browser's phone box, measured in CSS px from the web view's right and
/// bottom edges. `hidden` is set while an overlay covers it.
struct MiniPlayerBox: Equatable {
    let width: Double
    let height: Double
    let right: Double
    let bottom: Double
    let hidden: Bool
}

/// The app's mini player: close and play / pause over the picture, a progress
/// line along the bottom, and a tap anywhere else restores the page.
final class MiniPlayerBoxView: UIControl {
    static let targetSize: CGFloat = 44
    static let circleSize: CGFloat = 32
    static let progressHeight: CGFloat = 3

    let closeButton: UIButton
    let playPauseButton: UIButton

    private let playIcon: UIImageView
    private let progressTrack = UIView()
    private let progressFill = UIView()

    /// Along the bottom, from 0 to 1 of the file.
    var progress: Double = 0 {
        didSet {
            guard progress != oldValue else { return }
            setNeedsLayout()
        }
    }

    var isPlaying = false {
        didSet {
            guard isPlaying != oldValue else { return }
            playIcon.image = Self.symbol(isPlaying ? "pause.fill" : "play.fill")
            let label: String.LocalizationValue = isPlaying ? "pause" : "play"
            playPauseButton.accessibilityLabel = String(localized: label)
        }
    }

    override init(frame: CGRect) {
        let close = Self.circleButton(symbol: "xmark")
        let playPause = Self.circleButton(symbol: "play.fill")
        closeButton = close.button
        playPauseButton = playPause.button
        playIcon = playPause.icon
        super.init(frame: frame)

        layer.cornerRadius = 12
        clipsToBounds = true
        backgroundColor = .black
        accessibilityLabel = String(localized: "miniPlayerRestore")
        closeButton.accessibilityLabel = String(localized: "miniPlayerClose")
        playPauseButton.accessibilityLabel = String(localized: "play")

        progressTrack.backgroundColor = UIColor.white.withAlphaComponent(0.25)
        progressFill.backgroundColor = .white
        progressTrack.isUserInteractionEnabled = false
        progressFill.isUserInteractionEnabled = false

        addSubview(closeButton)
        addSubview(playPauseButton)
        addSubview(progressTrack)
        addSubview(progressFill)
    }

    required init?(coder: NSCoder) {
        nil
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let target = Self.targetSize
        playPauseButton.frame = CGRect(x: 0, y: 0, width: target, height: target)
        closeButton.frame = CGRect(
            x: bounds.width - target, y: 0, width: target, height: target
        )

        let line = CGRect(
            x: 0, y: bounds.height - Self.progressHeight,
            width: bounds.width, height: Self.progressHeight
        )
        progressTrack.frame = line
        progressFill.frame = CGRect(
            x: 0, y: line.minY,
            width: line.width * min(max(progress, 0), 1), height: line.height
        )
    }

    private static func circleButton(symbol: String) -> (button: UIButton, icon: UIImageView) {
        let button = UIButton(type: .system)
        button.frame = CGRect(x: 0, y: 0, width: targetSize, height: targetSize)
        let circle = UIView(frame: CGRect(
            x: (targetSize - circleSize) / 2, y: (targetSize - circleSize) / 2,
            width: circleSize, height: circleSize
        ))
        circle.isUserInteractionEnabled = false
        circle.backgroundColor = UIColor.black.withAlphaComponent(0.55)
        circle.layer.cornerRadius = circleSize / 2
        let icon = UIImageView(image: Self.symbol(symbol))
        icon.tintColor = .white
        icon.contentMode = .center
        icon.frame = circle.bounds
        circle.addSubview(icon)
        button.addSubview(circle)
        return (button, icon)
    }

    private static func symbol(_ name: String) -> UIImage? {
        UIImage(systemName: name, withConfiguration: UIImage.SymbolConfiguration(pointSize: 14, weight: .semibold))
    }
}
