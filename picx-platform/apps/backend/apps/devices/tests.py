from django.contrib.auth import get_user_model

from rest_framework import status
from rest_framework.test import APITestCase

from .models import Device, OneTimePreKey, SignedPreKey

User = get_user_model()


class DeviceAndPreKeyTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Str0ng!Passw0rd"
        )
        self.client.force_authenticate(user=self.alice)

    def _register_device(self, device_id="alice-phone", **extra):
        return self.client.post(
            "/api/v1/devices/",
            {
                "platform": "android",
                "device_id": device_id,
                "identity_key": "b64-identity-key",
                "registration_id": 42,
                **extra,
            },
            format="json",
        )

    def test_register_device(self):
        response = self._register_device()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        payload = response.json()
        self.assertEqual(payload["platform"], "android")
        self.assertEqual(payload["identity_key"], "b64-identity-key")
        self.assertEqual(payload["registration_id"], 42)

    def test_reregister_same_device_updates(self):
        self._register_device(app_version="1.0.0")
        response = self._register_device(app_version="1.1.0")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(Device.objects.filter(user=self.alice).count(), 1)
        self.assertEqual(response.json()["app_version"], "1.1.0")

    def test_list_devices_shows_only_own(self):
        self._register_device()
        Device.objects.create(
            user=self.bob, platform="ios", device_id="bob-phone"
        )
        response = self.client.get("/api/v1/devices/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.json()), 1)

    def test_upload_signed_prekey(self):
        device_id = self._register_device().json()["id"]
        response = self.client.post(
            f"/api/v1/devices/{device_id}/signed-prekey/",
            {"key_id": 1, "public_key": "b64-spk", "signature": "b64-sig"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(SignedPreKey.objects.filter(device_id=device_id).count(), 1)

        # Replacing the same key_id updates rather than duplicates.
        self.client.post(
            f"/api/v1/devices/{device_id}/signed-prekey/",
            {"key_id": 1, "public_key": "b64-spk-2", "signature": "b64-sig-2"},
            format="json",
        )
        self.assertEqual(SignedPreKey.objects.filter(device_id=device_id).count(), 1)
        self.assertEqual(
            SignedPreKey.objects.get(device_id=device_id).public_key, "b64-spk-2"
        )

    def test_cannot_touch_someone_elses_device(self):
        bobs_device = Device.objects.create(
            user=self.bob, platform="web", device_id="bob-web"
        )
        response = self.client.post(
            f"/api/v1/devices/{bobs_device.pk}/signed-prekey/",
            {"key_id": 1, "public_key": "k", "signature": "s"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_upload_one_time_prekeys_batch(self):
        device_id = self._register_device().json()["id"]
        response = self.client.post(
            f"/api/v1/devices/{device_id}/prekeys/",
            {
                "keys": [
                    {"key_id": i, "public_key": f"b64-{i}"} for i in range(1, 4)
                ]
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.json()["created"], 3)
        self.assertEqual(response.json()["remaining"], 3)

        # Duplicate ids in a second upload are not re-created.
        response = self.client.post(
            f"/api/v1/devices/{device_id}/prekeys/",
            {"keys": [{"key_id": 1, "public_key": "b64-1"}]},
            format="json",
        )
        self.assertEqual(response.json()["created"], 0)
        self.assertEqual(OneTimePreKey.objects.filter(device_id=device_id).count(), 3)

    def test_one_time_prekey_batch_validation(self):
        device_id = self._register_device().json()["id"]
        response = self.client.post(
            f"/api/v1/devices/{device_id}/prekeys/",
            {"keys": [{"key_id": "not-int", "public_key": "k"}]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_prekey_bundle_consumes_one_time_key(self):
        self._register_device()
        device = Device.objects.get(user=self.alice)
        SignedPreKey.objects.create(
            device=device, key_id=1, public_key="b64-spk", signature="b64-sig"
        )
        OneTimePreKey.objects.bulk_create(
            [
                OneTimePreKey(device=device, key_id=i, public_key=f"b64-{i}")
                for i in (10, 11)
            ]
        )

        self.client.force_authenticate(user=self.bob)
        response = self.client.get("/api/v1/users/alice/prekey-bundle/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        bundle = response.json()["devices"][0]
        self.assertEqual(bundle["identity_key"], "b64-identity-key")
        self.assertEqual(bundle["signed_prekey"]["public_key"], "b64-spk")
        self.assertIsNotNone(bundle["one_time_prekey"])

        # Second fetch gets the next one-time key; the first is consumed.
        response = self.client.get("/api/v1/users/alice/prekey-bundle/")
        second = response.json()["devices"][0]["one_time_prekey"]
        self.assertEqual(second["key_id"], 11)
        self.assertEqual(
            OneTimePreKey.objects.filter(
                device=device, consumed_at__isnull=True
            ).count(),
            0,
        )

        # Exhausted: bundle still returns (one_time_prekey null).
        response = self.client.get("/api/v1/users/alice/prekey-bundle/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(
            response.json()["devices"][0]["one_time_prekey"]
        )

    def test_prekey_bundle_for_self_rejected(self):
        self._register_device()
        response = self.client.get("/api/v1/users/alice/prekey-bundle/")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_prekey_bundle_unknown_user_404(self):
        response = self.client.get("/api/v1/users/ghost/prekey-bundle/")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_bundle_skips_devices_without_identity_key_or_signed_prekey(self):
        # Device exists but has no keys yet → no bundles → 404.
        self._register_device()
        self.client.force_authenticate(user=self.bob)
        response = self.client.get("/api/v1/users/alice/prekey-bundle/")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
