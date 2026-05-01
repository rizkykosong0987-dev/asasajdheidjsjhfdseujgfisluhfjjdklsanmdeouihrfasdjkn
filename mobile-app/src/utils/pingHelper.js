// src/utils/pingHelper.js
// PERUBAHAN: fallback endpoint sekarang /api/vibrate/ping-fallback
import { getSocket } from '../socket';
import { getServerUrl } from '../config';

const PING_TIMEOUT_MS = 6000;

export const sendPing = async (toUserId, fromUser, customMessage = null) => {
  if (!toUserId) return { method: 'none', success: false, error: 'toUserId is required' };

  const socket = getSocket();

  if (socket?.connected) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        socket.off('ping_ack', onAck);
        socket.off('ping_error', onError);
        resolve({ method: 'socket', success: true, confirmed: false });
      }, PING_TIMEOUT_MS);

      const onAck   = () => { clearTimeout(timer); socket.off('ping_error', onError); resolve({ method: 'socket', success: true, confirmed: true }); };
      const onError = (msg) => { clearTimeout(timer); socket.off('ping_ack', onAck); resolve({ method: 'socket', success: false, error: msg }); };

      socket.once('ping_ack', onAck);
      socket.once('ping_error', onError);
      socket.emit('ping', { from: fromUser.userId, to: toUserId, ...(customMessage && { customMessage }) });
    });
  }

  // Fallback FCM — endpoint baru
  try {
    const serverUrl = await getServerUrl();
    if (!serverUrl) throw new Error('Server URL tidak tersedia');

    const response = await fetch(`${serverUrl}/api/vibrate/ping-fallback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: fromUser.userId, fromName: fromUser.name, to: toUserId, ...(customMessage && { customMessage }) }),
    });

    const result = await response.json();
    if (result.success) return { method: 'fcm', success: true, messageId: result.messageId };
    throw new Error(result.error || 'Server gagal kirim FCM');
  } catch (error) {
    return { method: 'fcm', success: false, error: error.message };
  }
};