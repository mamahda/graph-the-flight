# Verifikasi data Neo4j

Diperiksa 2026-12-13 lewat `cypher-shell` terhadap database `neo4j` (Neo4j 2026.11.0 enterprise, Cypher 5 dan 25).

## Ringkasan
- Total node: 2.839 (`Entity`). Total relasi: 11.157. Ketentuan minimal 80 node dan 100 relasi terpenuhi.
- Cakupan: **Asia Tenggara, 11 negara, 212 bandara** (Indonesia 63, Filipina 37, Thailand 32, Malaysia 32, Vietnam 20, Myanmar 15, Laos 7, Kamboja 3, Brunei 1, Timor-Leste 1, Singapura 1). Datanya bukan subset Indonesia saja seperti dugaan PRD.
- Plugin GDS 2026.11.0 terpasang setelah DBMS di-restart. Projection Cypher `gds.graph.project` (212 node, 1.123 relasi), `gds.betweenness.stream`, dan `gds.wcc.stats` berjalan. Betweenness teratas: MNL 10.724,6 · CGK 9.242,3 · SIN 8.909,3 · KUL 7.765,5 · DMK 6.753,2. WCC kondisi normal: 1 komponen.
- Hierarki label sudah menempel pada node, minimal tiga tingkat: `Entity > GeographicEntity > GeographicArea > City`, `Entity > AviationEntity > AviationConnection > RouteRecord`.
- Setiap bandara punya minimal satu FLIES_TO. Satu bandara tanpa IATA (Cagayan De Oro, ICAO RPML) dan beberapa tanpa timezone; property kosong tidak dibuat (NULL), dan aplikasi memakai ICAO sebagai kode bila IATA kosong.

## Jumlah node per label
| Label | Jumlah |
|---|---:|
| Airport | 212 |
| City | 210 |
| Country | 11 |
| Region | 1 |
| Airline | 73 |
| AircraftType | 37 |
| RouteRecord | 2.295 (DomesticRoute 1.520, InternationalRoute 775) |
| DisruptionScenario | 0 |
| Entity | 2.839 |
| GeographicEntity | 434 |
| GeographicArea | 222 |
| TransportationInfrastructure | 212 |
| AviationEntity | 2.405 |
| AviationOrganization | 73 |
| AviationEquipment | 37 |
| AviationConnection | 2.295 |

## Jumlah relasi per tipe
| Tipe | Jumlah |
|---|---:|
| USES | 2.730 |
| ARRIVES_AT | 2.295 |
| DEPARTS_FROM | 2.295 |
| LISTS_ROUTE | 2.281 |
| FLIES_TO | 1.123 |
| LOCATED_IN | 212 |
| IN_COUNTRY | 210 |
| IN_REGION | 11 |

FLIES_TO: distanceKm 41,1–3.774,0 km, rata-rata airlineCount 2,03; ada 572 pasangan dengan airlineCount = 1 (Q7).

## Tipe property (dari db.schema)
| Label | Property | Tipe |
|---|---|---|
| Airport | airportId, altitude | INTEGER |
| Airport | name, iata, icao, timezone (contoh `Asia/Manila`) | STRING |
| Airport | lat, lon | FLOAT |
| Country / City / Region | countryId / cityId / regionId | INTEGER |
| RouteRecord | routeId, stops | INTEGER |
| RouteRecord | codeshare | BOOLEAN |
| Airline | airlineId | INTEGER |
| Airline | name, iata, icao | STRING |
| Airline | active | BOOLEAN |
| AircraftType | code, name | STRING |
| FLIES_TO | distanceKm FLOAT, airlineCount INTEGER | |

Constraint unik sudah ada untuk Airport, Airline, City, Country, Region, AircraftType, RouteRecord, dan DisruptionScenario.

## Dampak pada implementasi
- `countryId` bertipe INTEGER (PRD menyebut String). Filter negara memakai `Country.name`.
- Projection GDS cukup kecil (212 node, 1.123 relasi), jadi betweenness dan WCC berjalan instan setelah GDS terpasang.
- Query R0 versi PRD (`MATCH SHORTEST 1` untuk semua pasangan, bahkan dibatasi `{1,8}`) tidak selesai dalam 20 detik. **R0/R1 dihitung dengan BFS di backend** di atas adjacency FLIES_TO (212 node, instan). Versi Cypher disimpan di laporan sebagai definisi, bukan untuk dijalankan di UI.
