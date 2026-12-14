// Graph uji kecil dengan hasil yang sudah diketahui (database rsbptest, bukan neo4j).
MATCH (n) DETACH DELETE n;
CREATE (co:Country {countryId: 1, name: 'Testland'})
CREATE (ct:City {cityId: 1, name: 'Kota Uji'})-[:IN_COUNTRY]->(co)
WITH ct
UNWIND [
  {id: 1, code: 'AAA', name: 'Alpha', lat: 0.0, lon: 100.0},
  {id: 2, code: 'XXX', name: 'Xray', lat: 1.0, lon: 101.0},
  {id: 3, code: 'BBB', name: 'Bravo', lat: 0.0, lon: 102.0},
  {id: 4, code: 'YYY', name: 'Yankee', lat: -1.0, lon: 101.0},
  {id: 5, code: 'CCC', name: 'Charlie', lat: 5.0, lon: 100.0},
  {id: 6, code: 'DDD', name: 'Delta', lat: 5.0, lon: 101.0},
  {id: 7, code: 'EEE', name: 'Echo', lat: 5.0, lon: 102.0},
  {id: 8, code: 'HHH', name: 'Hub', lat: 10.0, lon: 101.0},
  {id: 9, code: 'LA1', name: 'Leaf 1', lat: 11.0, lon: 101.0},
  {id: 10, code: 'LA2', name: 'Leaf 2', lat: 9.0, lon: 101.0},
  {id: 11, code: 'LA3', name: 'Leaf 3', lat: 10.0, lon: 100.0},
  {id: 12, code: 'LA4', name: 'Leaf 4', lat: 10.0, lon: 102.0}
] AS a
CREATE (n:Airport {airportId: a.id, iata: a.code, icao: 'T' + a.code, name: a.name, lat: a.lat, lon: a.lon, altitude: 0, timezone: 'Asia/Jakarta'})-[:LOCATED_IN]->(ct);
UNWIND [
  [1, 2, 100.0], [2, 3, 100.0], [1, 4, 150.0], [4, 3, 150.0],
  [5, 6, 50.0], [6, 5, 50.0], [6, 7, 80.0],
  [8, 9, 60.0], [9, 8, 60.0], [8, 10, 60.0], [10, 8, 60.0],
  [8, 11, 60.0], [11, 8, 60.0], [8, 12, 60.0], [12, 8, 60.0]
] AS e
MATCH (s:Airport {airportId: e[0]}), (t:Airport {airportId: e[1]})
CREATE (s)-[:FLIES_TO {distanceKm: e[2], airlineCount: 1}]->(t);
CREATE (al:Airline {airlineId: 900, name: 'Uji Air', iata: 'UJ', icao: 'UJA', active: true})
WITH al
MATCH (s:Airport)-[:FLIES_TO]->(t:Airport)
CREATE (al)-[:LISTS_ROUTE]->(r:RouteRecord {routeId: s.airportId * 100 + t.airportId, codeshare: false, stops: 0})
CREATE (r)-[:DEPARTS_FROM]->(s)
CREATE (r)-[:ARRIVES_AT]->(t);
// Untuk Q4 (hierarki Country -> Region) dan Q8 (RouteRecord -USES-> AircraftType).
MATCH (co:Country {countryId: 1})
CREATE (co)-[:IN_REGION]->(:Region {regionId: 1, name: 'Kawasan Uji'});
MATCH (r:RouteRecord) SET r:DomesticRoute;
CREATE (:AircraftType {code: '320', name: 'Airbus A320'}), (:AircraftType {code: '738', name: 'Boeing 737-800'});
MATCH (r:RouteRecord), (t:AircraftType {code: '320'})
CREATE (r)-[:USES]->(t);
MATCH (r:RouteRecord)-[:DEPARTS_FROM]->(:Airport {airportId: 8}), (t:AircraftType {code: '738'})
CREATE (r)-[:USES]->(t);
