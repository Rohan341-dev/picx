from django.urls import path

from .views import (
    DeviceListCreateView,
    OneTimePreKeyView,
    SignedPreKeyView,
)

app_name = "devices"

urlpatterns = [
    path("", DeviceListCreateView.as_view(), name="device-list-create"),
    path(
        "<uuid:device_pk>/signed-prekey/",
        SignedPreKeyView.as_view(),
        name="signed-prekey",
    ),
    path(
        "<uuid:device_pk>/prekeys/",
        OneTimePreKeyView.as_view(),
        name="one-time-prekeys",
    ),
]
