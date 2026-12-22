"""Container-side (helper must be alive): the helper's environment names against the contract item 9 allowlist, computed independently from PID 1's environment.
Prints names only; values are not printed. usage: envcheck.py"""
import json, os
EXACT = {"PYTHONUNBUFFERED", "PATH", "HOME", "LANG", "LC_ALL", "TMPDIR", "TZ", "SSL_CERT_FILE", "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE",
         "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "all_proxy", "no_proxy"}
PRE = ("HF_", "HUGGING_FACE_", "HUGGINGFACE_", "TRANSFORMERS_", "TORCH_", "PYTORCH_", "TOKENIZERS_", "OMP_", "MKL_", "KMP_", "OPENBLAS_", "MALLOC_", "XDG_")
def env(pid):
    return dict(kv.split("=", 1) for kv in open(f"/proc/{pid}/environ").read().split("\0") if "=" in kv)
helpers = []
for p in os.listdir("/proc"):
    if p.isdigit():
        try: c = open(f"/proc/{p}/cmdline").read().replace("\0", " ")
        except Exception: continue
        if "app.helpers.blip" in c and "-c" not in c.split()[:2]: helpers.append(int(p))
assert len(helpers) == 1, helpers
h = env(helpers[0]); s = env(1)
expected = {k for k in s if k in EXACT or k.startswith(PRE)} | {"PYTHONUNBUFFERED"}
got = set(h)
secretish = lambda e: sorted(k for k in e if k.startswith("LLM_API_KEY") or k == "CORE_INTERNAL_SECRET" or k.endswith("_API_KEY") or k in ("SEARCH_WEBHOOK_SECRET", "KNOWLEDGE_WEBHOOK_SECRET"))
print(json.dumps({"helper_pid": helpers[0], "server_env_names": len(s), "helper_env_names": sorted(got), "equals_allowlist_of_server_env": got == expected,
    "extra_in_helper": sorted(got - expected), "missing_in_helper": sorted(expected - got),
    "secret_like_names_in_server": secretish(s), "secret_like_names_in_helper": secretish(h),
    "R5_NOT_ALLOWLISTED_in_helper": "R5_NOT_ALLOWLISTED" in h, "LLM_API_KEY_R5DUMMY_in_helper": "LLM_API_KEY_R5DUMMY" in h, "HF_R5_MARKER_in_helper": "HF_R5_MARKER" in h}, indent=1))
