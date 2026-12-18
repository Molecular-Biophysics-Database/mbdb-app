"""Models package.

This package contains all model definitions for the repository.
Each model is defined in its own subpackage.
"""

from __future__ import annotations

import logging

# oarepo-model logs, for every model on every process start (each celery worker too), the pid-relations within
# the same record it cannot facet (nothing to facet there) and "Type keyword is already registered", which is
# text_search.py replacing the keyword type on purpose. Only these two are dropped, its other messages stay.
_EXPECTED = ("Cannot generate facets for the pid-relation's 'keys'", "Type %s is already registered")
logging.getLogger("oarepo_model").addFilter(lambda record: not str(record.msg).startswith(_EXPECTED))
