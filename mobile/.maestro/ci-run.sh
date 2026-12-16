#!/usr/bin/env bash
# Runs inside the emulator step of .github/workflows/mobile.yml.
set -euo pipefail
adb install -r mobile/android/app/build/outputs/apk/release/app-release.apk
export PATH="$PATH:$HOME/.maestro/bin"
maestro test mobile/.maestro --env EMAIL=counter@hisaab.demo --env PASSWORD="$E2E_PASSWORD" \
  --format junit --output maestro-report.xml --debug-output maestro-debug --test-output-dir maestro-shots
