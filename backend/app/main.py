import logging
import sys
import asyncio
from contextlib import asynccontextmanager

logging.basicConfig(level=logging.INFO, format='%(levelname)s %(name)s: %(message)s')

# On Windows, asyncio defaults to SelectorEventLoop which does NOT support
# create_subprocess_exec (raises NotImplementedError). Force ProactorEventLoop.
if sys.platform == 'win32':
    asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())

from fastapi.responses import JSONResponse
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import compile, compile_chip, compile_rom, flash, intellisense, libraries, micropython_libs
from app.core.config import settings
from app.core.hooks import run_lifespan_startup
from app.core.hooks import health_detail, health_probe

logger = logging.getLogger(__name__)


def _asyncio_exception_handler(loop: asyncio.AbstractEventLoop, context: dict) -> None:
    """Prevent unhandled asyncio task exceptions from killing the uvicorn process.

    Normally uvicorn re-raises unhandled task exceptions at the event-loop level,
    which can crash the whole process. The main culprit is a race condition in
    websockets <12.0 (legacy/protocol.py AssertionError during keepalive ping).
    Upgrading websockets>=12.0 is the primary fix; this handler is a safety net.
    """
    exc = context.get("exception")
    msg = context.get("message", "")
    if exc is not None:
        logger.error("Unhandled asyncio task exception (swallowed): %s — %r", msg, exc)
    else:
        # No exception object — let default handler deal with it
        loop.default_exception_handler(context)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    asyncio.get_event_loop().set_exception_handler(_asyncio_exception_handler)
    # Each module that needs async startup (DB schema creation, legacy column
    # migrations, cache warmers, …) registers a hook with
    # register_lifespan_startup() at import time. The OSS auth/DB stack
    # registers the create_all + ALTER TABLE migration block above; the
    # private overlay's register_pro() can add more. Running zero hooks is
    # the expected behavior of a stateless OSS image.
    await run_lifespan_startup()
    yield


app = FastAPI(
    title="YYStudio Velxio Compiler API",
    description="Compilation and library management API for YYStudio ESP32-C3 boards (simulation runs in-browser via ESP-EMU)",
    version="1.0.0-yystudio",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)

# CORS — local Vite dev, the prod web origin, AND the Velxio Desktop
# Tauri origins. The desktop bundle runs from a non-http scheme so
# every fetch to velxio.dev is cross-origin and the browser blocks
# preflight unless we explicitly allow the Tauri scheme(s).
#
# Tauri origin per OS:
#   - macOS / Linux: `tauri://localhost`
#   - Windows:       `http://tauri.localhost`
#   - older Tauri:   `https://tauri.localhost`
# All three are listed so the desktop bundle works regardless of
# host OS or Tauri version.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175",
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
        settings.FRONTEND_URL,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include compiler & IDE support routers (QEMU simulation & IoT gateway removed:
# ESP32-C3 simulation runs exclusively in the browser via ESP-EMU WASM).
app.include_router(compile.router, prefix="/api/compile", tags=["compilation"])
app.include_router(compile_chip.router, prefix="/api/compile-chip", tags=["custom-chips"])
app.include_router(compile_rom.router, prefix="/api/compile-rom", tags=["custom-chips"])
app.include_router(libraries.router, prefix="/api/libraries", tags=["libraries"])
app.include_router(
    micropython_libs.router, prefix="/api/micropython-libs", tags=["micropython-libraries"]
)
app.include_router(intellisense.router, prefix="/api/intellisense", tags=["intellisense"])
app.include_router(flash.router, prefix="/api/flash", tags=["flash"])

from app.api.routes import news
app.include_router(news.router, prefix="/api/news", tags=["news"])

# Optional pro extension. The `app.pro` package only exists in private builds
# (overlaid at Docker build time by an external repo) — its absence in the
# open-source image is expected and silently ignored. Anyone with private
# extensions can drop a package at `backend/app/pro/` exposing
# `register_pro(app)` and have it auto-loaded here without further edits.
try:
    from app.pro import register_pro  # type: ignore[import-not-found]
    register_pro(app)
except ImportError:
    pass

# Optional QEMU board lane. Same extension pattern as `app.pro` above, but a
# separate package on purpose: the emulators for the paid board families
# (Raspberry Pi Linux, STM32) ship to velxio.dev AND to Velxio Desktop, while
# `app.pro` (billing, licence admin, agent) ships only to velxio.dev and is
# deliberately stripped from the desktop sidecar. Keeping them apart is what
# lets the desktop have the boards without the server-only machinery.
#
# `app.pro_boards` must import nothing outside the desktop sidecar's
# requirements: a missing third-party dependency raises ModuleNotFoundError,
# which is an ImportError, and would silently disable the boards here.
try:
    from app.pro_boards import register_pro_boards  # type: ignore[import-not-found]
    register_pro_boards(app)
except ImportError:
    pass

@app.get("/")
def root():
    return {
        "message": "YYStudio Velxio Compiler API (ESP-EMU in-browser simulation)",
        "version": "1.0.0-yystudio",
        "docs": "/api/docs",
    }


@app.get("/health")
def health_check():
    # The overlay may register a readiness probe (a library set seeded at
    # boot, say). It returns the PUBLIC payload and the status it wants; 503
    # keeps the compose healthcheck and the deploy gate red until the
    # deployment can actually serve. OSS: the one-word answer, as always.
    probe = health_probe()
    if probe is None:
        return {"status": "healthy"}
    # Copy: a probe may hand back a shared or cached dict, and popping the
    # status off it would report 200 from the second request on.
    payload = {k: v for k, v in probe.items() if k != "http_status"}
    status = int(probe.get("http_status") or 200)
    return JSONResponse(status_code=status, content=payload)


@app.get("/health/libcache")
def health_libcache():
    """Operator detail for the overlay's library set: missing keys, gauges,
    seed timings. Served by uvicorn only; the internal nginx does not proxy
    this path, so from outside it falls through to the SPA. OSS: no overlay,
    nothing to detail."""
    detail = health_detail()
    return detail if detail is not None else {"status": "healthy", "overlay": "oss"}

