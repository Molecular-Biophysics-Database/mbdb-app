"""Surface plasmon resonance: everything but its metadata, facets and name is shared, see models/method.py."""

from __future__ import annotations

from ..facets import SPR_FACETS
from ..method import method_model

spr_model = method_model("spr", "Surface plasmon resonance", SPR_FACETS, __file__, version="1.0.0")
