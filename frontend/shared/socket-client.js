/**
 * Returns a configured Socket.io client instance.
 * Assumes the socket.io client script is loaded from `/socket.io/socket.io.js` in the HTML.
 */
export function initializeSocket() {
  if (typeof io === 'undefined') {
    console.warn('Socket.io library not detected. Dynamic real-time sync will be disabled.');
    return {
      on: () => {},
      emit: () => {},
      connected: false
    };
  }
  
  const socket = io();
  
  socket.on('connect', () => {
    console.log('[Socket] Connected to ClinicQ real-time backend.');
  });
  
  socket.on('disconnect', () => {
    console.warn('[Socket] Disconnected from ClinicQ real-time backend.');
  });
  
  return socket;
}
