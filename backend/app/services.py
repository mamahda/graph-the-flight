"""Logika kueri Q1–Q8 (daftar pertanyaan final). Semua Cypher berparameter; hasil dirapikan untuk React."""

import threading
from datetime import datetime, timezone

from . import config, db, graph
from .errors import ApiError, invalid

# ---------------------------------------------------------------- validasi


def require_airports(*ids: int | None) -> None:
    net = graph.get()
    for i in ids:
        if i is not None and i not in net.airports:
            raise ApiError(
                404,
                "AIRPORT_NOT_FOUND",
                f"Bandara dengan airportId {i} tidak ada di database",
                {"airportId": i},
            )


def validate_pair(frm: int, to: int) -> None:
    if frm == to:
        raise ApiError(400, "SAME_AIRPORT", "Asal dan tujuan tidak boleh sama")
    require_airports(frm, to)


# ---------------------------------------------------------------- Q1: rute optimal dan alternatif

# Q1 transit minimum: semua jalur terpendek (jumlah segmen), seri diputus jarak terkecil.
Q1_HOPS = """
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
MATCH p = ALL SHORTEST (a) (()-[:FLIES_TO]->(x:Airport) WHERE NOT x.airportId IN $closed){1,6} (b)
WITH p, reduce(d = 0.0, r IN relationships(p) | d + r.distanceKm) AS km
RETURN [n IN nodes(p) | n.airportId] AS ids, length(p) - 1 AS transit, round(km, 1) AS totalKm
ORDER BY totalKm LIMIT 1
"""

# Q1 jarak minimum: GDS Dijkstra pada projection (dengan atau tanpa bandara tertutup).
Q1_DIJKSTRA = """
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
CALL gds.shortestPath.dijkstra.stream($graph, {
  sourceNode: a, targetNode: b, relationshipWeightProperty: 'distanceKm'
})
YIELD nodeIds, totalCost
RETURN [n IN gds.util.asNodes(nodeIds) | n.airportId] AS ids, totalCost
"""

# Q1 alternatif: top-K jalur sederhana berdasar transit lalu jarak (maks 4 segmen, tanpa bandara berulang).
Q1_ALT_SIMPLE = """
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
MATCH p = (a) (()-[:FLIES_TO]->(x:Airport) WHERE NOT x.airportId IN $closed){1,4} (b)
WHERE all(n IN nodes(p) WHERE single(m IN nodes(p) WHERE m = n))
WITH p, reduce(d = 0.0, r IN relationships(p) | d + r.distanceKm) AS km
RETURN [n IN nodes(p) | n.airportId] AS ids, length(p) - 1 AS transit, round(km, 1) AS totalKm
ORDER BY transit, totalKm LIMIT $k
"""

# Q1 alternatif berbobot jarak: GDS Yen's k-shortest.
Q1_ALT_YENS = """
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
CALL gds.shortestPath.yens.stream($graph, {
  sourceNode: a, targetNode: b, k: $k, relationshipWeightProperty: 'distanceKm'
})
YIELD index, nodeIds, totalCost
RETURN [n IN gds.util.asNodes(nodeIds) | n.airportId] AS ids, totalCost
ORDER BY index
"""


def best_path(frm: int, to: int, by: str, closed: list[int]) -> list[int] | None:
    if by == "hops":
        rows = db.run(Q1_HOPS, **{"from": frm, "to": to, "closed": closed})
        return rows[0]["ids"] if rows else None
    with db.projection(closed) as g:
        rows = db.run(Q1_DIJKSTRA, graph=g, **{"from": frm, "to": to})
    return rows[0]["ids"] if rows else None


def find_routes(
    frm: int,
    to: int,
    by: str,
    k: int,
    closed: list[int],
    max_transit: int | None = None,
) -> dict:
    validate_pair(frm, to)
    require_airports(*closed)
    if frm in closed or to in closed:
        raise invalid("Bandara asal atau tujuan termasuk bandara yang dikecualikan")
    net = graph.get()
    if max_transit is not None:
        return all_routes(net, frm, to, by, max_transit, closed)
    best = best_path(frm, to, by, closed)
    paths: list[list[int]] = []
    if best:
        paths.append(best)
        if k > 1:
            if by == "hops":
                alts = [
                    r["ids"]
                    for r in db.run(
                        Q1_ALT_SIMPLE,
                        k=k + 1,
                        **{"from": frm, "to": to, "closed": closed},
                    )
                ]
            else:
                with db.projection(closed) as g:
                    alts = [
                        r["ids"]
                        for r in db.run(
                            Q1_ALT_YENS,
                            graph=g,
                            k=min(k * 2, 20),
                            **{"from": frm, "to": to},
                        )
                    ]
                alts = [p for p in alts if len(p) - 1 <= config.MAX_ALT_HOPS]
            for p in alts:
                if p not in paths:
                    paths.append(p)
                if len(paths) >= k:
                    break
    routes = [net.route_detail(p) for p in paths]
    for i, r in enumerate(routes):
        r["rank"] = i + 1
    status = "OK" if routes else "NO_PATH"
    return {
        "status": status,
        "query": {"from": frm, "to": to, "by": by, "k": k, "exclude": closed},
        "origin": net.brief(frm),
        "destination": net.brief(to),
        "routes": routes,
        "found": len(routes),
        "message": None if routes else "Tidak ada rute dalam data historis",
    }


def all_routes(
    net, frm: int, to: int, by: str, max_transit: int, closed: list[int]
) -> dict:
    """Semua rute dengan transit <= max_transit, diurutkan sesuai kriteria."""
    paths, truncated = net.all_paths(
        frm, to, max_transit, set(closed), config.MAX_ROUTES
    )
    routes = [net.route_detail(p) for p in paths]
    key = (
        (lambda r: (r["transit"], r["totalKm"]))
        if by == "hops"
        else (lambda r: (r["totalKm"], r["transit"]))
    )
    routes.sort(key=key)
    for i, r in enumerate(routes):
        r["rank"] = i + 1
    fewest = None
    if not routes:
        d = net.hops_to(to, set(closed)).get(frm)
        fewest = d - 1 if d is not None else None
    by_transit: dict[int, int] = {}
    for r in routes:
        by_transit[r["transit"]] = by_transit.get(r["transit"], 0) + 1
    return {
        "status": "OK" if routes else "NO_PATH",
        "query": {
            "from": frm,
            "to": to,
            "by": by,
            "maxTransit": max_transit,
            "exclude": closed,
        },
        "origin": net.brief(frm),
        "destination": net.brief(to),
        "routes": routes,
        "found": len(routes),
        "truncated": truncated,
        "byTransit": [
            {"transit": t, "count": c} for t, c in sorted(by_transit.items())
        ],
        "fewestTransit": fewest,
        "message": None
        if routes
        else (
            f"Tidak ada rute dengan transit maksimal {max_transit}"
            if fewest is not None
            else "Tidak ada rute dalam data historis"
        ),
    }


# ---------------------------------------------------------------- pendukung Q1: bandara transit

TRANSIT_HUBS = """
MATCH (a:Airport {airportId: $from})-[:FLIES_TO]->(t:Airport)-[:FLIES_TO]->(b:Airport {airportId: $to})
MATCH (t)-[:FLIES_TO]->(d:Airport)
WITH t, count(DISTINCT d) AS onward
OPTIONAL MATCH (t)-[:LOCATED_IN]->(c:City)
RETURN t.airportId AS airportId, CASE WHEN t.iata <> '' THEN t.iata ELSE t.icao END AS code,
       t.name AS name, c.name AS city, onward
ORDER BY onward DESC, code LIMIT 10
"""


def transit_hubs(frm: int, to: int) -> dict:
    validate_pair(frm, to)
    return {"items": db.run(TRANSIT_HUBS, **{"from": frm, "to": to})}


# ---------------------------------------------------------------- reverse transit + closure simulation

Q_TRANSIT_DESTINATIONS = """
MATCH (a:Airport {airportId: $from})-[r1:FLIES_TO]->(t:Airport {airportId: $transit})-[r2:FLIES_TO]->(d:Airport)
WHERE d <> a
WITH a, t, d, round(r1.distanceKm + r2.distanceKm, 1) AS normalKm
CALL (a, t, d) {
  OPTIONAL MATCH p = ALL SHORTEST (a) (()-[:FLIES_TO]->(x:Airport) WHERE x <> t){1,6} (d)
  WITH p,
       CASE WHEN p IS NULL THEN NULL
            ELSE round(reduce(dist = 0.0, r IN relationships(p) | dist + r.distanceKm), 1)
       END AS altKm
  ORDER BY altKm ASC
  LIMIT 1
  RETURN CASE WHEN p IS NULL THEN NULL ELSE [n IN nodes(p) | n.airportId] END AS altIds
}
RETURN d.airportId AS destId, normalKm, altIds
"""


def transit_destinations(frm: int, transit: int) -> dict:
    if frm == transit:
        raise ApiError(400, "SAME_AIRPORT", "Bandara asal dan transit tidak boleh sama")
    require_airports(frm, transit)
    net = graph.get()
    origin_brief = net.brief(frm)
    transit_brief = net.brief(transit)
    has_link = transit in net.out.get(frm, {})
    if not has_link:
        return {
            "status": "NO_TRANSIT_LINK",
            "origin": origin_brief,
            "transit": transit_brief,
            "summary": {
                "total": 0,
                "unreachable": 0,
                "rerouted": 0,
                "directAvailable": 0,
            },
            "items": [],
            "message": f"Tidak ada penerbangan langsung dari {origin_brief['code']} ke {transit_brief['code']} dalam data historis",
            "computedAt": datetime.now(timezone.utc).isoformat(),
        }

    rows = db.run(Q_TRANSIT_DESTINATIONS, **{"from": frm, "transit": transit})
    items = []
    counts = {"UNREACHABLE": 0, "REROUTED": 0, "DIRECT_AVAILABLE": 0}
    status_order = {"UNREACHABLE": 0, "REROUTED": 1, "DIRECT_AVAILABLE": 2}
    direct_from_origin = net.out.get(frm, {})

    for r in rows:
        dest_id = r["destId"]
        normal = net.route_detail([frm, transit, dest_id])
        alt_ids = r["altIds"]
        if alt_ids is None:
            status = "UNREACHABLE"
            alt = None
            delta = None
        else:
            alt = net.route_detail(alt_ids)
            status = "DIRECT_AVAILABLE" if alt["transit"] == 0 else "REROUTED"
            delta = {
                "transit": alt["transit"] - normal["transit"],
                "km": round(alt["totalKm"] - normal["totalKm"], 1),
            }
        counts[status] += 1
        items.append(
            {
                "destination": net.brief(dest_id),
                "hasDirect": dest_id in direct_from_origin,
                "status": status,
                "normal": normal,
                "after": alt,
                "delta": delta,
            }
        )

    items.sort(
        key=lambda it: (
            status_order[it["status"]],
            -(it["after"]["transit"] if it["after"] else 0),
            -(it["delta"]["km"] if it["delta"] else 0.0),
            it["destination"]["code"],
        )
    )
    return {
        "status": "OK" if items else "NO_DESTINATIONS",
        "origin": origin_brief,
        "transit": transit_brief,
        "summary": {
            "total": len(items),
            "unreachable": counts["UNREACHABLE"],
            "rerouted": counts["REROUTED"],
            "directAvailable": counts["DIRECT_AVAILABLE"],
        },
        "items": items,
        "message": None
        if items
        else f"Tidak ada tujuan lanjutan dari {transit_brief['code']} selain {origin_brief['code']}",
        "computedAt": datetime.now(timezone.utc).isoformat(),
    }


# ---------------------------------------------------------------- Q3: bandara kritis

Q3_BETWEENNESS = """
CALL gds.betweenness.stream($graph)
YIELD nodeId, score
RETURN gds.util.asNode(nodeId).airportId AS airportId, score
ORDER BY score DESC
"""

_critical_cache: dict | None = None
_critical_lock = threading.Lock()


def critical_all(refresh: bool = False) -> dict:
    global _critical_cache
    with _critical_lock:
        if _critical_cache is None or refresh:
            db.ensure_base_graph(force=refresh)
            rows = db.run(Q3_BETWEENNESS, graph=config.BASE_GRAPH)
            top = rows[0]["score"] if rows and rows[0]["score"] else 1.0
            net = graph.get()
            items = []
            for i, r in enumerate(rows):
                a = net.airports[r["airportId"]]
                items.append(
                    {
                        **net.brief(r["airportId"]),
                        "rank": i + 1,
                        "score": round(r["score"], 2),
                        "normalized": round(r["score"] / top, 4) if top else 0.0,
                        "outDegree": a["outDegree"],
                        "inDegree": a["inDegree"],
                    }
                )
            _critical_cache = {
                "computedAt": datetime.now(timezone.utc).isoformat(),
                "items": items,
            }
        return _critical_cache


def critical(top: int, country: str | None, refresh: bool = False) -> dict:
    data = critical_all(refresh)
    items = data["items"]
    if country:
        items = [i for i in items if (i["country"] or "").lower() == country.lower()]
    return {
        "computedAt": data["computedAt"],
        "total": len(data["items"]),
        "items": items[:top],
    }


def betweenness_rank(aid: int) -> int | None:
    try:
        for i in critical_all()["items"]:
            if i["airportId"] == aid:
                return i["rank"]
    except ApiError:
        return None
    return None


# ---------------------------------------------------------------- Q6: reachability dan fragmentasi (simulasi penutupan)

Q6_WCC = """
CALL gds.wcc.stream($graph)
YIELD componentId
WITH componentId, count(*) AS size
RETURN count(*) AS components, max(size) AS largest, sum(size) AS nodes
"""


def wcc(graph_name: str) -> dict:
    r = db.run(Q6_WCC, graph=graph_name)[0]
    nodes = r["nodes"] or 0
    return {
        "components": r["components"],
        "largest": r["largest"] or 0,
        "largestPct": round(100 * (r["largest"] or 0) / nodes, 1) if nodes else None,
        "airports": nodes,
    }


_wcc_normal: dict | None = None


def wcc_normal() -> dict:
    global _wcc_normal
    if _wcc_normal is None:
        db.ensure_base_graph()
        _wcc_normal = wcc(config.BASE_GRAPH)
    return _wcc_normal


def loss_pct(r0: int, r1: int) -> float | None:
    return None if r0 == 0 else round(100 * (r0 - r1) / r0, 2)


def _route_compare(frm: int, to: int, by: str, closed: list[int]) -> dict:
    net = graph.get()
    base = {
        "origin": net.brief(frm),
        "destination": net.brief(to),
        "before": None,
        "after": None,
        "delta": None,
    }
    if frm in closed or to in closed:
        base["status"] = "ORIGIN_CLOSED" if frm in closed else "DESTINATION_CLOSED"
        base["message"] = "Asal ditutup" if frm in closed else "Tujuan ditutup"
        before = best_path(frm, to, by, [])
        base["before"] = net.route_detail(before) if before else None
        return base
    before = best_path(frm, to, by, [])
    if before is None:
        return {
            **base,
            "status": "NO_PATH_BEFORE",
            "message": "Tidak ada rute dalam data historis",
        }
    base["before"] = net.route_detail(before)
    if not set(before) & set(closed):
        base["after"] = base["before"]
        base["status"] = "UNAFFECTED"
        base["message"] = "Rute tidak terdampak"
        base["delta"] = {"transit": 0, "km": 0.0}
        return base
    after = best_path(frm, to, by, closed)
    if after is None:
        base["status"] = "NO_PATH"
        base["message"] = "Terputus"
        return base
    base["after"] = net.route_detail(after)
    base["status"] = "REROUTED"
    base["message"] = "Rute dialihkan"
    base["delta"] = {
        "transit": base["after"]["transit"] - base["before"]["transit"],
        "km": round(base["after"]["totalKm"] - base["before"]["totalKm"], 1),
    }
    return base


def simulate(
    closed: list[int], frm: int | None, to: int | None, by: str = "hops"
) -> dict:
    if not 1 <= len(closed) <= config.MAX_CLOSED:
        raise invalid(f"Jumlah bandara ditutup harus 1–{config.MAX_CLOSED}")
    closed = list(dict.fromkeys(closed))
    require_airports(*closed, frm, to)
    if (frm is None) != (to is None):
        raise invalid("Asal dan tujuan harus diisi berdua atau dikosongkan berdua")
    if frm is not None and frm == to:
        raise ApiError(400, "SAME_AIRPORT", "Asal dan tujuan tidak boleh sama")
    net = graph.get()
    cs = set(closed)
    r0, r1 = net.reachability(cs)
    before = wcc_normal()
    with db.projection(closed) as g:
        after = wcc(g)
    iso = net.isolated(cs)
    return {
        "closed": [net.brief(c) for c in closed],
        "reachability": {
            "R0": r0,
            "R1": r1,
            "lostPairs": r0 - r1,
            "lossPct": loss_pct(r0, r1),
        },
        "components": {"before": before, "after": after},
        "isolated": [net.brief(i) for i in sorted(iso, key=net.code)],
        "route": _route_compare(frm, to, by, closed) if frm is not None else None,
        "computedAt": datetime.now(timezone.utc).isoformat(),
    }


# ---------------------------------------------------------------- pendukung Q6: ranking dampak penutupan

_impact_cache: dict[int, dict] = {}
_impact_time: dict[int, str] = {}


def impact_for(aid: int) -> dict:
    if aid not in _impact_cache:
        require_airports(aid)
        net = graph.get()
        r0, r1 = net.reachability({aid})
        with db.projection([aid]) as g:
            comp = wcc(g)
        _impact_cache[aid] = {
            **net.brief(aid),
            "R0": r0,
            "R1": r1,
            "lossPct": loss_pct(r0, r1),
            "isolated": len(net.isolated({aid})),
            "componentsAfter": comp["components"],
        }
        _impact_time[aid] = datetime.now(timezone.utc).isoformat()
    return _impact_cache[aid]


def impact_ranking(candidates: list[int] | None) -> dict:
    crit = critical_all()["items"]
    scores = {i["airportId"]: i for i in crit}
    if not candidates:
        candidates = [i["airportId"] for i in crit[:10]]
    rows = []
    for c in candidates:
        row = dict(impact_for(c))
        row["betweenness"] = scores.get(c, {}).get("score")
        row["betweennessRank"] = scores.get(c, {}).get("rank")
        rows.append(row)
    rows.sort(key=lambda r: (r["lossPct"] is None, -(r["lossPct"] or 0)))
    for i, r in enumerate(rows):
        r["rank"] = i + 1
    times = [_impact_time[c] for c in candidates if c in _impact_time]
    return {"computedAt": max(times) if times else None, "items": rows}


def cached_impact(aid: int) -> dict | None:
    return _impact_cache.get(aid)


# ---------------------------------------------------------------- Q7: rute satu maskapai

Q7_SINGLE = """
MATCH (a:Airport)-[f:FLIES_TO]->(b:Airport) WHERE f.airlineCount = 1
MATCH (al:Airline)-[:LISTS_ROUTE]->(r:RouteRecord)-[:DEPARTS_FROM]->(a), (r)-[:ARRIVES_AT]->(b)
OPTIONAL MATCH (a)-[:LOCATED_IN]->(ca:City)-[:IN_COUNTRY]->(c:Country)
OPTIONAL MATCH (b)-[:LOCATED_IN]->(cb:City)
WITH a, b, f, al, ca, cb, c
WHERE ($country IS NULL OR c.name = $country)
  AND ($airline IS NULL OR al.airlineId = $airline)
RETURN DISTINCT a.airportId AS fromId, CASE WHEN a.iata <> '' THEN a.iata ELSE a.icao END AS fromCode, ca.name AS fromCity,
       b.airportId AS toId, CASE WHEN b.iata <> '' THEN b.iata ELSE b.icao END AS toCode, cb.name AS toCity,
       al.airlineId AS airlineId, CASE WHEN al.iata <> '' THEN al.iata ELSE al.icao END AS airlineCode, al.name AS airline,
       round(f.distanceKm, 1) AS distanceKm, c.name AS country
"""

Q7_TOTAL = """
MATCH (a:Airport)-[f:FLIES_TO]->(:Airport)
OPTIONAL MATCH (a)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(c:Country)
WITH f, c WHERE $country IS NULL OR c.name = $country
RETURN count(f) AS total
"""


def single_airline_routes(
    country: str | None, airline: int | None, sort: str, page: int, size: int
) -> dict:
    rows = db.run(Q7_SINGLE, country=country, airline=airline)
    if sort == "asal":
        rows.sort(key=lambda r: (r["fromCode"], r["toCode"]))
    else:
        rows.sort(key=lambda r: -(r["distanceKm"] or 0))
    total_direct = db.run(Q7_TOTAL, country=country)[0]["total"]
    by_airline: dict[int, dict] = {}
    for r in rows:
        x = by_airline.setdefault(
            r["airlineId"],
            {
                "airlineId": r["airlineId"],
                "code": r["airlineCode"],
                "name": r["airline"],
                "routes": 0,
            },
        )
        x["routes"] += 1
    top_airlines = sorted(by_airline.values(), key=lambda x: -x["routes"])
    start = (page - 1) * size
    return {
        "total": len(rows),
        "directTotal": total_direct,
        "pct": round(100 * len(rows) / total_direct, 1) if total_direct else None,
        "page": page,
        "size": size,
        "items": rows[start : start + size],
        "airlines": top_airlines,
    }


# ---------------------------------------------------------------- scenarios


# ---------------------------------------------------------------- Q2: rekomendasi rute langsung baru

# Link prediction: pasangan tanpa FLIES_TO langsung yang terhubung lewat bandara transit bersama.
# Jarak langsung dihitung Haversine (R = 6371 km, sama dengan ETL) dari lat/lon.
Q2_NEW_ROUTES = """
MATCH (a:Airport)-[r1:FLIES_TO]-(h:Airport)-[r2:FLIES_TO]-(b:Airport)
WHERE a.airportId < b.airportId AND NOT (a)-[:FLIES_TO]-(b)
WITH a, b, count(DISTINCT h) AS commonHubs,
     min(r1.distanceKm + r2.distanceKm) AS transitKm,
     collect(DISTINCT CASE WHEN h.iata <> '' THEN h.iata ELSE h.icao END) AS hubs
MATCH (a)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(ca:Country)
MATCH (b)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(cb:Country)
WHERE ($country IS NULL OR ca.name = $country OR cb.name = $country)
  AND ($scope = 'all' OR ($scope = 'domestic' AND ca = cb) OR ($scope = 'international' AND ca <> cb))
WITH a, b, ca, cb, commonHubs, transitKm, hubs,
     2 * 6371 * asin(sqrt(sin(radians(b.lat - a.lat) / 2) ^ 2
       + cos(radians(a.lat)) * cos(radians(b.lat)) * sin(radians(b.lon - a.lon) / 2) ^ 2)) AS directKm
WHERE directKm >= $minKm
RETURN a.airportId AS fromId, b.airportId AS toId, ca.name AS fromCountry, cb.name AS toCountry,
       commonHubs, hubs[0..5] AS hubs,
       round(directKm, 1) AS directKm, round(transitKm, 1) AS transitKm,
       round(transitKm - directKm, 1) AS savingKm,
       round(100 * (transitKm - directKm) / transitKm, 1) AS savingPct
ORDER BY commonHubs DESC, savingKm DESC
LIMIT $k
"""


def new_routes(country: str | None, scope: str, min_km: float, k: int) -> dict:
    net = graph.get()
    rows = db.run(Q2_NEW_ROUTES, country=country, scope=scope, minKm=float(min_km), k=k)
    items = []
    for i, r in enumerate(rows):
        items.append(
            {
                "rank": i + 1,
                "from": net.brief(r["fromId"]),
                "to": net.brief(r["toId"]),
                "domestic": r["fromCountry"] == r["toCountry"],
                **{
                    key: r[key]
                    for key in (
                        "commonHubs",
                        "hubs",
                        "directKm",
                        "transitKm",
                        "savingKm",
                        "savingPct",
                    )
                },
            }
        )
    return {
        "query": {"country": country, "scope": scope, "minKm": min_km, "k": k},
        "items": items,
    }


# Simpan hasil Q2 ke Neo4j sebagai relationship POTENTIAL_ROUTE (pakai MERGE agar tidak duplikat).
Q2_SAVE_POTENTIAL = """
MATCH (a:Airport)-[r1:FLIES_TO]-(h:Airport)-[r2:FLIES_TO]-(b:Airport)
WHERE a.airportId < b.airportId AND NOT (a)-[:FLIES_TO]-(b)
WITH a, b, count(DISTINCT h) AS commonHubs,
     min(r1.distanceKm + r2.distanceKm) AS transitKm,
     collect(DISTINCT CASE WHEN h.iata <> '' THEN h.iata ELSE h.icao END) AS hubs
MATCH (a)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(ca:Country)
MATCH (b)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(cb:Country)
WHERE ($country IS NULL OR ca.name = $country OR cb.name = $country)
  AND ($scope = 'all' OR ($scope = 'domestic' AND ca = cb) OR ($scope = 'international' AND ca <> cb))
WITH a, b, ca, cb, commonHubs, transitKm, hubs,
     2 * 6371 * asin(sqrt(sin(radians(b.lat - a.lat) / 2) ^ 2
       + cos(radians(a.lat)) * cos(radians(b.lat)) * sin(radians(b.lon - a.lon) / 2) ^ 2)) AS directKm
WHERE directKm >= $minKm
WITH a, b, commonHubs, hubs[0..5] AS hubs,
     round(directKm, 1) AS directKm,
     round(transitKm, 1) AS transitKm,
     round(transitKm - directKm, 1) AS savingKm,
     round(100 * (transitKm - directKm) / transitKm, 1) AS savingPct
ORDER BY commonHubs DESC, savingKm DESC
LIMIT $k
MERGE (a)-[r:POTENTIAL_ROUTE]->(b)
SET r.commonHubs = commonHubs,
    r.hubs = hubs,
    r.directKm = directKm,
    r.transitKm = transitKm,
    r.savingKm = savingKm,
    r.savingPct = savingPct,
    r.updatedAt = datetime()
RETURN a.airportId AS fromId, b.airportId AS toId
"""

Q2_LIST_POTENTIAL = """
MATCH (a:Airport)-[r:POTENTIAL_ROUTE]->(b:Airport)
OPTIONAL MATCH (a)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(ca:Country)
OPTIONAL MATCH (b)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(cb:Country)
RETURN a.airportId AS fromId, b.airportId AS toId,
       ca.name AS fromCountry, cb.name AS toCountry,
       r.commonHubs AS commonHubs, coalesce(r.hubs, []) AS hubs,
       r.directKm AS directKm, r.transitKm AS transitKm,
       r.savingKm AS savingKm, r.savingPct AS savingPct,
       toString(r.updatedAt) AS updatedAt
ORDER BY r.commonHubs DESC, r.savingKm DESC, fromId, toId
"""


def list_potential_routes() -> dict:
    net = graph.get()
    rows = db.run(Q2_LIST_POTENTIAL)
    items = []
    for i, r in enumerate(rows):
        if r["fromId"] not in net.airports or r["toId"] not in net.airports:
            continue
        items.append({
            "rank": i + 1,
            "from": net.brief(r["fromId"]),
            "to": net.brief(r["toId"]),
            "domestic": r["fromCountry"] == r["toCountry"],
            **{key: r[key] for key in ("commonHubs", "hubs", "directKm", "transitKm", "savingKm", "savingPct", "updatedAt")},
        })
    return {"total": len(items), "items": items}


def save_potential_routes(country: str | None, scope: str, min_km: float, k: int, replace: bool = False) -> dict:
    if replace:
        db.write("MATCH ()-[r:POTENTIAL_ROUTE]->() DELETE r RETURN count(r) AS n")
    rows = db.write(Q2_SAVE_POTENTIAL, country=country, scope=scope, minKm=float(min_km), k=k)
    reset_stats()
    data = list_potential_routes()
    return {"saved": len(rows), **data}


def delete_potential_route(from_id: int, to_id: int) -> None:
    rows = db.write(
        "MATCH (a:Airport {airportId: $from})-[r:POTENTIAL_ROUTE]-(b:Airport {airportId: $to}) DELETE r RETURN count(r) AS n",
        **{"from": from_id, "to": to_id},
    )
    if not rows or rows[0]["n"] == 0:
        raise ApiError(404, "POTENTIAL_ROUTE_NOT_FOUND", "Rute potensial tidak ditemukan di database")
    reset_stats()


def clear_potential_routes() -> int:
    rows = db.write("MATCH ()-[r:POTENTIAL_ROUTE]->() DELETE r RETURN count(r) AS n")
    reset_stats()
    return rows[0]["n"] if rows else 0


# ---------------------------------------------------------------- Q4: ketergantungan negara pada hub

# Indikator 1: porsi tujuan internasional yang hanya dilayani satu bandara di negara itu.
Q4_DEPENDENCY = """
MATCH (c:Country)-[:IN_REGION]->(reg:Region)
MATCH (x:Airport)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(c)
WITH reg, c, count(x) AS jumlahBandara
MATCH (a:Airport)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(c)
MATCH (a)-[:FLIES_TO]->(b:Airport)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(d:Country)
WHERE d <> c
WITH reg, c, jumlahBandara, b, collect(DISTINCT a) AS asal
WITH reg, c, jumlahBandara, count(b) AS totalTujuan,
     collect(CASE WHEN size(asal) = 1 THEN asal[0] END) AS eksklusif
UNWIND (CASE WHEN size(eksklusif) = 0 THEN [null] ELSE eksklusif END) AS hub
WITH reg, c, jumlahBandara, totalTujuan, hub, count(hub) AS tujuanEksklusif
ORDER BY tujuanEksklusif DESC
WITH reg, c, jumlahBandara, totalTujuan,
     collect({hub: hub.airportId, n: tujuanEksklusif})[0] AS utama
RETURN reg.name AS kawasan, c.name AS negara, jumlahBandara,
       totalTujuan AS tujuanInternasional,
       utama.hub AS hubUtama, utama.n AS tujuanEksklusif,
       round(100.0 * utama.n / totalTujuan, 1) AS ketergantunganPct,
       jumlahBandara = 1 AS bandaraTunggal
ORDER BY bandaraTunggal, ketergantunganPct DESC
"""

# Indikator 2: porsi skor betweenness (Q3) negara yang dimiliki bandara tertingginya.
Q4_CENTRALITY = """
CALL gds.betweenness.stream($graph)
YIELD nodeId, score
WITH gds.util.asNode(nodeId) AS a, score
MATCH (a)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(c:Country)
WITH c, a, score
ORDER BY score DESC
WITH c, collect({id: a.airportId, s: score}) AS bandara, sum(score) AS total
WHERE total > 0
RETURN c.name AS negara, bandara[0].id AS hubUtama,
       round(100.0 * bandara[0].s / total, 1) AS porsiCentralityPct
"""

# Rincian per bandara: tujuan internasional dan tujuan eksklusif (untuk tabel rincian per negara).
Q4_AIRPORTS = """
MATCH (a:Airport)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(c:Country)
MATCH (a)-[:FLIES_TO]->(b:Airport)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(d:Country)
WHERE d <> c
WITH c, b, collect(DISTINCT a) AS asal
UNWIND asal AS a
WITH c, a, count(b) AS tujuan,
     collect(CASE WHEN size(asal) = 1 THEN CASE WHEN b.iata <> '' THEN b.iata ELSE b.icao END END) AS eksklusif
RETURN c.name AS negara, a.airportId AS airportId, tujuan, size(eksklusif) AS tujuanEksklusif, eksklusif
ORDER BY negara, tujuanEksklusif DESC, tujuan DESC
"""

# Koneksi internasional (FLIES_TO lintas negara) per bandara asal, untuk ringkasan tingkat kawasan.
Q4_INTL_EDGES = """
MATCH (a:Airport)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(c:Country)
MATCH (a)-[f:FLIES_TO]->(:Airport)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(d:Country)
WHERE d <> c
OPTIONAL MATCH (c)-[:IN_REGION]->(reg:Region)
RETURN a.airportId AS airportId, reg.name AS region, count(f) AS n
"""


def hub_dependency() -> dict:
    net = graph.get()
    rows = db.run(Q4_DEPENDENCY)
    db.ensure_base_graph()
    cent = {r["negara"]: r for r in db.run(Q4_CENTRALITY, graph=config.BASE_GRAPH)}
    per_airport: dict[str, list[dict]] = {}
    for r in db.run(Q4_AIRPORTS):
        per_airport.setdefault(r["negara"], []).append(
            {
                **net.brief(r["airportId"]),
                "destinations": r["tujuan"],
                "exclusive": r["tujuanEksklusif"],
                "exclusiveCodes": sorted(r["eksklusif"]),
            }
        )
    items = []
    for r in rows:
        c = cent.get(r["negara"])
        items.append(
            {
                "region": r["kawasan"],
                "country": r["negara"],
                "airports": r["jumlahBandara"],
                "intlDestinations": r["tujuanInternasional"],
                "hub": net.brief(r["hubUtama"]) if r["hubUtama"] is not None else None,
                "exclusive": r["tujuanEksklusif"],
                "dependencyPct": r["ketergantunganPct"],
                "singleAirport": r["bandaraTunggal"],
                "centralityHub": net.brief(c["hubUtama"]) if c else None,
                "centralityPct": c["porsiCentralityPct"] if c else None,
                "byAirport": per_airport.get(r["negara"], []),
            }
        )
    # Ringkasan kawasan: porsi koneksi internasional yang berangkat dari 5 bandara teratas Q3.
    top5 = [i["airportId"] for i in critical_all()["items"][:5]]
    edges = db.run(Q4_INTL_EDGES)
    total = sum(e["n"] for e in edges)
    from_top = sum(e["n"] for e in edges if e["airportId"] in top5)
    region = {
        "name": next((e["region"] for e in edges if e["region"]), None),
        "connections": total,
        "top5": [net.brief(i) for i in top5],
        "top5Connections": from_top,
        "top5Pct": round(100 * from_top / total, 1) if total else None,
    }
    return {"region": region, "items": items}


# ---------------------------------------------------------------- Q5: bandara pengganti

# Kemiripan tujuan (Jaccard), cakupan tujuan (coverage) dan jarak Haversine dari bandara yang ditutup.
# Bandara tertutup tidak dihitung sebagai kandidat maupun tujuan; kandidat sendiri dikeluarkan
# dari daftar tujuan bandara tertutup supaya perbandingan adil.
Q5_SUBSTITUTES = """
MATCH (a:Airport {airportId: $target})
MATCH (b:Airport) WHERE NOT b.airportId IN $closed
WITH a, b,
     [(a)-[:FLIES_TO]->(d:Airport) WHERE NOT d.airportId IN $closed AND d <> b | d.airportId] AS aa,
     [(b)-[:FLIES_TO]->(d:Airport) WHERE NOT d.airportId IN $closed | d.airportId] AS bb
WITH a, b, aa, bb, size([x IN aa WHERE x IN bb]) AS common,
     2 * 6371 * asin(sqrt(sin(radians(b.lat - a.lat) / 2) ^ 2
       + cos(radians(a.lat)) * cos(radians(b.lat)) * sin(radians(b.lon - a.lon) / 2) ^ 2)) AS km
WHERE size(aa) > 0 AND common > 0 AND ($maxKm IS NULL OR km <= $maxKm)
RETURN b.airportId AS airportId, common, size(aa) AS targetDestinations, size(bb) AS candidateDestinations,
       round(1.0 * common / (size(aa) + size(bb) - common), 4) AS jaccard,
       round(1.0 * common / size(aa), 4) AS coverage,
       round(km, 1) AS km
ORDER BY coverage DESC, jaccard DESC, km ASC
LIMIT $k
"""

Q5_SCENARIO = """
MATCH (s:DisruptionScenario {scenarioId: $id})-[:AFFECTS]->(a:Airport)
RETURN s.scenarioId AS scenarioId, s.name AS name, collect(a.airportId) AS closed
"""


def substitutes(
    target: int | None, scenario: str | None, max_km: float | None, k: int
) -> dict:
    net = graph.get()
    closed: list[int] = []
    scen = None
    if scenario:
        rows = db.run(Q5_SCENARIO, id=scenario)
        if not rows:
            raise ApiError(404, "SCENARIO_NOT_FOUND", f"Skenario {scenario} tidak ada")
        scen = rows[0]
        closed = sorted(scen["closed"])
        if target is None:
            target = closed[0]
        elif target not in closed:
            raise invalid(
                "Bandara yang dipilih tidak termasuk bandara yang ditutup pada skenario ini"
            )
    if target is None:
        raise invalid("Pilih bandara yang ditutup atau skenario")
    require_airports(target)
    if target not in closed:
        closed.append(target)
    rows = db.run(Q5_SUBSTITUTES, target=target, closed=closed, maxKm=max_km, k=k)
    items = [
        {
            "rank": i + 1,
            **net.brief(r["airportId"]),
            **{x: r[x] for x in r if x != "airportId"},
        }
        for i, r in enumerate(rows)
    ]
    return {
        "target": net.brief(target),
        "targetDestinations": len(
            [t for t in net.out.get(target, {}) if t not in closed]
        ),
        "closed": [net.brief(c) for c in closed],
        "scenario": {"scenarioId": scen["scenarioId"], "name": scen["name"]}
        if scen
        else None,
        "query": {"maxKm": max_km, "k": k},
        "items": items,
    }


# ---------------------------------------------------------------- Q8: jenis pesawat dominan

# Hitung catatan rute unik (RouteRecord) per jenis pesawat, bukan jumlah penerbangan.
# Rute strategis = rute yang berangkat dari atau menuju 10 bandara dengan betweenness tertinggi (Q3).
Q8_AIRCRAFT = """
MATCH (r:RouteRecord)-[:DEPARTS_FROM]->(a:Airport)
MATCH (r)-[:ARRIVES_AT]->(b:Airport)
MATCH (a)-[f:FLIES_TO]->(b)
MATCH (r)-[:USES]->(ac:AircraftType)
WHERE f.distanceKm >= $minKm
  AND (NOT $international OR r:InternationalRoute)
  AND ($strategicAirportIds IS NULL
       OR a.airportId IN $strategicAirportIds
       OR b.airportId IN $strategicAirportIds)
WITH ac, count(DISTINCT r) AS routeRecords, count(DISTINCT f) AS connections,
     avg(f.distanceKm) AS avgKm, max(f.distanceKm) AS maxKm
RETURN ac.code AS code, ac.name AS name, routeRecords, connections,
       round(avgKm, 1) AS avgKm, round(maxKm, 1) AS maxKm
ORDER BY routeRecords DESC, code
LIMIT $k
"""

Q8_TOTAL = """
MATCH (r:RouteRecord)-[:DEPARTS_FROM]->(a:Airport)
MATCH (r)-[:ARRIVES_AT]->(b:Airport)
MATCH (a)-[f:FLIES_TO]->(b)
WHERE f.distanceKm >= $minKm
  AND (NOT $international OR r:InternationalRoute)
  AND ($strategicAirportIds IS NULL
       OR a.airportId IN $strategicAirportIds
       OR b.airportId IN $strategicAirportIds)
RETURN count(DISTINCT r) AS records,
       count(DISTINCT CASE WHEN EXISTS { (r)-[:USES]->(:AircraftType) } THEN r END) AS withAircraft,
       count(DISTINCT f) AS connections
"""


def aircraft_types(min_km: float, international: bool, strategic: bool, k: int) -> dict:
    net = graph.get()
    strategic_ids = (
        [i["airportId"] for i in critical_all()["items"][:10]] if strategic else None
    )
    params = {
        "minKm": float(min_km),
        "international": international,
        "strategicAirportIds": strategic_ids,
    }
    rows = db.run(Q8_AIRCRAFT, k=k, **params)
    tot = db.run(Q8_TOTAL, **params)[0]
    base = tot["withAircraft"] or 0
    items = [
        {
            "rank": i + 1,
            **r,
            "sharePct": round(100 * r["routeRecords"] / base, 1) if base else None,
        }
        for i, r in enumerate(rows)
    ]
    return {
        "query": {
            "minKm": min_km,
            "international": international,
            "strategic": strategic,
            "k": k,
        },
        "strategicAirports": [net.brief(i) for i in strategic_ids]
        if strategic_ids
        else [],
        "totals": tot,
        "items": items,
    }


# ---------------------------------------------------------------- Q10: node Hub dari bandara dengan tujuan langsung terbanyak

# Hasil hitungan disimpan sebagai node Hub (Airport-ACTS_AS->Hub-SERVES->Airport). MERGE agar tidak duplikat.
Q10_SAVE_HUBS = """
MATCH (a:Airport)-[:FLIES_TO]->(b:Airport)
WITH a, count(b) AS jumlahTujuan
ORDER BY jumlahTujuan DESC
LIMIT 10
MERGE (h:Hub {hubId: a.airportId})
SET h.name = a.name, h.iata = a.iata, h.destinationCount = jumlahTujuan
MERGE (a)-[:ACTS_AS]->(h)
RETURN h.hubId AS hubId
"""

Q10_SAVE_SERVES = """
MATCH (h:Hub)<-[:ACTS_AS]-(a:Airport)-[f:FLIES_TO]->(b:Airport)
MERGE (h)-[s:SERVES]->(b)
SET s.distanceKm = f.distanceKm
RETURN count(s) AS n
"""

Q10_SAVE_BETWEENNESS = """
CALL gds.betweenness.stream($graph)
YIELD nodeId, score
WITH gds.util.asNode(nodeId) AS a, score
MATCH (a)-[:ACTS_AS]->(h:Hub)
SET h.betweenness = round(score, 1)
RETURN count(h) AS n
"""

Q10_LIST_HUBS = """
MATCH (a:Airport)-[:ACTS_AS]->(h:Hub)
OPTIONAL MATCH (h)-[s:SERVES]->(b:Airport)
WITH a, h, s, b
ORDER BY s.distanceKm DESC
WITH a, h, collect(CASE WHEN b IS NULL THEN null ELSE {airportId: b.airportId, distanceKm: s.distanceKm} END) AS destinations
RETURN a.airportId AS airportId, h.destinationCount AS destinationCount, h.betweenness AS betweenness, destinations
ORDER BY destinationCount DESC, betweenness DESC, airportId
"""


def list_hubs() -> dict:
    net = graph.get()
    rows = [r for r in db.run(Q10_LIST_HUBS) if r["airportId"] in net.airports]
    items = []
    for i, r in enumerate(rows):
        items.append({
            "rank": i + 1,
            **net.brief(r["airportId"]),
            "destinationCount": r["destinationCount"],
            "betweenness": r["betweenness"],
            "destinations": [
                {**net.brief(d["airportId"]), "distanceKm": d["distanceKm"]}
                for d in r["destinations"] if d["airportId"] in net.airports
            ],
        })
    return {"total": len(items), "serves": sum(len(i["destinations"]) for i in items), "items": items}


def save_hubs() -> dict:
    db.ensure_base_graph()  # gagal lebih dulu bila GDS tidak ada, sebelum ada node yang ditulis
    db.write(Q10_SAVE_HUBS)
    db.write(Q10_SAVE_SERVES)
    db.write(Q10_SAVE_BETWEENNESS, graph=config.BASE_GRAPH)
    reset_stats()
    return list_hubs()


def clear_hubs() -> int:
    rows = db.write("MATCH (h:Hub) DETACH DELETE h RETURN count(h) AS n")
    reset_stats()
    return rows[0]["n"] if rows else 0


def list_scenarios() -> list[dict]:
    rows = db.run("""
        MATCH (s:DisruptionScenario)
        OPTIONAL MATCH (s)-[:AFFECTS]->(a:Airport)
        WITH s, collect({airportId: a.airportId, code: CASE WHEN a.iata <> '' THEN a.iata ELSE a.icao END}) AS closed
        RETURN s.scenarioId AS scenarioId, s.name AS name, s.severity AS severity, s.description AS description,
               s.lossPct AS lossPct, toString(s.createdAt) AS createdAt, s.fromId AS fromId, s.toId AS toId,
               [c IN closed WHERE c.airportId IS NOT NULL] AS closed
        ORDER BY coalesce(s.lossPct, -1) DESC, createdAt DESC
    """)
    return rows


def create_scenario(
    name: str,
    severity: str,
    description: str | None,
    closed: list[int],
    frm: int | None,
    to: int | None,
) -> dict:
    if not 1 <= len(closed) <= config.MAX_CLOSED:
        raise invalid(f"Jumlah bandara ditutup harus 1–{config.MAX_CLOSED}")
    require_airports(*closed, frm, to)
    r0, r1 = graph.get().reachability(set(closed))
    rows = db.write(
        """
        OPTIONAL MATCH (x:DisruptionScenario)
        WITH coalesce(max(toInteger(substring(x.scenarioId, 2))), 0) + 1 AS n
        CREATE (s:DisruptionScenario:AirportDisruption:AirportClosure {
          scenarioId: 'S-' + right('00' + toString(n), 3),
          name: $name, severity: $severity, description: $description,
          lossPct: $lossPct, fromId: $from, toId: $to, createdAt: datetime()
        })
        WITH s
        UNWIND $closed AS cid
        MATCH (a:Airport {airportId: cid})
        MERGE (s)-[:AFFECTS]->(a)
        RETURN DISTINCT s.scenarioId AS scenarioId
    """,
        name=name,
        severity=severity,
        description=description,
        lossPct=loss_pct(r0, r1),
        closed=closed,
        **{"from": frm, "to": to},
    )
    sid = rows[0]["scenarioId"]
    return next(s for s in list_scenarios() if s["scenarioId"] == sid)


def delete_scenario(sid: str) -> None:
    rows = db.write(
        "MATCH (s:DisruptionScenario {scenarioId: $id}) DETACH DELETE s RETURN count(*) AS n",
        id=sid,
    )
    if not rows or rows[0]["n"] == 0:
        raise ApiError(404, "SCENARIO_NOT_FOUND", f"Skenario {sid} tidak ada")


# ---------------------------------------------------------------- stats / search / detail

_stats_cache: dict | None = None


def stats() -> dict:
    global _stats_cache
    if _stats_cache is None:
        labels = db.run("""
            CALL db.labels() YIELD label
            CALL (label) { MATCH (n) WHERE label IN labels(n) RETURN count(n) AS count }
            RETURN label, count ORDER BY count DESC
        """)
        rels = db.run("""
            CALL db.relationshipTypes() YIELD relationshipType AS type
            CALL (type) { MATCH ()-[r]->() WHERE type(r) = type RETURN count(r) AS count }
            RETURN type, count ORDER BY count DESC
        """)
        keys = [
            r["propertyKey"]
            for r in db.run(
                "CALL db.propertyKeys() YIELD propertyKey RETURN propertyKey"
            )
        ]
        totals = db.run(
            "MATCH (n) WITH count(n) AS totalNodes MATCH ()-[r]->() RETURN totalNodes, count(r) AS totalRelationships"
        )[0]
        _stats_cache = {
            "labels": labels,
            "relationships": rels,
            "propertyKeys": keys,
            **totals,
        }
    return _stats_cache


def reset_stats() -> None:
    global _stats_cache
    _stats_cache = None


SEARCH = """
MATCH (a:Airport)
OPTIONAL MATCH (a)-[:LOCATED_IN]->(c:City)
OPTIONAL MATCH (c)-[:IN_COUNTRY]->(co:Country)
WITH a, c, co, toLower($q) AS q
WHERE toLower(a.iata) = q OR toLower(a.icao) = q OR toLower(a.name) CONTAINS q
   OR toLower(c.name) CONTAINS q OR toLower(a.iata) STARTS WITH q OR toLower(a.icao) STARTS WITH q
RETURN a.airportId AS airportId, CASE WHEN a.iata <> '' THEN a.iata ELSE a.icao END AS code,
       a.iata AS iata, a.icao AS icao, a.name AS name, c.name AS city, co.name AS country,
       CASE WHEN toLower(a.iata) = q OR toLower(a.icao) = q THEN 0
            WHEN toLower(c.name) STARTS WITH q THEN 1 ELSE 2 END AS score
ORDER BY score, code LIMIT 20
"""


def search_airports(q: str) -> list[dict]:
    rows = db.run(SEARCH, q=q.strip())
    for r in rows:
        r.pop("score", None)
    return rows


AIRPORT_AIRLINES = """
MATCH (al:Airline)-[:LISTS_ROUTE]->(r:RouteRecord)-[:DEPARTS_FROM]->(:Airport {airportId: $id})
RETURN al.airlineId AS airlineId, CASE WHEN al.iata <> '' THEN al.iata ELSE al.icao END AS code,
       al.name AS name, al.active AS active, count(r) AS routes
ORDER BY routes DESC, name
"""


def airport_detail(aid: int) -> dict:
    require_airports(aid)
    net = graph.get()
    a = net.airports[aid]
    outs = [
        {
            **net.brief(t),
            "distanceKm": e["distanceKm"],
            "airlineCount": e["airlineCount"],
        }
        for t, e in sorted(
            net.out.get(aid, {}).items(), key=lambda kv: kv[1]["distanceKm"]
        )
    ]
    ins = [net.brief(s) for s in sorted(net.inn.get(aid, set()), key=net.code)]
    airlines = db.run(AIRPORT_AIRLINES, id=aid)
    return {
        "airport": {
            **net.brief(aid),
            "altitude": a["altitude"],
            "timezone": a["timezone"],
            "outDegree": a["outDegree"],
            "inDegree": a["inDegree"],
        },
        "betweennessRank": betweenness_rank(aid),
        "outgoing": outs,
        "incoming": ins,
        "airlines": airlines,
        "impact": cached_impact(aid),
    }


def network() -> dict:
    net = graph.get()
    return {
        "airports": [
            {**net.brief(a), "outDegree": x["outDegree"], "inDegree": x["inDegree"]}
            for a, x in net.airports.items()
        ],
        "edges": [
            {
                "source": e["source"],
                "target": e["target"],
                "distanceKm": e["distanceKm"],
                "airlineCount": e["airlineCount"],
            }
            for e in net.edges
        ],
    }


def summary() -> dict:
    net = graph.get()
    airline_count = db.run("MATCH (al:Airline) RETURN count(al) AS n")[0]["n"]
    single = [e for e in net.edges if e["airlineCount"] == 1]
    longest = sorted(single, key=lambda e: -e["distanceKm"])[:5]
    try:
        crit = critical(5, None)
        comps = wcc_normal()["components"]
        gds_ok = True
    except ApiError as exc:
        if exc.code != "GDS_UNAVAILABLE":
            raise
        crit, comps, gds_ok = {"items": [], "computedAt": None}, None, False
    return {
        "airports": len(net.airports),
        "connections": len(net.edges),
        "airlines": airline_count,
        "components": comps,
        "singleAirline": len(single),
        "critical": crit,
        "gds": gds_ok,
        "fragileRoutes": [
            {
                **net.route_detail([e["source"], e["target"]]),
                "airline": (e["airlines"] or [{}])[0],
            }
            for e in longest
        ],
        "scenarios": sorted(
            list_scenarios(), key=lambda s: s["createdAt"] or "", reverse=True
        )[:3],
    }


def reset_caches() -> None:
    global _critical_cache, _wcc_normal, _stats_cache
    _critical_cache = None
    _wcc_normal = None
    _stats_cache = None
    _impact_cache.clear()
    _impact_time.clear()
    graph.reset()
