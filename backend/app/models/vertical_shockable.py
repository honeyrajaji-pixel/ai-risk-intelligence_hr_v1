from uuid import UUID

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class VerticalUserShockable(Base, TimestampMixin):
    """Join table — which macro variables are user-shockable in which vertical.

    Replaces the simpler `MacroVariable.is_user_shockable` boolean for any
    caller that has a vertical in scope. The boolean stays for back-compat
    so vertical-unaware code paths continue to work.
    """

    __tablename__ = "vertical_user_shockable"

    vertical_id: Mapped[UUID] = mapped_column(
        ForeignKey("domains.id", ondelete="CASCADE"), primary_key=True
    )
    macro_id: Mapped[UUID] = mapped_column(
        ForeignKey("macro_variables.id", ondelete="CASCADE"), primary_key=True
    )
