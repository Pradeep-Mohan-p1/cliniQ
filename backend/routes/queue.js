const express = require('express');
const router = express.Router();
const Patient = require('../models/Patient');
const Session = require('../models/Session');
const { sendSMS, sendWhatsApp } = require('../services/smsService');
const { sendAlmostNextEmail } = require('../services/emailService');

// Helper to retrieve today's session
async function getTodaySession() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let session = await Session.findOne({ date: today });
  if (!session) {
    session = new Session({ date: today });
    await session.save();
  }
  return session;
}

// Helper to broadcast socket update
async function broadcastQueueUpdate(req, session) {
  const io = req.app.get('io');
  if (!io) return;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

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

// Background handler for sending SMS/Email to position 2 patient
async function notifyPositionTwoPatient(req, currentServingToken, avgConsultMin) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Get current sorted waiting patients
  const waitingPatients = await Patient.find({
    addedAt: { $gte: today },
    status: 'waiting'
  });

  waitingPatients.sort((a, b) => {
    const priorityMap = { urgent: 1, moderate: 2, normal: 3 };
    return (priorityMap[a.triage] - priorityMap[b.triage]) || (a.token - b.token);
  });

  // Position 2 corresponds to index 1 in the zero-indexed waiting list
  if (waitingPatients.length > 1) {
    const p2 = waitingPatients[1];
    if (!p2.notificationSent) {
      // Calculate estimated wait for position 2
      const waitMin = 2 * avgConsultMin;

      // Run notification block asynchronously to prevent blocking call-next response
      (async () => {
        let sent = false;
        let method = '';
        
        try {
          if (p2.phone) {
            method = 'sms';
            const res = await sendSMS(p2.phone, p2.token, p2.name, waitMin);
            if (res.success) sent = true;

            // Trigger WhatsApp alert in parallel
            sendWhatsApp(p2.phone, p2.token, p2.name, waitMin)
              .then(waRes => {
                p2.whatsappSent = waRes.success;
                p2.whatsappFailed = !waRes.success;
                p2.save().then(() => {
                  getTodaySession().then(freshSession => {
                    broadcastQueueUpdate(req, freshSession);
                  });
                });
                const io = req.app.get('io');
                if (io && waRes.success) {
                  io.emit('patient_notified', { token: p2.token, channel: 'whatsapp' });
                }
              }).catch(err => console.error(`Error sending background WhatsApp: ${err.message}`));
          } else if (p2.email) {
            method = 'email';
            const res = await sendAlmostNextEmail(p2.email, p2.token, p2.name, currentServingToken, waitMin);
            if (res.success) sent = true;
          }
        } catch (err) {
          console.error(`Error sending background alert for token #${p2.token}: ${err.message}`);
        }

        try {
          if (sent) {
            p2.notificationSent = true;
            p2.smsDeliveryFailed = false;
            console.log(`[ALERT SUCCESS] Notified token #${p2.token} via ${method}`);
          } else {
            p2.smsDeliveryFailed = true;
            console.warn(`[ALERT FAILURE] Could not notify token #${p2.token}`);
          }
          await p2.save();

          // Broadcast again to reflect notificationSent or smsDeliveryFailed updates on the UI
          const session = await getTodaySession();
          await broadcastQueueUpdate(req, session);

          // Emit notification socket event
          const io = req.app.get('io');
          if (io && sent) {
            io.emit('patient_notified', { token: p2.token, channel: method });
          }
        } catch (dbErr) {
          console.error(`Error updating patient notification status: ${dbErr.message}`);
        }
      })();
    }
  }
}

// POST /api/queue/call-next - Call next patient
router.post('/call-next', async (req, res) => {
  try {
    const session = await getTodaySession();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Get sorted waiting patients
    const waitingPatients = await Patient.find({
      addedAt: { $gte: today },
      status: 'waiting'
    });

    if (waitingPatients.length === 0) {
      return res.status(400).json({ error: 'Queue is empty.' });
    }

    waitingPatients.sort((a, b) => {
      const priorityMap = { urgent: 1, moderate: 2, normal: 3 };
      return (priorityMap[a.triage] - priorityMap[b.triage]) || (a.token - b.token);
    });

    const nextPatient = waitingPatients[0];

    // 1. If someone is currently serving, mark them as served & calculate elapsed time
    const currentServingPatient = await Patient.findOne({
      addedAt: { $gte: today },
      status: 'serving'
    });

    if (currentServingPatient) {
      currentServingPatient.status = 'served';
      currentServingPatient.servedAt = new Date();
      await currentServingPatient.save();

      // Calculate elapsed consult time since lastCallTime
      if (session.lastCallTime) {
        const elapsedMin = (Date.now() - new Date(session.lastCallTime).getTime()) / 60000;
        // Filter out extreme noise: only count if between 1 min and 90 mins
        if (elapsedMin > 1 && elapsedMin < 90) {
          session.consultTimeLogs.push(Math.round(elapsedMin * 10) / 10);
          
          // Keep only the last 10 logs for calculating the rolling average
          if (session.consultTimeLogs.length > 10) {
            session.consultTimeLogs.shift();
          }

          // Calculate average if we have at least 3 logs, else keep default
          if (session.consultTimeLogs.length >= 3) {
            const sum = session.consultTimeLogs.reduce((a, b) => a + b, 0);
            session.avgConsultMinutes = Math.round((sum / session.consultTimeLogs.length) * 10) / 10;
          }
        }
      }
    }

    // 2. Set next patient to serving
    nextPatient.status = 'serving';
    nextPatient.calledAt = new Date();
    await nextPatient.save();

    // 3. Update session states (utilizing Mongoose Optimistic Locking)
    session.currentServingToken = nextPatient.token;
    session.currentServingName = nextPatient.name;
    session.lastCallTime = new Date();
    session.totalServed += 1;

    try {
      await session.save();
    } catch (versionError) {
      if (versionError.name === 'VersionError') {
        console.warn('[CONCURRENCY ALERT] Optimistic locking conflict prevented double-call.');
        return res.status(409).json({ error: 'Queue conflict. Another receptionist call-next operation took precedence. Please retry.' });
      }
      throw versionError;
    }

    // Determine preview patient (the one who is now at position 1 / index 0 in updated waiting queue)
    const updatedWaiting = await Patient.find({
      addedAt: { $gte: today },
      status: 'waiting'
    });
    updatedWaiting.sort((a, b) => {
      const priorityMap = { urgent: 1, moderate: 2, normal: 3 };
      return (priorityMap[a.triage] - priorityMap[b.triage]) || (a.token - b.token);
    });

    const previewPatient = updatedWaiting[0] || null;

    // 4. Emit custom socket event for verbal announcements
    const io = req.app.get('io');
    if (io) {
      io.emit('token_called', {
        token: nextPatient.token,
        name: nextPatient.name,
        nextToken: previewPatient ? previewPatient.token : null,
        nextName: previewPatient ? previewPatient.name : ''
      });
    }

    // 5. Broadcast general queue update
    await broadcastQueueUpdate(req, session);

    // 6. Asynchronously trigger warnings for position-2 patient
    notifyPositionTwoPatient(req, nextPatient.token, session.avgConsultMinutes);

    res.json({
      message: 'Called next patient successfully',
      currentServing: { token: nextPatient.token, name: nextPatient.name },
      session: {
        avgConsultMinutes: session.avgConsultMinutes,
        totalServed: session.totalServed
      }
    });

  } catch (error) {
    console.error(`Error in call-next: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// POST /api/queue/skip - Skip current serving patient
router.post('/skip', async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const servingPatient = await Patient.findOne({
      addedAt: { $gte: today },
      status: 'serving'
    });

    if (!servingPatient) {
      return res.status(400).json({ error: 'No patient is currently being served.' });
    }

    servingPatient.status = 'skipped';
    await servingPatient.save();

    const session = await getTodaySession();
    session.currentServingToken = null;
    session.currentServingName = '';
    // Reset last call time so the skipped duration doesn't skew next patient logs
    session.lastCallTime = null;
    await session.save();

    await broadcastQueueUpdate(req, session);

    res.json({ message: `Token #${servingPatient.token} has been skipped.` });
  } catch (error) {
    console.error(`Error in skip: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// GET /api/queue/status - Current status
router.get('/status', async (req, res) => {
  try {
    const session = await getTodaySession();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const queueLength = await Patient.countDocuments({
      addedAt: { $gte: today },
      status: 'waiting'
    });

    res.json({
      currentServingToken: session.currentServingToken,
      currentServingName: session.currentServingName,
      avgConsultMinutes: session.avgConsultMinutes,
      queueLength,
      totalServed: session.totalServed
    });
  } catch (error) {
    console.error(`Error fetching queue status: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// GET /api/session/stats - Current statistics
router.get('/stats', async (req, res) => {
  try {
    const session = await getTodaySession();
    res.json({
      avgConsultMinutes: session.avgConsultMinutes,
      totalServed: session.totalServed,
      logsCount: session.consultTimeLogs.length
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// POST /api/session/adjust - Manually adjust average consultation time
router.post('/adjust', async (req, res) => {
  try {
    const { minutes } = req.body;
    if (minutes === undefined || isNaN(minutes) || minutes <= 0) {
      return res.status(400).json({ error: 'Valid positive minutes required.' });
    }

    const session = await getTodaySession();
    session.avgConsultMinutes = Number(minutes);
    await session.save();

    await broadcastQueueUpdate(req, session);

    res.json({
      message: 'Consultation average adjusted successfully',
      avgConsultMinutes: session.avgConsultMinutes
    });
  } catch (error) {
    console.error(`Error adjusting stats: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

module.exports = router;
