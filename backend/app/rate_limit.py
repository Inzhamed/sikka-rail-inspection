import ipaddress
import threading
import time
from collections import OrderedDict, deque

from fastapi import HTTPException, Request, status


class RateLimiter:
    """In-memory sliding-window limiter. Good enough for a single-instance deployment."""

    def __init__(self, limit: int, window_seconds: int, max_keys: int = 10_000) -> None:
        self.limit = limit
        self.window = window_seconds
        self.max_keys = max_keys
        # Least recently seen key first, which is the one to forget when the table is full.
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = threading.Lock()

    def hit(self, key: str) -> None:
        """Count one request, or raise a 429 when the limit is reached."""
        now = time.monotonic()
        with self._lock:
            hits = self._hits.setdefault(key, deque())
            self._hits.move_to_end(key)
            self._forget_old_keys(now)
            while hits and now - hits[0] >= self.window:
                hits.popleft()
            if len(hits) < self.limit:
                hits.append(now)
                return
            retry_after = int(self.window - (now - hits[0])) + 1 if hits else self.window
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests, please try again later",
            headers={"Retry-After": str(retry_after)},
        )

    def give_back(self, key: str) -> None:
        """Undo the last hit, for a request that was counted but then turned away."""
        with self._lock:
            if hits := self._hits.get(key):
                hits.pop()

    def _forget_old_keys(self, now: float) -> None:
        while len(self._hits) > 1:
            oldest = next(iter(self._hits.values()))
            if len(self._hits) <= self.max_keys and oldest and now - oldest[-1] < self.window:
                return
            self._hits.popitem(last=False)


def client_ip(request: Request) -> str:
    """The visitor's address, from the header named in CLIENT_IP_HEADER if there is one."""
    settings = request.app.state.settings
    if settings.client_ip_header:
        # A header may be sent several times: join them, so entries keep the order proxies added them in.
        entries = ",".join(request.headers.getlist(settings.client_ip_header)).split(",")
        if len(entries) >= settings.client_ip_hops:
            address = _network_of(entries[-settings.client_ip_hops].strip())
            if address:
                return address
    peer = request.client.host if request.client else ""
    return _network_of(peer) or "unknown"


def _network_of(value: str) -> str | None:
    try:
        address = ipaddress.ip_address(value)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address):
        if address.ipv4_mapped:
            return str(address.ipv4_mapped)
        # One home connection owns a whole /64, so single IPv6 addresses are free to rotate.
        return str(ipaddress.ip_network((address, 64), strict=False))
    return str(address)
