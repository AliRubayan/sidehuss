import CoreLocation
import Foundation
import Observation
import DabbirCore

/// Today's prayer times for where you are. Asks for location once ("while using"), remembers the last
/// place, and uses Riyadh until it knows. The location never leaves the phone.
@MainActor
@Observable
final class PrayerClock: NSObject, CLLocationManagerDelegate {
    private(set) var day: PrayerDay
    private let manager = CLLocationManager()
    private var coord: (lat: Double, lng: Double)

    override init() {
        let d = UserDefaults.standard
        let c = d.object(forKey: "dabbir.lat") != nil ? (lat: d.double(forKey: "dabbir.lat"), lng: d.double(forKey: "dabbir.lng")) : (lat: 24.7136, lng: 46.6753)
        coord = c
        day = PrayerCalculator.day(for: Date(), latitude: c.lat, longitude: c.lng, timeZone: .current)
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyKilometer
    }

    func locate() {
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways: manager.requestLocation()
        default: break
        }
    }

    /// The five prayer times (no sunrise) for today and tomorrow, for keeping reminders out of prayers.
    func prayerTimes(from now: Date = .now) -> [Date] {
        (0..<2).flatMap { offset -> [Date] in
            let date = Calendar.current.date(byAdding: .day, value: offset, to: now) ?? now
            let d = PrayerCalculator.day(for: date, latitude: coord.lat, longitude: coord.lng, timeZone: .current)
            return Prayer.allCases.filter { $0 != .sunrise }.map(d.time)
        }
    }

    func refresh(now: Date = Date()) {
        day = PrayerCalculator.day(for: now, latitude: coord.lat, longitude: coord.lng, timeZone: .current)
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let ok = [.authorizedWhenInUse, .authorizedAlways].contains(manager.authorizationStatus)
        if ok { manager.requestLocation() }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let c = locations.last?.coordinate else { return }
        Task { @MainActor in
            self.coord = (c.latitude, c.longitude)
            UserDefaults.standard.set(c.latitude, forKey: "dabbir.lat")
            UserDefaults.standard.set(c.longitude, forKey: "dabbir.lng")
            self.refresh()
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
