#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
import argparse
import hashlib
from pathlib import Path

from build import PRODUCT, SDK_SHA256
from fm1_install import logical_image, package_damage, product_of
from fm1pkg_make import APP_SLOT, FLASH_SIZE, KEY, crc16, enc, sfc


def read_entry(buf, offset):
    raw = bytes(buf[offset:offset + 32])
    if len(raw) != 32 or crc16(raw[2:]) != int.from_bytes(raw[:2], "little"):
        raise ValueError(f"invalid JLFS entry at {offset:#x}")
    return {
        "crc": int.from_bytes(raw[2:4], "little"),
        "offset": int.from_bytes(raw[4:8], "little"),
        "size": int.from_bytes(raw[8:12], "little"),
        "name": raw[16:32].split(b"\0")[0].rstrip(b"\xFF").decode("ascii"),
    }


def checked_data(buf, entry, base=0):
    start = base + entry["offset"]
    end = start + entry["size"]
    if start < base or end > len(buf):
        raise ValueError(f"{entry['name']}: outside the image")
    data = bytes(buf[start:end])
    if crc16(data) != entry["crc"]:
        raise ValueError(f"{entry['name']}: CRC mismatch")
    return data


def package_flash(raw):
    if product_of(raw) != PRODUCT:
        raise ValueError(f"expected a {PRODUCT} package")
    image = logical_image(raw)
    damage = package_damage(image)
    if damage:
        raise ValueError(f"damaged package: {damage}")
    header = bytearray(image[:0x40])
    enc(header, 0, len(header))
    count = int.from_bytes(header[8:10], "little")
    for index in range(count):
        entry = bytearray(image[0x40 + index * 0x50:0x40 + (index + 1) * 0x50])
        enc(entry, 0, len(entry))
        name = bytes(entry[0x40:0x50]).split(b"\0")[0].decode("ascii")
        if name == "flash.bin":
            offset = int.from_bytes(entry[8:12], "little")
            size = int.from_bytes(entry[12:16], "little")
            flash = bytes(image[offset:offset + size])
            if len(flash) != FLASH_SIZE:
                raise ValueError(f"flash.bin: expected {FLASH_SIZE} bytes, got {len(flash)}")
            return flash
    raise ValueError("flash.bin: not found")


def extract(raw):
    flash = package_flash(raw)
    head = bytearray(flash[:0xA0])
    for offset in range(0, len(head), 32):
        enc(head, offset, min(32, len(head) - offset))
    uboot_entry = read_entry(head, 32)
    if uboot_entry["name"] != "uboot.boot":
        raise ValueError("uboot.boot: JLFS entry not found")
    uboot = checked_data(flash, uboot_entry)

    region = bytearray(flash[0x4000:])
    sfc(region, 0, len(region), 0, KEY)
    area = read_entry(region, 0)
    block_size = area["size"]
    if area["name"] != "app_area_head" or not 0x120 + APP_SLOT < block_size <= len(region):
        raise ValueError("app_area_head: invalid entry")
    if crc16(region[32:block_size]) != area["crc"]:
        raise ValueError("app_area_head: CRC mismatch")
    entries = [read_entry(region, offset) for offset in range(32, 32 + 6 * 32, 32)]
    cfg_tool_entry = next((entry for entry in entries if entry["name"] == "cfg_tool.bin"), None)
    if cfg_tool_entry is None:
        raise ValueError("cfg_tool.bin: entry not found")
    cfg_tool = checked_data(region, cfg_tool_entry)

    cfg = read_entry(region, block_size)
    body_start = block_size + cfg["offset"]
    body_end = block_size + cfg["size"]
    if cfg["name"] != "cfg" or cfg["offset"] != 0x20 or not body_start < body_end <= len(region):
        raise ValueError("cfg: invalid entry")
    if crc16(region[body_start:body_end]) != cfg["crc"]:
        raise ValueError("cfg: CRC mismatch")
    eq_entry = read_entry(region, body_start)
    if eq_entry["name"] != "eq_cfg_hw.bin":
        raise ValueError("eq_cfg_hw.bin: entry not found")
    eq = checked_data(region, eq_entry, block_size)
    if block_size + eq_entry["offset"] + eq_entry["size"] > body_end:
        raise ValueError("eq_cfg_hw.bin: outside cfg")

    files = {"uboot.boot": uboot, "cfg_tool.bin": cfg_tool, "cfg/eq_cfg_hw.bin": eq}
    for rel, expected in SDK_SHA256.items():
        actual = hashlib.sha256(files[rel]).hexdigest()
        if actual != expected:
            raise ValueError(f"{rel}: SHA-256 {actual}, expected {expected}")
    return files


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        files = extract(args.package.read_bytes())
    except (OSError, ValueError, IndexError) as error:
        raise SystemExit(f"extract_sdk: {error}") from error
    root = args.output / "cpu" / "wl82" / "tools"
    for rel, data in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        print(f"{rel}: {len(data)} B, SHA-256 verified")


if __name__ == "__main__":
    main()
