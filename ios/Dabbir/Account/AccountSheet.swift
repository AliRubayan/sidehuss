import SwiftUI

/// Account settings: plan, restore, sign out and delete account.
struct AccountSheet: View {
    @Environment(Session.self) private var session
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var confirmDelete = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    LabeledContent("الاشتراك", value: plan)
                    Button("استرجع اشتراكي", action: restore)
                }
                .listRowBackground(Brand.card)
                Section {
                    Button("سجّل خروج", action: signOut)
                    Button("اسحب موافقتي واحذف حسابي", role: .destructive) { confirmDelete = true }
                }
                .listRowBackground(Brand.card)
                if let m = session.message {
                    Text(m).foregroundStyle(Brand.destructive).listRowBackground(Color.clear)
                }
            }
            .scrollContentBackground(.hidden)
            .background(Brand.background)
            .font(.ds(.body))
            .foregroundStyle(Brand.foreground)
            .tint(Brand.foreground)
            .navigationTitle("حسابي")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("تمّ") { dismiss() } } }
            .confirmationDialog("نحذف حسابك؟ سجلاتك على جوالك تبقى، وحسابك يروح من السيرفر.", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("احذف", role: .destructive, action: deleteAccount)
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }

    private var plan: String {
        let name = switch store.tier { case .pro: "برو"; case .plus: "بلس"; case .free: "مجاني" }
        guard let q = store.quota, q.tier == store.tier else { return name }
        return "\(name) (\(q.left.formatted()) ملاحظة باقية)"
    }

    private func restore() { Task { await store.restore() } }

    private func signOut() {
        session.signOut()
        dismiss()
    }

    private func deleteAccount() {
        Task { if await session.deleteAccount() { dismiss() } }
    }
}

#Preview {
    AccountSheet()
        .environment(Session())
        .environment(Store())
        .preferredColorScheme(.dark)
}
