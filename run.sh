#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "Serving Monday Night Monsters (MNM Mobile) HTML5 Port at http://localhost:8102"
exec python3 -m http.server 8102
