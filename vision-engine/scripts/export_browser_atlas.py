"""Export premultiplied matching templates for the browser worker."""
import gzip
import json
from pathlib import Path
import sys

import numpy as np

VISION = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(VISION))
from app.pipeline.sprite_matching import SPRITE_THEMES, atlas

OUTPUT = VISION.parent / "client-ui/public/recognition/v1"
# Horsey is used by the noncommercial browser recognizer only.
SPRITE_THEMES["lichess_horsey"] = ("horsey", "brown")


def packed(theme, coarse):
    rgb, alpha = atlas(theme, coarse)
    # Canvas samples are RGB. OpenCV loads BGR.
    return np.rint(np.concatenate((rgb[..., ::-1], alpha * 255), axis=-1)).clip(0, 255).astype(np.uint8).tobytes()


OUTPUT.mkdir(parents=True, exist_ok=True)
themes = list(SPRITE_THEMES)
(OUTPUT / "themes.json").write_text(json.dumps(themes) + "\n")
(OUTPUT / "coarse.bin").write_bytes(gzip.compress(b"".join(packed(theme, True) for theme in themes), mtime=0))
for i, theme in enumerate(themes):
    (OUTPUT / f"{i}.bin").write_bytes(gzip.compress(packed(theme, False), mtime=0))
