from rest_framework import serializers

from .models import User


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "phone_number",
            "is_email_verified",
            "date_joined",
        ]
        read_only_fields = ["id", "is_email_verified", "date_joined"]
