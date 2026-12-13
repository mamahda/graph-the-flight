# ETL OpenFlights → Neo4j

`etl.py` membangun ulang isi dump `graphtheflight-2026-12-13T02-27-45.dump` dari file OpenFlights: 212 bandara Asia Tenggara, 2.295 RouteRecord, 1.123 FLIES_TO, dan seterusnya. Hasilnya sudah dibandingkan dengan database `neo4j` memakai `fingerprint.cypher` dan **identik**: jumlah per label/relasi, ID, pemetaan kota/negara, jarak, airlineCount, codeshare, maskapai per rute, tipe pesawat, dan nilai string.

## Menjalankan

```bash
# 1. Unduh data (snapshot rute Juni 2014; lisensi ODbL) ke data/openflights/ (diabaikan git)
mkdir -p data/openflights
for f in airports airlines routes planes; do
  curl -sSfL -o data/openflights/$f.dat https://raw.githubusercontent.com/jpatokal/openflights/master/data/$f.dat
done

# 2. Hitung saja, tanpa menulis
docker run --rm --env-file .env -v "$PWD/etl:/etl:ro" -v "$PWD/data/openflights:/data:ro" -w /tmp \
  rsbp_fp-backend python -I /etl/etl.py --data /data --dry-run

# 3. Impor ke database kosong (--wipe mengosongkan database target lebih dulu)
docker run --rm --env-file .env -v "$PWD/etl:/etl:ro" -v "$PWD/data/openflights:/data:ro" -w /tmp \
  rsbp_fp-backend python -I /etl/etl.py --data /data --database <nama-db> --wipe
```

Tanpa Docker: `pip install neo4j` lalu `python etl/etl.py --data data/openflights --database <nama-db> --wipe` dengan NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD di environment.

## Aturan transformasi

| Hasil | Aturan |
|---|---|
| Cakupan | Rute `routes.dat` dengan bandara asal dan tujuan di 11 negara Asia Tenggara, `stops = 0`, asal ≠ tujuan (membuang PKN → PKN) |
| Country | Nama OpenFlights; "Burma" → Myanmar, "East Timor" → Timor-Leste. `countryId` = urutan abjad 1–11 |
| Region | Satu node Southeast Asia (`regionId` 1), relasi `IN_REGION` dari setiap Country |
| City | Pasangan (negara, kota) dari bandara terpakai; `cityId` = urutan (negara, kota) |
| Airport | Hanya bandara yang muncul di rute terpilih; `iata`, `icao`, `timezone` kosong atau `\N` tidak dibuat (NULL) |
| RouteRecord | Satu per baris `routes.dat`; `routeId` = nomor baris (1-based); label `DomesticRoute` bila satu negara, selain itu `InternationalRoute` |
| Airline | Maskapai rute yang ada di `airlines.dat`; rute dengan maskapai tak dikenal tidak punya `LISTS_ROUTE` (14 rute) |
| AircraftType | Setiap kode equipment; nama dari `planes.dat`, atau kode itu sendiri bila tidak ada (32S, CNC, DH8) |
| FLIES_TO | Satu per pasangan terarah; `distanceKm` = Haversine (R = 6.371 km, 1 desimal); `airlineCount` = jumlah Airline unik |
| Hierarki label | `Airport:TransportationInfrastructure:GeographicEntity:Entity`, `City`/`Country`/`Region:GeographicArea:GeographicEntity:Entity`, `Airline:AviationOrganization:AviationEntity:Entity`, `AircraftType:AviationEquipment:AviationEntity:Entity`, `RouteRecord:AviationConnection:AviationEntity:Entity` |

## Verifikasi

Jalankan `fingerprint.cypher` di database hasil impor dan di database dari dump, lalu bandingkan keluarannya (`diff`). Semua baris harus sama; hanya urutan label dalam daftar `labels` yang boleh berbeda.
