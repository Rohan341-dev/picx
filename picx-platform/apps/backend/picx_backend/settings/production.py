"""Production settings — refuses to boot with development defaults."""

from .base import *  # noqa: F403
from .base import DEV_ONLY_SECRET_KEY, SECRET_KEY  # noqa: F401

DEBUG = False

if SECRET_KEY in ("", DEV_ONLY_SECRET_KEY):
    raise RuntimeError(
        "DJANGO_SECRET_KEY must be set to a strong, unique value in production."
    )

if not ALLOWED_HOSTS:  # noqa: F405
    raise RuntimeError("DJANGO_ALLOWED_HOSTS must be set in production.")

CSRF_TRUSTED_ORIGINS = [
    origin
    for origin in ALLOWED_HOSTS  # noqa: F405
    if origin.startswith(("http://", "https://"))
] or [f"https://{host}" for host in ALLOWED_HOSTS]  # noqa: F405

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = env_bool("PICX_SECURE_SSL_REDIRECT", True)  # noqa: F405
SECURE_HSTS_SECONDS = env_int("PICX_HSTS_SECONDS", 31536000)  # noqa: F405
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"

# Storage: S3-compatible object storage when configured, else local filesystem.
if os.environ.get("PICX_S3_BUCKET"):  # noqa: F405
    STORAGES["default"] = {  # noqa: F405
        "BACKEND": "storages.backends.s3boto3.S3Boto3Storage",
        "OPTIONS": {
            "bucket_name": os.environ["PICX_S3_BUCKET"],
            "endpoint_url": os.environ.get("PICX_S3_ENDPOINT_URL") or None,
            "region_name": os.environ.get("PICX_S3_REGION", "us-east-1"),
            "custom_domain": os.environ.get("PICX_S3_CUSTOM_DOMAIN") or None,
            "querystring_auth": True,
            "file_overwrite": False,
        },
    }

LOGGING["root"]["level"] = os.environ.get("PICX_LOG_LEVEL", "INFO").upper()  # noqa: F405
LOGGING["loggers"]["django"]["level"] = os.environ.get(  # noqa: F405
    "PICX_LOG_LEVEL", "INFO"
).upper()
