#!/usr/bin/env python3
"""Loopback-only static host and control-plane bridge for browser qualification.

Tenant JSON-RPC, including settle_invoice, goes directly from the browser to the
loopback Fiber RPC. This process handles operator registration, public invoice
parsing, read-only CKB RPC, and public funding transaction files only.
"""

from __future__ import annotations

import json
import mimetypes
import os
import pathlib
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit


ROOT = pathlib.Path(__file__).resolve().parents[1]
WEB_ROOT = ROOT / "packages" / "fiber-browser"
RUNTIME = ROOT / ".runtime"
ORIGIN = "http://127.0.0.1:8766"
FIBER_RPC = "http://127.0.0.1:18227/"
SPONSOR_RPC = "http://127.0.0.1:18228/"
CKB_RPC = "http://172.23.32.1:18116/"
LSP_NODE_ID = "034ab006fad09eb9b9610f6f13d6cff3b378d1c3bef46b642b3cebd56675ef140f"
INVOICE_FILE = RUNTIME / "transactions" / "browser-hosted-invoice.json"
OPENING_FILE = RUNTIME / "transactions" / "browser-consumer-opening.json"
SIGNED_FILE = RUNTIME / "transactions" / "browser-consumer-signed.json"
ALLOW_REJECTED_OPENING_RECOVERY = False


def read_token(name: str) -> str:
    # Development qualification only: an explicitly selected local token file
    # lets disposable automation use a short-lived credential without changing
    # the operator's existing token. Never serve this helper publicly.
    override = os.environ.get("TWILLBY_QUALIFICATION_OPERATOR_TOKEN_FILE") if name == "operator-token.txt" else None
    path = pathlib.Path(override) if override else RUNTIME / "secrets" / name
    return path.read_text(encoding="utf-8").strip()


def rpc(url: str, method: str, params: list, token: str, timeout: int = 30) -> dict:
    body = json.dumps(
        {"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
        separators=(",", ":"),
    ).encode()
    request = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            **({"Authorization": "Bearer " + token} if token else {}),
        },
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read())


def public_config() -> dict:
    manifest = json.loads((RUNTIME / "contracts" / "pudge-rc2" / "manifest.json").read_text())
    sponsor_lock = json.loads((RUNTIME / "contracts" / "pudge-rc2" / "sponsor-lock.json").read_text())
    return {
        "network": "Pudge testnet",
        "currency": "Fibt",
        "lsp_node_id": LSP_NODE_ID,
        "fiber_rpc_url": FIBER_RPC,
        "opening_network": {
            "funding_lock": manifest["contracts"]["funding-lock"]["fiber_script"],
            "commitment_lock": manifest["contracts"]["commitment-lock"]["fiber_script"],
            "commitment_cell_deps": 2,
            "epoch_duration_ms": manifest["epoch_duration_ms"],
            "minimum_shutdown_fee": 100_000_000,
        },
        "sponsor_lock_script": sponsor_lock,
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "TwillbyBrowserQualification/0.1"

    def transaction_file(self, kind):
        return {"invoice": INVOICE_FILE, "opening": OPENING_FILE, "signed": SIGNED_FILE}[kind]

    def log_message(self, _format, *_args):
        # Avoid logging request bodies, invoice contents, tokens, or payment data.
        return

    def _json(self, value, status=200):
        body = json.dumps(value, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self, limit=2_000_000):
        length = int(self.headers.get("Content-Length", "0"))
        if length < 0 or length > limit:
            raise ValueError("request body exceeds the qualification limit")
        return self.rfile.read(length)

    def _check_origin(self):
        if self.headers.get("Origin") != ORIGIN:
            raise PermissionError("loopback qualification origin required")

    def _check_same_origin_get(self):
        # Same-origin GET fetches normally omit Origin. Host validation protects
        # the one-shot public funding handoff from another local web origin.
        if self.headers.get("Host") != urlsplit(ORIGIN).netloc:
            raise PermissionError("qualification host required")
        site = self.headers.get("Sec-Fetch-Site")
        if site and site != "same-origin":
            raise PermissionError("same-origin fetch required")

    def do_GET(self):
        path = unquote(urlsplit(self.path).path)
        if path == "/api/config":
            try:
                self._check_same_origin_get()
                self._json(public_config())
            except Exception:
                self._json({"error": "qualification configuration unavailable"}, 500)
            return
        if path == "/api/signed-opening":
            try:
                self._check_same_origin_get()
                self._json(json.loads(self.transaction_file("signed").read_text(encoding="utf-8")))
            except Exception:
                self._json({"error": "signed opening transaction is not ready"}, 404)
            return
        relative = "index.html" if path in ("", "/") else path.lstrip("/")
        candidate = (WEB_ROOT / relative).resolve()
        if WEB_ROOT.resolve() not in candidate.parents and candidate != WEB_ROOT.resolve():
            self._json({"error": "not found"}, 404)
            return
        if not candidate.is_file():
            self._json({"error": "not found"}, 404)
            return
        content_type = mimetypes.guess_type(candidate.name)[0] or "application/octet-stream"
        if candidate.suffix == ".wasm":
            content_type = "application/wasm"
        data = candidate.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        path = urlsplit(self.path).path
        try:
            self._check_origin()
            raw = self._body()
            payload = json.loads(raw)
            if path == "/api/register":
                result = rpc(FIBER_RPC, "lsp_register_tenant", [payload], read_token("operator-token.txt"), 30)
                self._json(result)
            elif path == "/api/rejected-opening":
                if not ALLOW_REJECTED_OPENING_RECOVERY:
                    raise PermissionError("Rejected opening recovery is unavailable here")
                proof = payload.get("proof")
                if not isinstance(proof, dict): raise PermissionError("Fresh root control proof required")
                registered = rpc(FIBER_RPC, "lsp_register_tenant", [proof], read_token("operator-token.txt"), 30)
                if registered.get("error"): raise PermissionError("Root control proof rejected")
                registration = registered["result"]
                tenant = registration["tenant"]
                if tenant["root_signer_pubkey"].removeprefix("0x") != str(proof.get("root_signer_pubkey", "")).removeprefix("0x"):
                    raise PermissionError("Root identity differs")
                pending = rpc(FIBER_RPC, "list_channels", [{"only_pending": True}], read_token("node-operator-token.txt"), 20)
                normal = rpc(FIBER_RPC, "list_channels", [{"include_closed": True}], read_token("node-operator-token.txt"), 20)
                if pending.get("error") or normal.get("error"): raise PermissionError("Independent rejection observation unavailable")
                channels = {c["channel_id"]: c for c in pending["result"]["channels"] + normal["result"]["channels"] if c["pubkey"] == tenant["invoice_pubkey"]}
                if len(channels) != 1: raise PermissionError("Ambiguous setup history; preserve state")
                rejected = next(iter(channels.values()))
                if rejected.get("channel_outpoint") is not None or rejected.get("state", {}).get("state_name") != "Closed" or "FUNDING_ABORTED" not in rejected.get("state", {}).get("state_flags", ""):
                    raise PermissionError("Opening is not definitively rejected without funding")
                self._json({"registration": registration, "rejected": rejected})
            elif path == "/api/parse-invoice":
                invoice = payload.get("invoice")
                if not isinstance(invoice, str) or not invoice:
                    raise ValueError("invoice required")
                result = rpc(SPONSOR_RPC, "parse_invoice", [{"invoice": invoice}], read_token("node-operator-token.txt"), 30)
                self._json(result)
            elif path == "/api/hosted-invoice":
                if not isinstance(payload.get("invoice_address"), str) or not isinstance(payload.get("payment_hash"), str):
                    raise ValueError("public invoice data required")
                target = self.transaction_file("invoice")
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
                target.chmod(0o600)
                self._json({"saved": True})
            elif path == "/api/opening":
                if not isinstance(payload.get("channel_id"), str) or not isinstance(payload.get("unsigned_funding_tx"), dict):
                    raise ValueError("public channel opening data required")
                target = self.transaction_file("opening")
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
                target.chmod(0o600)
                self._json({"saved": True, "file": "browser-consumer-opening.json"})
            elif path == "/api/ckb":
                method = payload.get("method")
                allowed = {
                    "get_live_cell", "get_tip_header", "get_block_median_time",
                    "get_transaction", "get_header", "get_header_by_number",
                    "get_consensus", "get_block_by_number",
                }
                if method not in allowed:
                    raise PermissionError("only read-only chain methods are allowed")
                result = rpc(CKB_RPC, method, payload.get("params", []), "", 20)
                self._json(result)
            else:
                self._json({"error": "not found"}, 404)
        except PermissionError:
            self._json({"error": "qualification origin or method rejected"}, 403)
        except urllib.error.HTTPError as error:
            # Do not forward operator credentials or raw request/response contents.
            self._json({"error": "upstream RPC rejected the qualification request", "upstream_status": error.code}, 502)
        except Exception as error:
            # The error type is useful for debugging and cannot include request bodies.
            self._json({"error": "qualification request failed", "type": type(error).__name__}, 502)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 8766), Handler).serve_forever()
