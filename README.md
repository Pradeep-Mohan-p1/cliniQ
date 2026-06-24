# ClinicQ 🏥 — Smart Clinic Queue Management Web Application

> **One-liner Pitch:** "The moment a receptionist clicks Call Next — the clinic speaker announces the token in Tamil and English, the patient's phone buzzes with an SMS, and every phone in the waiting room updates instantly without a single refresh."

---

## 1. Problem Statement
In India, **76% of the 1.5 million neighbourhood clinics** still use paper token sheets or local manual boards. This outdated system results in:
* **Waiting Room Overcrowding:** Patients are forced to wait physically in cramped waiting rooms because they have no real-time way to track their turn.
* **Inefficient Patient Prioritisation:** Critical patients (e.g. child with high fever, acute chest pain) wait in the same chronological line as routine prescription checkups.
* **Inefficient Staff Workload:** Receptionists spend hours repeating announcements, dealing with missing patients, and manually tracking wait times.

---

## 2. Solution Overview
**ClinicQ** is a modern full-stack web application designed for neighbourhood clinics.
1. **AI-Powered Triage:** Integrates with Claude API to classify symptoms immediately upon entry into three tiers: *Urgent*, *Moderate*, and *Normal*, automatically promoting urgent patients to the top of their tier.
2. **Dynamic Live Waiting Queue:** Uses Socket.io to sync live waiting positions, progress indicators, and status updates on patients' personal phones.
3. **Bilingual Audio Announcements:** Reception speakers use the browser SpeechSynthesis API to vocalize token numbers and patient instructions in English and Tamil. Supports setting custom Voice Announcement modes: **Bilingual**, **English Only**, or **Tamil Only** dynamically.
4. **Multilingual WhatsApp, SMS, & Email Alerts:** Sends automated alerts (SMS, Email, and WhatsApp via Twilio Sandbox) containing computed wait times in both English and Tamil when patients are exactly 2 tokens away.

---

## 3. Socket Event Diagram

```
[Receptionist clicks "Call Next"]
        |
        v
[Express POST /api/queue/call-next]
        |
        |-- DB (MongoDB/Proxy): shift queue, update session, log consult time
        |-- Compute rolling avgConsultMin from last 10 logs
        |-- Check position-2 patient → trigger SMS, Email, & WhatsApp if unsent
        |
        v
[Socket.io emit to all rooms]
   "queue_updated" → { queue, currentToken, currentName, avgConsultMin, servedCount }
   "token_called"  → { token, name, nextToken, nextName, waitMin }
        |
        v
[Receptionist Screen]              [Patient Screen]
   - Re-render table rows           - Live track token status
   - Update stats & warnings        - Show estimated wait time
   - Show toast notification        - Toggle WhatsApp badge
        |                                   |
        v                                   v
[Browser SpeechSynthesis]         [Alert banner if myToken === currentToken]
   - Announce EN/Tamil based on
     Bilingual/EN/Tamil mode
   - Force voice mapping (ta-IN/en-IN)
```

---

## 4. Setup Instructions

### Prerequisites
* **Node.js** (v18+)
* **MongoDB** (Local instance or MongoDB Atlas Connection URI)

### Installation
1. Clone the project and navigate to the directory:
   ```bash
   cd "Queue Cure"
   ```
2. Install the npm dependencies:
   ```bash
   npm install
   ```
3. Set up the environment variables. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
4. Update `.env` with your active API keys:
   * **`MONGODB_URI`**: e.g., `mongodb://127.0.0.1:27017/clinicq`
   * **`ANTHROPIC_API_KEY`**: Your Claude developer key.
   * **`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE`**: Twilio configuration values.
   * **`TWILIO_WHATSAPP_PHONE`**: Twilio WhatsApp sender number (defaults to sandbox `whatsapp:+14155238886` if omitted).
   * **`EMAIL_USER`, `EMAIL_PASS`**: Nodemailer Gmail credentials.

### Run in Development Mode
1. Start MongoDB locally (if not using an Atlas URI):
   * On Windows, make sure the MongoDB Service is running in `services.msc`.
2. Launch the application:
   ```bash
   npm run dev
   ```
3. Open the dashboards in your web browser:
   * **Receptionist Panel:** [http://localhost:3000/receptionist](http://localhost:3000/receptionist)
   * **Patient Waiting Tracker:** [http://localhost:3000/patient](http://localhost:3000/patient)

---

## 5. API Documentation

### 1. Patients

#### `POST /api/patients/add`
Adds a patient to the waiting line and returns their assigned token.
* **Request Body:**
  ```json
  {
    "name": "Arjun Kumar",
    "age": 42,
    "phone": "+919876543210",
    "email": "arjun@example.com",
    "complaint": "Severe pressure and pain in chest radiating to left arm",
    "triage": "urgent", // Optional, will auto-classify if omitted
    "triageReason": "Sign of acute myocardial infarction" // Optional
  }
  ```
* **Response (201 Created):**
  ```json
  {
    "_id": "603d2b2f8e12b82e1c9d4b29",
    "token": 4,
    "name": "Arjun Kumar",
    "age": 42,
    "phone": "+919876543210",
    "email": "arjun@example.com",
    "complaint": "Severe pressure and pain in chest radiating to left arm",
    "triage": "urgent",
    "triageReason": "Sign of acute myocardial infarction",
    "status": "waiting",
    "estimatedWaitMinutes": 6,
    "notificationSent": false,
    "smsDeliveryFailed": false,
    "addedAt": "2026-06-24T13:20:00.000Z"
  }
  ```

#### `GET /api/patients/queue`
Retrieves the list of active patients currently waiting or being served.
* **Response (200 OK):**
  ```json
  [
    {
      "token": 4,
      "name": "Arjun Kumar",
      "triage": "urgent",
      "status": "serving",
      "estimatedWaitMinutes": 0
    },
    {
      "token": 5,
      "name": "Muthu",
      "triage": "urgent",
      "status": "waiting",
      "estimatedWaitMinutes": 7
    }
  ]
  ```

#### `GET /api/patients/status/:token`
Retrieve detailed status for a specific patient token.
* **Response (200 OK):**
  ```json
  {
    "token": 4,
    "name": "Arjun Kumar",
    "age": 42,
    "phone": "+919876543210",
    "email": "arjun@example.com",
    "complaint": "Severe pressure and pain in chest",
    "triage": "urgent",
    "triageReason": "Sign of acute myocardial infarction",
    "status": "serving",
    "whatsappSent": true,
    "whatsappFailed": false,
    "smsFailed": false,
    "estimatedWaitMinutes": 0,
    "addedAt": "2026-06-24T13:20:00.000Z",
    "calledAt": "2026-06-24T13:22:00.000Z"
  }
  ```

---

### 2. Queue Control

#### `POST /api/queue/call-next`
Sets the next patient in line to "serving", and marks the previously serving patient as "served".
* **Response (200 OK):**
  ```json
  {
    "message": "Called next patient successfully",
    "currentServing": {
      "token": 5,
      "name": "Muthu"
    },
    "session": {
      "avgConsultMinutes": 7,
      "totalServed": 1
    }
  }
  ```

#### `POST /api/queue/skip`
Skips the patient currently being served and marks their status as "skipped".
* **Response (200 OK):**
  ```json
  {
    "message": "Token #5 has been skipped."
  }
  ```

#### `GET /api/queue/status`
Returns metrics of the active clinic session.
* **Response (200 OK):**
  ```json
  {
    "currentServingToken": 5,
    "currentServingName": "Muthu",
    "avgConsultMinutes": 7,
    "queueLength": 4,
    "totalServed": 1
  }
  ```

---

### 3. Triage & Notifications

#### `POST /api/triage`
Submits symptoms to Claude AI for classification.
* **Request Body:**
  ```json
  { "name": "Raj", "age": 30, "complaint": "Severe stomach pain and fever" }
  ```
* **Response (200 OK):**
  ```json
  {
    "level": "moderate",
    "reason": "Abdominal pain with fever indicates acute gastroenteritis or appendicitis risk.",
    "estimatedMinutes": 15
  }
  ```

#### `POST /api/notify/sms`
Manually triggers an SMS notification alert.
* **Request Body:** `{ "token": 4 }`
* **Response (200 OK):**
  ```json
  { "message": "SMS notification sent successfully." }
  ```

#### `POST /api/notify/whatsapp`
Manually triggers a WhatsApp notification alert.
* **Request Body:** `{ "token": 4 }`
* **Response (200 OK):**
  ```json
  { "message": "WhatsApp notification sent successfully." }
  ```

---

## 6. Architectural Thought Process

### Dynamic Wait Time Engine
Rather than using static wait estimates, ClinicQ logs real consult times.
1. When a patient is marked as served, `elapsedMinutes = (now - calledAt) / 60000` is computed.
2. Extremely short/long consult logs (less than 1 minute or greater than 90 minutes) are discarded to avoid corrupting the averages due to receptionist errors.
3. The server computes a rolling average using the last **10 logs**.
4. The waiting list is prioritized (Urgent -> Moderate -> Normal). For any patient at sorted index `i` (representing how many people wait in front of them), the estimated wait is calculated as:
   $$\text{Estimated Wait} = (i + 1) \times \text{Average Consult Minutes}$$
5. If the system has recorded less than **3 consultations**, a sensible default of **7 minutes** is used. The patient screen displays a badge explaining the source of the estimate (e.g. *Default waiting time* vs. *Based on last 6 consultations*).

### Concurrency Protection & Double-Click Mitigation
In active clinics, multiple receptionists might trigger controls at the same time.
1. **Debouncing:** UI control buttons on the receptionist panel are locked/disabled for **2 seconds** immediately upon clicking.
2. **Optimistic Locking & Automatic Transaction Retries**: The backend updates the active session using Mongoose's optimistic concurrency control (`optimisticConcurrency: true`). If two save events are triggered concurrently, the second save event fails with a `VersionError`. The backend catches this error, fetches the fresh session from the database, implements a randomized jitter delay (to spread out query spikes), and retries saving automatically up to 3 times to ensure zero receptionist conflicts.

### Offline Database Fail-Safe Proxy
Mongoose queues database queries during offline database states, leading to 10-second request timeouts and crashing. To ensure immediately runnable development and demo states, ClinicQ utilizes a connection-state Proxy wrapper on all Mongoose models (`fallbackDb.js`). If MongoDB is offline, the wrapper transparently redirects all database queries and updates to a fully functional in-memory store.

### Speech Synthesis Engine & Diagnostic Warns
Browser text-to-speech relies on local device voice engines. We implemented explicit voice querying (`speechSynthesis.getVoices()`) to search for and bind native Tamil (`ta-IN`) and English (`en-IN`) voices directly to the utterances. Furthermore, a voice pack scan runs on dashboard initialization; if the device lacks a Tamil TTS engine, it renders a warning banner explaining how to install it.

### WhatsApp and SMS Notification Pipelines
SMS, Email, and WhatsApp warnings are triggered asynchronously to prevent thread blocking. Twilio SMS and WhatsApp notifications utilize a **30-second delay retry loop** upon transmission failures. If the retry fails, the database patient document updates with `smsFailed: true` or `whatsappFailed: true`, broadcasting instantly via sockets to show delivery warnings on the receptionist queue panel.

---

## 7. Demo Details
* **Demo Video Link:** [https://yourapp.com/demo](https://yourapp.com/demo) *(Placeholder)*
* **Live Deployment URL:** [https://clinicq-demo.herokuapp.com](https://clinicq-demo.herokuapp.com) *(Placeholder)*
