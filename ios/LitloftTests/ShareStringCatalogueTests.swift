import Foundation
import Testing

private let catalogue = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent()
    .deletingLastPathComponent()
    .appendingPathComponent("LitloftShare/Localizable.xcstrings")

private func entry(for key: String) throws -> (ja: String?, en: String?) {
    let data = try Data(contentsOf: catalogue)
    let root = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    let strings = try #require(root["strings"] as? [String: Any])
    let entry = try #require(strings[key] as? [String: Any], "\(key) is not in the catalogue")
    let localizations = entry["localizations"] as? [String: [String: Any]] ?? [:]
    func value(_ language: String) -> String? {
        (localizations[language]?["stringUnit"] as? [String: Any])?["value"] as? String
    }
    return (value("ja"), value("en"))
}

struct ShareStringCatalogueTests {
    @Test("SPEC-IOS-005 I8: every new sheet string exists in ja and en", arguments: [
        ("share.video", "動画", "Video"),
        ("share.videoUnavailable", "この動画は取り込めませんでした", "This video could not be imported"),
        ("share.saveAsClip", "Web クリップとして保存", "Save as web clip")
    ])
    func newStrings(key: String, ja: String, en: String) throws {
        let translations = try entry(for: key)

        #expect(translations.ja == ja)
        #expect(translations.en == en)
    }
}
