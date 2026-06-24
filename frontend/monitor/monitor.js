import { i18n } from '../shared/i18n.js';
import { initializeSocket } from '../shared/socket-client.js';

// Monitor State Variables
let queueData = [];
let currentServingToken = null;
let currentServingName = '';
let currentServingTriage = 'normal';
let avgConsultMin = 7;
let servedCount = 0;
let waitingCount = 0;
let socket = null;
let audioContext = null;

// Localized Configuration
const settings = {
  audioMode: localStorage.getItem('monitor_audio_mode') || 'both', // 'both', 'chime', 'voice', 'mute'
  voiceLang: localStorage.getItem('monitor_voice_lang') || 'bilingual', // 'bilingual', 'en', 'ta'
  volume: parseFloat(localStorage.getItem('monitor_volume') ?? '0.8')
};

// DOM Elements
const doc = {
  // Consent banner
  audioConsentOverlay: document.getElementById('audio-consent-overlay'),
  btnEnableAudio: document.getElementById('btn-enable-audio'),

  // Header Time/Date
  displayTime: document.getElementById('display-time'),
  displayDate: document.getElementById('display-date'),

  // Main Active Token
  servingToken: document.getElementById('serving-token'),
  servingName: document.getElementById('serving-name'),
  servingTriage: document.getElementById('serving-triage'),

  // Waiting list
  upcomingRows: document.getElementById('upcoming-rows'),

  // Settings Controls
  btnToggleSettings: document.getElementById('btn-toggle-settings'),
  controlsPanel: document.getElementById('controls-panel'),
  selectAudioMode: document.getElementById('monitor-audio-mode'),
  selectVoiceLang: document.getElementById('monitor-voice-lang'),
  sliderVolume: document.getElementById('monitor-volume'),
  spanVolumeVal: document.getElementById('volume-val'),
  btnTestChime: document.getElementById('btn-test-chime'),
  btnFullscreen: document.getElementById('btn-fullscreen')
};

// Window Loaded Initialize
window.addEventListener('DOMContentLoaded', () => {
  setupClock();
  loadSavedSettings();
  setupEventListeners();

  // Initial backend state fetch
  fetchInitialState();

  // Socket setup
  socket = initializeSocket();
  if (socket) {
    socket.emit('join_patient'); // Subscribe to patient channel for updates
    
    // Sync queue changes
    socket.on('queue_updated', (data) => {
      queueData = data.queue;
      currentServingToken = data.currentToken;
      currentServingName = data.currentName;
      avgConsultMin = data.avgConsultMin;
      servedCount = data.servedCount;
      waitingCount = data.waitingCount;

      // Extract triage level for current serving patient if in queue
      const activePatient = queueData.find(p => p.token === currentServingToken);
      currentServingTriage = activePatient ? activePatient.triage : 'normal';

      updateUI();
    });

    // Ring chime / speak on token call
    socket.on('token_called', (data) => {
      // Refresh local copy of called token properties
      currentServingToken = data.token;
      currentServingName = data.name;
      const activePatient = queueData.find(p => p.token === data.token);
      currentServingTriage = activePatient ? activePatient.triage : 'normal';

      // Visually flash token block
      doc.servingToken.classList.remove('animate-token-call');
      void doc.servingToken.offsetWidth; // force redraw/reflow
      doc.servingToken.classList.add('animate-token-call');

      updateUI();
      triggerAudioCall(data.token, data.name);
    });
  }

  // Pre-fetch speech voices to ensure voice list loads immediately
  if ('speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
  }
});

// Digital Clock Update
function setupClock() {
  const updateTime = () => {
    const now = new Date();
    
    // Time String: HH:MM:SS AM/PM
    let hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12; // convert to 12 hour format
    const formattedHours = String(hours).padStart(2, '0');
    
    doc.displayTime.textContent = `${formattedHours}:${minutes}:${seconds} ${ampm}`;

    // Date String: DayOfWeek, Month DD, YYYY
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    doc.displayDate.textContent = now.toLocaleDateString('en-US', options);
  };

  updateTime();
  setInterval(updateTime, 1000);
}

// Load configurations from storage to inputs
function loadSavedSettings() {
  doc.selectAudioMode.value = settings.audioMode;
  doc.selectVoiceLang.value = settings.voiceLang;
  doc.sliderVolume.value = settings.volume;
  doc.spanVolumeVal.textContent = `${Math.round(settings.volume * 100)}%`;
  
  // Hide volume / voice language based on audio mode
  toggleSettingsDependencies();
}

function toggleSettingsDependencies() {
  const isMute = settings.audioMode === 'mute';
  const hasVoice = settings.audioMode === 'both' || settings.audioMode === 'voice';

  doc.selectVoiceLang.disabled = !hasVoice;
  doc.sliderVolume.disabled = isMute;
  doc.btnTestChime.disabled = isMute;
}

// Event Listeners setup
function setupEventListeners() {
  // Audio consent handler
  const grantAudioAccess = () => {
    // Resume Audio Context if blocked by browser autoplay sandbox
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioContext && audioContext.state === 'suspended') {
      audioContext.resume();
    }
    
    // Hide overlay smoothly
    doc.audioConsentOverlay.style.opacity = '0';
    setTimeout(() => {
      doc.audioConsentOverlay.style.display = 'none';
    }, 400);
  };

  doc.btnEnableAudio.addEventListener('click', grantAudioAccess);
  doc.audioConsentOverlay.addEventListener('click', grantAudioAccess);

  // Settings Slide out toggle
  doc.btnToggleSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    doc.controlsPanel.classList.toggle('open');
  });

  // Close settings panel when clicking outside
  document.addEventListener('click', (e) => {
    if (!doc.controlsPanel.contains(e.target) && e.target !== doc.btnToggleSettings) {
      doc.controlsPanel.classList.remove('open');
    }
  });

  // Settings inputs changes handlers
  doc.selectAudioMode.addEventListener('change', () => {
    settings.audioMode = doc.selectAudioMode.value;
    localStorage.setItem('monitor_audio_mode', settings.audioMode);
    toggleSettingsDependencies();
  });

  doc.selectVoiceLang.addEventListener('change', () => {
    settings.voiceLang = doc.selectVoiceLang.value;
    localStorage.setItem('monitor_voice_lang', settings.voiceLang);
  });

  doc.sliderVolume.addEventListener('input', () => {
    settings.volume = parseFloat(doc.sliderVolume.value);
    doc.spanVolumeVal.textContent = `${Math.round(settings.volume * 100)}%`;
    localStorage.setItem('monitor_volume', settings.volume);
  });

  // Test Chime Action
  doc.btnTestChime.addEventListener('click', () => {
    triggerAudioCall(99, 'Test Patient');
  });

  // Fullscreen toggle action
  doc.btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error(`Error enabling fullscreen: ${err.message}`);
      });
      doc.btnFullscreen.innerHTML = '⚙️ Windowed';
    } else {
      document.exitFullscreen();
      doc.btnFullscreen.innerHTML = '🖥️ Fullscreen';
    }
  });
}

// REST Initial states fetch
async function fetchInitialState() {
  try {
    const queueRes = await fetch('/api/patients/queue');
    if (queueRes.ok) {
      queueData = await queueRes.json();
    }

    const statsRes = await fetch('/api/queue/status');
    if (statsRes.ok) {
      const stats = await statsRes.json();
      currentServingToken = stats.currentServingToken;
      currentServingName = stats.currentServingName;
      avgConsultMin = stats.avgConsultMinutes;
      servedCount = stats.totalServed;
      waitingCount = queueData.filter(p => p.status === 'waiting').length;

      // Extract triage level for current serving patient
      const activePatient = queueData.find(p => p.token === currentServingToken);
      currentServingTriage = activePatient ? activePatient.triage : 'normal';
    }

    updateUI();
  } catch (err) {
    console.error('Failed loading initial queue status:', err.message);
  }
}

// Redraw monitor DOM
function updateUI() {
  // 1. Update Now Serving Hero Card
  if (currentServingToken) {
    doc.servingToken.textContent = `#${currentServingToken}`;
    doc.servingName.textContent = currentServingName;
    
    // Triage badge styles
    doc.servingTriage.className = `triage-tag ${currentServingTriage}`;
    doc.servingTriage.textContent = currentServingTriage;
    doc.servingTriage.style.display = 'inline-block';
  } else {
    doc.servingToken.textContent = '#--';
    doc.servingName.textContent = 'No Patient Active';
    doc.servingTriage.style.display = 'none';
  }

  // 2. Render Waiting list (Shows next 6 waiting patients)
  doc.upcomingRows.innerHTML = '';
  
  const waitingPatients = queueData.filter(p => p.status === 'waiting');
  // Sort waiting patients by priority: urgent (1) -> moderate (2) -> normal (3)
  waitingPatients.sort((a, b) => {
    const priorityMap = { urgent: 1, moderate: 2, normal: 3 };
    return (priorityMap[a.triage] - priorityMap[b.triage]) || (a.token - b.token);
  });

  const displayList = waitingPatients.slice(0, 6);

  if (displayList.length === 0) {
    doc.upcomingRows.innerHTML = '<div class="empty-queue-msg">All patients served. Queue is currently empty.</div>';
  } else {
    displayList.forEach((patient, index) => {
      const waitTime = (index + 1) * avgConsultMin;

      const row = document.createElement('div');
      row.className = 'upcoming-row';
      row.innerHTML = `
        <span class="token-col">#${patient.token}</span>
        <span class="name-col">${patient.name}</span>
        <div>
          <span class="priority-col ${patient.triage}">${patient.triage}</span>
        </div>
        <span class="wait-col">${waitTime} mins</span>
      `;
      doc.upcomingRows.appendChild(row);
    });
  }
}

// Play Paging Chime (Ding Dong synthesizer using Web Audio API)
function playDingDongChime() {
  try {
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioContext.state === 'suspended') {
      audioContext.resume();
    }

    const volume = settings.volume;

    // Ding sound (High Tone - G5)
    const osc1 = audioContext.createOscillator();
    const gain1 = audioContext.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(783.99, audioContext.currentTime); // G5
    gain1.gain.setValueAtTime(0, audioContext.currentTime);
    gain1.gain.linearRampToValueAtTime(volume * 0.3, audioContext.currentTime + 0.05);
    gain1.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.5);
    osc1.connect(gain1);
    gain1.connect(audioContext.destination);
    osc1.start(audioContext.currentTime);
    osc1.stop(audioContext.currentTime + 0.5);

    // Dong sound (Low Tone - E5, delayed by 0.3s)
    const osc2 = audioContext.createOscillator();
    const gain2 = audioContext.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(659.25, audioContext.currentTime + 0.28); // E5
    gain2.gain.setValueAtTime(0, audioContext.currentTime);
    gain2.gain.setValueAtTime(0, audioContext.currentTime + 0.25);
    gain2.gain.linearRampToValueAtTime(volume * 0.3, audioContext.currentTime + 0.32);
    gain2.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.85);
    osc2.connect(gain2);
    gain2.connect(audioContext.destination);
    osc2.start(audioContext.currentTime + 0.25);
    osc2.stop(audioContext.currentTime + 0.85);
  } catch (err) {
    console.error('Audio chime synthesis failed:', err.message);
  }
}

// Speak Token Announcement aloud
function speakTokenAnnouncement(tokenNum, name) {
  if (!('speechSynthesis' in window)) {
    console.warn('Speech synthesis not supported in this browser.');
    return;
  }

  // Cancel any ongoing announcements
  window.speechSynthesis.cancel();

  const volume = settings.volume;
  const langMode = settings.voiceLang;
  
  // Normalize name for reading (e.g. pronounce letters separately if needed, trim spaces)
  const cleanName = name.replace(/[^\w\s\u0B80-\u0BFF]/g, '').trim();

  // Find voices
  const voices = window.speechSynthesis.getVoices();
  const enVoice = voices.find(v => v.lang.toLowerCase().startsWith('en-in')) || 
                  voices.find(v => v.lang.toLowerCase().startsWith('en'));
  const taVoice = voices.find(v => v.lang.toLowerCase().startsWith('ta'));

  const speakTamil = () => {
    if (!taVoice) return;
    const text = `டோக்கன் எண் ${tokenNum}, நோயாளி ${cleanName}, தயவுசெய்து மருத்துவ அறைக்கு வரவும்.`;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = taVoice;
    utterance.lang = taVoice.lang;
    utterance.volume = volume;
    utterance.rate = 0.82; // read slower for clear announcements
    window.speechSynthesis.speak(utterance);
  };

  const speakEnglish = () => {
    const text = `Token number ${tokenNum}, patient ${cleanName}, please proceed to the consultation room.`;
    const utterance = new SpeechSynthesisUtterance(text);
    if (enVoice) {
      utterance.voice = enVoice;
      utterance.lang = enVoice.lang;
    }
    utterance.volume = volume;
    utterance.rate = 0.88;

    // Chain Tamil announcement if bilingual is selected
    if (langMode === 'bilingual' && taVoice) {
      utterance.onend = () => {
        setTimeout(speakTamil, 400);
      };
    }
    window.speechSynthesis.speak(utterance);
  };

  // Dispatch announcement sequences
  if (langMode === 'ta') {
    speakTamil();
  } else {
    speakEnglish();
  }
}

// Trigger Audio Sequence based on settings
function triggerAudioCall(tokenNum, name) {
  if (settings.audioMode === 'mute') return;

  const playChime = settings.audioMode === 'both' || settings.audioMode === 'chime';
  const playVoice = settings.audioMode === 'both' || settings.audioMode === 'voice';

  if (playChime) {
    playDingDongChime();
  }

  if (playVoice) {
    // Delay voice slightly to let the chime tone fade
    const voiceDelay = playChime ? 850 : 0;
    setTimeout(() => {
      speakTokenAnnouncement(tokenNum, name);
    }, voiceDelay);
  }
}
