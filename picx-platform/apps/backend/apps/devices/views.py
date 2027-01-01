from django.contrib.auth import get_user_model
from django.utils import timezone

from rest_framework import serializers, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Device, OneTimePreKey, SignedPreKey

User = get_user_model()


class DeviceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Device
        fields = [
            "id",
            "platform",
            "device_id",
            "identity_key",
            "registration_id",
            "push_token",
            "app_version",
            "last_seen_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at", "last_seen_at"]


class DeviceRegisterSerializer(serializers.ModelSerializer):
    class Meta:
        model = Device
        fields = [
            "platform",
            "device_id",
            "identity_key",
            "registration_id",
            "push_token",
            "app_version",
        ]

    def validate_device_id(self, value: str) -> str:
        if not value.strip():
            raise serializers.ValidationError("device_id cannot be empty.")
        return value


class SignedPreKeySerializer(serializers.ModelSerializer):
    class Meta:
        model = SignedPreKey
        fields = ["key_id", "public_key", "signature", "created_at"]
        read_only_fields = ["created_at"]


class OneTimePreKeySerializer(serializers.ModelSerializer):
    class Meta:
        model = OneTimePreKey
        fields = ["key_id", "public_key", "created_at"]
        read_only_fields = ["created_at"]


class OneTimePreKeyBatchSerializer(serializers.Serializer):
    keys = serializers.ListField(
        child=serializers.DictField(),
        allow_empty=False,
        max_length=100,
    )

    def validate_keys(self, value):
        seen: set[int] = set()
        cleaned = []
        for entry in value:
            key_id = entry.get("key_id")
            public_key = entry.get("public_key")
            if not isinstance(key_id, int) or isinstance(key_id, bool) or key_id < 0:
                raise serializers.ValidationError("Each key needs an integer key_id.")
            if not isinstance(public_key, str) or not public_key.strip():
                raise serializers.ValidationError(
                    "Each key needs a non-empty public_key."
                )
            if key_id in seen:
                raise serializers.ValidationError("Duplicate key_id in batch.")
            seen.add(key_id)
            cleaned.append(
                {"key_id": key_id, "public_key": public_key.strip()[:512]}
            )
        return cleaned


def _owned_device_or_404(request, device_pk) -> Device:
    try:
        return Device.objects.get(pk=device_pk, user=request.user)
    except (Device.DoesNotExist, ValueError):
        raise NotFound("Device not found.")


class DeviceListCreateView(APIView):
    def get(self, request, version: str | None = None):
        devices = Device.objects.filter(user=request.user).order_by("-created_at")
        return Response(DeviceSerializer(devices, many=True).data)

    def post(self, request, version: str | None = None):
        serializer = DeviceRegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        device, created = Device.objects.update_or_create(
            user=request.user,
            device_id=serializer.validated_data["device_id"],
            defaults={
                **serializer.validated_data,
                "last_seen_at": timezone.now(),
            },
        )
        return Response(
            DeviceSerializer(device).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class SignedPreKeyView(APIView):
    def post(self, request, version: str | None = None, device_pk=None):
        device = _owned_device_or_404(request, device_pk)
        serializer = SignedPreKeySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        prekey, _created = SignedPreKey.objects.update_or_create(
            device=device,
            key_id=serializer.validated_data["key_id"],
            defaults={
                "public_key": serializer.validated_data["public_key"],
                "signature": serializer.validated_data["signature"],
            },
        )
        return Response(SignedPreKeySerializer(prekey).data)


class OneTimePreKeyView(APIView):
    def get(self, request, version: str | None = None, device_pk=None):
        device = _owned_device_or_404(request, device_pk)
        remaining = device.one_time_prekeys.filter(consumed_at__isnull=True).count()
        return Response({"remaining": remaining})

    def post(self, request, version: str | None = None, device_pk=None):
        device = _owned_device_or_404(request, device_pk)
        serializer = OneTimePreKeyBatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        created = 0
        for entry in serializer.validated_data["keys"]:
            _, was_created = OneTimePreKey.objects.get_or_create(
                device=device,
                key_id=entry["key_id"],
                defaults={"public_key": entry["public_key"]},
            )
            created += int(was_created)
        return Response(
            {
                "created": created,
                "remaining": device.one_time_prekeys.filter(
                    consumed_at__isnull=True
                ).count(),
            },
            status=status.HTTP_201_CREATED,
        )


class PreKeyBundleView(APIView):
    """Public key bundle for starting an E2EE session with `username`.

    Returns public material only. One one-time prekey is atomically
    consumed per request (it is single-use by design).
    """

    def get(self, request, version: str | None = None, username: str = ""):
        try:
            target = User.objects.get(username__iexact=username)
        except User.DoesNotExist:
            raise NotFound("User not found.")
        if target == request.user:
            raise ValidationError("Cannot fetch a prekey bundle for yourself.")

        from django.db import transaction

        with transaction.atomic():
            devices = list(
                Device.objects.select_for_update()
                .filter(user=target)
                .order_by("-last_seen_at", "-created_at")
            )
            bundles = []
            for device in devices:
                signed = device.signed_prekeys.order_by("-key_id").first()
                if signed is None or not device.identity_key:
                    continue
                one_time = (
                    device.one_time_prekeys.select_for_update()
                    .filter(consumed_at__isnull=True)
                    .order_by("key_id")
                    .first()
                )
                if one_time is not None:
                    one_time.consumed_at = timezone.now()
                    one_time.save(update_fields=["consumed_at"])
                bundles.append(
                    {
                        "device_id": str(device.id),
                        "platform": device.platform,
                        "identity_key": device.identity_key,
                        "registration_id": device.registration_id,
                        "signed_prekey": {
                            "key_id": signed.key_id,
                            "public_key": signed.public_key,
                            "signature": signed.signature,
                        },
                        "one_time_prekey": (
                            {
                                "key_id": one_time.key_id,
                                "public_key": one_time.public_key,
                            }
                            if one_time is not None
                            else None
                        ),
                    }
                )
        if not bundles:
            raise NotFound("User has no usable prekey bundles.")
        return Response({"username": target.username, "devices": bundles})
