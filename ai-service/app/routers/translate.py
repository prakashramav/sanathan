from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List

from app.services.translator import translator, list_supported_languages, TranslationServiceBusyError

router = APIRouter(prefix="/ai", tags=["Multilingual AI Translation"])


class TranslatePassageRequest(BaseModel):
    passageId: Optional[str] = Field(None, description="MongoDB ObjectId of the passage")
    reference: Optional[str] = Field(None, description="Display reference such as 'BG 2.47'")
    displayReference: Optional[str] = None
    targetLanguage: str = Field(..., min_length=2, max_length=32, description="Target Indian language code or name")
    sanskritText: Optional[str] = None
    sourceText: Optional[str] = None
    sourceLanguage: Optional[str] = None
    forceAi: bool = Field(False, description="Generate AI everyday meaning and explanation even if a curated translation exists")
    tier: Optional[str] = Field("free", description="Caller subscription tier: 'free' or 'pro'")


class TranslateBatchItem(BaseModel):
    passageId: Optional[str] = None
    reference: Optional[str] = None
    displayReference: Optional[str] = None
    sanskritText: Optional[str] = None
    sourceText: Optional[str] = None
    sourceLanguage: Optional[str] = None


class TranslateBatchRequest(BaseModel):
    targetLanguage: str = Field(..., min_length=2, max_length=32, description="Target Indian language code or name")
    items: List[TranslateBatchItem] = Field(..., min_length=1, max_length=50)
    forceAi: bool = Field(True, description="Generate AI everyday meaning and explanation in bulk")
    mode: Optional[str] = Field("verse", description="Translation mode: 'verse' or 'summary'")
    tier: Optional[str] = Field("free", description="Caller subscription tier: 'free' or 'pro'")


@router.get("/languages")
async def get_supported_languages():
    return {
        "success": True,
        "data": list_supported_languages(),
    }


@router.post("/translate-passage")
def translate_passage_endpoint(req: TranslatePassageRequest) -> Dict[str, Any]:
    try:
        result = translator.translate_passage(
            target_language=req.targetLanguage,
            passage_id=req.passageId,
            reference=req.reference,
            sanskrit_text=req.sanskritText,
            source_text=req.sourceText,
            source_language=req.sourceLanguage,
            display_reference=req.displayReference,
            force_ai=req.forceAi,
            tier=req.tier or "free",
        )
        return {"success": True, "data": result}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except TranslationServiceBusyError as busy:
        raise HTTPException(status_code=503, detail=str(busy))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI translation failed: {e}")


@router.post("/translate-batch")
def translate_batch_endpoint(req: TranslateBatchRequest) -> Dict[str, Any]:
    try:
        results = translator.translate_batch(
            items=[item.model_dump() for item in req.items],
            target_language=req.targetLanguage,
            force_ai=req.forceAi,
            mode=req.mode or "verse",
            tier=req.tier or "free",
        )
        return {"success": True, "data": results}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except TranslationServiceBusyError as busy:
        raise HTTPException(status_code=503, detail=str(busy))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI batch translation failed: {e}")
