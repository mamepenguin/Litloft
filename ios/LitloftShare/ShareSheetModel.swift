import Foundation
import Observation

#if !SHARE_EXTENSION
@testable import Litloft
#endif

enum ShareSheetState: Equatable {
    case loading
    case resolvingKind
    case needsDrive
    case ready
    case blocked(ShareMessage)
    case nothingToSave
    case textTooLarge(bytes: Int)
    case sending
    case stopped(ShareMessage)
    case finishedWithFailures
    case saved
    case closed
}

enum ShareLinkKind: Equatable {
    case video
    case webClip
    case linkNote
}

/// The single-video URL shapes Media Import takes, and the URL it is sent.
enum ShareVideoURL {
    static func importURL(for url: URL) -> URL? {
        guard let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https",
              var host = url.host()?.lowercased()
        else { return nil }
        for prefix in ["www.", "m.", "mobile."] where host.hasPrefix(prefix) {
            host = String(host.dropFirst(prefix.count))
            break
        }
        let path = url.path

        switch host {
        case "youtube.com", "music.youtube.com":
            if host == "youtube.com", let id = capture(path, #"^/shorts/([A-Za-z0-9_-]{11})/?$"#) {
                return URL(string: "https://www.youtube.com/shorts/\(id)")
            }
            guard path == "/watch",
                  let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                      .queryItems?.first(where: { $0.name == "v" })?.value,
                  matches(id, #"^[A-Za-z0-9_-]{11}$"#)
            else { return nil }
            return URL(string: "https://www.youtube.com/watch?v=\(id)")
        case "youtu.be":
            guard let id = capture(path, #"^/([A-Za-z0-9_-]{11})/?$"#) else { return nil }
            return URL(string: "https://youtu.be/\(id)")
        case "vimeo.com":
            let first = path.split(separator: "/").first.map(String.init) ?? ""
            guard matches(first, #"^[0-9]+$"#) else { return nil }
            return url
        case "player.vimeo.com":
            guard matches(path, #"^/video/[0-9]+$"#) else { return nil }
            return url
        case "x.com", "twitter.com":
            guard matches(path, #"^/[^/]+/status/[0-9]+(?:/video/[0-9]+)?/?$"#) else { return nil }
            return url
        default:
            return nil
        }
    }

    private static func capture(_ value: String, _ pattern: String) -> String? {
        guard let expression = try? NSRegularExpression(pattern: pattern),
              let found = expression.firstMatch(
                  in: value, range: NSRange(value.startIndex..<value.endIndex, in: value)
              ),
              found.numberOfRanges > 1,
              let range = Range(found.range(at: 1), in: value)
        else { return nil }
        return String(value[range])
    }

    private static func matches(_ value: String, _ pattern: String) -> Bool {
        value.range(of: pattern, options: .regularExpression) != nil
    }
}

/// What the sheet shows and what it sends, kept away from the view.
@MainActor
@Observable
final class ShareSheetModel {
    private static let textLimit = 1_048_576

    let payload: SharePayload
    private let session: SharedSession
    private let timeouts: ShareTimeouts

    private(set) var state: ShareSheetState = .loading
    private(set) var destination = ShareDestination(drive: nil, folder: ShareDestinationResolver.defaultFolder)
    private(set) var drives: [String] = []
    private(set) var showsLockedHint = false
    private(set) var linkKind: ShareLinkKind = .linkNote
    private(set) var queue: ShareSendQueue?

    private var client: ShareAPIClient?
    private var origin = ""
    private var fallbackKind: ShareLinkKind = .linkNote
    /// The drive re-pick's kind decision, so Retry waits for it.
    private var kindResolution: Task<Void, Never>?

    init(payload: SharePayload, session: SharedSession, timeouts: ShareTimeouts = .standard) {
        self.payload = payload
        self.session = session
        self.timeouts = timeouts
    }

    var canSave: Bool {
        queue == nil && state == .ready && destination.drive != nil
    }

    var hasQueue: Bool {
        queue != nil
    }

    /// Once a queue exists, only a stopped drive can be changed: everything
    /// after the stop goes to the new drive under Retry.
    var canPickDrive: Bool {
        guard let queue else { return state != .sending }
        return queue.state == .stopped(.driveNotAvailable)
    }

    var canPickFolder: Bool {
        queue == nil && state != .sending && destination.drive != nil
    }

    /// The destination the items were sent to, not a later selection.
    var savedDestination: ShareDestination {
        queue?.destination ?? destination
    }

    var statuses: [ShareItemStatus] {
        queue?.statuses ?? []
    }

    func load() async {
        if case .text(let text) = payload, text.utf8.count > Self.textLimit {
            state = .textTooLarge(bytes: text.utf8.count)
            return
        }
        if case .nothing = payload {
            state = .nothingToSave
            return
        }
        guard let address = session.defaults.string(forKey: "share.server"),
              let server = ServerAddress.parse(address)
        else {
            state = .blocked(.connectFirst)
            return
        }

        origin = SessionItem.origin(of: server)
        let item = session.readItem()
        let matches = item?.origin == origin
        let token = matches ? item?.accessToken : nil
        let viewer = matches ? item?.viewer : nil
        let client = ShareAPIClient(server: server, accessToken: token, viewer: viewer, timeouts: timeouts)
        self.client = client

        let loaded: ([String], ShareAuthStatus)
        do {
            async let drives = client.drives()
            async let auth = client.authStatus()
            loaded = try await (drives, auth)
        } catch {
            state = .blocked(LocalNetworkStatus.denied ? .localNetworkDenied : .cannotReach)
            return
        }
        drives = loaded.0
        showsLockedHint = loaded.1.hasProtectedDrives && loaded.1.unlockedGroups.isEmpty
        guard !drives.isEmpty else {
            state = .blocked(.noDrives)
            return
        }

        destination = ShareDestinationResolver.initial(
            drives: drives,
            origin: origin,
            defaults: session.defaults
        )
        guard let drive = destination.drive else {
            state = .needsDrive
            return
        }
        if case .link = payload {
            await resolveKind(drive: drive)
        } else {
            state = .ready
        }
    }

    func pickDrive(_ drive: String) async {
        guard drives.contains(drive) else { return }
        if queue != nil {
            await pickDriveForQueue(drive)
            return
        }
        destination = ShareDestination(
            drive: drive,
            folder: ShareDestinationResolver.folder(for: drive, origin: origin, defaults: session.defaults)
        )
        if case .link = payload {
            await resolveKind(drive: drive)
        } else {
            state = .ready
        }
    }

    func pickFolder(_ folder: String) {
        guard queue == nil, QuickNoteFolder.isValid(folder) else { return }
        destination.folder = folder
    }

    func loadFolders(root: String) async throws -> [String] {
        guard let client, let drive = destination.drive else { return [] }
        var folders = try await client.folders(drive: drive, root: root)
        if root.isEmpty && !folders.contains(ShareDestinationResolver.defaultFolder) {
            folders.insert(ShareDestinationResolver.defaultFolder, at: 0)
        }
        return folders
    }

    func save() async {
        guard canSave, let drive = destination.drive, let client else { return }
        let items = shareItems()
        let queue = ShareSendQueue(
            items: items,
            destination: ShareDestination(drive: drive, folder: destination.folder),
            client: client,
            memory: ShareMemory(defaults: session.defaults, origin: origin),
            polling: .standard,
            now: { Date() }
        )
        self.queue = queue
        state = .sending
        await queue.send()
        switch queue.state {
        case .saved:
            state = .saved
        case .stopped(let message):
            state = .stopped(message)
        case .finishedWithFailures:
            state = .finishedWithFailures
        case .closed:
            state = .closed
        default:
            state = .finishedWithFailures
        }
    }

    func retry() async {
        await kindResolution?.value
        guard let queue else { return }
        state = .sending
        await queue.retry()
        state = state(after: queue)
    }

    func retryItem(at index: Int) async {
        await kindResolution?.value
        guard let queue else { return }
        state = .sending
        await queue.retryItem(at: index)
        state = state(after: queue)
    }

    func saveAsLink(at index: Int) async {
        await kindResolution?.value
        guard let queue else { return }
        state = .sending
        await queue.saveAsLink(at: index)
        state = state(after: queue)
    }

    func saveAsClip(at index: Int) async {
        await kindResolution?.value
        guard let queue else { return }
        state = .sending
        await queue.saveAsClip(at: index)
        state = state(after: queue)
    }

    func cancel() async {
        guard let queue else {
            state = .closed
            return
        }
        await queue.cancel()
        state = .closed
    }

    private func pickDriveForQueue(_ drive: String) async {
        guard let queue else { return }
        queue.pickDrive(drive)
        destination = queue.destination
        guard case .link(let url, let title) = payload else {
            state = .stopped(.driveNotAvailable)
            return
        }
        state = .resolvingKind
        let resolution = Task { await self.resolveKindForQueue(drive: drive, url: url, title: title) }
        kindResolution = resolution
        await resolution.value
    }

    private func resolveKindForQueue(drive: String, url: URL, title: String?) async {
        let decision = await fetchKind(drive: drive)
        guard destination.drive == drive, let queue else { return }
        linkKind = decision.kind
        fallbackKind = decision.fallback
        queue.applyLinkKind(
            linkItem(url, title: title, kind: decision.kind, fallback: decision.fallback)
        )
        if case .stopped = queue.state {
            state = .stopped(.driveNotAvailable)
        }
    }

    private func state(after queue: ShareSendQueue) -> ShareSheetState {
        switch queue.state {
        case .saved: return .saved
        case .stopped(let message): return .stopped(message)
        case .closed: return .closed
        default: return .finishedWithFailures
        }
    }

    private struct KindDecision {
        let kind: ShareLinkKind
        let fallback: ShareLinkKind
    }

    private func resolveKind(drive: String) async {
        state = .resolvingKind
        let decision = await fetchKind(drive: drive)
        // An answer for an earlier drive never changes the kind.
        guard destination.drive == drive else { return }
        linkKind = decision.kind
        fallbackKind = decision.fallback
        state = .ready
    }

    private func fetchKind(drive: String) async -> KindDecision {
        guard let client else { return KindDecision(kind: .linkNote, fallback: .linkNote) }
        let importURL = linkURL.flatMap { ShareVideoURL.importURL(for: $0) }
        if importURL != nil {
            async let status = statusAnswer(client, drive: drive)
            async let policy = policyAnswer(client, drive: drive)
            let answers = await (status, policy)
            return Self.decideKind(
                importURL: importURL, status: answers.0, policyAllows: answers.1, viewer: client.viewer
            )
        }
        let status = await statusAnswer(client, drive: drive)
        return Self.decideKind(importURL: nil, status: status, policyAllows: nil, viewer: client.viewer)
    }

    private func statusAnswer(_ client: ShareAPIClient, drive: String) async -> ShareAddonStatus? {
        (try? await client.addonStatus(drive: drive)) ?? nil
    }

    private func policyAnswer(_ client: ShareAPIClient, drive: String) async -> Bool? {
        (try? await client.policyAllowsURLImport(drive: drive)) ?? nil
    }

    private static func decideKind(
        importURL: URL?,
        status: ShareAddonStatus?,
        policyAllows: Bool?,
        viewer: String?
    ) -> KindDecision {
        let clip = status?.knowledge == true && viewer != nil
        let other: ShareLinkKind = clip ? .webClip : .linkNote
        if importURL != nil, status?.mediaImport == true, policyAllows == true {
            return KindDecision(kind: .video, fallback: other)
        }
        return KindDecision(kind: other, fallback: other)
    }

    private var linkURL: URL? {
        if case .link(let url, _) = payload { return url }
        return nil
    }

    private func linkItem(_ url: URL, title: String?, kind: ShareLinkKind, fallback: ShareLinkKind) -> ShareItem {
        if kind == .video {
            let other: ShareItem = fallback == .webClip ? .webClip(url, title: title) : .linkNote(url, title: title)
            return .video(ShareVideoURL.importURL(for: url) ?? url, fallback: other)
        }
        return kind == .webClip ? .webClip(url, title: title) : .linkNote(url, title: title)
    }

    private func shareItems() -> [ShareItem] {
        switch payload {
        case .text(let text):
            return [.text(text)]
        case .files(let providers):
            return providers.map { .file($0) }
        case .link(let url, let title):
            return [linkItem(url, title: title, kind: linkKind, fallback: fallbackKind)]
        case .nothing:
            return []
        }
    }
}
