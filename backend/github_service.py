import re
import requests
from datetime import datetime, timedelta, timezone


def parse_repo_url(url: str):
    """Extract owner and repo name from a GitHub URL."""
    patterns = [
        r"github\.com[:/]([^/]+)/([^/.]+?)(?:\.git)?$",
        r"github\.com/([^/]+)/([^/]+)",
    ]
    for pat in patterns:
        m = re.search(pat, url)
        if m:
            return m.group(1), m.group(2)
    raise ValueError(f"Cannot parse GitHub URL: {url}")


class GitHubService:
    BASE = "https://api.github.com"

    def __init__(self, token: str):
        self.session = requests.Session()
        self.session.headers.update({
            "Authorization": f"token {token}",
            "Accept": "application/vnd.github.v3+json",
            "X-GitHub-Api-Version": "2022-11-28",
        })

    def _get(self, path: str, params: dict = None):
        resp = self.session.get(f"{self.BASE}{path}", params=params, timeout=30)
        resp.raise_for_status()
        return resp.json()

    def _get_all(self, path: str, params: dict = None, max_pages: int = 10):
        params = dict(params or {})
        params.setdefault("per_page", 100)
        results = []
        for page in range(1, max_pages + 1):
            params["page"] = page
            data = self._get(path, params)
            if not data:
                break
            results.extend(data)
            if len(data) < params["per_page"]:
                break
        return results

    def get_repo(self, owner, repo):
        return self._get(f"/repos/{owner}/{repo}")

    def get_branches(self, owner, repo):
        return self._get_all(f"/repos/{owner}/{repo}/branches")

    def get_commits(self, owner, repo, sha=None, author=None, since=None):
        params = {}
        if sha:
            params["sha"] = sha
        if author:
            params["author"] = author
        if since:
            params["since"] = since
        return self._get_all(f"/repos/{owner}/{repo}/commits", params)

    def get_contributors(self, owner, repo):
        return self._get_all(f"/repos/{owner}/{repo}/contributors")

    def get_pull_requests(self, owner, repo, state="all"):
        return self._get_all(f"/repos/{owner}/{repo}/pulls", {"state": state})

    def get_compare(self, owner, repo, base, head):
        try:
            return self._get(f"/repos/{owner}/{repo}/compare/{base}...{head}")
        except Exception:
            return None

    def collect_report_data(self, owner, repo):
        now = datetime.now(timezone.utc)
        one_week_ago = (now - timedelta(days=7)).isoformat()
        two_weeks_ago = (now - timedelta(days=14)).isoformat()

        repo_info = self.get_repo(owner, repo)
        branches = self.get_branches(owner, repo)
        contributors = self.get_contributors(owner, repo)
        all_prs = self.get_pull_requests(owner, repo, state="all")

        # Commits per branch (last 50 per branch)
        branch_commits = {}
        for branch in branches:
            commits = self.get_commits(owner, repo, sha=branch["name"])
            branch_commits[branch["name"]] = [
                {
                    "sha": c["sha"][:7],
                    "message": c["commit"]["message"].split("\n")[0],
                    "author": c["commit"]["author"]["name"],
                    "timestamp": c["commit"]["author"]["date"],
                }
                for c in commits[:50]
            ]

        # Recent pushes (commits in last 7 days across default branch)
        recent_pushes = self.get_commits(owner, repo, since=one_week_ago)

        # PRs in last 2 weeks
        recent_prs = [
            pr for pr in all_prs
            if pr.get("created_at", "") >= two_weeks_ago
        ]

        # Pending PRs
        pending_prs = [pr for pr in all_prs if pr["state"] == "open"]

        # Per-developer branch history
        developer_branches = {}
        for contributor in contributors:
            login = contributor["login"]
            dev_commits = []
            for branch in branches:
                commits = self.get_commits(owner, repo, sha=branch["name"], author=login)
                if commits:
                    dev_commits.append({
                        "branch": branch["name"],
                        "commits": [
                            {
                                "sha": c["sha"][:7],
                                "message": c["commit"]["message"].split("\n")[0],
                                "timestamp": c["commit"]["author"]["date"],
                                "files_changed": c.get("stats", {}).get("total", 0),
                            }
                            for c in commits[:30]
                        ],
                    })
            developer_branches[login] = dev_commits

        # Behind-main calculation
        main_branch = repo_info.get("default_branch", "main")
        behind_main = {}
        for branch in branches:
            if branch["name"] == main_branch:
                behind_main[branch["name"]] = 0
                continue
            cmp = self.get_compare(owner, repo, branch["name"], main_branch)
            behind_main[branch["name"]] = cmp["behind_by"] if cmp else None

        return {
            "repo_info": {
                "name": repo_info["name"],
                "full_name": repo_info["full_name"],
                "created_at": repo_info["created_at"],
                "default_branch": repo_info.get("default_branch", "main"),
                "description": repo_info.get("description", ""),
                "html_url": repo_info["html_url"],
            },
            "branches": [b["name"] for b in branches],
            "branch_commits": branch_commits,
            "contributors": [
                {"login": c["login"], "avatar_url": c["avatar_url"], "contributions": c["contributions"]}
                for c in contributors
            ],
            "recent_pushes": [
                {
                    "sha": c["sha"][:7],
                    "message": c["commit"]["message"].split("\n")[0],
                    "author": c["commit"]["author"]["name"],
                    "timestamp": c["commit"]["author"]["date"],
                }
                for c in recent_pushes
            ],
            "recent_prs": [
                {
                    "number": pr["number"],
                    "title": pr["title"],
                    "author": pr["user"]["login"],
                    "created_at": pr["created_at"],
                    "state": pr["state"],
                    "url": pr["html_url"],
                }
                for pr in recent_prs
            ],
            "pending_prs": [
                {
                    "number": pr["number"],
                    "title": pr["title"],
                    "author": pr["user"]["login"],
                    "created_at": pr["created_at"],
                    "url": pr["html_url"],
                }
                for pr in pending_prs
            ],
            "developer_branches": developer_branches,
            "behind_main": behind_main,
            "collected_at": now.isoformat(),
        }
