import time
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import config, db, services
from .errors import ApiError, api_error_handler, validation_handler


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Projection dasar dibuat setelah koneksi pertama berhasil; bila DB belum siap,
    # backend tetap hidup dan mencoba lagi di request berikutnya.
    try:
        db.ensure_base_graph()
    except ApiError:
        pass
    yield
    db.close()


app = FastAPI(title="Graph the Flight API", version="1.0.0", lifespan=lifespan)
app.add_exception_handler(ApiError, api_error_handler)
app.add_exception_handler(RequestValidationError, validation_handler)


@app.middleware("http")
async def process_time(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Process-Time"] = f"{time.perf_counter() - start:.4f}"
    return response


def ok(data: dict | list) -> dict:
    return {"data": data, "meta": {"dataset": config.DATASET}}


AirportId = Annotated[int, Query(ge=0)]


# ---------------------------------------------------------------- operasional
@app.get("/health")
def health():
    try:
        version = db.gds_version()
    except ApiError as exc:
        return JSONResponse(status_code=503, content={
            "status": "down", "neo4j": exc.code != "DB_UNAVAILABLE", "gds": None,
            "error": {"code": exc.code, "message": exc.message},
        })
    return {"status": "ok", "neo4j": True, "gds": version}


@app.get("/stats")
def stats():
    return ok(services.stats())


@app.get("/summary")
def summary():
    return ok(services.summary())


@app.post("/cache/reset")
def cache_reset():
    services.reset_caches()
    return ok({"reset": True})


# ---------------------------------------------------------------- bandara & jaringan
@app.get("/airports")
def airports(q: Annotated[str, Query(min_length=2, max_length=60)]):
    return ok(services.search_airports(q))


@app.get("/airports/{airport_id}")
def airport(airport_id: int):
    return ok(services.airport_detail(airport_id))


@app.get("/network")
def network():
    return ok(services.network())


# ---------------------------------------------------------------- Q1 (rute optimal + alternatif) dan bandara transit
def parse_ids(raw: str | None, field: str) -> list[int]:
    if not raw:
        return []
    try:
        return [int(x) for x in raw.split(",") if x.strip()]
    except ValueError:
        raise ApiError(400, "INVALID_PARAM", f"Parameter tidak valid: {field} harus daftar airportId", {"field": field}) from None


@app.get("/routes")
def routes(
    from_: Annotated[int, Query(alias="from", ge=0)],
    to: AirportId,
    by: Literal["hops", "distance"] = "hops",
    k: Annotated[int, Query(ge=1, le=10)] = 5,
    exclude: str | None = None,
    max_transit: Annotated[int | None, Query(alias="maxTransit", ge=0, le=config.MAX_TRANSIT)] = None,
):
    closed = parse_ids(exclude, "exclude")
    if len(closed) > config.MAX_CLOSED:
        raise ApiError(400, "INVALID_PARAM", f"exclude maksimal {config.MAX_CLOSED} bandara")
    return ok(services.find_routes(from_, to, by, k, closed, max_transit))


@app.get("/transit-hubs")
def transit_hubs(from_: Annotated[int, Query(alias="from", ge=0)], to: AirportId):
    return ok(services.transit_hubs(from_, to))


@app.get("/transit-destinations")
def transit_destinations(from_: Annotated[int, Query(alias="from", ge=0)], transit: AirportId):
    return ok(services.transit_destinations(from_, transit))


# ---------------------------------------------------------------- Q3
@app.get("/critical")
def critical(
    top: Annotated[int, Query(ge=5, le=500)] = 20,
    country: str | None = None,
    refresh: bool = False,
):
    return ok(services.critical(top, country or None, refresh))


# ---------------------------------------------------------------- Q6 (simulasi penutupan)
class SimulateBody(BaseModel):
    closed: list[int] = Field(min_length=1, max_length=config.MAX_CLOSED)
    from_: int | None = Field(default=None, alias="from")
    to: int | None = None
    by: Literal["hops", "distance"] = "hops"


@app.post("/simulate")
def simulate(body: SimulateBody):
    return ok(services.simulate(body.closed, body.from_, body.to, body.by))


# ---------------------------------------------------------------- pendukung Q6: ranking dampak penutupan
@app.get("/impact-ranking")
def impact_ranking(candidates: str | None = None):
    ids = parse_ids(candidates, "candidates")
    if len(ids) > 20:
        raise ApiError(400, "INVALID_PARAM", "candidates maksimal 20 bandara")
    return ok(services.impact_ranking(ids))


# ---------------------------------------------------------------- Q7
@app.get("/single-airline-routes")
def single_airline_routes(
    country: str | None = None,
    airline: int | None = None,
    sort: Literal["jarak", "asal"] = "jarak",
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=200)] = 50,
):
    return ok(services.single_airline_routes(country or None, airline, sort, page, size))


# ---------------------------------------------------------------- Q2, Q4, Q5, Q8, Q10
@app.get("/new-routes")
def new_routes(
    country: str | None = None,
    scope: Literal["all", "domestic", "international"] = "all",
    min_km: Annotated[float, Query(alias="minKm", ge=0, le=5000)] = 300,
    k: Annotated[int, Query(ge=1, le=100)] = 20,
):
    return ok(services.new_routes(country or None, scope, min_km, k))


class PotentialRoutesBody(BaseModel):
    country: str | None = None
    scope: Literal["all", "domestic", "international"] = "all"
    min_km: float = Field(default=300, alias="minKm", ge=0, le=5000)
    k: int = Field(default=20, ge=1, le=100)
    replace: bool = False


@app.get("/potential-routes")
def potential_routes():
    return ok(services.list_potential_routes())


@app.post("/potential-routes", status_code=201)
def save_potential_routes(body: PotentialRoutesBody):
    return ok(services.save_potential_routes(body.country or None, body.scope, body.min_km, body.k, body.replace))


@app.delete("/potential-routes/{from_id}/{to_id}")
def delete_potential_route(from_id: int, to_id: int):
    services.delete_potential_route(from_id, to_id)
    return ok({"deleted": {"from": from_id, "to": to_id}})


@app.delete("/potential-routes")
def clear_potential_routes():
    return ok({"deleted": services.clear_potential_routes()})


@app.get("/hub-dependency")
def hub_dependency():
    return ok(services.hub_dependency())


@app.get("/substitutes")
def substitutes(
    airport: Annotated[int | None, Query(ge=0)] = None,
    scenario: Annotated[str | None, Query(pattern=r"^S-\d{3,}$")] = None,
    max_km: Annotated[float | None, Query(alias="maxKm", gt=0, le=10000)] = None,
    k: Annotated[int, Query(ge=1, le=50)] = 10,
):
    return ok(services.substitutes(airport, scenario, max_km, k))


@app.get("/aircraft-types")
def aircraft_types(
    min_km: Annotated[float, Query(alias="minKm", ge=0, le=10000)] = 1500,
    international: bool = True,
    strategic: bool = False,
    k: Annotated[int, Query(ge=1, le=50)] = 15,
):
    return ok(services.aircraft_types(min_km, international, strategic, k))


@app.get("/hubs")
def hubs():
    return ok(services.list_hubs())


@app.post("/hubs", status_code=201)
def save_hubs():
    return ok(services.save_hubs())


@app.delete("/hubs")
def clear_hubs():
    return ok({"deleted": services.clear_hubs()})


# ---------------------------------------------------------------- skenario
class ScenarioBody(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    severity: Literal["rendah", "sedang", "tinggi"] = "sedang"
    description: str | None = Field(default=None, max_length=500)
    closed: list[int] = Field(min_length=1, max_length=config.MAX_CLOSED)
    from_: int | None = Field(default=None, alias="from")
    to: int | None = None


@app.get("/scenarios")
def scenarios():
    return ok(services.list_scenarios())


@app.post("/scenarios", status_code=201)
def create_scenario(body: ScenarioBody):
    return ok(services.create_scenario(body.name, body.severity, body.description, body.closed, body.from_, body.to))


@app.delete("/scenarios/{scenario_id}")
def delete_scenario(scenario_id: Annotated[str, Field(pattern=r"^S-\d{3,}$")]):
    services.delete_scenario(scenario_id)
    return ok({"deleted": scenario_id})
