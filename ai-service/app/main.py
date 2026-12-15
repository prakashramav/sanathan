from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging

from app.config import settings
from app.routers import health, translate, tts
from app.services.vagdhenu_client import vagdhenu_client

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting Sanatana Dharma Translation & Vāgdhenu Chanting service.")
    yield
    await vagdhenu_client.stop_prewarm_worker()
    logger.info("Shutting down Sanatana Dharma Translation & Vāgdhenu Chanting service.")


app = FastAPI(
    title=settings.app_name,
    description="Authentic Multilingual Scripture Translation & Vāgdhenu Sanskrit Chanting Service for SANATANA DHARMA",
    version="1.1.0",
    lifespan=lifespan,
)

# Restrict CORS in production or allow gateway origin
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5000", "http://127.0.0.1:5000", "http://localhost:3000", "http://backend:5000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def verify_internal_service_token(request: Request, call_next):
    if settings.require_service_token and not request.url.path.endswith("/health"):
        token = request.headers.get("X-Service-Token")
        if token != settings.ai_service_key:
            return JSONResponse(
                status_code=403,
                content={"success": False, "detail": "Forbidden: Invalid internal service token."},
            )
    return await call_next(request)


# Include Routers (Translation + Vāgdhenu Chanting + Health)
app.include_router(health.router)
app.include_router(translate.router)
app.include_router(tts.router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=False)
