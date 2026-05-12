from uuid import UUID, uuid4

from sqlalchemy import Boolean, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


class Domain(Base, TimestampMixin):
    __tablename__ = "domains"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(128))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    config_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    is_vertical: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    default_t1_codes_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=100, nullable=False)

    variables = relationship("DomainMicroVariable", back_populates="domain", lazy="selectin")


class DomainMicroVariable(Base, TimestampMixin):
    __tablename__ = "domain_micro_variables"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    domain_id: Mapped[UUID] = mapped_column(ForeignKey("domains.id"), index=True)
    slug: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(128))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_seed: Mapped[bool] = mapped_column(Boolean, default=True)
    # Phase F — slug of the retail KPI this micro composes (FK-by-string to
    # retail_kpis.slug). NULL = standalone / behavioural KRI with no parent.
    composes_kpi_slug: Mapped[str | None] = mapped_column(
        String(64), nullable=True, index=True
    )

    domain = relationship("Domain", back_populates="variables")
