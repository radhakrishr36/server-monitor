import secrets
from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, Text, Boolean, Float, ForeignKey
from sqlalchemy.orm import relationship
from database import Base


class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    status = Column(String(50), default="yet-to-start")
    committed_start_date = Column(String(20))
    committed_end_date = Column(String(20))
    repository_url = Column(String(500))
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    env_vars = relationship("EnvironmentVariable", back_populates="project", cascade="all, delete-orphan")
    rules = relationship("ProjectRule", back_populates="project", cascade="all, delete-orphan")
    reports = relationship("Report", back_populates="project", cascade="all, delete-orphan")


class EnvironmentVariable(Base):
    __tablename__ = "environment_variables"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    variable_name = Column(String(255))
    value = Column(Text)

    project = relationship("Project", back_populates="env_vars")


DEFAULT_RULES = [
    {"rule_type": "repo",      "rule_name": "no_push_days",          "threshold": 7,  "enabled": True},
    {"rule_type": "repo",      "rule_name": "no_pr_days",            "threshold": 14, "enabled": True},
    {"rule_type": "repo",      "rule_name": "pending_pr_working_days","threshold": 2,  "enabled": True},
    {"rule_type": "developer", "rule_name": "inactive_days",         "threshold": 5,  "enabled": True},
    {"rule_type": "developer", "rule_name": "large_commit_files",    "threshold": 50, "enabled": True},
    {"rule_type": "developer", "rule_name": "branch_behind_commits", "threshold": 30, "enabled": True},
]


class ProjectRule(Base):
    __tablename__ = "project_rules"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    rule_type = Column(String(50))
    rule_name = Column(String(100))
    threshold = Column(Float)
    enabled = Column(Boolean, default=True)

    project = relationship("Project", back_populates="rules")


class Report(Base):
    __tablename__ = "reports"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    generated_at = Column(DateTime, default=datetime.utcnow)
    repo_data = Column(Text)
    developer_data = Column(Text)

    project = relationship("Project", back_populates="reports")


# ─── Server Monitor Models ────────────────────────────────────────────────────

class Server(Base):
    __tablename__ = "servers"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    ip_address = Column(String(100), nullable=False)
    os_type = Column(String(50))          # Windows / Linux
    os_version = Column(String(255))
    ram_gb = Column(Float)
    cpu_cores = Column(Integer)
    cpu_model = Column(String(255))
    has_gpu = Column(Boolean, default=False)
    gpu_model = Column(String(255))
    storage_gb = Column(Float)
    storage_type = Column(String(50))     # HDD / SSD / NVMe
    description = Column(Text)
    team_emails = Column(Text)            # JSON list of email addresses
    agent_token = Column(String(64), unique=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    last_seen = Column(DateTime)

    metrics = relationship("ServerMetrics", back_populates="server", cascade="all, delete-orphan")
    alert_configs = relationship("AlertConfig", back_populates="server", cascade="all, delete-orphan")
    alerts = relationship("ServerAlert", back_populates="server", cascade="all, delete-orphan")


class ServerMetrics(Base):
    __tablename__ = "server_metrics"
    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, ForeignKey("servers.id"))
    recorded_at = Column(DateTime, default=datetime.utcnow)
    cpu_usage = Column(Float)
    ram_usage = Column(Float)
    ram_used_gb = Column(Float)
    storage_usage = Column(Float)
    storage_used_gb = Column(Float)
    gpu_usage = Column(Float)
    gpu_vram_usage = Column(Float)
    gpu_temperature = Column(Float)
    network_sent_mbps = Column(Float)
    network_recv_mbps = Column(Float)
    logged_in_users = Column(Text)        # JSON list of usernames
    last_logout_user = Column(String(255))
    last_logout_time = Column(DateTime)
    uptime_seconds = Column(Integer)

    server = relationship("Server", back_populates="metrics")


DEFAULT_ALERT_CONFIGS = [
    {"metric_type": "cpu",     "warning_threshold": 80.0, "critical_threshold": 90.0},
    {"metric_type": "ram",     "warning_threshold": 80.0, "critical_threshold": 90.0},
    {"metric_type": "storage", "warning_threshold": 80.0, "critical_threshold": 90.0},
    {"metric_type": "gpu",     "warning_threshold": 80.0, "critical_threshold": 90.0},
]


class AlertConfig(Base):
    __tablename__ = "alert_configs"
    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, ForeignKey("servers.id"))
    metric_type = Column(String(50))      # cpu / ram / storage / gpu
    warning_threshold = Column(Float, default=80.0)
    critical_threshold = Column(Float, default=90.0)
    enabled = Column(Boolean, default=True)
    notification_emails = Column(Text)    # JSON list
    teams_webhook_url = Column(Text)

    server = relationship("Server", back_populates="alert_configs")


class ServerAlert(Base):
    __tablename__ = "server_alerts"
    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, ForeignKey("servers.id"))
    metric_type = Column(String(50))
    alert_level = Column(String(20))      # warning / critical
    metric_value = Column(Float)
    threshold = Column(Float)
    message = Column(Text)
    notified = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    server = relationship("Server", back_populates="alerts")
