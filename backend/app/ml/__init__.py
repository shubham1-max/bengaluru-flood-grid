"""Deep learning severity classification package for urban waterlogging."""

from backend.app.ml.cbam_resnet50 import build_cbam_resnet50, weighted_focal_loss
from backend.app.ml.gradcam import save_gradcam_overlay
from backend.app.ml.pipeline import SeverityResult, classify_street_image
from backend.app.ml.relevance_filter import validate_upload

__all__ = [
    "SeverityResult",
    "build_cbam_resnet50",
    "classify_street_image",
    "save_gradcam_overlay",
    "validate_upload",
    "weighted_focal_loss",
]
