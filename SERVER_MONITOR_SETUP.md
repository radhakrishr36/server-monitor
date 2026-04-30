# Server Monitor — Setup & Operations Guide

## Overview

The Server Monitor module lets you track all Windows and Linux lab machines from a single dashboard. It monitors CPU, RAM, storage, and GPU usage in real time, sends alerts when thresholds are breached, and tracks who is logged in.

---

## Architecture

```
[Lab Machine]                        [Manager's Machine]
monitor_agent.py  ──HTTP POST──▶  Flask backend  ◀──  React frontend (browser)
(runs on server)                  (port 5000)          (port 3000)
```

The **agent** runs on each server and pushes metrics every 60 seconds (configurable).  
The **backend** stores metrics, evaluates alert thresholds, and fires notifications.  
The **frontend** shows live dashboards, history charts, and alert logs.

---

## Step 1 — Start the Backend & Frontend

These are unchanged from the repo monitor. From the project root:

```bash
# Terminal 1 — backend
cd backend
pip install -r requirements.txt
python app.py

# Terminal 2 — frontend
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` and click **Server Monitor** on the home screen.

---

## Step 2 — Onboard a Server

1. In the UI, go to **Server Monitor → Add Server**.
2. Fill in:
   - **Server Name** (e.g. `GPU-Server-01`)
   - **IP Address** (e.g. `192.168.1.105`)
   - **OS Type** (Linux / Windows)
   - **OS Version**, **RAM**, **CPU Cores**, **CPU Model**, **Storage**
   - Check **"This machine has a GPU"** and enter the GPU model if applicable
   - **Team Email Addresses** — comma-separated; used for critical alerts
3. Click **Add Server**.
4. The system generates a unique **Agent Token** — copy it from the *Overview* tab.

---

## Step 3 — Install the Agent on Each Server

### Linux (Ubuntu / Debian / CentOS)

```bash
# On the target server:
sudo apt install python3 python3-pip    # or yum install python3 python3-pip

# Copy the agent files (scp or rsync from your machine):
scp -r server_agent/ user@192.168.1.105:/tmp/mice-agent/

# On the target server:
cd /tmp/mice-agent
sudo bash install_linux.sh
```

The installer:
- Copies files to `/opt/mice-lab-agent/`
- Installs `psutil` and `requests`
- Creates a **systemd service** that starts on boot

Then edit the config:
```bash
sudo nano /opt/mice-lab-agent/config.json
```

```json
{
  "server_id": 3,
  "agent_token": "abc123...your_token_here...",
  "backend_url": "http://192.168.1.10:5000",
  "interval_seconds": 60
}
```

Start the agent:
```bash
sudo systemctl start mice-lab-agent
sudo systemctl status mice-lab-agent
sudo journalctl -u mice-lab-agent -f   # live logs
```

---

### Windows

```cmd
REM On the target Windows server (Run PowerShell as Administrator):

REM 1. Copy agent folder to the machine (USB / shared drive / network share)

REM 2. Run installer:
install_windows.bat
```

The installer:
- Copies files to `C:\mice-lab-agent\`
- Installs Python dependencies
- Registers a **Windows Task Scheduler** task that runs on system startup

Then edit `C:\mice-lab-agent\config.json`:
```json
{
  "server_id": 4,
  "agent_token": "abc123...your_token_here...",
  "backend_url": "http://192.168.1.10:5000",
  "interval_seconds": 60
}
```

Start manually (or reboot):
```cmd
python C:\mice-lab-agent\monitor_agent.py
```

---

## Step 4 — Configure Alert Thresholds

1. Open **Server Monitor → [click a server] → Config tab**.
2. For each metric (CPU, RAM, Storage, GPU):
   - **Warning threshold** — default **80%** (shows orange, no notification)
   - **Critical threshold** — default **90%** (shows red + sends notification)
3. Set **Email recipients** and/or **Microsoft Teams webhook URL**.
4. Click **Save Alert Config**.

Alerts are suppressed for 15 minutes after firing to avoid notification spam.

---

## Step 5 — Set Up Notifications

### Email (SMTP)

Set these environment variables **on the machine running the backend**:

```bash
export SMTP_HOST=smtp.gmail.com
export SMTP_PORT=587
export SMTP_USER=your-sender@gmail.com
export SMTP_PASSWORD=your-app-password
export SMTP_FROM=your-sender@gmail.com
```

For Gmail, use an **App Password** (not your normal password).  
For Office 365: `SMTP_HOST=smtp.office365.com`, `SMTP_PORT=587`.

### Microsoft Teams

1. In Teams, go to the channel you want → **⋯ → Connectors → Incoming Webhook → Configure**.
2. Name it `Mice Lab Monitor`, copy the webhook URL.
3. Paste it into the **Teams webhook URL** field in the alert config for each server.

---

## What the Agent Collects

| Metric              | Windows | Linux | GPU Server |
|---------------------|---------|-------|------------|
| CPU usage %         | ✅      | ✅    | ✅         |
| RAM usage %         | ✅      | ✅    | ✅         |
| Disk usage %        | ✅      | ✅    | ✅         |
| GPU usage %         | ✅      | ✅    | ✅ (nvidia) |
| GPU VRAM %          | ✅      | ✅    | ✅ (nvidia) |
| GPU temperature     | ✅      | ✅    | ✅ (nvidia) |
| Network throughput  | ✅      | ✅    | ✅         |
| Logged-in users     | ✅      | ✅    | ✅         |
| Last logout event   | ✅      | ✅    | ✅         |
| System uptime       | ✅      | ✅    | ✅         |

GPU metrics require an **NVIDIA GPU** with drivers installed (uses `nvidia-smi`).

---

## Alert Logic

```
metric value ≥ critical_threshold  →  red badge + Email + Teams notification
metric value ≥ warning_threshold   →  orange badge only (no notification)
metric value < warning_threshold   →  green / normal

Alerts are de-duplicated: same metric + level won't fire again for 15 minutes.
```

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Server shows "Offline" | Agent not running, or backend unreachable. Check `systemctl status mice-lab-agent` |
| No metrics in dashboard | Agent is running but can't POST. Check `backend_url` and firewall rules |
| 401 Unauthorized in agent logs | `agent_token` in config.json doesn't match — re-copy from the Overview tab |
| No email notifications | Check SMTP env vars are set on the backend machine |
| No GPU metrics | Machine must have an NVIDIA GPU with `nvidia-smi` accessible in PATH |
| Agent stops after reboot (Linux) | Run `sudo systemctl enable mice-lab-agent` |

---

## Additional Features

- **Multi-user tracking**: See who is currently logged in to each server in real time.
- **Last logout**: Agent detects when a user logs out and records the username + time.
- **24h history charts**: CPU, RAM, Storage, and GPU trends over the last 24 hours.
- **Alert history**: Full log of every warning and critical alert with timestamps.
- **Per-server alert config**: Each server can have different thresholds and notification targets.
- **Offline detection**: A server is marked offline if no metrics arrive within 5 minutes.

---

## FAQ

**Q: Can I monitor machines that aren't on the same LAN?**  
A: Yes — expose the backend on a port accessible from the server (VPN recommended), or use an HTTPS reverse proxy (nginx/Caddy).

**Q: How do I change the polling interval?**  
A: Edit `interval_seconds` in `config.json` on each server and restart the agent.

**Q: What if a server has multiple disks?**  
A: The agent currently reports the primary disk (C:\ on Windows, / on Linux). For multi-disk monitoring, contact the team to extend the agent.

**Q: How long is history kept?**  
A: All metrics are stored in the SQLite database indefinitely. To prune old data, run:
```sql
DELETE FROM server_metrics WHERE recorded_at < datetime('now', '-30 days');
```
