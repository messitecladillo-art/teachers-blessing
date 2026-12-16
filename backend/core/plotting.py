"""Serialize Agg rendering around Matplotlib's shared font and renderer caches."""

from functools import wraps
from threading import RLock

_plot_lock = RLock()


def serial_plot(fn):
    @wraps(fn)
    def call(*args, **kwargs):
        with _plot_lock:
            return fn(*args, **kwargs)
    return call
