import Foundation
import Testing

private let catalogue = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent()
    .deletingLastPathComponent()
    .appendingPathComponent("LitloftShare/Localizable.xcstrings")

private func translations() throws -> [(ja: String?, en: String?)] {
    let data = try Data(contentsOf: catalogue)
    let root = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    let strings = try #require(root["strings"] as? [String: [String: Any]])
    return strings.values.map { entry in
        let localizations = entry["localizations"] as? [String: [String: Any]] ?? [:]
        func value(_ language: String) -> String? {
            (localizations[language]?["stringUnit"] as? [String: Any])?["value"] as? String
        }
        return (value("ja"), value("en"))
    }
}

struct ShareStringCatalogueTests {
    @Test("SPEC-IOS-005 I8: every new sheet string exists in ja and en", arguments: [
        ("動画", "Video"),
        ("この動画は取り込めませんでした", "This video could not be imported"),
        ("Web クリップとして保存", "Save as web clip")
    ])
    func newStrings(ja: String, en: String) throws {
        #expect(try translations().contains { $0.ja == ja && $0.en == en })
    }
}
