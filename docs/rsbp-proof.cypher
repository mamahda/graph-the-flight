// Query bukti ketentuan RSBP. Tempel per pernyataan ke Neo4j Browser (database neo4j).
CALL db.labels() YIELD label RETURN count(label) AS jumlahLabel, collect(label) AS label;
MATCH (n:RouteRecord) RETURN labels(n) AS labels LIMIT 3;
MATCH (n:City) RETURN labels(n) AS labels LIMIT 1;
CALL db.relationshipTypes() YIELD relationshipType RETURN count(*) AS jumlahRelasi, collect(relationshipType) AS tipe;
CALL db.propertyKeys() YIELD propertyKey RETURN count(*) AS jumlahProperty, collect(propertyKey) AS property;
MATCH (n) RETURN count(n) AS node;
MATCH ()-[r]->() RETURN count(r) AS relasi;
MATCH (s:DisruptionScenario)-[:AFFECTS]->(a:Airport) RETURN s.scenarioId, s.name, labels(s) AS labels, a.iata, s.lossPct;
CALL gds.graph.list() YIELD graphName, database, nodeCount, relationshipCount RETURN graphName, database, nodeCount, relationshipCount;
CALL gds.betweenness.stream('air') YIELD nodeId, score RETURN gds.util.asNode(nodeId).iata AS bandara, round(score, 1) AS skor ORDER BY skor DESC LIMIT 5;
CALL gds.wcc.stats('air') YIELD componentCount RETURN componentCount;
MATCH (a:Airport {iata: 'SUB'}), (b:Airport {iata: 'BKK'}) CALL gds.shortestPath.dijkstra.stream('air', {sourceNode: a, targetNode: b, relationshipWeightProperty: 'distanceKm'}) YIELD nodeIds, totalCost RETURN [n IN gds.util.asNodes(nodeIds) | n.iata] AS rute, round(totalCost, 1) AS km;
MATCH (a:Airport {iata: 'SUB'}), (b:Airport {iata: 'BKK'}) CALL gds.shortestPath.yens.stream('air', {sourceNode: a, targetNode: b, k: 3, relationshipWeightProperty: 'distanceKm'}) YIELD index, nodeIds, totalCost RETURN index, [n IN gds.util.asNodes(nodeIds) | n.iata] AS rute, round(totalCost, 1) AS km;
