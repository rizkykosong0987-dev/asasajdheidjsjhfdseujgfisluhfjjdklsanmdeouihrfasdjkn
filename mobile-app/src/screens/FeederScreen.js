import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ScrollView,
  Modal,
  TextInput,
  Alert,
  RefreshControl,
} from "react-native";
import { API_BASE_URL } from "../config";

const mono = Platform.OS === "ios" ? "Courier New" : "monospace";
const PORSI_OPTIONS = [1, 2, 3, 5, 7, 10];

export default function FeederScreen() {
  const [espStatus, setEspStatus] = useState(null);
  const [schedules, setSchedules] = useState([]);
  const [selectedPorsi, setSelectedPorsi] = useState(1);
  const [refreshing, setRefreshing] = useState(false);
  const [history, setHistory] = useState([]);

  const [modalVisible, setModalVisible] = useState(false);
  const [newJam, setNewJam] = useState("");
  const [newPorsi, setNewPorsi] = useState(1);

  const fetchAll = useCallback(async () => {
    try {
      const [espRes, schedRes, histRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/esp-ip`),
        fetch(`${API_BASE_URL}/api/catfeeder/schedules`),
        fetch(`${API_BASE_URL}/api/catfeeder/feed/history`),
      ]);
      const espData = await espRes.json();
      const schedData = await schedRes.json();
      const histData = await histRes.json();

      setEspStatus(espData?.ip ? "connected" : "not connected");
      setSchedules(Array.isArray(schedData) ? schedData : []);

      const today = new Date().toDateString();
      const todayHistory = (Array.isArray(histData) ? histData : []).filter(
        (h) => new Date(h.timestamp).toDateString() === today
      );
      setHistory(todayHistory);
    } catch (e) {
      setEspStatus("not connected");
      console.error("Fetch feeder data error:", e);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  };

  const handleManualFeed = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/catfeeder/feed/manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portion: selectedPorsi }),
      });
      if (res.ok) {
        Alert.alert("Mantap!", `Makan ${selectedPorsi} porsi dikirim`);
        const histRes = await fetch(`${API_BASE_URL}/api/catfeeder/feed/history`);
        const histData = await histRes.json();
        const today = new Date().toDateString();
        setHistory(
          (Array.isArray(histData) ? histData : []).filter(
            (h) => new Date(h.timestamp).toDateString() === today
          )
        );
      } else {
        Alert.alert("Gagal", "ESP32 tidak merespons");
      }
    } catch {
      Alert.alert("Error", "Tidak bisa konek ke server");
    }
  };

  const handleToggle = async (id, currentActive) => {
    await fetch(`${API_BASE_URL}/api/catfeeder/schedules/${id}/toggle`, {
      method: "PATCH",
    });
    setSchedules((prev) =>
      prev.map((s) => (s.id === id ? { ...s, active: !currentActive } : s))
    );
  };

  const handleDelete = (id) => {
    Alert.alert("Hapus Jadwal?", "Yakin mau hapus?", [
      { text: "Batal", style: "cancel" },
      {
        text: "Hapus",
        style: "destructive",
        onPress: async () => {
          await fetch(`${API_BASE_URL}/api/catfeeder/schedules/${id}`, {
            method: "DELETE",
          });
          setSchedules((prev) => prev.filter((s) => s.id !== id));
        },
      },
    ]);
  };

  const handleAddSchedule = async () => {
    if (!newJam.match(/^\d{2}:\d{2}$/)) {
      Alert.alert("Format jam salah", "Pakai format HH:MM, contoh: 08:00");
      return;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/catfeeder/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ time: newJam, portion: newPorsi }),
      });
      const newSched = await res.json();
      setSchedules((prev) => [...prev, newSched]);
      setModalVisible(false);
      setNewJam("");
      setNewPorsi(1);
    } catch {
      Alert.alert("Error", "Gagal tambah jadwal");
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
      }
    >
      <Text style={styles.pageTitle}>FEEDER</Text>

      {/* ESP Status */}
      <View style={[styles.card, { backgroundColor: "#FFB347" }]}>
        <Text style={styles.label}>STATUS ESP32</Text>
        <View style={styles.row}>
          <View
            style={[
              styles.dot,
              { backgroundColor: espStatus === "connected" ? "#111" : "#888" },
            ]}
          />
          <Text style={styles.statusText}>{espStatus ?? "mengecek..."}</Text>
        </View>
      </View>

      {/* Pilih Porsi */}
      <View style={styles.card}>
        <Text style={styles.label}>PILIH PORSI</Text>
        <View style={styles.porsiRow}>
          {PORSI_OPTIONS.map((p) => (
            <TouchableOpacity
              key={p}
              style={[styles.porsiBtn, selectedPorsi === p && styles.porsiBtnActive]}
              onPress={() => setSelectedPorsi(p)}
              activeOpacity={0.8}
            >
              <Text style={[styles.porsiBtnText, selectedPorsi === p && styles.porsiBtnTextActive]}>
                {p}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Jadwal */}
      <View style={[styles.card, { backgroundColor: "#FFE566" }]}>
        <View style={styles.schedHeader}>
          <Text style={styles.label}>JADWAL</Text>
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setModalVisible(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.addBtnText}>+ TAMBAH</Text>
          </TouchableOpacity>
        </View>

        {schedules.length === 0 ? (
          <Text style={styles.mutedText}>Belum ada jadwal</Text>
        ) : (
          schedules.map((s) => (
            <View key={s.id} style={styles.schedItem}>
              <View>
                <Text style={styles.schedTime}>{s.time}</Text>
                <Text style={styles.schedPorsi}>{s.portion} porsi</Text>
              </View>
              <View style={styles.schedActions}>
                <View style={[styles.badge, { backgroundColor: s.active ? "#111" : "#aaa" }]}>
                  <Text style={styles.badgeText}>{s.active ? "AKTIF" : "NONAKTIF"}</Text>
                </View>
                <TouchableOpacity style={styles.iconBtn} onPress={() => handleToggle(s.id, s.active)}>
                  <Text style={styles.iconBtnText}>{s.active ? "⏸" : "▶"}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.iconBtn, { backgroundColor: "#ffeeee" }]}
                  onPress={() => handleDelete(s.id)}
                >
                  <Text style={styles.iconBtnText}>✕</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Big button */}
      <TouchableOpacity
        style={[styles.bigButton, { backgroundColor: "#FFB347" }]}
        onPress={handleManualFeed}
        activeOpacity={0.8}
      >
        <Text style={styles.bigButtonText}>KASIH MAKAN 🐱</Text>
      </TouchableOpacity>

      {/* Feed History */}
      <View style={styles.card}>
        <View style={styles.schedHeader}>
          <Text style={styles.label}>RIWAYAT HARI INI</Text>
          <Text style={styles.histTotal}>
            {history.reduce((sum, h) => sum + (h.portion ?? 0), 0)} porsi total
          </Text>
        </View>

        {history.length === 0 ? (
          <Text style={styles.mutedText}>Belum ada feeding hari ini</Text>
        ) : (
          [...history].reverse().map((h, i) => (
            <View key={h.id ?? i} style={styles.histItem}>
              <View
                style={[
                  styles.histTypeBadge,
                  { backgroundColor: h.type === "manual" ? "#FFB347" : "#B8F0C8" },
                ]}
              >
                <Text style={styles.histTypeText}>
                  {h.type === "manual" ? "MANUAL" : "JADWAL"}
                </Text>
              </View>
              <Text style={styles.histPorsi}>{h.portion} porsi</Text>
              <Text style={styles.histTime}>
                {new Date(h.timestamp).toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Text>
            </View>
          ))
        )}
      </View>

      {/* Modal tambah jadwal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>TAMBAH JADWAL</Text>

            <Text style={styles.label}>JAM (HH:MM)</Text>
            <TextInput
              style={styles.input}
              placeholder="08:00"
              placeholderTextColor="#999"
              value={newJam}
              onChangeText={setNewJam}
              keyboardType="numeric"
              maxLength={5}
            />

            <Text style={styles.label}>PORSI</Text>
            <View style={styles.porsiRow}>
              {PORSI_OPTIONS.map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[styles.porsiBtn, newPorsi === p && styles.porsiBtnActive]}
                  onPress={() => setNewPorsi(p)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.porsiBtnText, newPorsi === p && styles.porsiBtnTextActive]}>
                    {p}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: "#FFB347" }]}
                onPress={handleAddSchedule}
              >
                <Text style={styles.modalBtnText}>SIMPAN</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: "#eee" }]}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.modalBtnText}>BATAL</Text>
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
  content: { padding: 16, paddingBottom: 40 },
  pageTitle: {
    fontFamily: mono,
    fontSize: 24,
    fontWeight: "800",
    color: "#111",
    marginBottom: 12,
    letterSpacing: 3,
  },
  card: {
    backgroundColor: "#fff",
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 8,
    padding: 14,
    marginBottom: 12,
    shadowColor: "#111",
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 3,
  },
  label: {
    fontFamily: mono,
    fontSize: 10,
    fontWeight: "700",
    color: "#555",
    letterSpacing: 2,
    marginBottom: 8,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { fontFamily: mono, fontSize: 14, color: "#111", fontWeight: "700" },
  porsiRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  porsiBtn: {
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 6,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  porsiBtnActive: { backgroundColor: "#FFE566" },
  porsiBtnText: { fontFamily: mono, fontSize: 16, fontWeight: "700", color: "#111" },
  porsiBtnTextActive: { color: "#111" },
  schedHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  addBtn: {
    backgroundColor: "#111",
    borderRadius: 4,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  addBtnText: { fontFamily: mono, fontSize: 11, fontWeight: "700", color: "#FFE566" },
  schedItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    borderTopWidth: 1.5,
    borderTopColor: "#111",
    marginTop: 6,
  },
  schedTime: { fontFamily: mono, fontSize: 20, fontWeight: "800", color: "#111" },
  schedPorsi: { fontFamily: mono, fontSize: 12, color: "#555" },
  schedActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  badge: { borderRadius: 4, paddingVertical: 3, paddingHorizontal: 8 },
  badgeText: {
    fontFamily: mono,
    fontSize: 9,
    fontWeight: "700",
    color: "#fff",
    letterSpacing: 1,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderWidth: 2,
    borderColor: "#111",
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  iconBtnText: { fontSize: 14 },
  mutedText: { fontFamily: mono, fontSize: 13, color: "#888", fontStyle: "italic" },
  histTotal: { fontFamily: mono, fontSize: 11, fontWeight: "700", color: "#FFB347", letterSpacing: 1 },
  histItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1.5,
    borderTopColor: "#111",
    marginTop: 6,
  },
  histTypeBadge: {
    borderRadius: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderWidth: 1.5,
    borderColor: "#111",
  },
  histTypeText: {
    fontFamily: mono,
    fontSize: 9,
    fontWeight: "700",
    color: "#111",
    letterSpacing: 1,
  },
  histPorsi: { fontFamily: mono, fontSize: 14, fontWeight: "700", color: "#111", flex: 1 },
  histTime: { fontFamily: mono, fontSize: 13, color: "#555" },
  bigButton: {
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 10,
    paddingVertical: 18,
    alignItems: "center",
    marginBottom: 12,
    shadowColor: "#111",
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 3,
  },
  bigButtonText: { fontFamily: mono, fontSize: 20, fontWeight: "800", color: "#111", letterSpacing: 2 },
  input: {
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 6,
    padding: 10,
    fontFamily: mono,
    fontSize: 16,
    color: "#111",
    marginBottom: 14,
    backgroundColor: "#fff",
  },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: "#F5F0E8",
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderRightWidth: 2.5,
    borderColor: "#111",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 24,
  },
  modalTitle: {
    fontFamily: mono,
    fontSize: 18,
    fontWeight: "800",
    color: "#111",
    marginBottom: 16,
    letterSpacing: 2,
  },
  modalButtons: { flexDirection: "row", gap: 12, marginTop: 16 },
  modalBtn: {
    flex: 1,
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  modalBtnText: { fontFamily: mono, fontSize: 14, fontWeight: "700", color: "#111", letterSpacing: 1 },
});