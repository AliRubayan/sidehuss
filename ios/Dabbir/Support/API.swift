import Foundation

enum API {
    static let base: URL = {
        let s = Bundle.main.object(forInfoDictionaryKey: "DabbirAPIBase") as? String ?? ""
        return URL(string: s) ?? URL(string: "https://routine-87v.pages.dev/api")!
    }()
}
