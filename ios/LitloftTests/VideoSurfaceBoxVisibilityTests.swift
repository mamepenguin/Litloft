import AVFoundation
import Foundation
import Testing
import UIKit
import WebKit

@testable import Litloft

private func box(hidden: Bool) -> MiniPlayerBox {
    MiniPlayerBox(width: 192, height: 108, right: 16, bottom: 16, hidden: hidden)
}

/// A real web view in the app's window, as the box's own tests use.
@MainActor
private final class BoxVisibilityRig {
    let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 600))
    let player = AVPlayer()
    let surface: VideoSurface

    init() {
        surface = VideoSurface(player: player, pictureInPicture: { _ in nil })
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.windows.first }
            .first?
            .addSubview(webView)
        surface.attach(to: webView)
        surface.showsVideo(true)
    }

    func close() {
        webView.removeFromSuperview()
    }
}

extension SharedMediaState {
    @MainActor
    @Suite
    struct VideoSurfaceBoxVisibilityTests {
        @Test("SPEC-IOS-003 I4: a box shown again draws the picture, on the same player")
        func shownAgainDrawsThePicture() {
            let rig = BoxVisibilityRig()
            defer { rig.close() }
            rig.surface.setBox(box(hidden: false))
            #expect(rig.surface.view.superview === rig.surface.boxView)
            #expect(!rig.surface.view.isHidden)

            rig.surface.setBox(box(hidden: true))
            #expect(rig.surface.view.isHidden)
            #expect(rig.surface.view.superview == nil,
                    "the hidden picture stayed in the tree, where it does not come back")

            rig.surface.setBox(box(hidden: false))
            #expect(rig.surface.view.superview === rig.surface.boxView)
            #expect(!rig.surface.view.isHidden)
            #expect(rig.surface.view.playerLayer.player === rig.player)
        }

        @Test("SPEC-IOS-003 I4: a box first stored hidden then shown draws the picture")
        func storedHiddenThenShown() {
            let rig = BoxVisibilityRig()
            defer { rig.close() }

            rig.surface.setBox(box(hidden: true))
            #expect(rig.surface.view.isHidden)
            #expect(rig.surface.view.superview == nil,
                    "a picture never drawn stayed in the tree, where it does not come back")

            rig.surface.setBox(box(hidden: false))
            #expect(rig.surface.view.superview === rig.surface.boxView)
            #expect(!rig.surface.view.isHidden)
            #expect(rig.surface.view.playerLayer.player === rig.player)
        }
    }
}
