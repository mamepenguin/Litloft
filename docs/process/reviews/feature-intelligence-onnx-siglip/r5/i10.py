"""Invariant I10 in a fresh interpreter: all four encoders on ONNX with the artifacts ready, models.blip empty."""
import sys
import app.config as config
assert config.settings.models.blip in ("", None), config.settings.models.blip
from PIL import Image
from app.workers import embedder, clip
embedder.embed_query("旅行の思い出"); embedder.embed_passages(["今日は晴れていて、散歩に出かけた。" * 5, "short"])
clip.embed_text_clip("a cat"); clip.embed_image(Image.new("RGB", (320, 240), (90, 120, 30)))
clip.load_image_model()
print("encoder states:", dict(embedder._encoder_state), dict(clip._clip_text_encoder_state), dict(clip._clip_image_encoder_state))
print({n: (n in sys.modules) for n in ["torch", "transformers", "sentence_transformers", "onnx", "ml_dtypes", "onnxruntime", "tokenizers"]})
