#!/bin/sh
# Which Xcode every build is made with: the newest Xcode 26 on the machine, never a beta.
#
# Apple has refused uploads made with anything older since 28 April 2026
# (developer.apple.com/news/upcoming-requirements), and a GitHub Mac's own default is still last year's (16.4).
# An app made with Xcode 26 is also a different app to look at: the phone's own parts (the bar above the
# keyboard, pickers, sheets, alerts) take this year's look. So the test build and the photos use it too,
# and what is photographed is what people get.
#
# Prints the line a workflow adds to its environment:   sh dev/ui/xcode.sh >> "$GITHUB_ENV"
XC=$(ls -d /Applications/Xcode_26*.app 2>/dev/null | grep -viE "beta|candidate" | sort -V | tail -1)
[ -d "$XC" ] || { echo "no Xcode 26 on this machine: $(ls -d /Applications/Xcode*.app 2>/dev/null | tr '\n' ' ')" >&2; exit 1; }
echo "building with $("$XC/Contents/Developer/usr/bin/xcodebuild" -version | tr '\n' ' ')($XC)" >&2
echo "DEVELOPER_DIR=$XC/Contents/Developer"
