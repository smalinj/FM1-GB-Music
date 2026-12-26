#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
import hashlib
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

import extract_sdk
from build import SDK_SHA256

PACKAGE = ROOT / "firmware/releases/gb1-0.3.1.fwsc"


def main():
    raw = PACKAGE.read_bytes()
    files = extract_sdk.extract(raw)
    assert set(files) == set(SDK_SHA256)
    for rel, expected in SDK_SHA256.items():
        assert hashlib.sha256(files[rel]).hexdigest() == expected
    print("  ok    the existing GB-1 package recovers all three pinned SDK files")

    damaged = bytearray(raw)
    damaged[5000] ^= 1
    try:
        extract_sdk.extract(bytes(damaged))
    except ValueError:
        print("  ok    a damaged source package is refused")
    else:
        raise AssertionError("a damaged source package was accepted")

    with tempfile.TemporaryDirectory() as tmp:
        output = Path(tmp) / "sdk"
        subprocess.run(
            [sys.executable, str(ROOT / "tools/extract_sdk.py"), str(PACKAGE), str(output)],
            cwd=ROOT, check=True, capture_output=True, text=True,
        )
        for rel, data in files.items():
            assert (output / "cpu/wl82/tools" / rel).read_bytes() == data
    print("  ok    the CLI creates the AC79_SDK layout expected by build.sh")
    print("all passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
