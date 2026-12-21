import asyncio, logging, resource, sys, time, json
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
import app.config as config
model = sys.argv[1]
object.__setattr__(config.settings.models, "text_embedding", model)
from app.encoders import runner, store
t = time.time(); asyncio.run(runner.run_startup())
print("wall secs %.1f" % (time.time() - t))
print("child maxrss MB %.0f" % (resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024))
root = store.onnx_root()
import os
for n in sorted(os.listdir(root)): print(" ", n)
d = store.artifact_dir(model)
if d.is_dir():
    print(json.dumps(json.load(open(d / "meta.json"))))
    print({f: os.path.getsize(d / f) for f in os.listdir(d)})
