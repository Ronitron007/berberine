#!/usr/bin/env python3
"""Copy every on-screen value of the video from the run files into src/data.json.

Usage: python3 scripts/extract_data.py [run_dir]
The default run_dir is the real Claude Code run of the widget_await experiment.
"""
import json
import os
import sys

RUNS = os.path.expanduser("~/.deepwidgets/spikes/widget-await/runs")
RUN = sys.argv[1] if len(sys.argv) > 1 else os.path.join(RUNS, "claude-2026-12-03T17-46-30-002Z")
# The three real runs of three_runs, in the order the lead made them: Sonnet, Haiku, Sonnet.
COMPARED = ["claude-2026-12-03T17-46-30-002Z", "claude-2026-12-03T18-57-57-863Z", "claude-2026-12-03T18-58-28-462Z"]
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "data.json")


def load(name):
    with open(os.path.join(RUN, name)) as f:
        return json.load(f)


def strip_meta(obj):
    """Drop `_meta` keys, which the screen folds to an ellipsis."""
    if isinstance(obj, dict):
        return {k: strip_meta(v) for k, v in obj.items() if k != "_meta"}
    if isinstance(obj, list):
        return [strip_meta(v) for v in obj]
    return obj


timing = load("timing.json")
changes = load("changes.json")
summary = load("summary.json")
lines = [json.loads(l) for l in open(os.path.join(RUN, "agent-mcp.jsonl"))]
by_id = {}
for line in lines:
    msg = line["message"]
    if "id" in msg:
        by_id.setdefault(msg["id"], {})["request" if "method" in msg else "response"] = {"at": line["at"], "message": msg}
ack = next(l["message"] for l in lines if l["message"].get("method") == "notifications/subscriptions/acknowledged")
listen = next(l["message"] for l in lines if l["message"].get("method") == "subscriptions/listen")

await_req = next(r for r in timing["requests"] if r.get("tool") == "widget_await")
t0 = await_req["at"]
usage = summary["result"]["usage"]
data = {
    "prompt": open(os.path.join(RUN, "prompt.txt")).read().strip(),
    "model": summary["init"]["model"],
    "toolCalls": [{"name": c["name"].replace("mcp__deepwidgets__", ""), "input": c["input"]} for c in summary["toolCalls"]],
    "records": changes,
    "awaitStartAt": t0,
    "awaitRequest": await_req,
    "answer": timing["answer"],
    "submitToAnswerMs": timing["submitToAnswerMs"],
    "relative": {
        "records": [{"seq": c["seq"], "s": round((c["at"] - t0) / 1000, 3)} for c in changes],
        "answer": round((timing["answer"]["at"] - t0) / 1000, 3),
    },
    "totals": {
        "num_turns": summary["result"]["num_turns"],
        "duration_ms": summary["result"]["duration_ms"],
        "input_tokens": usage["input_tokens"],
        "cache_creation_input_tokens": usage["cache_creation_input_tokens"],
        "cache_read_input_tokens": usage["cache_read_input_tokens"],
        "output_tokens": usage["output_tokens"],
    },
    "lastText": summary["lastText"],
    "listWidgets": {"request": strip_meta(by_id[4]["request"]["message"]), "response": strip_meta(by_id[4]["response"]["message"])},
    "describe": {"request": strip_meta(by_id[5]["request"]["message"]), "response": strip_meta(by_id[5]["response"]["message"])},
    "ack": strip_meta(ack) | {"params": {"_meta": ack["params"]["_meta"], "notifications": ack["params"]["notifications"]}},
    "listen": {"id": listen["id"], "method": listen["method"], "notifications": listen["params"]["notifications"]},
}


def run_facts(name):
    """The values of one run that three_runs, second_wait, and what_the_runs_show put on the screen."""
    base = os.path.join(RUNS, name)
    rs = json.load(open(os.path.join(base, "summary.json")))
    rt = json.load(open(os.path.join(base, "timing.json")))
    texts = []
    for line in open(os.path.join(base, "claude-stream.jsonl")):
        event = json.loads(line)
        if event.get("type") == "assistant":
            texts += [c["text"] for c in event["message"]["content"] if c["type"] == "text"]
    return {
        "run": name,
        "model": rs["init"]["model"],
        "toolCalls": [{"name": c["name"].replace("mcp__deepwidgets__", ""), "input": c["input"]} for c in rs["toolCalls"]],
        "awaitAnswers": [{"id": a["id"], "at": a["at"], "body": a["body"]} for a in rt["awaitAnswers"]],
        "awaitRequests": [r for r in rt["requests"] if r.get("tool") == "widget_await"],
        "records": json.load(open(os.path.join(base, "changes.json"))),
        "submitToAnswerMs": rt["submitToAnswerMs"],
        "costUsd": rs["result"]["total_cost_usd"],
        "num_turns": rs["result"]["num_turns"],
        "output_tokens": rs["result"]["usage"]["output_tokens"],
        "texts": texts,
    }


data["runs"] = [run_facts(name) for name in COMPARED]
await_tool = next(t for t in by_id[1]["response"]["message"]["result"]["tools"] if t["name"] == "widget_await")
data["awaitDescription"] = await_tool["description"]

with open(OUT, "w") as f:
    json.dump(data, f, indent=1)
print("wrote", os.path.relpath(OUT), "with", len(changes), "records; answer at", data["relative"]["answer"], "s")
