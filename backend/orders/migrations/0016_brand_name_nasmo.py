from django.db import migrations, models


def rename_hub(apps, schema_editor):
    """The saved main-store name follows the new brand if it was never customised."""
    DeliverySettings = apps.get_model("orders", "DeliverySettings")
    DeliverySettings.objects.filter(
        hub_name__in=["SokoLink", "DukaHub", "Duka Magic Expressway"]
    ).update(hub_name="NasMo")


class Migration(migrations.Migration):

    dependencies = [
        ('orders', '0015_lipa_numbers'),
    ]

    operations = [
        migrations.AlterField(
            model_name='deliverysettings',
            name='hub_name',
            field=models.CharField(blank=True, default='NasMo', max_length=120),
        ),
        migrations.AlterField(
            model_name='storepurchaseorder',
            name='price_status',
            field=models.CharField(choices=[('offered', 'Offered by NasMo - store to accept'), ('awaiting_quote', 'Waiting for the store to quote'), ('vendor_proposed', 'Store proposed a price - admin to respond'), ('agreed', 'Agreed')], default='offered', max_length=20),
        ),
        migrations.RunPython(rename_hub, migrations.RunPython.noop),
    ]
