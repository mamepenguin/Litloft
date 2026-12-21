import numpy as np
a = np.load("/intelligence-data/r5tmp/clipvec_onnx.npz"); b = np.load("/intelligence-data/r5tmp/clipvec_torch.npz")
for k, name in (("q", "text queries"), ("i", "images")):
    x, y = a[k], b[k]
    cos = (x * y).sum(1) / (np.linalg.norm(x, axis=1) * np.linalg.norm(y, axis=1))
    print(f"{name}: n={len(x)} min_cosine={cos.min():.9f} max_abs_elem_diff={np.abs(x-y).max():.2e} norms onnx {np.linalg.norm(x,axis=1).min():.6f}..{np.linalg.norm(x,axis=1).max():.6f}")
