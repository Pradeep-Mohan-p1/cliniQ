/**
 * Rule-based fallback classifier for symptoms to use when API key is missing or calls fail.
 * 
 * @param {string} name Patient's name.
 * @param {number} age Patient's age.
 * @param {string} complaint Symptoms or complaint description.
 * @returns {{level: 'urgent'|'moderate'|'normal', reason: string, estimatedMinutes: number}}
 */
function localRuleTriage(name, age, complaint) {
  const query = (complaint || '').toLowerCase();
  
  // Urgent symptoms rules
  if (
    query.includes('chest pain') || 
    query.includes('heart') || 
    query.includes('breathing') || 
    query.includes('breathless') || 
    query.includes('asthma attack') ||
    query.includes('stroke') || 
    query.includes('paralysis') || 
    query.includes('unconscious') || 
    query.includes('severe bleeding') ||
    (query.includes('fever') && age <= 3 && (query.includes('high') || query.includes('severe')))
  ) {
    return {
      level: 'urgent',
      reason: 'Urgent classification triggered by signs of cardiopulmonary distress, severe breathing difficulty, stroke symptoms, or infant high fever.',
      estimatedMinutes: 5
    };
  }

  // Moderate symptoms rules
  if (
    query.includes('vomiting') || 
    query.includes('diarrhea') || 
    query.includes('fever') || 
    query.includes('fracture') || 
    query.includes('sprain') || 
    query.includes('abdominal pain') || 
    query.includes('severe pain') ||
    query.includes('worsening') ||
    query.includes('infection')
  ) {
    return {
      level: 'moderate',
      reason: 'Moderate classification assigned due to reports of acute infection, fever, gastrointestinal loss, or moderate pain.',
      estimatedMinutes: 15
    };
  }

  // Normal / Routine
  return {
    level: 'normal',
    reason: 'Normal triage selected: complaint indicates routine follow-up, mild/chronic symptoms, or prescription renewal.',
    estimatedMinutes: 30
  };
}

/**
 * Classifies the urgency of a patient's symptoms by calling Claude API or fallback rules.
 * 
 * @param {string} name Patient's name.
 * @param {number} age Patient's age.
 * @param {string} complaint Symptoms or complaint.
 * @returns {Promise<{level: 'urgent'|'moderate'|'normal', reason: string, estimatedMinutes: number}>}
 */
async function classifyTriage(name, age, complaint) {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    console.log('[TRIAGE] No ANTHROPIC_API_KEY found, running local heuristic triage...');
    return localRuleTriage(name, age, complaint);
  }

  const model = 'claude-3-5-sonnet-20241022';
  const prompt = `You are a medical triage assistant for a neighbourhood clinic in India.
Patient: ${name}, Age: ${age}
Symptoms: ${complaint}

Classify urgency. Reply ONLY with JSON:
{"level":"urgent"|"moderate"|"normal","reason":"one sentence explanation","estimatedMinutes":number}

urgent = chest pain, breathing issues, severe injury, stroke, high fever in child
moderate = moderate pain, adult fever, vomiting, worsening symptoms  
normal = routine, follow-up, prescription renewal, mild symptoms`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: model,
        max_tokens: 200,
        messages: [{
          role: 'user',
          content: prompt
        }]
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Claude API returned status ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    const contentText = data.content && data.content[0] ? data.content[0].text.trim() : '';
    
    // Extract JSON from response text (handles markdown code block wrappers if generated)
    const jsonMatch = contentText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error(`Could not find JSON object in response: ${contentText}`);
    }
    
    const result = JSON.parse(jsonMatch[0]);
    if (!['urgent', 'moderate', 'normal'].includes(result.level)) {
      result.level = 'normal'; // Safe fallback
    }

    console.log(`[TRIAGE CLAUDE] Success. Level: ${result.level}, Reason: ${result.reason}`);
    return result;

  } catch (error) {
    console.error(`[TRIAGE API FAILURE] Error calling Claude: ${error.message}. Falling back to local heuristics.`);
    return localRuleTriage(name, age, complaint);
  }
}

module.exports = {
  classifyTriage,
  localTriageFallback: localRuleTriage
};
