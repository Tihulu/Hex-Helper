#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
cd "$(dirname "$0")"
if [[ -f hex-helper/macos/bootstrap.sh ]]; then cd hex-helper/macos; fi
exec /bin/bash ./bootstrap.sh "$@"
