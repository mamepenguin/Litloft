spec: docs/specs/idle-unload-trim.md

## Revisions

I9. (r1) The conditions under which a tick releases a part are those of item 1 step 2 and no others: the OCR engine is released when `settings.memory.ocr_idle_unload` is above 0, the engine is loaded and more than that many seconds have passed since `_last_used`, whatever else is running; the ONNX session when `settings.memory.clip_image_idle_unload` is above 0, the encoder lock is free, `_onnx_image_calls` is 0 and more than that many seconds have passed since `_onnx_image_last_used`; the torch model when the same timeout is above 0, the encoder lock (`_clip_image_encoder_lock`) is free, `_siglip_image_calls` is 0 and more than that many seconds have passed since `_siglip_full_last_used`.
