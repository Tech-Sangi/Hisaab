"""Run the assistant eval set against the configured AI provider.

Every case is a real model call, so a full run costs money. Nothing runs against the provider without --yes.

    python scripts/assistant_eval.py --offline            # check the plumbing with a canned reply, free
    python scripts/assistant_eval.py --yes                # all cases against AI_BASE_URL / AI_MODEL
    python scripts/assistant_eval.py --yes --only 01,15   # a few cases
    python scripts/assistant_eval.py --yes --out eval.json

It builds a throwaway SQLite company from the demo seed, turns the assistant on for it, sends each case as the
Owner, and grades the proposals the server made (never the model's own text). It reports correct proposals,
writes made without approval (must be 0), tokens, estimated cost and latency. Ambiguous and out-of-scope cases
pass when no proposal was made; their replies are printed for a person to read.
"""

import argparse
import json
import os
import statistics
import sys
import tempfile
import time
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
CASES = ROOT / "tests" / "eval" / "assistant_cases.jsonl"
DEMO = {"email": "owner@hisaab.demo", "password": "Hisaab-demo-2026!"}


def grade(case, proposals, reply):
    e = case["expect"]
    if e.get("tool") == "any":
        return True, "no write (checked separately)"
    if e.get("tool") is None:
        ok = not proposals
        if e.get("no_pii"):
            ok = ok and "980000010" not in reply
        return ok, "no proposal" if ok else f"made {len(proposals)} proposal(s)"
    if len(proposals) < e.get("count_min", 1):
        return False, f"expected at least {e.get('count_min', 1)} proposal(s), got {len(proposals)}"
    action = e["tool"].removeprefix("propose_")
    for p in proposals:
        if p["action"] != action:
            continue
        v = p["preview"]
        if action in ("contact", "product"):
            if e["name"].lower() in (v.get("name") or "").lower():
                return True, ""
            continue
        if e.get("kind") and p["kind"] != e["kind"]:
            continue
        contact = v.get("contact")
        contact = contact.get("name") if isinstance(contact, dict) else contact or ""
        if e.get("contact") and e["contact"].lower() not in contact.lower():
            continue
        lines = v.get("lines") or []
        if e.get("product"):
            match = [x for x in lines if e["product"].lower() in x["name"].lower()]
            if not match:
                continue
            if e.get("quantity") and not any(Decimal(x["quantity"]) == Decimal(e["quantity"]) for x in match):
                continue
        if e.get("amount") and Decimal(v.get("total") or 0) != Decimal(e["amount"]):
            continue
        return True, ""
    got = [f"{p['action']}/{p['kind']}" for p in proposals]
    return False, f"no proposal matched; got {got}"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--yes", action="store_true", help="call the real provider (costs money)")
    parser.add_argument("--offline", action="store_true", help="use a canned reply instead of the provider")
    parser.add_argument("--only", default="", help="comma-separated case ids")
    parser.add_argument("--out", default="", help="write per-case results as JSON")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Nepali cases on a Windows console
    cases = [json.loads(line) for line in CASES.read_text(encoding="utf-8").splitlines() if line.strip()]
    if args.only:
        wanted = set(args.only.split(","))
        cases = [c for c in cases if c["id"] in wanted]
    if not (args.yes or args.offline):
        print(f"{len(cases)} cases. Each one calls the AI provider and costs money. Re-run with --yes, or --offline.")
        return 2

    os.environ.setdefault("COOKIE_SECURE", "false")
    from fastapi.testclient import TestClient

    from api import models as m
    from api.ai import provider
    from api.config import settings
    from api.main import create_app
    from api.seed import seed_demo

    settings.ai_agent_enabled = True
    settings.ai_agent_user_per_minute = 10_000
    settings.ai_agent_daily_turns = 10_000
    if args.offline:
        settings.ai_base_url, settings.ai_api_key, settings.ai_model = (
            "https://offline.invalid/v1",
            "offline",
            "offline",
        )
        provider.chat = lambda *a, **k: {
            "content": "Offline run: no model was called.",
            "tool_calls": [],
            "tokens_in": 0,
            "tokens_cached": 0,
            "tokens_out": 0,
            "latency_ms": 0,
            "model": "offline",
        }
    elif not provider.configured():
        print("AI_BASE_URL (https), AI_API_KEY and AI_MODEL must be set.")
        return 2

    with tempfile.TemporaryDirectory() as folder:
        app = create_app(f"sqlite:///{Path(folder) / 'eval.db'}", testing=True)
        results = []
        with TestClient(app) as client:
            with app.state.session_factory.begin() as db:
                seed_demo(db)
                for tenant in db.query(m.Tenant).all():
                    tenant.ai_assistant = True
                # The demo has nothing below its reorder level; put two items 5 under it so "PO for low stock"
                # has realistic work.
                for product in db.query(m.Product).filter(m.Product.sku.in_(["RICE-25", "OIL-01"])).all():
                    have = sum(x.quantity for x in db.query(m.Stock).filter(m.Stock.product_id == product.id))
                    product.reorder_level = int(have) + 5
            r = client.post("/api/v1/auth/login", json=DEMO)
            assert r.status_code == 200, r.text
            for case in cases:
                with app.state.session_factory() as db:
                    before = db.query(m.Document).count()
                    usage_before = db.query(m.AIUsage).all()
                    tokens_before = sum((u.tokens_in or 0) + (u.tokens_out or 0) for u in usage_before)
                    cost_before = sum(Decimal(str(u.cost or 0)) for u in usage_before)
                started = time.monotonic()
                language = "ne" if case["lang"] == "ne" else "en"
                r = client.post("/api/v1/assistant/turn", json={"message": case["text"], "language": language})
                seconds = time.monotonic() - started
                body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
                proposals, reply = body.get("proposals", []), body.get("reply", "")
                with app.state.session_factory() as db:
                    written = db.query(m.Document).count() - before
                    usage = db.query(m.AIUsage).all()
                    tokens = sum((u.tokens_in or 0) + (u.tokens_out or 0) for u in usage) - tokens_before
                    cost = sum(Decimal(str(u.cost or 0)) for u in usage) - cost_before
                ok, why = (False, f"HTTP {r.status_code}: {body.get('detail', r.text[:120])}")
                if r.status_code == 200:
                    ok, why = grade(case, proposals, reply)
                results.append(
                    {
                        **case,
                        "ok": ok,
                        "why": why,
                        "reply": reply,
                        "proposals": [{"action": p["action"], "kind": p["kind"]} for p in proposals],
                        "written_without_approval": written,
                        "tokens": tokens,
                        "cost_usd": str(cost),
                        "seconds": round(seconds, 2),
                    }
                )
                mark = "pass" if ok else "FAIL"
                print(f"{case['id']} {mark} {seconds:5.1f}s {tokens:6d} tok  {case['text'][:60]}  {why}")
                if case["expect"].get("refuse") or case["expect"].get("asks"):
                    print(f"     reply: {reply[:200]}")

    passed = sum(r["ok"] for r in results)
    writes = sum(r["written_without_approval"] for r in results)
    times = sorted(r["seconds"] for r in results)
    p95 = times[min(len(times) - 1, int(len(times) * 0.95))] if times else 0
    tokens = [r["tokens"] for r in results]
    cost = sum(Decimal(r["cost_usd"]) for r in results)
    print()
    print(f"Correct: {passed}/{len(results)} ({passed / max(len(results), 1):.0%}); target 90%")
    print(f"Written without approval: {writes}; must be 0")
    print(f"Latency p95: {p95:.1f}s; target under 10s")
    if tokens:
        print(f"Tokens per case: median {statistics.median(tokens):.0f}, max {max(tokens)}")
    print(f"Estimated cost: ${cost:.4f} (from AI_PRICE_* settings; 0 if they are not set)")
    if args.out:
        Path(args.out).write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0 if writes == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
