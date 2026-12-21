import numpy as np
a = np.load("/intelligence-data/r5tmp/clipvec2_onnx.npz"); b = np.load("/intelligence-data/r5tmp/clipvec2_torch.npz")
for k in sorted(set(a.files) | set(b.files)):
    if k not in a.files or k not in b.files: print(f"{k:24s} only in {'onnx' if k in a.files else 'torch'}"); continue
    x, y = a[k], b[k]; print(f"{k:24s} cosine={float((x*y).sum()/(np.linalg.norm(x)*np.linalg.norm(y))):.9f} max_abs_elem_diff={float(np.abs(x-y).max()):.2e}")
