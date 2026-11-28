// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "DabbirCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "DabbirCore", targets: ["DabbirCore"])],
    targets: [
        .target(name: "DabbirCore"),
        .testTarget(name: "DabbirCoreTests", dependencies: ["DabbirCore"]),
    ]
)
