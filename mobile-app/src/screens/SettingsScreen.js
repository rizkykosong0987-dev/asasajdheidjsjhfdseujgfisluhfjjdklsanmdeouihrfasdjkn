import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSocket, ensureConnected } from '../socket';
import { API_BASE_URL } from '../config';
import ConnectionBadge from '../components/ConnectionBadge';

const mono = Platform.OS === 'ios' ? 'Courier New' : 'monospace';

const COLORS = {
  bg: '#F5F0E8',
  border: '#111',
  settings: '#C8B8F8',
  black: '#111',
  white: '#FFFFFF',
  muted: '#666',
  danger: '#FF6B6B',
};

export default function SettingsScreen() {
  const [userId, setUserId] = useState('');
  const [currentName, setCurrentName] = useState('');
  const [newName, setNewName] = useState('');
  const [partnerId, setPartnerId] = useState('');
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);

  const socketRef = useRef(null);

  useEffect(() => {
    loadData();
  }, []);

  // Init socket setelah userId tersedia
  useEffect(() => {
    if (!userId) return;
    initSocket();
  }, [userId]);

  const initSocket = async () => {
    const socket = await ensureConnected(API_BASE_URL, userId, currentName, partnerId || null);
    if (socket) socketRef.current = socket;
  };

  const loadData = async () => {
    try {
      // FIX: baca dari 'userInfo' — konsisten dengan OnboardingScreen
      const raw = await AsyncStorage.getItem('userInfo');
      const userInfo = raw ? JSON.parse(raw) : {};

      if (userInfo.userId) setUserId(userInfo.userId);
      if (userInfo.name) {
        setCurrentName(userInfo.name);
        setNewName(userInfo.name);
      }

      const pid = await AsyncStorage.getItem('partnerId');
      if (pid) setPartnerId(pid);
    } catch (e) {
      console.error('loadData error:', e);
    }
  };

  const handleSaveName = useCallback(async () => {
    const trimmed = newName.trim();

    if (!trimmed) {
      Alert.alert('Nama kosong', 'Masukkan nama dulu ya.');
      return;
    }
    if (trimmed === currentName) {
      Alert.alert('Sama aja', 'Nama kamu belum berubah.');
      return;
    }
    if (trimmed.length < 2) {
      Alert.alert('Terlalu pendek', 'Nama minimal 2 karakter.');
      return;
    }

    setLoading(true);
    setSaved(false);

    try {
      // FIX: simpan ke 'userInfo' — bukan 'userName'
      const raw = await AsyncStorage.getItem('userInfo');
      const userInfo = raw ? JSON.parse(raw) : {};
      await AsyncStorage.setItem('userInfo', JSON.stringify({ ...userInfo, name: trimmed }));

      // Re-emit register dengan nama baru
      const socket = await ensureConnected(API_BASE_URL, userId, trimmed, partnerId || null);
      if (socket) {
        socketRef.current = socket;
        socket.emit('register', {
          userId,
          name: trimmed,
          partnerId: partnerId || undefined,
        });
      }

      setCurrentName(trimmed);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      console.error('handleSaveName error:', e);
      Alert.alert('Gagal', 'Tidak bisa simpan nama. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [newName, currentName, userId, partnerId]);

  const handleDisconnectPartner = useCallback(() => {
    if (!partnerId) {
      Alert.alert('Belum ada partner', 'Kamu belum connect ke siapapun.');
      return;
    }

    Alert.alert(
      'Putus koneksi?',
      'Ini akan menghapus partner ID dari device kamu. Partner kamu tidak otomatis diberitahu.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Putus',
          style: 'destructive',
          onPress: async () => {
            await AsyncStorage.removeItem('partnerId');
            setPartnerId('');

            const socket = getSocket();
            if (socket?.connected) {
              socket.emit('register', {
                userId,
                name: currentName,
                partnerId: undefined,
              });
            }

            Alert.alert('Done', 'Partner berhasil diputus.');
          },
        },
      ]
    );
  }, [partnerId, userId, currentName]);

  const nameChanged = newName.trim() !== currentName;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Header + Badge */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>SETTINGS</Text>
          <Text style={styles.headerSub}>Ubah info kamu di sini</Text>
          <ConnectionBadge socket={socketRef.current} />
        </View>

        {/* Card: Info Akun */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>INFO AKUN</Text>

          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>User ID</Text>
            <Text style={styles.infoVal} numberOfLines={1}>
              {userId || '—'}
            </Text>
          </View>

          <View style={[styles.infoRow, { marginBottom: 0 }]}>
            <Text style={styles.infoKey}>Partner ID</Text>
            <Text style={styles.infoVal} numberOfLines={1}>
              {partnerId || 'Belum connect'}
            </Text>
          </View>
        </View>

        {/* Card: Ganti Nama */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>GANTI NAMA</Text>

          <Text style={styles.fieldLabel}>Nama sekarang</Text>
          <View style={styles.currentNameBox}>
            <Text style={styles.currentNameText}>{currentName || '—'}</Text>
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Nama baru</Text>
          <TextInput
            style={styles.input}
            value={newName}
            onChangeText={setNewName}
            placeholder="Tulis nama baru..."
            placeholderTextColor={COLORS.muted}
            maxLength={30}
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={handleSaveName}
          />

          <TouchableOpacity
            style={[styles.btn, (!nameChanged || loading) && styles.btnDisabled]}
            onPress={handleSaveName}
            disabled={!nameChanged || loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color={COLORS.black} size="small" />
            ) : (
              <Text style={styles.btnText}>
                {saved ? '✓ TERSIMPAN' : 'SIMPAN NAMA'}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Card: Danger Zone */}
        {partnerId ? (
          <View style={[styles.card, styles.cardDanger]}>
            <Text style={[styles.cardLabel, { color: COLORS.danger }]}>
              DANGER ZONE
            </Text>
            <Text style={styles.dangerDesc}>
              Putus koneksi dengan partner kamu. Kamu bisa connect ulang kapanpun dari HomeScreen.
            </Text>
            <TouchableOpacity
              style={styles.btnDanger}
              onPress={handleDisconnectPartner}
              activeOpacity={0.8}
            >
              <Text style={styles.btnDangerText}>PUTUS PARTNER</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroll: {
    padding: 20,
    paddingTop: 16,
  },
  header: {
    marginBottom: 24,
    gap: 4,
  },
  headerTitle: {
    fontFamily: mono,
    fontSize: 28,
    fontWeight: '900',
    color: COLORS.black,
    letterSpacing: 2,
  },
  headerSub: {
    fontFamily: mono,
    fontSize: 13,
    color: COLORS.muted,
    marginBottom: 8,
  },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 2.5,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
    shadowColor: COLORS.black,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  },
  cardDanger: {
    borderColor: COLORS.danger,
    shadowColor: COLORS.danger,
  },
  cardLabel: {
    fontFamily: mono,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.muted,
    letterSpacing: 1.5,
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  infoKey: {
    fontFamily: mono,
    fontSize: 13,
    color: COLORS.muted,
    flex: 1,
  },
  infoVal: {
    fontFamily: mono,
    fontSize: 13,
    color: COLORS.black,
    fontWeight: '700',
    flex: 2,
    textAlign: 'right',
  },
  fieldLabel: {
    fontFamily: mono,
    fontSize: 12,
    color: COLORS.muted,
    marginBottom: 6,
  },
  currentNameBox: {
    backgroundColor: COLORS.bg,
    borderWidth: 2,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  currentNameText: {
    fontFamily: mono,
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.black,
  },
  input: {
    backgroundColor: COLORS.settings + '33',
    borderWidth: 2.5,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: mono,
    fontSize: 16,
    color: COLORS.black,
  },
  btn: {
    backgroundColor: COLORS.settings,
    borderWidth: 2.5,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 14,
    shadowColor: COLORS.black,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  },
  btnDisabled: {
    backgroundColor: '#E0E0E0',
    shadowOffset: { width: 1, height: 1 },
    elevation: 1,
  },
  btnText: {
    fontFamily: mono,
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.black,
    letterSpacing: 1,
  },
  dangerDesc: {
    fontFamily: mono,
    fontSize: 13,
    color: COLORS.muted,
    lineHeight: 18,
    marginBottom: 14,
  },
  btnDanger: {
    backgroundColor: COLORS.danger,
    borderWidth: 2.5,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    shadowColor: COLORS.black,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  },
  btnDangerText: {
    fontFamily: mono,
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.white,
    letterSpacing: 1,
  },
});