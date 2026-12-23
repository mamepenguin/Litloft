"""R-5 instrumentation, outside the product tree. Active only in PID 1 (the server) when R5_OUT is set.
* wraps app.database._write_lock_held and records, for every hold of the search-DB write lock that is at least 0.25 s,
  or that contains an aligner call, or waited at least 0.5 s: when it was acquired, how long it waited and was held,
  the thread, the caller function, and how many aligner.align_segment calls ran inside it and how long they took;
* with R5_TRACE_IMPORT=1 prints the stack of the first import of torch / transformers / whisperx.
Nothing is changed in the server's behavior."""
import contextlib, json, os, sys, threading, time

if os.getpid() == 1 and os.environ.get("R5_OUT"):
    _out = os.path.join(os.environ["R5_OUT"], "lockholds.jsonl")
    _tl = threading.local()
    _lk = threading.Lock()

    def _log(rec):
        with _lk:
            with open(_out, "a") as f:
                f.write(json.dumps(rec) + "\n")

    def _patch():
        done = set()
        while len(done) < 2:
            db = sys.modules.get("app.database")
            if "db" not in done and db is not None and hasattr(db, "_write_lock_held"):
                orig = db._write_lock_held

                @contextlib.contextmanager
                def held():
                    t0 = time.time()
                    caller = sys._getframe(2).f_code.co_name
                    with orig():
                        t1 = time.time()
                        _tl.calls = 0; _tl.calls_s = 0.0
                        try:
                            yield
                        finally:
                            t2 = time.time()
                            calls = getattr(_tl, "calls", 0)
                            if (t2 - t1) >= 0.25 or calls or (t1 - t0) >= 0.5:
                                _log({"t_acq": round(t1, 3), "wait": round(t1 - t0, 3), "hold": round(t2 - t1, 3),
                                      "thread": threading.current_thread().name, "caller": caller,
                                      "align_calls": calls, "align_s": round(getattr(_tl, "calls_s", 0.0), 3)})
                db._write_lock_held = held
                done.add("db")
            al = sys.modules.get("app.workers.aligner")
            if "al" not in done and al is not None and hasattr(al, "align_segment"):
                o_seg = al.align_segment

                def seg(*a, **k):
                    t = time.time()
                    try:
                        return o_seg(*a, **k)
                    finally:
                        _tl.calls = getattr(_tl, "calls", 0) + 1
                        _tl.calls_s = getattr(_tl, "calls_s", 0.0) + (time.time() - t)
                al.align_segment = seg
                done.add("al")
            time.sleep(0.1)

    threading.Thread(target=_patch, name="r5-hook", daemon=True).start()

if os.environ.get("R5_TRACE_IMPORT") == "1":
    import traceback
    _seen = set()

    class _F:
        def find_spec(self, name, path=None, target=None):
            if name in ("torch", "transformers", "whisperx") and name not in _seen:
                _seen.add(name)
                sys.stderr.write("R5-IMPORT-HOOK pid=%d first import of %s\n%s\n" % (os.getpid(), name, "".join(l for l in traceback.format_stack(limit=80) if "/app/app/" in l or "faster_whisper" in l or "ctranslate2" in l)))
                sys.stderr.flush()
            return None
    sys.meta_path.insert(0, _F())
