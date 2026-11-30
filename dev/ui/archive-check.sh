#!/bin/sh
# What the iPhone archive must be before Apple's signature goes on it.
#   sh dev/ui/archive-check.sh <path to Dabbir.xcarchive>
# ios.yml runs it on every pull request, and testflight.yml runs it again on the very archive it is about to send.
#
# The archive is signed "to run locally" (CODE_SIGN_IDENTITY=-), which needs no Apple account and writes the app's
# entitlements into it. The export for TestFlight signs for Apple with the entitlements it finds written there,
# so one that is missing here would be missing on people's phones.
ARCHIVE="$1"
APP="$ARCHIVE/Products/Applications/Dabbir.app"
[ -d "$APP" ] || { echo "the archive has no app in it"; find "$ARCHIVE" -maxdepth 3 | head -20; exit 1; }
P() { /usr/libexec/PlistBuddy -c "Print :$1" "$APP/Info.plist"; }
must() { [ "$2" = "$3" ] || { echo "the iPhone archive: $1 is '$2', not '$3'"; exit 1; }; }
must "the processor it is built for" "$(lipo -archs "$APP/Dabbir")" arm64
must "test mode (DabbirDemo)" "$(P DabbirDemo)" NO
must "the app's id" "$(P CFBundleIdentifier)" com.dabbir.app
must "the oldest iOS it opens on" "$(P MinimumOSVersion)" 18.0
must "the answer to Apple's encryption question" "$(P ITSAppUsesNonExemptEncryption)" false
# Apple has refused uploads made with an Xcode older than 26 since 28 April 2026 (dev/ui/xcode.sh picks it)
[ "$(P DTXcode)" -ge 2600 ] || { echo "the iPhone archive was made with Xcode $(P DTXcode): Apple accepts 26 or later"; exit 1; }
# what an upload is refused without: the icon, the privacy file, and the screens themselves
plutil -p "$APP/Info.plist" | grep -q '"CFBundleIconName" => "AppIcon"' || { echo "the iPhone archive names no app icon"; plutil -p "$APP/Info.plist" | grep -i icon; exit 1; }
for f in Assets.car PrivacyInfo.xcprivacy Web/index.html Web/api.js Web/lib/pdf.worker.min.js; do
  [ -s "$APP/$f" ] || { echo "the iPhone archive has no $f"; ls "$APP"; exit 1; }
done
# the page inside it is the one that reaches nothing outside the app (app/build.py, section 24)
grep -q 'http-equiv="Content-Security-Policy"' "$APP/Web/index.html" || { echo "the page in the iPhone archive has lost its own rule"; exit 1; }
# the hooks the simulator checks use are not compiled in
if strings -a "$APP/Dabbir" | grep -E "dabbirRemindStandIn|dabbirHealthStandIn|dabbirWidgetGallery|name: 'error'|barLeftOut|BarLeftOut|dabbirNow"; then echo "test hooks are in the iPhone archive"; exit 1; fi
# what the signature carries: Sign in with Apple and the link to Health have to be written in it
ENT=$(codesign -d --entitlements - --xml "$APP" 2>/dev/null)
[ -n "$ENT" ] || ENT=$(codesign -d --entitlements :- "$APP" 2>/dev/null)
HAS=$(printf '%s' "$ENT" | grep -o '<key>[^<]*</key>' | sed 's/<[^>]*>//g' | sort | tr '\n' ' ')
case " $HAS" in
  *" com.apple.developer.applesignin "*) ;;
  *) echo "the iPhone archive's signature does not carry Sign in with Apple (it carries: ${HAS:-nothing}), so the app Apple gets would not have it"; codesign -dvv "$APP" 2>&1 | head -12; exit 1 ;;
esac
case " $HAS" in
  *" com.apple.developer.healthkit "*) ;;
  *) echo "the iPhone archive's signature does not carry the link to Health (it carries: ${HAS:-nothing}), so the app Apple gets could not read from it"; exit 1 ;;
esac
# the app asks to read from Health, so it must say why in the phone's own sheet: Apple refuses an upload that asks and does not say.
# It only reads, so it must not carry the line for writing (a line for a thing the app never does is a question at review).
[ -n "$(P NSHealthShareUsageDescription 2>/dev/null)" ] || { echo "the iPhone archive asks for Health and does not say why (NSHealthShareUsageDescription)"; exit 1; }
if P NSHealthUpdateUsageDescription >/dev/null 2>&1; then echo "the iPhone archive says why it writes to Health, and the app never writes there"; exit 1; fi
# the widgets ride inside the app: built for the same processor, the same system and the same version (Apple compares
# them at upload), with the app's font, and both they and the app are signed into the one folder they share. Without
# that group in both signatures the widgets could not read the file the app writes for them.
WEX="$APP/PlugIns/DabbirWidgets.appex"
[ -d "$WEX" ] || { echo "the iPhone archive has no widgets in it (PlugIns/DabbirWidgets.appex)"; ls "$APP/PlugIns" 2>&1; exit 1; }
W() { /usr/libexec/PlistBuddy -c "Print :$1" "$WEX/Info.plist"; }
must "the processor the widgets are built for" "$(lipo -archs "$WEX/DabbirWidgets")" arm64
must "the widgets' id" "$(W CFBundleIdentifier)" com.dabbir.app.widgets
must "the kind of extension the widgets are" "$(W NSExtension:NSExtensionPointIdentifier)" com.apple.widgetkit-extension
must "the widgets' version" "$(W CFBundleShortVersionString) ($(W CFBundleVersion))" "$(P CFBundleShortVersionString) ($(P CFBundleVersion))"
must "the oldest iOS the widgets open on" "$(W MinimumOSVersion)" "$(P MinimumOSVersion)"
for f in ReadexPro-Regular.ttf ReadexPro-SemiBold.ttf ReadexPro-Bold.ttf; do
  [ -s "$WEX/$f" ] || { echo "the widgets in the iPhone archive have no $f, so they would be drawn in the phone's font"; ls "$WEX"; exit 1; }
done
if strings -a "$WEX/DabbirWidgets" | grep -E "dabbirWidgetGallery|widgetFile"; then echo "test hooks are in the widgets of the iPhone archive"; exit 1; fi
group() {   # $1: a signed bundle. The folder its signature says it shares
  G=$(codesign -d --entitlements - --xml "$1" 2>/dev/null)
  [ -n "$G" ] || G=$(codesign -d --entitlements :- "$1" 2>/dev/null)
  printf '%s' "$G" | tr -d '\n\t ' | grep -o '<key>com.apple.security.application-groups</key><array><string>[^<]*</string>' | sed 's/.*<string>//; s/<.*//'
}
must "the folder the app is signed to share with its widgets" "$(group "$APP")" group.com.dabbir.app
must "the folder the widgets are signed to share with the app" "$(group "$WEX")" group.com.dabbir.app
echo "iPhone archive: arm64, iOS $(P MinimumOSVersion) and later, version $(P CFBundleShortVersionString) ($(P CFBundleVersion)), made with Xcode $(P DTXcode) and the iOS $(P DTPlatformVersion) kit. $(du -sh "$APP" | cut -f1) before Apple's signature. Its own signature carries: $HAS. The widgets are inside it ($(du -sh "$WEX" | cut -f1)) and share $(group "$WEX") with it."
