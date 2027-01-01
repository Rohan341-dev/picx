"""API exception handling — consistent error envelopes for web and mobile."""

from django.core.exceptions import PermissionDenied, ValidationError as DjangoValidationError
from django.http import Http404

from rest_framework import exceptions
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler


def _format_django_validation_error(exc: DjangoValidationError) -> dict:
    if hasattr(exc, "message_dict"):
        return {"code": "validation_error", "details": exc.message_dict}
    messages = exc.messages if hasattr(exc, "messages") else [str(exc)]
    return {"code": "validation_error", "details": {"non_field_errors": messages}}


def api_exception_handler(exc, context):
    """Return a stable error shape: {"error": {"code": ..., "details": ...}}."""
    if isinstance(exc, DjangoValidationError):
        payload = _format_django_validation_error(exc)
        return Response({"error": payload}, status=400)

    if isinstance(exc, Http404):
        return Response(
            {"error": {"code": "not_found", "details": "Resource not found."}},
            status=404,
        )

    if isinstance(exc, PermissionDenied):
        return Response(
            {"error": {"code": "permission_denied", "details": "Not permitted."}},
            status=403,
        )

    response = drf_exception_handler(exc, context)
    if response is None:
        return None

    if isinstance(exc, exceptions.APIException):
        code = getattr(exc, "default_code", "error")
        detail = response.data
        if isinstance(detail, dict) and set(detail.keys()) <= {"detail", "code"}:
            detail = {"non_field_errors": [str(detail.get("detail", ""))]}
        response.data = {"error": {"code": code, "details": detail}}
    return response
