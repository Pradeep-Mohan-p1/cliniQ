const express = require('express');
const router = express.Router();
const Patient = require('../models/Patient');
const Session = require('../models/Session');
const { classifyTriage } = require('../services/triageService');
const { sendConfirmationEmail } = require('../services/emailService');

// Helper to retrieve or create today's session
async function getTodaySession() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  try {
    let session = await Session.findOne({ date: today });
    if (!session) {
      session = new Session({ date: today });
      await session.save();
    }
    return session;
  } catch (err) {
    // Handle race condition on session creation
    if (err.code === 11000) {
      return await Session.findOne({ date: today });
    }
    throw err;
  }
}

// GET /api/patients/queue - Get full waiting queue sorted by priority and token
router.get('/queue', async (req, res) => {
  try {
    // Find all patients registered today who are "waiting" or "serving"
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const patients = await Patient.find({
      addedAt: { $gte: today },
      status: { $in: ['waiting', 'serving'] }
    });

    // Custom sorting: "serving" is always first.
    // Among "waiting" patients, sort: urgent -> moderate -> normal.
    // Within each triage level, sort by token ascending.
    patients.sort((a, b) => {
      if (a.status === 'serving') return -1;
      if (b.status === 'serving') return 1;

      const priorityMap = { urgent: 1, moderate: 2, normal: 3 };
      const priorityA = priorityMap[a.triage] || 3;
      const priorityB = priorityMap[b.triage] || 3;

      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
      return a.token - b.token;
    });

    res.json(patients);
  } catch (error) {
    console.error(`Error fetching queue: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// POST /api/patients/add - Add new patient, assign token
router.post('/add', async (req, res) => {
  try {
    const { name, age, phone, email, complaint } = req.body;
    let { triage, triageReason } = req.body;

    if (!name || !age || !phone || !complaint) {
      return res.status(400).json({ error: 'Name, Age, Phone, and Complaint are required.' });
    }

    const session = await getTodaySession();

    // Auto-triage if not provided by the client
    if (!triage) {
      const triageResult = await classifyTriage(name, age, complaint);
      triage = triageResult.level;
      triageReason = triageResult.reason;
    }

    // Auto-increment token: find highest token for today
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const highestTokenPatient = await Patient.findOne({
      addedAt: { $gte: today }
    }).sort({ token: -1 });

    const token = highestTokenPatient ? highestTokenPatient.token + 1 : 1;

    // Create temp patient document to figure out sorted index & wait minutes
    const tempPatient = new Patient({
      token,
      name,
      age,
      phone,
      email,
      complaint,
      triage,
      triageReason,
      status: 'waiting',
      addedAt: new Date()
    });

    // Fetch existing waiting patients to determine position
    const waitingPatients = await Patient.find({
      addedAt: { $gte: today },
      status: 'waiting'
    });

    // Append and sort
    const testQueue = [...waitingPatients, tempPatient];
    testQueue.sort((a, b) => {
      const priorityMap = { urgent: 1, moderate: 2, normal: 3 };
      const priorityA = priorityMap[a.triage] || 3;
      const priorityB = priorityMap[b.triage] || 3;

      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
      return a.token - b.token;
    });

    const index = testQueue.findIndex(p => p.token === token);
    const avgConsult = session.avgConsultMinutes || 7;
    const estWait = (index + 1) * avgConsult;
    
    tempPatient.estimatedWaitMinutes = estWait;

    // Save actual patient
    const savedPatient = await tempPatient.save();

    // Trigger confirmation email asynchronously
    if (email) {
      sendConfirmationEmail(email, token, name, estWait).catch(err => 
        console.error(`Async email confirmation failed: ${err.message}`)
      );
    }

    // Emit Socket.io update through express app socket reference if available
    const io = req.app.get('io');
    if (io) {
      // Re-fetch full sorted queue for socket payload
      const fullQueue = await Patient.find({
        addedAt: { $gte: today },
        status: { $in: ['waiting', 'serving'] }
      });
      fullQueue.sort((a, b) => {
        if (a.status === 'serving') return -1;
        if (b.status === 'serving') return 1;
        const priorityMap = { urgent: 1, moderate: 2, normal: 3 };
        return (priorityMap[a.triage] - priorityMap[b.triage]) || (a.token - b.token);
      });

      const waitingCount = fullQueue.filter(p => p.status === 'waiting').length;

      io.emit('queue_updated', {
        queue: fullQueue,
        currentToken: session.currentServingToken,
        currentName: session.currentServingName,
        avgConsultMin: session.avgConsultMinutes,
        servedCount: session.totalServed,
        waitingCount
      });
    }

    res.status(201).json(savedPatient);
  } catch (error) {
    console.error(`Error adding patient: ${error.message}`);
    res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
});

// GET /api/patients/track/:token - Retrieve details for a specific patient token registered today
router.get('/track/:token', async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const patient = await Patient.findOne({
      token: Number(req.params.token),
      addedAt: { $gte: today }
    });

    if (!patient) {
      return res.status(404).json({ error: 'Patient token not found.' });
    }

    res.json(patient);
  } catch (error) {
    console.error(`Error tracking token: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// GET /api/patients/status/:token - Alias for tracking status
router.get('/status/:token', async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const patient = await Patient.findOne({
      token: Number(req.params.token),
      addedAt: { $gte: today }
    });

    if (!patient) {
      return res.status(404).json({ error: 'Patient token not found.' });
    }

    res.json(patient);
  } catch (error) {
    console.error(`Error tracking status: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

module.exports = router;
