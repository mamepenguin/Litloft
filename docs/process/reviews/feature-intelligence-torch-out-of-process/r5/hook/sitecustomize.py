# Diagnostic only: print who imports torch / transformers / whisperx first (stack to stderr, once per name).
import sys, traceback
_seen = set()
class _F:
    def find_spec(self, name, path=None, target=None):
        if name in ("torch", "transformers", "whisperx", "sentence_transformers") and name not in _seen:
            _seen.add(name)
            sys.stderr.write("R5-IMPORT-HOOK first import of %s\n%s\n" % (name, "".join(l for l in traceback.format_stack(limit=80) if "/app/app/" in l or "faster_whisper" in l or "ctranslate2" in l)))
            sys.stderr.flush()
        return None
sys.meta_path.insert(0, _F())
