from django.conf import settings
from django.db import models


class Contact(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="contacts_owned",
    )
    contact = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="contacts_added_by",
    )
    alias = models.CharField(max_length=80, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "contacts_contact"
        constraints = [
            models.UniqueConstraint(
                fields=["owner", "contact"], name="unique_owner_contact"
            ),
            models.CheckConstraint(
                condition=~models.Q(owner=models.F("contact")),
                name="contact_not_self",
            ),
        ]
        ordering = ["alias", "created_at"]

    def __str__(self) -> str:
        return f"{self.owner} -> {self.contact}"
