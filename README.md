# AirRoute Resilience

Aplikasi web berbasis Neo4j untuk mencari rute penerbangan, meranking bandara kritis, dan menyimulasikan penutupan bandara pada data historis OpenFlights (Juni 2014, cakupan Asia Tenggara). Tugas akhir RSBP 2026.

| Lapisan | Teknologi |
|---|---|
| Database | Neo4j Desktop (Neo4j 2026.11, enterprise) + Graph Data Science 2026.11 |
| Backend | FastAPI, driver neo4j 6, Python 3.12 (container) |
| Frontend | React 19 + Vite, React Router, react-leaflet, IBM Plex (container nginx) |

## Menjalankan

1. **Database.** Di Neo4j Desktop buat DBMS Neo4j 5/2026.x, muat `graphtheflight-2026-12-13T02-27-45.dump`, pasang plugin Graph Data Science dari tab Plugins, lalu start. Di Linux set `server.default_listen_address=0.0.0.0`. Cek di Neo4j Browser: `RETURN gds.version()`.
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

Test memakai database terpisah `rsbptest` (dibuat otomatis) berisi graph uji A–X–B, A–Y–B, dan bintang (`backend/tests/fixtures.cypher`). Database `neo4j` tidak disentuh. Cakupan: TC-01 s.d. TC-17 dari PRD + Q6, Q8, skenario, batas parameter. TC-18 (Neo4j mati) diuji manual, lihat `docs/demo-checklist.md`.

## Struktur

```
backend/app/main.py       endpoint FastAPI, validasi parameter, X-Process-Time
backend/app/services.py   kueri Q1–Q8 (Cypher + GDS), skenario, statistik
backend/app/graph.py      salinan jaringan di memori: detail rute, R0/R1 (BFS), isolasi
backend/app/db.py         driver, timeout 15 s, pemetaan error, projection GDS sementara
backend/tests/            pytest TC-01..TC-17
frontend/src/pages/       8 halaman: Ringkasan, Rute, Bandara kritis, Simulasi, Ketergantungan, Detail bandara, Skenario, Tentang data
frontend/src/components/  Shell, MapView, RouteStrip, KpiStrip, AirportCombobox, ChipInput, Dialog
etl/etl.py                ETL OpenFlights -> Neo4j (hasil identik dengan dump), lihat etl/README.md
docs/                     verifikasi data, Cypher Q1–Q8, checklist demo, tangkapan layar
```

## API

| Endpoint | Fitur |
|---|---|
| `GET /airports?q=` · `GET /airports/{id}` | pencarian, detail bandara |
| `GET /network` | peta (F6) |
| `GET /routes?from=&to=&by=hops\|distance&k=&exclude=` | Q1, Q2, Q4 |
| `GET /transit-hubs?from=&to=` | Q6 |
| `GET /critical?top=&country=&refresh=` | Q3 |
| `POST /simulate {closed, from?, to?, by?}` | Q4, Q5 |
| `GET /impact-ranking?candidates=` | Q8 |
| `GET /single-airline-routes?country=&airline=&sort=&page=&size=` | Q7 |
| `GET/POST /scenarios` · `DELETE /scenarios/{id}` | skenario (satu-satunya penulisan ke DB) |
| `GET /health` · `GET /stats` · `GET /summary` | operasional, Tentang data, Ringkasan |

Semua response membawa `meta.dataset`; error berbentuk `{"error": {"code", "message", "details"}}` dengan kode INVALID_PARAM, SAME_AIRPORT, AIRPORT_NOT_FOUND, DB_UNAVAILABLE, GDS_UNAVAILABLE, QUERY_TIMEOUT.

## Penyimpangan dari PRD

- **R0/R1** dihitung dengan BFS di backend pada salinan FLIES_TO. Query `MATCH SHORTEST` untuk semua pasangan tidak selesai dalam 20 detik. Definisinya tetap sama; versi Cypher ada di `docs/cypher-q1-q8.md`.
- **Basemap**: CARTO Positron kini mewajibkan API key, jadi defaultnya Esri World Light Gray Canvas (tanpa key, gaya pucat serupa). CARTO bisa dipakai lewat `VITE_TILE_URL`.
- **Cakupan data** adalah Asia Tenggara (11 negara, 212 bandara), bukan hanya Indonesia.
- Endpoint tambahan `/summary` dan `/airports/{id}` untuk halaman Ringkasan dan Detail bandara.

## Atribusi

Data rute: [OpenFlights](https://openflights.org/data.html), Open Database License (ODbL), snapshot Juni 2014. Peta: © OpenStreetMap contributors, basemap Esri.
