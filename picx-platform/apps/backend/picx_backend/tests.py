from django.urls import reverse
from django.test import TestCase

from rest_framework.test import APIClient


class HealthCheckTests(TestCase):
    def test_health_returns_ok_with_database(self):
        client = APIClient()
        url = reverse("api:health", kwargs={"version": "v1"})
        response = client.get(url)

        self.assertIn(response.status_code, (200, 503))
        payload = response.json()
        self.assertEqual(payload["service"], "picx-backend")
        self.assertEqual(payload["api_version"], "v1")
        self.assertEqual(payload["checks"]["database"], "ok")
        self.assertEqual(payload["status"], "ok")
