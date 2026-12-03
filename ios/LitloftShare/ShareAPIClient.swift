import Foundation
import Network
import os

#if !SHARE_EXTENSION
@testable import Litloft
#endif

enum LocalNetworkStatus {
    /// The reason iOS gives when the app's local network permission is off.
    static var denied: Bool {
        let monitor = NWPathMonitor()
        monitor.start(queue: DispatchQueue(label: "litloft.share.path"))
        let path = monitor.currentPath
        monitor.cancel()
        return path.unsatisfiedReason == .localNetworkDenied
    }
}

/// The spec's timeouts, one per request shape.
struct ShareTimeouts: Equatable, Sendable {
    var json: TimeInterval
    var chunk: TimeInterval
    var create: TimeInterval
    var complete: TimeInterval

    static let standard = ShareTimeouts(json: 30, chunk: 120, create: 60, complete: 900)
}

struct ShareResponse: Sendable {
    let status: Int
    let data: Data
}

enum ShareAPIError: Error, Equatable {
    case transport(URLError.Code)
}

struct ShareAuthStatus: Equatable, Sendable {
    var hasProtectedDrives: Bool
    var unlockedGroups: [String]
}

struct ShareAddonStatus: Equatable, Sendable {
    var mediaImport: Bool
    var knowledge: Bool
}

/// Every request the extension makes. A response that reached the server is
/// returned even when it is an error; only transport failures throw.
@MainActor
final class ShareAPIClient {
    let server: URL
    let accessToken: String?
    let viewer: String?
    let timeouts: ShareTimeouts

    private let session: URLSession
    private var inFlight: Task<(Data, URLResponse), Error>?

    init(
        server: URL,
        accessToken: String?,
        viewer: String?,
        timeouts: ShareTimeouts = .standard,
        session: URLSession = .shared
    ) {
        self.server = server
        self.accessToken = accessToken
        self.viewer = viewer
        self.timeouts = timeouts
        self.session = session
    }

    func cancelInFlight() {
        inFlight?.cancel()
    }

    // MARK: loading

    func drives() async throws -> [String] {
        let response = try await perform(path: "/api/drives", timeout: timeouts.json)
        let rows = try JSONSerialization.jsonObject(with: response.data) as? [[String: Any]]
        return (rows ?? []).compactMap { $0["name"] as? String }
    }

    func authStatus() async throws -> ShareAuthStatus {
        let response = try await perform(path: "/api/auth/status", timeout: timeouts.json)
        let body = try JSONSerialization.jsonObject(with: response.data) as? [String: Any] ?? [:]
        return ShareAuthStatus(
            hasProtectedDrives: body["has_protected_drives"] as? Bool ?? false,
            unlockedGroups: body["unlocked_groups"] as? [String] ?? []
        )
    }

    /// The drive's installed addons, or nil when the answer is not usable.
    func addonStatus(drive: String) async throws -> ShareAddonStatus? {
        let response = try await perform(
            path: "/api/addons/status",
            query: [URLQueryItem(name: "drive", value: drive)],
            timeout: timeouts.json
        )
        guard (200...299).contains(response.status),
              let body = try? JSONSerialization.jsonObject(with: response.data) as? [String: Any],
              let addons = body["addons"] as? [String: Any]
        else { return nil }
        return ShareAddonStatus(mediaImport: addons["media_import"] != nil, knowledge: addons["knowledge"] != nil)
    }

    /// Whether the drive's policy lets Media Import take a URL, or nil when the
    /// answer is not usable.
    func policyAllowsURLImport(drive: String) async throws -> Bool? {
        let response = try await streamGet(path: "/api/drives/\(Self.encode(drive))/addon-policies")
        guard (200...299).contains(response.status),
              let body = try? JSONSerialization.jsonObject(with: response.data) as? [String: Any],
              let addons = body["addons"] as? [String: Any]
        else { return nil }
        guard let entry = addons["media_import"] else { return true }
        guard let entry = entry as? [String: Any] else { return false }
        if let features = entry["features"] as? [String: Any], features["url_import"] != nil {
            return features["url_import"] as? Bool == true
        }
        return entry["default"] as? Bool == true
    }

    /// URLSession silently retries a bodyless GET whose connection drops, and
    /// this request must reach the server once. A stream task is not retried.
    private func streamGet(path: String) async throws -> ShareResponse {
        guard let components = URLComponents(url: server, resolvingAgainstBaseURL: false),
              let host = components.host,
              let scheme = components.scheme?.lowercased()
        else { throw ShareAPIError.transport(.badURL) }
        let secure = scheme == "https"
        let port = components.port ?? (secure ? 443 : 80)
        let task = session.streamTask(withHostName: host, port: port)
        task.resume()
        if secure { task.startSecureConnection() }
        defer { task.cancel() }

        var urlComponents = URLComponents(url: server, resolvingAgainstBaseURL: false)
        urlComponents?.percentEncodedPath = path
        let url = urlComponents?.url ?? server
        let request = Self.streamRequest(
            path: path,
            host: Self.hostHeader(host, port: port, secure: secure),
            accessToken: accessToken,
            viewer: viewer
        )
        do {
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
                task.write(request, timeout: timeouts.json) { error in
                    if let error {
                        continuation.resume(throwing: error)
                    } else {
                        continuation.resume()
                    }
                }
            }
            var buffer = Data()
            while true {
                let (chunk, atEOF) = try await read(task, timeout: timeouts.json)
                buffer.append(chunk)
                if Self.isComplete(buffer) || atEOF { break }
            }
            guard let (status, data) = Self.parseResponse(buffer) else {
                throw ShareAPIError.transport(.cannotParseResponse)
            }
            if !(200...399).contains(status) {
                ShareLog.log(method: "GET", url: url, status: status, error: nil)
            }
            return ShareResponse(status: status, data: data)
        } catch let error as URLError {
            ShareLog.log(method: "GET", url: url, status: nil, error: error.code)
            throw ShareAPIError.transport(error.code)
        } catch is CancellationError {
            ShareLog.log(method: "GET", url: url, status: nil, error: .cancelled)
            throw ShareAPIError.transport(.cancelled)
        } catch {
            ShareLog.log(method: "GET", url: url, status: nil, error: .unknown)
            throw ShareAPIError.transport(.unknown)
        }
    }

    private func read(_ task: URLSessionStreamTask, timeout: TimeInterval) async throws -> (Data, Bool) {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<(Data, Bool), Error>) in
            task.readData(ofMinLength: 1, maxLength: 65_536, timeout: timeout) { data, atEOF, error in
                if let error {
                    continuation.resume(throwing: error)
                } else {
                    continuation.resume(returning: (data ?? Data(), atEOF))
                }
            }
        }
    }

    private static func streamRequest(
        path: String,
        host: String,
        accessToken: String?,
        viewer: String?
    ) -> Data {
        var lines = ["GET \(path) HTTP/1.1", "Host: \(host)"]
        if let accessToken { lines.append("Authorization: Bearer \(accessToken)") }
        if let viewer { lines.append("X-Lit-Viewer: \(viewer)") }
        lines.append("Accept: application/json")
        lines.append("Connection: close")
        lines.append("")
        lines.append("")
        return Data(lines.joined(separator: "\r\n").utf8)
    }

    private static func hostHeader(_ host: String, port: Int, secure: Bool) -> String {
        let name = host.contains(":") ? "[\(host)]" : host
        let defaultPort = secure ? 443 : 80
        return port == defaultPort ? name : "\(name):\(port)"
    }

    private static func isComplete(_ buffer: Data) -> Bool {
        guard let headerEnd = buffer.range(of: Data("\r\n\r\n".utf8)) else { return false }
        let head = String(decoding: buffer[..<headerEnd.lowerBound], as: UTF8.self).lowercased()
        let body = buffer[headerEnd.upperBound...]
        if head.contains("transfer-encoding: chunked") {
            return chunked(body).complete
        }
        guard let length = contentLength(head) else { return false }
        return body.count >= length
    }

    private static func parseResponse(_ buffer: Data) -> (Int, Data)? {
        guard let headerEnd = buffer.range(of: Data("\r\n\r\n".utf8)) else { return nil }
        let head = String(decoding: buffer[..<headerEnd.lowerBound], as: UTF8.self)
        let lines = head.components(separatedBy: "\r\n")
        guard let statusLine = lines.first else { return nil }
        let parts = statusLine.split(separator: " ")
        guard parts.count >= 2, let status = Int(parts[1]) else { return nil }
        var body = Data(buffer[headerEnd.upperBound...])
        let lower = head.lowercased()
        if lower.contains("transfer-encoding: chunked") {
            body = chunked(body).data
        } else if let length = contentLength(lower), body.count > length {
            body = body.prefix(length)
        }
        return (status, body)
    }

    private static func contentLength(_ head: String) -> Int? {
        guard let line = head.components(separatedBy: "\r\n").first(where: { $0.hasPrefix("content-length:") }),
              let value = Int(line.split(separator: ":", maxSplits: 1)[1].trimmingCharacters(in: .whitespaces))
        else { return nil }
        return value
    }

    private static func chunked(_ data: Data) -> (data: Data, complete: Bool) {
        var decoded = Data()
        var rest = data
        while let end = rest.range(of: Data("\r\n".utf8)) {
            let sizeText = String(decoding: rest[..<end.lowerBound], as: UTF8.self)
                .split(separator: ";").first ?? ""
            guard let size = Int(sizeText, radix: 16) else { return (decoded, false) }
            if size == 0 { return (decoded, true) }
            let start = end.upperBound
            let finish = start + size
            guard rest.count >= finish + 2 else { return (decoded, false) }
            decoded.append(rest[start..<finish])
            rest = rest[(finish + 2)...]
        }
        return (decoded, false)
    }

    func folders(drive: String, root: String) async throws -> [String] {
        let response = try await perform(
            path: "/api/drives/\(Self.encode(drive))/folder-tree",
            query: [URLQueryItem(name: "root", value: root)],
            timeout: timeouts.json
        )
        let rows = try JSONSerialization.jsonObject(with: response.data) as? [[String: Any]] ?? []
        return rows.compactMap { row in
            guard row["kind"] as? String == "folder" else { return nil }
            return row["path"] as? String
        }
    }

    // MARK: uploads

    func initUpload(
        drive: String,
        filename: String,
        fileSize: Int,
        folder: String,
        chunkSize: Int
    ) async throws -> ShareResponse {
        let body: [String: Any] = [
            "filename": filename,
            "file_size": fileSize,
            "folder_path": folder,
            "chunk_size": chunkSize,
            "inbox_source": "share",
        ]
        return try await perform(
            path: "/api/drives/\(Self.encode(drive))/upload/init",
            method: "POST",
            json: body,
            timeout: timeouts.json
        )
    }

    func chunk(drive: String, uploadID: String, index: Int, data: Data) async throws -> ShareResponse {
        let boundary = "Litloft-\(UUID().uuidString)"
        var body = Data()
        func field(_ name: String, _ value: String) {
            body.append(Data("--\(boundary)\r\n".utf8))
            body.append(Data("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n".utf8))
            body.append(Data("\(value)\r\n".utf8))
        }
        field("chunk_index", String(index))
        body.append(Data("--\(boundary)\r\n".utf8))
        body.append(Data("Content-Disposition: form-data; name=\"chunk\"; filename=\"chunk\"\r\n".utf8))
        body.append(Data("Content-Type: application/octet-stream\r\n\r\n".utf8))
        body.append(data)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))
        return try await perform(
            path: "/api/drives/\(Self.encode(drive))/upload/\(uploadID)/chunk",
            method: "POST",
            body: body,
            contentType: "multipart/form-data; boundary=\(boundary)",
            timeout: timeouts.chunk
        )
    }

    func complete(drive: String, uploadID: String) async throws -> ShareResponse {
        try await perform(
            path: "/api/drives/\(Self.encode(drive))/upload/\(uploadID)/complete",
            method: "POST",
            timeout: timeouts.complete
        )
    }

    func deleteUpload(drive: String, uploadID: String) async {
        _ = try? await perform(
            path: "/api/drives/\(Self.encode(drive))/upload/\(uploadID)",
            method: "DELETE",
            timeout: timeouts.json
        )
    }

    func byPath(drive: String, path: String) async throws -> Bool {
        let response = try await perform(
            path: "/api/drives/\(Self.encode(drive))/files/by-path",
            query: [URLQueryItem(name: "path", value: path)],
            timeout: timeouts.json
        )
        return response.status == 200
    }

    // MARK: creates

    func createFile(drive: String, path: String, content: String) async throws -> ShareResponse {
        let body: [String: Any] = [
            "path": path,
            "content": content,
            "conflict_mode": "rename",
            "arrival": ["source": "share", "i18n_key": "inbox.sourceShare"],
        ]
        return try await perform(
            path: "/api/drives/\(Self.encode(drive))/files",
            method: "POST",
            json: body,
            timeout: timeouts.create
        )
    }

    func importLink(drive: String, folder: String, url: URL) async throws -> ShareResponse {
        let body: [String: Any] = [
            "url": url.absoluteString,
            "drive": drive,
            "folder_path": folder,
            "arrival": ["source": "share", "i18n_key": "inbox.sourceShare"],
        ]
        return try await perform(
            path: "/api/addons/media_import/link",
            method: "POST",
            json: body,
            timeout: timeouts.create,
            extraHeaders: ["X-Lit-Drive": Self.encode(drive)]
        )
    }

    func createClip(drive: String, url: URL, subfolder: String?, title: String?) async throws -> ShareResponse {
        var body: [String: Any] = ["url": url.absoluteString]
        if let subfolder { body["subfolder"] = subfolder }
        if let title { body["title"] = title }
        return try await perform(
            path: "/api/addons/knowledge/clips",
            method: "POST",
            json: body,
            timeout: timeouts.create,
            extraHeaders: ["X-Lit-Drive": Self.encode(drive)]
        )
    }

    // MARK: one request

    private func perform(
        path: String,
        query: [URLQueryItem] = [],
        method: String = "GET",
        json: [String: Any]? = nil,
        body: Data? = nil,
        contentType: String? = nil,
        timeout: TimeInterval,
        extraHeaders: [String: String] = [:]
    ) async throws -> ShareResponse {
        guard var components = URLComponents(url: server, resolvingAgainstBaseURL: false) else {
            throw ShareAPIError.transport(.badURL)
        }
        components.percentEncodedPath = path
        if !query.isEmpty { components.queryItems = query }
        guard let url = components.url else {
            throw ShareAPIError.transport(.badURL)
        }

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = timeout
        if let accessToken {
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        }
        if let viewer {
            request.setValue(viewer, forHTTPHeaderField: "X-Lit-Viewer")
        }
        for (name, value) in extraHeaders {
            request.setValue(value, forHTTPHeaderField: name)
        }
        if let json {
            request.httpBody = try JSONSerialization.data(withJSONObject: json)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        } else if let body {
            request.httpBody = body
            request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }

        let task = Task { try await session.data(for: request) }
        inFlight = task
        defer { inFlight = nil }

        do {
            let (data, response) = try await task.value
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if !(200...399).contains(status) {
                ShareLog.log(method: method, url: url, status: status, error: nil)
            }
            return ShareResponse(status: status, data: data)
        } catch let error as URLError {
            ShareLog.log(method: method, url: url, status: nil, error: error.code)
            throw ShareAPIError.transport(error.code)
        } catch is CancellationError {
            ShareLog.log(method: method, url: url, status: nil, error: .cancelled)
            throw ShareAPIError.transport(.cancelled)
        } catch {
            ShareLog.log(method: method, url: url, status: nil, error: .unknown)
            throw ShareAPIError.transport(.unknown)
        }
    }

    private static func encode(_ value: String) -> String {
        let unreserved = CharacterSet(
            charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
        )
        return value.addingPercentEncoding(withAllowedCharacters: unreserved) ?? value
    }
}

/// The extension's log: what was asked and how it ended, never what was shared.
enum ShareLog {
    private static let logger = Logger(
        subsystem: Bundle.main.bundleIdentifier ?? "Litloft.Share",
        category: "share"
    )

    static func log(method: String, url: URL, status: Int?, error: URLError.Code?) {
        logger.error("\(entry(method: method, url: url, status: status, error: error), privacy: .public)")
    }

    static func entry(method: String, url: URL, status: Int?, error: URLError.Code?) -> String {
        let outcome = status.map(String.init) ?? error.map { String($0.rawValue) } ?? "-"
        return "\(method) \(pathTemplate(for: url)) \(outcome)"
    }

    /// The path with every drive, id, file name and query removed.
    static func pathTemplate(for url: URL) -> String {
        let path = url.path
        let patterns: [(String, String)] = [
            ("^/api/drives/[^/]+/upload/[^/]+/chunk$", "/api/drives/{drive}/upload/{id}/chunk"),
            ("^/api/drives/[^/]+/upload/[^/]+/complete$", "/api/drives/{drive}/upload/{id}/complete"),
            ("^/api/drives/[^/]+/upload/init$", "/api/drives/{drive}/upload/init"),
            ("^/api/drives/[^/]+/upload/[^/]+$", "/api/drives/{drive}/upload/{id}"),
            ("^/api/drives/[^/]+/files/by-path$", "/api/drives/{drive}/files/by-path"),
            ("^/api/drives/[^/]+/addon-policies$", "/api/drives/{drive}/addon-policies"),
            ("^/api/drives/[^/]+/files$", "/api/drives/{drive}/files"),
            ("^/api/drives/[^/]+/folder-tree$", "/api/drives/{drive}/folder-tree"),
        ]
        for (pattern, template) in patterns where path.range(of: pattern, options: .regularExpression) != nil {
            return template
        }
        return path
    }
}
