from django.core.management.base import BaseCommand, CommandError

from apps.adminpanel.models import AdminRole


class Command(BaseCommand):
    help = "Grant an admin role to a user (e.g. promote_admin alice super_admin)."

    def add_arguments(self, parser):
        parser.add_argument("username")
        parser.add_argument(
            "role",
            nargs="?",
            default="super_admin",
            help="Role name (default: super_admin)",
        )

    def handle(self, *args, **options):
        from django.contrib.auth import get_user_model

        User = get_user_model()
        try:
            user = User.objects.get(username=options["username"])
        except User.DoesNotExist:
            raise CommandError(f"No user '{options['username']}' exists.")
        try:
            role = AdminRole.objects.get(name=options["role"])
        except AdminRole.DoesNotExist:
            raise CommandError(f"No role '{options['role']}' exists.")
        role.users.add(user)
        self.stdout.write(
            self.style.SUCCESS(f"Granted '{role.name}' to {user.username}.")
        )
