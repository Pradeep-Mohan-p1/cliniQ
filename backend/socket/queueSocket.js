/**
 * Sets up Socket.io connections and room memberships.
 * 
 * @param {import('socket.io').Server} io
 */
module.exports = function(io) {
  io.on('connection', (socket) => {
    console.log(`[Socket Connected] ID: ${socket.id}`);

    // Receptionist screen registers for real-time controls
    socket.on('join_receptionist', () => {
      socket.join('receptionists');
      console.log(`[Socket Join] Receptionist joined. Socket ID: ${socket.id}`);
    });

    // Patient screen registers for queue status tracking
    socket.on('join_patient', () => {
      socket.join('patients');
      console.log(`[Socket Join] Patient joined. Socket ID: ${socket.id}`);
    });

    socket.on('disconnect', () => {
      console.log(`[Socket Disconnected] ID: ${socket.id}`);
    });
  });
};
