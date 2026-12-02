from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response
from typing import Optional

from app.services.tts_service import (
    tts_service,
    VOICE_MAP,
    BROWSER_TTS_LOCALE_MAP,
    UnsupportedVoiceError,
)

router = APIRouter(prefix="/ai", tags=["Neural Speaker TTS"])


@router.get("/tts/voices")
async def list_tts_voices():
    return {
        "success": True,
        "data": {
            "neuralVoices": VOICE_MAP,
            "browserLocales": BROWSER_TTS_LOCALE_MAP,
        },
    }


@router.get("/tts")
async def synthesize_tts_endpoint(
    text: str = Query(..., min_length=1, max_length=2500, description="Sanskrit or translated passage text"),
    lang: str = Query("sa", description="Language code (sa, hi, te, ta, kn, ml, bn, gu, mr, ur, ne, en, etc.)"),
    gender: str = Query("male", description="Voice timbre: 'male' or 'female'"),
    rate: str = Query("1.0", description="Playback speed multiplier (0.75-1.5) or percentage ('+0%')"),
):
    try:
        audio_bytes, voice_used = await tts_service.synthesize_mp3(
            text=text,
            lang=lang,
            gender=gender,
            rate=rate,
        )
        return Response(
            content=audio_bytes,
            media_type="audio/mpeg",
            headers={
                "X-TTS-Voice": voice_used,
                "Cache-Control": "public, max-age=86400",
            },
        )
    except UnsupportedVoiceError as uve:
        raise HTTPException(status_code=422, detail=str(uve))
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Neural speech synthesis error: {e}")
