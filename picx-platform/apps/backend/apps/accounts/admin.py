from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class PicxUserAdmin(UserAdmin):
    list_display = ("username", "email", "is_email_verified", "is_staff", "created_at")
    search_fields = ("username", "email")
    ordering = ("-created_at",)
    fieldsets = UserAdmin.fieldsets + (
        ("picX", {"fields": ("phone_number", "is_email_verified")}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("picX", {"fields": ("email",)}),
    )
