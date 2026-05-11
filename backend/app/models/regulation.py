from uuid import UUID, uuid4

from sqlalchemy import Boolean, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class Regulation(Base, TimestampMixin):
    __tablename__ = "regulations"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(256))
    jurisdiction: Mapped[str] = mapped_column(String(64))
    # Issuing authority — PA (Prudential Authority), FSCA, SARB, IFRS
    # Foundation, Basel Committee, etc. Adds a demarcation auditors expect.
    authority: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Human-facing version tag (e.g. "2020", "v2.1", "as-amended-2024").
    version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    applicable_categories: Mapped[list] = mapped_column(JSON)
    applicable_subcategories: Mapped[list | None] = mapped_column(JSON, nullable=True)
    key_requirements: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Keyword regexes the framework matcher scans risk summaries against,
    # in addition to category/subcategory matching.
    keyword_patterns: Mapped[list | None] = mapped_column(JSON, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
