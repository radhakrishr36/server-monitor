#!/bin/bash
# Mice Lab Monitor Agent — Linux installer
# Run as root or with sudo: sudo bash install_linux.sh

set -e

AGENT_DIR="/opt/mice-lab-agent"
SERVICE_NAME="mice-lab-agent"

echo "=== Mice Lab Monitor Agent — Linux Install ==="

# 1. Check Python
if ! command -v python3 &>/dev/null; then
    echo "ERROR: python3 not found. Install it first (apt install python3 python3-pip)"
    exit 1
fi

# 2. Copy agent files
mkdir -p "$AGENT_DIR"
cp "$(dirname "$0")/monitor_agent.py" "$AGENT_DIR/"
cp "$(dirname "$0")/requirements.txt" "$AGENT_DIR/"

if [ ! -f "$AGENT_DIR/config.json" ]; then
    cp "$(dirname "$0")/config.example.json" "$AGENT_DIR/config.json"
    echo ""
    echo ">>> ACTION REQUIRED: Edit $AGENT_DIR/config.json with your server details <<<"
    echo ""
fi

# 3. Install Python dependencies
python3 -m pip install -r "$AGENT_DIR/requirements.txt" --quiet

# 4. Create systemd service
cat > "/etc/systemd/system/${SERVICE_NAME}.service" << EOF
[Unit]
Description=Mice Lab Server Monitor Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 ${AGENT_DIR}/monitor_agent.py --config ${AGENT_DIR}/config.json
Restart=always
RestartSec=30
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable "$SERVICE_NAME"

echo ""
echo "Installation complete!"
echo ""
echo "Next steps:"
echo "  1. Edit $AGENT_DIR/config.json with server_id, agent_token, and backend_url"
echo "  2. Start the agent:  sudo systemctl start $SERVICE_NAME"
echo "  3. Check status:     sudo systemctl status $SERVICE_NAME"
echo "  4. View logs:        sudo journalctl -u $SERVICE_NAME -f"
