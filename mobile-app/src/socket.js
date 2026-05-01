import { io } from 'socket.io-client';

let socket = null;

export const initSocket = (serverUrl) => {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }
  socket = io(`${serverUrl}/vibrate`, {
    transports: ['websocket'],
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10000,
    timeout: 10000,
  });
  return socket;
};

export const getSocket = () => socket;

export const ensureConnected = async (serverUrl, userId, name, partnerId) => {
  if (socket?.connected) return socket;
  if (socket && !socket.connected) {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(null), 8000);
      socket.once('connect', () => {
        clearTimeout(timeout);
        socket.emit('register', { userId, name, partnerId });
        resolve(socket);
      });
      socket.connect();
    });
  }
  if (!serverUrl) return null;
  initSocket(serverUrl);
  return ensureConnected(serverUrl, userId, name, partnerId);
};