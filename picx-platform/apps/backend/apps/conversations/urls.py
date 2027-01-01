from django.urls import include, path

from .views import ConversationDetailView, ConversationListCreateView

app_name = "conversations"

urlpatterns = [
    path("", ConversationListCreateView.as_view(), name="conversation-list-create"),
    path(
        "<uuid:conversation_id>/",
        ConversationDetailView.as_view(),
        name="conversation-detail",
    ),
    path(
        "<uuid:conversation_id>/messages/",
        include("apps.messages.urls"),
    ),
]
