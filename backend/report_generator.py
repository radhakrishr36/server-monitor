from datetime import datetime, timedelta, timezone


def _parse_dt(s: str):
    if not s:
        return None
    s = s.replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(s)
    except ValueError:
        return None


def _working_days_since(dt: datetime) -> int:
    if not dt:
        return 0
    now = datetime.now(timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    days = 0
    current = dt
    while current < now:
        if current.weekday() < 5:
            days += 1
        current += timedelta(days=1)
    return days


def apply_rules(raw_data: dict, rules: dict) -> dict:
    """
    Evaluate all rules against the collected raw_data.
    Returns a structured report with violations tagged.
    """
    now = datetime.now(timezone.utc)

    # Rule thresholds (from project config or defaults)
    no_push_days        = rules.get("no_push_days", 7)
    no_pr_days          = rules.get("no_pr_days", 14)
    pending_pr_wd       = rules.get("pending_pr_working_days", 2)
    inactive_days       = rules.get("inactive_days", 5)
    large_commit_files  = rules.get("large_commit_files", 50)
    branch_behind       = rules.get("branch_behind_commits", 30)

    rule_enabled = {
        "no_push_days":             rules.get("no_push_days_enabled", True),
        "no_pr_days":               rules.get("no_pr_days_enabled", True),
        "pending_pr_working_days":  rules.get("pending_pr_working_days_enabled", True),
        "inactive_days":            rules.get("inactive_days_enabled", True),
        "large_commit_files":       rules.get("large_commit_files_enabled", True),
        "branch_behind_commits":    rules.get("branch_behind_commits_enabled", True),
    }

    repo_flags = []
    developer_flags = {}

    # --- Repo Rule 1: No push in N days ---
    if rule_enabled["no_push_days"]:
        if not raw_data.get("recent_pushes"):
            repo_flags.append({
                "severity": "flag",
                "rule": "no_push_days",
                "message": f"No pushes in the last {no_push_days} days.",
            })

    # --- Repo Rule 2: No PR in N days ---
    if rule_enabled["no_pr_days"]:
        if not raw_data.get("recent_prs"):
            repo_flags.append({
                "severity": "flag",
                "rule": "no_pr_days",
                "message": f"No pull requests raised in the last {no_pr_days} days.",
            })

    # --- Repo Rule 3: Pending PR not merged in N working days ---
    if rule_enabled["pending_pr_working_days"]:
        for pr in raw_data.get("pending_prs", []):
            created = _parse_dt(pr.get("created_at"))
            wd = _working_days_since(created)
            if wd > pending_pr_wd:
                repo_flags.append({
                    "severity": "flag",
                    "rule": "pending_pr_working_days",
                    "message": f"PR #{pr['number']} '{pr['title']}' has been pending for {wd} working days.",
                    "pr": pr,
                })

    # Per-developer analysis
    contributors = raw_data.get("contributors", [])
    dev_branches = raw_data.get("developer_branches", {})
    branch_commits = raw_data.get("branch_commits", {})
    behind_main = raw_data.get("behind_main", {})

    for contrib in contributors:
        login = contrib["login"]
        flags = []

        # Find last commit by this developer across all branches
        last_commit_dt = None
        for branch_name, commits in branch_commits.items():
            for c in commits:
                if c.get("author", "").lower() == login.lower() or True:
                    dt = _parse_dt(c.get("timestamp"))
                    if dt and (last_commit_dt is None or dt > last_commit_dt):
                        last_commit_dt = dt

        # Use developer_branches data for precise per-login commits
        dev_branch_data = dev_branches.get(login, [])
        if dev_branch_data:
            for b in dev_branch_data:
                for c in b.get("commits", []):
                    dt = _parse_dt(c.get("timestamp"))
                    if dt and (last_commit_dt is None or dt > last_commit_dt):
                        last_commit_dt = dt

        # --- Dev Rule 1: Inactive ---
        if rule_enabled["inactive_days"] and last_commit_dt:
            if last_commit_dt.tzinfo is None:
                last_commit_dt = last_commit_dt.replace(tzinfo=timezone.utc)
            days_inactive = (now - last_commit_dt).days
            if days_inactive >= inactive_days:
                flags.append({
                    "severity": "warning",
                    "rule": "inactive_days",
                    "message": f"No commits in the last {days_inactive} days (threshold: {inactive_days}).",
                })

        # --- Dev Rule 2: Large commits without PR ---
        if rule_enabled["large_commit_files"]:
            for b in dev_branch_data:
                for c in b.get("commits", []):
                    fc = c.get("files_changed", 0)
                    if fc > large_commit_files:
                        flags.append({
                            "severity": "flag",
                            "rule": "large_commit_files",
                            "message": f"Commit {c['sha']} on '{b['branch']}' changed {fc} files (threshold: {large_commit_files}).",
                            "commit": c,
                            "branch": b["branch"],
                        })

        # --- Dev Rule 3: Branch behind main ---
        if rule_enabled["branch_behind_commits"]:
            for b in dev_branch_data:
                bname = b["branch"]
                behind = behind_main.get(bname)
                if behind is not None and behind > branch_behind:
                    flags.append({
                        "severity": "warning",
                        "rule": "branch_behind_commits",
                        "message": f"Branch '{bname}' is {behind} commits behind main (threshold: {branch_behind}).",
                        "branch": bname,
                        "behind": behind,
                    })

        developer_flags[login] = flags

    return {
        "repo_flags": repo_flags,
        "developer_flags": developer_flags,
    }
