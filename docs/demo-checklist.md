# Checklist demo dan bukti laporan

Diuji 2026-12-13 terhadap database `neo4j` lewat http://localhost:8047 (Chromium headless, 1440×900).

## Kueri dari UI (daftar pertanyaan final)

Q1, Q3, Q6, Q7 diuji 2026-12-13 terhadap database `neo4j`. Q2, Q4, Q5, Q8 (halaman Analisis) diuji 2026-12-14 terhadap database hasil `etl/etl.py` dengan isi yang sama; tangkapan layarnya belum ada di `docs/screenshots/`.

| Kueri | Halaman dan isian | Hasil yang terlihat | Tangkapan layar |
|---|---|---|---|
| Q1 | `/app/rute?from=3928&to=3885&by=hops&k=5&run=1` | SUB → SIN → BKK, 1 transit, 2.793 km; alternatif via KUL, PEN, CGK, BWN | [q1-q2-q6-rute](screenshots/q1-q2-q6-rute.png), [jarak](screenshots/q1-q2-rute-jarak.png) |
| Q2 | `/app/analisis/rute-baru` | KUL ↔ BTH 10 transit bersama, hemat 239 km; MNL ↔ DMK 8; MNL ↔ PEN 7 | belum |
| Q3 | `/app/bandara` | MNL, CGK, SIN teratas; MNL 1,2× bandara kedua | [q3-bandara-kritis](screenshots/q3-bandara-kritis.png) |
| Q4 | `/app/analisis/ketergantungan` | Filipina 66,7% (MNL) dan 81,2% transit; Myanmar 75,0% (RGN); Indonesia 13,3% | belum |
| Q5 | `/app/analisis/pengganti?airport=3316` | Tutup SIN → KUL coverage 80,4%, Jaccard 0,66, 298 km | belum |
| Q6 | `/app/simulasi?closed=2397&run=1` | MNL: 12,0% hilang, 13 terisolasi, WCC 1 → 14 | [q5-simulasi-tutup-mnl](screenshots/q5-simulasi-tutup-mnl.png), [bawah](screenshots/q5-simulasi-tutup-mnl-bawah.png) |
| Q7 | `/app/rute?list=satu`, negara Indonesia | 153 dari 345 koneksi (44,3%) satu maskapai | [q7-ketergantungan](screenshots/q7-ketergantungan.png) |
| Q8 | `/app/analisis/pesawat` | Antarnegara ≥ 1.500 km: A320 163 catatan (72,8%), A319 38, 737-800 28 | belum |

Fitur pendukung: rute pengganti sebelum/sesudah penutupan (`/app/simulasi?closed=3316&from=3928&to=3885&run=1`, [q4-simulasi-tutup-sin](screenshots/q4-simulasi-tutup-sin.png)), bandara transit dengan tujuan lanjutan terbanyak ([q6-transit-dan-segmen](screenshots/q6-transit-dan-segmen.png)), dan ranking dampak penutupan (`/app/simulasi/ranking`, [q8-ranking-dampak](screenshots/q8-ranking-dampak.png)). Nama berkas tangkapan layar lama masih memakai penomoran sebelum revisi.

## Alur demo (otomatis, Playwright)

| Alur | Hasil |
|---|---|
| A: Dashboard → Detail MNL → Simulasi → simpan skenario | Selesai dalam 1,7–1,9 detik waktu interaksi, tanpa error console |
| B: pencarian `/` "surabaya" → Asal → Rute jarak terpendek → klik transit → simulasi | Berjalan, simulasi terisi asal, tujuan, dan bandara ditutup |
| C: Bandara kritis → Ranking dampak → Hitung 10 kandidat → Buka simulasi → Ketergantungan | Progres "Menghitung n dari 10" tampil; tabel terurut menurun |

## Rencana pengujian

| ID | Status | Bukti |
|---|---|---|
| TC-01 s.d. TC-17 | Lulus | `pytest`: 23 test lulus (database `rsbptest`) |
| TC-17 di data asli | Lulus | rata-rata 10× `X-Process-Time`: simulasi CGK 0,16 s, simulasi MNL 0,14 s, rute hops 0,10 s, rute jarak + exclude 0,28 s |
| TC-18 | Lulus (manual) | Backend diarahkan ke port Neo4j salah: titik merah "Neo4j tidak terhubung", tiap blok "Gagal memuat … Neo4j tidak terhubung." + Coba lagi, aplikasi tidak blank |

## Checklist RSBP

| Ketentuan | Status | Bukti (halaman Tentang data) |
|---|---|---|
| Minimal 8 label | Terpenuhi | 20 label (8 utama + 12 hierarki/tambahan) |
| Hierarki minimal 2 tingkat | Terpenuhi | Entity > GeographicEntity > GeographicArea > City |
| Minimal 8 jenis relasi | Terpenuhi | 9 tipe termasuk AFFECTS (skenario S-001 Tutup MNL dan S-002 Tutup SIN tersimpan) |
| Minimal 10 jenis atribut | Terpenuhi | 26 property key |
| Minimal 80 node dan 100 relasi | Terpenuhi | 2.841 node, 11.159 relasi |
| 8 kueri (2 per anggota) | Terpenuhi | Tabel di atas |
| Minimal 1 algoritma graph | Terpenuhi | gds.shortestPath.dijkstra, gds.shortestPath.yens, gds.betweenness, gds.wcc |
| Aplikasi menampilkan hasil kueri | Terpenuhi | Demo di http://localhost:8047 |

Keluaran query bukti untuk Neo4j Browser: [rsbp-proof.md](rsbp-proof.md). Halaman lain: [Dashboard](screenshots/00-ringkasan.png), [Detail bandara](screenshots/detail-bandara-mnl.png), [Skenario](screenshots/skenario.png), [Tentang data](screenshots/tentang-data.png), [Landing](screenshots/landing-desktop.png), [Landing mobile](screenshots/landing-mobile.png).
