#!/bin/sh
# Which Xcode a build is made with: the newest one of a major version on the machine, never a beta.
#   sh dev/ui/xcode.sh >> "$GITHUB_ENV"        Xcode 26, which everything is built with
#   sh dev/ui/xcode.sh 27 >> "$GITHUB_ENV"     Xcode 27, for the pass on this year's system (preview.yml)
#
# Apple has refused uploads made with anything older than Xcode 26 since 28 April 2026
# (developer.apple.com/news/upcoming-requirements), and a GitHub Mac's own default is still last year's (16.4).
# An app made with Xcode 26 is also a different app to look at: the phone's own parts (the bar above the
# keyboard, pickers, sheets, alerts) take this year's look. So the test build and the photos use it too,
# and what is photographed is what people get.
#
# Prints the line a workflow adds to its environment.
WANT=${1:-26}
XC=$(ls -d /Applications/Xcode_"$WANT"*.app 2>/dev/null | grep -viE "beta|candidate" | sort -V | tail -1)
if [ ! -d "$XC" ]; then
  # a machine with one Xcode, under a name of its own: it will do if it is the one wanted
  HAVE=$(xcodebuild -version 2>/dev/null | awk 'NR==1 {print int($2)}')
  if [ "$HAVE" = "$WANT" ]; then XC=$(dirname "$(dirname "$(xcode-select -p)")")
  else echo "no Xcode $WANT on this machine (its own is ${HAVE:-none}): $(ls -d /Applications/Xcode*.app 2>/dev/null | tr '\n' ' ')" >&2; exit 1; fi
fi
echo "building with $("$XC/Contents/Developer/usr/bin/xcodebuild" -version | tr '\n' ' ')($XC)" >&2
echo "DEVELOPER_DIR=$XC/Contents/Developer"
