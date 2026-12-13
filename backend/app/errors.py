from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .config import DATASET


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, details=None):
        self.status, self.code, self.message, self.details = status, code, message, details


def invalid(message: str, details=None) -> ApiError:
    return ApiError(400, "INVALID_PARAM", message, details)


def body(code: str, message: str, details=None) -> dict:
    return {"error": {"code": code, "message": message, "details": details}, "meta": {"dataset": DATASET}}


async def api_error_handler(_: Request, exc: ApiError):
    return JSONResponse(status_code=exc.status, content=body(exc.code, exc.message, exc.details))


async def validation_handler(_: Request, exc: RequestValidationError):
    details = [{"field": ".".join(str(p) for p in e["loc"][1:]), "issue": e["msg"]} for e in exc.errors()]
    first = details[0] if details else {"field": "", "issue": ""}
    return JSONResponse(
        status_code=400,
        content=body("INVALID_PARAM", f"Parameter tidak valid: {first['field']} ({first['issue']})", details),
    )
