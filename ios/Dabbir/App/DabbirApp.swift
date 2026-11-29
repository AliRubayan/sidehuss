import SwiftUI

@main
struct DabbirApp: App {
    var body: some Scene {
        WindowGroup {
            // The approved screens are the app: consent, sign-in, the tabs and the plans are all drawn by them
            // (WebAppView). Arabic and right-to-left come from the screens themselves.
            WebAppView()
                .ignoresSafeArea()
                .background(Color(uiColor: WebBridge.background).ignoresSafeArea())
                .preferredColorScheme(.dark)
        }
    }
}
