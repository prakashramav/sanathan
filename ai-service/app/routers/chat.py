from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from app.services.generator import generator

router = APIRouter(prefix="/ai", tags=["Scripture AI Chat"])


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=2, max_length=1000)
    language: Optional[str] = "en"
    conversationHistory: Optional[List[Dict[str, str]]] = None
    conversation_history: Optional[List[Dict[str, str]]] = None


class ChatResponse(BaseModel):
    success: bool
    data: Dict[str, Any]


@router.post("/chat", response_model=ChatResponse)
async def chat_endpoint(req: ChatRequest):
    try:
        history = req.conversationHistory or req.conversation_history
        result = generator.generate_chat_response(
            question=req.message,
            language=req.language or "en",
            conversation_history=history,
        )
        return ChatResponse(success=True, data=result)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
