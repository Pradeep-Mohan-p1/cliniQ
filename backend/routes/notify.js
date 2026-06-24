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
  return await Session.findOne({ date: today });
}

// POST /api/notify/sms - Manual SMS trigger
router.post('/sms', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token is required.' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const patient = await Patient.findOne({
      token: Number(token),
      addedAt: { $gte: today }
    });

    if (!patient) return res.status(404).json({ error: `Patient with token #${token} not found for today.` });
    if (!patient.phone) return res.status(400).json({ error: 'Patient does not have a phone number registered.' });

    const session = await getTodaySession();
    const avgWait = session ? session.avgConsultMinutes : 7;

    const result = await sendSMS(patient.phone, patient.token, patient.name, avgWait);

    if (result.success) {
      patient.notificationSent = true;
      patient.smsDeliveryFailed = false;
      await patient.save();

      const io = req.app.get('io');
      if (io) {
        io.emit('patient_notified', { token: patient.token, channel: 'sms' });
      }

      return res.json({ message: `SMS sent successfully to token #${token}.`, patient });
    } else {
      patient.smsDeliveryFailed = true;
      await patient.save();
      return res.status(500).json({ error: `SMS failed: ${result.error}`, patient });
    }
  } catch (error) {
    console.error(`Error sending manual SMS: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// POST /api/notify/email - Manual Email trigger
router.post('/email', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token is required.' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const patient = await Patient.findOne({
      token: Number(token),
      addedAt: { $gte: today }
    });

    if (!patient) return res.status(404).json({ error: `Patient with token #${token} not found for today.` });
    if (!patient.email) return res.status(400).json({ error: 'Patient does not have an email registered.' });

    const session = await getTodaySession();
    const currentServing = session ? session.currentServingToken : null;
    const avgWait = session ? session.avgConsultMinutes : 7;

    const result = await sendAlmostNextEmail(patient.email, patient.token, patient.name, currentServing, avgWait);

    if (result.success) {
      patient.notificationSent = true;
      await patient.save();

      const io = req.app.get('io');
      if (io) {
        io.emit('patient_notified', { token: patient.token, channel: 'email' });
      }

      return res.json({ message: `Email sent successfully to token #${token}.`, patient });
    } else {
      return res.status(500).json({ error: `Email failed: ${result.error}`, patient });
    }
  } catch (error) {
    console.error(`Error sending manual Email: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// POST /api/notify/whatsapp - Manual WhatsApp trigger
router.post('/whatsapp', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token is required.' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const patient = await Patient.findOne({
      token: Number(token),
      addedAt: { $gte: today }
    });

    if (!patient) return res.status(404).json({ error: `Patient with token #${token} not found for today.` });
    if (!patient.phone) return res.status(400).json({ error: 'Patient does not have a phone number registered.' });

    const session = await getTodaySession();
    const avgWait = session ? session.avgConsultMinutes : 7;

    const result = await sendWhatsApp(patient.phone, patient.token, patient.name, avgWait);

    if (result.success) {
      patient.whatsappSent = true;
      patient.whatsappFailed = false;
      await patient.save();

      const io = req.app.get('io');
      if (io) {
        io.emit('patient_notified', { token: patient.token, channel: 'whatsapp' });
      }

      return res.json({ message: `WhatsApp sent successfully to token #${token}.`, patient });
    } else {
      patient.whatsappFailed = true;
      await patient.save();
      return res.status(500).json({ error: `WhatsApp failed: ${result.error}`, patient });
    }
  } catch (error) {
    console.error(`Error sending manual WhatsApp: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

module.exports = router;
