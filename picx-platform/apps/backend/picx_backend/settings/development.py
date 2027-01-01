"""Development settings — local iteration with native PostgreSQL/Redis."""

from .base import *  # noqa: F403
from .base import DEV_ONLY_SECRET_KEY, ALLOWED_HOSTS, SECRET_KEY  # noqa: F401

DEBUG = True

if SECRET_KEY == DEV_ONLY_SECRET_KEY:
    import warnings

    warnings.warn(
        "DJANGO_SECRET_KEY is not set; using an insecure development-only key.",
        RuntimeWarning,
        stacklevel=2,
    )

ALLOWED_HOSTS = ALLOWED_HOSTS + ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"]

CORS_ALLOWED_ORIGINS = list(
    dict.fromkeys(
        CORS_ALLOWED_ORIGINS  # noqa: F405
        + [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:8081",
        ]
    )
)

EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"

# Keep the browsable API enabled for manual inspection during development.
REST_FRAMEWORK = {  # noqa: F405
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ],
}
