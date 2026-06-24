import { i18n } from '../shared/i18n.js';
import { initializeSocket } from '../shared/socket-client.js';

// Application State
let currentLang = 'en'; // default language
let activeTriageLevel = null;
let activeTriageReason = '';
let isCallingNext = false;
let socket = null;

// Speech Synthesis & Recognition variables
let voiceVolume = 0.8;
let speechRecognition = null;
let isListening = false;

// DOM Elements
const doc = {
  langToggleBtn: document.getElementById('lang-toggle-btn'),
  langBtnText: document.getElementById('lang-btn-text'),
  lblOpenMonitor: document.getElementById('lbl-open-monitor'),
  
  // Headers
  headerLogo: document.getElementById('header-logo'),
  headerTagline: document.getElementById('header-tagline'),
  lblAddPatientHeader: document.getElementById('lbl-add-patient-header'),
  lblQueueControlHeader: document.getElementById('lbl-queue-control-header'),
  lblQueueTableHeader: document.getElementById('lbl-queue-table-header'),
  
  // Form Labels & Inputs
  lblName: document.getElementById('lbl-name'),
  lblAge: document.getElementById('lbl-age'),
  lblPhone: document.getElementById('lbl-phone'),
  lblEmail: document.getElementById('lbl-email'),
  lblComplaint: document.getElementById('lbl-complaint'),
  patientName: document.getElementById('patient-name'),
  patientAge: document.getElementById('patient-age'),
  patientPhone: document.getElementById('patient-phone'),
  patientEmail: document.getElementById('patient-email'),
  patientComplaint: document.getElementById('patient-complaint'),
  voiceInputBtn: document.getElementById('voice-input-btn'),
  voiceBtnText: document.getElementById('voice-btn-text'),
  aiTriageBtn: document.getElementById('ai-triage-btn'),
  btnTriageText: document.getElementById('btn-triage-text'),
  triageDisplayBox: document.getElementById('triage-display-box'),
  triageBadgeIndicator: document.getElementById('triage-badge-indicator'),
  triageReasonText: document.getElementById('triage-reason-text'),
  btnSubmitPatient: document.getElementById('btn-submit-patient'),
  btnSubmitText: document.getElementById('btn-submit-text'),

  // Stats Controls
  statWaitingCount: document.getElementById('stat-waiting-count'),
  statServedCount: document.getElementById('stat-served-count'),
  statAvgConsult: document.getElementById('stat-avg-consult'),
  lblStatsWaiting: document.getElementById('lbl-stats-waiting'),
  lblStatsServed: document.getElementById('lbl-stats-served'),
  lblStatsAvgConsult: document.getElementById('lbl-stats-avg-consult'),

  // Now Serving Card
  lblNowServingHeader: document.getElementById('lbl-now-serving-header'),
  activeServingToken: document.getElementById('active-serving-token'),
  activeServingName: document.getElementById('active-serving-name'),

  // Control Buttons & Sliders
  btnCallNext: document.getElementById('btn-call-next'),
  btnCallNextText: document.getElementById('btn-call-next-text'),
  btnSkip: document.getElementById('btn-skip'),
  btnSkipText: document.getElementById('btn-skip-text'),
  lblAvgTimeAdjust: document.getElementById('lbl-avg-time-adjust'),
  avgTimeInput: document.getElementById('avg-time-input'),
  lblVolume: document.getElementById('lbl-volume'),
  volumeSlider: document.getElementById('volume-slider'),
  lblVoiceMode: document.getElementById('lbl-voice-mode'),
  voiceModeSelect: document.getElementById('voice-mode-select'),
  optVoiceBilingual: document.getElementById('opt-voice-bilingual'),
  optVoiceEnglish: document.getElementById('opt-voice-english'),
  optVoiceTamil: document.getElementById('opt-voice-tamil'),

  // Queue Table Headers
  thToken: document.getElementById('th-token'),
  thName: document.getElementById('th-name'),
  thAge: document.getElementById('th-age'),
  thTriage: document.getElementById('th-triage'),
  thWait: document.getElementById('th-wait'),
  thStatus: document.getElementById('th-status'),
  thActions: document.getElementById('th-actions'),
  queueTableBody: document.getElementById('queue-table-body'),
  
  // Toast & Browser Banner
  toastContainer: document.getElementById('toast-container'),
  browserSupportBanner: document.getElementById('browser-support-banner')
};

// Initial setup on Window Load
window.addEventListener('DOMContentLoaded', () => {
  detectBrowserCapabilities();
  setupLanguage();
  setupSpeechRecognition();
  setupEventListeners();
  
  // Init Socket connection
  socket = initializeSocket();
  if (socket) {
    socket.emit('join_receptionist');
    socket.on('queue_updated', (data) => {
      updateUIState(data);
    });
    socket.on('token_called', (data) => {
      const currentAvgText = doc.statAvgConsult.textContent;
      const waitMin = parseInt(currentAvgText) || 7;
      announceVoice(data.token, data.name, data.nextToken, data.nextName, waitMin);
    });
  }

  // Set Voice Mode value from local storage
  if (doc.voiceModeSelect) {
    doc.voiceModeSelect.value = localStorage.getItem('voiceMode') || 'bilingual';
  }

  // Load initial queue data
  fetchQueueData();
});

// Toast notification helper
function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  if (isError) toast.style.borderColor = 'var(--danger)';
  toast.innerHTML = `<span>${isError ? '⚠️' : 'ℹ️'}</span> <span>${message}</span>`;
  doc.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

// Check for SpeechSynthesis and SpeechRecognition support
function detectBrowserCapabilities() {
  const hasSynthesis = 'speechSynthesis' in window;
  const hasRecognition = 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;

  if (!hasSynthesis) {
    doc.browserSupportBanner.style.display = 'block';
  } else {
    // Check for Tamil voice package installation
    const checkTamilVoice = () => {
      const voices = window.speechSynthesis.getVoices();
      const hasTamil = voices.some(v => v.lang.toLowerCase().startsWith('ta'));
      if (voices.length > 0 && !hasTamil && doc.browserSupportBanner) {
        doc.browserSupportBanner.style.display = 'block';
        doc.browserSupportBanner.style.background = 'rgba(245, 158, 11, 0.15)';
        doc.browserSupportBanner.style.border = '1px solid rgba(245, 158, 11, 0.3)';
        doc.browserSupportBanner.style.color = '#f59e0b';
        doc.browserSupportBanner.style.padding = '8px 12px';
        doc.browserSupportBanner.style.borderRadius = 'var(--radius-sm)';
        doc.browserSupportBanner.innerHTML = currentLang === 'en'
          ? '⚠️ <strong>Tamil speech engine not detected on your device.</strong> For Tamil audio announcements, please use Google Chrome / Microsoft Edge or install the Tamil voice package in your OS Speech settings.'
          : '⚠️ <strong>தமிழ் பேச்சு குரல் கண்டறியப்படவில்லை.</strong> தமிழ் குரல் அறிவிப்புகளுக்கு, கூகுள் குரோம் / மைக்ரோசாப்ட் எட்ஜ் பயன்படுத்தவும் அல்லது உங்கள் சாதன அமைப்பில் தமிழ் மொழி குரலை நிறுவவும்.';
      } else if (voices.length > 0 && hasTamil && doc.browserSupportBanner) {
        doc.browserSupportBanner.style.display = 'none';
      }
    };
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = checkTamilVoice;
    }
    setTimeout(checkTamilVoice, 800);
  }
  if (!hasRecognition) {
    doc.voiceInputBtn.style.display = 'none';
  }
}

// Swaps UI string contents based on language
function setupLanguage() {
  const dict = i18n[currentLang];
  
  // Logo & Headers
  doc.headerLogo.innerHTML = `${dict.clinicq} 🏥`;
  doc.headerTagline.textContent = dict.tagline;
  doc.langBtnText.textContent = dict.langToggle;
  if (doc.lblOpenMonitor) {
    doc.lblOpenMonitor.textContent = dict.openMonitor;
  }
  doc.lblAddPatientHeader.textContent = dict.addPatientHeader;
  doc.lblQueueControlHeader.textContent = dict.queueControlHeader;
  doc.lblQueueTableHeader.textContent = dict.queueTableHeader;

  // Form Group Text
  doc.lblName.textContent = dict.nameLabel;
  doc.patientName.placeholder = dict.namePlaceholder;
  doc.lblAge.textContent = dict.ageLabel;
  doc.patientAge.placeholder = dict.agePlaceholder;
  doc.lblPhone.textContent = dict.phoneLabel;
  doc.patientPhone.placeholder = dict.phonePlaceholder;
  doc.lblEmail.textContent = dict.emailLabel;
  doc.patientEmail.placeholder = dict.emailPlaceholder;
  doc.lblComplaint.textContent = dict.complaintLabel;
  doc.patientComplaint.placeholder = dict.complaintPlaceholder;
  
  doc.voiceBtnText.textContent = isListening ? dict.voiceActive : dict.voiceInputBtn;
  doc.btnTriageText.textContent = dict.aiTriageBtn;
  doc.btnSubmitText.textContent = dict.addPatientBtn;

  // Stats text
  doc.lblStatsWaiting.textContent = dict.statsWaiting;
  doc.lblStatsServed.textContent = dict.statsServed;
  doc.lblStatsAvgConsult.textContent = dict.statsAvgConsult;

  // Active serving card text
  doc.lblNowServingHeader.textContent = dict.nowServingHeader;
  if (doc.activeServingToken.textContent === '#--') {
    doc.activeServingName.textContent = dict.noActiveToken;
  }

  // Operation text
  doc.btnCallNextText.textContent = dict.callNextBtn;
  doc.btnSkipText.textContent = dict.skipBtn;
  doc.lblAvgTimeAdjust.textContent = dict.avgTimeAdjustLabel;
  doc.lblVolume.textContent = dict.volumeLabel;
  if (doc.lblVoiceMode) doc.lblVoiceMode.textContent = dict.voiceModeLabel;
  if (doc.optVoiceBilingual) doc.optVoiceBilingual.textContent = dict.optBilingual;
  if (doc.optVoiceEnglish) doc.optVoiceEnglish.textContent = dict.optEnglishOnly;
  if (doc.optVoiceTamil) doc.optVoiceTamil.textContent = dict.optTamilOnly;

  // Table Headers text
  doc.thToken.textContent = dict.colToken;
  doc.thName.textContent = dict.colName;
  doc.thAge.textContent = dict.colAge;
  doc.thTriage.textContent = dict.colTriage;
  doc.thWait.textContent = dict.colWait;
  doc.thStatus.textContent = dict.colStatus;
  doc.thActions.textContent = dict.colActions;
}

// Configures Web Speech API recognition
function setupSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return;

  speechRecognition = new SpeechRecognition();
  speechRecognition.continuous = false;
  speechRecognition.interimResults = false;

  speechRecognition.onstart = () => {
    isListening = true;
    doc.voiceInputBtn.classList.add('active');
    doc.voiceBtnText.textContent = i18n[currentLang].voiceActive;
  };

  speechRecognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    doc.patientComplaint.value += (doc.patientComplaint.value ? ' ' : '') + transcript;
  };

  speechRecognition.onerror = (event) => {
    console.error('Speech Recognition Error:', event.error);
    showToast(`Speech recognition error: ${event.error}`, true);
  };

  speechRecognition.onend = () => {
    isListening = false;
    doc.voiceInputBtn.classList.remove('active');
    doc.voiceBtnText.textContent = i18n[currentLang].voiceInputBtn;
  };
}

// Binds trigger callbacks to click events
function setupEventListeners() {
  // Lang Toggle Button
  doc.langToggleBtn.addEventListener('click', () => {
    currentLang = currentLang === 'en' ? 'ta' : 'en';
    setupLanguage();
    fetchQueueData(); // Refresh queue with correct language waiting values
  });

  // Voice Mic Button
  doc.voiceInputBtn.addEventListener('click', () => {
    if (isListening) {
      speechRecognition.stop();
    } else {
      speechRecognition.lang = currentLang === 'en' ? 'en-IN' : 'ta-IN';
      speechRecognition.start();
    }
  });

  // AI Triage Check button
  doc.aiTriageBtn.addEventListener('click', async () => {
    const name = doc.patientName.value;
    const age = doc.patientAge.value;
    const complaint = doc.patientComplaint.value;

    if (!complaint) {
      showToast('Please input a complaint description first.', true);
      return;
    }

    doc.btnTriageText.textContent = i18n[currentLang].aiTriaging;
    doc.aiTriageBtn.disabled = true;

    try {
      const res = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, age, complaint })
      });
      const data = await res.json();
      
      activeTriageLevel = data.level;
      activeTriageReason = data.reason;

      // Update Triage Box UI
      doc.triageBadgeIndicator.className = `triage-badge ${data.level}`;
      doc.triageBadgeIndicator.textContent = data.level.toUpperCase();
      doc.triageReasonText.textContent = data.reason;
      doc.triageDisplayBox.style.display = 'block';

      showToast(`AI classified symptoms as ${data.level.toUpperCase()}`);
    } catch (err) {
      showToast('AI Triage request failed.', true);
    } finally {
      doc.btnTriageText.textContent = i18n[currentLang].aiTriageBtn;
      doc.aiTriageBtn.disabled = false;
    }
  });

  // Add Patient Form Submit
  document.getElementById('add-patient-form').addEventListener('submit', async (e) => {
    e.preventDefault();

    const name = doc.patientName.value;
    const age = doc.patientAge.value;
    const phone = doc.patientPhone.value;
    const email = doc.patientEmail.value;
    const complaint = doc.patientComplaint.value;

    // Validate phone number format (+91 or general numeric checks)
    if (!/^\+?\d{10,15}$/.test(phone.replace(/[\s-]/g, ''))) {
      showToast('Please enter a valid phone number (+91XXXXXXXXXX).', true);
      return;
    }

    doc.btnSubmitPatient.disabled = true;
    doc.btnSubmitText.textContent = i18n[currentLang].loading;

    try {
      const response = await fetch('/api/patients/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          age: Number(age),
          phone,
          email,
          complaint,
          triage: activeTriageLevel,
          triageReason: activeTriageReason
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Failed to add patient');
      }

      showToast(`Added token #${(await response.json()).token} successfully!`);
      
      // Reset form states
      document.getElementById('add-patient-form').reset();
      doc.triageDisplayBox.style.display = 'none';
      activeTriageLevel = null;
      activeTriageReason = '';
      
    } catch (err) {
      showToast(err.message, true);
    } finally {
      doc.btnSubmitPatient.disabled = false;
      doc.btnSubmitText.textContent = i18n[currentLang].addPatientBtn;
    }
  });

  // Call Next Patient (with 2 seconds click debounce)
  doc.btnCallNext.addEventListener('click', async () => {
    if (isCallingNext) return;

    isCallingNext = true;
    doc.btnCallNext.disabled = true;
    
    // Disable button for 2 seconds (debouncing)
    setTimeout(() => {
      isCallingNext = false;
      doc.btnCallNext.disabled = false;
    }, 2000);

    try {
      const res = await fetch('/api/queue/call-next', { method: 'POST' });
      if (res.status === 409) {
        // Concurrency Conflict Error code returned
        const errorData = await res.json();
        showToast(errorData.error, true);
      } else if (!res.ok) {
        const errorData = await res.json();
        showToast(errorData.error || 'Failed to call next patient', true);
      } else {
        showToast('Called next patient!');
      }
    } catch (err) {
      showToast('Network error calling next patient', true);
    }
  });

  // Skip / No Show
  doc.btnSkip.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/queue/skip', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to skip', true);
      } else {
        showToast(data.message);
      }
    } catch (err) {
      showToast('Network error skipping active token', true);
    }
  });

  // Volume Slider listener
  doc.volumeSlider.addEventListener('input', (e) => {
    voiceVolume = parseFloat(e.target.value);
  });

  // Voice Mode dropdown change
  if (doc.voiceModeSelect) {
    doc.voiceModeSelect.addEventListener('change', (e) => {
      localStorage.setItem('voiceMode', e.target.value);
      showToast(`Voice Mode set to ${e.target.value === 'bilingual' ? 'Bilingual' : e.target.value === 'english' ? 'English Only' : 'Tamil Only'}`);
    });
  }

  // Avg Consult Time adjustment inputs
  doc.avgTimeInput.addEventListener('change', async (e) => {
    const min = Number(e.target.value);
    try {
      const res = await fetch('/api/session/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minutes: min })
      });
      if (res.ok) {
        showToast('Average consult duration adjusted.');
      } else {
        showToast('Failed to adjust consult duration.', true);
      }
    } catch (err) {
      showToast('Error syncing consult adjuster.', true);
    }
  });
}

// Fetch Full queue data and refresh panel lists
async function fetchQueueData() {
  try {
    const res = await fetch('/api/patients/queue');
    const queue = await res.json();
    
    const statsRes = await fetch('/api/queue/status');
    const stats = await statsRes.json();
    
    updateUIState({
      queue,
      currentToken: stats.currentServingToken,
      currentName: stats.currentServingName,
      avgConsultMin: stats.avgConsultMinutes,
      servedCount: stats.totalServed,
      waitingCount: queue.filter(p => p.status === 'waiting').length
    });
  } catch (err) {
    showToast('Failed loading initial queue data', true);
  }
}

// Refreshes panels, counters, cards, lists dynamically
function updateUIState(data) {
  const dict = i18n[currentLang];

  // Refresh counts
  doc.statWaitingCount.textContent = data.waitingCount;
  doc.statServedCount.textContent = data.servedCount;
  doc.statAvgConsult.textContent = `${data.avgConsultMin}${dict.minute}`;
  doc.avgTimeInput.value = data.avgConsultMin;

  // Refresh Now Serving active card
  if (data.currentToken) {
    doc.activeServingToken.textContent = `#${data.currentToken}`;
    doc.activeServingName.textContent = data.currentName;
  } else {
    doc.activeServingToken.textContent = '#--';
    doc.activeServingName.textContent = dict.noActiveToken;
  }

  // Clear table rows
  doc.queueTableBody.innerHTML = '';

  if (data.queue.length === 0) {
    const row = document.createElement('tr');
    row.innerHTML = `<td colspan="7" style="text-align: center; color: var(--text-muted);">${dict.noAlerts}</td>`;
    doc.queueTableBody.appendChild(row);
    return;
  }

  data.queue.forEach((patient) => {
    const row = document.createElement('tr');
    
    // Set custom row styling border based on triage/status
    if (patient.status === 'serving') {
      row.className = 'serving-row';
    } else {
      row.className = `${patient.triage}-row`;
    }

    const triageColorLabel = patient.triage === 'urgent' ? 'urgent' : (patient.triage === 'moderate' ? 'moderate' : 'normal');

    // Build notification indicators
    let notifyActionsHtml = '';
    if (patient.status === 'waiting') {
      const smsWarning = patient.smsDeliveryFailed 
        ? `<span class="alert-warning-icon" title="SMS failed to deliver.">⚠️</span>` 
        : (patient.notificationSent ? '✓' : '');
        
      const waWarning = patient.whatsappFailed 
        ? `<span class="alert-warning-icon" title="WhatsApp failed to deliver.">⚠️</span>` 
        : (patient.whatsappSent ? '✓' : '');

      const phoneButton = patient.phone
        ? `<button class="action-btn-sm ${patient.smsDeliveryFailed ? 'failed-alert' : ''}" data-token="${patient.token}" data-action="sms" title="${dict.sendSmsTip}">
             📱 SMS ${smsWarning}
           </button>`
        : '';

      const waButton = patient.phone
        ? `<button class="action-btn-sm ${patient.whatsappFailed ? 'failed-alert' : ''}" data-token="${patient.token}" data-action="whatsapp" title="Send manual WhatsApp alert" style="background: #25d366; color: white; border: none; hover: opacity 0.8;">
             💬 WA ${waWarning}
           </button>`
        : '';
        
      const emailButton = patient.email
        ? `<button class="action-btn-sm" data-token="${patient.token}" data-action="email" title="${dict.sendEmailTip}">
             ✉️ Email ${patient.notificationSent && patient.email ? '✓' : ''}
           </button>`
        : '';

      notifyActionsHtml = `<div style="display: flex; gap: 6px;">${phoneButton} ${waButton} ${emailButton}</div>`;
    } else {
      notifyActionsHtml = `<span style="color: var(--text-muted); font-size: 12px;">Active</span>`;
    }

    // Build status indicator
    const statusText = patient.status === 'serving' ? dict.nowServingCard : 'Waiting';
    const statusDotClass = patient.status === 'serving' ? 'serving' : 'waiting';

    row.innerHTML = `
      <td><span class="badge-token">#${patient.token}</span></td>
      <td>
        <strong style="color: var(--text-primary);">${patient.name}</strong>
        ${patient.triageReason ? `<div class="triage-reason" style="font-size: 11px; margin-top: 2px;">${dict.triageReasonLabel} ${patient.triageReason}</div>` : ''}
      </td>
      <td>${patient.age}</td>
      <td><span class="table-triage-badge ${triageColorLabel}">${patient.triage}</span></td>
      <td>${patient.status === 'serving' ? '-' : `${patient.estimatedWaitMinutes} ${dict.minutes}`}</td>
      <td>
        <div class="status-indicator">
          <span class="status-dot ${statusDotClass}"></span>
          <span>${statusText}</span>
        </div>
      </td>
      <td>${notifyActionsHtml}</td>
    `;

    doc.queueTableBody.appendChild(row);
  });

  // Bind click triggers on action buttons dynamically
  doc.queueTableBody.querySelectorAll('.action-btn-sm').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const token = btn.getAttribute('data-token');
      const action = btn.getAttribute('data-action');
      
      btn.disabled = true;
      btn.textContent = '...';

      try {
        const res = await fetch(`/api/notify/${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token })
        });
        const data = await res.json();
        
        if (res.ok) {
          showToast(data.message);
        } else {
          showToast(data.error || `Failed to send manual notification`, true);
        }
      } catch (err) {
        showToast('Network error triggering notification.', true);
      } finally {
        fetchQueueData(); // Refresh queue indicators
      }
    });
  });
}

// Chained vocal announcement dispatcher
function announceVoice(currentToken, currentName, nextToken, nextName, waitMin) {
  if (!('speechSynthesis' in window)) return;
  
  // Interrupt any running voice speech
  window.speechSynthesis.cancel();

  if (voiceVolume === 0) return;

  const activeMode = localStorage.getItem('voiceMode') || 'bilingual';

  const voices = window.speechSynthesis.getVoices();
  const tamilVoice = voices.find(v => v.lang.toLowerCase() === 'ta-in') || 
                     voices.find(v => v.lang.toLowerCase().startsWith('ta'));
  const englishVoice = voices.find(v => v.lang.toLowerCase() === 'en-in') || 
                       voices.find(v => v.lang.toLowerCase().startsWith('en'));

  const utterances = [];

  // 1. English: Call current token
  const u1 = new SpeechSynthesisUtterance(
    `Token number ${currentToken}, ${currentName}, please proceed to the doctor's room. Your estimated wait was ${waitMin} minutes.`
  );
  u1.lang = 'en-IN';
  u1.rate = 0.85;
  u1.pitch = 1;
  u1.volume = voiceVolume;
  if (englishVoice) u1.voice = englishVoice;

  // 2. Tamil: Call current token
  const u2 = new SpeechSynthesisUtterance(
    `டோக்கன் எண் ${currentToken}, ${currentName}, தயவுசெய்து மருத்துவர் அறைக்கு வாருங்கள். உங்கள் தோராய காத்திருப்பு ${waitMin} நிமிடங்கள்.`
  );
  u2.lang = 'ta-IN';
  u2.rate = 0.80;
  u2.pitch = 1;
  u2.volume = voiceVolume;
  if (tamilVoice) u2.voice = tamilVoice;

  if (activeMode === 'english' || activeMode === 'bilingual') {
    utterances.push(u1);
  }
  if (activeMode === 'tamil' || activeMode === 'bilingual') {
    utterances.push(u2);
  }

  // 3. English: Next patient preview
  if (nextToken) {
    const u3 = new SpeechSynthesisUtterance(
      `Next token, number ${nextToken}, ${nextName}, please be ready.`
    );
    u3.lang = 'en-IN';
    u3.rate = 0.85;
    u3.pitch = 1;
    u3.volume = voiceVolume;
    if (englishVoice) u3.voice = englishVoice;

    // 4. Tamil: Next patient preview
    const u4 = new SpeechSynthesisUtterance(
      `அடுத்த டோக்கன் எண் ${nextToken}, ${nextName}, தயவுசெய்து தயாராக இருங்கள்.`
    );
    u4.lang = 'ta-IN';
    u4.rate = 0.80;
    u4.pitch = 1;
    u4.volume = voiceVolume;
    if (tamilVoice) u4.voice = tamilVoice;

    if (activeMode === 'english' || activeMode === 'bilingual') {
      utterances.push(u3);
    }
    if (activeMode === 'tamil' || activeMode === 'bilingual') {
      utterances.push(u4);
    }
  }

  if (utterances.length === 0) return;

  // Chaining voice announcements via 'onend' events
  for (let i = 0; i < utterances.length - 1; i++) {
    utterances[i].onend = () => {
      // Small safeguard to ensure speech synthesising state is stable
      window.speechSynthesis.speak(utterances[i + 1]);
    };
  }

  // Kick off voice chain
  window.speechSynthesis.speak(utterances[0]);
}
