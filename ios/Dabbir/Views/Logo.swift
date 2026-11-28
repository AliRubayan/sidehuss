import SwiftUI

/// The Dabbir mark: a clock ring with the sun on it.
struct Logo: View {
    var body: some View {
        Image("Logo").resizable().interpolation(.high).aspectRatio(1, contentMode: .fit)
            .accessibilityHidden(true)
    }
}

#Preview {
    Logo().frame(width: 112, height: 112).padding().background(Brand.background)
}
