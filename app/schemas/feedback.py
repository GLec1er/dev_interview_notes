"""Schemas for feedback requests and responses."""

from enum import Enum

from pydantic import BaseModel


class FeedbackType(str, Enum):
    SUGGESTION = "suggestion"
    BUG = "bug"
    CONTENT = "content"
    GENERAL = "general"


class FeedbackResponse(BaseModel):
    """Schema for feedback response."""

    id: int | None = None
    message: str = "Feedback accepted"


SUBJECT_MAX_LENGTH = 200
MESSAGE_MAX_LENGTH = 5000
PAGE_MAX_LENGTH = 300
