"""Mass photometry: everything but its metadata, facets and name is shared, see models/method.py."""

from __future__ import annotations

from ..facets import MP_FACETS
from ..method import method_model

mp_model = method_model("mp", "Mass photometry", MP_FACETS, __file__, version="1.0.0")
