const express = require('express');
const router = express.Router();
const { classifyTriage } = require('../services/triageService');

// POST /api/triage - Get Claude-based or rule-based symptom triage level and explanation
router.post('/', async (req, res) => {
  try {
    const { name, age, complaint } = req.body;

    if (!complaint) {
      return res.status(400).json({ error: 'Symptom complaint text is required.' });
    }

    const patientName = name || 'Anonymous';
    const patientAge = age ? Number(age) : 30; // Default placeholder

    const triageResult = await classifyTriage(patientName, patientAge, complaint);
    res.json(triageResult);
  } catch (error) {
    console.error(`Error in triage endpoint: ${error.message}`);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

module.exports = router;
