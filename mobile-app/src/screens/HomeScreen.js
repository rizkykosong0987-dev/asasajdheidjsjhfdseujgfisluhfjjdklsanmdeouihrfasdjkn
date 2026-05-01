import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Modal,
  ScrollView,
  Alert,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { getSocket, ensureConnected } from "../socket";
import { sendPing } from "../utils/pingHelper";
import { API_BASE_URL } from "../config";
import ConnectionBadge from "../components/ConnectionBadge";

const mono = Platform.OS === "ios" ? "Courier New" : "monospace";

// Ambil FCM token dari Expo
const getFcmToken = async () => {
  if (!Device.isDevice) return null;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") return null;
    const tokenData = await Notifications.getDevicePushTokenAsync();
    return tokenData.data;
  } catch (e) {
    console.error("Gagal ambil FCM token:", e);
    return null;
  }
};

// Kirim local notif — dipakai sebagai safety net kalau socket masih konek tapi app background
const showLocalPingNotif = async (fromName) => {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "💌 Ping!",
      body: `${fromName} kirim rasa ke kamu`,
      sound: true,
      channelId: "ping",
    },
    trigger: null, // langsung
  });
};

export default function HomeScreen({ userInfo }) {
  const { userId, name } = userInfo;

  const [partnerId, setPartnerId] = useState("");
  const [partnerStatus, setPartnerStatus] = useState(null);
  const [invite, setInvite] = useState(null);
  const [copied, setCopied] = useState(false);

  const socketRef = useRef(null);

  useEffect(() => {
    initSocket();
  }, []);

  const initSocket = async () => {
    const fcmToken = await getFcmToken();

    // ensureConnected(serverUrl, userId, name, partnerId) — sesuai socket.js lo
    socketRef.current = await ensureConnected(API_BASE_URL, userId, name, null);
    const socket = socketRef.current;

    if (!socket) {
      console.error("Socket gagal konek");
      return;
    }

    // FCM token dikirim ke backend via REST, terpisah dari socket register
    if (fcmToken) {
      fetch(`${API_BASE_URL}/api/vibrate/register-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, token: fcmToken }),
      }).catch((e) => console.error("Register token error:", e));
    }

    socket.on("partner_status", (data) => setPartnerStatus(data));
    socket.on("incoming_invite", (data) => setInvite(data));
    socket.on("invite_accepted", (data) => {
      Alert.alert("Yeay!", `${data.byName} nerima undangan kamu`);
      socket.emit("get_partner_status", { userId });
    });
    socket.on("invite_rejected", (data) => {
      Alert.alert("Hmm", `${data.byName} nolak undangan kamu`);
    });
    socket.on("ping", async (data) => {
      // Foreground: Alert biasa
      // Background: socket biasanya masih konek, tapi local notif sebagai safety net
      await showLocalPingNotif(data.fromName);
      Alert.alert("💌 Ping!", `${data.fromName} kirim rasa ke kamu`);
    });

    socket.emit("get_partner_status", { userId });

    return () => {
      socket.off("partner_status");
      socket.off("incoming_invite");
      socket.off("invite_accepted");
      socket.off("invite_rejected");
      socket.off("ping");
    };
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(userId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleHubungkan = () => {
    const target = partnerId.trim();
    if (!target) return;
    socketRef.current.emit("send_invite", { from: userId, to: target });
  };

  const handleRespond = (accept) => {
    if (!invite) return;
    socketRef.current.emit("respond_invite", {
      inviteId: invite.inviteId,
      accept,
    });
    setInvite(null);
  };

  const handlePing = () => {
    sendPing(userId, partnerStatus?.userId);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <ConnectionBadge socket={socketRef.current} />
      <Text style={styles.pageTitle}>PING</Text>

      {/* Card: ID kamu */}
      <View style={[styles.card, { backgroundColor: "#FFE566" }]}>
        <Text style={styles.label}>ID KAMU</Text>
        <Text style={styles.idText} numberOfLines={1}>
          {userId}
        </Text>
        <TouchableOpacity
          style={styles.smallButton}
          onPress={handleCopy}
          activeOpacity={0.8}
        >
          <Text style={styles.smallButtonText}>
            {copied ? "TERSALIN!" : "SALIN"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Card: Connect partner */}
      <View style={styles.card}>
        <Text style={styles.label}>ID PARTNER</Text>
        <TextInput
          style={styles.input}
          placeholder="masukkan ID partner..."
          placeholderTextColor="#999"
          value={partnerId}
          onChangeText={setPartnerId}
          autoCapitalize="none"
        />
        <TouchableOpacity
          style={styles.smallButton}
          onPress={handleHubungkan}
          activeOpacity={0.8}
        >
          <Text style={styles.smallButtonText}>HUBUNGKAN</Text>
        </TouchableOpacity>
      </View>

      {/* Divider */}
      <View style={styles.divider} />

      {/* Card: Status partner */}
      <View style={[styles.card, { backgroundColor: "#FFB3D1" }]}>
        <Text style={styles.label}>STATUS PARTNER</Text>
        {partnerStatus ? (
          <>
            <Text style={styles.partnerName}>{partnerStatus.name}</Text>
            <View
              style={[
                styles.badge,
                { backgroundColor: partnerStatus.online ? "#111" : "#888" },
              ]}
            >
              <Text style={styles.badgeText}>
                {partnerStatus.online ? "ONLINE" : "OFFLINE"}
              </Text>
            </View>
          </>
        ) : (
          <Text style={styles.mutedText}>Belum terhubung</Text>
        )}
      </View>

      {/* Big pink button */}
      <TouchableOpacity
        style={[styles.bigButton, { backgroundColor: "#FFB3D1" }]}
        onPress={handlePing}
        activeOpacity={0.8}
        disabled={!partnerStatus}
      >
        <Text style={styles.bigButtonText}>KIRIM RASA 💌</Text>
      </TouchableOpacity>

      {/* Modal: Incoming invite */}
      <Modal visible={!!invite} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>UNDANGAN MASUK</Text>
            <Text style={styles.modalBody}>
              {invite?.fromName ?? "Seseorang"} mengundang kamu
            </Text>
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: "#B8F0C8" }]}
                onPress={() => handleRespond(true)}
              >
                <Text style={styles.modalBtnText}>TERIMA</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: "#eee" }]}
                onPress={() => handleRespond(false)}
              >
                <Text style={styles.modalBtnText}>TOLAK</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F0E8" },
  content: { padding: 20, paddingBottom: 40 },
  pageTitle: {
    fontFamily: mono,
    fontSize: 28,
    fontWeight: "800",
    color: "#111",
    marginBottom: 16,
    letterSpacing: 3,
  },
  card: {
    backgroundColor: "#fff",
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    shadowColor: "#111",
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 3,
  },
  label: {
    fontFamily: mono,
    fontSize: 11,
    fontWeight: "700",
    color: "#555",
    letterSpacing: 2,
    marginBottom: 6,
  },
  idText: {
    fontFamily: mono,
    fontSize: 13,
    color: "#111",
    marginBottom: 10,
  },
  input: {
    borderWidth: 2,
    borderColor: "#111",
    borderRadius: 6,
    padding: 10,
    fontFamily: mono,
    fontSize: 14,
    color: "#111",
    marginBottom: 10,
    backgroundColor: "#fff",
  },
  smallButton: {
    backgroundColor: "#111",
    borderRadius: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignSelf: "flex-start",
  },
  smallButtonText: {
    fontFamily: mono,
    fontSize: 12,
    fontWeight: "700",
    color: "#F5F0E8",
    letterSpacing: 1,
  },
  divider: {
    height: 2.5,
    backgroundColor: "#111",
    marginVertical: 8,
  },
  partnerName: {
    fontFamily: mono,
    fontSize: 20,
    fontWeight: "800",
    color: "#111",
    marginBottom: 8,
  },
  badge: {
    alignSelf: "flex-start",
    borderRadius: 4,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  badgeText: {
    fontFamily: mono,
    fontSize: 11,
    fontWeight: "700",
    color: "#fff",
    letterSpacing: 1,
  },
  mutedText: {
    fontFamily: mono,
    fontSize: 14,
    color: "#888",
    fontStyle: "italic",
  },
  bigButton: {
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 10,
    paddingVertical: 18,
    alignItems: "center",
    marginTop: 8,
    shadowColor: "#111",
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 3,
  },
  bigButtonText: {
    fontFamily: mono,
    fontSize: 20,
    fontWeight: "800",
    color: "#111",
    letterSpacing: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    backgroundColor: "#F5F0E8",
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 8,
    padding: 24,
    shadowColor: "#111",
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 6,
  },
  modalTitle: {
    fontFamily: mono,
    fontSize: 18,
    fontWeight: "800",
    color: "#111",
    marginBottom: 8,
    letterSpacing: 2,
  },
  modalBody: {
    fontFamily: mono,
    fontSize: 15,
    color: "#333",
    marginBottom: 20,
  },
  modalButtons: {
    flexDirection: "row",
    gap: 12,
  },
  modalBtn: {
    flex: 1,
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  modalBtnText: {
    fontFamily: mono,
    fontSize: 14,
    fontWeight: "700",
    color: "#111",
    letterSpacing: 1,
  },
});
