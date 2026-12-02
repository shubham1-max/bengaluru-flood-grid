"""FastAPI application entrypoint with CORS, static mounts, and DB lifecycle."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from backend.app.api.routes import router as api_router
from backend.app.config import Settings, get_settings
from backend.app.db.database import init_db


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    cfg = settings or get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        cfg.upload_dir.mkdir(parents=True, exist_ok=True)
        cfg.gradcam_dir.mkdir(parents=True, exist_ok=True)
        if getattr(application.state, "db_conn", None) is None:
            application.state.db_conn = init_db(cfg.db_path)
        try:
            yield
        finally:
            conn = getattr(application.state, "db_conn", None)
            if conn is not None:
                conn.close()
                application.state.db_conn = None

    application = FastAPI(
        title="Bengaluru Waterlogging GIS API",
        version="1.0.0",
        lifespan=lifespan,
    )
    application.state.settings = cfg
    application.state.db_conn = None

    application.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(api_router)
    application.mount(
        "/uploads",
        StaticFiles(directory=str(cfg.upload_dir), check_dir=False),
        name="uploads",
    )
    application.mount(
        "/gradcam",
        StaticFiles(directory=str(cfg.gradcam_dir), check_dir=False),
        name="gradcam",
    )
    return application


app = create_app()
