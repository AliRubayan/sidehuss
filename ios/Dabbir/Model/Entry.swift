import Foundation
import SwiftData
import DabbirCore

/// One thing you logged. A single flexible model keeps the app simple; `kind` says which fields matter.
/// Every property has a default so the store can sync through iCloud (CloudKit) later without a migration.
@Model
final class Entry {
    var kindRaw: String = EntryKind.task.rawValue
    var createdAt: Date = Date()
    var said: String = ""
    // expense
    var amount: Double?
    var label: String?
    var categoryRaw: String?
    // food
    var kcal: Int?
    var protein: Int?
    var isEstimate: Bool = true
    // gym
    var exercise: String?
    var sets: Int?
    var reps: Int?
    var kg: Double?
    // task
    var title: String?
    var dueDay: String?
    var dueTime: String?
    var done: Bool = false

    var kind: EntryKind { EntryKind(rawValue: kindRaw) ?? .task }

    init(from item: RoutedItem, at date: Date = Date()) {
        kindRaw = item.kind.rawValue
        createdAt = date
        said = item.said ?? ""
        amount = item.amount
        label = item.what
        categoryRaw = item.cat?.rawValue
        kcal = item.kcal
        protein = item.protein
        isEstimate = item.est ?? true
        exercise = item.exercise
        sets = item.sets
        reps = item.reps
        kg = item.kg
        title = item.title
        dueDay = item.due
        dueTime = item.time
    }

    /// Back to the shape the card views use.
    var item: RoutedItem {
        RoutedItem(kind: kind, said: said, amount: amount, what: label, cat: categoryRaw.flatMap(ExpenseCategory.init(rawValue:)),
                   kcal: kcal, protein: protein, est: isEstimate, exercise: exercise, sets: sets, reps: reps, kg: kg,
                   title: title, due: dueDay, time: dueTime)
    }
}
