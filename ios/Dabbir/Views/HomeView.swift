import Combine
import SwiftData
import SwiftUI
import DabbirCore

/// The whole app on one screen: prayer times on top, the talk button in the middle, today below.
struct HomeView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.scenePhase) private var phase
    @Environment(Store.self) private var store
    @Environment(Session.self) private var session
    @Query(sort: \Entry.createdAt, order: .reverse) private var entries: [Entry]

    @State private var listener = SpeechListener()
    @State private var clock = PrayerClock()
    @State private var drafts: [RoutedItem] = []
    @State private var heard = ""
    @State private var typed = ""
    @State private var routing = false
    @State private var problem: String?
    @State private var now = Date()
    @State private var showPaywall = false
    @State private var showAccount = false
    @State private var paywallReason = PaywallView.Reason.notes
    @FocusState private var typing: Bool

    private let router = NoteRouter()
    private let tick = Timer.publish(every: 30, on: .main, in: .common).autoconnect()

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                HStack {
                    Text("دبّر").font(.readex(22, .bold)).foregroundStyle(Brand.ink)
                    Spacer()
                    Button { showAccount = true } label: {
                        Image(systemName: "person.crop.circle").font(.system(size: 24)).foregroundStyle(Brand.soft).frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("حسابي")
                }
                if AppMode.demo {
                    Text("نسخة تجربة")
                        .font(.readex(13)).foregroundStyle(Brand.soft).multilineTextAlignment(.center)
                }
                PrayerCard(day: clock.day, now: now)

                VStack(spacing: 10) {
                    TalkButton(listening: listener.state == .listening, level: listener.level) { Task { await talk() } }
                        .disabled(routing)
                    Text(hint).font(.readex(17)).foregroundStyle(Brand.soft)
                        .multilineTextAlignment(.center)
                        .frame(minHeight: 22)
                        .animation(.default, value: hint)
                }
                .padding(.vertical, 6)

                if routing { ProgressView().tint(Brand.saffron) }
                if let problem { Text(problem).font(.readex(13)).foregroundStyle(Brand.error) }

                if !drafts.isEmpty { draftSection }

                TodaySummary(entries: today)

                ForEach(today) { e in
                    ItemCard(item: e.item, onRemove: { context.delete(e) },
                             onToggleDone: e.kind == .task ? { e.done.toggle() } : nil, done: e.done)
                }
                if today.isEmpty && drafts.isEmpty && !routing {
                    Text("قل وش سويت اليوم: أكلت، تمرّنت، صرفت، أو شي لازم تسويه.")
                        .font(.readex(13)).foregroundStyle(Brand.soft).multilineTextAlignment(.center).padding(.top, 8)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Brand.background.ignoresSafeArea())
        .safeAreaInset(edge: .bottom) { typeBar }
        .sheet(isPresented: $showPaywall) { PaywallView(reason: paywallReason).presentationCornerRadius(Brand.sheetRadius) }
        .sheet(isPresented: $showAccount) { AccountSheet().presentationCornerRadius(Brand.sheetRadius) }
        .onAppear { clock.locate() }
        .onReceive(tick) { now = $0; clock.refresh(now: $0) }
        .onChange(of: phase) { _, p in if p == .active { now = Date(); clock.refresh() } }
    }

    private var today: [Entry] { entries.filter { Calendar.current.isDateInToday($0.createdAt) } }

    private var hint: String {
        switch listener.state {
        case .listening: return listener.text.isEmpty ? "أسمعك…" : listener.text
        case .denied: return "اسمح للمايك والإملاء من الإعدادات، أو اكتب تحت"
        case .unavailable: return "جوالك ما يدعم الإملاء العربي بدون نت. اكتب تحت"
        case .idle: return routing ? "أرتّبها لك…" : (heard.isEmpty ? "اضغط وتكلّم" : "«\(heard)»")
        }
    }

    private var draftSection: some View {
        VStack(spacing: 10) {
            ForEach(drafts) { item in
                ItemCard(item: item, draft: true, locked: item.kind == .expense && !store.isPro,
                         onKind: { k in replace(item, with: item.converted(to: k)) },
                         onRemove: { drafts.removeAll { $0.id == item.id } })
            }
            Button(action: save) {
                Text("تمّ").font(.readex(17, .bold)).foregroundStyle(Brand.night)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .background(Brand.saffron, in: Capsule())
            }
            .buttonStyle(.plain)
            .sensoryFeedback(.success, trigger: drafts.isEmpty)
        }
    }

    private var typeBar: some View {
        HStack(spacing: 8) {
            TextField("أو اكتب هنا…", text: $typed)
                .font(.readex(17))
                .focused($typing)
                .submitLabel(.send)
                .onSubmit { send(typed) }
                .padding(.horizontal, 14).frame(minHeight: 44)
                .background(Brand.card, in: Capsule())
            if !typed.isEmpty {
                Button { send(typed) } label: {
                    Image(systemName: "arrow.up").font(.system(size: 17, weight: .bold)).foregroundStyle(Brand.night)
                        .frame(width: 44, height: 44).background(Brand.saffron, in: Circle())
                }
                .accessibilityLabel("أرسل")
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 8)
        .background(Brand.background.opacity(0.96))
    }

    // MARK: actions

    private func talk() async {
        problem = nil
        if listener.state == .listening {
            let text = await listener.stop()
            send(text)
        } else {
            typing = false
            await listener.start()
        }
    }

    private func send(_ raw: String) {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        guard store.isPro || FreeQuota.leftToday > 0 else { heard = text; paywallReason = .notes; showPaywall = true; return }
        typed = ""
        heard = text
        routing = true
        problem = nil
        Task {
            defer { routing = false }
            do {
                let items: [RoutedItem]
                if AppMode.demo {
                    // real AI on the server when it answers; simple on-phone rules when it doesn't
                    if let real = try? await router.route(text, token: session.token) { items = real }
                    else { items = LocalRouter.route(text); problem = "السيرفر ما رد، رتّبتها بطريقة بسيطة" }
                } else {
                    items = try await router.route(text, token: session.token)
                }
                if !store.isPro { FreeQuota.use() }
                if items.isEmpty { problem = "ما فهمتها، جرّب تقولها بطريقة ثانية" }
                drafts.append(contentsOf: items)
            } catch NoteRouter.Failure.signedOut {
                session.signOut()
            } catch {
                problem = error.localizedDescription
            }
        }
    }

    private func replace(_ old: RoutedItem, with new: RoutedItem) {
        if let i = drafts.firstIndex(where: { $0.id == old.id }) { drafts[i] = new }
    }

    /// Money is Pro only: on the free plan, money cards stay until you subscribe or remove them.
    private func save() {
        let keep: [RoutedItem] = store.isPro ? drafts : drafts.filter { $0.kind != .expense }
        let locked: [RoutedItem] = store.isPro ? [] : drafts.filter { $0.kind == .expense }
        for item in keep { context.insert(Entry(from: item)) }
        drafts = locked
        if locked.isEmpty { heard = "" } else { paywallReason = .money; showPaywall = true }
    }
}

/// Today's totals in one row; only the kinds you used show up.
struct TodaySummary: View {
    let entries: [Entry]

    struct Cell: Identifiable {
        let value: String
        let unit: String
        var id: String { unit }
    }

    var body: some View {
        let kcal = entries.filter { $0.kind == .food }.compactMap(\.kcal).reduce(0, +)
        let spent = entries.filter { $0.kind == .expense }.compactMap(\.amount).reduce(0, +)
        let sets = entries.filter { $0.kind == .gym }.map { $0.sets ?? 1 }.reduce(0, +)
        let open = entries.filter { $0.kind == .task && !$0.done }.count
        let all: [Cell?] = [
            kcal > 0 ? Cell(value: "\(kcal)", unit: "سعرة") : nil,
            spent > 0 ? Cell(value: Money.format(spent), unit: "ريال") : nil,
            sets > 0 ? Cell(value: "\(sets)", unit: "جولة") : nil,
            open > 0 ? Cell(value: "\(open)", unit: "مهام باقية") : nil,
        ]
        let cells = all.compactMap { $0 }
        if !cells.isEmpty {
            HStack(spacing: 8) {
                ForEach(cells) { c in
                    VStack(spacing: 0) {
                        Text(c.value).font(.readex(22, .bold)).monospacedDigit().foregroundStyle(Brand.ink)
                        Text(c.unit).font(.readex(13)).foregroundStyle(Brand.soft)
                    }
                    .frame(maxWidth: .infinity).padding(.vertical, 10)
                    .background(Brand.card, in: RoundedRectangle(cornerRadius: Brand.cardRadius, style: .continuous))
                }
            }
            .padding(.top, 4)
        }
    }
}
