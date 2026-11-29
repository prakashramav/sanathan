from fastapi import APIRouter, Query, HTTPException
from typing import Optional, Dict, Any
from pydantic import BaseModel
from app.services.generator import generator

router = APIRouter(prefix="/ai", tags=["Verse Explanation"])

class ExplainResponse(BaseModel):
    success: bool
    data: Dict[str, Any]

@router.get("/explain-verse", response_model=ExplainResponse)
async def explain_verse_endpoint(
    ref: str = Query(..., description="Verse reference e.g., 'BG 2.47' or 'Isha Up. 1'"),
    language: Optional[str] = Query("en", description="Language code: en, te, hi, sa")
):
    try:
        result = generator.explain_verse(reference=ref, language=language)
        if not result.get("found"):
            raise HTTPException(status_code=404, detail=result.get("error"))
        return ExplainResponse(success=True, data=result)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
