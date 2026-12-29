"""Add 4 sample restaurants with real dishes and drinks to the Food & Drinks section.

    python manage.py seed_sample_restaurants

Safe to run again: restaurants and dishes that already exist are updated, not
duplicated. Photos are copied from catalog/sample_food into MEDIA_ROOT/products.
"""
import shutil
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from auths.models import User, UserRole
from catalog.models import Listing, ListingImage, ListingType
from catalog.views import _product_category_for
from stores.models import Region, Store, StoreCategory, StoreStatus

PHOTOS = Path(__file__).resolve().parents[2] / "sample_food"
OWNER_PHONE = "+255700000999"

FOOD, DRINK, SNACK = "Food & Drinks", "Beverages", "Bakery & Snacks"

RESTAURANTS = [
    {
        "slug": "mama-lishe-kitchen",
        "lat": "-6.819000",
        "lng": "39.273000",
        "name": "Mama Lishe Kitchen",
        "location": "Kariakoo, Dar es Salaam",
        "description": "Home-style Swahili meals cooked fresh every day: pilau, wali, mchuzi and chapati, just like at home.",
        "banner": "curries.jpg",
        "rating": "4.6",
        "menu": [
            ("Nyama ya Kukaanga na Chapati", FOOD, 8000, "indian.jpg", "Tender fried beef in a rich tomato and spice sauce, served with two soft chapati."),
            ("Mchuzi wa Nyama na Wali", FOOD, 6500, "curries.jpg", "Slow-cooked beef stew with fresh coriander, served with white rice."),
            ("Maharage ya Nazi na Wali", FOOD, 5000, "curry.jpg", "Red beans cooked in coconut milk with rice and kachumbari."),
            ("Mayai ya Kuoka na Mkate", FOOD, 4500, "omelette.jpg", "Baked eggs with tomato, onion and cheese, served with toasted bread."),
            ("Chipsi Kavu", FOOD, 3000, "chips.jpg", "Crispy golden fries with tomato sauce and pili pili."),
            ("Juisi ya Embe", DRINK, 2500, "smoothie1.jpg", "Fresh mango juice blended to order, served cold."),
            ("Chai ya Tangawizi", DRINK, 1000, "tea.jpg", "Hot spiced ginger tea with milk."),
        ],
    },
    {
        "slug": "kilimanjaro-grill-house",
        "lat": "-6.765000",
        "lng": "39.249000",
        "name": "Kilimanjaro Grill House",
        "location": "Mikocheni, Dar es Salaam",
        "description": "Nyama choma, mishkaki and seafood grilled over charcoal. The taste of a Tanzanian weekend, delivered.",
        "banner": "grill.jpg",
        "rating": "4.8",
        "menu": [
            ("Nyama Choma ya Mbuzi (1/2 kg)", FOOD, 15000, "ribs.jpg", "Charcoal-grilled goat meat with kachumbari and ndizi or ugali."),
            ("Mbavu za Ng'ombe za Kuchoma", FOOD, 18000, "skewers.jpg", "Smoky beef ribs grilled slowly and brushed with house BBQ sauce."),
            ("Mishkaki Platter", FOOD, 20000, "grill.jpg", "Mixed beef and chicken skewers with grilled vegetables and three dips."),
            ("Kuku wa Kuchoma Mzima", FOOD, 25000, "grilledchicken.jpg", "Whole roast chicken with garlic and herbs. Serves 2 to 3."),
            ("Kamba wa Kuchoma", FOOD, 30000, "seafood.jpg", "Large grilled prawns with garlic butter and lemon."),
            ("Samaki wa Kupaka", FOOD, 22000, "fish.jpg", "Grilled fish fillet in coconut sauce with greens."),
            ("Soda Baridi", DRINK, 1500, "soda.jpg", "Ice-cold soft drink, 500 ml."),
            ("Juisi ya Machungwa", DRINK, 3000, "juice2.jpg", "Freshly squeezed orange juice."),
        ],
    },
    {
        "slug": "dar-burger-and-pizza",
        "lat": "-6.742000",
        "lng": "39.282000",
        "name": "Dar Burger & Pizza",
        "location": "Masaki, Dar es Salaam",
        "description": "Juicy burgers, stone-baked pizza and crispy chicken, made to order.",
        "banner": "burgers.jpg",
        "rating": "4.5",
        "menu": [
            ("Classic Beef Burger", FOOD, 15000, "burgers.jpg", "Double beef patty, cheddar, lettuce, tomato and house sauce. Served with fries."),
            ("Pulled Chicken Burger", FOOD, 14000, "chickenburger.jpg", "Slow-cooked pulled chicken with slaw and spicy mayo."),
            ("Pizza Margherita", FOOD, 18000, "margherita.jpg", "Tomato, mozzarella and fresh basil on a thin stone-baked crust."),
            ("Pepperoni Pizza", FOOD, 22000, "pepperoni.jpg", "Loaded with beef pepperoni and mozzarella."),
            ("Crispy Fried Chicken (4 pcs)", FOOD, 16000, "chicken.jpg", "Four pieces of crunchy, spiced fried chicken."),
            ("Spaghetti ya Kamba", FOOD, 20000, "pasta.jpg", "Spaghetti with prawns, cherry tomatoes and garlic."),
            ("Oreo Milkshake", DRINK, 8000, "milkshake.jpg", "Thick vanilla milkshake blended with Oreo cookies."),
            ("Fruit Mocktail", DRINK, 7000, "cocktails.jpg", "Alcohol-free mix of tropical fruit juices with lime."),
        ],
    },
    {
        "slug": "kahawa-cafe-juice-bar",
        "lat": "-6.816000",
        "lng": "39.289000",
        "name": "Kahawa Café & Juice Bar",
        "location": "City Centre, Dar es Salaam",
        "description": "Tanzanian coffee, fresh juices, smoothies, breakfast and cakes all day.",
        "banner": "cappuccino.jpg",
        "rating": "4.7",
        "menu": [
            ("Cappuccino", DRINK, 5000, "cappuccino.jpg", "Espresso from Kilimanjaro beans with steamed milk foam."),
            ("Iced Latte", DRINK, 6000, "latte.jpg", "Cold espresso and milk over ice."),
            ("Tropical Smoothie", DRINK, 7000, "smoothie2.jpg", "Banana, mango and pineapple blended with yoghurt."),
            ("Fresh Orange Juice", DRINK, 4500, "juices.jpg", "Squeezed to order, no sugar added."),
            ("Berry Lemonade", DRINK, 6000, "cocktail2.jpg", "Sparkling lemonade with mixed berries and mint."),
            ("Pancakes za Asali", SNACK, 9000, "breakfast.jpg", "Stack of fluffy pancakes with honey and banana."),
            ("Chocolate Cake (slice)", SNACK, 6500, "cake.jpg", "Rich chocolate cake with chocolate ganache."),
            ("Donuts (3 pcs)", SNACK, 5000, "desserts.jpg", "Three glazed donuts with sprinkles."),
            ("Toasted Club Sandwich", FOOD, 10000, "sandwich.jpg", "Chicken, egg, cheese and vegetables on toasted bread, with fries."),
            ("Chicken Salad Bowl", FOOD, 12000, "salads.jpg", "Grilled chicken, avocado, egg, corn and fresh greens."),
        ],
    },
]


class Command(BaseCommand):
    help = "Add 4 sample restaurants with menus to the Food & Drinks section."

    def _photo_url(self, name):
        target_dir = Path(settings.MEDIA_ROOT) / "products"
        target_dir.mkdir(parents=True, exist_ok=True)
        target = target_dir / f"sample-food-{name}"
        if not target.exists():
            shutil.copyfile(PHOTOS / name, target)
        return f"/{settings.MEDIA_URL.strip('/')}/products/{target.name}"

    @transaction.atomic
    def handle(self, *args, **options):
        goods = StoreCategory.objects.filter(name__iexact="Goods", parent__isnull=True).first()
        if goods is None:
            self.stderr.write("The 'Goods' category is missing; run migrations first.")
            return
        cats = {}
        for name in (FOOD, DRINK, SNACK):
            cats[name], _ = StoreCategory.objects.get_or_create(name=name, parent=goods)
        region = Region.objects.filter(name__iexact="Dar es Salaam").first()

        owner = User.objects.filter(phone_number=OWNER_PHONE).first()
        if owner is None:
            owner = User.objects.create_user(
                phone_number=OWNER_PHONE,
                password=None,  # nobody can sign in as the sample owner
                role=UserRole.VENDOR_OWNER,
                first_name="NasMo",
                last_name="Sample Restaurants",
                is_active=True,
            )

        for data in RESTAURANTS:
            store, created = Store.objects.update_or_create(
                slug=data["slug"],
                defaults={
                    "owner": owner,
                    "name": data["name"],
                    "location_name": data["location"],
                    "description": data["description"],
                    "banner_url": self._photo_url(data["banner"]),
                    "region": region,
                    "latitude": Decimal(data["lat"]),
                    "longitude": Decimal(data["lng"]),
                    "category": goods,
                    "status": StoreStatus.APPROVED,
                    "approved_at": timezone.now(),
                    "rating_avg": Decimal(data["rating"]),
                },
            )
            store.categories.set(cats.values())
            for title, cat_name, price, photo, description in data["menu"]:
                listing, _ = Listing.objects.update_or_create(
                    store=store,
                    title=title,
                    defaults={
                        "category": _product_category_for(cats[cat_name]),
                        "description": description,
                        "listing_type": ListingType.PRODUCT,
                        "price": Decimal(price),
                        "currency": "TZS",
                        "unit": "each",
                        "is_active": True,
                    },
                )
                url = self._photo_url(photo)
                ListingImage.objects.filter(listing=listing).exclude(image_url=url).delete()
                ListingImage.objects.get_or_create(listing=listing, image_url=url, defaults={"is_primary": True})
            self.stdout.write(
                f"{'Added' if created else 'Updated'} {store.name} ({len(data['menu'])} items)"
            )
        self.stdout.write(self.style.SUCCESS("Sample restaurants are ready."))
