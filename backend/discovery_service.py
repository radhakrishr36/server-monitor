"""
SSH-based remote server discovery.
Connects to a target machine via SSH and collects hardware/OS details.
Works on both Linux and Windows (requires OpenSSH on Windows).
Credentials are used only for this one-time scan and are never stored.
"""

import re

import paramiko


# ─── Low-level helpers ────────────────────────────────────────────────────────

def _run(client: paramiko.SSHClient, cmd: str, timeout: int = 15) -> str:
    """Run a shell command and return stripped stdout."""
    try:
        _, stdout, _ = client.exec_command(cmd, timeout=timeout)
        return stdout.read().decode("utf-8", errors="replace").strip()
    except Exception:
        return ""


def _ps(client: paramiko.SSHClient, cmd: str) -> str:
    """Run a PowerShell command and return stripped stdout."""
    return _run(client, f'powershell -NoProfile -NonInteractive -Command "{cmd}"')


# ─── OS detection ─────────────────────────────────────────────────────────────

def _detect_os(client: paramiko.SSHClient) -> str:
    """Return 'linux' or 'windows'. Defaults to 'linux' on ambiguous results."""
    # Try Linux first — uname works on Linux/macOS
    uname = _run(client, "uname -s 2>/dev/null")
    if uname.startswith("Linux") or uname.startswith("Darwin"):
        return "linux"

    # Try Windows — 'ver' command works in cmd.exe
    ver = _run(client, "ver")
    if "Windows" in ver:
        return "windows"

    # Try PowerShell fallback
    ps_check = _ps(client, "Write-Output OK")
    if "OK" in ps_check:
        return "windows"

    return "linux"


# ─── Linux discovery ──────────────────────────────────────────────────────────

def _discover_linux(client: paramiko.SSHClient, ip: str) -> dict:
    info: dict = {"ip_address": ip, "os_type": "Linux"}

    # Hostname
    info["machine_name"] = _run(client, "hostname -f 2>/dev/null || hostname")

    # OS version
    os_release = _run(client, "cat /etc/os-release 2>/dev/null")
    os_version = ""
    for line in os_release.splitlines():
        if line.startswith("PRETTY_NAME="):
            os_version = line.split("=", 1)[1].strip().strip('"')
            break
    if not os_version:
        os_version = _run(client, "uname -r")
    info["os_version"] = os_version

    # CPU cores (logical)
    lscpu = _run(client, "lscpu 2>/dev/null")
    cpu_model, cpu_cores = "", None
    for line in lscpu.splitlines():
        key, _, val = line.partition(":")
        key, val = key.strip(), val.strip()
        if key == "Model name":
            cpu_model = val
        if key == "CPU(s)":
            try:
                cpu_cores = int(val)
            except ValueError:
                pass

    if not cpu_model:
        raw = _run(client, "grep -m1 'model name' /proc/cpuinfo 2>/dev/null")
        if ":" in raw:
            cpu_model = raw.split(":", 1)[1].strip()

    info["cpu_model"] = cpu_model
    info["cpu_cores"] = cpu_cores

    # RAM (total physical, GiB)
    meminfo = _run(client, "grep MemTotal /proc/meminfo 2>/dev/null")
    try:
        kb = int(re.search(r"\d+", meminfo).group())
        info["ram_gb"] = round(kb / 1024 / 1024, 1)
    except Exception:
        info["ram_gb"] = None

    # Storage — largest disk or root partition
    df_out = _run(client, "df -B1 --output=size / 2>/dev/null | tail -1")
    storage_gb = None
    try:
        storage_gb = round(int(df_out.strip()) / 1024 ** 3, 1)
    except Exception:
        # Fallback: lsblk total
        lsblk = _run(client, "lsblk -b -d -o SIZE,TYPE 2>/dev/null | grep disk | awk '{sum+=$1} END{print sum}'")
        try:
            storage_gb = round(int(lsblk) / 1024 ** 3, 1)
        except Exception:
            pass
    info["storage_gb"] = storage_gb

    # Storage type (SSD vs HDD) — check first disk's rotational flag
    rot_raw = _run(client, "cat /sys/block/$(lsblk -nd -o NAME 2>/dev/null | grep -v loop | head -1)/queue/rotational 2>/dev/null")
    info["storage_type"] = "SSD" if rot_raw.strip() == "0" else "HDD"

    # GPU — try nvidia-smi first, then lspci
    nvidia = _run(client, "nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null")
    if nvidia and "error" not in nvidia.lower() and "not found" not in nvidia.lower() and nvidia.strip():
        gpu_names = [g.strip() for g in nvidia.splitlines() if g.strip()]
        info["has_gpu"] = True
        info["gpu_model"] = gpu_names[0] if len(gpu_names) == 1 else ", ".join(gpu_names)
    else:
        lspci = _run(client, "lspci 2>/dev/null | grep -iE 'VGA|3D|Display|NVIDIA|AMD|Radeon'")
        if lspci:
            # Extract the card name after the colon
            first = lspci.splitlines()[0]
            gpu_name = first.split(":", 2)[-1].strip() if ":" in first else first
            info["has_gpu"] = True
            info["gpu_model"] = gpu_name[:120]
        else:
            info["has_gpu"] = False
            info["gpu_model"] = ""

    # Uptime
    uptime_raw = _run(client, "cat /proc/uptime 2>/dev/null | awk '{print int($1)}'")
    try:
        info["uptime_seconds"] = int(uptime_raw)
    except Exception:
        info["uptime_seconds"] = None

    # Currently logged-in users
    who = _run(client, "who 2>/dev/null | awk '{print $1}' | sort -u")
    info["logged_in_users"] = [u for u in who.splitlines() if u]

    return info


# ─── Windows discovery ────────────────────────────────────────────────────────

def _discover_windows(client: paramiko.SSHClient, ip: str) -> dict:
    info: dict = {"ip_address": ip, "os_type": "Windows"}

    # Hostname
    info["machine_name"] = _ps(client, "[System.Net.Dns]::GetHostName()")

    # OS version
    os_caption = _ps(client, "(Get-WmiObject Win32_OperatingSystem).Caption")
    os_ver     = _ps(client, "(Get-WmiObject Win32_OperatingSystem).Version")
    info["os_version"] = f"{os_caption} (Build {os_ver})".strip() if os_caption else os_ver

    # CPU
    cpu_name  = _ps(client, "(Get-WmiObject Win32_Processor | Select-Object -First 1).Name")
    cpu_cores = _ps(client, "(Get-WmiObject Win32_ComputerSystem).NumberOfLogicalProcessors")
    info["cpu_model"] = cpu_name.strip()
    try:
        info["cpu_cores"] = int(cpu_cores.strip())
    except Exception:
        info["cpu_cores"] = None

    # RAM
    ram_bytes = _ps(client, "(Get-WmiObject Win32_ComputerSystem).TotalPhysicalMemory")
    try:
        info["ram_gb"] = round(int(ram_bytes.strip()) / 1024 ** 3, 1)
    except Exception:
        info["ram_gb"] = None

    # Storage (C: drive)
    disk_size = _ps(client, "(Get-WmiObject Win32_LogicalDisk -Filter \\\"DeviceID='C:'\\\").Size")
    try:
        info["storage_gb"] = round(int(disk_size.strip()) / 1024 ** 3, 1)
    except Exception:
        info["storage_gb"] = None

    # Storage type
    media_type = _ps(client, "(Get-PhysicalDisk | Select-Object -First 1).MediaType")
    info["storage_type"] = "SSD" if "SSD" in media_type else "HDD"

    # GPU — prefer nvidia-smi, fallback to WMI
    nvidia = _ps(client, "nvidia-smi --query-gpu=name --format=csv,noheader 2>$null")
    if nvidia and nvidia.strip() and "not recognized" not in nvidia.lower():
        lines = [l.strip() for l in nvidia.splitlines() if l.strip()]
        info["has_gpu"] = True
        info["gpu_model"] = lines[0] if len(lines) == 1 else ", ".join(lines)
    else:
        gpu_wmi = _ps(
            client,
            "(Get-WmiObject Win32_VideoController | Where-Object { $_.Name -notlike '*Basic*' -and $_.Name -notlike '*Remote*' } | Select-Object -First 1 -ExpandProperty Name)"
        )
        if gpu_wmi and gpu_wmi.strip():
            info["has_gpu"] = True
            info["gpu_model"] = gpu_wmi.strip()
        else:
            info["has_gpu"] = False
            info["gpu_model"] = ""

    # Uptime (seconds since last boot)
    uptime_s = _ps(
        client,
        "(New-TimeSpan -Start (Get-WmiObject Win32_OperatingSystem).ConvertToDateTime((Get-WmiObject Win32_OperatingSystem).LastBootUpTime) -End (Get-Date)).TotalSeconds"
    )
    try:
        info["uptime_seconds"] = int(float(uptime_s.strip()))
    except Exception:
        info["uptime_seconds"] = None

    # Currently logged-in users
    who = _ps(client, "(query user 2>$null) -replace '\\s+', ' ' | Select-Object -Skip 1 | ForEach-Object { ($_ -split ' ')[0] }")
    info["logged_in_users"] = [u.strip().lstrip(">") for u in who.splitlines() if u.strip()]

    return info


# ─── Public API ───────────────────────────────────────────────────────────────

def discover_server(
    ip: str,
    username: str,
    password: str = "",
    port: int = 22,
    timeout: int = 20,
) -> dict:
    """
    SSH into the target machine and collect all hardware/OS details.
    Returns a dict ready to populate the server onboarding form.
    Raises an exception with a human-readable message on failure.
    """
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

    try:
        client.connect(
            hostname=ip,
            port=port,
            username=username,
            password=password or None,
            timeout=timeout,
            allow_agent=True,
            look_for_keys=True,
            banner_timeout=timeout,
            auth_timeout=timeout,
        )
    except paramiko.AuthenticationException:
        raise ValueError(f"Authentication failed for {username}@{ip}. Check your username/password.")
    except paramiko.ssh_exception.NoValidConnectionsError:
        raise ValueError(f"Cannot connect to {ip}:{port}. Is SSH running and the port reachable?")
    except TimeoutError:
        raise ValueError(f"Connection to {ip}:{port} timed out after {timeout}s.")
    except Exception as exc:
        raise ValueError(f"SSH connection failed: {exc}")

    try:
        os_type = _detect_os(client)
        if os_type == "linux":
            return _discover_linux(client, ip)
        else:
            return _discover_windows(client, ip)
    finally:
        client.close()
