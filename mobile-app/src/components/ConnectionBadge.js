import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, Platform } from "react-native";

const mono = Platform.OS === "ios" ? "Courier New" : "monospace";

const getStatus = (socket) => {
  if (!socket) return "disconnected";
  if (socket.connected) return "connected";
  return "connecting";
};

const STATUS_CONFIG = {
  connected: { label: "ONLINE", bg: "#B8F0C8", dot: "#1a7a3a" },
  connecting: { label: "CONNECTING", bg: "#FFE566", dot: "#b38600" },
  disconnected: { label: "OFFLINE", bg: "#ffdddd", dot: "#cc3333" },
};

export default function ConnectionBadge({ socket }) {
  const [status, setStatus] = useState(() => getStatus(socket));

  useEffect(() => {
    if (!socket) return;
    const onConnect = () => setStatus("connected");
    const onDisconnect = () => setStatus("disconnected");
    const onReconnect = () => setStatus("connecting");

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("reconnect_attempt", onReconnect);
    socket.on("reconnect", onConnect);
    setStatus(getStatus(socket));

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("reconnect_attempt", onReconnect);
      socket.off("reconnect", onConnect);
    };
  }, [socket]);

  const config = STATUS_CONFIG[status];

  return (
    <View style={[styles.badge, { backgroundColor: config.bg }]}>
      <View style={[styles.dot, { backgroundColor: config.dot }]} />
      <Text style={styles.label}>{config.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderWidth: 2,
    borderColor: "#111",
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    gap: 6,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  label: {
    fontFamily: mono,
    fontSize: 10,
    fontWeight: "700",
    color: "#111",
    letterSpacing: 1.5,
  },
});
