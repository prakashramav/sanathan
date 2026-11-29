from fastapi import APIRouter
from pydantic import BaseModel
from app.services.retriever import retriever

router = APIRouter(prefix="/ai", tags=["System Health & Indexing"])

class HealthResponse(BaseModel):
    status: str
    service: str
    vector_store: str

@router.get("/health", response_model=HealthResponse)
async def health_check():
    return HealthResponse(
        status="healthy",
        service="Sanatana Dharma AI Service (LlamaIndex & Qdrant)",
        vector_store="Qdrant Connected"
    )

@router.post("/reindex")
async def trigger_reindex():
    count = retriever.index_scriptures()
    return {"success": True, "indexedPassages": count}
