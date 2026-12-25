import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "build/host"
EXE = OUT / "gb1_flash_compat_test"


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run([
        "cc", "-O2", "-Wall", "-Wno-unused-function", "-DGB1_HOST", '-DAPP_VER="dev"',
        "-Ifirmware/src", "-Ifirmware/gen", "-o", str(EXE),
        "firmware/src/gb1.c", "firmware/src/gb_apu.c",
    ], cwd=ROOT, check=True)


def run(jedec):
    script = OUT / f"flash_compat_{jedec}.txt"
    script.write_text(
        "100 midi 0xBF 78 78\n"
        "200 midi 0xBF 76 0\n"
        "500 end\n"
    )
    env = dict(os.environ)
    env["GB1_FLASH_ID"] = jedec
    out = subprocess.run(
        [str(EXE), str(OUT / f"flash_compat_{jedec}"), str(script)],
        cwd=ROOT, check=True, capture_output=True, text=True, env=env,
    ).stdout
    return [(int(a), int(b)) for a, b in re.findall(r"MIDI out BF (\d+) (\d+)", out)]


def main():
    build()
    failed = 0
    for jedec in ("0x856014", "0xB36014"):
        replies = run(jedec)
        ok = (0x4D, 0) in replies
        print(f"  {'ok' if ok else 'FAIL'}    {jedec}: persistent save accepted")
        failed += not ok
    for jedec in ("0xEF4014", "0xFFFFFF"):
        replies = run(jedec)
        ok = (0x4D, 0) not in replies and any(cc == 0x4D and value != 0 for cc, value in replies)
        print(f"  {'ok' if ok else 'FAIL'}    {jedec}: unknown flash refuses persistent save")
        failed += not ok
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
