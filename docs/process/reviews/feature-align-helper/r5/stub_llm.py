"""OpenAI-compatible stub for refine. usage: stub_llm.py PORT LOGFILE
POST /v1/chat/completions: the user message is the refine payload, a JSON array of {"id","text"}; the reply is
{"items":[{"id","text_refined"}]} with each text's punctuation changed (a pure function of the text, the same in both arms).
GET /count: number of chat requests since the stub started."""
import json, re, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]); LOG = open(sys.argv[2], "a", buffering=1)
_n = 0; _lock = threading.Lock()
_PUNCT = re.compile(r"[、。，．,.!?！？]")
_CJK = re.compile(r"[\u3040-\u30ff\u3400-\u9fff]")

def change(text: str) -> str:
    if _CJK.search(text):
        body = _PUNCT.sub("", text).replace(" ", "")
        out = []
        for i, ch in enumerate(body, 1):
            out.append(ch)
            if i % 10 == 0 and i != len(body):
                out.append("、")
        return "".join(out) + "。"
    words = _PUNCT.sub("", text).split()
    out = []
    for i, w in enumerate(words, 1):
        out.append(w + ("," if i % 6 == 0 and i != len(words) else ""))
    return " ".join(out) + "."

class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def _send(self, code, obj):
        raw = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def do_GET(self):
        if self.path.startswith("/count"): self._send(200, {"chat": _n})
        else: self._send(200, {"data": [{"id": "r5-stub", "object": "model"}], "object": "list"})
    def do_POST(self):
        global _n
        t_recv = time.time()
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
        msgs = body.get("messages") or []
        user = next((m["content"] for m in reversed(msgs) if m.get("role") == "user"), "[]")
        try: items = json.loads(user)
        except Exception: items = []
        reply = {"items": [{"id": it["id"], "text_refined": change(it.get("text", ""))} for it in items]}
        with _lock: _n += 1; n = _n
        out = {"id": "r5-%d" % n, "object": "chat.completion", "created": int(t_recv), "model": body.get("model", "r5-stub"),
               "choices": [{"index": 0, "message": {"role": "assistant", "content": json.dumps(reply, ensure_ascii=False)}, "finish_reason": "stop"}],
               "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2}}
        self._send(200, out)
        LOG.write(json.dumps({"n": n, "t_recv": round(t_recv, 3), "t_sent": round(time.time(), 3), "items": len(items), "ids": [it.get("id") for it in items]}) + "\n")

ThreadingHTTPServer(("0.0.0.0", PORT), H).serve_forever()
