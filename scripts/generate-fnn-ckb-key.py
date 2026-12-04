#!/usr/bin/env python3
"""Create a one-time plaintext key seed for an isolated FNN CKB data directory.

FNN migrates this hex seed to its authenticated encrypted key-file format on
startup when FIBER_SECRET_KEY_PASSWORD is set. Run only inside a protected
.runtime state directory, then confirm that startup replaced the seed.
"""

import os
import sys
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric import ec


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: generate-fnn-ckb-key.py <FNN_DATA_DIR>/ckb/key", file=sys.stderr)
        return 2

    key_path = Path(sys.argv[1])
    key_path.parent.mkdir(parents=True, exist_ok=True)
    private_key = ec.generate_private_key(ec.SECP256K1())
    key_hex = private_key.private_numbers().private_value.to_bytes(32, "big").hex()

    try:
        descriptor = os.open(key_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        print("refusing to overwrite an existing FNN CKB key file", file=sys.stderr)
        return 1

    with os.fdopen(descriptor, "w", encoding="ascii") as output:
        output.write(key_hex)

    print("created one-time FNN CKB key seed; start FNN immediately to encrypt it")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
