"""Launch a single staged Linux runtime service after the operator fences the old host."""
import json
import os
from pathlib import Path
import re
import sys

service, deployment, private = sys.argv[1:]
if not re.fullmatch(r"[a-z][a-z0-9-]{2,64}", service):
    raise SystemExit("Invalid runtime service name")
if not Path("/etc/twillby/live-enabled").is_file():
    raise SystemExit("Runtime activation file is absent")

root = Path(deployment).resolve(strict=True)
definition = Path(private) / "services" / (service + ".json")
config = json.loads(definition.read_text(encoding="utf-8"))
app = root / "apps/twillby"
reference = config["entrypoint"]
entrypoint = ((root if reference.startswith(("apps/", "scripts/", "examples/")) else app) / reference).resolve(strict=True)
if not (entrypoint.is_relative_to(app / "build") or entrypoint in {
    root / "scripts/pudge-rpc-relay.mjs", root / "examples/sponsor-relay/server.mjs"
}):
    raise SystemExit("Invalid runtime entrypoint")
os.chdir(app)
node = "/opt/twillby-node/bin/node"
os.execve(node, [node, str(entrypoint), *config.get("args", [])], {**os.environ, **config["environment"]})
