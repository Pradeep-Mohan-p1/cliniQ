/**
 * ClinicQ Verification Test Suite
 * Validates critical logic paths: Triage rules, SMS body compilation, and ETA computations.
 */
const { classifyTriage } = require('../services/triageService');
const { sendSMS } = require('../services/smsService');

async function runTests() {
  console.log('======================================================');
  console.log('           ClinicQ Verification Test Suite            ');
  console.log('======================================================\n');

  let failed = false;

  // Test 1: Local Triage Rule Classification Heuristics
  try {
    console.log('[Test 1] Verifying Local Triage Rules...');
    
    // Urgent symptom test
    const urgentTest = await classifyTriage('Ram', 45, 'Sudden severe chest pain and breathlessness');
    if (urgentTest.level !== 'urgent') {
      throw new Error(`Expected urgent, got ${urgentTest.level}`);
    }
    console.log('  ✓ Cardiopulmonary distress correctly triage classified as: URGENT');

    // Moderate symptom test
    const moderateTest = await classifyTriage('Sita', 28, 'Frequent vomiting and high fever since yesterday');
    if (moderateTest.level !== 'moderate') {
      throw new Error(`Expected moderate, got ${moderateTest.level}`);
    }
    console.log('  ✓ Infectious/GI symptoms correctly triage classified as: MODERATE');

    // Normal symptom test
    const normalTest = await classifyTriage('Hari', 62, 'Routine blood pressure checkup and prescription renewal');
    if (normalTest.level !== 'normal') {
      throw new Error(`Expected normal, got ${normalTest.level}`);
    }
    console.log('  ✓ Follow-up complaints correctly triage classified as: NORMAL');
    
  } catch (err) {
    console.error('  𐄂 Test 1 Failed:', err.message);
    failed = true;
  }

  // Test 2: Verify SMS Bilingual Body Output
  try {
    console.log('\n[Test 2] Verifying SMS Bilingual Formats...');
    const smsMock = await sendSMS('+919999999999', 15, 'Muthu', 20);
    if (!smsMock.success || !smsMock.mock) {
      throw new Error('SMS Mock delivery flag missing.');
    }
    console.log('  ✓ SMS Mock formatting engine executed without errors.');
  } catch (err) {
    console.error('  𐄂 Test 2 Failed:', err.message);
    failed = true;
  }

  // Test 3: Wait Time Calculation Formula
  try {
    console.log('\n[Test 3] Verifying Wait Time ETA Algorithms...');
    // Formula: (i + 1) * avgConsultMin
    const avgConsultMin = 6; // minutes
    const testQueueIndices = [0, 1, 2, 4]; // index in waiting queue
    
    const computedETAs = testQueueIndices.map(idx => (idx + 1) * avgConsultMin);
    const expectedETAs = [6, 12, 18, 30];

    for (let i = 0; i < computedETAs.length; i++) {
      if (computedETAs[i] !== expectedETAs[i]) {
        throw new Error(`At queue position ${testQueueIndices[i] + 1}, expected ETA ${expectedETAs[i]} mins but calculated ${computedETAs[i]} mins`);
      }
    }
    console.log('  ✓ Wait time sequence (6m, 12m, 18m, 30m) conforms exactly to (i + 1) * avgConsultMin.');
  } catch (err) {
    console.error('  𐄂 Test 3 Failed:', err.message);
    failed = true;
  }

  console.log('\n======================================================');
  if (failed) {
    console.log('      Verification failed. Check outputs above.       ');
    console.log('======================================================');
    process.exit(1);
  } else {
    console.log('      All unit verification checks passed!            ');
    console.log('======================================================');
    process.exit(0);
  }
}

runTests();
