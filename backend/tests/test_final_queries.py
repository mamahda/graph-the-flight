"""Kueri Q2, Q4, Q5, Q8, Q10 dari daftar pertanyaan final. ID bandara uji: lihat fixtures.cypher."""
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


def test_q2_save_list_delete_potential_routes(client, admin_session):
    try:
        # Simpan top 2 hasil Q2 ke Neo4j sebagai POTENTIAL_ROUTE
        r = client.post("/potential-routes", json={"minKm": 0, "k": 2})
        assert r.status_code == 201
        d = r.json()["data"]
        assert d["saved"] == 2 and d["total"] == 2
        assert [pair(i) for i in d["items"]] == [{"XXX", "YYY"}, {"AAA", "BBB"}]
        assert all(i["updatedAt"] for i in d["items"])

        # Jalankan ulang: MERGE tidak boleh membuat relationship duplikat
        r2 = client.post("/potential-routes", json={"minKm": 0, "k": 2})
        assert r2.status_code == 201
        assert r2.json()["data"]["total"] == 2
        rel_count = admin_session.run("MATCH ()-[r:POTENTIAL_ROUTE]->() RETURN count(r) AS n").single()["n"]
        assert rel_count == 2

        # Baca kembali dari GET /potential-routes
        _, listed = get(client, "/potential-routes")
        assert listed["data"]["total"] == 2
        first = listed["data"]["items"][0]

        # Hapus satu rute potensial
        rd = client.delete(f"/potential-routes/{first['from']['airportId']}/{first['to']['airportId']}")
        assert rd.status_code == 200
        _, listed2 = get(client, "/potential-routes")
        assert listed2["data"]["total"] == 1

        # Hapus yang tidak ada -> 404
        assert client.delete(f"/potential-routes/{first['from']['airportId']}/{first['to']['airportId']}").status_code == 404

        # Hapus semua sisanya
        rc = client.delete("/potential-routes")
        assert rc.status_code == 200 and rc.json()["data"]["deleted"] == 1
        _, listed3 = get(client, "/potential-routes")
        assert listed3["data"]["total"] == 0
    finally:
        client.delete("/potential-routes")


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


def test_q10_save_list_clear_hubs(client, admin_session):
    count = "MATCH (h:Hub) WITH count(h) AS n OPTIONAL MATCH ()-[r:ACTS_AS|SERVES]->() RETURN n, count(r) AS r"
    try:
        _, j = get(client, "/hubs")
        assert j["data"] == {"total": 0, "serves": 0, "items": []}

        # Fixture: 10 bandara punya rute keluar, dengan total 15 FLIES_TO.
        r = client.post("/hubs")
        assert r.status_code == 201
        d = r.json()["data"]
        assert d["total"] == 10 and d["serves"] == 15
        first = d["items"][0]
        assert first["code"] == "HHH" and first["destinationCount"] == 4
        assert {x["code"] for x in first["destinations"]} == {"LA1", "LA2", "LA3", "LA4"}
        assert all(i["destinationCount"] == len(i["destinations"]) for i in d["items"])
        # Skor yang disimpan sama dengan hasil Q3.
        _, crit = get(client, "/critical", top=500)
        scores = {i["airportId"]: round(i["score"], 1) for i in crit["data"]["items"]}
        assert all(i["betweenness"] == scores[i["airportId"]] for i in d["items"])

        # Jalankan ulang: MERGE tidak boleh membuat node atau relasi duplikat.
        assert client.post("/hubs").status_code == 201
        row = admin_session.run(count).single()
        assert row["n"] == 10 and row["r"] == 25

        # Hapus semua Hub, FLIES_TO tetap utuh.
        rd = client.delete("/hubs")
        assert rd.status_code == 200 and rd.json()["data"]["deleted"] == 10
        assert admin_session.run("MATCH ()-[r:FLIES_TO]->() RETURN count(r) AS n").single()["n"] == 15
        _, j = get(client, "/hubs")
        assert j["data"]["total"] == 0
    finally:
        client.delete("/hubs")
