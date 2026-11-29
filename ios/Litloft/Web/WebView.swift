import SwiftUI
import WebKit

struct WebView: UIViewRepresentable {
    let model: WebViewModel

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.websiteDataStore = .default()

        context.coordinator.bridge.install(in: configuration)

        let webView = LayoutReportingWebView(frame: .zero, configuration: configuration)
        webView.onLayout = { [weak coordinator = context.coordinator] in coordinator?.webViewDidLayout() }
        context.coordinator.attachBridge(to: webView)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true

        // Overscroll reveals this rather than a band in the wrong theme.
        webView.backgroundColor = .systemBackground
        webView.scrollView.backgroundColor = .systemBackground
        webView.scrollView.alwaysBounceHorizontal = false

        context.coordinator.lastReloadToken = model.reloadToken
        context.coordinator.start(webView)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        guard context.coordinator.lastReloadToken != model.reloadToken else { return }
        context.coordinator.lastReloadToken = model.reloadToken
        webView.load(URLRequest(url: model.serverURL))
    }

    final class LayoutReportingWebView: WKWebView {
        var onLayout: (() -> Void)?

        override func layoutSubviews() {
            super.layoutSubviews()
            onLayout?()
        }
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(model: model)
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let model: WebViewModel
        let bridge: ShellBridge
        let opener: URLOpener
        let downloads = FileDownloads()
        var lastReloadToken = 0

        private(set) var player: MediaPlayer?

        /// When WebKit's content process dies, WebKit reloads the page itself
        /// unless this delegate handles it, and that reload stops the player.
        /// Off screen the audio is what the viewer is using, so the page waits
        /// until the app is back.
        var isActive: () -> Bool = { UIApplication.shared.applicationState == .active }
        private weak var webView: WKWebView?

        /// Kept rather than asked for: no property of `WKWebView` answers
        /// "is anything drawn". `url` names a navigation still in flight and
        /// the back-forward list outlives the page a dead process took with it,
        /// so the shell records the two moments it already passes through.
        private var pageOnScreen = false

        /// What the shell believes is drawn, for a test to check against the
        /// page it can see.
        var hasPageOnScreen: Bool { pageOnScreen }
        private var pageObservation: NSKeyValueObservation?
        private var lastPage: URL?
        private var pageToRestore: URL?
        private var activationObserver: NSObjectProtocol?

        init(model: WebViewModel, opener: URLOpener = SystemURLOpener()) {
            self.model = model
            self.bridge = ShellBridge(server: model.serverURL)
            self.opener = opener
        }

        isolated deinit {
            pageObservation?.invalidate()
            if let activationObserver {
                NotificationCenter.default.removeObserver(activationObserver)
            }
        }

        /// The bridge and the player hold each other's callbacks, so both
        /// sides are weak.
        func attachBridge(to webView: WKWebView) {
            bridge.attach(to: webView)

            let player = MediaPlayer(jar: webView.configuration.websiteDataStore.httpCookieStore)
            self.player = player

            bridge.onMediaCommand = { [weak player] command, loadId in
                player?.apply(command, loadId: loadId)
            }
            player.onState = { [weak bridge] state in
                bridge?.deliver(state)
            }
            player.onBoxPress = { [weak bridge] press in
                bridge?.deliver(press)
            }
            player.surface.attach(to: webView)
            bridge.onPageBackground = { [weak player, weak model] color in
                model?.setPageColor(color)
                player?.surface.setPageColor(color)
            }
            bridge.onPageImmersive = { [weak self] active, landscape in
                self?.pageAsked(immersive: active, landscape: landscape)
            }
            model.onImmersiveLaidOut = { [weak webView] in webView?.setNeedsLayout() }
        }

        private var answerOwed = false

        /// Requests that arrive before a layout are answered together, for the
        /// last one. SwiftUI lays a change out before it sets the web view's
        /// frame, so the answer waits for the web view's own layout after that.
        private func pageAsked(immersive: Bool, landscape: Bool) {
            answerOwed = true
            model.setImmersive(immersive, landscape: landscape)
            webView?.setNeedsLayout()
        }

        /// A request for landscape is answered at the size the rotation ends in.
        static func rotationSettled(locked: Bool, size: CGSize) -> Bool {
            !locked || size.width > size.height
        }

        private var rotationSettled: Bool {
            guard let size = webView?.bounds.size else { return true }
            return Self.rotationSettled(locked: model.landscapeLocked, size: size)
        }

        func webViewDidLayout() {
            guard answerOwed, model.laidOutImmersive == model.immersive, rotationSettled else { return }
            answerOwed = false
            answer(immersive: model.immersive)
        }

        private func answer(immersive: Bool) {
            guard let webView else { return }
            bridge.deliver(ImmersiveApplied(active: immersive, size: webView.bounds.size))
        }

        func start(_ webView: WKWebView) {
            watch(webView)
            webView.load(URLRequest(url: model.serverURL))
        }

        /// The address is read as it changes: the app moves between pages
        /// without loading them, and a dead page has no address left.
        func watch(_ webView: WKWebView) {
            self.webView = webView
            pageObservation = webView.observe(\.url, options: [.new]) { [weak self] _, change in
                guard let url = change.newValue ?? nil else { return }
                Task { @MainActor in self?.lastPage = url }
            }
            activationObserver = NotificationCenter.default.addObserver(
                forName: UIApplication.didBecomeActiveNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                Task { @MainActor in self?.restorePage() }
            }
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            pageOnScreen = false
            model.setImmersive(false)
            let page = lastPage ?? model.serverURL
            if isActive() {
                webView.load(URLRequest(url: page))
            } else {
                pageToRestore = page
            }
        }

        private func restorePage() {
            guard let page = pageToRestore else { return }
            pageToRestore = nil
            webView?.load(URLRequest(url: page))
        }

        /// The app has no second window: an address of the server's own is read
        /// where the viewer is, and anything else is handed over.
        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            openInNewWindow(navigationAction.request, in: webView)
            return nil
        }

        /// Apart from the delegate because `WKNavigationAction` cannot be built
        /// outside WebKit, and a stand-in for it crashes as it is released.
        func openInNewWindow(_ request: URLRequest, in webView: WKWebView) {
            switch ExternalLink.destination(for: request.url, server: model.serverURL, current: webView.url) {
            case .shell: webView.load(request)
            case .system: request.url.map { opener.open($0) }
            case .nothing: break
            }
        }

        /// Only what the shell itself shows is judged here. A request for a new
        /// window is answered above, and a frame inside the page — an embed —
        /// navigates on its own.
        ///
        /// The page showing is not passed on, so a reload is a navigation to
        /// the server like any other.
        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction
        ) async -> WKNavigationActionPolicy {
            policy(
                for: navigationAction.request.url,
                inMainFrame: navigationAction.targetFrame?.isMainFrame == true,
                pageOnScreen: pageOnScreen
            )
        }

        func policy(for url: URL?, inMainFrame: Bool, pageOnScreen: Bool) -> WKNavigationActionPolicy {
            guard inMainFrame else { return .allow }

            switch ExternalLink.destination(for: url, server: model.serverURL, current: nil) {
            case .shell:
                return .allow
            case .system:
                url.map { opener.open($0) }
                model.markStopped(pageOnScreen: pageOnScreen)
                return .cancel
            case .nothing:
                model.markStopped(pageOnScreen: pageOnScreen)
                return .cancel
            }
        }

        /// A response the server marks as a file is taken as a download rather
        /// than drawn: the web view would replace the app's own screen with it.
        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationResponse: WKNavigationResponse
        ) async -> WKNavigationResponsePolicy {
            policy(
                for: navigationResponse.response,
                isForMainFrame: navigationResponse.isForMainFrame,
                pageOnScreen: pageOnScreen
            )
        }

        /// A file inside a frame is still taken as a download, but it is not
        /// the page: only the main frame's own load ends the shell's.
        func policy(
            for response: URLResponse,
            isForMainFrame: Bool,
            pageOnScreen: Bool
        ) -> WKNavigationResponsePolicy {
            guard FileDownloads.isAttachment(response) else { return .allow }
            if isForMainFrame { model.markStopped(pageOnScreen: pageOnScreen) }
            return .download
        }

        func webView(
            _ webView: WKWebView,
            navigationResponse: WKNavigationResponse,
            didBecome download: WKDownload
        ) {
            downloads.take(download)
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            model.markLoading()
        }

        /// The player stops when the page it belongs to is actually replaced.
        /// A navigation that becomes a download never commits, and the page —
        /// with whatever it is playing — stays.
        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
            pageOnScreen = true
            model.setImmersive(false)
            player?.stopForNavigation()
            // A commit means the default store has loaded its cookies, so the
            // mirror can copy them without erasing a session still loading.
            if let url = webView.url, SessionItem.origin(of: url) == model.sessionMirror.origin {
                model.sessionMirror.arm()
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            model.markLoaded()
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            model.markFailed(error)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            model.markFailed(error)
        }

        // Litloft draws its own context menus; the system callout would fight them.
        func webView(
            _ webView: WKWebView,
            contextMenuConfigurationFor elementInfo: WKContextMenuElementInfo
        ) async -> UIContextMenuConfiguration? {
            nil
        }
    }
}
