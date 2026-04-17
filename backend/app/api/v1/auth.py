"""Authentication endpoints: register, login, profile."""

from pydantic import BaseModel, EmailStr
from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.auth import (
    hash_password,
    verify_password,
    create_access_token,
    require_auth,
    require_admin,
    get_current_user,
)
from app.models.user import User, UserRole
from app.models.audit_log import AuditLog

router = APIRouter()


# --- Schemas ---

class RegisterRequest(BaseModel):
    email: str
    password: str
    full_name: str
    role: UserRole = UserRole.VIEWER


class LoginRequest(BaseModel):
    email: str
    password: str


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    is_active: bool


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# --- Endpoints ---

@router.post("/register", response_model=TokenResponse)
async def register(
    body: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    """Register a new user. First user becomes admin. After that, only admins can create users."""
    # Check if any users exist
    count_result = await db.execute(select(User.id).limit(1))
    first_user = count_result.scalar_one_or_none() is None

    if not first_user and (current_user is None or current_user.role != UserRole.ADMIN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admins can register new users",
        )

    # Check duplicate email
    existing = await db.execute(select(User).where(User.email == body.email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")

    role = UserRole.ADMIN if first_user else body.role

    user = User(
        email=body.email,
        hashed_password=hash_password(body.password),
        full_name=body.full_name,
        role=role,
        is_active=True,
    )
    db.add(user)

    # Audit log
    audit = AuditLog(
        user_id=user.id,
        user_email=user.email,
        action="user_registered",
        resource_type="user",
        resource_id=str(user.id),
        details={"role": role.value, "first_user": first_user},
        ip_address=request.client.host if request.client else None,
    )
    db.add(audit)
    await db.commit()
    await db.refresh(user)

    token = create_access_token(str(user.id), user.email, user.role.value)
    return TokenResponse(
        access_token=token,
        user=UserResponse(
            id=str(user.id), email=user.email, full_name=user.full_name,
            role=user.role.value, is_active=user.is_active,
        ),
    )


@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    """Authenticate and get JWT token."""
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()

    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

    # Audit log
    audit = AuditLog(
        user_id=user.id,
        user_email=user.email,
        action="user_login",
        resource_type="user",
        resource_id=str(user.id),
        ip_address=request.client.host if request.client else None,
    )
    db.add(audit)
    await db.commit()

    token = create_access_token(str(user.id), user.email, user.role.value)
    return TokenResponse(
        access_token=token,
        user=UserResponse(
            id=str(user.id), email=user.email, full_name=user.full_name,
            role=user.role.value, is_active=user.is_active,
        ),
    )


@router.get("/me", response_model=UserResponse)
async def get_profile(user: User = Depends(require_auth)):
    """Get current user profile."""
    return UserResponse(
        id=str(user.id), email=user.email, full_name=user.full_name,
        role=user.role.value, is_active=user.is_active,
    )


@router.get("/users")
async def list_users(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """List all users (admin only)."""
    result = await db.execute(select(User).order_by(User.created_at))
    users = result.scalars().all()
    return [
        UserResponse(
            id=str(u.id), email=u.email, full_name=u.full_name,
            role=u.role.value, is_active=u.is_active,
        )
        for u in users
    ]
