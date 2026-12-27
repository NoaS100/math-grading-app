#!/usr/bin/env bash
# A5: bring main into cloud, as CLAUDE.md "After merging main" says, in one command:
#   merge origin/main (stops on a conflict), rebuild cloud/shared from app/engine.js, then the tests that a merge breaks.
#   cloud/scripts/sync-main.sh            (LIBS=<node_modules with pdfjs-dist pdf-lib jszip> runs the real-app browser tests too)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[ "$(git branch --show-current)" = cloud ] || { echo "on branch $(git branch --show-current): switch to cloud first"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "the working tree has changes: commit or stash them first"; exit 1; }
git fetch -q origin main
if git merge-base --is-ancestor origin/main HEAD; then echo "main is already in cloud"; else git merge --no-edit origin/main; fi
node cloud/shared/build.mjs || { echo; echo 'build.mjs stopped: read G.x in app/engine.js. No DOM or canvas: add it to KEEP. Else the server needs its own (CLAUDE.md).'; exit 1; }
node cloud/shared/run-tests.mjs
node --test cloud/backend/test/*_test.mjs                # contract_test fails on a new job in TIER (app/core.js): add it to claude.js
if [ -n "${LIBS:-}" ]; then
  LIBS="$LIBS" node cloud/frontend/test/app_bridge_test.mjs     # a 502 in the page: a new request to Claude needs a FakeClaude answer and a guessJob name
  LIBS="$LIBS" node cloud/frontend/test/batch_bridge_test.mjs   # fails when gradeStudent (app/run.js) changed: legacy/batch.js does the same steps
else echo "LIBS not set: the real-app browser tests (app_bridge, batch_bridge) did not run"; fi
git status --short cloud/shared | grep -q . && echo "cloud/shared changed: commit it with the merge" || true
