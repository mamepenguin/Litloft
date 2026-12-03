import Foundation
import Testing

@testable import Litloft

private let quickTimeouts = ShareTimeouts(json: 2, chunk: 5, create: 1, complete: 0.5)
private let quickPolling = CompletePolling(interval: .milliseconds(100), base: .seconds(1), perFiftyMiB: .zero)
private let now = localDate(2026, 8, 13, 9, 4, 5)
private let xPost = URL(string: "https://x.com/someone/status/1790000000000000000")!
private let linkPath = "/api/addons/media_import/link"
private let imported = ScriptedServer.Reply.json(200, #"{"file_id":"v1","filename":"Shared Video (1).loft"}"#)

private enum Fallback { case clip, note }

/// The item the sheet makes for a video-shaped share, whose other kind is a clip or a link note.
private func videoItem(_ url: URL = xPost, title: String? = "Post", fallback: Fallback = .clip) -> ShareItem {
    .video(url, fallback: fallback == .clip ? .webClip(url, title: title) : .linkNote(url, title: title))
}

private final class Tally: @unchecked Sendable {
    private let lock = NSLock()
    private var counts: [String: Int] = [:]

    func next(_ key: String) -> Int {
        lock.withLock {
            counts[key, default: 0] += 1
            return counts[key]!
        }
    }
}

@MainActor
private struct Harness {
    let server: ScriptedServer
    let queue: ShareSendQueue

    var links: [ScriptedServer.Request] { server.requests("POST", linkPath) }
    var clips: [ScriptedServer.Request] { server.requests("POST", "/api/addons/knowledge/clips") }
    var creates: [ScriptedServer.Request] { server.requests("POST", "/files") }

    static func make(
        _ items: [ShareItem],
        drive: String = "Photos",
        folder: String = "Inbox",
        link: @escaping @Sendable (ScriptedServer.Request) -> ScriptedServer.Reply = { _ in imported },
        clip: @escaping @Sendable (ScriptedServer.Request) -> ScriptedServer.Reply = { _ in .json(202, #"{"id":"c1"}"#) }
    ) async throws -> Harness {
        let server = try ScriptedServer { request in
            switch (request.method, request.path) {
            case ("POST", linkPath): return link(request)
            case ("POST", "/api/addons/knowledge/clips"): return clip(request)
            case ("POST", let path) where path.hasSuffix("/files"): return .json(201, #"{"id":"n1"}"#)
            default: return .status(404)
            }
        }
        let url = try await server.start()
        let defaults = UserDefaults(suiteName: "ShareVideoQueueTests-\(UUID().uuidString)")!
        let queue = ShareSendQueue(
            items: items,
            destination: ShareDestination(drive: drive, folder: folder),
            client: ShareAPIClient(server: url, accessToken: "jwt-1", viewer: "me", timeouts: quickTimeouts),
            memory: ShareMemory(defaults: defaults, origin: "http://127.0.0.1:\(url.port!)"),
            polling: quickPolling,
            now: { now }
        )
        return Harness(server: server, queue: queue)
    }
}

@MainActor
struct ShareVideoQueueTests {
    @Test("SPEC-IOS-005 §1.5 I6: a video is sent once to /link and saved", arguments: [("Inbox", "Inbox"), ("", "")])
    func sendsOnce(folder: String, folderPath: String) async throws {
        let harness = try await Harness.make([videoItem()], drive: "My Drive", folder: folder)
        defer { harness.server.stop() }

        await harness.queue.send()

        let link = try #require(harness.links.first)
        #expect(harness.links.count == 1)
        #expect(link.header("X-Lit-Drive") == "My%20Drive")
        #expect(link.header("Authorization") == "Bearer jwt-1")
        #expect(link.header("X-Lit-Viewer") == "me")
        #expect(link.json?["url"] as? String == xPost.absoluteString)
        #expect(link.json?["drive"] as? String == "My Drive")
        #expect(link.json?["folder_path"] as? String == folderPath)
        #expect(link.json?["arrival"] as? [String: String] == ["source": "share", "i18n_key": "inbox.sourceShare"])
        #expect(link.json?.keys.contains("stt_mode") == false)
        #expect(harness.clips.isEmpty)
        #expect(harness.queue.statuses.map(\.state) == [.saved])
        #expect(harness.queue.statuses.map(\.name) == ["Shared Video (1).loft"])
        #expect(harness.queue.state == .saved)
    }

    @Test("SPEC-IOS-006: a text item's row name ends in .txt")
    func textRowNameEndsInTxt() async throws {
        let harness = try await Harness.make([.text("hello")])
        defer { harness.server.stop() }

        #expect(harness.queue.statuses.map(\.name) == ["hello.txt"])
    }

    @Test("SPEC-IOS-005 I6: each /link answer gives the table's message and offers", arguments: [
        (ScriptedServer.Reply.json(422, #"{"detail":"unavailable"}"#), ShareItemState.failed(.videoUnavailable), [ShareOffer.saveAsClip, .retry]),
        (.json(422, #"{"detail":[{"loc":["body","url"],"msg":"field required","type":"missing"}]}"#),
         .failed(.videoUnavailable), [.saveAsClip, .retry]),
        (.json(500, #"{"detail":"failed"}"#), .failed(.videoUnavailable), [.saveAsClip, .retry]),
        (.json(400, #"{"detail":"Drive mismatch"}"#), .failed(.genericFailure), [.retry]),
        (.json(401, #"{"detail":"x"}"#), .failed(.genericFailure), [.retry]),
        (.json(409, #"{"detail":"x"}"#), .failed(.genericFailure), [.retry]),
        (.json(500, #"{"detail":"Internal Server Error"}"#), .unknown, [.saveAgain]),
        (.json(500, "Internal Server Error"), .unknown, [.saveAgain]),
        (.json(502, #"{"detail":"failed"}"#), .unknown, [.saveAgain]),
        (.json(503, "{}"), .unknown, [.saveAgain]),
        (.json(504, ""), .unknown, [.saveAgain]),
        (.never, .unknown, [.saveAgain]),
        (.drop, .unknown, [.saveAgain])
    ])
    func answers(reply: ScriptedServer.Reply, state: ShareItemState, offers: [ShareOffer]) async throws {
        let harness = try await Harness.make([videoItem()], link: { _ in reply })
        defer { harness.server.stop() }

        await harness.queue.send()

        #expect(harness.links.count == 1)
        #expect(harness.clips.isEmpty)
        #expect(harness.creates.isEmpty)
        #expect(harness.queue.statuses.first?.state == state)
        #expect(Set(harness.queue.statuses.first?.offers ?? []) == Set(offers))
        #expect(harness.queue.state == .finishedWithFailures)
    }

    @Test("SPEC-IOS-005 I6: when the other kind is a link note, video unavailable offers リンクとして保存")
    func unavailableOffersLinkNote() async throws {
        let harness = try await Harness.make([videoItem(fallback: .note)], link: { _ in
            .json(422, #"{"detail":"unavailable"}"#)
        })
        defer { harness.server.stop() }

        await harness.queue.send()

        #expect(harness.queue.statuses.first?.state == .failed(.videoUnavailable))
        #expect(Set(harness.queue.statuses.first?.offers ?? []) == [.saveAsLink, .retry])
    }

    @Test("SPEC-IOS-005 I6: a drive that answers 403 or 404 stops the queue", arguments: [403, 404])
    func driveGoneStops(status: Int) async throws {
        let harness = try await Harness.make([videoItem(), .text("later")], link: { _ in .json(status, "{}") })
        defer { harness.server.stop() }

        await harness.queue.send()

        #expect(harness.queue.state == .stopped(.driveNotAvailable))
        #expect(harness.queue.statuses.map(\.state) == [.failed(.driveNotAvailable), .waiting])
        #expect(harness.creates.isEmpty)
    }

    @Test("SPEC-IOS-005 I6: a post without a video is sent once as its other kind, and never to /link again")
    func noVideoFallsBackOnce() async throws {
        let clip = try await Harness.make([videoItem()], link: { _ in .json(422, #"{"detail":"unsupported_url"}"#) })
        defer { clip.server.stop() }
        await clip.queue.send()
        #expect(clip.links.count == 1)
        #expect(clip.clips.count == 1)
        #expect(clip.clips.first?.json?["url"] as? String == xPost.absoluteString)
        #expect(clip.clips.first?.json?["title"] as? String == "Post")
        #expect(clip.queue.statuses.map(\.state) == [.saved])

        let note = try await Harness.make([videoItem(fallback: .note)], link: { _ in
            .json(422, #"{"detail":"unsupported_url"}"#)
        })
        defer { note.server.stop() }
        await note.queue.send()
        #expect(note.links.count == 1)
        #expect(note.creates.compactMap { $0.json?["path"] as? String } == ["Inbox/Post.md"])
        #expect(note.creates.first?.json?["content"] as? String == "Post\n\n\(xPost.absoluteString)\n")
        #expect(note.queue.statuses.map(\.state) == [.saved])
    }

    @Test("SPEC-IOS-005 I6: a fallback that fails shows its own kind's result and retries as that kind")
    func failedFallbackRetriesAsItsKind() async throws {
        let tally = Tally()
        let harness = try await Harness.make(
            [videoItem()],
            link: { _ in .json(422, #"{"detail":"unsupported_url"}"#) },
            clip: { _ in tally.next("clip") == 1 ? .json(503, "{}") : .json(202, #"{"id":"c1"}"#) }
        )
        defer { harness.server.stop() }

        await harness.queue.send()
        #expect(harness.queue.statuses.first?.state == .failed(.clipUnavailable))
        #expect(Set(harness.queue.statuses.first?.offers ?? []) == [.saveAsLink, .retry])

        await harness.queue.retryItem(at: 0)

        #expect(harness.links.count == 1)
        #expect(harness.clips.count == 2)
        #expect(harness.queue.statuses.map(\.state) == [.saved])
    }

    @Test("SPEC-IOS-005 I6: save as other kind sends one request of the other kind", arguments: [
        ScriptedServer.Reply.json(422, #"{"detail":"unavailable"}"#), .json(500, #"{"detail":"failed"}"#)
    ])
    func saveAsOtherKind(reply: ScriptedServer.Reply) async throws {
        let clip = try await Harness.make([videoItem()], link: { _ in reply })
        defer { clip.server.stop() }
        await clip.queue.send()
        await clip.queue.saveAsClip(at: 0)
        #expect(clip.links.count == 1)
        #expect(clip.clips.count == 1)
        #expect(clip.clips.first?.json?["url"] as? String == xPost.absoluteString)
        #expect(clip.queue.statuses.map(\.state) == [.saved])

        let note = try await Harness.make([videoItem(fallback: .note)], link: { _ in reply })
        defer { note.server.stop() }
        await note.queue.send()
        await note.queue.saveAsLink(at: 0)
        #expect(note.links.count == 1)
        #expect(note.creates.compactMap { $0.json?["path"] as? String } == ["Inbox/Post.md"])
        #expect(note.queue.statuses.map(\.state) == [.saved])
    }

    @Test("SPEC-IOS-005 I6: 再試行 after video unavailable sends /link again")
    func retryAfterUnavailable() async throws {
        let tally = Tally()
        let harness = try await Harness.make([videoItem()], link: { _ in
            tally.next("link") == 1 ? .json(422, #"{"detail":"unavailable"}"#) : imported
        })
        defer { harness.server.stop() }
        await harness.queue.send()

        await harness.queue.retryItem(at: 0)

        #expect(harness.links.count == 2)
        #expect(harness.clips.isEmpty)
        #expect(harness.queue.statuses.map(\.state) == [.saved])
    }

    @Test("SPEC-IOS-005 I6: an unanswered /link is unknown, and sent again only on もう一度保存", arguments: [
        ScriptedServer.Reply.never, .drop, .json(502, "{}")
    ])
    func unknownThenSaveAgain(reply: ScriptedServer.Reply) async throws {
        let tally = Tally()
        let harness = try await Harness.make([videoItem()], link: { _ in tally.next("link") == 1 ? reply : imported })
        defer { harness.server.stop() }

        await harness.queue.send()
        await settle()
        #expect(harness.links.count == 1)
        #expect(harness.queue.statuses.map(\.state) == [.unknown])
        #expect(harness.queue.statuses.first?.offers == [.saveAgain])

        await harness.queue.retryItem(at: 0)

        #expect(harness.links.count == 2)
        #expect(harness.queue.statuses.map(\.state) == [.saved])
    }

    @Test("SPEC-IOS-005 §2 I10: キャンセル while /link is in flight awaits it and sends nothing after, not even a fallback",
          arguments: [imported, .json(422, #"{"detail":"unsupported_url"}"#)])
    func cancelDuringLink(reply: ScriptedServer.Reply) async throws {
        let harness = try await Harness.make([videoItem(), .text("later")], link: { _ in
            .delayed(.milliseconds(500), reply)
        })
        defer { harness.server.stop() }
        let sending = Task { await harness.queue.send() }
        #expect(await eventually { !harness.links.isEmpty })

        await harness.queue.cancel()
        await sending.value
        await settle()

        #expect(harness.links.count == 1)
        #expect(harness.clips.isEmpty)
        #expect(harness.creates.isEmpty)
        #expect(harness.queue.state == .closed)
    }

    @Test("SPEC-IOS-005 I1: the preview shows the video kind before 保存 is enabled")
    func previewKindIsVideo() async throws {
        let server = try ScriptedServer { request in
            switch request.path {
            case "/api/drives": return .json(200, #"[{"name":"Photos","protected":false,"file_count":1}]"#)
            case "/api/auth/status":
                return .json(200, #"{"unlocked_groups":[],"has_protected_drives":false,"is_admin":false}"#)
            case "/api/addons/status": return .json(200, #"{"addons":{"knowledge":{},"media_import":{}},"slots":{}}"#)
            case "/api/drives/Photos/addon-policies": return .json(200, #"{"addons":{}}"#)
            default: return .status(404)
            }
        }
        let url = try await server.start()
        defer { server.stop() }
        let origin = "http://127.0.0.1:\(url.port!)"
        let session = FakeSharedSession(item: SessionItem(origin: origin, accessToken: "jwt-1", viewer: "me"))
        session.defaults.set(url.absoluteString, forKey: "share.server")
        let model = ShareSheetModel(payload: .link(xPost, title: nil), session: session, timeouts: quickTimeouts)

        await model.load()
        #expect(await eventually { model.state == .ready })

        #expect(model.linkKind == .video)
        #expect(model.canSave)
    }

    @Test("SPEC-IOS-005 I10: save as other kind sends the URL as shared, not the import URL")
    func saveAsOtherKindKeepsTheSharedURL() async throws {
        let importURL = URL(string: "https://www.youtube.com/watch?v=dQw4w9WgXcQ")!
        let shared = URL(string: "https://m.youtube.com/watch?list=PL1&v=dQw4w9WgXcQ&t=42")!
        let unavailable: @Sendable (ScriptedServer.Request) -> ScriptedServer.Reply = { _ in
            .json(422, #"{"detail":"unavailable"}"#)
        }

        let clip = try await Harness.make([.video(importURL, fallback: .webClip(shared, title: "Post"))], link: unavailable)
        defer { clip.server.stop() }
        await clip.queue.send()
        await clip.queue.saveAsClip(at: 0)
        #expect(clip.links.compactMap { $0.json?["url"] as? String } == [importURL.absoluteString])
        #expect(clip.clips.compactMap { $0.json?["url"] as? String } == [shared.absoluteString])

        let note = try await Harness.make([.video(importURL, fallback: .linkNote(shared, title: "Post"))], link: unavailable)
        defer { note.server.stop() }
        await note.queue.send()
        await note.queue.saveAsLink(at: 0)
        #expect(note.creates.compactMap { $0.json?["content"] as? String } == ["Post\n\n\(shared.absoluteString)\n"])
    }
}
