import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../config';

export default function OnboardingScreen({ onDone }) {
  const [name, setName] = useState('');

  const handleMasuk = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('Eh', 'Nama dulu dong');
      return;
    }

    const userId = generateId();
    await AsyncStorage.setItem('userInfo', JSON.stringify({ name: trimmed, userId }));
    onDone({ name: trimmed, userId });
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.card}>
        <Text style={styles.title}>HALO!</Text>
        <Text style={styles.sub}>Siapa nama kamu?</Text>
        <TextInput
          style={styles.input}
          placeholder="ketik nama..."
          placeholderTextColor="#999"
          value={name}
          onChangeText={setName}
          onSubmitEditing={handleMasuk}
          returnKeyType="done"
          autoFocus
        />
        <TouchableOpacity style={styles.button} onPress={handleMasuk} activeOpacity={0.8}>
          <Text style={styles.buttonText}>MASUK</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F0E8',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    backgroundColor: '#FFE566',
    borderWidth: 2.5,
    borderColor: '#111',
    borderRadius: 8,
    padding: 28,
    shadowColor: '#111',
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  },
  title: {
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    fontSize: 36,
    fontWeight: '800',
    color: '#111',
    marginBottom: 8,
  },
  sub: {
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    fontSize: 16,
    color: '#333',
    marginBottom: 20,
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 2.5,
    borderColor: '#111',
    borderRadius: 8,
    padding: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    fontSize: 16,
    color: '#111',
    marginBottom: 16,
  },
  button: {
    backgroundColor: '#111',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    fontSize: 18,
    fontWeight: '800',
    color: '#FFE566',
    letterSpacing: 2,
  },
});
