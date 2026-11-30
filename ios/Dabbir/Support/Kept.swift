import Foundation

/// A second copy of what the person logged, in the app's own files.
///
/// The screens keep their data in the web view's storage, as the approved prototype does. That storage is kept
/// under WebKit's rules, not the app's: it reaches the disk a moment after the page saves, and the app is not
/// asked before it is emptied. So the page hands every save to the phone (`app/keep.js`, which the web view runs
/// before the page's first line), and when the app opens the later of the two copies wins. Wiping the data,
/// signing out and deleting the account remove this copy too.
///
/// The files are in Application Support, so they are part of the phone's own backup, and they are encrypted on the
/// device like the rest of the app's files. Nothing here leaves the phone.
enum Kept {
    /// What is kept: the person's document, the consent they gave, and the count of their notes.
    static let keys = ["dabbir.v1", "dabbir.proto.consent", "dabbir.plan.v1"]

    private static let queue = DispatchQueue(label: "com.dabbir.kept", qos: .userInitiated) // one write at a time, in the order asked
    private static let folder: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("Kept", isDirectory: true)
    }()

    private static func file(_ key: String) -> URL { folder.appendingPathComponent(key + ".json") }

    /// A save the page made at `at` (milliseconds, the page's clock). `text` nil: the page removed the key.
    static func keep(key: String, at: Double, text: String?) {
        guard keys.contains(key) else { return }
        queue.async {
            let url = file(key)
            guard let text else { try? FileManager.default.removeItem(at: url); return }
            let copy: [String: Any] = ["at": at, "text": text]
            guard let data = try? JSONSerialization.data(withJSONObject: copy) else { return }
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            // whole or not at all: a write that is cut short leaves the copy from before
            try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }
    }

    /// What the web view runs before the page's first line: `window.__KEPT = { key: { at, text } or null }`, then
    /// the page's side of this (`Web/keep.js`). Empty if the screens were built without it.
    static var script: String {
        guard let web = Bundle.main.resourceURL?.appendingPathComponent("Web/keep.js"),
              let js = try? String(contentsOf: web, encoding: .utf8) else { return "" }
        var all: [String: Any] = [:]
        queue.sync { // after any write still on its way
            for key in keys {
                if let data = try? Data(contentsOf: file(key)), let copy = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                   copy["at"] is NSNumber, copy["text"] is String {
                    all[key] = copy
                } else {
                    all[key] = NSNull()
                }
            }
        }
        guard let json = try? JSONSerialization.data(withJSONObject: all), let text = String(data: json, encoding: .utf8) else { return "" }
        return "window.__KEPT = \(text);\n\(js)"
    }
}
