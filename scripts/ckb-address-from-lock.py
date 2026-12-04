#!/usr/bin/env python3
"""Encode a CKB full-format address from a lock Script JSON object."""

import json
import sys

CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
BECH32M_CONST = 0x2BC830A3
HASH_TYPES = {"data": 0, "type": 1, "data1": 2, "data2": 4}


def polymod(values):
    generators = [0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3]
    checksum = 1
    for value in values:
        top = checksum >> 25
        checksum = ((checksum & 0x1FFFFFF) << 5) ^ value
        for index, generator in enumerate(generators):
            if (top >> index) & 1:
                checksum ^= generator
    return checksum


def expand_hrp(hrp):
    return [ord(char) >> 5 for char in hrp] + [0] + [ord(char) & 31 for char in hrp]


def convert_bits(data, from_bits=8, to_bits=5):
    accumulator = 0
    bit_count = 0
    result = []
    max_value = (1 << to_bits) - 1
    for value in data:
        accumulator = (accumulator << from_bits) | value
        bit_count += from_bits
        while bit_count >= to_bits:
            bit_count -= to_bits
            result.append((accumulator >> bit_count) & max_value)
    if bit_count:
        result.append((accumulator << (to_bits - bit_count)) & max_value)
    return result


def encode(hrp, payload):
    data = convert_bits(payload)
    polymod_input = expand_hrp(hrp) + data + [0] * 6
    polymod_value = polymod(polymod_input) ^ BECH32M_CONST
    checksum = [(polymod_value >> (5 * (5 - index))) & 31 for index in range(6)]
    return hrp + "1" + "".join(CHARSET[value] for value in data + checksum)


def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: ckb-address-from-lock.py '<lock-script-json>'")
    script = json.loads(sys.argv[1])
    code_hash = bytes.fromhex(script["code_hash"].removeprefix("0x"))
    args = bytes.fromhex(script["args"].removeprefix("0x"))
    hash_type = HASH_TYPES[script["hash_type"]]
    if len(code_hash) != 32:
        raise SystemExit("code_hash must contain 32 bytes")
    print(encode("ckt", bytes([0]) + code_hash + bytes([hash_type]) + args))


if __name__ == "__main__":
    main()
