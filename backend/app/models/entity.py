import enum
from uuid import UUID, uuid4

from sqlalchemy import Enum, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class EntityType(str, enum.Enum):
    COMPANY = "company"
    REGULATION = "regulation"
    REGION = "region"
    INDUSTRY = "industry"
    PERSON = "person"


class Entity(Base, TimestampMixin):
    __tablename__ = "entities"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(256), index=True)
    entity_type: Mapped[EntityType] = mapped_column(Enum(EntityType))
    aliases_json: Mapped[list | None] = mapped_column(JSON)
    metadata_json: Mapped[dict | None] = mapped_column(JSON)
