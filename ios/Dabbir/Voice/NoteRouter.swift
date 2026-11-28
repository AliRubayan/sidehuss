import Foundation
import DabbirCore

/// Sends the text of a note (never audio) to the Dabbir server, which holds the AI key.
struct NoteRouter {
    enum Failure: LocalizedError {
        case offline, limit, signedOut, server(String)
        var errorDescription: String? {
            switch self {
            case .offline: return "ما فيه نت. جرّب بعد شوي"
            case .limit: return "وصلت حد اليوم"
            case .signedOut: return "سجّل دخولك مرة ثانية"
            case .server(let m): return m
            }
        }
    }

    var base: URL = API.base

    func route(_ text: String, token: String?, now: Date = Date()) async throws -> [RoutedItem] {
        guard token != nil || AppMode.demo else { throw Failure.signedOut }
        var req = URLRequest(url: base.appending(path: "note"))
        req.httpMethod = "POST"
        req.timeoutInterval = 20
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "authorization") }
        if AppMode.demo { req.setValue(DemoInstall.id, forHTTPHeaderField: "x-dabbir-demo") }
        let day = DateFormatter()
        day.calendar = Calendar(identifier: .gregorian)
        day.locale = Locale(identifier: "en_US_POSIX")
        day.dateFormat = "yyyy-MM-dd"
        let weekday = DateFormatter()
        weekday.locale = Locale(identifier: "en_US_POSIX")
        weekday.dateFormat = "EEEE"
        req.httpBody = try JSONEncoder().encode(["text": text, "today": day.string(from: now), "weekday": weekday.string(from: now)])

        let data: Data, response: URLResponse
        do { (data, response) = try await URLSession.shared.data(for: req) } catch { throw Failure.offline }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 429 { throw Failure.limit }
        if status == 401 { throw Failure.signedOut }
        guard status == 200 else {
            let msg = (try? JSONDecoder().decode([String: String].self, from: data))?["error"]
            throw Failure.server(msg ?? "صار خطأ، جرّب مرة ثانية")
        }
        return try JSONDecoder().decode(NoteResponse.self, from: data).items
    }
}

/// Test builds only: a random id per install for the server's test caps.
enum DemoInstall {
    static var id: String {
        let key = "dabbir.demo.install"
        if let v = UserDefaults.standard.string(forKey: key) { return v }
        let v = UUID().uuidString
        UserDefaults.standard.set(v, forKey: key)
        return v
    }
}
