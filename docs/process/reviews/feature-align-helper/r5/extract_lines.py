"""Host-side: copy the lines of a container log that matter (release lines, alignment helper lines, refine events, errors) into out/NAME/key_lines.txt.
The container logs themselves are not left under docs/ (usage: extract_lines.py NAME)."""
import os, re, sys
SUB = os.environ.get("R5_SUB", "out")
n = sys.argv[1]
src = f"/private/tmp/claude-502/s/345381977866/scratchpad/r5logs234/{(SUB + "_") if SUB != "out" else ""}{n}.container.log"
pat = re.compile(r"Unloading Whisper|Releasing |alignment helper|refine-event intelligence\.refine\.(started|completed|failed)|WriteLockTimeout|switched to ONNX|loading wav2vec2|aligner:|Traceback|\[ERROR\]|\[WARNING\] app\.workers\.(aligner|followup|refine)|follow-up|transcription-event|Reconciliation complete|unavailable|aligner (busy|gone)|Whisper model (loaded|loading)|Loading Whisper")
lines = [l.rstrip() for l in open(src, errors="replace") if pat.search(l) and "GET /health" not in l]
open(f"/Users/libre/Sources/video_share-align-helper/docs/process/reviews/feature-align-helper/r5/{SUB}/{n}/key_lines.txt", "w").write("\n".join(l[:400] for l in lines) + "\n")
print(n, len(lines), "lines")
