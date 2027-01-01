from django.contrib import admin

from .models import Contact


@admin.register(Contact)
class ContactAdmin(admin.ModelAdmin):
    list_display = ("owner", "contact", "alias", "created_at")
    search_fields = ("owner__username", "contact__username")
