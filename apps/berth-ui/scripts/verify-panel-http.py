"""Exercise the production Nginx boundary in a disposable Linux Docker container.

Usage: python3 verify-panel-http.py nginx.conf.template --image <local-nginx-image>
The backend is a test double; Nest's trust checks are covered by its service tests.
"""

import argparse
import http.client
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import subprocess
import tempfile
import threading
import time
from urllib.request import Request, urlopen
from uuid import uuid4


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("template", type=Path)
    parser.add_argument("--image", required=True)
    args = parser.parse_args()
    allowed = True

    class Backend(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(204 if allowed else 403) if self.path == "/api/system/panel-http-access" else self.send_response(200)
            self.end_headers()

        def log_message(self, *_):
            pass

    backend = ThreadingHTTPServer(("127.0.0.1", 0), Backend)
    thread = threading.Thread(target=backend.serve_forever, daemon=True)
    thread.start()
    with socket.socket() as reservation:
        reservation.bind(("127.0.0.1", 0))
        port = reservation.getsockname()[1]
    name = "berth-http-check-" + uuid4().hex[:10]
    cases = 0
    try:
        with tempfile.TemporaryDirectory(prefix="berth-http-check-") as directory:
            files = Path(directory)
            files.chmod(0o755)
            config = args.template.read_text().replace("listen 80;", f"listen 127.0.0.1:{port};")
            config = config.replace('server:${BERTH_SERVER_UPSTREAM_PORT}', f"127.0.0.1:{backend.server_port}")
            (files / "nginx.conf").write_text(config)
            (files / "index.html").write_text("Panel document")
            (files / "test.js").write_text("/* Panel asset */")
            subprocess.run([
                "docker", "run", "--rm", "-d", "--name", name, "--network", "host",
                "-v", f"{files / 'nginx.conf'}:/etc/nginx/conf.d/default.conf:ro",
                "-v", f"{files}:/usr/share/nginx/html:ro", "--entrypoint", "nginx",
                args.image, "-g", "daemon off;",
            ], check=True, stdout=subprocess.DEVNULL)
            deadline = time.monotonic() + 10
            while True:
                try:
                    with urlopen(f"http://127.0.0.1:{port}/", timeout=1) as response:
                        assert response.status == 200
                    break
                except (OSError, http.client.HTTPException):
                    if time.monotonic() >= deadline:
                        raise RuntimeError("Test Nginx did not become ready") from None
                    time.sleep(0.1)
            for path in ("/", "/index.html", "/test.js", "/api/status", "/settings"):
                with urlopen(f"http://127.0.0.1:{port}{path}", timeout=2) as response:
                    assert response.status == 200
                cases += 1
            allowed = False
            for path in ("/", "/index.html", "/test.js", "/api/status", "/settings"):
                request = Request(f"http://127.0.0.1:{port}{path}", headers={
                    "X-Forwarded-Proto": "https", "X-Berth-Ui-Peer": "172.18.0.3",
                })
                try:
                    urlopen(request, timeout=2)
                except http.client.RemoteDisconnected:
                    cases += 1
                    continue
                raise AssertionError(f"HTTP panel path was not hidden: {path}")
            print(json.dumps({"nginxBoundaryChecks": "passed", "cases": cases}))
    finally:
        subprocess.run(["docker", "rm", "-f", name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        backend.shutdown()
        backend.server_close()


if __name__ == "__main__":
    main()
