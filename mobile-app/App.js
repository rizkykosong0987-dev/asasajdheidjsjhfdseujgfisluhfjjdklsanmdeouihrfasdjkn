import React, { useEffect, useState, useRef } from "react";
import { View, ActivityIndicator, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Text } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";

import OnboardingScreen from "./src/screens/OnboardingScreen";
import HomeScreen from "./src/screens/HomeScreen";
import TrackingScreen from "./src/screens/TrackingScreen";
import FeederScreen from "./src/screens/FeederScreen";
import SettingsScreen from "./src/screens/SettingsScreen";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const Tab = createBottomTabNavigator();

export default function App() {
  const [userInfo, setUserInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const notifListener = useRef(null);
  const responseListener = useRef(null);

  useEffect(() => {
    checkUser();
    setupNotifications();

    return () => {
      notifListener.current?.remove();
      responseListener.current?.remove();
    };
  }, []);

  const setupNotifications = async () => {
    if (!Device.isDevice) return;

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("ping", {
        name: "Ping notifikasi",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        sound: true,
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== "granted") return;
    }

    notifListener.current = Notifications.addNotificationReceivedListener(
      (notif) => console.log("Notif received (foreground FCM):", notif)
    );

    responseListener.current =
      Notifications.addNotificationResponseReceivedListener((response) => {
        console.log("Notif tapped:", response.notification.request.content);
      });
  };

  const checkUser = async () => {
    try {
      const stored = await AsyncStorage.getItem("userInfo");
      if (stored) setUserInfo(JSON.parse(stored));
    } catch (e) {
      console.error("AsyncStorage read error:", e);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#F5F0E8" }}>
        <ActivityIndicator size="large" color="#111" />
      </View>
    );
  }

  if (!userInfo) {
    return <OnboardingScreen onDone={(info) => setUserInfo(info)} />;
  }

  return (
    <NavigationContainer>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: "#F5F0E8",
            borderTopWidth: 2.5,
            borderTopColor: "#111",
            height: 60,
            paddingBottom: 8,
          },
          tabBarLabelStyle: {
            fontFamily: "monospace",
            fontSize: 11,
            fontWeight: "700",
          },
          tabBarActiveTintColor: "#111",
          tabBarInactiveTintColor: "#888",
        }}
      >
        <Tab.Screen
          name="Ping"
          options={{
            tabBarLabel: "PING",
            tabBarActiveTintColor: "#FFB3D1",
            tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>♡</Text>,
          }}
        >
          {() => <HomeScreen userInfo={userInfo} />}
        </Tab.Screen>

        <Tab.Screen
          name="Tracking"
          options={{
            tabBarLabel: "TRACK",
            tabBarActiveTintColor: "#B8F0C8",
            tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>◎</Text>,
          }}
        >
          {() => <TrackingScreen userInfo={userInfo} />}
        </Tab.Screen>

        <Tab.Screen
          name="Feeder"
          options={{
            tabBarLabel: "FEEDER",
            tabBarActiveTintColor: "#FFB347",
            tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>⬡</Text>,
          }}
        >
          {() => <FeederScreen userInfo={userInfo} />}
        </Tab.Screen>

        <Tab.Screen
          name="Settings"
          component={SettingsScreen}
          options={{
            tabBarLabel: "Settings",
            tabBarIcon: ({ color }) => <Text style={{ fontSize: 18, color }}>⚙</Text>,
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}