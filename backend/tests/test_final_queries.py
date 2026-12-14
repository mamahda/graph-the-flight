"""Kueri Q2, Q4, Q5, Q8 dari daftar pertanyaan final. ID bandara uji: lihat fixtures.cypher."""
from .test_tc import H, X, get


def pair(item):
    return {item["from"]["code"], item["to"]["code"]}


def test_q2_new_routes_link_prediction(client):
    r, j = get(client, "/new-routes", minKm=0, k=50)
    assert r.status_code == 200
    items = j["data"]["items"]
    # X–Y dan A–B sama-sama punya 2 transit bersama; X–Y lebih hemat jarak (lat/lon fixture).
    assert [pair(i) for i in items[:2]] == [{"XXX", "YYY"}, {"AAA", "BBB"}]
    assert items[0]["commonHubs"] == items[1]["commonHubs"] == 2
    assert set(items[1]["hubs"]) == {"XXX", "YYY"}
    assert items[1]["transitKm"] == 200.0
    # Pasangan yang sudah punya FLIES_TO langsung tidak pernah direkomendasikan.
    direct = {frozenset(p) for p in (("AAA", "XXX"), ("XXX", "BBB"), ("AAA", "YYY"), ("YYY", "BBB"), ("CCC", "DDD"), ("DDD", "EEE"))}
    assert not [i for i in items if frozenset(pair(i)) in direct]
    for i in items:
        assert i["savingKm"] == round(i["transitKm"] - i["directKm"], 1)


def test_q2_filters(client):
    _, j = get(client, "/new-routes", minKm=0, scope="international")
    assert j["data"]["items"] == []  # fixture hanya punya satu negara
    assert client.get("/new-routes", params={"minKm": 100000}).status_code == 400
    _, j = get(client, "/new-routes", minKm=0, country="Testland", scope="domestic", k=1)
    assert len(j["data"]["items"]) == 1


def test_q4_hub_dependency_single_country(client):
    r, j = get(client, "/hub-dependency")
    assert r.status_code == 200
    d = j["data"]
    # Fixture hanya satu negara: tidak ada tujuan internasional, jadi tidak ada baris ketergantungan.
    assert d["items"] == []
    assert d["region"]["connections"] == 0 and d["region"]["top5Pct"] is None
    assert len(d["region"]["top5"]) == 5


def test_q5_substitutes_by_airport(client):
    r, j = get(client, "/substitutes", airport=X)
    assert r.status_code == 200
    d = j["data"]
    assert d["target"]["code"] == "XXX"
    top = d["items"][0]
    # XXX hanya terbang ke BBB; YYY juga terbang ke BBB.
    assert top["code"] == "YYY" and top["coverage"] == 1.0 and top["jaccard"] == 1.0
    assert all(i["code"] != "XXX" for i in d["items"])


def test_q5_substitutes_from_scenario(client):
    r = client.post("/scenarios", json={"name": "Tutup XXX", "severity": "sedang", "closed": [X], "from": None, "to": None})
    sid = r.json()["data"]["scenarioId"]
    try:
        _, j = get(client, "/substitutes", scenario=sid)
        d = j["data"]
        assert d["scenario"]["scenarioId"] == sid
        assert d["target"]["code"] == "XXX" and d["items"][0]["code"] == "YYY"
        r2, j2 = get(client, "/substitutes", scenario=sid, airport=H)
        assert r2.status_code == 400 and j2["error"]["code"] == "INVALID_PARAM"
    finally:
        client.delete(f"/scenarios/{sid}")


def test_q5_errors(client):
    r, j = get(client, "/substitutes")
    assert r.status_code == 400
    r, j = get(client, "/substitutes", scenario="S-999")
    assert r.status_code == 404 and j["error"]["code"] == "SCENARIO_NOT_FOUND"
    r, j = get(client, "/substitutes", airport=99999)
    assert r.status_code == 404 and j["error"]["code"] == "AIRPORT_NOT_FOUND"
    assert client.get("/substitutes", params={"scenario": "1) DETACH DELETE n"}).status_code == 400


def test_q8_aircraft_types(client):
    r, j = get(client, "/aircraft-types", minKm=0, international="false")
    assert r.status_code == 200
    d = j["data"]
    rows = {i["code"]: i for i in d["items"]}
    assert rows["320"]["routeRecords"] == 15 and rows["320"]["sharePct"] == 100.0
    assert rows["738"]["routeRecords"] == 4  # rute keluar dari HHH
    assert d["items"][0]["code"] == "320"
    assert d["totals"]["records"] == 15

    _, j = get(client, "/aircraft-types", minKm=0, international="true")
    assert j["data"]["items"] == []  # semua rute fixture domestik

    _, j = get(client, "/aircraft-types", minKm=70, international="false")
    assert {i["code"] for i in j["data"]["items"]} == {"320"}  # rute HHH hanya 60 km

    _, j = get(client, "/aircraft-types", minKm=0, international="false", strategic="true")
    assert len(j["data"]["strategicAirports"]) == 10


def test_existing_counts_unchanged(client, admin_session):
    # Data tambahan fixture (Region, AircraftType, USES) tidak mengubah jaringan bandara.
    row = admin_session.run("MATCH (a:Airport) WITH count(a) AS a MATCH ()-[f:FLIES_TO]->() RETURN a, count(f) AS f").single().data()
    assert row == {"a": 12, "f": 15}
