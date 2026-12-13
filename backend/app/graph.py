"""Salinan jaringan Airport/FLIES_TO di memori.

Dipakai untuk peta (/network), detail rute (nama, kota, maskapai per segmen), dan
reachability R0/R1. Data historis tidak berubah selama aplikasi berjalan, jadi cukup
dimuat sekali; reload() dipanggil bila perlu.
"""
import threading
from collections import deque
from dataclasses import dataclass, field

from . import db

_AIRPORTS = """
MATCH (a:Airport)
OPTIONAL MATCH (a)-[:LOCATED_IN]->(c:City)
OPTIONAL MATCH (c)-[:IN_COUNTRY]->(co:Country)
RETURN a.airportId AS id, a.iata AS iata, a.icao AS icao, a.name AS name,
       a.lat AS lat, a.lon AS lon, a.altitude AS altitude, a.timezone AS timezone,
       c.name AS city, co.name AS country
"""

_EDGES = """
MATCH (a:Airport)-[f:FLIES_TO]->(b:Airport)
RETURN a.airportId AS s, b.airportId AS t, f.distanceKm AS km, f.airlineCount AS airlineCount
"""

_SEGMENT_AIRLINES = """
MATCH (al:Airline)-[:LISTS_ROUTE]->(r:RouteRecord)-[:DEPARTS_FROM]->(a:Airport),
      (r)-[:ARRIVES_AT]->(b:Airport)
WHERE r.stops = 0
WITH a, b, al ORDER BY al.name
RETURN a.airportId AS s, b.airportId AS t,
       collect(DISTINCT {airlineId: al.airlineId, code: CASE WHEN al.iata <> '' THEN al.iata ELSE al.icao END, name: al.name}) AS airlines
"""


def code_of(iata: str | None, icao: str | None) -> str:
    return iata if iata and iata not in ("\\N", "") else (icao or "")


@dataclass
class Network:
    airports: dict[int, dict] = field(default_factory=dict)
    out: dict[int, dict[int, dict]] = field(default_factory=dict)   # s -> t -> edge
    inn: dict[int, set[int]] = field(default_factory=dict)          # t -> {s}
    edges: list[dict] = field(default_factory=list)

    def code(self, aid: int) -> str:
        return self.airports[aid]["code"]

    def brief(self, aid: int) -> dict:
        a = self.airports[aid]
        return {k: a[k] for k in ("airportId", "code", "iata", "icao", "name", "city", "country", "lat", "lon")}

    # ---------- rute ----------
    def route_detail(self, ids: list[int]) -> dict:
        segments = []
        total = 0.0
        for s, t in zip(ids, ids[1:]):
            e = self.out.get(s, {}).get(t)
            km = e["distanceKm"] if e else None
            total += km or 0.0
            segments.append({
                "from": self.code(s), "to": self.code(t), "fromId": s, "toId": t,
                "distanceKm": km,
                "airlineCount": e["airlineCount"] if e else 0,
                "airlines": e["airlines"] if e else [],
            })
        return {
            "airports": [self.brief(i) for i in ids],
            "segments": segments,
            "transit": max(len(ids) - 2, 0),
            "totalKm": round(total, 1),
        }

    # ---------- semua rute dengan batas transit ----------
    def hops_to(self, to: int, closed: set[int]) -> dict[int, int]:
        """Jumlah segmen minimum dari tiap bandara ke `to` (BFS mundur, tanpa bandara tertutup)."""
        dist = {to: 0}
        q = deque([to])
        while q:
            u = q.popleft()
            for s in self.inn.get(u, ()):
                if s not in dist and s not in closed:
                    dist[s] = dist[u] + 1
                    q.append(s)
        return dist

    def all_paths(self, frm: int, to: int, max_transit: int, closed: set[int], cap: int) -> tuple[list[list[int]], bool]:
        """Semua jalur sederhana frm→to dengan transit <= max_transit, dari transit tersedikit.
        Pencarian dipangkas dengan jarak-hop ke tujuan, jadi hanya cabang yang masih bisa sampai
        yang ditelusuri. Berhenti bila jumlahnya melewati `cap` (truncated=True)."""
        max_seg = max_transit + 1
        dist = self.hops_to(to, closed)
        if dist.get(frm, max_seg + 1) > max_seg:
            return [], False
        found: list[list[int]] = []
        path = [frm]
        seen = {frm}

        def dfs(u: int) -> bool:
            rem = max_seg - (len(path) - 1)
            for v in self.out.get(u, {}):
                if v == to:
                    found.append(path + [to])
                    if len(found) > cap:
                        return False
                    continue
                if v in seen or v in closed or dist.get(v, rem) > rem - 1:
                    continue
                path.append(v)
                seen.add(v)
                ok = dfs(v)
                path.pop()
                seen.discard(v)
                if not ok:
                    return False
            return True

        complete = dfs(frm)
        return found[:cap], not complete

    # ---------- reachability ----------
    def _reach_from(self, src: int, blocked: set[int]) -> set[int]:
        seen = {src}
        q = deque([src])
        while q:
            u = q.popleft()
            for v in self.out.get(u, {}):
                if v not in seen and v not in blocked:
                    seen.add(v)
                    q.append(v)
        seen.discard(src)
        return seen

    def reachability(self, closed: set[int]) -> tuple[int, int]:
        """R0: pasangan terarah bandara terbuka yang terjangkau pada kondisi normal.
        R1: pasangan yang sama yang masih terjangkau tanpa melewati bandara tertutup."""
        r0 = r1 = 0
        for s in self.airports:
            if s in closed:
                continue
            normal = self._reach_from(s, set()) - closed
            r0 += len(normal)
            after = self._reach_from(s, closed)
            r1 += len(after & normal)
        return r0, r1

    def isolated(self, closed: set[int]) -> list[int]:
        """Bandara terbuka yang tidak punya relasi masuk maupun keluar setelah gangguan."""
        res = []
        for a in self.airports:
            if a in closed:
                continue
            outs = [t for t in self.out.get(a, {}) if t not in closed]
            ins = [s for s in self.inn.get(a, set()) if s not in closed]
            if not outs and not ins:
                res.append(a)
        return res


_net: Network | None = None
_lock = threading.Lock()


def load() -> Network:
    net = Network()
    for r in db.run(_AIRPORTS):
        r["airportId"] = r.pop("id")
        r["code"] = code_of(r["iata"], r["icao"])
        net.airports[r["airportId"]] = r
    airlines = {(r["s"], r["t"]): r["airlines"] for r in db.run(_SEGMENT_AIRLINES)}
    for r in db.run(_EDGES):
        e = {
            "source": r["s"], "target": r["t"], "distanceKm": r["km"],
            "airlineCount": r["airlineCount"], "airlines": airlines.get((r["s"], r["t"]), []),
        }
        net.out.setdefault(r["s"], {})[r["t"]] = e
        net.inn.setdefault(r["t"], set()).add(r["s"])
        net.edges.append(e)
    for a in net.airports.values():
        a["outDegree"] = len(net.out.get(a["airportId"], {}))
        a["inDegree"] = len(net.inn.get(a["airportId"], set()))
    return net


def get() -> Network:
    global _net
    if _net is None:
        with _lock:
            if _net is None:
                _net = load()
    return _net


def reset() -> None:
    global _net
    _net = None
