import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

import { Colors } from "@/constants/theme";

/** Pulsing radar rings with a bouncing pin: "we are finding your location". */
export function LocatingRadar({ label }: { label: string }) {
  const [pulse] = useState(() => new Animated.Value(0));
  const [bounce] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const rings = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    const hop = Animated.loop(
      Animated.sequence([
        Animated.timing(bounce, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.timing(bounce, { toValue: 0, duration: 450, useNativeDriver: true }),
      ]),
    );
    rings.start();
    hop.start();
    return () => {
      rings.stop();
      hop.stop();
    };
  }, [pulse, bounce]);

  const ring = (offset: number) => {
    const p = Animated.modulo(Animated.add(pulse, offset), 1);
    return {
      opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
      transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.6] }) }],
    };
  };

  return (
    <View style={styles.wrap} pointerEvents="none">
      <View style={styles.radar}>
        <Animated.View style={[styles.ring, ring(0)]} />
        <Animated.View style={[styles.ring, ring(0.5)]} />
        <Animated.View
          style={{ transform: [{ translateY: bounce.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }}
        >
          <Ionicons name="location" size={48} color={Colors.primary} />
        </Animated.View>
      </View>
      <View style={styles.pill}>
        <Text style={styles.pillText}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  radar: { width: 130, height: 130, alignItems: "center", justifyContent: "center" },
  ring: {
    position: "absolute",
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: "rgba(255,90,20,0.35)",
  },
  pill: {
    backgroundColor: "rgba(255,255,255,0.95)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  pillText: { color: Colors.navy, fontSize: 13, fontWeight: "900" },
});
