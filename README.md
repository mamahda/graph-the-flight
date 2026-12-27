# Graph the Flight

Aplikasi web berbasis Neo4j untuk mencari rute penerbangan, merekomendasikan rute langsung baru, meranking bandara kritis, mengukur ketergantungan negara pada satu hub, mencari bandara pengganti, dan menyimulasikan penutupan bandara pada data historis OpenFlights (Juni 2014, cakupan Asia Tenggara). Tugas akhir RSBP 2026.

Daftar pertanyaan bisnis Q1–Q8 (versi final setelah revisi Pra-FP) beserta Cypher-nya ada di `docs/cypher-q1-q8.md`.

| Lapisan | Teknologi |
|---|---|
| Database | Neo4j Desktop (Neo4j 2026.11, enterprise) + Graph Data Science 2026.11 |
| Backend | FastAPI, driver neo4j 6, Python 3.12 (container) |
| Frontend | React 19 + Vite, React Router, react-leaflet, IBM Plex (container nginx) |

## Menjalankan

1. **Database.** Di Neo4j Desktop buat DBMS Neo4j 5/2026.x, muat `database/graphtheflight.dump`, pasang plugin Graph Data Science dari tab Plugins, lalu start. Di Linux set `server.default_listen_address=0.0.0.0`. Cek di Neo4j Browser: `RETURN gds.version()`.
2. **Konfigurasi.** `cp .env.example .env` lalu isi `NEO4J_PASSWORD`. File `.env` tidak di-commit.
3. **Jalankan.** `docker compose up --build -d`
4. Buka http://localhost:8047 (landing page publik); aplikasinya ada di http://localhost:8047/app. Tautan lama tanpa `/app` dialihkan otomatis. Dokumentasi API: http://localhost:9047/docs.

Akses dari laptop lewat Tailscale: `http://<IP Tailscale PC>:8047`. Port 7687 tidak perlu dibuka ke laptop.

### Pengembangan

```bash
docker compose -f docker-compose.dev.yml up --build -d   # backend dengan --reload di :9047
cd frontend && npm install && npm run dev                # Vite di :8048, /api diproksikan ke :9047
```

### Pengujian

```bash
docker compose -f docker-compose.dev.yml run --rm --no-deps backend pytest
```

Test memakai database terpisah `rsbptest` (dibuat otomatis) berisi graph uji A–X–B, A–Y–B, dan bintang (`backend/tests/fixtures.cypher`). Database `neo4j` tidak disentuh. Cakupan: TC-01 s.d. TC-17 dari PRD + Q2, Q4, Q5, Q8, Q10 (daftar final), bandara transit, ranking dampak, skenario, batas parameter. TC-18 (Neo4j mati) diuji manual, lihat `docs/demo-checklist.md`.

## Struktur

```
backend/app/main.py       endpoint FastAPI, validasi parameter, X-Process-Time
backend/app/services.py   kueri Q1–Q8 final (Cypher + GDS), fitur pendukung, skenario, statistik
backend/app/graph.py      salinan jaringan di memori: detail rute, R0/R1 (BFS), isolasi
backend/app/db.py         driver, timeout 15 s, pemetaan error, projection GDS sementara
backend/tests/            pytest TC-01..TC-17
frontend/src/pages/       8 halaman: Dashboard, Rute, Bandara (Q3, Q10), Simulasi, Analisis (Q2, Q4, Q5, Q8), Detail bandara, Skenario, Tentang data
frontend/src/components/  Shell, MapView, RouteStrip, KpiStrip, AirportCombobox, ChipInput, Dialog
etl/etl.py                ETL OpenFlights -> Neo4j (hasil identik dengan dump), lihat etl/README.md
docs/                     verifikasi data, Cypher Q1–Q8, checklist demo, tangkapan layar
```

## API

| Endpoint | Fitur |
|---|---|
| `GET /airports?q=` · `GET /airports/{id}` | pencarian, detail bandara |
| `GET /network` | peta (F6) |
| `GET /routes?from=&to=&by=hops\|distance&k=&exclude=` | Q1 rute optimal + alternatif |
| `GET /new-routes?country=&scope=all\|domestic\|international&minKm=&k=` | Q2 rekomendasi rute langsung baru |
| `GET /critical?top=&country=&refresh=` | Q3 bandara kritis |
| `GET /hub-dependency` | Q4 ketergantungan negara pada hub |
| `GET /substitutes?airport=&scenario=&maxKm=&k=` | Q5 bandara pengganti |
| `POST /simulate {closed, from?, to?, by?}` | Q6 reachability + WCC (dan rute pengganti) |
| `GET /single-airline-routes?country=&airline=&sort=&page=&size=` | Q7 rute satu maskapai |
| `GET /aircraft-types?minKm=&international=&strategic=&k=` | Q8 jenis pesawat |
| `GET/POST/DELETE /hubs` | Q10 node Hub (10 bandara dengan tujuan langsung terbanyak) |
| `GET /transit-hubs?from=&to=` | pendukung Q1: bandara transit |
| `GET /impact-ranking?candidates=` | pendukung Q3/Q6: ranking dampak penutupan |
| `GET/POST /scenarios` · `DELETE /scenarios/{id}` | skenario |
| `GET /health` · `GET /stats` · `GET /summary` | operasional, Tentang data, Dashboard |

Semua response membawa `meta.dataset`; error berbentuk `{"error": {"code", "message", "details"}}` dengan kode INVALID_PARAM, SAME_AIRPORT, AIRPORT_NOT_FOUND, DB_UNAVAILABLE, GDS_UNAVAILABLE, QUERY_TIMEOUT.

## Penyimpangan dari PRD

- **R0/R1** dihitung dengan BFS di backend pada salinan FLIES_TO. Query `MATCH SHORTEST` untuk semua pasangan tidak selesai dalam 20 detik. Definisinya tetap sama; versi Cypher ada di `docs/cypher-q1-q8.md`.
- **Basemap**: CARTO Positron kini mewajibkan API key, jadi defaultnya Esri World Light Gray Canvas (tanpa key, gaya pucat serupa). CARTO bisa dipakai lewat `VITE_TILE_URL`.
- **Cakupan data** adalah Asia Tenggara (11 negara, 212 bandara), bukan hanya Indonesia.
- Endpoint tambahan `/summary` dan `/airports/{id}` untuk halaman Dashboard dan Detail bandara.

## Atribusi

Data rute: [OpenFlights](https://openflights.org/data.html), Open Database License (ODbL), snapshot Juni 2014. Peta: © OpenStreetMap contributors, basemap Esri.
