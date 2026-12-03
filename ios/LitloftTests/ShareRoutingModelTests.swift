import Foundation
import Testing

@testable import Litloft

private let quickTimeouts = ShareTimeouts(json: 2, chunk: 5, create: 1, complete: 0.5)

private let withMediaImport = #"{"addons":{"knowledge":{},"media_import":{}},"slots":{}}"#
private let knowledgeOnly = #"{"addons":{"knowledge":{}},"slots":{}}"#
private let mediaImportOnly = #"{"addons":{"media_import":{}},"slots":{}}"#
private let policyAllows = #"{"addons":{}}"#
private let xPost = "https://x.com/someone/status/1790000000000000000"

private func drivesBody(_ names: [String]) -> String {
    "[" + names.map { #"{"name":"\#($0)","protected":false,"file_count":1}"# }.joined(separator: ",") + "]"
}

/// Answers per drive; anything not scripted succeeds.
private struct Routes: Sendable {
    var drives = ["Photos"]
    var status: @Sendable (String) -> ScriptedServer.Reply = { _ in .json(200, withMediaImport) }
    var policy: @Sendable (String) -> ScriptedServer.Reply = { _ in .json(200, policyAllows) }
    var link: @Sendable (String) -> ScriptedServer.Reply = { _ in .json(200, #"{"file_id":"v1","filename":"Title.loft"}"#) }
    var clip: @Sendable (String) -> ScriptedServer.Reply = { _ in .json(202, #"{"id":"c1"}"#) }
    var create: @Sendable (String) -> ScriptedServer.Reply = { _ in .json(201, #"{"id":"n1"}"#) }

    func answer(_ request: ScriptedServer.Request) -> ScriptedServer.Reply {
        let drive = request.header("X-Lit-Drive")?.removingPercentEncoding ?? ""
        switch (request.method, request.path) {
        case ("GET", "/api/drives"): return .json(200, drivesBody(drives))
        case ("GET", "/api/auth/status"):
            return .json(200, #"{"unlocked_groups":[],"has_protected_drives":false,"is_admin":false}"#)
        case ("GET", "/api/addons/status"): return status(request.query["drive"] ?? "")
        case ("GET", let path) where path.hasSuffix("/addon-policies"):
            return policy(path.split(separator: "/").dropFirst(2).first.map(String.init) ?? "")
        case ("POST", "/api/addons/media_import/link"): return link(drive)
        case ("POST", "/api/addons/knowledge/clips"): return clip(drive)
        case ("POST", let path) where path.hasSuffix("/files"):
            return create(path.split(separator: "/").dropFirst(2).first.map(String.init) ?? "")
        default: return .status(404)
        }
    }
}

@MainActor
private struct Sheet {
    let server: ScriptedServer
    let model: ShareSheetModel

    static func make(
        _ url: String,
        title: String? = nil,
        routes: Routes = Routes(),
        viewer: String? = "me"
    ) async throws -> Sheet {
        let server = try ScriptedServer { routes.answer($0) }
        let base = try await server.start()
        let origin = "http://127.0.0.1:\(base.port!)"
        let session = FakeSharedSession(item: SessionItem(origin: origin, accessToken: "jwt-1", viewer: viewer))
        session.defaults.set(base.absoluteString, forKey: "share.server")
        let model = ShareSheetModel(
            payload: .link(URL(string: url)!, title: title), session: session, timeouts: quickTimeouts
        )
        return Sheet(server: server, model: model)
    }

    var links: [ScriptedServer.Request] { server.requests("POST", "/api/addons/media_import/link") }
    var clips: [ScriptedServer.Request] { server.requests("POST", "/api/addons/knowledge/clips") }
    var creates: [ScriptedServer.Request] { server.requests("POST", "/files") }
    var policies: [ScriptedServer.Request] { server.requests("GET", "/addon-policies") }

    func loadAndSave() async {
        await model.load()
        _ = await eventually { model.state == .ready }
        await model.save()
    }
}

@MainActor
struct ShareRoutingModelTests {
    // MARK: video shape

    @Test("SPEC-IOS-005 I1 I2 I11: a video-shaped URL is imported through /link under its import URL", arguments: [
        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
        ("https://m.youtube.com/watch?list=PL1&v=dQw4w9WgXcQ&t=42s&index=3", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
        ("https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
        ("https://YouTube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
        ("http://youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
        ("https://www.youtube.com/shorts/abcdefghi_-", "https://www.youtube.com/shorts/abcdefghi_-"),
        ("https://youtube.com/shorts/dQw4w9WgXcQ?feature=share", "https://www.youtube.com/shorts/dQw4w9WgXcQ"),
        ("https://youtu.be/dQw4w9WgXcQ?si=xyz&t=10", "https://youtu.be/dQw4w9WgXcQ"),
        ("https://www.youtu.be/dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ"),
        ("https://youtu.be/dQw4w9WgXcQ/", "https://youtu.be/dQw4w9WgXcQ"),
        ("https://youtube.com/shorts/dQw4w9WgXcQ/", "https://www.youtube.com/shorts/dQw4w9WgXcQ"),
        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ&v=abcdefghi_-", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
        ("https://vimeo.com/123456789", "https://vimeo.com/123456789"),
        ("https://www.vimeo.com/123456789/abcdef0123", "https://www.vimeo.com/123456789/abcdef0123"),
        ("https://player.vimeo.com/video/76979871?h=abc", "https://player.vimeo.com/video/76979871?h=abc"),
        (xPost, xPost),
        ("https://twitter.com/someone/status/1790000000000000000/", "https://twitter.com/someone/status/1790000000000000000/"),
        ("https://mobile.twitter.com/someone/status/1790000000000000000/video/1",
         "https://mobile.twitter.com/someone/status/1790000000000000000/video/1"),
        ("https://x.com/someone/status/1790000000000000000/video/1/", "https://x.com/someone/status/1790000000000000000/video/1/")
    ])
    func videoShaped(shared: String, importURL: String) async throws {
        let sheet = try await Sheet.make(shared, title: "Title")
        defer { sheet.server.stop() }

        await sheet.loadAndSave()

        #expect(sheet.links.count == 1)
        #expect(sheet.links.first?.json?["url"] as? String == importURL)
        #expect(sheet.clips.isEmpty)
        #expect(sheet.creates.isEmpty)
        #expect(sheet.model.state == .saved)
    }

    @Test("SPEC-IOS-005 I2: a URL outside the table is never sent to /link and asks no policy; a video URL is")
    func notVideoShaped() async throws {
        let others = [
            "https://www.youtube.com/live/dQw4w9WgXcQ",
            "https://www.youtube.com/@channel",
            "https://www.youtube.com/playlist?list=PL1",
            "https://www.youtube.com/watch?v=dQw4w9WgXc",
            "https://www.youtube.com/watch?v=dQw4w9WgXcQx",
            "https://www.youtube.com/watch?list=PL1",
            "https://music.youtube.com/shorts/dQw4w9WgXcQ",
            "https://youtu.be/dQw4w9WgXcQ/extra",
            "https://www.m.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://notyoutube.com/watch?v=dQw4w9WgXcQ",
            "https://example.com/watch?v=dQw4w9WgXcQ",
            "https://vimeo.com/channels/staffpicks",
            "https://vimeo.com/abc123",
            "https://player.vimeo.com/video/abc",
            "https://x.com/someone",
            "https://x.com/someone/status/abc",
            "https://x.com/someone/status/1790000000000000000/photo/1",
            "https://www.tiktok.com/@someone/video/7300000000000000000"
        ]
        for shared in others {
            let sheet = try await Sheet.make(shared, title: "Title")
            await sheet.loadAndSave()
            #expect(sheet.links.isEmpty, "\(shared)")
            #expect(sheet.policies.isEmpty, "\(shared)")
            #expect(sheet.clips.first?.json?["url"] as? String == shared, "\(shared)")
            sheet.server.stop()
        }

        let video = try await Sheet.make(xPost)
        defer { video.server.stop() }
        await video.loadAndSave()
        #expect(video.links.count == 1)
    }

    // MARK: kind

    @Test("SPEC-IOS-005 I1: the policy decides url_import, and is asked for the current drive", arguments: [
        (#"{"addons":{}}"#, true),
        (#"{"addons":{"media_import":{"default":false,"features":{"url_import":true}}}}"#, true),
        (#"{"addons":{"media_import":{"default":true,"features":{}}}}"#, true),
        (#"{"addons":{"media_import":{"default":true,"features":{"subscriptions":false}}}}"#, true),
        (#"{"addons":{"media_import":{"default":true,"features":{"url_import":false}}}}"#, false),
        (#"{"addons":{"media_import":{"default":false,"features":{}}}}"#, false),
        (#"{"addons":{"knowledge":{"default":false,"features":{}},"media_import":{"default":false,"features":{"subscriptions":true}}}}"#, false)
    ])
    func policyDecides(policy: String, video: Bool) async throws {
        var routes = Routes()
        routes.policy = { _ in .json(200, policy) }
        let sheet = try await Sheet.make(xPost, routes: routes)
        defer { sheet.server.stop() }

        await sheet.loadAndSave()

        #expect(sheet.policies.map(\.path) == ["/api/drives/Photos/addon-policies"])
        #expect(sheet.links.count == (video ? 1 : 0))
        #expect(sheet.clips.count == (video ? 0 : 1))
    }

    @Test("SPEC-IOS-005 I1: a policy answer that is not usable never yields the video kind", arguments: [
        ScriptedServer.Reply.json(500, #"{"addons":{}}"#),
        .json(404, #"{"detail":"Not found"}"#),
        .json(200, "not json"),
        .json(200, #"{"default":true}"#),
        .json(200, #"{"addons":[]}"#),
        .json(200, #"[]"#),
        .drop
    ])
    func unusablePolicy(reply: ScriptedServer.Reply) async throws {
        var routes = Routes()
        routes.policy = { _ in reply }
        let sheet = try await Sheet.make(xPost, routes: routes)
        defer { sheet.server.stop() }

        await sheet.loadAndSave()

        if case .drop = reply {
            #expect(sheet.policies.count >= 1)
        } else {
            #expect(sheet.policies.count == 1)
        }
        #expect(sheet.links.isEmpty)
        #expect(sheet.clips.count == 1)
        #expect(sheet.model.linkKind == .webClip)
    }

    @Test("SPEC-IOS-005 I1: without media_import in a usable status the link is a clip or a link note", arguments: [
        (ScriptedServer.Reply.json(200, knowledgeOnly), "clip"),
        (.json(200, #"{"addons":{},"slots":{}}"#), "note"),
        (.json(500, withMediaImport), "note"),
        (.json(200, "[]"), "note"),
        (.drop, "note")
    ])
    func statusDecides(status: ScriptedServer.Reply, kind: String) async throws {
        var routes = Routes()
        routes.status = { _ in status }
        let sheet = try await Sheet.make(xPost, title: "Post", routes: routes)
        defer { sheet.server.stop() }

        await sheet.loadAndSave()

        #expect(sheet.policies.count == 1)
        #expect(sheet.links.isEmpty)
        #expect(sheet.clips.count == (kind == "clip" ? 1 : 0))
        #expect(sheet.creates.compactMap { $0.json?["path"] as? String } == (kind == "note" ? ["Inbox/Post.md"] : []))
    }

    @Test("SPEC-IOS-005 I1: without a viewer the status is still asked, and the link is a video or a link note")
    func withoutAViewer() async throws {
        var routes = Routes()
        routes.status = { _ in .json(200, withMediaImport) }
        let video = try await Sheet.make(xPost, routes: routes, viewer: nil)
        defer { video.server.stop() }
        await video.loadAndSave()
        #expect(video.server.requests("GET", "/api/addons/status").count == 1)
        #expect(video.links.count == 1)
        #expect(video.links.first?.header("X-Lit-Viewer") == nil)

        routes.status = { _ in .json(200, knowledgeOnly) }
        let note = try await Sheet.make(xPost, title: "Post", routes: routes, viewer: nil)
        defer { note.server.stop() }
        await note.loadAndSave()
        #expect(note.server.requests("GET", "/api/addons/status").count == 1)
        #expect(note.clips.isEmpty)
        #expect(note.creates.compactMap { $0.json?["path"] as? String } == ["Inbox/Post.md"])
    }

    @Test("SPEC-IOS-005 I1: 保存 stays disabled while the policy request is outstanding")
    func pendingPolicy() async throws {
        var routes = Routes()
        routes.policy = { _ in .delayed(.milliseconds(800), .json(200, policyAllows)) }
        let sheet = try await Sheet.make(xPost, routes: routes)
        defer { sheet.server.stop() }

        let loading = Task { await sheet.model.load() }
        #expect(await eventually { !sheet.policies.isEmpty && !sheet.server.requests("GET", "/api/addons/status").isEmpty })
        try? await Task.sleep(for: .milliseconds(200))
        #expect(sheet.model.state == .resolvingKind)
        #expect(!sheet.model.canSave)
        await loading.value

        #expect(await eventually { sheet.model.state == .ready })
        #expect(sheet.model.canSave)
    }

    @Test("SPEC-IOS-005 I1: picking another drive asks the status and the policy again for it")
    func driveChangeReasks() async throws {
        var routes = Routes()
        routes.drives = ["Photos", "Notes"]
        let sheet = try await Sheet.make(xPost, routes: routes)
        defer { sheet.server.stop() }
        await sheet.model.load()
        await sheet.model.pickDrive("Photos")
        #expect(await eventually { sheet.model.state == .ready })

        await sheet.model.pickDrive("Notes")
        #expect(await eventually { sheet.model.state == .ready })

        #expect(sheet.policies.map(\.path) == ["/api/drives/Photos/addon-policies", "/api/drives/Notes/addon-policies"])
        #expect(sheet.server.requests("GET", "/api/addons/status").compactMap { $0.query["drive"] } == ["Photos", "Notes"])
    }

    @Test("SPEC-IOS-005 I1: a policy answer for an earlier drive never makes the link a video")
    func staleAnswerDiscarded() async throws {
        var routes = Routes()
        routes.drives = ["Photos", "Notes"]
        routes.policy = { drive in
            drive == "Photos"
                ? .delayed(.milliseconds(800), .json(200, policyAllows))
                : .json(200, #"{"addons":{"media_import":{"default":true,"features":{"url_import":false}}}}"#)
        }
        let sheet = try await Sheet.make(xPost, routes: routes)
        defer { sheet.server.stop() }
        await sheet.model.load()

        let first = Task { await sheet.model.pickDrive("Photos") }
        #expect(await eventually { !sheet.policies.isEmpty })
        await sheet.model.pickDrive("Notes")
        await first.value
        #expect(await eventually { sheet.model.state == .ready })
        try? await Task.sleep(for: .milliseconds(900))

        #expect(sheet.model.linkKind == .webClip)
        await sheet.model.save()
        #expect(sheet.links.isEmpty)
        #expect(sheet.clips.map { $0.header("X-Lit-Drive") } == ["Notes"])
    }

    // MARK: sending

    @Test("SPEC-IOS-005 §1.5: a video is sent with the drive header, the session and a share arrival", arguments: [
        "Inbox", ""
    ])
    func sendsTheVideo(folder: String) async throws {
        var routes = Routes()
        routes.drives = ["My Drive"]
        let sheet = try await Sheet.make("https://youtu.be/dQw4w9WgXcQ?t=5", routes: routes)
        defer { sheet.server.stop() }
        await sheet.model.load()
        #expect(await eventually { sheet.model.state == .ready })
        sheet.model.pickFolder(folder)

        await sheet.model.save()

        let link = try #require(sheet.links.first)
        #expect(sheet.links.count == 1)
        #expect(link.header("X-Lit-Drive") == "My%20Drive")
        #expect(link.header("Authorization") == "Bearer jwt-1")
        #expect(link.header("X-Lit-Viewer") == "me")
        let body = try #require(link.json)
        #expect(Set(body.keys) == ["url", "drive", "folder_path", "arrival"])
        #expect(body["url"] as? String == "https://youtu.be/dQw4w9WgXcQ")
        #expect(body["drive"] as? String == "My Drive")
        #expect(body["folder_path"] as? String == folder)
        #expect(body["arrival"] as? [String: String] == ["source": "share", "i18n_key": "inbox.sourceShare"])
        #expect(sheet.model.state == .saved)
    }

    @Test("SPEC-IOS-005 I6: a post without a video is sent once as the drive's other link kind")
    func noVideoFallsBack() async throws {
        var routes = Routes()
        routes.link = { _ in .json(422, #"{"detail":"unsupported_url"}"#) }
        let clip = try await Sheet.make(xPost, title: "Post", routes: routes)
        defer { clip.server.stop() }
        await clip.loadAndSave()
        #expect(clip.links.count == 1)
        #expect(clip.clips.count == 1)
        #expect(clip.clips.first?.json?["url"] as? String == xPost)
        #expect(clip.clips.first?.json?["title"] as? String == "Post")
        #expect(clip.creates.isEmpty)
        #expect(clip.model.state == .saved)

        routes.status = { _ in .json(200, mediaImportOnly) }
        let note = try await Sheet.make(xPost, title: "Post", routes: routes)
        defer { note.server.stop() }
        await note.loadAndSave()
        #expect(note.links.count == 1)
        #expect(note.clips.isEmpty)
        let create = try #require(note.creates.first)
        #expect(note.creates.count == 1)
        #expect(create.json?["path"] as? String == "Inbox/Post.md")
        #expect(create.json?["content"] as? String == "Post\n\n\(xPost)\n")
        #expect(create.json?["arrival"] as? [String: String] == ["source": "share", "i18n_key": "inbox.sourceShare"])
        #expect(note.model.state == .saved)
    }

    @Test("SPEC-IOS-005 I10: a YouTube post without a video falls back with the URL as shared")
    func fallbackKeepsTheSharedURL() async throws {
        let shared = "https://m.youtube.com/watch?list=PL1&v=dQw4w9WgXcQ&t=42"
        var routes = Routes()
        routes.link = { _ in .json(422, #"{"detail":"unsupported_url"}"#) }
        let clip = try await Sheet.make(shared, title: "Post", routes: routes)
        defer { clip.server.stop() }
        await clip.loadAndSave()
        #expect(clip.links.first?.json?["url"] as? String == "https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        #expect(clip.clips.compactMap { $0.json?["url"] as? String } == [shared])

        routes.status = { _ in .json(200, mediaImportOnly) }
        let note = try await Sheet.make(shared, title: "Post", routes: routes)
        defer { note.server.stop() }
        await note.loadAndSave()
        #expect(note.links.count == 1)
        #expect(note.creates.compactMap { $0.json?["content"] as? String } == ["Post\n\n\(shared)\n"])
    }

    // MARK: a drive re-picked after a stop

    private func stoppedThenRepicked(
        status: @escaping @Sendable (String) -> ScriptedServer.Reply,
        link: @escaping @Sendable (String) -> ScriptedServer.Reply = { drive in
            drive == "Gone" ? .json(404, "{}") : .json(200, #"{"file_id":"v1","filename":"Title.loft"}"#)
        },
        clip: @escaping @Sendable (String) -> ScriptedServer.Reply = { drive in
            drive == "Gone" ? .json(403, "{}") : .json(202, #"{"id":"c1"}"#)
        }
    ) async throws -> Sheet {
        var routes = Routes()
        routes.drives = ["Gone", "Notes"]
        routes.status = status
        routes.link = link
        routes.clip = clip
        let sheet = try await Sheet.make(xPost, title: "Post", routes: routes)
        await sheet.model.load()
        await sheet.model.pickDrive("Gone")
        #expect(await eventually { sheet.model.state == .ready })
        await sheet.model.save()
        #expect(sheet.model.state == .stopped(.driveNotAvailable))

        await sheet.model.pickDrive("Notes")
        #expect(await eventually {
            sheet.server.requests("GET", "/api/addons/status").contains { $0.query["drive"] == "Notes" }
        })
        await settle()
        await sheet.model.retry()
        return sheet
    }

    @Test("SPEC-IOS-005 I7: a video refused by the stopped drive takes the new drive's kind")
    func videoTakesTheNewDrivesKind() async throws {
        let sheet = try await stoppedThenRepicked(status: { drive in
            .json(200, drive == "Gone" ? withMediaImport : knowledgeOnly)
        })
        defer { sheet.server.stop() }

        #expect(sheet.links.map { $0.header("X-Lit-Drive") } == ["Gone"])
        #expect(sheet.clips.map { $0.header("X-Lit-Drive") } == ["Notes"])
        #expect(sheet.model.state == .saved)
    }

    @Test("SPEC-IOS-005 I7: a clip refused by the stopped drive becomes a video on a drive with Media Import")
    func clipTakesTheNewDrivesKind() async throws {
        let sheet = try await stoppedThenRepicked(status: { drive in
            .json(200, drive == "Gone" ? knowledgeOnly : withMediaImport)
        })
        defer { sheet.server.stop() }

        #expect(sheet.policies.map(\.path).contains("/api/drives/Notes/addon-policies"))
        #expect(sheet.clips.map { $0.header("X-Lit-Drive") } == ["Gone"])
        #expect(sheet.links.map { $0.header("X-Lit-Drive") } == ["Notes"])
        #expect(sheet.model.state == .saved)
    }

    @Test("SPEC-IOS-005 I7: an item that fell back keeps its kind after the re-pick")
    func fallbackKeepsItsKind() async throws {
        let sheet = try await stoppedThenRepicked(
            status: { _ in .json(200, withMediaImport) },
            link: { _ in .json(422, #"{"detail":"unsupported_url"}"#) }
        )
        defer { sheet.server.stop() }

        #expect(sheet.links.map { $0.header("X-Lit-Drive") } == ["Gone"])
        #expect(sheet.clips.map { $0.header("X-Lit-Drive") } == ["Gone", "Notes"])
        #expect(sheet.model.state == .saved)
    }

    @Test("SPEC-IOS-005 I7: after a stop, nothing is sent to the re-picked drive while its kind is pending")
    func nothingSentWhileTheNewKindIsPending() async throws {
        var routes = Routes()
        routes.drives = ["Gone", "Notes"]
        routes.status = { drive in
            drive == "Gone" ? .json(200, withMediaImport) : .delayed(.milliseconds(1_000), .json(200, knowledgeOnly))
        }
        routes.link = { drive in drive == "Gone" ? .json(404, "{}") : .json(200, #"{"file_id":"v1","filename":"Title.loft"}"#) }
        routes.clip = { drive in drive == "Gone" ? .json(403, "{}") : .json(202, #"{"id":"c1"}"#) }
        let sheet = try await Sheet.make(xPost, title: "Post", routes: routes)
        defer { sheet.server.stop() }
        await sheet.model.load()
        await sheet.model.pickDrive("Gone")
        #expect(await eventually { sheet.model.state == .ready })
        await sheet.model.save()
        #expect(sheet.model.state == .stopped(.driveNotAvailable))

        let picking = Task { await sheet.model.pickDrive("Notes") }
        #expect(await eventually {
            sheet.server.requests("GET", "/api/addons/status").contains { $0.query["drive"] == "Notes" }
        })
        let retrying = Task { await sheet.model.retry() }
        try? await Task.sleep(for: .milliseconds(500))

        let sentToNotes = sheet.server.requests.filter { $0.method == "POST" && $0.header("X-Lit-Drive") == "Notes" }
        #expect(sentToNotes.isEmpty)
        #expect(sheet.server.requests("POST", "/api/drives/Notes/files").isEmpty)

        await picking.value
        await retrying.value
    }

    @Test("SPEC-IOS-005 I7: a row retry after a stop waits for the new drive's kind")
    func rowRetryWaitsForTheNewKind() async throws {
        var routes = Routes()
        routes.drives = ["Gone", "Notes"]
        routes.status = { drive in
            drive == "Gone" ? .json(200, withMediaImport) : .delayed(.milliseconds(1_000), .json(200, knowledgeOnly))
        }
        routes.link = { drive in
            drive == "Gone" ? .json(404, "{}") : .json(200, #"{"file_id":"v1","filename":"Title.loft"}"#)
        }
        routes.clip = { drive in drive == "Gone" ? .json(403, "{}") : .json(202, #"{"id":"c1"}"#) }
        let sheet = try await Sheet.make(xPost, title: "Post", routes: routes)
        defer { sheet.server.stop() }
        await sheet.model.load()
        await sheet.model.pickDrive("Gone")
        #expect(await eventually { sheet.model.state == .ready })
        await sheet.model.save()
        #expect(sheet.model.state == .stopped(.driveNotAvailable))

        let picking = Task { await sheet.model.pickDrive("Notes") }
        #expect(await eventually {
            sheet.server.requests("GET", "/api/addons/status").contains { $0.query["drive"] == "Notes" }
        })
        let retrying = Task { await sheet.model.retryItem(at: 0) }
        try? await Task.sleep(for: .milliseconds(500))

        let sentToNotes = sheet.server.requests.filter { $0.method == "POST" && $0.header("X-Lit-Drive") == "Notes" }
        #expect(sentToNotes.isEmpty)
        #expect(sheet.server.requests("POST", "/api/drives/Notes/files").isEmpty)

        await picking.value
        await retrying.value
        #expect(sheet.model.state == .saved)
        #expect(sheet.links.map { $0.header("X-Lit-Drive") } == ["Gone"])
        #expect(sheet.clips.map { $0.header("X-Lit-Drive") } == ["Notes"])
    }
}
