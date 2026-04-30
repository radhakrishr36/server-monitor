import re
import requests
from datetime import datetime, timedelta, timezone


def parse_bitbucket_url(url: str):
    patterns = [
        r"bitbucket\.org[:/]([^/]+)/([^/.]+?)(?:\.git)?$",
        r"bitbucket\.org/([^/]+)/([^/]+)",
    ]
    for pat in patterns:
        m = re.search(pat, url)
        if m:
            return m.group(1), m.group(2)
    raise ValueError(f"Cannot parse Bitbucket URL: {url}")


class BitbucketService:
    BASE = "https://api.bitbucket.org/2.0"

    def __init__(self, token=None, username=None, app_password=None):
        self.session = requests.Session()
        self.session.headers["Accept"] = "application/json"
        self._token = None

        if username and (app_password or token):
            # App Password or token+username → HTTP Basic Auth
            self.session.auth = (username, app_password or token)
        elif token:
            # Repository / Workspace Access Token.
            # Bitbucket supports both Bearer and x-token-auth Basic for these.
            # We try Bearer first; _get() falls back to x-token-auth on 401.
            self.session.headers["Authorization"] = f"Bearer {token}"
            self._token = token

    def _get(self, path, params=None):
        resp = self.session.get(f"{self.BASE}{path}", params=params, timeout=30)

        # Bitbucket access tokens sometimes require x-token-auth Basic instead of Bearer
        if resp.status_code == 401 and self._token:
            fallback = requests.Session()
            fallback.headers["Accept"] = "application/json"
            fallback.auth = ("x-token-auth", self._token)
            resp = fallback.get(f"{self.BASE}{path}", params=params, timeout=30)
            if resp.status_code == 200:
                # Switch this session to the working auth method permanently
                self.session.headers.pop("Authorization", None)
                self.session.auth = ("x-token-auth", self._token)
                self._token = None  # no longer need fallback

        resp.raise_for_status()
        return resp.json()

    def _get_all(self, path, params=None, max_pages=10):
        params = dict(params or {})
        params.setdefault("pagelen", 100)
        results = []
        url = f"{self.BASE}{path}"
        for _ in range(max_pages):
            resp = self.session.get(url, params=params, timeout=30)
            resp.raise_for_status()
            data = resp.json()
            results.extend(data.get("values", []))
            url = data.get("next")
            if not url:
                break
            params = {}  # next URL already has all params encoded
        return results

    def _get_recent_commits(self, workspace, repo_slug, since_dt, branch=None, max_pages=5):
        """Fetch commits newer than since_dt (commits are reverse-chronological)."""
        results = []
        url = f"{self.BASE}/repositories/{workspace}/{repo_slug}/commits"
        params = {"pagelen": 100}
        if branch:
            params["include"] = branch
        for _ in range(max_pages):
            resp = self.session.get(url, params=params, timeout=30)
            resp.raise_for_status()
            data = resp.json()
            done = False
            for c in data.get("values", []):
                cdt = datetime.fromisoformat(c["date"].replace("Z", "+00:00"))
                if cdt < since_dt:
                    done = True
                    break
                results.append(c)
            if done or not data.get("next"):
                break
            url = data.get("next")
            params = {}
        return results

    def _get_prs(self, workspace, repo_slug, state, max_pages=10):
        """Fetch PRs for a given state. Raises on non-recoverable errors."""
        pr_path = f"/repositories/{workspace}/{repo_slug}/pullrequests"
        # Try with pagelen=50 first — some repos fail at pagelen=100 for PRs
        try:
            results = []
            url = f"{self.BASE}{pr_path}"
            params = {"state": state, "pagelen": 50}
            for _ in range(max_pages):
                resp = self.session.get(url, params=params, timeout=30)
                resp.raise_for_status()
                data = resp.json()
                results.extend(data.get("values", []))
                url = data.get("next")
                if not url:
                    break
                params = {}
            return results
        except Exception:
            raise

    def _commit_to_dict(self, c):
        user = c.get("author", {}).get("user", {})
        author = (
            user.get("display_name")
            or user.get("nickname")
            or c.get("author", {}).get("raw", "").split("<")[0].strip()
            or "Unknown"
        )
        return {
            "sha": c["hash"][:7],
            "message": c["message"].split("\n")[0],
            "author": author,
            "timestamp": c["date"],
        }

    def _author_login(self, c):
        user = c.get("author", {}).get("user", {})
        return user.get("nickname") or user.get("display_name") or c.get("author", {}).get("raw", "").split("<")[0].strip() or "unknown"

    def collect_report_data(self, workspace, repo_slug):
        now = datetime.now(timezone.utc)
        one_week_ago  = now - timedelta(days=7)
        two_weeks_ago = now - timedelta(days=14)

        repo_info = self._get(f"/repositories/{workspace}/{repo_slug}")
        branches  = self._get_all(f"/repositories/{workspace}/{repo_slug}/refs/branches")
        main_branch = repo_info.get("mainbranch", {}).get("name", "main")

        # Commits per branch (last 50)
        branch_commits = {}
        for b in branches:
            bname = b["name"]
            raw = self._get_all(
                f"/repositories/{workspace}/{repo_slug}/commits",
                {"include": bname},
                max_pages=1,
            )[:50]
            branch_commits[bname] = [self._commit_to_dict(c) for c in raw]

        # Recent pushes: commits in last 7 days across default branch
        recent_raw    = self._get_recent_commits(workspace, repo_slug, one_week_ago, branch=main_branch)
        recent_pushes = [self._commit_to_dict(c) for c in recent_raw]

        # Contributors: unique authors from main branch commits
        main_commits = self._get_all(
            f"/repositories/{workspace}/{repo_slug}/commits",
            {"include": main_branch},
            max_pages=5,
        )
        seen = {}
        for c in main_commits:
            login = self._author_login(c)
            if login not in seen:
                user = c.get("author", {}).get("user", {})
                avatar = (
                    user.get("links", {}).get("avatar", {}).get("href")
                    or f"https://secure.gravatar.com/avatar/{login}?d=identicon&s=48"
                )
                seen[login] = {"login": login, "avatar_url": avatar, "contributions": 0}
            seen[login]["contributions"] += 1
        contributors = list(seen.values())

        # Pull requests — wrapped in try/except because some repos have PRs disabled
        # or the token may not have PR read permissions.
        two_weeks_str = two_weeks_ago.isoformat()
        pending_prs, recent_prs = [], []
        pr_error = None

        try:
            pending_prs = self._get_prs(workspace, repo_slug, "OPEN")

            # Fetch recent closed PRs and filter client-side (avoids q-syntax issues)
            merged_raw   = self._get_prs(workspace, repo_slug, "MERGED",  max_pages=2)
            declined_raw = self._get_prs(workspace, repo_slug, "DECLINED", max_pages=2)

            all_recent_raw = pending_prs + merged_raw + declined_raw
            recent_prs = [pr for pr in all_recent_raw if pr.get("created_on", "") >= two_weeks_str]
        except Exception as e:
            pr_error = str(e)  # stored in report so the UI can surface it

        def pr_dict(pr):
            return {
                "number":     pr["id"],
                "title":      pr["title"],
                "author":     pr["author"]["display_name"],
                "created_at": pr["created_on"],
                "state":      pr["state"].lower(),
                "url":        pr["links"]["html"]["href"],
            }

        # Per-developer branch history (filter already-fetched commits by author)
        developer_branches = {}
        for contrib in contributors:
            login = contrib["login"]
            dev_data = []
            for bname, commits in branch_commits.items():
                dev_commits = [c for c in commits if login.lower() in c["author"].lower()]
                if dev_commits:
                    dev_data.append({"branch": bname, "commits": dev_commits})
            developer_branches[login] = dev_data

        # Behind main: commits in main not in branch
        behind_main = {main_branch: 0}
        for b in branches:
            bname = b["name"]
            if bname == main_branch:
                continue
            try:
                diff = self._get_all(
                    f"/repositories/{workspace}/{repo_slug}/commits",
                    {"include": main_branch, "exclude": bname},
                    max_pages=1,
                )
                behind_main[bname] = len(diff)
            except Exception:
                behind_main[bname] = None

        return {
            "platform": "bitbucket",
            "repo_info": {
                "name":           repo_info.get("slug", repo_slug),
                "full_name":      repo_info.get("full_name", f"{workspace}/{repo_slug}"),
                "created_at":     repo_info.get("created_on"),
                "default_branch": main_branch,
                "description":    repo_info.get("description", ""),
                "html_url":       repo_info.get("links", {}).get("html", {}).get("href", ""),
            },
            "branches":          [b["name"] for b in branches],
            "branch_commits":    branch_commits,
            "contributors":      contributors,
            "recent_pushes":     recent_pushes,
            "recent_prs":        [pr_dict(pr) for pr in recent_prs],
            "pending_prs":       [pr_dict(pr) for pr in pending_prs],
            "developer_branches": developer_branches,
            "behind_main":       behind_main,
            "collected_at":      now.isoformat(),
            "pr_fetch_error":    pr_error,
        }
