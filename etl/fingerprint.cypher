// Sidik jari isi database untuk membandingkan hasil ETL dengan dump. Jalankan di dua database lalu diff.
CALL db.labels() YIELD label CALL (label) { MATCH (n) WHERE label IN labels(n) RETURN count(n) AS c } WITH label, c WHERE c > 0 RETURN collect(label + '=' + c) AS labels;
CALL db.relationshipTypes() YIELD relationshipType AS t CALL (t) { MATCH ()-[r]->() WHERE type(r) = t RETURN count(r) AS c } WITH t, c WHERE c > 0 RETURN collect(t + '=' + c) AS rels;
MATCH (a:Airport)-[:LOCATED_IN]->(c:City)-[:IN_COUNTRY]->(co:Country) WITH a, c, co ORDER BY a.airportId RETURN count(*) AS n, sum(a.airportId) AS ids, sum(c.cityId * a.airportId) AS cityMap, sum(co.countryId * a.airportId) AS countryMap, sum(size(a.name) + size(a.iata) + size(a.icao) + size(a.timezone)) AS strlen, round(sum(a.lat + a.lon), 4) AS coords, sum(a.altitude) AS alt;
MATCH (s:Airport)-[f:FLIES_TO]->(t:Airport) RETURN count(f) AS n, round(sum(f.distanceKm), 1) AS km, sum(f.airlineCount) AS ac, sum(s.airportId * 7 + t.airportId) AS pairs, sum(f.airlineCount * s.airportId) AS acMap;
MATCH (r:RouteRecord) OPTIONAL MATCH (al:Airline)-[:LISTS_ROUTE]->(r) RETURN count(r) AS n, sum(r.routeId) AS ids, sum(CASE WHEN r.codeshare THEN r.routeId ELSE 0 END) AS cs, sum(CASE WHEN r:DomesticRoute THEN r.routeId ELSE 0 END) AS dom, sum(coalesce(al.airlineId, 0) * r.routeId) AS alMap;
MATCH (r:RouteRecord)-[:USES]->(t:AircraftType) RETURN count(*) AS uses, sum(r.routeId * size(t.code)) AS useMap;
MATCH (al:Airline) RETURN count(al) AS n, sum(al.airlineId) AS ids, sum(size(al.name) + size(al.iata) + size(al.icao)) AS strlen, sum(CASE WHEN al.active THEN 1 ELSE 0 END) AS active;
MATCH (t:AircraftType) RETURN collect(t.code + ':' + t.name) AS types;
MATCH (c:City) RETURN sum(c.cityId * size(c.name)) AS cityNames;
