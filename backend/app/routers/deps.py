from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from ..database import SESSIONS, session_factory
from ..models import User


def make_auth(database_url: str):
    """Build auth dependencies bound to a session factory for this app."""
    factory = session_factory(database_url)

    def get_session():
        with factory() as session:
            yield session

    def bearer(authorization: str | None = Header(default=None)):
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
        return authorization.split(" ", 1)[1].strip()

    def current_user(token: str = Depends(bearer), session: Session = Depends(get_session)):
        user_id = SESSIONS.get(token)
        user = session.get(User, user_id) if user_id else None
        if not user or not user.active:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session")
        return user

    def role(*roles: str):
        def dep(user: User = Depends(current_user)):
            if user.role not in roles:
                raise HTTPException(status.HTTP_403_FORBIDDEN, f"Requires role: {', '.join(roles)}")
            return user

        return dep

    return get_session, bearer, current_user, role
