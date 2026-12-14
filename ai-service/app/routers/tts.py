import asyncio
from typing import List

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.services.tts_service import (
    UnsupportedVoiceError,
    VagdhenuUnavailableError,
    tts_service,
)
from app.services.vagdhenu_client import _PreemptedRemoteError, vagdhenu_client

router = APIRouter(prefix="/ai", tags=["Vāgdhenu Sanskrit Chanting"])


class PrewarmItem(BaseModel):
    text: str = Field(..., min_length=1, max_length=2500)


class PrewarmRequest(BaseModel):
    items: List[PrewarmItem] = Field(default_factory=list, max_length=30)
    lang: str = Field("sa")
    replace: bool = Field(True)


@router.post("/tts/prewarm")
async def prewarm_tts_endpoint(payload: PrewarmRequest):
    if (payload.lang or "sa").strip().lower() != "sa":
        return {"success": True, "data": {"alreadyCached": 0, "queued": 0, "total": 0}}
    stats = await vagdhenu_client.enqueue_prewarm([item.text for item in payload.items], replace=payload.replace)
    return {"success": True, "data": stats}


@router.get("/tts/voices")
async def list_tts_voices():
    return {
        "success": True,
        "data": {
            "supportedLanguages": ["sa"],
            "vagdhenu": {
                "voice": "vagdhenu-chant",
                "configured": vagdhenu_client.is_remote_configured(),
                "cachedChants": vagdhenu_client.cached_count(),
                "mode": "remote+cache" if vagdhenu_client.is_remote_configured() else "cache-only",
            },
        },
    }


@router.get("/tts")
async def synthesize_tts_endpoint(
    request: Request,
    text: str = Query(..., min_length=1, max_length=2500, description="Sanskrit shloka text for Vāgdhenu chanting"),
    lang: str = Query("sa", description="Language code (only 'sa' Sanskrit chanting is supported)"),
    priority: str = Query("high", description="Request priority ('high' for user click, 'low' for background warm)"),
    gender: str = Query("male", description="Retained for backward query compatibility"),
    rate: str = Query("1.0", description="Retained for backward query compatibility"),
):
    del gender, rate  # Vāgdhenu recites strictly in authentic Sanskrit meter
    is_high = (priority or "high").strip().lower() != "low"
    try:
        synth_task = asyncio.create_task(
            tts_service.synthesize_sanskrit(
                text=text,
                lang=lang,
                priority=is_high,
            )
        )
        # Cancel downstream Vāgdhenu synthesis immediately if caller aborts or disconnects
        while not synth_task.done():
            if await request.is_disconnected():
                synth_task.cancel()
                break
            done, _ = await asyncio.wait({synth_task}, timeout=0.15)
            if done:
                break

        audio_bytes, media_type, voice_used, engine = await synth_task
        return Response(
            content=audio_bytes,
            media_type=media_type,
            headers={
                "X-TTS-Voice": voice_used,
                "X-TTS-Engine": engine,
                "Cache-Control": "public, max-age=86400",
            },
        )
    except asyncio.CancelledError:
        raise HTTPException(status_code=499, detail="Client closed request.")
    except _PreemptedRemoteError as pre:
        raise HTTPException(status_code=409, detail=str(pre))
    except UnsupportedVoiceError as uve:
        raise HTTPException(status_code=422, detail=str(uve))
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except VagdhenuUnavailableError as vue:
        raise HTTPException(status_code=503, detail=str(vue))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Vāgdhenu chanting synthesis error: {e}")
