from django.contrib import admin
from django.urls import include, path

from apps.devices.views import PreKeyBundleView
from picx_backend.health import HealthCheck

api_v1_patterns = [
    path("health/", HealthCheck.as_view(), name="health"),
    path("auth/", include("apps.authentication.urls")),
    path("conversations/", include("apps.conversations.urls")),
    path("devices/", include("apps.devices.urls")),
    path(
        "users/<str:username>/prekey-bundle/",
        PreKeyBundleView.as_view(),
        name="prekey-bundle",
    ),
    path("", include("apps.friends.urls")),
    path("admin/", include("apps.adminpanel.urls")),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/<str:version>/", include((api_v1_patterns, "api"))),
]

admin.site.site_header = "picX administration"
admin.site.site_title = "picX admin"
admin.site.index_title = "picX platform"
