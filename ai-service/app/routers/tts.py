from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response, StreamingResponse

from app.services.tts_service import (
    tts_service,
    VOICE_MAP,
    BROWSER_TTS_LOCALE_MAP,
    UnsupportedVoiceError,
)
from app.services.vagdhenu_client import vagdhenu_client

router = APIRouter(prefix="/ai", tags=["Neural Speaker TTS"])


@router.get("/tts/voices")
async def list_tts_voices():
    return {
        "success": True,
        "data": {
            "neuralVoices": VOICE_MAP,
            "browserLocales": BROWSER_TTS_LOCALE_MAP,
            "vagdhenu": {
                "configured": vagdhenu_client.is_remote_configured(),
                "cachedChants": vagdhenu_client.cached_count(),
                "mode": "remote+cache" if vagdhenu_client.is_remote_configured() else "cache+fallback",
            },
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
        first_chunk, remainder, voice_used, media_type, engine = await tts_service.synthesize_with_fallback(
            text=text,
            lang=lang,
            gender=gender,
            rate=rate,
        )
        cache_control = (
            "no-store"
            if (lang or "sa").strip().lower() == "sa"
            and vagdhenu_client.is_remote_configured()
            and engine != "vagdhenu"
            else "public, max-age=86400"
        )
        headers = {
            "X-TTS-Voice": voice_used,
            "X-TTS-Engine": engine,
            "Cache-Control": cache_control,
        }
        if remainder is None:
            return Response(
                content=first_chunk,
                media_type=media_type,
                headers=headers,
            )

        async def audio_stream():
            yield first_chunk
            async for chunk in remainder:
                yield chunk

        return StreamingResponse(
            audio_stream(),
            media_type=media_type,
            headers=headers,
        )
    except UnsupportedVoiceError as uve:
        raise HTTPException(status_code=422, detail=str(uve))
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Neural speech synthesis error: {e}")
