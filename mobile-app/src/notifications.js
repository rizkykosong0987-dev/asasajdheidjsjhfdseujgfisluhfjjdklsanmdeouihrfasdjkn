// src/notifications.js
// PERUBAHAN: registerPushToken sekarang hit /api/vibrate/register-token
// Sisanya identik dengan versi lama

import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform, Vibration } from 'react-native';

export const EXPO_PROJECT_ID   = '@jisatsu/radelfi';
export const FIREBASE_PROJECT_ID = 'radelfi';

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const { type, customSound } = notification.request.content.data || {};
    if (type === 'ping' && Platform.OS !== 'web') Vibration.vibrate([0, 300, 100, 300, 100, 300]);
    return { shouldShowAlert: true, shouldPlaySound: customSound !== 'silent', shouldSetBadge: false };
  },
});

export const setupNotificationListeners = (callbacks = {}) => {
  const { onPingReceived, onInviteReceived, onGeneric, onNotificationOpened } = callbacks;

  const receivedListener = Notifications.addNotificationReceivedListener((notification) => {
    const { type, fromName, from, inviteId, experienceId } = notification.request.content.data || {};
    if (experienceId && experienceId !== EXPO_PROJECT_ID) return;

    switch (type) {
      case 'ping':
        if (Platform.OS !== 'web') Vibration.vibrate([0, 300, 100, 300, 100, 300]);
        onPingReceived?.({ fromName: fromName || from, from, timestamp: Date.now(), via: 'fcm-received', notification });
        break;
      case 'invite':
        onInviteReceived?.({ inviteId, fromName: fromName || from, from, timestamp: Date.now(), notification });
        break;
      default:
        onGeneric?.(notification);
    }
  });

  const responseListener = Notifications.addNotificationResponseReceivedListener((response) => {
    const { type, fromName, from, inviteId } = response.notification.request.content.data || {};
    const actionId = response.actionIdentifier;
    const notificationData = response.notification.request.content.data;

    switch (type) {
      case 'ping':
        if (Platform.OS !== 'web') Vibration.vibrate([0, 200, 100, 200]);
        onPingReceived?.({ fromName: fromName || from, from, timestamp: Date.now(), via: 'fcm-tap', tapped: true, notification: response.notification });
        onNotificationOpened?.({ type: 'ping', data: notificationData });
        break;
      case 'invite':
        if (actionId === Notifications.AndroidActionIdentifier?.DEFAULT) {
          onInviteReceived?.({ inviteId, fromName: fromName || from, from, timestamp: Date.now(), tapped: true, notification: response.notification });
          onNotificationOpened?.({ type: 'invite', data: notificationData });
        }
        break;
      default:
        onNotificationOpened?.({ type: 'generic', data: notificationData });
    }
  });

  return () => { receivedListener.remove(); responseListener.remove(); };
};

export const setupNotifications = async () => {
  if (!Device.isDevice) return false;

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return false;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('radelfi-ping', {
      name: 'Radelfi Ping', importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 300, 100, 300, 100, 300], sound: 'default',
      enableVibrate: true, enableLights: true, lightColor: '#c9a96e',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC, bypassDnd: true,
    });
    await Notifications.setNotificationChannelAsync('radelfi-invite', {
      name: 'Radelfi Undangan', importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 100, 250], sound: 'default', enableVibrate: true,
    });
    await Notifications.setNotificationChannelAsync('radelfi-default', {
      name: 'Radelfi', importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200], sound: 'default',
    });
  }
  return true;
};

export const sendLocalNotification = async (title, body, options = {}) => {
  const { type = 'default', data = {}, sound = 'default' } = options;
  const channelId = Platform.OS === 'android'
    ? (type === 'ping' ? 'radelfi-ping' : type === 'invite' ? 'radelfi-invite' : 'radelfi-default')
    : undefined;

  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound, data: { type, ...data }, ...(channelId && { channelId }) },
    trigger: null,
  });
};

export const getPushToken = async () => {
  if (!Device.isDevice) return null;
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return null;

  const easProjectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!easProjectId) return null;

  try {
    const token = await Notifications.getDevicePushTokenAsync({ projectId: easProjectId });
    return { type: token.type, data: token.data };
  } catch (e) {
    return null;
  }
};

// PERUBAHAN: endpoint sekarang /api/vibrate/register-token
export const registerPushToken = async (serverUrl, userId, tokenInfo) => {
  if (!serverUrl || !userId || !tokenInfo?.data) return false;

  try {
    const response = await fetch(`${serverUrl}/api/vibrate/register-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        fcmToken: tokenInfo.data,
        platform: tokenInfo.type === 'fcm' ? 'android' : 'ios',
      }),
    });
    const result = await response.json();
    return result.ok === true;
  } catch (e) {
    return false;
  }
};