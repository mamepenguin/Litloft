import Foundation
import Testing

@testable import Litloft

private enum BoxFiles {
    static let repository = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()
        .deletingLastPathComponent()
        .deletingLastPathComponent()

    static func json(_ path: String) throws -> [String: Any] {
        let data = try Data(contentsOf: repository.appendingPathComponent(path))
        return try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    static func samples(_ section: String) throws -> [[String: Any]] {
        let contract = try json("frontend/src/lib/__tests__/fixtures/shell-contract.json")
        guard let group = contract[section] as? [String: [String: Any]] else { return [] }
        return Array(group.values)
    }

    static func webPlayerMessages(_ locale: String) throws -> [String: Any] {
        let messages = try json("frontend/src/messages-core/\(locale).json")
        return try #require(messages["player"] as? [String: Any])
    }
}

struct MiniPlayerShellContractTests {
    @MainActor
    @Test("SPEC-IOS-003 §4: the shell announces contract version 5")
    func versionIsFive() {
        #expect(ShellBridge.contractVersion == 5)
    }

    @Test("SPEC-IOS-003 §4: the shared sample carries the box and the two messages the app sends")
    func sampleCarriesTheBox() throws {
        let contract = try BoxFiles.json("frontend/src/lib/__tests__/fixtures/shell-contract.json")
        #expect(contract["version"] as? Int == 5)

        let samples = try BoxFiles.samples("commands") + BoxFiles.samples("reports")
        let boxes = samples.filter { $0["type"] as? String == "media.box" }
        let drawn = try #require(boxes.first { $0["box"] is [String: Any] }, "no media.box carrying a box")
        let cleared = try #require(boxes.first { $0["box"] is NSNull }, "no media.box carrying null")
        #expect(boxes.filter { $0["box"] is [String: Any] }.count == 1)

        #expect(drawn["loadId"] is String)
        #expect(drawn["hidden"] as? Bool == false)
        let box = try #require(drawn["box"] as? [String: Any])
        for side in ["width", "height", "right", "bottom"] {
            #expect(box[side] as? Double != nil, "the box has no \(side)")
        }

        #expect(cleared["loadId"] is String)
        #expect(cleared["hidden"] as? Bool == false)

        for type in ["box.tap", "box.close"] {
            let sample = try #require(samples.first { $0["type"] as? String == type }, "no sample of \(type)")
            #expect(sample["loadId"] is String)
        }
    }

    @Test("SPEC-IOS-003 §8: the box's strings are in en and ja, in the web box's wording")
    func stringsAreLocalized() throws {
        let catalogue = try BoxFiles.json("ios/Litloft/Localizable.xcstrings")
        let entries = try #require(catalogue["strings"] as? [String: Any], "no strings in the catalogue")

        for locale in ["en", "ja"] {
            let web = try BoxFiles.webPlayerMessages(locale)
            for key in ["miniPlayerClose", "miniPlayerRestore", "play", "pause"] {
                let entry = try #require(entries[key] as? [String: Any], "\(key) is not in the catalogue")
                let localizations = try #require(entry["localizations"] as? [String: Any], "\(key) has no locales")
                let unit = try #require(
                    (localizations[locale] as? [String: Any])?["stringUnit"] as? [String: Any],
                    "\(key) has no \(locale)"
                )
                let value = try #require(unit["value"] as? String)
                let wording = try #require(web[key] as? String, "the web box has no \(key) in \(locale)")

                #expect(value == wording, "\(locale) \(key) reads \"\(value)\"")
            }
        }
    }
}
