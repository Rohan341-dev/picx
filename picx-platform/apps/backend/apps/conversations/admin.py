from django.contrib import admin

from .models import Conversation, ConversationParticipant


class ParticipantInline(admin.TabularInline):
    model = ConversationParticipant
    extra = 0


@admin.register(Conversation)
class ConversationAdmin(admin.ModelAdmin):
    list_display = ("id", "conversation_type", "created_at", "last_message_at")
    list_filter = ("conversation_type",)
    inlines = [ParticipantInline]
