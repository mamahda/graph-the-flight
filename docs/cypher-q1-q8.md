# Cypher dan GDS untuk Q1–Q8 (daftar pertanyaan final)

Query di bawah sama dengan yang dijalankan backend (`backend/app/services.py`, `backend/app/db.py`). Semua nilai masuk lewat parameter `$...`. Contoh hasil Q1, Q3, Q6, Q7 diambil dari dump graphtheflight (2026-12-13); contoh Q2, Q4, Q5, Q8 dari database hasil `etl/etl.py` dengan isi yang sama (212 bandara, 1.123 FLIES_TO), 2026-12-14.

| Q | Anggota | Pertanyaan | Endpoint | Halaman |
|---|---|---|---|---|
| Q1 | Erlangga | Rute optimal (transit/jarak minimum) + alternatif terbaik | `GET /routes` | Rute |
| Q2 | Erlangga | Pasangan bandara tanpa rute langsung yang paling potensial dibuka | `GET /new-routes` | Analisis → Rute baru |
| Q3 | Raditya | Bandara paling strategis / bottleneck | `GET /critical` | Bandara |
| Q4 | Raditya | Negara/kawasan yang paling bergantung pada satu hub | `GET /hub-dependency` | Analisis → Ketergantungan hub |
| Q5 | Jalu | Bandara pengganti bila sebuah bandara ditutup | `GET /substitutes` | Analisis → Bandara pengganti |
| Q6 | Jalu | Dampak penutupan terhadap keterjangkauan dan fragmentasi | `POST /simulate` | Simulasi |
| Q7 | Gilbran | Maskapai operator tunggal pada rute penghubung | `GET /single-airline-routes` | Rute → daftar satu maskapai |
| Q8 | Gilbran | Jenis pesawat dominan pada rute jauh dan strategis antarnegara | `GET /aircraft-types` | Analisis → Jenis pesawat |

Fitur pendukung (bukan kueri vital): bandara transit dengan tujuan lanjutan terbanyak (`/transit-hubs`, pelengkap Q1), ranking dampak penutupan 10 bandara kritis (`/impact-ranking`, pelengkap Q3/Q6), dan rute pengganti sebelum/sesudah penutupan (bagian dari `/simulate`).

## Projection GDS

Projection dasar `air` dibuat sekali saat backend start. Untuk simulasi dan rute dengan bandara dikecualikan dibuat projection sementara `sim_<uuid>` yang selalu di-drop di blok `finally`.

```cypher
MATCH (s:Airport) WHERE NOT s.airportId IN $closed
OPTIONAL MATCH (s)-[r:FLIES_TO]->(t:Airport) WHERE NOT t.airportId IN $closed
WITH gds.graph.project($name, s, t, {relationshipProperties: r {.distanceKm}}) AS g
RETURN g.nodeCount AS nodeCount, g.relationshipCount AS relationshipCount;
// sesudah dipakai: CALL gds.graph.drop($name, false)
```

## Q1 Rute optimal dan alternatif (Erlangga)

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

Alternatif berdasarkan transit: jalur sederhana maks. 4 segmen, tanpa bandara berulang, urut transit lalu jarak.

```cypher
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
MATCH p = (a) (()-[:FLIES_TO]->(x:Airport) WHERE NOT x.airportId IN $closed){1,4} (b)
WHERE all(n IN nodes(p) WHERE single(m IN nodes(p) WHERE m = n))
WITH p, reduce(d = 0.0, r IN relationships(p) | d + r.distanceKm) AS km
RETURN [n IN nodes(p) | n.airportId] AS ids, length(p) - 1 AS transit, round(km, 1) AS totalKm
ORDER BY transit, totalKm LIMIT $k;
```

Alternatif berdasarkan jarak: GDS Yen's k-shortest; hasil lebih dari 4 segmen dibuang di backend.

```cypher
MATCH (a:Airport {airportId: $from}), (b:Airport {airportId: $to})
CALL gds.shortestPath.yens.stream($graph, {sourceNode: a, targetNode: b, k: $k, relationshipWeightProperty: 'distanceKm'})
YIELD index, nodeIds, totalCost
RETURN [n IN gds.util.asNodes(nodeIds) | n.airportId] AS ids, totalCost ORDER BY index;
```

Contoh: SUB → BKK = SUB → SIN → BKK, 1 transit, 2.793 km. Alternatif: via KUL 2.887 km, via PEN 2.912 km, via CGK 2.988 km, via BWN 3.224 km.

## Q2 Rekomendasi pembukaan rute langsung (Erlangga)

Link prediction berbasis common neighbours: pasangan A–B tanpa FLIES_TO langsung (arah mana pun) yang terhubung lewat bandara transit H. Jarak langsung dihitung Haversine (R = 6.371 km, sama dengan ETL); penghematan = jarak lewat transit terpendek − jarak langsung. Ranking: jumlah transit bersama, lalu penghematan jarak.

```cypher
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
LIMIT $k;
```

Contoh (minKm 300, semua negara): KUL ↔ BTH 10 transit bersama, langsung 323 km vs lewat transit 562 km (hemat 239 km, 42,5%); MNL ↔ DMK 8; MNL ↔ PEN 7 (hemat 326 km); BPN ↔ LOP 7 (domestik, hemat 140 km).

## Q3 Bandara kritis (Raditya)

```cypher
CALL gds.betweenness.stream('air')
YIELD nodeId, score
RETURN gds.util.asNode(nodeId).airportId AS airportId, score
ORDER BY score DESC;
```

Contoh: MNL 10.724,6 · CGK 9.242,3 · SIN 8.909,3 · KUL 7.765,5 · DMK 6.753,2.

## Q4 Ketergantungan negara pada hub (Raditya)

Agregasi lintas hierarki Airport → City → Country → Region dengan dua indikator.

Indikator 1, ketergantungan tujuan: porsi tujuan internasional yang hanya dilayani satu bandara (tujuan eksklusif) milik hub utama.

```cypher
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
ORDER BY bandaraTunggal, ketergantunganPct DESC;
```

Indikator 2, konsentrasi centrality: porsi skor betweenness (Q3) negara yang dimiliki bandara tertingginya.

```cypher
CALL gds.betweenness.stream('air')
YIELD nodeId, score
WITH gds.util.asNode(nodeId) AS a, score
MATCH (a)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(c:Country)
WITH c, a, score
ORDER BY score DESC
WITH c, collect({id: a.airportId, s: score}) AS bandara, sum(score) AS total
WHERE total > 0
RETURN c.name AS negara, bandara[0].id AS hubUtama,
       round(100.0 * bandara[0].s / total, 1) AS porsiCentralityPct;
```

Backend juga menghitung rincian tujuan per bandara dan porsi koneksi internasional dari 5 bandara teratas Q3 (`Q4_AIRPORTS`, `Q4_INTL_EDGES` di `services.py`).

Contoh: Myanmar 75,0% (RGN) / 67,4%; Filipina 66,7% (MNL) / 81,2%; Malaysia 54,1% (KUL) / 51,4%; Indonesia 13,3% (CGK) / 34,8%. Singapura, Brunei, Timor-Leste hanya punya satu bandara (100% otomatis). Kawasan: 115 dari 308 koneksi internasional (37,3%) berangkat dari MNL, CGK, SIN, KUL, DMK.

## Q5 Bandara pengganti (Jalu)

Bandara yang ditutup diambil dari skenario (`DisruptionScenario–AFFECTS→Airport`, parameter `scenario`) atau dipilih langsung (`airport`). Untuk tiap kandidat B: Jaccard = |A ∩ B| / |A ∪ B|, coverage = |A ∩ B| / |A|, dengan A tujuan bandara tertutup dan B tujuan kandidat. Bandara tertutup dikeluarkan dari kandidat dan tujuan; kandidat dikeluarkan dari A.

```cypher
// skenario → daftar bandara tertutup
MATCH (s:DisruptionScenario {scenarioId: $id})-[:AFFECTS]->(a:Airport)
RETURN s.scenarioId AS scenarioId, s.name AS name, collect(a.airportId) AS closed;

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
LIMIT $k;
```

Contoh: tutup SIN (≤ 1.000 km) → KUL coverage 80,4%, Jaccard 0,66, 298 km; CGK 43,5%; PEN 30,4%. Tutup MNL → CEB coverage 46,5%. Tutup CGK → SIN 48,8%, SUB 46,3%.

## Q6 Reachability dan fragmentasi (Jalu)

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

Contoh: tutup MNL → hilang 11,97%, 13 terisolasi, WCC 1 → 14. Tutup CGK → R0 44.310, R1 43.890, hilang 0,95%; WCC 1 → 2.

Pendukung: ranking dampak (`/impact-ranking`) mengambil 10 bandara teratas Q3 dan menghitung R0/R1 + WCC untuk tiap kandidat. Contoh: MNL 11,97% · DMK 11,08% · RGN 6,06% · BKK 3,76% · UPG 2,83% · SGN 1,89% · CGK 0,95% · SIN 0,95%.

## Q7 Rute langsung satu maskapai (Gilbran)

```cypher
MATCH (a:Airport)-[f:FLIES_TO]->(b:Airport) WHERE f.airlineCount = 1
MATCH (al:Airline)-[:LISTS_ROUTE]->(r:RouteRecord)-[:DEPARTS_FROM]->(a), (r)-[:ARRIVES_AT]->(b)
OPTIONAL MATCH (a)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(c:Country)
WITH a, b, f, al, c WHERE $country IS NULL OR c.name = $country
RETURN DISTINCT a.iata AS asal, b.iata AS tujuan, al.name AS maskapai, f.distanceKm
ORDER BY f.distanceKm DESC;
```

Contoh: Indonesia, 153 dari 345 koneksi langsung (44,3%); terjauh DPS → DMK (Thai AirAsia, 2.988 km).

## Q8 Jenis pesawat pada rute jarak jauh dan strategis (Gilbran)

Hitung catatan rute unik (RouteRecord) per jenis pesawat, bukan jumlah penerbangan. Rute antarnegara = label `InternationalRoute`. Rute strategis = berangkat dari atau menuju 10 bandara teratas Q3 (`$strategicAirportIds`, null bila tidak difilter).

```cypher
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
LIMIT $k;
```

Contoh (antarnegara, ≥ 1.500 km): 224 catatan rute pada 100 koneksi; Airbus A320 163 (72,8%), A319 38 (17,0%), Boeing 737-800 28 (12,5%), A321/A330-300/777-200 masing-masing 8. Dengan filter 10 bandara kritis: 222 catatan, urutan sama.

## Q10 Node Hub berdasarkan tujuan langsung (Raditya)

Sepuluh bandara dengan tujuan langsung terbanyak disimpan sebagai node `Hub`. Endpoint: `POST /hubs` (simpan), `GET /hubs` (baca), `DELETE /hubs` (hapus). `$graph` = projection `air`.

```cypher
// 1. Node Hub, properti, dan relasi ACTS_AS
MATCH (a:Airport)-[:FLIES_TO]->(b:Airport)
WITH a, count(b) AS jumlahTujuan
ORDER BY jumlahTujuan DESC
LIMIT 10
MERGE (h:Hub {hubId: a.airportId})
SET h.name = a.name, h.iata = a.iata, h.destinationCount = jumlahTujuan
MERGE (a)-[:ACTS_AS]->(h);

// 2. Relasi SERVES ke bandara tujuan
MATCH (h:Hub)<-[:ACTS_AS]-(a:Airport)-[f:FLIES_TO]->(b:Airport)
MERGE (h)-[s:SERVES]->(b)
SET s.distanceKm = f.distanceKm;

// 3. Skor betweenness (GDS)
CALL gds.betweenness.stream($graph)
YIELD nodeId, score
WITH gds.util.asNode(nodeId) AS a, score
MATCH (a)-[:ACTS_AS]->(h:Hub)
SET h.betweenness = round(score, 1);

// Hapus semua Hub (Airport dan FLIES_TO tidak berubah)
MATCH (h:Hub) DETACH DELETE h;
```

Contoh: 10 Hub, 10 ACTS_AS, 348 SERVES. Tujuan langsung: KUL 48 · SIN 47 · MNL 44 · CGK 42 · DMK 35 · BKK 31 · SGN 27 · DPS 25 · HAN 25 · CEB 24. Betweenness tertinggi: MNL 10.724,6.

## Simpan skenario (relasi AFFECTS)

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
