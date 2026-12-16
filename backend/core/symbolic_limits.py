"""Warm spawn workers with exclusive pipes and hard per-task cancellation."""
import atexit
import importlib
import multiprocessing as mp
import os
import queue
import threading
import time


def _entry(pipe):
    try:
        import sympy  # noqa: F401: load once, before accepting work
        import engines.math_verifier  # noqa: F401
        pipe.send((True, "ready"))
        while True:
            module, function, args = pipe.recv()
            try:
                result = getattr(importlib.import_module(module), function)(*args)
                pipe.send((True, result))
            except BaseException as exc:
                pipe.send((False, type(exc).__name__))
    except (EOFError, OSError):
        pass
    finally:
        pipe.close()


class _Worker:
    def __init__(self):
        ctx = mp.get_context("spawn")
        self.pipe, child = ctx.Pipe()
        self.process = ctx.Process(target=_entry, args=(child,), daemon=True)
        try:
            self.process.start()
        except BaseException:
            self.pipe.close()
            raise
        finally:
            child.close()

    def ready(self, timeout=20):
        if not self.pipe.poll(max(0, timeout)) or self.pipe.recv() != (True, "ready"):
            raise TimeoutError("符号工作进程预热失败")

    def close(self):
        self.pipe.close()
        if self.process.pid is not None:
            if self.process.is_alive():
                self.process.terminate()
            self.process.join(.2)
            if self.process.is_alive():
                self.process.kill()
                self.process.join(1)


class _Pool:
    def __init__(self, size):
        self.workers = [None] * size
        self.available = queue.Queue()
        self.closed = False
        try:
            # Spawn all workers first so imports warm concurrently.
            for i in range(size):
                self.workers[i] = _Worker()
            for i, worker in enumerate(self.workers):
                worker.ready()
                self.available.put(i)
        except BaseException:
            self.close()
            raise

    def close(self):
        self.closed = True
        for worker in self.workers:
            if worker is not None:
                worker.close()

    def run(self, module, function, args, seconds):
        deadline = time.monotonic() + seconds
        try:
            slot = self.available.get(timeout=max(0, seconds))
        except queue.Empty:
            raise TimeoutError("符号工作进程繁忙") from None
        worker = self.workers[slot]
        try:
            if self.closed:
                raise OSError("符号工作进程池已关闭")
            if worker is None or not worker.process.is_alive():
                if worker is not None:
                    worker.close()
                worker = _Worker()
                self.workers[slot] = worker
                worker.ready(deadline - time.monotonic())
            worker.pipe.send((module, function, args))
            if not worker.pipe.poll(max(0, deadline - time.monotonic())):
                raise TimeoutError("符号验算超时")
            ok, result = worker.pipe.recv()
            if not ok:
                raise ValueError(result)
            return result
        except BaseException:
            # Never put a timed-out or protocol-failed process back into service.
            if worker is not None:
                worker.close()
            self.workers[slot] = None
            raise
        finally:
            self.available.put(slot)


_pool = None
_pool_lock = threading.RLock()


def warm_pool():
    """Initialize at service startup; cold imports are not a task's compute time."""
    global _pool
    with _pool_lock:
        if _pool is None or _pool.closed:
            try:
                size = max(1, int(os.getenv("EDUFORGE_SYMBOLIC_WORKERS", "4")))
            except ValueError:
                size = 4
            _pool = _Pool(size)
        return _pool


def shutdown_pool():
    global _pool
    with _pool_lock:
        if _pool is not None:
            _pool.close()
            _pool = None


def worker_pids():
    with _pool_lock:
        return [w.process.pid for w in _pool.workers if w and w.process.is_alive()] if _pool else []


def run_isolated(module, function, args, seconds):
    return warm_pool().run(module, function, args, seconds)


atexit.register(shutdown_pool)
