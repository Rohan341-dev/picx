from django.conf import settings
from django.db import models


class Profile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    display_name = models.CharField(max_length=80, blank=True, default="")
    bio = models.CharField(max_length=280, blank=True, default="")
    avatar_url = models.URLField(max_length=500, blank=True, default="")
    status_text = models.CharField(max_length=80, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "profiles_profile"

    def __str__(self) -> str:
        return self.display_name or self.user.username
