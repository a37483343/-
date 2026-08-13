from __future__ import annotations

import os

import rh_cli.http as rh_http


SUPPORTED_HOSTS = {
    "https://www.runninghub.cn",
    "https://www.runninghub.ai",
}


def configure_api_host() -> None:
    host = os.environ.get("RUNNINGHUB_API_HOST", "https://www.runninghub.cn").strip().rstrip("/")
    if host not in SUPPORTED_HOSTS:
        raise SystemExit(f"Unsupported RunningHub API host: {host}")

    # Official RH CLI 0.1.0 stores endpoint constants at import time. Patch the
    # shared HTTP module before importing the command modules so both sites work.
    rh_http.API_HOST = host
    rh_http.BASE_URL = f"{host}/openapi/v2"
    rh_http.ACCOUNT_STATUS_URL = f"{host}/uc/openapi/accountStatus"


configure_api_host()

from rh_cli.main import run  # noqa: E402


if __name__ == "__main__":
    run()
