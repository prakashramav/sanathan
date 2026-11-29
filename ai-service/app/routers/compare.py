from fastapi import APIRouter, Query, HTTPException
from typing import Optional, Dict, Any
from pydantic import BaseModel
from app.services.generator import generator

router = APIRouter(prefix="/ai", tags=["Cross-Scripture Comparison"])


class CompareResponse(BaseModel):
    success: bool
    data: Dict[str, Any]


@router.get("/cross-compare", response_model=CompareResponse)
async def cross_compare_endpoint(
    theme: str = Query(..., min_length=2, description="Philosophical theme, e.g. 'Atman', 'Karma', 'Brahman', 'Dharma'"),
    language: Optional[str] = Query("en", description="Output language code: en, te, hi, sa"),
):
    try:
        result = generator.compare_across_scriptures(theme=theme, language=language or "en")
        return CompareResponse(success=True, data=result)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
