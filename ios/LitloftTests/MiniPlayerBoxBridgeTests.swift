import AVFoundation
import Foundation
import Testing
import UIKit
import WebKit

@testable import Litloft

private let server = URL(string: "http://litloft.local:3000/")!
private let trusted = MessageOrigin(isMainFrame: true, scheme: "http", host: "litloft.local", port: 3000)

private func route(_ body: Any) -> ShellAction? {
    ShellBridge.route(body: body, from: trusted, server: server)
}

private func reportedBox() -> [String: Any] {
    ["width": 192, "height": 108, "right": 16, "bottom": 16]
}

private func boxBody(_ box: Any, hidden: Bool, loadId: Any = "load-1") -> [String: Any] {
    ["type": "media.box", "loadId": loadId, "box": box, "hidden": hidden]
}

private let tinyVideo = MediaSource(
    url: URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()
        .appendingPathComponent("Fixtures/tiny.mp4"),
    title: "Tiny", artist: nil, artworkURL: nil, kind: .video
)

/// The box's messages exist only on the wire, so a real bridge and player sit
/// behind a page that records what it is sent.
@MainActor
private final class BoxBridgePage {
    let model: WebViewModel
    let coordinator: Litloft.WebView.Coordinator
    let webView: WKWebView

    var player: MediaPlayer { coordinator.player! }
    var surface: VideoSurface { player.surface }

    init() {
        let model = WebViewModel(serverURL: server, sharedSession: FakeSharedSession())
        let coordinator = Litloft.WebView.Coordinator(model: model)
        let configuration = WKWebViewConfiguration()
        coordinator.bridge.install(in: configuration)
        let webView = WKWebView(
            frame: CGRect(x: 0, y: 0, width: 390, height: 600),
            configuration: configuration
        )
        self.model = model
        self.coordinator = coordinator
        self.webView = webView
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.windows.first }
            .first?
            .addSubview(webView)
        coordinator.attachBridge(to: webView)
    }

    func loadPage() async throws {
        webView.loadHTMLString(
            """
            <!doctype html><script>
            window.got = [];
            window.__litloft = { receive(message) { window.got.push(message); } };
            </script>
            """,
            baseURL: server
        )
        let loaded = await waitUntil {
            (try? await webView.evaluateJavaScript("typeof window.got")) as? String == "object"
        }
        try #require(loaded, "the page never ran")
    }

    func post(_ source: String) async throws {
        _ = try await webView.evaluateJavaScript(
            "webkit.messageHandlers.litloft.postMessage(\(source)); 0"
        )
    }

    func received() async -> [[String: Any]] {
        let json = try? await webView.evaluateJavaScript("JSON.stringify(window.got)") as? String
        guard let data = (json ?? "[]").data(using: .utf8) else { return [] }
        return (try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]) ?? []
    }

    func lastState() async -> [String: Any]? {
        await received().last { $0["type"] as? String == "media.state" }
    }

    func close() {
        webView.removeFromSuperview()
    }

    func waitUntil(timeout: Duration = .seconds(10), _ condition: () async -> Bool) async -> Bool {
        let deadline = ContinuousClock.now + timeout
        while !(await condition()) {
            if ContinuousClock.now > deadline { return false }
            try? await Task.sleep(for: .milliseconds(50))
        }
        return true
    }
}

enum BoxPress: String, CaseIterable {
    case tap
    case close

    var type: String { "box." + rawValue }
}

extension SharedMediaState {
    @MainActor
    @Suite
    struct MiniPlayerBoxBridgeTests {
        @Test("SPEC-IOS-003 §4: the page's box and its removal are read as the spec spells them")
        func boxIsRead() {
            #expect(route(boxBody(reportedBox(), hidden: false))
                == .media(.box(MiniPlayerBox(width: 192, height: 108, right: 16, bottom: 16, hidden: false)),
                          loadId: "load-1"))
            #expect(route(boxBody(reportedBox(), hidden: true))
                == .media(.box(MiniPlayerBox(width: 192, height: 108, right: 16, bottom: 16, hidden: true)),
                          loadId: "load-1"))
            #expect(route(boxBody(NSNull(), hidden: false)) == .media(.box(nil), loadId: "load-1"))
        }

        @Test("SPEC-IOS-003 §4: a box that does not name a file changes nothing")
        func boxNeedsALoadId() {
            #expect(route(boxBody(reportedBox(), hidden: false, loadId: NSNull())) == nil)
            #expect(route(boxBody(reportedBox(), hidden: false, loadId: "")) == nil)
        }

        @Test("SPEC-IOS-003 §1.12: a tap on the box and its close button send the page their message",
              arguments: BoxPress.allCases)
        func pressesSendTheirMessage(press: BoxPress) async throws {
            let page = BoxBridgePage()
            defer { page.close() }
            try await page.loadPage()
            await page.player.apply(.load(tinyVideo), loadId: "a").value
            try await page.post("""
                {type: 'media.box', loadId: 'a',
                 box: {width: 192, height: 108, right: 16, bottom: 16}, hidden: false}
                """)
            #expect(await page.waitUntil { !page.surface.boxView.isHidden }, "the box was never drawn")
            let item = page.surface.view.playerLayer.player?.currentItem

            switch press {
            case .tap:
                page.surface.boxView.sendActions(for: .touchUpInside)
            case .close:
                page.surface.boxView.closeButton.sendActions(for: .touchUpInside)
            }

            #expect(await page.waitUntil {
                await page.received().contains(where: { $0["type"] as? String == press.type })
            }, "the page was not sent \(press.type)")
            let sent = await page.received().filter { $0["type"] as? String == press.type }
            #expect(sent.map { $0["loadId"] as? String } == ["a"])
            if press == .tap {
                #expect(page.surface.view.playerLayer.player?.currentItem === item,
                        "the tap reloaded the file")
            }
        }

        @Test("SPEC-IOS-003 §1.12: play / pause on the box toggles the player and reports media.state")
        func playPauseToggles() async throws {
            let page = BoxBridgePage()
            defer { page.close() }
            try await page.loadPage()
            await page.player.apply(.load(tinyVideo), loadId: "a").value
            try await page.post("""
                {type: 'media.box', loadId: 'a',
                 box: {width: 192, height: 108, right: 16, bottom: 16}, hidden: false}
                """)
            #expect(await page.waitUntil { !page.surface.boxView.isHidden })
            await page.player.apply(.play, loadId: "a").value
            #expect(await page.waitUntil { await page.lastState()?["paused"] as? Bool == false })

            page.surface.boxView.playPauseButton.sendActions(for: .touchUpInside)

            #expect(await page.waitUntil { await page.lastState()?["paused"] as? Bool == true },
                    "pausing on the box was not reported")
            #expect(!page.surface.boxView.isHidden, "pausing took the box away")

            page.surface.boxView.playPauseButton.sendActions(for: .touchUpInside)

            #expect(await page.waitUntil { await page.lastState()?["paused"] as? Bool == false },
                    "playing on the box was not reported")
        }

        @Test("SPEC-IOS-003 §2: a box for another loadId changes nothing")
        func staleBoxIsIgnored() async throws {
            let page = BoxBridgePage()
            defer { page.close() }
            try await page.loadPage()
            await page.player.apply(.load(tinyVideo), loadId: "a").value
            try await page.post("""
                {type: 'media.box', loadId: 'a',
                 box: {width: 192, height: 108, right: 16, bottom: 16}, hidden: false}
                """)
            #expect(await page.waitUntil { !page.surface.boxView.isHidden })
            let drawn = page.surface.boxView.convert(page.surface.boxView.bounds, to: page.webView)

            try await page.post("""
                {type: 'media.box', loadId: 'b',
                 box: {width: 320, height: 180, right: 16, bottom: 16}, hidden: true}
                """)
            try await Task.sleep(for: .milliseconds(300))

            #expect(!page.surface.boxView.isHidden, "another file's box hid the drawn one")
            #expect(page.surface.boxView.convert(page.surface.boxView.bounds, to: page.webView) == drawn)
            let sent = await page.received().filter { $0["type"] as? String != "media.state" }
            #expect(sent.isEmpty, "the shell answered another file's box")
        }
    }
}
