from django.urls import path

from .views import MessageListCreateView

app_name = "messages"

urlpatterns = [
    path("", MessageListCreateView.as_view(), name="message-list-create"),
]
