"""ETL OpenFlights -> Neo4j untuk AirRoute Resilience.

Membangun graph Asia Tenggara dari file OpenFlights (snapshot rute Juni 2014):
Airport, City, Country, Region, Airline, AircraftType, RouteRecord, dan relasi
FLIES_TO, LISTS_ROUTE, DEPARTS_FROM, ARRIVES_AT, USES, LOCATED_IN, IN_COUNTRY, IN_REGION.

Pakai:
    python etl.py --data ../data/openflights --database neo4j --wipe

Hanya modul bawaan + driver neo4j. Koneksi dibaca dari NEO4J_URI, NEO4J_USER,
NEO4J_PASSWORD. --wipe menghapus seluruh isi database target lebih dulu; tanpa
--wipe skrip menolak menulis ke database yang sudah berisi node.
"""
import argparse
import csv
import math
import os
import sys
from collections import defaultdict
from pathlib import Path

from neo4j import GraphDatabase

# Nama negara OpenFlights -> nama yang dipakai di aplikasi.
SEA = {
    "Brunei": "Brunei",
    "Cambodia": "Cambodia",
    "Indonesia": "Indonesia",
    "Laos": "Laos",
    "Malaysia": "Malaysia",
    "Burma": "Myanmar",
    "Philippines": "Philippines",
    "Singapore": "Singapore",
    "Thailand": "Thailand",
    "East Timor": "Timor-Leste",
    "Vietnam": "Vietnam",
}
REGION = {"regionId": 1, "name": "Southeast Asia"}
NULL = "\\N"


def clean(v: str):
    """Nilai kosong atau \\N menjadi None, sehingga property tidak dibuat di Neo4j."""
    return None if v is None or v in (NULL, "") else v


def to_int(v: str):
    v = clean(v)
    return int(v) if v and v.lstrip("-").isdigit() else None


def haversine_km(lat1, lon1, lat2, lon2) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def read(path: Path):
    with path.open(encoding="utf-8", newline="") as f:
        yield from csv.reader(f)


def extract(data: Path) -> dict:
    # airports.dat: id, name, city, country, iata, icao, lat, lon, alt, utc, dst, tz, type, source
    all_airports = {}
    for row in read(data / "airports.dat"):
        aid = to_int(row[0])
        if aid is None or row[3] not in SEA:
            continue
        all_airports[aid] = {
            "airportId": aid,
            "name": clean(row[1]),
            "city": clean(row[2]),
            "country": SEA[row[3]],
            "iata": clean(row[4]),
            "icao": clean(row[5]),
            "lat": float(row[6]),
            "lon": float(row[7]),
            "altitude": to_int(row[8]) or 0,
            "timezone": clean(row[11]),
        }

    # airlines.dat: id, name, alias, iata, icao, callsign, country, active
    all_airlines = {}
    for row in read(data / "airlines.dat"):
        alid = to_int(row[0])
        if alid is None or alid < 1:
            continue
        all_airlines[alid] = {
            "airlineId": alid,
            "name": clean(row[1]),
            "iata": clean(row[3]),
            "icao": clean(row[4]),
            "active": row[7] == "Y",
        }

    # planes.dat: name, iata, icao
    planes = {}
    for row in read(data / "planes.dat"):
        code = clean(row[1])
        if code:
            planes[code] = {"code": code, "name": clean(row[0])}

    # routes.dat: airline, airlineId, src, srcId, dst, dstId, codeshare, stops, equipment
    # routeId = nomor baris (1-based) supaya stabil dan bisa ditelusuri ke file sumber.
    routes = []
    for line_no, row in enumerate(read(data / "routes.dat"), start=1):
        s, t = to_int(row[3]), to_int(row[5])
        stops = to_int(row[7]) or 0
        # Rute nonstop antar bandara Asia Tenggara; rute ke bandara yang sama (mis. PKN -> PKN) dibuang.
        if s not in all_airports or t not in all_airports or stops != 0 or s == t:
            continue
        routes.append({
            "routeId": line_no,
            "airlineCode": clean(row[0]),
            "airlineId": to_int(row[1]),
            "src": s,
            "dst": t,
            "codeshare": row[6] == "Y",
            "stops": stops,
            "equipment": (clean(row[8]) or "").split(),
            "domestic": all_airports[s]["country"] == all_airports[t]["country"],
        })

    airport_ids = sorted({r["src"] for r in routes} | {r["dst"] for r in routes})
    airports = [all_airports[i] for i in airport_ids]

    countries = sorted({a["country"] for a in airports})
    country_id = {name: i + 1 for i, name in enumerate(countries)}
    cities = sorted({(a["country"], a["city"]) for a in airports})
    city_id = {key: i + 1 for i, key in enumerate(cities)}
    for a in airports:
        a["cityId"] = city_id[(a["country"], a["city"])]

    airlines = sorted({r["airlineId"] for r in routes if r["airlineId"] in all_airlines})
    # Kode yang tidak ada di planes.dat tetap dibuat, dengan nama = kodenya (mis. 32S, CNC, DH8).
    equipment = sorted({e for r in routes for e in r["equipment"]})

    # FLIES_TO: satu relasi per pasangan terarah nonstop.
    # airlineCount = jumlah Airline unik (yang ada di airlines.dat) per pasangan.
    pairs = defaultdict(set)
    for r in routes:
        carriers = pairs[(r["src"], r["dst"])]
        if r["airlineId"] in all_airlines:
            carriers.add(r["airlineId"])
    flies = []
    for (s, t), carriers in pairs.items():
        a, b = all_airports[s], all_airports[t]
        flies.append({
            "src": s, "dst": t,
            "distanceKm": round(haversine_km(a["lat"], a["lon"], b["lat"], b["lon"]), 1),
            "airlineCount": len(carriers),
        })

    return {
        "region": REGION,
        "countries": [{"countryId": country_id[n], "name": n} for n in countries],
        "cities": [{"cityId": city_id[k], "name": k[1], "countryId": country_id[k[0]]} for k in cities],
        "airports": airports,
        "airlines": [all_airlines[i] for i in airlines],
        "aircraft": [planes.get(c, {"code": c, "name": c}) for c in equipment],
        "routes": routes,
        "flies": flies,
    }


CONSTRAINTS = [
    "CREATE CONSTRAINT airport_airportid IF NOT EXISTS FOR (n:Airport) REQUIRE n.airportId IS UNIQUE",
    "CREATE CONSTRAINT airline_airlineid IF NOT EXISTS FOR (n:Airline) REQUIRE n.airlineId IS UNIQUE",
    "CREATE CONSTRAINT city_cityid IF NOT EXISTS FOR (n:City) REQUIRE n.cityId IS UNIQUE",
    "CREATE CONSTRAINT country_countryid IF NOT EXISTS FOR (n:Country) REQUIRE n.countryId IS UNIQUE",
    "CREATE CONSTRAINT region_regionid IF NOT EXISTS FOR (n:Region) REQUIRE n.regionId IS UNIQUE",
    "CREATE CONSTRAINT aircrafttype_code IF NOT EXISTS FOR (n:AircraftType) REQUIRE n.code IS UNIQUE",
    "CREATE CONSTRAINT routerecord_routeid IF NOT EXISTS FOR (n:RouteRecord) REQUIRE n.routeId IS UNIQUE",
    "CREATE CONSTRAINT disruptionscenario_scenarioid IF NOT EXISTS FOR (n:DisruptionScenario) REQUIRE n.scenarioId IS UNIQUE",
]

LOAD = [
    ("Region", "region", """
        MERGE (r:Region:GeographicArea:GeographicEntity:Entity {regionId: $row.regionId})
        SET r.name = $row.name"""),
    ("Country", "countries", """
        UNWIND $rows AS row
        MATCH (r:Region {regionId: 1})
        MERGE (c:Country:GeographicArea:GeographicEntity:Entity {countryId: row.countryId})
        SET c.name = row.name
        MERGE (c)-[:IN_REGION]->(r)"""),
    ("City", "cities", """
        UNWIND $rows AS row
        MATCH (co:Country {countryId: row.countryId})
        MERGE (c:City:GeographicArea:GeographicEntity:Entity {cityId: row.cityId})
        SET c.name = row.name
        MERGE (c)-[:IN_COUNTRY]->(co)"""),
    ("Airport", "airports", """
        UNWIND $rows AS row
        MATCH (c:City {cityId: row.cityId})
        MERGE (a:Airport:TransportationInfrastructure:GeographicEntity:Entity {airportId: row.airportId})
        SET a.name = row.name, a.iata = row.iata, a.icao = row.icao, a.lat = row.lat, a.lon = row.lon,
            a.altitude = row.altitude, a.timezone = row.timezone
        MERGE (a)-[:LOCATED_IN]->(c)"""),
    ("Airline", "airlines", """
        UNWIND $rows AS row
        MERGE (al:Airline:AviationOrganization:AviationEntity:Entity {airlineId: row.airlineId})
        SET al.name = row.name, al.iata = row.iata, al.icao = row.icao, al.active = row.active"""),
    ("AircraftType", "aircraft", """
        UNWIND $rows AS row
        MERGE (t:AircraftType:AviationEquipment:AviationEntity:Entity {code: row.code})
        SET t.name = row.name"""),
    ("RouteRecord", "routes", """
        UNWIND $rows AS row
        MATCH (s:Airport {airportId: row.src}), (t:Airport {airportId: row.dst})
        MERGE (r:RouteRecord:AviationConnection:AviationEntity:Entity {routeId: row.routeId})
        SET r.codeshare = row.codeshare, r.stops = row.stops
        FOREACH (_ IN CASE WHEN row.domestic THEN [1] ELSE [] END | SET r:DomesticRoute)
        FOREACH (_ IN CASE WHEN row.domestic THEN [] ELSE [1] END | SET r:InternationalRoute)
        MERGE (r)-[:DEPARTS_FROM]->(s)
        MERGE (r)-[:ARRIVES_AT]->(t)
        WITH r, row
        OPTIONAL MATCH (al:Airline {airlineId: row.airlineId})
        FOREACH (_ IN CASE WHEN al IS NULL THEN [] ELSE [1] END | MERGE (al)-[:LISTS_ROUTE]->(r))
        WITH r, row
        UNWIND row.equipment AS code
        MATCH (t:AircraftType {code: code})
        MERGE (r)-[:USES]->(t)"""),
    ("FLIES_TO", "flies", """
        UNWIND $rows AS row
        MATCH (s:Airport {airportId: row.src}), (t:Airport {airportId: row.dst})
        MERGE (s)-[f:FLIES_TO]->(t)
        SET f.distanceKm = row.distanceKm, f.airlineCount = row.airlineCount"""),
]


def batches(rows, size=500):
    for i in range(0, len(rows), size):
        yield rows[i:i + size]


def load(data: dict, database: str, wipe: bool) -> None:
    uri = os.getenv("NEO4J_URI", "neo4j://localhost:7687")
    auth = (os.getenv("NEO4J_USER", "neo4j"), os.getenv("NEO4J_PASSWORD", ""))
    with GraphDatabase.driver(uri, auth=auth) as drv, drv.session(database=database) as s:
        existing = s.run("MATCH (n) RETURN count(n) AS n").single()["n"]
        if existing and not wipe:
            sys.exit(f"Database '{database}' sudah berisi {existing} node. Pakai --wipe untuk mengosongkannya dulu.")
        if existing:
            s.run("MATCH (n) CALL (n) { DETACH DELETE n } IN TRANSACTIONS OF 2000 ROWS").consume()
        for c in CONSTRAINTS:
            s.run(c).consume()
        for label, key, cypher in LOAD:
            rows = data[key]
            if isinstance(rows, dict):
                s.run(cypher, row=rows).consume()
                n = 1
            else:
                for chunk in batches(rows):
                    s.execute_write(lambda tx, c=chunk: tx.run(cypher, rows=c).consume())
                n = len(rows)
            print(f"  {label:<13} {n:>6}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", type=Path, default=Path(__file__).resolve().parent.parent / "data" / "openflights",
                    help="folder berisi airports.dat, airlines.dat, routes.dat, planes.dat")
    ap.add_argument("--database", default=os.getenv("NEO4J_DATABASE", "neo4j"))
    ap.add_argument("--wipe", action="store_true", help="kosongkan database target sebelum impor")
    ap.add_argument("--dry-run", action="store_true", help="hanya hitung, tanpa menulis ke Neo4j")
    args = ap.parse_args()

    data = extract(args.data)
    print(f"Ekstrak dari {args.data}:")
    for key in ("countries", "cities", "airports", "airlines", "aircraft", "routes", "flies"):
        print(f"  {key:<13} {len(data[key]):>6}")
    if args.dry_run:
        return
    print(f"Muat ke database '{args.database}':")
    load(data, args.database, args.wipe)
    print("Selesai.")


if __name__ == "__main__":
    main()
