#!/usr/bin/env python3
import os
import sys

compiler = sys.argv[1]
args = [
    arg
    for arg in sys.argv[2:]
    if arg != "--error-format=json" and not arg.startswith("--json=")
]
os.execv(compiler, [compiler, *args, "--error-format=short"])
