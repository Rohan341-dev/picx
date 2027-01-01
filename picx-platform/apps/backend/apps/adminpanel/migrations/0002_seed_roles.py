"""Seed admin permissions and default roles."""

from django.db import migrations

PERMISSIONS = [
    # (codename, module, label)
    ("dashboard.view", "dashboard", "View dashboard overview"),
    ("accounts.view", "accounts", "View account list and details"),
    ("accounts.view_email", "accounts", "View user email addresses"),
    ("accounts.manage", "accounts", "Suspend, reactivate and restrict accounts"),
    ("accounts.verify", "accounts", "Manage account verification"),
    ("reports.view", "reports", "View user reports"),
    ("reports.manage", "reports", "Review and resolve reports"),
    ("audit.view", "audit", "View admin activity logs"),
    ("roles.manage", "roles", "Manage admin roles"),
]

ROLES = {
    "super_admin": {
        "label": "Super Administrator",
        "description": "Full access to every admin module.",
        "permissions": [c for c, _, _ in PERMISSIONS],
    },
    "moderator": {
        "label": "Moderator",
        "description": "Account and report moderation.",
        "permissions": [
            "dashboard.view",
            "accounts.view",
            "accounts.manage",
            "reports.view",
            "reports.manage",
        ],
    },
    "support": {
        "label": "Support Staff",
        "description": "Read-only account and report lookup.",
        "permissions": ["dashboard.view", "accounts.view", "reports.view"],
    },
}


def seed_roles(apps, schema_editor):
    AdminPermission = apps.get_model("adminpanel", "AdminPermission")
    AdminRole = apps.get_model("adminpanel", "AdminRole")

    perms = {}
    for codename, module, label in PERMISSIONS:
        perm, _ = AdminPermission.objects.get_or_create(
            codename=codename, defaults={"module": module, "label": label}
        )
        perms[codename] = perm

    for name, spec in ROLES.items():
        role, _created = AdminRole.objects.get_or_create(
            name=name,
            defaults={
                "label": spec["label"],
                "description": spec["description"],
            },
        )
        role.permissions.set([perms[c] for c in spec["permissions"]])


def unseed_roles(apps, schema_editor):
    AdminRole = apps.get_model("adminpanel", "AdminRole")
    AdminRole.objects.filter(name__in=ROLES).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("adminpanel", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(seed_roles, unseed_roles),
    ]
