"""Check the documentation baseline with Python's standard library only."""

import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE_VERSIONS = {
    "019b1b38162d677434c12c99a0be4a0c20375cf9162a2607aa29e5131248a94d": "unchanged input",
    # Commit 92f3f8b replaced five personal paths with <repo-root>.
    "285ffdc1cb672557f35593d080847733dc6b3a67e1b6576acb5ffc710d21b278": "path-redacted input",
}


def check(condition, message):
    if not condition:
        raise SystemExit(f"FAIL: {message}")


def blocks(text, language):
    return re.findall(rf"^```{language}\n(.*?)\n```$", text, re.M | re.S)


def main():
    check(len(sys.argv) <= 2, "usage: verify_phase_0.py [original-plan]")
    paths = [ROOT / "AGENTS.md", ROOT / "README.md", *sorted(ROOT.glob("docs/**/*.md"))]
    pages = {}
    for path in paths:
        name = str(path.relative_to(ROOT))
        check(path.is_file(), f"missing {name}")
        body = pages[name] = path.read_text(encoding="utf-8")
        check(body.startswith("# ") or "<h1" in body[:500], f"{name} has no title")
        check(len(re.findall(r"^```", body, re.M)) % 2 == 0, f"open fence in {name}")
        prose = re.sub(r"^```.*?^```$", "", body, flags=re.M | re.S)
        for target in re.findall(r"\]\(([^)]+)\)", prose):
            if "://" not in target:
                check((path.parent / target.split("#")[0]).exists(), f"{name} links to {target}")

    plan = pages["docs/archive/IMPLEMENTATION_PLAN.md"]
    progress = pages["docs/archive/PROGRESS.md"]
    api = pages["docs/api/API_CONTRACT.md"]
    database = pages["docs/database/DATABASE_DESIGN.md"]
    phases = [str(i) for i in range(16)]
    check(re.findall(r"^## Phase (\d+) ", plan, re.M) == phases, "plan phase order")
    check(re.findall(r"^\| (\d+) \|", progress, re.M) == phases, "progress phase order")
    check(any(p.startswith("docs/decisions/") for p in pages), "missing decisions")
    requirements = pages["docs/REQUIREMENTS.md"]
    scores = re.findall(r"^\| (?:M\d|Engineering)[^|]*\| (\d+)", requirements, re.M)
    check(scores == ["10", "12", "20", "15", "10", "18", "15"], "evaluation points")
    check("docs/architecture/SYSTEM_DESIGN.md" in pages, "missing system design")
    diagrams = blocks("\n".join(pages.values()), "mermaid")
    check(len(diagrams) >= 12, "incomplete diagram inventory")
    examples = [json.loads(block) for block in blocks(api, "json")]
    check(len(examples) >= 9 and examples[0] == {"status": "ok"}, "health or examples")
    matrix = api.split("## Route and access matrix")[1].split("## Validation and errors")[0]
    operations = re.findall(r"^\| [^|]+ \| `((?:GET|POST|DELETE) /api/[^`]+)`", matrix, re.M)
    check(len(operations) == len(set(operations)), "duplicate HTTP route in matrix")
    for route in ("GET /api/metrics", "GET /api/auth/me", "GET /api/auth/admin/ping",
                  "POST /api/auth/admin/provision", "GET /api/matches/:id/chat",
                  "GET /api/matches/:id/commentary", "GET /api/matches/:id/summaries",
                  "GET /api/matches/:id/scorecard", "GET /api/feed/matches",
                  "POST /api/matches/:id/restart", "GET /api/ready",
                  "GET /api/push/public-key", "POST /api/push/subscriptions",
                  "DELETE /api/push/subscriptions"):
        check(route in operations, f"extension route missing: {route}")
    check(any("`POST /api/matches/:id/ask`" in line and "| Public" in line
              for line in matrix.splitlines()), "Ask must document public access")
    for operation in re.findall(r"^(?:GET|POST|DELETE) /api/\S+", api, re.M):
        check(operation in operations, f"HTTP example absent from matrix: {operation}")
    check(len(set(operations)) >= 10 and "/ws?matchId=demo&since=<seq>" in api, "API routes")
    assignment = pages["docs/ASSIGNMENT.md"]
    for operation in re.findall(r"`((?:GET|POST) /api/[^`]+)`", assignment):
        check(operation in operations, f"assignment route missing: {operation}")
    check("/ws?matchId=<id>&since=<seq>" in api, "general socket URL missing")
    auth_examples = [json.loads(value) for value in blocks(
        api.split("## Phase 3")[1].split("## Phase 5")[0], "json")]
    check(any(set(value) == {"email", "password"} for value in auth_examples),
          "assignment login body missing")
    history_examples = [json.loads(value) for value in blocks(
        api.split("## Phase 5")[1].split("## Phase 6")[0], "json")]
    check({"balls": []} in history_examples, "assignment ball-history envelope missing")
    answer_examples = [json.loads(value) for value in blocks(
        api.split("## Phase 11")[1], "json")]
    check(any(set(value) == {"answer"} and isinstance(value["answer"], str)
              for value in answer_examples), "assignment answer envelope missing")

    if len(sys.argv) == 2:
        data = Path(sys.argv[1]).read_bytes()
        version = SOURCE_VERSIONS.get(hashlib.sha256(data).hexdigest())
        check(version, "original plan changed")
        source = data.decode("utf-8")
        for heading in re.findall(r"^## Phase \d+ .+$", source, re.M):
            check(heading in plan, f"missing {heading}")
        intents = source.split("### Supported intents")[1].split("### AI guardrails")[0]
        for intent in re.findall(r"^\| ([A-Z_]+) \|", intents, re.M):
            check(f"`{intent}`" in requirements, f"missing {intent}")
        for group in blocks(source, "http"):
            for line in group.splitlines():
                if line:
                    check(line in operations, f"missing {line}")
        for example in blocks(source, "json"):
            check(example in blocks(api, "json"), f"changed example: {example[:50]}")
        check("/ws?matchId=demo&since=145" in api, "missing replay example")
        owners = ["balls", "predictions", "prediction_settlements",
                  "leaderboard_entries", "commentaries"]
        constraints = blocks(source, "sql")[0].split("\n\n")
        check(len(constraints) == len(owners), "unexpected constraint count")
        for owner, constraint in zip(owners, constraints):
            check(f"| `{owner}` | `{constraint}` |" in database, f"{owner}: {constraint}")
        entities = source.split("### Database entities")[1].split("### Entity relationships")[0]
        tables = re.findall(r"^\| ([a-z_]+) \|", entities, re.M)
        for table in tables:
            check(f"| `{table}` |" in database, f"missing {table}")
            check(table.upper() in blocks(database, "mermaid")[0], f"{table} absent from ERD")
        print(f"Source verified: {version}, contracts, {len(tables)} tables, 5 constraints")
    print(f"PASS: {len(pages)} documents, 16 phases, {len(diagrams)} diagrams, "
          f"{len(operations)} HTTP operations, WebSocket URL, {len(examples)} JSON examples")


if __name__ == "__main__":
    main()
