import os

NEO4J_URI = os.getenv("NEO4J_URI", "neo4j://localhost:7687")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD", "")
NEO4J_DATABASE = os.getenv("NEO4J_DATABASE", "neo4j")
QUERY_TIMEOUT_S = float(os.getenv("QUERY_TIMEOUT_S", "15"))

DATASET = "OpenFlights 2014-06 (historis)"
BASE_GRAPH = "air"
MAX_HOPS = 6          # batas pencarian F1
MAX_ALT_HOPS = 4      # batas jalur alternatif F2
MAX_CLOSED = 5
MAX_TRANSIT = 3       # batas pilihan transit di halaman Rute
MAX_ROUTES = 5000     # batas jumlah rute yang dikirim sekaligus
