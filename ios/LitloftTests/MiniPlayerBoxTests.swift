import AVFoundation
import Foundation
import Testing
import UIKit
import WebKit

@testable import Litloft

private let tinyVideo = MediaSource(
    url: URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()
        .appendingPathComponent("Fixtures/tiny.mp4"),
    title: "Tiny", artist: nil, artworkURL: nil, kind: .video
)

private let pageFrame = SurfaceGeometry(left: 0, width: 390, height: 219, anchor: .fixed, top: 50, stick: nil)

private func miniBox(width: Double = 192, height: Double = 108, hidden: Bool = false) -> MiniPlayerBox {
    MiniPlayerBox(width: width, height: height, right: 16, bottom: 16, hidden: hidden)
}

@MainActor
private final class BoxPictureInPicture: PictureInPicture {
    var isActive = false
    var isPossible = true
    var starts = 0
    var stops = 0
    var onStopping: (() -> Void)?
    var onStarting: ((Bool) -> Void)?
    var onChange: (() -> Void)?

    func start() {
        starts += 1
        isActive = true
        onChange?()
    }

    func stop() {
        stops += 1
        onStopping?()
        isActive = false
        onChange?()
    }

    /// The system starts it by itself when the app leaves the screen.
    func startAutomatically() {
        onStarting?(true)
    }
}

/// A real web view in the app's window, so the surface has something to sit in
/// front of.
@MainActor
private final class BoxSurfaceRig {
    let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 600))
    let player: AVPlayer
    let pip: BoxPictureInPicture
    let surface: VideoSurface

    init() {
        let player = AVPlayer()
        let pip = BoxPictureInPicture()
        self.player = player
        self.pip = pip
        self.surface = VideoSurface(player: player, pictureInPicture: { _ in pip })
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.windows.first }
            .first?
            .addSubview(webView)
        surface.attach(to: webView)
        surface.showsVideo(true)
    }

    var videoRect: CGRect {
        surface.view.convert(surface.view.bounds, to: webView)
    }

    var boxRect: CGRect {
        surface.boxView.convert(surface.boxView.bounds, to: webView)
    }

    /// The box may sit inside the web view or beside it in whatever holds them,
    /// so the touch is looked for at the point in both.
    func reachesTheBox(_ rect: CGRect) -> Bool {
        let point = CGPoint(x: rect.midX, y: rect.midY)
        var hits = [webView.hitTest(point, with: nil)]
        if let parent = webView.superview {
            hits.append(parent.hitTest(webView.convert(point, to: parent), with: nil))
        }
        return hits.contains(where: { hit in
            hit === surface.boxView || hit?.isDescendant(of: surface.boxView) == true
        })
    }

    var attached: Bool { surface.view.playerLayer.player != nil }

    func leaveScreen() {
        NotificationCenter.default.post(name: UIApplication.didEnterBackgroundNotification, object: nil)
    }

    func comeBack() {
        NotificationCenter.default.post(name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    func close() {
        webView.removeFromSuperview()
    }
}

/// Named as WebKit's own back-forward recognizer is, since that name is what
/// the surface looks for.
private final class ParallaxTransitionPanGestureStub: UIPanGestureRecognizer {
    var moved = CGPoint.zero
    var reported = UIGestureRecognizer.State.changed
    override var state: UIGestureRecognizer.State {
        get { reported }
        set { reported = newValue }
    }
    override func translation(in view: UIView?) -> CGPoint { moved }
}

@MainActor
private func onScreen(_ rig: PlayerRig) -> WKWebView {
    let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 600))
    UIApplication.shared.connectedScenes
        .compactMap { ($0 as? UIWindowScene)?.windows.first }
        .first?
        .addSubview(webView)
    rig.player.surface.attach(to: webView)
    return webView
}

enum BoxClear: String, CaseIterable {
    case pageRemoval
    case unload
    case newFile
    case navigation
}

enum BoxChange: String, CaseIterable {
    case fresh
    case update
}

extension SharedMediaState {
    @MainActor
    @Suite
    struct MiniPlayerBoxTests {
        @Test(
            "SPEC-IOS-003 §1.11: the box is 192x108 below 768pt and 320x180 at or above, 16pt from the right and clear of the bottom inset",
            arguments: [(192.0, 108.0, 34.0), (320.0, 180.0, 34.0), (192.0, 108.0, 0.0), (320.0, 180.0, 20.0)]
        )
        func boxPlacement(width: Double, height: Double, inset: Double) {
            let bounds = CGRect(x: 0, y: 0, width: 390, height: 600)
            let frame = SurfacePlacement.boxFrame(for: miniBox(width: width, height: height), in: bounds, bottomInset: inset)

            #expect(frame == CGRect(
                x: 390 - 16 - width,
                y: 600 - inset - 16 - height,
                width: width,
                height: height
            ))
        }

        @Test("SPEC-IOS-003 §1.11: the box is drawn there, over the page, with 12pt corners",
              arguments: [(192.0, 108.0), (320.0, 180.0)])
        func drawnBox(width: Double, height: Double) {
            let rig = BoxSurfaceRig()
            defer { rig.close() }
            let box = miniBox(width: width, height: height)

            rig.surface.setBox(box)

            let expected = SurfacePlacement.boxFrame(
                for: box,
                in: rig.webView.bounds,
                bottomInset: rig.webView.safeAreaInsets.bottom
            )
            #expect(rig.boxRect == expected)
            #expect(rig.videoRect == expected, "the video did not fill the box")
            #expect(!rig.surface.boxView.isHidden)
            #expect(rig.surface.boxView.layer.cornerRadius == 12)
            #expect(rig.reachesTheBox(expected), "the page took the touch at the box's place")
        }

        @Test("SPEC-IOS-004 / SPEC-CORE-203 I11: play / pause sits in a 44pt target at the box's top-left corner and Close in one at its top-right, both drawn and both taking the touch",
              arguments: [(192.0, 108.0), (320.0, 180.0)])
        func cornerButtons(width: Double, height: Double) {
            let rig = BoxSurfaceRig()
            defer { rig.close() }
            rig.surface.setBox(miniBox(width: width, height: height))
            let box = rig.surface.boxView
            box.layoutIfNeeded()

            let playPause = box.playPauseButton.convert(box.playPauseButton.bounds, to: box)
            let close = box.closeButton.convert(box.closeButton.bounds, to: box)

            #expect(playPause == CGRect(x: 0, y: 0, width: 44, height: 44), "play / pause at \(playPause)")
            #expect(close == CGRect(x: width - 44, y: 0, width: 44, height: 44), "Close at \(close)")
            for (button, name) in [(box.playPauseButton, "play / pause"), (box.closeButton, "Close")] {
                #expect(!button.isHidden && button.alpha == 1, "\(name) is not drawn")
                let centre = button.convert(CGPoint(x: button.bounds.midX, y: button.bounds.midY), to: box)
                let hit = box.hitTest(centre, with: nil)
                #expect(hit === button || hit?.isDescendant(of: button) == true, "\(name) does not take the touch")
            }
        }

        @Test("SPEC-IOS-003 I8/§3: the box wins over the geometry, and clearing it puts the video back at the latest geometry")
        func boxWinsOverGeometry() {
            let rig = BoxSurfaceRig()
            defer { rig.close() }
            rig.surface.place(SurfaceGeometry(left: 0, width: 390, height: 219, anchor: .fixed, top: 40, stick: nil))
            #expect(rig.videoRect == CGRect(x: 0, y: 40, width: 390, height: 219))
            #expect(rig.surface.boxView.isHidden)

            let box = miniBox()
            rig.surface.setBox(box)
            let boxed = SurfacePlacement.boxFrame(
                for: box,
                in: rig.webView.bounds,
                bottomInset: rig.webView.safeAreaInsets.bottom
            )
            #expect(rig.videoRect == boxed)

            rig.surface.place(SurfaceGeometry(left: 0, width: 390, height: 219, anchor: .fixed, top: 120, stick: nil))
            #expect(rig.videoRect == boxed, "a surface moved the video out of the box")

            rig.surface.setBox(nil)

            #expect(rig.videoRect == CGRect(x: 0, y: 120, width: 390, height: 219))
            #expect(rig.surface.boxView.isHidden)
        }

        @Test("SPEC-IOS-003 §1.13/§3: a hidden box is not drawn and takes no touches")
        func hiddenBoxIsNotDrawn() {
            let rig = BoxSurfaceRig()
            defer { rig.close() }
            let shown = miniBox()
            rig.surface.setBox(shown)
            let rect = rig.boxRect
            #expect(rig.reachesTheBox(rect))

            rig.surface.setBox(miniBox(hidden: true))

            #expect(rig.surface.boxView.isHidden)
            #expect(rig.surface.view.isHidden)
            #expect(!rig.reachesTheBox(rect), "a hidden box still took the touch")

            rig.surface.setBox(shown)

            #expect(!rig.surface.boxView.isHidden)
            #expect(rig.reachesTheBox(rect))
        }

        @Test("SPEC-IOS-003 §1.13: playback goes on under a hidden box")
        func hiddenBoxKeepsPlaying() async throws {
            let rig = PlayerRig()
            let webView = onScreen(rig)
            defer { webView.removeFromSuperview() }
            await rig.load(tinyVideo, as: "a")
            #expect(await rig.waitFor { rig.last?.status == .ready })
            await rig.player.apply(.surface(pageFrame), loadId: "a").value
            await rig.player.apply(.play, loadId: "a").value
            #expect(await rig.waitFor { rig.last?.paused == false })

            await rig.player.apply(.box(miniBox(hidden: true)), loadId: "a").value

            #expect(rig.player.surface.view.isHidden)
            #expect(rig.last?.paused == false)
            #expect(rig.player.surface.view.playerLayer.player?.currentItem != nil)
            await rig.player.apply(.unload, loadId: "a").value
        }

        @Test("SPEC-IOS-003 §1.14/§3: the page's removal, an unload, a new file and a full navigation all clear the box",
              arguments: BoxClear.allCases)
        func clearsTheBox(clear: BoxClear) async throws {
            let rig = PlayerRig()
            let webView = onScreen(rig)
            defer { webView.removeFromSuperview() }
            await rig.load(tinyVideo, as: "a")
            await rig.player.apply(.surface(pageFrame), loadId: "a").value
            await rig.player.apply(.box(miniBox()), loadId: "a").value
            #expect(!rig.player.surface.boxView.isHidden, "the box was never drawn")

            switch clear {
            case .pageRemoval:
                await rig.player.apply(.box(nil), loadId: "a").value
            case .unload:
                await rig.player.apply(.unload, loadId: "a").value
            case .newFile:
                await rig.load(tinyVideo, as: "b")
            case .navigation:
                await rig.player.stopForNavigation().value
            }

            #expect(rig.player.surface.boxView.isHidden, "the box survived \(clear.rawValue)")
            #expect(rig.player.surface.view.isHidden == (clear != .pageRemoval))
            await rig.player.apply(.unload, loadId: "a").value
        }

        @Test("SPEC-IOS-003 §1.15/I8: a box stored where none was stops Picture-in-Picture first, and an update does not",
              arguments: BoxChange.allCases)
        func pictureInPicture(change: BoxChange) {
            let rig = BoxSurfaceRig()
            defer { rig.close() }
            if change == .update { rig.surface.setBox(miniBox(width: 192, height: 108)) }
            rig.surface.setPictureInPicture(true)
            #expect(rig.pip.isActive)
            var drawnWhenStopped: Bool?
            rig.pip.onStopping = { [unowned rig] in drawnWhenStopped = !rig.surface.boxView.isHidden }

            rig.surface.setBox(miniBox(width: 320, height: 180))

            switch change {
            case .fresh:
                #expect(rig.pip.stops == 1)
                #expect(drawnWhenStopped == false, "the box was drawn before Picture-in-Picture stopped")
                #expect(!rig.surface.boxView.isHidden)
            case .update:
                #expect(rig.pip.stops == 0)
            }
        }

        @Test("SPEC-IOS-003 §1.16/§3: leaving the app under a hidden box keeps only the sound, and coming back draws what the fields say")
        func hiddenBoxLeavesWithSoundOnly() {
            let rig = BoxSurfaceRig()
            defer { rig.close() }
            rig.surface.setBox(miniBox(hidden: true))

            rig.leaveScreen()

            #expect(!rig.attached, "the layer was kept for a picture that is not drawn")
            #expect(rig.pip.starts == 0)

            rig.comeBack()

            #expect(rig.attached)
            #expect(rig.surface.boxView.isHidden, "a hidden box was drawn on return")
        }

        @Test("SPEC-IOS-003 §1.16/§2: a box left the app keeps the layer for Picture-in-Picture, and the box across the return")
        func boxedKeepsTheLayer() {
            let rig = BoxSurfaceRig()
            defer { rig.close() }
            rig.surface.setBox(miniBox())
            let drawn = rig.boxRect
            rig.pip.startAutomatically()

            rig.leaveScreen()

            #expect(rig.attached, "the layer went while Picture-in-Picture was starting")

            rig.comeBack()

            #expect(rig.attached)
            #expect(!rig.surface.boxView.isHidden, "the stored box was lost while the app was away")
            #expect(rig.boxRect == drawn)
        }

        @Test("SPEC-IOS-003 §1.17: a back swipe does not move the box")
        func backSwipeDoesNotMoveTheBox() {
            let rig = BoxSurfaceRig()
            defer { rig.close() }
            rig.surface.setBox(miniBox())
            let before = rig.boxRect

            let recognizer = ParallaxTransitionPanGestureStub()
            recognizer.moved = CGPoint(x: 120, y: 0)
            rig.surface.swiped(recognizer)

            #expect(rig.boxRect == before)
            #expect(rig.videoRect == before)
        }

        @Test("SPEC-IOS-003 I3/§1.11: the box's progress follows the player's own time")
        func progressFollowsTheTime() async throws {
            let rig = PlayerRig()
            let webView = onScreen(rig)
            defer { webView.removeFromSuperview() }
            await rig.load(tinyVideo, as: "a")
            #expect(await rig.waitFor { (rig.last?.duration ?? 0) > 0 })
            let duration = try #require(rig.last?.duration)
            await rig.player.apply(.box(miniBox()), loadId: "a").value
            await rig.player.apply(.play, loadId: "a").value

            #expect(await rig.waitFor { rig.player.surface.boxView.progress > 0.2 },
                    "the progress line did not follow the time")

            await rig.player.apply(.seek(time: duration * 0.8, seekId: "s"), loadId: "a").value

            #expect(await rig.waitFor { rig.player.surface.boxView.progress > 0.7 },
                    "the progress line did not follow the seek")
            await rig.player.apply(.unload, loadId: "a").value
        }
    }
}
