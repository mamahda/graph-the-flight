"""Satu driver global; semua query lewat run() supaya parameter, timeout, dan error seragam."""
import threading
import uuid
from contextlib import contextmanager

from neo4j import GraphDatabase, Query
from neo4j.exceptions import DriverError, Neo4jError, ServiceUnavailable, SessionExpired

from . import config
from .errors import ApiError

_driver = None
_lock = threading.Lock()


def driver():
    global _driver
    if _driver is None:
        with _lock:
            if _driver is None:
                _driver = GraphDatabase.driver(
                    config.NEO4J_URI,
                    auth=(config.NEO4J_USER, config.NEO4J_PASSWORD),
                    connection_timeout=5,
                    max_transaction_retry_time=2,
                )
    return _driver


def close():
    global _driver
    if _driver is not None:
        _driver.close()
        _driver = None


def _map_error(exc: Exception) -> ApiError:
    if isinstance(exc, (ServiceUnavailable, SessionExpired, OSError)):
        return ApiError(503, "DB_UNAVAILABLE", "Neo4j tidak terhubung")
    if isinstance(exc, Neo4jError):
        code = exc.code or ""
        msg = exc.message or ""
        if "TransactionTimedOut" in code or "Terminated" in code:
            return ApiError(504, "QUERY_TIMEOUT", f"Query melebihi {int(config.QUERY_TIMEOUT_S)} detik")
        if ("ProcedureNotFound" in code or "Unknown function" in msg or "There is no procedure" in msg) and "gds" in msg:
            return ApiError(503, "GDS_UNAVAILABLE", "Plugin Graph Data Science tidak terpasang")
        if "DatabaseUnavailable" in code or "DatabaseNotFound" in code:
            return ApiError(503, "DB_UNAVAILABLE", "Neo4j tidak terhubung")
    if isinstance(exc, DriverError):
        return ApiError(503, "DB_UNAVAILABLE", "Neo4j tidak terhubung")
    return ApiError(500, "INTERNAL", f"Query gagal: {exc}")


def run(cypher: str, timeout: float | None = None, **params) -> list[dict]:
    """Jalankan Cypher berparameter dan kembalikan list of dict."""
    try:
        with driver().session(database=config.NEO4J_DATABASE) as s:
            result = s.run(Query(cypher, timeout=timeout or config.QUERY_TIMEOUT_S), params)
            return [r.data() for r in result]
    except ApiError:
        raise
    except Exception as exc:  # noqa: BLE001 - dipetakan ke error API
        raise _map_error(exc) from exc


def write(cypher: str, **params) -> list[dict]:
    try:
        with driver().session(database=config.NEO4J_DATABASE) as s:
            return s.execute_write(lambda tx: [r.data() for r in tx.run(cypher, params)])
    except Exception as exc:  # noqa: BLE001
        raise _map_error(exc) from exc


# ---------- GDS projection ----------

_PROJECT = """
MATCH (s:Airport) WHERE NOT s.airportId IN $closed
OPTIONAL MATCH (s)-[r:FLIES_TO]->(t:Airport) WHERE NOT t.airportId IN $closed
WITH gds.graph.project($name, s, t, {relationshipProperties: r {.distanceKm}}) AS g
RETURN g.nodeCount AS nodeCount, g.relationshipCount AS relationshipCount
"""

_air_lock = threading.Lock()


def ensure_base_graph(force: bool = False) -> None:
    """Projection dasar 'air'. Dibuat ulang bila hilang (misal DBMS restart)."""
    with _air_lock:
        exists = run("RETURN gds.graph.exists($name) AS e", name=config.BASE_GRAPH)[0]["e"]
        if exists and force:
            run("CALL gds.graph.drop($name, false) YIELD graphName RETURN graphName", name=config.BASE_GRAPH)
            exists = False
        if not exists:
            run(_PROJECT, name=config.BASE_GRAPH, closed=[])


@contextmanager
def projection(closed: list[int]):
    """Projection tanpa bandara tertutup. Selalu di-drop, termasuk saat query gagal."""
    if not closed:
        ensure_base_graph()
        yield config.BASE_GRAPH
        return
    name = f"sim_{uuid.uuid4().hex[:12]}"
    run(_PROJECT, name=name, closed=list(closed))
    try:
        yield name
    finally:
        try:
            run("CALL gds.graph.drop($name, false) YIELD graphName RETURN graphName", name=name)
        except ApiError:
            pass


def gds_version() -> str:
    return run("RETURN gds.version() AS v", timeout=5)[0]["v"]

