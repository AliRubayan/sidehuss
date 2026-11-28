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
    @State private var now = Date.now
    @State private var showPaywall = false
    @State private var showAccount = false
    @State private var paywallReason = PaywallView.Reason.notes
    @FocusState private var typing: Bool

    private let router = NoteRouter()

    var body: some View {
        ScrollView {
            VStack(spacing: Space.s4) {
                header
                if AppMode.demo {
                    Text("نسخة تجربة")
                        .font(.ds(.caption)).foregroundStyle(Brand.mutedForeground)
                }
                PrayerCard(day: clock.day, now: now)

                VStack(spacing: Space.s3) {
                    TalkButton(listening: listener.state == .listening, level: listener.level, action: tapTalk)
                        .disabled(routing)
                    Text(hint).font(.ds(.body)).foregroundStyle(Brand.mutedForeground)
                        .multilineTextAlignment(.center)
                        .frame(minHeight: 22)
                        .contentTransition(.opacity)
                        .animation(.default, value: hint)
                }
                .padding(.vertical, Space.s2)

                if routing { ProgressView().tint(Brand.foreground) }
                if let problem { Text(problem).font(.ds(.label)).foregroundStyle(Brand.destructive) }

                if !drafts.isEmpty { draftSection }

                TodaySummary(entries: today)

                ForEach(today) { e in
                    ItemCard(item: e.item, onRemove: { context.delete(e) },
                             onToggleDone: e.kind == .task ? { e.done.toggle() } : nil, done: e.done)
                }
                if today.isEmpty && drafts.isEmpty && !routing {
                    Text("قل وش سويت اليوم: أكلت، تمرّنت، صرفت، أو شي لازم تسويه.")
                        .font(.ds(.label)).foregroundStyle(Brand.mutedForeground)
                        .multilineTextAlignment(.center).padding(.top, Space.s2)
                }
            }
            .padding(.horizontal, Space.s4).padding(.bottom, Space.s6)
            .animation(.snappy(duration: 0.25), value: drafts.map(\.id))
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Brand.background.ignoresSafeArea())
        .safeAreaInset(edge: .bottom) { TypeBar(text: $typed, focused: $typing, onSend: sendTyped) }
        .sheet(isPresented: $showPaywall) { PaywallView(reason: paywallReason).presentationCornerRadius(Radius.sheet) }
        .sheet(isPresented: $showAccount) { AccountSheet().presentationCornerRadius(Radius.sheet) }
        .onAppear { clock.locate() }
        .task { await tickEveryHalfMinute() }
        .task(id: reminderKey) { await planReminders() }
        .onChange(of: phase) { _, p in if p == .active { refreshClock(); Task { await planReminders() } } }
    }

    private var header: some View {
        HStack(spacing: Space.s2) {
            Logo().frame(width: 28, height: 28)
            Text("دبّر").font(.ds(.title)).foregroundStyle(Brand.foreground)
            Spacer()
            Button { showAccount = true } label: {
                Image(systemName: "person.crop.circle").font(.title2).foregroundStyle(Brand.mutedForeground)
                    .frame(width: ControlHeight.regular, height: ControlHeight.regular)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("حسابي")
        }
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
        VStack(spacing: Space.s2) {
            ForEach(drafts) { item in
                ItemCard(item: item, draft: true, locked: item.kind == .expense && !store.isPaid,
                         onKind: { k in replace(item, with: item.converted(to: k)) },
                         onRemove: { drafts.removeAll { $0.id == item.id } })
                    .transition(.opacity.combined(with: .move(edge: .top)))
            }
            Button("تمّ", action: save)
                .buttonStyle(.ds(.primary, size: .lg, fullWidth: true))
                .sensoryFeedback(.success, trigger: drafts.isEmpty)
        }
    }

    // MARK: actions

    /// Changes when something is logged, ticked or removed, so the reminders are planned again.
    private var reminderKey: String { "\(entries.count)-\(entries.filter(\.done).count)-\(store.isPaid)" }

    private func planReminders() async {
        await ReminderScheduler.refresh(entries: entries, prayers: clock.prayerTimes(), isPro: store.isPaid)
    }

    private func tapTalk() { Task { await talk() } }

    private func sendTyped() { send(typed) }

    private func refreshClock() {
        now = .now
        clock.refresh(now: now)
    }

    private func tickEveryHalfMinute() async {
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(30))
            refreshClock()
        }
    }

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
        // the server is the judge; this only saves a trip when we already know the notes are used up
        if let q = store.quota, q.usedUp, q.tier == store.tier, (q.resets ?? .distantFuture) > .now {
            heard = text; usedUp(q); return
        }
        typed = ""
        heard = text
        routing = true
        problem = nil
        Task { await route(text) }
    }

    private func route(_ text: String) async {
        defer { routing = false }
        do {
            let items: [RoutedItem]
            if AppMode.demo {
                // real AI on the server when it answers; simple on-phone rules when it doesn't
                if let real = try? await router.route(text, token: session.token, receipt: store.receipt) {
                    items = real.items; if let q = real.quota { store.update(q) }
                }
                else { items = LocalRouter.route(text); problem = "السيرفر ما رد، رتّبتها بطريقة بسيطة" }
            } else {
                let res = try await router.route(text, token: session.token, receipt: store.receipt)
                items = res.items
                if let q = res.quota { store.update(q) }
            }
            if items.isEmpty { problem = "ما فهمتها، جرّب تقولها بطريقة ثانية" }
            drafts.append(contentsOf: items)
        } catch NoteRouter.Failure.usedUp(let q, let msg) {
            store.update(q)
            problem = q.offer == .plans || q.offer == .upgradeToPro ? nil : msg
            usedUp(q)
        } catch NoteRouter.Failure.signedOut {
            session.signOut()
        } catch {
            problem = error.localizedDescription
        }
    }

    /// Free: show both plans. Plus: offer Pro (Apple charges only the difference). Pro: say when the notes come back.
    private func usedUp(_ q: Quota) {
        switch q.offer {
        case .plans: paywallReason = .notes; showPaywall = true
        case .upgradeToPro: paywallReason = .upgrade; showPaywall = true
        case .waitUntil(let d):
            problem = d.map { "خلصت ملاحظاتك لهالشهر، وترجع يوم \($0.formatted(.dateTime.day().month(.wide).locale(Locale(identifier: "ar_SA"))))" }
                ?? "خلصت ملاحظاتك لهالشهر"
        }
    }

    private func replace(_ old: RoutedItem, with new: RoutedItem) {
        if let i = drafts.firstIndex(where: { $0.id == old.id }) { drafts[i] = new }
    }

    /// Money comes with Plus and Pro: on Free, money cards stay until you subscribe or remove them.
    private func save() {
        let keep: [RoutedItem] = store.isPaid ? drafts : drafts.filter { $0.kind != .expense }
        let locked: [RoutedItem] = store.isPaid ? [] : drafts.filter { $0.kind == .expense }
        for item in keep { context.insert(Entry(from: item)) }
        if !keep.isEmpty { Task { await ReminderScheduler.askOnce(); await planReminders() } }
        drafts = locked
        if locked.isEmpty { heard = "" } else { paywallReason = .money; showPaywall = true }
    }
}
