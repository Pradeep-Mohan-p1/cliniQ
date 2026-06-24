const twilio = require('twilio');

/**
 * Sends a bilingual SMS alert to a patient when they are 2 tokens away from being called.
 * Implements a retry-once policy after 30 seconds if the initial attempt fails.
 * 
 * @param {string} phone Patient's phone number in +91XXXXXXXXXX or standard format.
 * @param {number} token Patient's assigned token number.
 * @param {string} name Patient's name.
 * @param {number} waitMins Estimated waiting time in minutes.
 * @returns {Promise<{success: boolean, error?: string, mock?: boolean}>}
 */
async function sendSMS(phone, token, name, waitMins) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromPhone = process.env.TWILIO_PHONE;

  const smsContent = `ClinicQ Alert 🏥
Token #${token} - ${name}

You are 2 patients away! Please return to the clinic now.

நீங்கள் 2 பேருக்கு பின்னால் உள்ளீர்கள்! இப்போதே கிளினிக்கிற்கு திரும்புங்கள்.

Est. wait: ~${waitMins} minutes / ~${waitMins} நிமிடங்கள்`;

  // Fallback to Mock Logger if Twilio environmental variables are missing
  if (!accountSid || !authToken || !fromPhone) {
    console.log(`\n--- [SMS MOCK DELIVERY] ---\nTo: ${phone}\nContent:\n${smsContent}\n---------------------------\n`);
    return { success: true, mock: true };
  }

  const client = twilio(accountSid, authToken);

  const attemptSend = async () => {
    return await client.messages.create({
      body: smsContent,
      from: fromPhone,
      to: phone
    });
  };

  try {
    const message = await attemptSend();
    console.log(`[SMS SUCCESS] SID: ${message.sid} to ${phone}`);
    return { success: true, messageSid: message.sid };
  } catch (error) {
    console.warn(`[SMS FAILURE] Initial attempt failed for ${phone}: ${error.message}. Retrying in 30 seconds...`);
    
    // Wait for 30 seconds before retrying
    await new Promise(resolve => setTimeout(resolve, 30000));

    try {
      const message = await attemptSend();
      console.log(`[SMS SUCCESS (RETRY)] SID: ${message.sid} to ${phone}`);
      return { success: true, messageSid: message.sid };
    } catch (retryError) {
      console.error(`[SMS FAILURE (FATAL)] Retry failed for ${phone}: ${retryError.message}`);
      return { success: false, error: retryError.message };
    }
  }
}

/**
 * Sends a bilingual WhatsApp alert to a patient when they are 2 tokens away from being called.
 * Implements a retry-once policy after 30 seconds if the initial attempt fails.
 * 
 * @param {string} phone Patient's phone number
 * @param {number} token Patient's assigned token number.
 * @param {string} name Patient's name.
 * @param {number} waitMins Estimated waiting time in minutes.
 * @returns {Promise<{success: boolean, error?: string, mock?: boolean}>}
 */
async function sendWhatsApp(phone, token, name, waitMins) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromPhone = process.env.TWILIO_PHONE;
  
  let whatsappFrom = process.env.TWILIO_WHATSAPP_PHONE;
  if (!whatsappFrom) {
    if (fromPhone) {
      whatsappFrom = fromPhone.startsWith('whatsapp:') ? fromPhone : `whatsapp:${fromPhone}`;
    } else {
      whatsappFrom = 'whatsapp:+14155238886'; // default Twilio sandbox
    }
  } else if (!whatsappFrom.startsWith('whatsapp:')) {
    whatsappFrom = `whatsapp:${whatsappFrom}`;
  }

  let formattedTo = phone.trim();
  if (/^\d{10}$/.test(formattedTo)) {
    formattedTo = `+91${formattedTo}`;
  }
  if (!formattedTo.startsWith('whatsapp:')) {
    formattedTo = `whatsapp:${formattedTo}`;
  }

  const whatsappContent = `ClinicQ WhatsApp Alert 🏥
Token #${token} - ${name}

You are 2 patients away! Please return to the clinic now.

நீங்கள் 2 பேருக்கு பின்னால் உள்ளீர்கள்! இப்போதே கிளினிக்கிற்கு திரும்புங்கள்.

Est. wait: ~${waitMins} minutes / ~${waitMins} நிமிடங்கள்`;

  if (!accountSid || !authToken || !fromPhone) {
    console.log(`\n--- [WHATSAPP MOCK DELIVERY] ---\nTo: ${formattedTo}\nFrom: ${whatsappFrom}\nContent:\n${whatsappContent}\n---------------------------------\n`);
    return { success: true, mock: true };
  }

  const client = twilio(accountSid, authToken);

  const attemptSend = async () => {
    return await client.messages.create({
      body: whatsappContent,
      from: whatsappFrom,
      to: formattedTo
    });
  };

  try {
    const message = await attemptSend();
    console.log(`[WhatsApp SUCCESS] SID: ${message.sid} to ${formattedTo}`);
    return { success: true, messageSid: message.sid };
  } catch (error) {
    console.warn(`[WhatsApp FAILURE] Initial attempt failed for ${formattedTo}: ${error.message}. Retrying in 30 seconds...`);
    
    // Wait for 30 seconds before retrying
    await new Promise(resolve => setTimeout(resolve, 30000));

    try {
      const message = await attemptSend();
      console.log(`[WhatsApp SUCCESS (RETRY)] SID: ${message.sid} to ${formattedTo}`);
      return { success: true, messageSid: message.sid };
    } catch (retryError) {
      console.error(`[WhatsApp FAILURE (FATAL)] Retry failed for ${formattedTo}: ${retryError.message}`);
      return { success: false, error: retryError.message };
    }
  }
}

function isConfigured() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromPhone = process.env.TWILIO_PHONE;
  return !!(accountSid && authToken && fromPhone && 
            !accountSid.includes('placeholder') && 
            !authToken.includes('placeholder'));
}

module.exports = { sendSMS, sendWhatsApp, isConfigured };
