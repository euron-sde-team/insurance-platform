import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import session_factory
from .routers.deps import make_auth
from .routers.insurance import register
from .seed import seed

logging.basicConfig(level=logging.INFO, format='{"time": "%(asctime)s", "level": "%(levelname)s", "msg": "%(message)s"}')


def create_app(database_url: str | None = None) -> FastAPI:
    url = database_url or os.environ.get("DATABASE_URL", "sqlite:///./data/insurance.db")
    factory = session_factory(url)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        with factory() as session:
            seed(session)
        logging.info("insurance ready on %s", url)
        yield

    app = FastAPI(title="Insurance Platform", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://localhost:5174"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    get_session, bearer, current_user, role = make_auth(url)
    router = app.router
    # Register the insurance routes onto the app directly.
    from fastapi import APIRouter
    api_router = APIRouter()
    register(api_router, get_session, bearer, current_user, role)
    app.include_router(api_router)
    return app


app = create_app()
