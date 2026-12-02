from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging

from app.config import settings
from app.routers import chat, search, compare, health, translate, tts
from app.services.retriever import retriever

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing LlamaIndex + Qdrant Scripture Vector Store...")
    try:
        count = retriever.index_scriptures()
        logger.info(f"Indexed {count} verified scripture passages in Qdrant.")
    except Exception as e:
        logger.warning(f"Initial indexing notice: {e}")
    yield
    logger.info("Shutting down Sanatana Dharma AI service.")


app = FastAPI(
    title=settings.app_name,
    description="Authentic Multilingual Scripture AI Service (LlamaIndex + Qdrant RAG) for SANATANA DHARMA",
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
            raise HTTPException(status_code=403, detail="Forbidden: Invalid internal service token.")
    return await call_next(request)


# Include Routers
app.include_router(health.router)
app.include_router(chat.router)
app.include_router(search.router)
app.include_router(compare.router)
app.include_router(translate.router)
app.include_router(tts.router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=False)
