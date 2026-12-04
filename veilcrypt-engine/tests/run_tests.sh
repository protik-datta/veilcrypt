#!/usr/bin/env bash
set -euo pipefail
TEST_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export VEILCRYPT_TEST_BINARY="$TEST_ROOT/build/veilcrypt"
python3 "$TEST_ROOT/tests/test_engine.py"
