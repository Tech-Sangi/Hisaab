#!/usr/bin/env bash
# Runs inside the emulator step of .github/workflows/mobile.yml.
set -euo pipefail
adb install -r mobile/android/app/build/outputs/apk/release/app-release.apk
export PATH="$PATH:$HOME/.maestro/bin"
maestro test mobile/.maestro --env EMAIL=counter@hisaab.demo --env PASSWORD="$E2E_PASSWORD" \
  --format junit --output maestro-report.xml --debug-output maestro-debug --test-output-dir maestro-shots
# Every flow in this folder must have run: a passing report with fewer test cases means a flow was skipped.
expected=$(find mobile/.maestro -maxdepth 1 -type f \( -name '*.yaml' -o -name '*.yml' \) ! -name 'config.y*ml' | wc -l)
ran=$(grep -o '<testcase ' maestro-report.xml | wc -l)
echo "Flows run: $ran of $expected"
[ "$ran" -eq "$expected" ] || { echo "::error::Maestro ran $ran of $expected flows"; exit 1; }
