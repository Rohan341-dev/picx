from django.contrib import admin

from .models import GroupMembership, GroupProfile


@admin.register(GroupProfile)
class GroupProfileAdmin(admin.ModelAdmin):
    list_display = ("name", "conversation", "created_at")
    search_fields = ("name",)


@admin.register(GroupMembership)
class GroupMembershipAdmin(admin.ModelAdmin):
    list_display = ("conversation", "user", "role", "joined_at")
    list_filter = ("role",)
