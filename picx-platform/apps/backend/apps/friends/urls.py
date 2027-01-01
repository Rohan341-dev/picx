from django.urls import path

from .views import (
    BlockListCreateView,
    FriendListView,
    FriendRequestActionView,
    FriendRequestCreateView,
    ReceivedFriendRequestsView,
    RemoveFriendView,
    ReportCreateView,
    SentFriendRequestsView,
    UnblockView,
    UserSearchView,
)

app_name = "friends"

urlpatterns = [
    path("users/search/", UserSearchView.as_view(), name="user-search"),
    path("friends/requests/", FriendRequestCreateView.as_view(), name="request-create"),
    path(
        "friends/requests/received/",
        ReceivedFriendRequestsView.as_view(),
        name="requests-received",
    ),
    path(
        "friends/requests/sent/",
        SentFriendRequestsView.as_view(),
        name="requests-sent",
    ),
    path(
        "friends/requests/<uuid:request_id>/accept/",
        FriendRequestActionView.as_view(action="accept"),
        name="request-accept",
    ),
    path(
        "friends/requests/<uuid:request_id>/reject/",
        FriendRequestActionView.as_view(action="reject"),
        name="request-reject",
    ),
    path(
        "friends/requests/<uuid:request_id>/",
        FriendRequestActionView.as_view(),
        name="request-cancel",
    ),
    path("friends/", FriendListView.as_view(), name="friend-list"),
    path(
        "friends/<uuid:user_id>/",
        RemoveFriendView.as_view(),
        name="friend-remove",
    ),
    path("blocks/", BlockListCreateView.as_view(), name="block-list-create"),
    path("blocks/<uuid:user_id>/", UnblockView.as_view(), name="block-remove"),
    path("reports/", ReportCreateView.as_view(), name="report-create"),
]
