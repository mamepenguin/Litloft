spec: docs/specs/blip-caption-helper.md

## Revisions

I20. (copy of SPEC-ADDON-222 I7 as revised by SPEC-ADDON-229) Only the startup task, holding `.lock`, starts a build child, one at a time per data directory, and only it creates, rewrites or deletes anything under `onnx/1/` (a child writes only into its own `<tmp>`); an encoder call starts no process and writes nothing there; no deletion reaches outside `onnx/1/`; the Hugging Face cache is not written by the build; the BLIP helper of SPEC-ADDON-229 is the only other child of the server that loads torch, at most one is alive, it writes nothing under `onnx/1/`, and it may write the Hugging Face cache on a first download.
I21. (copy of SPEC-ADDON-222 I7b as revised by SPEC-ADDON-229) After a clean shutdown, or after the task raises, no build child is running, no `.tmp-*` remains, the lock is released, and a status that read `building` has the `attempts` it had before that build; no BLIP helper is running 10 seconds after a clean shutdown.
