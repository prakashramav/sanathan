from fastapi import APIRouter, Query, HTTPException
from typing import Optional, Dict, Any
from pydantic import BaseModel
from app.services.retriever import retriever

router = APIRouter(prefix="/ai", tags=["Semantic Search"])


class SearchResponse(BaseModel):
    success: bool
    data: Dict[str, Any]


@router.get("/semantic-search", response_model=SearchResponse)
async def semantic_search_endpoint(
    q: str = Query(..., min_length=2, description="Search query concept or verse text"),
    scripture: Optional[str] = Query(None, description="Optional scripture slug filter"),
    limit: Optional[int] = Query(5, ge=1, le=20),
):
    try:
        results = retriever.search_passages(
            query=q,
            limit=limit or 5,
            score_threshold=0.16,
            scripture_slug=scripture,
        )
        return SearchResponse(
            success=True,
            data={
                "query": q,
                "total": len(results),
                "results": results,
            },
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
