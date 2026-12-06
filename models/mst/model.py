"""Microscale thermophoresis: everything but its metadata, facets and name is shared, see models/method.py."""

from __future__ import annotations

from ..facets import MST_FACETS
from ..method import method_model

mst_model = method_model("mst", "Microscale thermophoresis", MST_FACETS, __file__, version="1.0.0")
