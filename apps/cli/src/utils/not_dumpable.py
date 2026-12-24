"""Imported first by a fork server, so it and all it forks are closed to others.

A fork server is started with ``exec``, which makes it readable through
``/proc`` again. What it forks inherits its setting, so a worker process is
closed before it is handed anything (``pipeline/worker_pool.py``).
"""

from .process_secrets import set_not_dumpable

set_not_dumpable()
