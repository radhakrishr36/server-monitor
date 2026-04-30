#!/usr/bin/env python3
"""
Mice Lab Server Monitor Agent
Run this on each server you want to monitor.
It collects CPU / RAM / disk / GPU / network / user metrics and
posts them to the Mice Lab Monitor backend every N seconds.

Usage:
    python monitor_agent.py              # uses config.json in same directory
    python monitor_agent.py --config /path/to/config.json
"""

import argparse
import json
import logging
import platform
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

import psutil
import requests

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
log = logging.getLogger("agent")


# ─── Config ───────────────────────────────────────────────────────────────────

def load_config(path: Path) -> dict:
    with open(path) as f:
        cfg = json.load(f)
    required = {"server_id", "agent_token", "backend_url"}
    missing = required - cfg.keys()
    if missing:
        raise ValueError(f"Missing required config keys: {missing}")
    return cfg


# ─── Metric collectors ────────────────────────────────────────────────────────

def collect_cpu() -> float:
    return psutil.cpu_percent(interval=1)


def collect_ram() -> dict:
    m = psutil.virtual_memory()
    return {"usage": m.percent, "used_gb": round(m.used / 1024 ** 3, 2)}


def collect_storage() -> dict:
    path = "C:\\" if platform.system() == "Windows" else "/"
    try:
        d = psutil.disk_usage(path)
        return {"usage": d.percent, "used_gb": round(d.used / 1024 ** 3, 2)}
    except Exception:
        return {"usage": 0.0, "used_gb": 0.0}


def collect_gpu() -> dict | None:
    """Query nvidia-smi for GPU metrics. Returns None if no GPU found."""
    try:
        result = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=5,
        )
        if result.returncode != 0:
            return None
        lines = [l.strip() for l in result.stdout.strip().splitlines() if l.strip()]
        if not lines:
            return None
        parts = [p.strip() for p in lines[0].split(",")]
        if len(parts) < 4:
            return None
        util  = float(parts[0])
        m_used  = float(parts[1])
        m_total = float(parts[2])
        temp  = float(parts[3])
        vram_pct = (m_used / m_total * 100) if m_total > 0 else 0.0
        return {"usage": util, "vram_usage": round(vram_pct, 1), "temperature": temp}
    except Exception:
        return None


def collect_network(prev: psutil._common.snetio | None, elapsed: float) -> tuple[dict, object]:
    curr = psutil.net_io_counters()
    if prev is not None and elapsed > 0:
        sent = (curr.bytes_sent - prev.bytes_sent) / 1024 ** 2 / elapsed
        recv = (curr.bytes_recv - prev.bytes_recv) / 1024 ** 2 / elapsed
        return {"sent_mbps": round(sent, 4), "recv_mbps": round(recv, 4)}, curr
    return {"sent_mbps": 0.0, "recv_mbps": 0.0}, curr


def collect_users() -> list[str]:
    try:
        return [
            f"{u.name}@{u.terminal or u.host or 'local'}"
            for u in psutil.users()
        ]
    except Exception:
        return []


def collect_uptime() -> int:
    try:
        return int(time.time() - psutil.boot_time())
    except Exception:
        return 0


# ─── Build payload ────────────────────────────────────────────────────────────

def build_payload(
    prev_users: list[str] | None,
    prev_net: object | None,
    prev_ts: float | None,
) -> tuple[dict, list[str], object, float]:
    now = time.time()
    elapsed = now - prev_ts if prev_ts else 0

    cpu     = collect_cpu()
    ram     = collect_ram()
    storage = collect_storage()
    gpu     = collect_gpu()
    net, curr_net = collect_network(prev_net, elapsed)
    users   = collect_users()
    uptime  = collect_uptime()

    payload: dict = {
        "cpu_usage":        cpu,
        "ram_usage":        ram["usage"],
        "ram_used_gb":      ram["used_gb"],
        "storage_usage":    storage["usage"],
        "storage_used_gb":  storage["used_gb"],
        "network_sent_mbps": net["sent_mbps"],
        "network_recv_mbps": net["recv_mbps"],
        "logged_in_users":  json.dumps(users),
        "uptime_seconds":   uptime,
    }

    if gpu:
        payload["gpu_usage"]       = gpu["usage"]
        payload["gpu_vram_usage"]  = gpu["vram_usage"]
        payload["gpu_temperature"] = gpu["temperature"]

    # Detect logouts by comparing with previous user list
    if prev_users is not None:
        logged_out = set(prev_users) - set(users)
        if logged_out:
            payload["last_logout_user"] = sorted(logged_out)[0]
            payload["last_logout_time"] = datetime.now(timezone.utc).isoformat()

    return payload, users, curr_net, now


# ─── Main loop ────────────────────────────────────────────────────────────────

def run(cfg: dict) -> None:
    server_id   = cfg["server_id"]
    token       = cfg["agent_token"]
    backend_url = cfg["backend_url"].rstrip("/")
    interval    = int(cfg.get("interval_seconds", 60))

    url     = f"{backend_url}/api/servers/{server_id}/metrics"
    headers = {"X-Agent-Token": token, "Content-Type": "application/json"}

    log.info("Mice Lab Monitor Agent starting")
    log.info("  Server ID  : %s", server_id)
    log.info("  Backend URL: %s", url)
    log.info("  Interval   : %ds", interval)
    log.info("  Platform   : %s %s", platform.system(), platform.release())
    log.info("Press Ctrl+C to stop.")

    prev_users: list[str] | None = None
    prev_net                     = None
    prev_ts: float | None        = None

    while True:
        try:
            payload, prev_users, prev_net, prev_ts = build_payload(prev_users, prev_net, prev_ts)
            r = requests.post(url, json=payload, headers=headers, timeout=15)
            if r.status_code == 200:
                log.info(
                    "OK — CPU %.0f%%  RAM %.0f%%  Disk %.0f%%  Users: %s",
                    payload["cpu_usage"],
                    payload["ram_usage"],
                    payload["storage_usage"],
                    json.loads(payload["logged_in_users"]) or "none",
                )
            elif r.status_code == 401:
                log.error("Unauthorized — check agent_token in config.json")
            else:
                log.warning("Backend returned %s: %s", r.status_code, r.text[:120])
        except requests.exceptions.ConnectionError:
            log.warning("Cannot reach backend at %s — will retry in %ds", backend_url, interval)
        except Exception as exc:
            log.error("Unexpected error: %s", exc)

        time.sleep(interval)


def main() -> None:
    parser = argparse.ArgumentParser(description="Mice Lab Server Monitor Agent")
    parser.add_argument(
        "--config",
        default=Path(__file__).parent / "config.json",
        type=Path,
        help="Path to config.json (default: config.json in agent directory)",
    )
    args = parser.parse_args()

    try:
        cfg = load_config(args.config)
    except FileNotFoundError:
        log.error("config.json not found at %s", args.config)
        log.error("Copy config.example.json to config.json and fill in your values.")
        raise SystemExit(1)
    except ValueError as e:
        log.error("Config error: %s", e)
        raise SystemExit(1)

    run(cfg)


if __name__ == "__main__":
    main()
