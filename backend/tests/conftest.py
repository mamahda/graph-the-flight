"""Test endpoint terhadap database terpisah `rsbptest` berisi graph uji (fixtures.cypher)."""
import os
from pathlib import Path

import pytest

TEST_DB = os.getenv("TEST_DATABASE", "rsbptest")
os.environ["NEO4J_DATABASE"] = TEST_DB

from neo4j import GraphDatabase  # noqa: E402

from app import config, db, services  # noqa: E402


def _admin():
    return GraphDatabase.driver(config.NEO4J_URI, auth=(config.NEO4J_USER, config.NEO4J_PASSWORD))


@pytest.fixture(scope="session", autouse=True)
def test_database():
    drv = _admin()
    with drv.session(database="system") as s:
        s.run(f"CREATE DATABASE `{TEST_DB}` IF NOT EXISTS WAIT").consume()
    text = (Path(__file__).parent / "fixtures.cypher").read_text(encoding="utf-8")
    stmts = [x for x in text.split(";") if x.strip()]
    with drv.session(database=TEST_DB) as s:
        for stmt in stmts:
            lines = [ln for ln in stmt.splitlines() if not ln.strip().startswith("//")]
            body = "\n".join(lines).strip()
            if body:
                s.run(body).consume()
        s.run("CALL gds.graph.list() YIELD graphName WITH graphName CALL gds.graph.drop(graphName, false) YIELD graphName AS g RETURN count(g)").consume()
    services.reset_caches()
    yield
    drv.close()


@pytest.fixture(scope="session")
def client(test_database):
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture
def admin_session():
    drv = _admin()
    with drv.session(database=TEST_DB) as s:
        yield s
    drv.close()
