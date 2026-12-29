import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Colors } from "@/constants/theme";
import { useLanguage } from "@/lib/i18n";
import { isActiveOrder, useStore } from "@/lib/store";

export default function TabLayout() {
  const { t } = useLanguage();
  const { cartCount, orders } = useStore();
  const insets = useSafeAreaInsets();
  const ongoing = orders.filter((o) => isActiveOrder(o.status)).length;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textFaint,
        tabBarLabelStyle: { fontSize: 11.5, fontWeight: "800", marginTop: 2 },
        // Sit above the phone's navigation bar / gesture area.
        tabBarStyle: {
          borderTopWidth: 0,
          height: 64 + insets.bottom,
          paddingBottom: Math.max(insets.bottom, 8),
          paddingTop: 8,
          backgroundColor: "#FFFFFF",
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          shadowColor: "#0F172A",
          shadowOpacity: 0.08,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: -4 },
          elevation: 16,
        },
        tabBarBadgeStyle: { backgroundColor: Colors.primary, fontSize: 10, fontWeight: "800" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabHome"),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "home" : "home-outline"} size={23} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="food"
        options={{
          title: t("tabFood"),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "fast-food" : "fast-food-outline"} size={23} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="services"
        options={{
          title: t("tabServices"),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "construct" : "construct-outline"} size={23} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: t("tabCart"),
          tabBarBadge: cartCount > 0 ? (cartCount > 9 ? "9+" : cartCount) : undefined,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "cart" : "cart-outline"} size={24} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: t("tabOrders"),
          tabBarBadge: ongoing > 0 ? ongoing : undefined,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "receipt" : "receipt-outline"} size={23} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
