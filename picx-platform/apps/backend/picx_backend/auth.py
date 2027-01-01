"""Authentication with account-status enforcement.

Suspended accounts can never authenticate (REST or WebSocket);
restricted accounts can log in but are blocked from privileged writes
by view-level checks.
"""

from django.contrib.auth import get_user_model

from rest_framework.authentication import TokenAuthentication as DRFTokenAuthentication
from rest_framework.exceptions import AuthenticationFailed

User = get_user_model()


class TokenAuthentication(DRFTokenAuthentication):
    def authenticate_credentials(self, key):
        user, token = super().authenticate_credentials(key)
        if user.status == User.Status.SUSPENDED:
            raise AuthenticationFailed("This account has been suspended.")
        return (user, token)
