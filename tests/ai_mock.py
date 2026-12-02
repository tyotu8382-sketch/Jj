#!/usr/bin/env python3
"""A stand-in for the Claude and OpenAI APIs, to try the AI Assistant
without a key or a network.

    python3 tests/ai_mock.py 8765 &
    RUSTUDIO_AI_ANTHROPIC_URL=http://127.0.0.1:8765/v1/messages \
    RUSTUDIO_AI_OPENAI_URL=http://127.0.0.1:8765/v1/chat/completions \
    rustudio --demo

It answers the first message of a turn with one tool call (run_luau
building a red part, then a screenshot), and the tool results with a
short reply that quotes what the tools returned. Every request body is
appended to /tmp/ai_mock_requests.jsonl for checking.
"""

import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

LOG = "/tmp/ai_mock_requests.jsonl"

BUILD = (
    'local p = Instance.new("Part")\n'
    'p.Name = "AiTestBlock"\n'
    "p.Size = Vector3.new(6, 2, 6)\n"
    "p.Position = Vector3.new(0, 8, 0)\n"
    "p.Anchored = true\n"
    "p.Color = Color3.fromRGB(240, 70, 70)\n"
    "p.Parent = workspace\n"
    "return p:GetFullName()"
)


def last_results_text(messages, openai):
    """The text of the tool results in the latest message(s)."""
    out = []
    if openai:
        for m in reversed(messages):
            if m.get("role") != "tool":
                break
            out.append(str(m.get("content", "")))
    else:
        last = messages[-1]
        if isinstance(last.get("content"), list):
            for b in last["content"]:
                if b.get("type") == "tool_result":
                    for c in b.get("content", []):
                        if c.get("type") == "text":
                            out.append(c["text"])
                        elif c.get("type") == "image":
                            out.append("[image]")
    return " | ".join(out)


def is_tool_round(messages, openai):
    if not messages:
        return False
    last = messages[-1]
    if openai:
        return last.get("role") == "tool" or (
            last.get("role") == "user" and isinstance(last.get("content"), list)
        )
    return isinstance(last.get("content"), list) and any(
        b.get("type") == "tool_result" for b in last["content"]
    )


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        with open(LOG, "a") as f:
            f.write(json.dumps({"path": self.path, "headers": dict(self.headers), "body": body}) + "\n")
        openai = "chat/completions" in self.path
        msgs = body.get("messages", [])
        if openai:
            msgs = [m for m in msgs if m.get("role") != "system"]
        if is_tool_round(msgs, openai):
            text = "Done! I built a red block called **AiTestBlock** floating above the spawn. Tools said: " + last_results_text(msgs, openai)[:160]
            calls = []
        else:
            text = "On it - building a red block for you."
            calls = [("call_1", "run_luau", {"code": BUILD}), ("call_2", "screenshot", {})]
        if openai:
            msg = {"role": "assistant", "content": text}
            if calls:
                msg["tool_calls"] = [
                    {"id": i, "type": "function", "function": {"name": n, "arguments": json.dumps(a)}}
                    for i, n, a in calls
                ]
            resp = {"choices": [{"message": msg, "finish_reason": "tool_calls" if calls else "stop"}]}
        else:
            content = [{"type": "thinking", "thinking": "", "signature": "mock"}, {"type": "text", "text": text}]
            content += [{"type": "tool_use", "id": i, "name": n, "input": a} for i, n, a in calls]
            resp = {"content": content, "stop_reason": "tool_use" if calls else "end_turn"}
        data = json.dumps(resp).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()
