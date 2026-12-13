# Cypher dan GDS untuk Q1–Q8

Query di bawah sama dengan yang dijalankan backend (`backend/app/services.py`, `backend/app/db.py`). Semua nilai masuk lewat parameter `$...`. Contoh hasil diambil dari database `neo4j` (dump graphtheflight, 2026-12-13).

## Projection GDS

Projection dasar `air` dibuat sekali saat backend start. Untuk simulasi dan rute dengan bandara dikecualikan dibuat projection sementara `sim_<uuid>` yang selalu di-drop di blok `finally`.

```cypher
MATCH (s:Airport) WHERE NOT s.airportId IN $closed
OPTIONAL MATCH (s)-[r:FLIES_TO]->(t:Airport) WHERE NOT t.airportId IN $closed
WITH gds.graph.project($name, s, t, {relationshipProperties: r {.distanceKm}}) AS g
RETURN g.nodeCount AS nodeCount, g.relationshipCount AS relationshipCount;
// sesudah dipakai: CALL gds.graph.drop($name, false)
```

## Q1 Rute terbaik (Anggota 1)

Transit minimum (Cypher `ALL SHORTEST`, seri diputus jarak terkecil, maks. 6 segmen):

```cypher
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
MATCH p = ALL SHORTEST (a) (()-[:FLIES_TO]->(x:Airport) WHERE NOT x.airportId IN $closed){1,6} (b)
WITH p, reduce(d = 0.0, r IN relationships(p) | d + r.distanceKm) AS km
RETURN [n IN nodes(p) | n.airportId] AS ids, length(p) - 1 AS transit, round(km, 1) AS totalKm
ORDER BY totalKm LIMIT 1;
```

Jarak minimum (GDS Dijkstra):

```cypher
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
CALL gds.shortestPath.dijkstra.stream($graph, {sourceNode: a, targetNode: b, relationshipWeightProperty: 'distanceKm'})
YIELD nodeIds, totalCost
RETURN [n IN gds.util.asNodes(nodeIds) | n.airportId] AS ids, totalCost;
```

Contoh: SUB → BKK = SUB → SIN → BKK, 1 transit, 2.793 km.

## Q2 Rute alternatif (Anggota 1)

Transit: jalur sederhana maks. 4 segmen, tanpa bandara berulang, urut transit lalu jarak.

```cypher
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
MATCH p = (a) (()-[:FLIES_TO]->(x:Airport) WHERE NOT x.airportId IN $closed){1,4} (b)
WHERE all(n IN nodes(p) WHERE single(m IN nodes(p) WHERE m = n))
WITH p, reduce(d = 0.0, r IN relationships(p) | d + r.distanceKm) AS km
RETURN [n IN nodes(p) | n.airportId] AS ids, length(p) - 1 AS transit, round(km, 1) AS totalKm
ORDER BY transit, totalKm LIMIT $k;
```

Jarak: GDS Yen's k-shortest; hasil lebih dari 4 segmen dibuang di backend.

```cypher
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
CALL gds.shortestPath.yens.stream($graph, {sourceNode: a, targetNode: b, k: $k, relationshipWeightProperty: 'distanceKm'})
YIELD index, nodeIds, totalCost
RETURN [n IN gds.util.asNodes(nodeIds) | n.airportId] AS ids, totalCost ORDER BY index;
```

Contoh: SUB → BKK, 5 rute: via SIN 2.793 km, via KUL 2.887 km, via PEN 2.912 km, via CGK 2.988 km, via BWN 3.224 km.

## Q3 Bandara kritis (Anggota 2)

```cypher
CALL gds.betweenness.stream('air')
YIELD nodeId, score
RETURN gds.util.asNode(nodeId).airportId AS airportId, score
ORDER BY score DESC;
```

Contoh: MNL 10.724,6 · CGK 9.242,3 · SIN 8.909,3 · KUL 7.765,5 · DMK 6.753,2.

## Q4 Rute pengganti (Anggota 3)

Q1 dijalankan dua kali: `$closed = []` (sebelum) dan `$closed` terisi (sesudah; untuk mode jarak memakai projection tanpa bandara tertutup). Bila rute sebelum tidak melewati bandara tertutup, status `UNAFFECTED`.

Contoh: tutup SIN, SUB → BKK berubah dari SUB–SIN–BKK (2.793 km) menjadi SUB–KUL–BKK (2.887 km), +94 km, transit sama.

## Q5 Reachability dan fragmentasi (Anggota 3)

Definisi R0/R1 dalam Cypher (tidak dijalankan di UI karena tidak selesai < 20 detik pada 212 bandara):

```cypher
// R0: pasangan terarah bandara terbuka yang terjangkau pada kondisi normal
MATCH (s:Airport) WHERE NOT s.airportId IN $closed
MATCH SHORTEST 1 (s)-[:FLIES_TO]->+(t:Airport) WHERE t <> s AND NOT t.airportId IN $closed
RETURN count(*) AS R0;
// R1: pasangan yang sama, jalur tidak boleh lewat bandara tertutup
MATCH (s:Airport) WHERE NOT s.airportId IN $closed
MATCH SHORTEST 1 ((s) (()-[:FLIES_TO]->(x:Airport) WHERE NOT x.airportId IN $closed)+ (t) WHERE t <> s)
RETURN count(*) AS R1;
```

Backend menghitung nilai yang sama dengan BFS (`backend/app/graph.py`, `Network.reachability`). Fragmentasi memakai GDS WCC pada projection tanpa bandara tertutup:

```cypher
CALL gds.wcc.stream($graph) YIELD componentId
WITH componentId, count(*) AS size
RETURN count(*) AS components, max(size) AS largest, sum(size) AS nodes;
```

Contoh: tutup CGK → R0 44.310, R1 43.890, hilang 0,95%; WCC 1 → 2; TNJ terisolasi.

## Q6 Transit dengan tujuan lanjutan terbanyak (Anggota 2)

```cypher
MATCH (a:Airport {airportId: $from})-[:FLIES_TO]->(t:Airport)-[:FLIES_TO]->(b:Airport {airportId: $to})
MATCH (t)-[:FLIES_TO]->(d:Airport)
WITH t, count(DISTINCT d) AS onward
OPTIONAL MATCH (t)-[:LOCATED_IN]->(c:City)
RETURN t.airportId AS airportId, t.iata AS code, t.name AS name, c.name AS city, onward
ORDER BY onward DESC, code LIMIT 10;
```

Contoh: SUB → BKK: KUL 48, SIN 47, CGK 42, DPS 25, PEN 17, BWN 8.

## Q7 Rute langsung satu maskapai (Anggota 4)

```cypher
MATCH (a:Airport)-[f:FLIES_TO]->(b:Airport) WHERE f.airlineCount = 1
MATCH (al:Airline)-[:LISTS_ROUTE]->(r:RouteRecord)-[:DEPARTS_FROM]->(a), (r)-[:ARRIVES_AT]->(b)
OPTIONAL MATCH (a)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(c:Country)
WITH a, b, f, al, c WHERE $country IS NULL OR c.name = $country
RETURN DISTINCT a.iata AS asal, b.iata AS tujuan, al.name AS maskapai, f.distanceKm
ORDER BY f.distanceKm DESC;
```

Contoh: Indonesia, 153 dari 345 koneksi langsung (44,3%); terjauh DPS → DMK (Thai AirAsia, 2.988 km).

## Q8 Ranking dampak penutupan (Anggota 4)

Backend mengambil 10 bandara teratas Q3, lalu untuk tiap kandidat menghitung R0/R1 (Q5) dengan `$closed = [kandidat]` dan WCC pada projection tanpa kandidat. Hasil diurutkan menurut `100 × (R0 − R1) / R0` dan di-cache.

Contoh: MNL 11,97% (13 terisolasi) · DMK 11,08% · RGN 6,06% · BKK 3,76% · UPG 2,83% · SGN 1,89% · CGK 0,95% · SIN 0,95%.

## Simpan skenario (relasi ke-9 AFFECTS)

```cypher
OPTIONAL MATCH (x:DisruptionScenario)
WITH coalesce(max(toInteger(substring(x.scenarioId, 2))), 0) + 1 AS n
CREATE (s:DisruptionScenario:AirportDisruption:AirportClosure {
  scenarioId: 'S-' + right('00' + toString(n), 3), name: $name, severity: $severity,
  description: $description, lossPct: $lossPct, fromId: $from, toId: $to, createdAt: datetime()})
WITH s UNWIND $closed AS cid
MATCH (a:Airport {airportId: cid})
MERGE (s)-[:AFFECTS]->(a);
```
