#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Amy (DjRaptorG) and Rai
# Every test of GB-1's firmware that runs on this computer (cc, node, python3):
#   the generated headers in step with js/ (the factory bank, the demo song) and the tables script, the web synth's own tests and the web installer's, the C core against
#   js/apu.js and the C ports of its tests (tests/fw/apu_test.c), and the page protocol (tests/fw/library_test.py).
set -e
cd "$(dirname "$0")/../.."
mkdir -p build/host
node tools/gen_factory.mjs --check
node tools/demo_korobeiniki.mjs --check
python3 tools/gen_gb_tables.py --check
echo "== js (tests/apu.test.mjs)"
node tests/apu.test.mjs | tail -1
echo "== web recorder (tests/recorder.test.mjs)"
node tests/recorder.test.mjs | tail -1
echo "== web STEP, CHAIN, confirmations, chirps (tests/seq.test.mjs)"
node tests/seq.test.mjs | tail -1
echo "== STEP to hUGE conversion and UGE/C/ASM export (tests/huge.test.mjs)"
node tests/huge.test.mjs
echo "== FM-1 pattern and patch transfer (tests/huge-transfer.test.mjs)"
node tests/huge-transfer.test.mjs
echo "== web installer (tests/install.test.mjs)"
node tests/install.test.mjs | tail -1
echo "== C core and driver (tests/fw/apu_test.c)"
node tests/fw/gen_apu_ref.mjs build/apu_ref.txt
cc -O2 -Wall -Wno-unused-function -DGB1_HOST -DAPP_VER='"dev"' -Ifirmware/src -Ifirmware/gen \
    -o build/host/apu_test tests/fw/apu_test.c firmware/src/gb_apu.c -lm
build/host/apu_test build/apu_ref.txt
echo "== flash compatibility (JEDEC IDs and persistent-save policy)"
cc -O2 -Wall -Werror -o build/host/flash_compat_test tests/fw/flash_compat_test.c
build/host/flash_compat_test
python3 tests/fw/flash_compat_test.py
echo "== SDK recovery for reproducible CI builds"
python3 tests/fw/extract_sdk_test.py
echo "== page protocol (tests/fw/library_test.py)"
python3 tests/fw/library_test.py
echo "== take recorder and MIDI out (tests/fw/take_test.py)"
python3 tests/fw/take_test.py
echo "== CHAIN, TAKE confirmations, STEP (tests/fw/seq_test.py)"
python3 tests/fw/seq_test.py
