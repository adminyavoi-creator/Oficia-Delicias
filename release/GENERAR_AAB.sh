#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME=/Users/logosdev/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home
npm test
npm run typecheck
npm run android:aab
