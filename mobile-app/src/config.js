// src/config.js
import AsyncStorage from '@react-native-async-storage/async-storage';
import 'react-native-get-random-values';

const GIST_ID        = '1cfbcd376481a65c71ad3846aadb6133';
const GIST_FILENAME  = 'vibrateping-url.txt';
const FALLBACK_URL   = 'http://192.168.1.12:3000'; // ganti kalau IP berubah

export const getServerUrl = async () => {
  try {
    const res  = await fetch(`https://api.github.com/gists/${GIST_ID}`);
    const data = await res.json();
    const url  = data.files[GIST_FILENAME].content.trim();
    await AsyncStorage.setItem('@server_url', url);
    return url;
  } catch (e) {
    const cached = await AsyncStorage.getItem('@server_url');
    return cached || FALLBACK_URL;
  }
};

export const setServerUrl = async (url) => {
  await AsyncStorage.setItem('@server_url', url);
};

export const generateId = () => {
  try {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  } catch {
    const chars = 'abcdef0123456789';
    return Array.from({ length: 10 }, () =>
      chars[Math.floor(Math.random() * chars.length)]
    ).join('');
  }
};

export const getCatFeederUrl = async () => {
  const base = await getServerUrl();
  return base ? `${base}/api/catfeeder` : null;
};

export const API_BASE_URL = FALLBACK_URL;