"""TC-01 s.d. TC-17 dari Rencana pengujian PRD. ID bandara uji: lihat fixtures.cypher."""
import os

A, X, B, Y, C, D, E, H, L1 = 1, 2, 3, 4, 5, 6, 7, 8, 9


def codes(route):
    return [a["code"] for a in route["airports"]]


def get(client, path, **params):
    r = client.get(path, params=params)
    return r, r.json()


def simulate(client, closed, frm=None, to=None):
    body = {"closed": closed}
    if frm is not None:
        body.update({"from": frm, "to": to})
    r = client.post("/simulate", json=body)
    return r, r.json()


def test_tc01_direct_route(client):
    r, j = get(client, "/routes", **{"from": C, "to": D})
    assert r.status_code == 200
    best = j["data"]["routes"][0]
    assert best["transit"] == 0 and len(best["segments"]) == 1


def test_tc02_one_transit_hops(client):
    _, j = get(client, "/routes", **{"from": A, "to": B, "by": "hops", "k": 1})
    best = j["data"]["routes"][0]
    assert codes(best) == ["AAA", "XXX", "BBB"]
    assert best["transit"] == 1
    assert best["totalKm"] == 200.0


def test_tc02b_distance_dijkstra(client):
    _, j = get(client, "/routes", **{"from": A, "to": B, "by": "distance", "k": 1})
    assert codes(j["data"]["routes"][0]) == ["AAA", "XXX", "BBB"]


def test_tc03_same_airport(client):
    r, j = get(client, "/routes", **{"from": A, "to": A})
    assert r.status_code == 400 and j["error"]["code"] == "SAME_AIRPORT"


def test_tc04_airport_not_found(client):
    r, j = get(client, "/routes", **{"from": 99999, "to": A})
    assert r.status_code == 404 and j["error"]["code"] == "AIRPORT_NOT_FOUND"


def test_tc05_no_outgoing_origin(client):
    r, j = get(client, "/routes", **{"from": E, "to": C})
    assert r.status_code == 200
    assert j["data"]["status"] == "NO_PATH" and j["data"]["routes"] == []


def test_tc06_k_larger_than_paths(client):
    for by in ("hops", "distance"):
        _, j = get(client, "/routes", **{"from": A, "to": B, "by": by, "k": 5})
        routes = j["data"]["routes"]
        assert len(routes) == 2, by
        seqs = [tuple(codes(r)) for r in routes]
        assert len(set(seqs)) == len(seqs)
        for s in seqs:
            assert len(set(s)) == len(s)


def test_tc07_close_x_reroutes(client):
    _, j = simulate(client, [X], A, B)
    route = j["data"]["route"]
    assert route["status"] == "REROUTED"
    assert codes(route["after"]) == ["AAA", "YYY", "BBB"]
    assert "XXX" not in codes(route["after"])
    _, j2 = get(client, "/routes", **{"from": A, "to": B, "k": 5, "exclude": str(X)})
    for r in j2["data"]["routes"]:
        assert "XXX" not in codes(r)


def test_tc08_close_x_and_y_no_path(client):
    _, j = simulate(client, [X, Y], A, B)
    route = j["data"]["route"]
    assert route["status"] == "NO_PATH" and route["after"] is None
    assert route["origin"]["code"] == "AAA" and route["destination"]["code"] == "BBB"


def test_tc09_closed_is_origin(client):
    r, j = simulate(client, [A], A, B)
    assert r.status_code == 200
    assert j["data"]["route"]["status"] == "ORIGIN_CLOSED"


def test_tc10_simulation_does_not_change_data(client, admin_session):
    count = "MATCH (a:Airport) WITH count(a) AS a MATCH ()-[f:FLIES_TO]->() RETURN a, count(f) AS f"
    before = admin_session.run(count).single().data()
    simulate(client, [H, X], A, B)
    after = admin_session.run(count).single().data()
    assert before == after == {"a": 12, "f": 15}


def test_tc11_projection_dropped(client, admin_session):
    simulate(client, [X], A, B)
    client.get("/routes", params={"from": A, "to": B, "by": "distance", "exclude": str(X)})
    names = [r["graphName"] for r in admin_session.run("CALL gds.graph.list() YIELD graphName, database WHERE database = $db RETURN graphName", db=os.environ["NEO4J_DATABASE"])]
    assert not [n for n in names if n.startswith("sim_")], names


def test_tc12_reachability_loss(client):
    _, j = simulate(client, [H])
    r = j["data"]["reachability"]
    # Hitung manual tanpa HHH: AAA 3 + XXX 1 + YYY 1 + CCC 2 + DDD 2 + 4 daun x 3 = 21 (R0);
    # setelah HHH ditutup daun tidak saling menjangkau, jadi R1 = 21 - 12 = 9.
    assert (r["R0"], r["R1"]) == (21, 9)
    assert r["lossPct"] == round(100 * 12 / 21, 2)
    iso = {a["code"] for a in j["data"]["isolated"]}
    assert iso == {"LA1", "LA2", "LA3", "LA4"}
    assert j["data"]["components"]["after"]["components"] > j["data"]["components"]["before"]["components"]


def test_tc13_closing_unused_airport(client):
    _, j = simulate(client, [E])
    r = j["data"]["reachability"]
    assert r["R0"] == r["R1"] == 27
    assert r["lossPct"] == 0


def test_tc14_star_hub_ranks_first(client):
    _, j = get(client, "/critical", top=5)
    assert j["data"]["items"][0]["code"] == "HHH"
    assert j["data"]["items"][0]["normalized"] == 1.0


def test_tc15_single_airline(client):
    _, j = get(client, "/single-airline-routes", country="Testland", size=50)
    row = next(i for i in j["data"]["items"] if i["fromCode"] == "CCC" and i["toCode"] == "DDD")
    assert row["airline"] == "Uji Air"
    assert j["data"]["total"] == 15


def test_tc16_injection_rejected(client, admin_session):
    before = admin_session.run("MATCH (n) RETURN count(n) AS n").single()["n"]
    for bad in ("1 OR 1=1", "1}) DETACH DELETE n //", "MATCH (n) RETURN n"):
        r = client.get("/routes", params={"from": bad, "to": B})
        assert r.status_code == 400 and r.json()["error"]["code"] == "INVALID_PARAM"
    r = client.get("/routes", params={"from": A, "to": B, "exclude": "1); MATCH (n) DETACH DELETE n"})
    assert r.status_code == 400
    after = admin_session.run("MATCH (n) RETURN count(n) AS n").single()["n"]
    assert before == after


def test_tc17_simulation_under_3s(client):
    times = []
    for _ in range(10):
        r = client.post("/simulate", json={"closed": [H], "from": A, "to": B})
        assert r.status_code == 200
        times.append(float(r.headers["X-Process-Time"]))
    assert sum(times) / len(times) < 3.0


def test_param_limits(client):
    assert client.get("/routes", params={"from": A, "to": B, "k": 11}).status_code == 400
    r = client.post("/simulate", json={"closed": [1, 2, 3, 4, 5, 6]})
    assert r.status_code == 400 and r.json()["error"]["code"] == "INVALID_PARAM"


def test_transit_hubs_q6(client):
    _, j = get(client, "/transit-hubs", **{"from": A, "to": B})
    assert {i["code"] for i in j["data"]["items"]} == {"XXX", "YYY"}


def test_impact_ranking_q8(client):
    _, j = get(client, "/impact-ranking", candidates=f"{H},{E},{X}")
    items = j["data"]["items"]
    assert items[0]["code"] == "HHH"
    assert [i["lossPct"] for i in items] == sorted([i["lossPct"] for i in items], reverse=True)


def test_scenario_roundtrip(client, admin_session):
    r = client.post("/scenarios", json={"name": "Tutup HHH", "severity": "tinggi", "closed": [H], "from": None, "to": None})
    assert r.status_code == 201
    sid = r.json()["data"]["scenarioId"]
    assert r.json()["data"]["lossPct"] == round(100 * 12 / 21, 2)
    rel = admin_session.run("MATCH (s:DisruptionScenario:AirportClosure {scenarioId: $id})-[:AFFECTS]->(a) RETURN a.iata AS c", id=sid).single()
    assert rel["c"] == "HHH"
    assert client.delete(f"/scenarios/{sid}").status_code == 200
    assert client.delete(f"/scenarios/{sid}").status_code == 404


def test_health_and_stats(client):
    assert client.get("/health").json()["status"] == "ok"
    s = client.get("/stats").json()["data"]
    assert s["totalNodes"] > 0 and any(l["label"] == "Airport" for l in s["labels"])


def test_all_routes_within_transit_limit(client):
    # AAA→BBB punya dua jalur 1 transit (lewat XXX dan YYY), tanpa penerbangan langsung
    _, j = get(client, "/routes", **{"from": A, "to": B, "maxTransit": 1})
    d = j["data"]
    assert d["status"] == "OK" and d["found"] == 2 and not d["truncated"]
    assert {tuple(codes(r)) for r in d["routes"]} == {("AAA", "XXX", "BBB"), ("AAA", "YYY", "BBB")}
    assert codes(d["routes"][0]) == ["AAA", "XXX", "BBB"]  # jarak lebih pendek di urutan pertama
    assert d["byTransit"] == [{"transit": 1, "count": 2}]

    # transit 0: tidak ada, tapi server memberi tahu butuh minimal 1 transit
    _, j = get(client, "/routes", **{"from": A, "to": B, "maxTransit": 0})
    assert j["data"]["status"] == "NO_PATH" and j["data"]["fewestTransit"] == 1

    # bandara yang dikecualikan tidak dilewati
    _, j = get(client, "/routes", **{"from": A, "to": B, "maxTransit": 2, "exclude": str(X)})
    assert [codes(r) for r in j["data"]["routes"]] == [["AAA", "YYY", "BBB"]]

    assert client.get("/routes", params={"from": A, "to": B, "maxTransit": 4}).status_code == 400


def test_transit_destinations_rerouted_and_unreachable(client):
    # AAA → XXX → BBB: bila XXX ditutup, BBB dialihkan lewat YYY (+100 km)
    r, j = get(client, "/transit-destinations", **{"from": A, "transit": X})
    assert r.status_code == 200
    d = j["data"]
    assert d["status"] == "OK"
    assert d["summary"] == {"total": 1, "unreachable": 0, "rerouted": 1, "directAvailable": 0}
    item = d["items"][0]
    assert item["destination"]["code"] == "BBB"
    assert item["status"] == "REROUTED"
    assert codes(item["normal"]) == ["AAA", "XXX", "BBB"]
    assert codes(item["after"]) == ["AAA", "YYY", "BBB"]
    assert item["delta"] == {"transit": 0, "km": 100.0}

    # LA1 → HHH → LA2, LA3, LA4: bila HHH ditutup, semua daun lain terputus (LA1 sendiri tidak ikut)
    r, j = get(client, "/transit-destinations", **{"from": L1, "transit": H})
    assert r.status_code == 200
    d = j["data"]
    assert d["status"] == "OK"
    assert d["summary"] == {"total": 3, "unreachable": 3, "rerouted": 0, "directAvailable": 0}
    assert {i["destination"]["code"] for i in d["items"]} == {"LA2", "LA3", "LA4"}
    assert all(i["status"] == "UNREACHABLE" and i["after"] is None and i["delta"] is None for i in d["items"])

    # Tidak ada rute langsung dari asal ke transit
    r, j = get(client, "/transit-destinations", **{"from": A, "transit": E})
    assert r.status_code == 200
    assert j["data"]["status"] == "NO_TRANSIT_LINK" and j["data"]["items"] == []

    # Validasi asal == transit dan airportId tidak ditemukan
    r, j = get(client, "/transit-destinations", **{"from": A, "transit": A})
    assert r.status_code == 400 and j["error"]["code"] == "SAME_AIRPORT"
    r, j = get(client, "/transit-destinations", **{"from": 99999, "transit": A})
    assert r.status_code == 404 and j["error"]["code"] == "AIRPORT_NOT_FOUND"
