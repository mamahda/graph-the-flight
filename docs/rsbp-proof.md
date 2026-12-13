# Bukti ketentuan RSBP di Neo4j

Query dijalankan 2026-12-13 ke database `neo4j` (Neo4j 2026.11.0, GDS 2026.11.0) setelah dua skenario demo disimpan dari aplikasi (S-001 Tutup MNL, S-002 Tutup SIN). Query yang sama bisa ditempel ke Neo4j Browser; file lengkapnya `docs/rsbp-proof.cypher`.

| Ketentuan | Query | Hasil | Status |
|---|---|---|---|
| Minimal 8 label | `CALL db.labels()` | 20 label: 8 utama + 12 hierarki/tambahan (termasuk AirportDisruption, AirportClosure) | Terpenuhi |
| Hierarki minimal 2 tingkat | `MATCH (n:RouteRecord) RETURN labels(n) LIMIT 3` | `RouteRecord, AviationConnection, AviationEntity, Entity` (+ DomesticRoute/InternationalRoute); `City, GeographicArea, GeographicEntity, Entity` | Terpenuhi (3 tingkat) |
| Minimal 8 jenis relasi | `CALL db.relationshipTypes()` | 9 tipe: IN_REGION, IN_COUNTRY, LOCATED_IN, DEPARTS_FROM, ARRIVES_AT, USES, LISTS_ROUTE, FLIES_TO, AFFECTS | Terpenuhi |
| Minimal 10 jenis atribut | `CALL db.propertyKeys()` | 26 property key | Terpenuhi |
| Minimal 80 node dan 100 relasi | `MATCH (n) RETURN count(n)` / `MATCH ()-[r]->() RETURN count(r)` | 2.841 node, 11.159 relasi | Terpenuhi |
| 8 kueri (2 per anggota) | `docs/cypher-q1-q8.md` | Q1–Q8 berjalan dari UI, tangkapan layar di `docs/screenshots/` | Terpenuhi |
| Minimal 1 algoritma graph | pemanggilan `gds.*` di bawah | Dijkstra, Yen's, Betweenness, WCC | Terpenuhi |
| Aplikasi menampilkan hasil kueri | http://localhost:8047 | Lihat `docs/demo-checklist.md` | Terpenuhi |

## Keluaran mentah

```text
jumlahLabel, label
20, ["Airport", "City", "Country", "Region", "Airline", "AircraftType", "RouteRecord", "DisruptionScenario", "GeographicArea", "GeographicEntity", "Entity", "TransportationInfrastructure", "AviationOrganization", "AviationEntity", "AviationEquipment", "DomesticRoute", "AviationConnection", "InternationalRoute", "AirportDisruption", "AirportClosure"]
labels
["RouteRecord", "Entity", "AviationEntity", "DomesticRoute", "AviationConnection"]
["RouteRecord", "Entity", "AviationEntity", "DomesticRoute", "AviationConnection"]
["RouteRecord", "Entity", "AviationEntity", "DomesticRoute", "AviationConnection"]
labels
["City", "GeographicArea", "GeographicEntity", "Entity"]
jumlahRelasi, tipe
9, ["IN_REGION", "IN_COUNTRY", "LOCATED_IN", "DEPARTS_FROM", "ARRIVES_AT", "USES", "LISTS_ROUTE", "FLIES_TO", "AFFECTS"]
jumlahProperty, property
26, ["airportId", "cityId", "countryId", "regionId", "airlineId", "code", "routeId", "scenarioId", "name", "iata", "icao", "lat", "lon", "altitude", "timezone", "active", "codeshare", "stops", "distanceKm", "airlineCount", "toId", "severity", "createdAt", "lossPct", "fromId", "description"]
node
2841
relasi
11159
s.scenarioId, s.name, labels, a.iata, s.lossPct
"S-002", "Tutup SIN", ["DisruptionScenario", "AirportDisruption", "AirportClosure"], "SIN", 0.95
"S-001", "Tutup MNL", ["DisruptionScenario", "AirportDisruption", "AirportClosure"], "MNL", 11.97
graphName, database, nodeCount, relationshipCount
"air", "neo4j", 212, 1123
"air", "rsbptest", 12, 15
bandara, skor
"MNL", 10724.6
"CGK", 9242.3
"SIN", 8909.3
"KUL", 7765.5
"DMK", 6753.2
componentCount
1
rute, km
["SUB", "SIN", "BKK"], 2793.0
index, rute, km
0, ["SUB", "SIN", "BKK"], 2793.0
1, ["SUB", "SIN", "USM", "BKK"], 2851.6
2, ["SUB", "SRG", "SIN", "BKK"], 2852.1
```
