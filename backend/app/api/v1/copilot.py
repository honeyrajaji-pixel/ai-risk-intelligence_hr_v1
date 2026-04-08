"""AI Risk Copilot API — RAG-powered streaming chat."""

import json
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sse_starlette.sse import EventSourceResponse

from app.core.database import get_db, SyncSessionLocal
from app.models.conversation import CopilotConversation

router = APIRouter()


class ChatRequest(BaseModel):
    message: str
    conversation_id: UUID | None = None


@router.post("/chat")
async def chat(request: ChatRequest):
    """Send a message and receive a streaming SSE response."""
    from app.services.copilot_service import generate_copilot_response

    db = SyncSessionLocal()

    async def event_generator():
        try:
            full_response = ""
            async for chunk in generate_copilot_response(request.message, db):
                full_response += chunk
                yield {"data": json.dumps({"content": chunk})}

            yield {"data": json.dumps({"done": True, "full_response": full_response})}
        except Exception as e:
            yield {"data": json.dumps({"error": str(e)})}
        finally:
            db.close()

    return EventSourceResponse(event_generator())


@router.get("/conversations")
async def list_conversations(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(CopilotConversation).order_by(CopilotConversation.created_at.desc())
    )
    return result.scalars().all()


@router.get("/conversations/{conversation_id}")
async def get_conversation(conversation_id: UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(CopilotConversation).where(CopilotConversation.id == conversation_id)
    )
    conv = result.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv
