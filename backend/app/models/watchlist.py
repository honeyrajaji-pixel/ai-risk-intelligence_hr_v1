from uuid import UUID, uuid4

from sqlalchemy import JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class Watchlist(Base, TimestampMixin):
    __tablename__ = "watchlists"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(256))
    regions_json: Mapped[list | None] = mapped_column(JSON)
    entities_json: Mapped[list | None] = mapped_column(JSON)
    categories_json: Mapped[list | None] = mapped_column(JSON)
