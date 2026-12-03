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
        "plugins": [x["name"] for x in rs["init"]["plugins"]],
        "earlyAnswers": len(rt["earlyAnswers"]),
        "listenFilters": [json.loads(l)["message"]["params"]["notifications"] for l in open(os.path.join(base, "agent-mcp.jsonl")) if json.loads(l)["message"].get("method") == "subscriptions/listen"],
    }


# ---- code excerpts: each one from a file at a commit, found by its first and last line ----
import subprocess
SPIKE = os.path.expanduser("~/deepWidgets/.worktrees/rohan-spike-widget-await")
DOCS = os.path.join(os.path.dirname(__file__), "..", "..", "..", "..", "..")
HARNESS = os.path.expanduser("~/.deepwidgets/spikes/widget-await")


def git_file(commit, path):
    return subprocess.run(["git", "-C", SPIKE, "show", f"{commit}:{path}"], capture_output=True, text=True, check=True).stdout


def excerpt(text, first, last=None, count=None, path="", commit=""):
    """The lines from the first line that contains `first` to the next line that contains `last` (or `count` lines)."""
    rows = text.split("\n")
    start = next(i for i, row in enumerate(rows) if first in row)
    if last is not None:
        end = next(i for i in range(start, len(rows)) if last in rows[i]) + 1
    else:
        end = start + (count or 1)
    body = rows[start:end]
    pad = min(len(r) - len(r.lstrip()) for r in body if r.strip())
    return {"file": path, "commit": commit, "line": start + 1, "lines": [r[pad:] for r in body]}


W, M = "deepwidgets/widgets/src/index.ts", "deepwidgets/mcp/src/index.ts"
w = git_file("03bdb67d2d", W)
m = git_file("03bdb67d2d", M)
m_old = git_file("7b3ceabfa4", M)
w_base = git_file("f0f0b7f3f5", W)
tests_mcp = git_file("03bdb67d2d", "tools/widgets-mcp.mjs")
tests_rt = git_file("03bdb67d2d", "tools/widgets-runtime.mjs")
review_src = open(os.path.join(HARNESS, "widget/src/index.ts")).read()
harness = open(os.path.join(HARNESS, "run-experiment.mjs")).read()
code = {
    "changeLogSize": excerpt(w, "const CHANGE_LOG_SIZE", count=1, path=W, commit="03bdb67d2d"),
    "widgetChangeBase": excerpt(w_base, "export interface WidgetChange", "rev?: number", path=W, commit="f0f0b7f3f5"),
    "widgetChange": excerpt(w, "export interface WidgetChange", "outcome?:", path=W, commit="03bdb67d2d"),
    "logChange": excerpt(w, "function logChange(", "if (change.slug !== MAIN_SLUG) signalMain()", path=W, commit="03bdb67d2d"),
    "listen": excerpt(w, "function listen(fn", "return () => { listeners.delete(own) }", path=W, commit="03bdb67d2d"),
    "epoch": excerpt(w, "const epoch = randomUUID()", count=1, path=W, commit="03bdb67d2d"),
    "cursor": excerpt(w, "const cursor = (): string", count=1, path=W, commit="03bdb67d2d"),
    "changes": excerpt(w, "function changes(since", "return { cursor: now, changes: log.filter", path=W, commit="03bdb67d2d"),
    "stateRecord": excerpt(w, "logChange({ slug: entry.slug, kind: 'state'", count=1, path=W, commit="03bdb67d2d"),
    "callRecord": excerpt(w, "// turn_delivery.call_record: after the state record", "logChange({ slug: entry.slug, kind: 'call'", path=W, commit="03bdb67d2d"),
    "pageRouteCaller": excerpt(w, "const out = await call(slug, action, args, { caller: 'user'", count=1, path=W, commit="03bdb67d2d"),
    "pluginBy": excerpt(w, "const by = options.by ?? `plugin:", count=1, path=W, commit="03bdb67d2d"),
    "hostAdded": excerpt(w, "logChange({ slug, kind: 'added', by: 'host' })", count=1, path=W, commit="03bdb67d2d"),
    "busyError": excerpt(w, "ms behind other writes; it did not run", count=1, path=W, commit="03bdb67d2d"),
    "entryEnd": excerpt(w, "entry.end = async () => {", "promote(slug, entry.tail)", path=W, commit="03bdb67d2d"),
    "promote": excerpt(w, "function promote(slug: string", "item.dispose = start(item.registration, after)", path=W, commit="03bdb67d2d"),
    "mcpCaller": excerpt(m, "const outcome = await widgets.call(slug, action, args ?? {}, { caller: agentId", count=1, path=M, commit="03bdb67d2d"),
    "awaitConsts": excerpt(m, "const AWAIT_DEFAULT_MS", "const AWAIT_MAX_MS", path=M, commit="03bdb67d2d"),
    "awaitMatches": excerpt(m, "const matches = (change: WidgetChange)", "&& !(excludeSelf === true && change.by === agentId)", path=M, commit="03bdb67d2d"),
    "openWork": excerpt(m, "const openWork = (log: WidgetChange[]", "? 'call' : undefined", path=M, commit="03bdb67d2d"),
    "awaitLoop": excerpt(m, "const read = widgets.changes(since)", "heldWaits.add(stop)", path=M, commit="03bdb67d2d"),
    "examineThenListen": excerpt(m, "// turn_delivery.tool: examine the log, then listen", "const found = read.changes.filter(matches)", path=M, commit="03bdb67d2d"),
    "listenerLine": excerpt(m, "const off = widgets.listen((change) =>", count=1, path=M, commit="03bdb67d2d"),
    "heldWaits": excerpt(m, "const heldWaits = new Set<() => void>()", "}, 'mcp: end the held waits')", path=M, commit="03bdb67d2d"),
    "serverStoppedNext": excerpt(m, "'server-stopped': 'The MCP server", count=1, path=M, commit="03bdb67d2d"),
    "oldAwaitListen": excerpt(m_old, "const stop = widgets.listen((change) => { if (matches(change)) end() })", count=1, path=M, commit="7b3ceabfa4"),
    "oldAwaitBody": excerpt(m_old, "// turn_delivery.tool: examine the log, then listen", "return answer()\n" and "    return answer()", path=M, commit="7b3ceabfa4"),
    "checkSplitWake": excerpt(tests_mcp, "check('a submit that writes two times during a held wait with no kinds filter", "{ slug: AWAIT_A, kind: 'call', action: 'submit', by: 'agent', outcome: 'ok' }]),", path="tools/widgets-mcp.mjs", commit="03bdb67d2d"),
    "checkWriteBefore": excerpt(tests_mcp, "check('a write before the wait gives changed at once'", count=1, path="tools/widgets-mcp.mjs", commit="03bdb67d2d"),
    "checkReloadByHand": excerpt(tests_mcp, "await mc.fiberA.dispose()", count=3, path="tools/widgets-mcp.mjs", commit="03bdb67d2d"),
    "checkMcpOff": excerpt(tests_mcp, "check('a Turn off of the MCP row during a held wait", count=1, path="tools/widgets-mcp.mjs", commit="03bdb67d2d"),
    "checkBusy": excerpt(tests_rt, "check('call record: a call that ends busy gives no call change", "JSON.stringify(['state:slow:', 'call:slow:ok'])", path="tools/widgets-runtime.mjs", commit="03bdb67d2d"),
    "reviewActions": excerpt(review_src, "actions: [", "    ],", path="spikes/widget-await/widget/src/index.ts", commit=""),
    "personScript": excerpt(harness, "async function person(host, inspector, idle) {", "const submit = await host.post(", path="spikes/widget-await/run-experiment.mjs", commit=""),
}
code["program"] = excerpt(review_src, "const PROGRAM = `", "send = Mutation(", path="spikes/widget-await/widget/src/index.ts", commit="")
data["code"] = code
data["commits"] = [line for line in subprocess.run(["git", "-C", SPIKE, "log", "--format=%h %s", "f0f0b7f3f5..03bdb67d2d"], capture_output=True, text=True, check=True).stdout.strip().split("\n")]
data["guide"] = json.loads(by_id[3]["response"]["message"]["result"]["content"][0]["text"])["guide"]
data["modes"] = json.loads(by_id[2]["response"]["message"]["result"]["content"][0]["text"])["modes"]
tools_list = by_id[1]["response"]["message"]["result"]["tools"]
data["tools"] = {t["name"]: {"description": t["description"], "inputSchema": strip_meta(t["inputSchema"])} for t in tools_list}
data["serverInfo"] = by_id[0]["response"]["message"]["result"]["_meta"]["io.modelcontextprotocol/serverInfo"]
data["discover"] = strip_meta(by_id[0]["response"]["message"]) 
first = lines[0]["message"]["params"]["_meta"]
data["clientInfo"] = {k: first["io.modelcontextprotocol/clientInfo"][k] for k in ("name", "version")}
data["protocolVersion"] = first["io.modelcontextprotocol/protocolVersion"]
cfg = json.load(open(os.path.join(RUN, "mcp-config.json")))["mcpServers"]["deepwidgets"]
data["mcpConfig"] = {"type": cfg["type"], "command": os.path.basename(cfg["command"]), "args": [os.path.basename(a) if a.startswith("/") else a for a in cfg["args"]]}
data["command"] = open(os.path.join(RUN, "command.txt")).read().strip().split("\n")[-1]
events = [json.loads(l) for l in open(os.path.join(RUN, "events.jsonl"))]
submit_event = next(e for e in events if e["what"] == "person: submit pro")
data["pageCall"] = {"method": "POST", "path": "/api/widgets/review/call", "body": {"action": "submit", "args": {"choice": "pro"}}, "answer": submit_event["body"], "status": submit_event["status"]}
draft_event = next(e for e in events if e["what"] == "person: saveDraft basic")
data["draftCall"] = {"body": {"action": "saveDraft", "args": {"choice": "basic"}}, "answer": draft_event["body"]}
data["initPlugins"] = [p["name"] for p in summary["init"]["plugins"]]
data["initTools"] = [t.replace("mcp__deepwidgets__", "") for t in summary["init"]["tools"]]

SPEC = open(os.path.join(DOCS, "docs/specs/widget-turn-delivery.md")).read()
PLAN = open(os.path.join(DOCS, "docs/plans/widget-turn-delivery.md")).read()


def spec_row(text, start):
    """The cells of the first table row of `text` that starts with `start`."""
    row = next(r for r in text.split("\n") if r.startswith(start))
    return [c.strip() for c in row.strip().strip("|").split("|")]


data["spec"] = {
    "status": SPEC.split("\n")[2],
    "clientCodex": spec_row(SPEC, "| Codex |"),
    "clientClaude": spec_row(SPEC, "| Claude Code |"),
    "endsMcp": spec_row(SPEC, "| The MCP plugin stops or reloads |"),
    "review": [spec_row(SPEC, f"| `{n}`") for n in ("await.split_wake", "await.split_reload", "await.mcp_off", "call_record.busy")],
    "ruleNoSplit": next(l for l in SPEC.split("\n") if l.startswith("- A held wait does not end in the middle of a call.")),
    "ruleReload": next(l for l in SPEC.split("\n") if l.startswith("- A reload needs no rule.")),
    "ruleNeverRuns": next(l for l in SPEC.split("\n") if l.startswith("- A call that never runs gives no `call` record.")),
}
data["planAwait"] = spec_row(PLAN, "| `turn.await` |")
data["prs"] = {str(n): json.loads(subprocess.run(["gh", "pr", "view", str(n), "--repo", "Ronitron007/deepWidgets", "--json", "number,title,mergedAt"], capture_output=True, text=True, check=True).stdout) for n in (242, 243)}
data["mcpSpecExamples"] = {
    "label": "example from the MCP specification 2026-07-28, server/resources",
    "updated": {"jsonrpc": "2.0", "method": "notifications/resources/updated", "params": {"uri": "file:///project/src/main.rs"}},
}


data["runs"] = [run_facts(name) for name in COMPARED]
await_tool = next(t for t in by_id[1]["response"]["message"]["result"]["tools"] if t["name"] == "widget_await")
data["awaitDescription"] = await_tool["description"]

with open(OUT, "w") as f:
    json.dump(data, f, indent=1)
print("wrote", os.path.relpath(OUT), "with", len(changes), "records; answer at", data["relative"]["answer"], "s")
