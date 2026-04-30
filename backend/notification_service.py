"""Notification service for server monitor alerts (email + Microsoft Teams)."""

import os
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

import requests


def send_teams_alert(webhook_url: str, server_name: str, metric_type: str,
                     level: str, value: float, threshold: float) -> bool:
    if not webhook_url:
        return False
    color = "FF0000" if level == "critical" else "FFA500"
    icon = "🚨" if level == "critical" else "⚠️"
    payload = {
        "@type": "MessageCard",
        "@context": "http://schema.org/extensions",
        "themeColor": color,
        "summary": f"Server Alert: {server_name}",
        "sections": [{
            "activityTitle": f"{icon} Server Monitor — {level.upper()} Alert",
            "activitySubtitle": server_name,
            "facts": [
                {"name": "Server",        "value": server_name},
                {"name": "Metric",        "value": metric_type.upper()},
                {"name": "Current Value", "value": f"{value:.1f}%"},
                {"name": "Threshold",     "value": f"{threshold:.1f}%"},
                {"name": "Level",         "value": level.upper()},
            ],
            "markdown": True,
        }],
    }
    try:
        r = requests.post(webhook_url, json=payload, timeout=10)
        return r.status_code in (200, 202)
    except Exception:
        return False


def send_email_alert(recipients: list[str], server_name: str, metric_type: str,
                     level: str, value: float, threshold: float) -> bool:
    if not recipients:
        return False
    smtp_host = os.getenv("SMTP_HOST")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER")
    smtp_pass = os.getenv("SMTP_PASSWORD")
    smtp_from = os.getenv("SMTP_FROM", smtp_user)

    if not smtp_host or not smtp_user:
        return False

    icon = "🚨" if level == "critical" else "⚠️"
    subject = f"{icon} [{level.upper()}] {server_name} — {metric_type.upper()} at {value:.1f}%"
    body = f"""Server Monitoring Alert
{'=' * 40}

Server   : {server_name}
Metric   : {metric_type.upper()}
Value    : {value:.1f}%
Threshold: {threshold:.1f}%
Level    : {level.upper()}

Please log in to the Server Monitor dashboard and investigate immediately.

— Mice Lab Monitor
"""
    try:
        msg = MIMEMultipart()
        msg["Subject"] = subject
        msg["From"] = smtp_from
        msg["To"] = ", ".join(recipients)
        msg.attach(MIMEText(body, "plain"))
        with smtplib.SMTP(smtp_host, smtp_port) as srv:
            srv.starttls()
            srv.login(smtp_user, smtp_pass)
            srv.sendmail(smtp_from, recipients, msg.as_string())
        return True
    except Exception:
        return False


def dispatch_alert(server_name: str, metric_type: str, level: str,
                   value: float, threshold: float,
                   emails: list[str], teams_url: str) -> dict:
    """Fire both Teams and email notifications. Returns a status dict."""
    teams_ok = send_teams_alert(teams_url, server_name, metric_type, level, value, threshold)
    email_ok = send_email_alert(emails, server_name, metric_type, level, value, threshold)
    return {"teams": teams_ok, "email": email_ok}
