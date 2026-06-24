require('dotenv').config();

// Override system DNS servers to allow SRV lookup resolution for MongoDB Atlas
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
  console.log('[DNS] Custom public DNS servers initialized (8.8.8.8, 1.1.1.1).');
} catch (err) {
  console.warn('[DNS Warning] Failed to configure custom DNS resolvers:', err.message);
}

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');

const patientsRouter = require('./routes/patients');
const queueRouter = require('./routes/queue');
const notifyRouter = require('./routes/notify');
const triageRouter = require('./routes/triage');
const setupQueueSocket = require('./socket/queueSocket');

const app = express();
const server = http.createServer(app);

// Initialize Socket.io
const io = socketIo(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  }
});

// Save socket instance on app context to make it accessible in router layers
app.set('io', io);

// Middleware configurations
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend assets
app.use(express.static(path.join(__dirname, '../frontend')));

// Mount API Routers
app.use('/api/patients', patientsRouter);
app.use('/api/queue', queueRouter);
app.use('/api/notify', notifyRouter);
app.use('/api/triage', triageRouter);

// Frontend Page Routing
app.get('/receptionist', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/receptionist/index.html'));
});

app.get('/patient', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/patient/index.html'));
});

app.get('/monitor', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/monitor/index.html'));
});

// Default Redirect to Receptionist dashboard
app.get('/', (req, res) => {
  res.redirect('/receptionist');
});

// Configure Socket.io connections
setupQueueSocket(io);

// Connect to MongoDB
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/clinicq';
console.log(`Connecting to MongoDB at: ${mongoUri}`);

mongoose.set('bufferCommands', false);
mongoose.connect(mongoUri)
  .then(() => {
    console.log('[Mongoose] Connected to MongoDB database successfully.');
  })
  .catch((err) => {
    console.error(`\n======================================================\n[Mongoose DB Error] MongoDB Connection Failed: ${err.message}\nEnsure MongoDB is running locally or check MONGODB_URI in your .env!\n======================================================\n`);
  });

// Catch-all 404 handler for API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[Global Server Error]', err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

// Start Server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`ClinicQ Queue Manager active at http://localhost:${PORT}`);
  console.log(`Receptionist: http://localhost:${PORT}/receptionist`);
  console.log(`Patient View: http://localhost:${PORT}/patient`);
  console.log(`======================================================\n`);
});
