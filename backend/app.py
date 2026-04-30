import json
import secrets
from datetime import datetime, timedelta
from flask import Flask, request, jsonify
from flask_cors import CORS
from sqlalchemy.orm import Session

from database import engine, init_db, SessionLocal
from models import (
    Project, EnvironmentVariable, ProjectRule, Report, DEFAULT_RULES,
    Server, ServerMetrics, AlertConfig, ServerAlert, DEFAULT_ALERT_CONFIGS,
)
from github_service import GitHubService, parse_repo_url as parse_github_url
from bitbucket_service import BitbucketService, parse_bitbucket_url
from report_generator import apply_rules
from notification_service import dispatch_alert
from discovery_service import discover_server as _ssh_discover

app = Flask(__name__)
CORS(app)

init_db()


def get_db() -> Session:
    return SessionLocal()


def project_to_dict(p: Project):
    return {
        "id": p.id,
        "name": p.name,
        "status": p.status,
        "committed_start_date": p.committed_start_date,
        "committed_end_date": p.committed_end_date,
        "repository_url": p.repository_url,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


def get_project_rules_dict(project_id: int, db: Session):
    rows = db.query(ProjectRule).filter(ProjectRule.project_id == project_id).all()
    result = {}
    defaults = {r["rule_name"]: r for r in DEFAULT_RULES}
    # Start from defaults
    for r in DEFAULT_RULES:
        result[r["rule_name"]] = r["threshold"]
        result[f"{r['rule_name']}_enabled"] = r["enabled"]
    # Override with project-specific rules
    for row in rows:
        result[row.rule_name] = row.threshold
        result[f"{row.rule_name}_enabled"] = row.enabled
    return result


# ─── Projects ───────────────────────────────────────────────────────────────

@app.get("/api/projects")
def list_projects():
    db = get_db()
    try:
        projects = db.query(Project).all()
        return jsonify([project_to_dict(p) for p in projects])
    finally:
        db.close()


@app.post("/api/projects")
def create_project():
    db = get_db()
    try:
        data = request.json
        p = Project(
            name=data.get("name", "New Project"),
            status=data.get("status", "yet-to-start"),
            committed_start_date=data.get("committed_start_date"),
            committed_end_date=data.get("committed_end_date"),
            repository_url=data.get("repository_url"),
        )
        db.add(p)
        db.commit()
        db.refresh(p)
        return jsonify(project_to_dict(p)), 201
    finally:
        db.close()


@app.put("/api/projects/<int:project_id>")
def update_project(project_id):
    db = get_db()
    try:
        p = db.query(Project).filter(Project.id == project_id).first()
        if not p:
            return jsonify({"error": "Not found"}), 404
        data = request.json
        for field in ("name", "status", "committed_start_date", "committed_end_date", "repository_url"):
            if field in data:
                setattr(p, field, data[field])
        p.updated_at = datetime.utcnow()
        db.commit()
        return jsonify(project_to_dict(p))
    finally:
        db.close()


@app.delete("/api/projects/<int:project_id>")
def delete_project(project_id):
    db = get_db()
    try:
        p = db.query(Project).filter(Project.id == project_id).first()
        if not p:
            return jsonify({"error": "Not found"}), 404
        db.delete(p)
        db.commit()
        return jsonify({"ok": True})
    finally:
        db.close()


# ─── Bulk save (all projects at once) ───────────────────────────────────────

@app.post("/api/projects/bulk-save")
def bulk_save_projects():
    db = get_db()
    try:
        projects = request.json  # list of project dicts
        for data in projects:
            pid = data.get("id")
            if pid:
                p = db.query(Project).filter(Project.id == pid).first()
                if p:
                    for field in ("name", "status", "committed_start_date", "committed_end_date", "repository_url"):
                        if field in data:
                            setattr(p, field, data[field])
                    p.updated_at = datetime.utcnow()
            else:
                p = Project(
                    name=data.get("name", "New Project"),
                    status=data.get("status", "yet-to-start"),
                    committed_start_date=data.get("committed_start_date"),
                    committed_end_date=data.get("committed_end_date"),
                    repository_url=data.get("repository_url"),
                )
                db.add(p)
        db.commit()
        projects_out = db.query(Project).all()
        return jsonify([project_to_dict(p) for p in projects_out])
    finally:
        db.close()


# ─── Environment Variables ───────────────────────────────────────────────────

@app.get("/api/projects/<int:project_id>/envvars")
def get_envvars(project_id):
    db = get_db()
    try:
        rows = db.query(EnvironmentVariable).filter(EnvironmentVariable.project_id == project_id).all()
        return jsonify([{"id": r.id, "variable_name": r.variable_name, "value": r.value} for r in rows])
    finally:
        db.close()


@app.post("/api/projects/<int:project_id>/envvars")
def save_envvars(project_id):
    db = get_db()
    try:
        # Replace all env vars for this project
        db.query(EnvironmentVariable).filter(EnvironmentVariable.project_id == project_id).delete()
        for item in request.json:
            if item.get("variable_name") and item.get("value"):
                db.add(EnvironmentVariable(
                    project_id=project_id,
                    variable_name=item["variable_name"],
                    value=item["value"],
                ))
        db.commit()
        rows = db.query(EnvironmentVariable).filter(EnvironmentVariable.project_id == project_id).all()
        return jsonify([{"id": r.id, "variable_name": r.variable_name, "value": r.value} for r in rows])
    finally:
        db.close()


# ─── Rules ───────────────────────────────────────────────────────────────────

@app.get("/api/rules")
def get_all_rules():
    db = get_db()
    try:
        projects = db.query(Project).all()
        result = {}
        for p in projects:
            result[p.id] = {
                "project_name": p.name,
                "rules": get_project_rules_dict(p.id, db),
            }
        return jsonify({"defaults": DEFAULT_RULES, "projects": result})
    finally:
        db.close()


@app.get("/api/rules/<int:project_id>")
def get_rules(project_id):
    db = get_db()
    try:
        return jsonify({"defaults": DEFAULT_RULES, "overrides": get_project_rules_dict(project_id, db)})
    finally:
        db.close()


@app.put("/api/rules/<int:project_id>")
def save_rules(project_id):
    db = get_db()
    try:
        data = request.json  # list of {rule_name, rule_type, threshold, enabled}
        db.query(ProjectRule).filter(ProjectRule.project_id == project_id).delete()
        for item in data:
            db.add(ProjectRule(
                project_id=project_id,
                rule_type=item["rule_type"],
                rule_name=item["rule_name"],
                threshold=float(item["threshold"]),
                enabled=bool(item["enabled"]),
            ))
        db.commit()
        return jsonify({"ok": True, "overrides": get_project_rules_dict(project_id, db)})
    finally:
        db.close()


# ─── Reports ─────────────────────────────────────────────────────────────────

def _detect_platform(url: str) -> str:
    if "github.com" in url:
        return "github"
    if "bitbucket.org" in url:
        return "bitbucket"
    return "unknown"


def _find_token(env_rows, keywords):
    for row in env_rows:
        name = row.variable_name.lower()
        if any(k in name for k in keywords):
            return row.value
    return None


@app.post("/api/reports/<int:project_id>/generate")
def generate_report(project_id):
    db = get_db()
    try:
        p = db.query(Project).filter(Project.id == project_id).first()
        if not p:
            return jsonify({"error": "Project not found"}), 404
        if not p.repository_url:
            return jsonify({"error": "No repository URL configured"}), 400

        platform = _detect_platform(p.repository_url)
        if platform == "unknown":
            return jsonify({"error": "Repository URL must be a GitHub or Bitbucket URL"}), 400

        env_rows = db.query(EnvironmentVariable).filter(EnvironmentVariable.project_id == project_id).all()

        try:
            if platform == "github":
                token = _find_token(env_rows, ["github_token", "github", "token"])
                if not token:
                    return jsonify({"error": "No GitHub token found. Add an env var named GITHUB_TOKEN."}), 400
                owner, repo = parse_github_url(p.repository_url)
                svc = GitHubService(token)
                raw = svc.collect_report_data(owner, repo)

            else:  # bitbucket
                # Use specific keywords so we never accidentally treat BITBUCKET_USERNAME as a token
                token    = _find_token(env_rows, ["bitbucket_token", "bitbucket_access_token", "bitbucket_key"])
                username = _find_token(env_rows, ["bitbucket_username", "bitbucket_user"])
                password = _find_token(env_rows, ["bitbucket_app_password", "app_password", "bitbucket_password"])
                if not token and not (username and password):
                    return jsonify({
                        "error": (
                            "No Bitbucket credentials found. "
                            "Option A: add BITBUCKET_TOKEN (Repository/Workspace Access Token). "
                            "Option B: add both BITBUCKET_USERNAME and BITBUCKET_APP_PASSWORD."
                        )
                    }), 400
                workspace, repo_slug = parse_bitbucket_url(p.repository_url)
                svc = BitbucketService(token=token, username=username, app_password=password)
                raw = svc.collect_report_data(workspace, repo_slug)

        except ValueError as e:
            return jsonify({"error": str(e)}), 400
        except Exception as e:
            return jsonify({"error": f"{platform.capitalize()} API error: {str(e)}"}), 502

        rules_dict = get_project_rules_dict(project_id, db)
        violations = apply_rules(raw, rules_dict)

        report = Report(
            project_id=project_id,
            generated_at=datetime.utcnow(),
            repo_data=json.dumps({**raw, **violations}),
            developer_data=json.dumps(violations["developer_flags"]),
        )
        db.add(report)
        db.commit()
        db.refresh(report)

        return jsonify({
            "id": report.id,
            "generated_at": report.generated_at.isoformat(),
            "data": {**raw, **violations},
        })
    finally:
        db.close()


@app.get("/api/reports/<int:project_id>")
def get_latest_report(project_id):
    db = get_db()
    try:
        report = (
            db.query(Report)
            .filter(Report.project_id == project_id)
            .order_by(Report.generated_at.desc())
            .first()
        )
        if not report:
            return jsonify({"error": "No report found"}), 404
        return jsonify({
            "id": report.id,
            "generated_at": report.generated_at.isoformat(),
            "data": json.loads(report.repo_data),
        })
    finally:
        db.close()


@app.get("/api/reports/<int:project_id>/history")
def report_history(project_id):
    db = get_db()
    try:
        reports = (
            db.query(Report)
            .filter(Report.project_id == project_id)
            .order_by(Report.generated_at.desc())
            .limit(10)
            .all()
        )
        return jsonify([{"id": r.id, "generated_at": r.generated_at.isoformat()} for r in reports])
    finally:
        db.close()


# ─── Server Monitor ──────────────────────────────────────────────────────────

def _server_status(server: Server, latest: ServerMetrics | None) -> str:
    if server.last_seen is None:
        return "offline"
    if datetime.utcnow() - server.last_seen > timedelta(minutes=5):
        return "offline"
    if latest is None:
        return "online"
    critical = any([
        latest.cpu_usage     and latest.cpu_usage     >= 90,
        latest.ram_usage     and latest.ram_usage     >= 90,
        latest.storage_usage and latest.storage_usage >= 90,
    ])
    warning = any([
        latest.cpu_usage     and latest.cpu_usage     >= 80,
        latest.ram_usage     and latest.ram_usage     >= 80,
        latest.storage_usage and latest.storage_usage >= 80,
    ])
    return "critical" if critical else "warning" if warning else "online"


def _metrics_to_dict(m: ServerMetrics) -> dict:
    return {
        "id": m.id,
        "recorded_at": m.recorded_at.isoformat() if m.recorded_at else None,
        "cpu_usage": m.cpu_usage,
        "ram_usage": m.ram_usage,
        "ram_used_gb": m.ram_used_gb,
        "storage_usage": m.storage_usage,
        "storage_used_gb": m.storage_used_gb,
        "gpu_usage": m.gpu_usage,
        "gpu_vram_usage": m.gpu_vram_usage,
        "gpu_temperature": m.gpu_temperature,
        "network_sent_mbps": m.network_sent_mbps,
        "network_recv_mbps": m.network_recv_mbps,
        "logged_in_users": json.loads(m.logged_in_users) if m.logged_in_users else [],
        "last_logout_user": m.last_logout_user,
        "last_logout_time": m.last_logout_time.isoformat() if m.last_logout_time else None,
        "uptime_seconds": m.uptime_seconds,
    }


def _server_to_dict(s: Server, latest: ServerMetrics | None = None) -> dict:
    d = {
        "id": s.id,
        "name": s.name,
        "ip_address": s.ip_address,
        "os_type": s.os_type,
        "os_version": s.os_version,
        "ram_gb": s.ram_gb,
        "cpu_cores": s.cpu_cores,
        "cpu_model": s.cpu_model,
        "has_gpu": s.has_gpu,
        "gpu_model": s.gpu_model,
        "storage_gb": s.storage_gb,
        "storage_type": s.storage_type,
        "description": s.description,
        "team_emails": json.loads(s.team_emails) if s.team_emails else [],
        "agent_token": s.agent_token,
        "status": _server_status(s, latest),
        "created_at": s.created_at.isoformat() if s.created_at else None,
        "last_seen": s.last_seen.isoformat() if s.last_seen else None,
    }
    if latest:
        d["latest_metrics"] = _metrics_to_dict(latest)
    return d


def _get_latest_metrics(db: Session, server_id: int) -> ServerMetrics | None:
    return (
        db.query(ServerMetrics)
        .filter(ServerMetrics.server_id == server_id)
        .order_by(ServerMetrics.recorded_at.desc())
        .first()
    )


def _check_and_alert(db: Session, server: Server, metrics: ServerMetrics):
    """Evaluate alert configs and fire notifications if thresholds are crossed."""
    configs = db.query(AlertConfig).filter(AlertConfig.server_id == server.id).all()
    metric_map = {
        "cpu": metrics.cpu_usage,
        "ram": metrics.ram_usage,
        "storage": metrics.storage_usage,
        "gpu": metrics.gpu_usage,
    }
    for cfg in configs:
        if not cfg.enabled:
            continue
        value = metric_map.get(cfg.metric_type)
        if value is None:
            continue
        if value >= cfg.critical_threshold:
            level, threshold = "critical", cfg.critical_threshold
        elif value >= cfg.warning_threshold:
            level, threshold = "warning", cfg.warning_threshold
        else:
            continue

        # Suppress duplicate alerts within 15 minutes
        cutoff = datetime.utcnow() - timedelta(minutes=15)
        recent = db.query(ServerAlert).filter(
            ServerAlert.server_id == server.id,
            ServerAlert.metric_type == cfg.metric_type,
            ServerAlert.alert_level == level,
            ServerAlert.created_at >= cutoff,
        ).first()
        if recent:
            continue

        msg = f"{server.name}: {cfg.metric_type.upper()} at {value:.1f}% ({level})"
        alert = ServerAlert(
            server_id=server.id,
            metric_type=cfg.metric_type,
            alert_level=level,
            metric_value=value,
            threshold=threshold,
            message=msg,
        )
        db.add(alert)
        db.flush()

        # Resolve notification targets
        emails = json.loads(cfg.notification_emails) if cfg.notification_emails else []
        if not emails:
            emails = json.loads(server.team_emails) if server.team_emails else []
        teams_url = cfg.teams_webhook_url or ""

        dispatch_alert(server.name, cfg.metric_type, level, value, threshold, emails, teams_url)
        alert.notified = True


@app.post("/api/servers/discover")
def discover_server_details():
    """SSH into a remote machine and return its hardware/OS details."""
    data = request.json or {}
    ip       = (data.get("ip") or "").strip()
    username = (data.get("username") or "").strip()
    password = data.get("password", "")
    port     = int(data.get("port", 22))

    if not ip or not username:
        return jsonify({"error": "IP address and username are required."}), 400

    try:
        info = _ssh_discover(ip=ip, username=username, password=password, port=port)
        return jsonify(info)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": f"Discovery failed: {e}"}), 500


@app.get("/api/servers")
def list_servers():
    db = get_db()
    try:
        servers = db.query(Server).all()
        result = []
        for s in servers:
            latest = _get_latest_metrics(db, s.id)
            result.append(_server_to_dict(s, latest))
        return jsonify(result)
    finally:
        db.close()


@app.post("/api/servers")
def create_server():
    db = get_db()
    try:
        data = request.json
        token = secrets.token_hex(32)
        s = Server(
            name=data["name"],
            ip_address=data["ip_address"],
            os_type=data.get("os_type"),
            os_version=data.get("os_version"),
            ram_gb=data.get("ram_gb"),
            cpu_cores=data.get("cpu_cores"),
            cpu_model=data.get("cpu_model"),
            has_gpu=bool(data.get("has_gpu", False)),
            gpu_model=data.get("gpu_model"),
            storage_gb=data.get("storage_gb"),
            storage_type=data.get("storage_type"),
            description=data.get("description"),
            team_emails=json.dumps(data.get("team_emails", [])),
            agent_token=token,
        )
        db.add(s)
        db.flush()
        # Create default alert configs
        for cfg in DEFAULT_ALERT_CONFIGS:
            db.add(AlertConfig(server_id=s.id, **cfg))
        db.commit()
        db.refresh(s)
        return jsonify(_server_to_dict(s)), 201
    finally:
        db.close()


@app.get("/api/servers/<int:server_id>")
def get_server(server_id):
    db = get_db()
    try:
        s = db.query(Server).filter(Server.id == server_id).first()
        if not s:
            return jsonify({"error": "Not found"}), 404
        latest = _get_latest_metrics(db, server_id)
        return jsonify(_server_to_dict(s, latest))
    finally:
        db.close()


@app.put("/api/servers/<int:server_id>")
def update_server(server_id):
    db = get_db()
    try:
        s = db.query(Server).filter(Server.id == server_id).first()
        if not s:
            return jsonify({"error": "Not found"}), 404
        data = request.json
        for field in ("name", "ip_address", "os_type", "os_version", "ram_gb",
                      "cpu_cores", "cpu_model", "has_gpu", "gpu_model",
                      "storage_gb", "storage_type", "description"):
            if field in data:
                setattr(s, field, data[field])
        if "team_emails" in data:
            s.team_emails = json.dumps(data["team_emails"])
        db.commit()
        latest = _get_latest_metrics(db, server_id)
        return jsonify(_server_to_dict(s, latest))
    finally:
        db.close()


@app.delete("/api/servers/<int:server_id>")
def delete_server(server_id):
    db = get_db()
    try:
        s = db.query(Server).filter(Server.id == server_id).first()
        if not s:
            return jsonify({"error": "Not found"}), 404
        db.delete(s)
        db.commit()
        return jsonify({"ok": True})
    finally:
        db.close()


# ─── Server Metrics (agent endpoint) ─────────────────────────────────────────

@app.post("/api/servers/<int:server_id>/metrics")
def post_metrics(server_id):
    db = get_db()
    try:
        token = request.headers.get("X-Agent-Token", "")
        s = db.query(Server).filter(Server.id == server_id).first()
        if not s or s.agent_token != token:
            return jsonify({"error": "Unauthorized"}), 401

        data = request.json
        last_logout_time = None
        if data.get("last_logout_time"):
            try:
                last_logout_time = datetime.fromisoformat(
                    data["last_logout_time"].replace("Z", "+00:00")
                ).replace(tzinfo=None)
            except Exception:
                pass

        m = ServerMetrics(
            server_id=server_id,
            cpu_usage=data.get("cpu_usage"),
            ram_usage=data.get("ram_usage"),
            ram_used_gb=data.get("ram_used_gb"),
            storage_usage=data.get("storage_usage"),
            storage_used_gb=data.get("storage_used_gb"),
            gpu_usage=data.get("gpu_usage"),
            gpu_vram_usage=data.get("gpu_vram_usage"),
            gpu_temperature=data.get("gpu_temperature"),
            network_sent_mbps=data.get("network_sent_mbps"),
            network_recv_mbps=data.get("network_recv_mbps"),
            logged_in_users=data.get("logged_in_users", "[]"),
            last_logout_user=data.get("last_logout_user"),
            last_logout_time=last_logout_time,
            uptime_seconds=data.get("uptime_seconds"),
        )
        db.add(m)
        s.last_seen = datetime.utcnow()
        db.flush()
        _check_and_alert(db, s, m)
        db.commit()
        return jsonify({"ok": True})
    finally:
        db.close()


@app.get("/api/servers/<int:server_id>/metrics/latest")
def get_latest_metrics(server_id):
    db = get_db()
    try:
        m = _get_latest_metrics(db, server_id)
        if not m:
            return jsonify({"error": "No metrics yet"}), 404
        return jsonify(_metrics_to_dict(m))
    finally:
        db.close()


@app.get("/api/servers/<int:server_id>/metrics/history")
def get_metrics_history(server_id):
    db = get_db()
    try:
        hours = int(request.args.get("hours", 24))
        cutoff = datetime.utcnow() - timedelta(hours=hours)
        rows = (
            db.query(ServerMetrics)
            .filter(ServerMetrics.server_id == server_id, ServerMetrics.recorded_at >= cutoff)
            .order_by(ServerMetrics.recorded_at.asc())
            .all()
        )
        # Sample to max 120 points for chart performance
        if len(rows) > 120:
            step = len(rows) // 120
            rows = rows[::step]
        return jsonify([_metrics_to_dict(m) for m in rows])
    finally:
        db.close()


# ─── Alert Config ─────────────────────────────────────────────────────────────

def _alert_cfg_to_dict(c: AlertConfig) -> dict:
    return {
        "id": c.id,
        "server_id": c.server_id,
        "metric_type": c.metric_type,
        "warning_threshold": c.warning_threshold,
        "critical_threshold": c.critical_threshold,
        "enabled": c.enabled,
        "notification_emails": json.loads(c.notification_emails) if c.notification_emails else [],
        "teams_webhook_url": c.teams_webhook_url or "",
    }


@app.get("/api/servers/<int:server_id>/alert-config")
def get_alert_config(server_id):
    db = get_db()
    try:
        cfgs = db.query(AlertConfig).filter(AlertConfig.server_id == server_id).all()
        return jsonify([_alert_cfg_to_dict(c) for c in cfgs])
    finally:
        db.close()


@app.put("/api/servers/<int:server_id>/alert-config")
def save_alert_config(server_id):
    db = get_db()
    try:
        items = request.json  # list of alert config objects
        for item in items:
            cfg_id = item.get("id")
            if cfg_id:
                c = db.query(AlertConfig).filter(AlertConfig.id == cfg_id).first()
            else:
                c = db.query(AlertConfig).filter(
                    AlertConfig.server_id == server_id,
                    AlertConfig.metric_type == item["metric_type"],
                ).first()
            if not c:
                c = AlertConfig(server_id=server_id, metric_type=item["metric_type"])
                db.add(c)
            c.warning_threshold = float(item.get("warning_threshold", 80))
            c.critical_threshold = float(item.get("critical_threshold", 90))
            c.enabled = bool(item.get("enabled", True))
            c.notification_emails = json.dumps(item.get("notification_emails", []))
            c.teams_webhook_url = item.get("teams_webhook_url", "") or None
        db.commit()
        cfgs = db.query(AlertConfig).filter(AlertConfig.server_id == server_id).all()
        return jsonify([_alert_cfg_to_dict(c) for c in cfgs])
    finally:
        db.close()


# ─── Alert History ────────────────────────────────────────────────────────────

@app.get("/api/servers/<int:server_id>/alerts")
def get_server_alerts(server_id):
    db = get_db()
    try:
        limit = int(request.args.get("limit", 50))
        rows = (
            db.query(ServerAlert)
            .filter(ServerAlert.server_id == server_id)
            .order_by(ServerAlert.created_at.desc())
            .limit(limit)
            .all()
        )
        return jsonify([{
            "id": a.id,
            "metric_type": a.metric_type,
            "alert_level": a.alert_level,
            "metric_value": a.metric_value,
            "threshold": a.threshold,
            "message": a.message,
            "notified": a.notified,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        } for a in rows])
    finally:
        db.close()


if __name__ == "__main__":
    app.run(debug=True, port=5000)
