#!/usr/bin/env python3
"""Derive the RC2 Tentacle PeerId from a public compressed secp256k1 key."""

import hashlib
import sys


ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def base58(data: bytes) -> str:
    leading_zeroes = len(data) - len(data.lstrip(b"\x00"))
    value = int.from_bytes(data, "big")
    encoded = ""
    while value:
        value, remainder = divmod(value, 58)
        encoded = ALPHABET[remainder] + encoded
    return "1" * leading_zeroes + encoded


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: fiber-peer-id.py <compressed-public-key-hex>", file=sys.stderr)
        return 2
    value = sys.argv[1].removeprefix("0x")
    try:
        public_key = bytes.fromhex(value)
    except ValueError:
        print("invalid public-key hex", file=sys.stderr)
        return 2
    if len(public_key) != 33 or public_key[0] not in (2, 3):
        print("expected a 33-byte compressed secp256k1 public key", file=sys.stderr)
        return 2

    # Tentacle secio PeerId::from_public_key hashes the raw compressed key and
    # wraps it as a SHA-256 multihash (0x12 0x20 ...).
    print(base58(b"\x12\x20" + hashlib.sha256(public_key).digest()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
