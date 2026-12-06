"""Bio-layer interferometry: everything but its metadata, facets and name is shared, see models/method.py."""

from __future__ import annotations

from ..facets import BLI_FACETS
from ..method import method_model

bli_model = method_model("bli", "Bio-layer interferometry", BLI_FACETS, __file__, version="1.0.0")
