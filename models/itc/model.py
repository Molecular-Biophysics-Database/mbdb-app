"""Isothermal titration calorimetry: everything but its metadata, facets and name is shared, see models/method.py."""

from __future__ import annotations

from ..facets import ITC_FACETS
from ..method import method_model

itc_model = method_model("itc", "Isothermal titration calorimetry", ITC_FACETS, __file__, version="1.0.0")
