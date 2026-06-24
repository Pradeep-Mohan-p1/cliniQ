const nodemailer = require('nodemailer');

/**
 * Creates a Nodemailer transporter. Falls back to mock if details are missing.
 */
function getTransporter() {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass }
  });
}

/**
 * Sends a Queue Confirmation Email when a patient is first added.
 */
async function sendConfirmationEmail(email, token, name, waitMins) {
  const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
  const trackLink = `${baseUrl}/patient?track=${token}`;
  
  const subject = `ClinicQ — Your Token #${token} | உங்கள் டோக்கன் #${token}`;
  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #007bff; text-align: center;">ClinicQ Registration Successful 🏥</h2>
      <hr style="border: 0; border-top: 1px solid #eeeeee;" />
      
      <p>Dear <strong>${name}</strong>,</p>
      <p>You have been added to the clinic queue. Your token details are below:</p>
      
      <div style="background-color: #f7f9fa; padding: 15px; border-radius: 6px; text-align: center; margin: 20px 0;">
        <span style="font-size: 14px; color: #666;">TOKEN NUMBER / டோக்கன் எண்</span><br/>
        <strong style="font-size: 36px; color: #333;">#${token}</strong>
      </div>

      <p><strong>Estimated Wait Time / காத்திருப்பு நேரம்:</strong> ~${waitMins} minutes / நிமிடங்கள்</p>
      
      <div style="text-align: center; margin: 25px 0;">
        <a href="${trackLink}" style="background-color: #28a745; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">
          Track Your Live Status / நேரடி நிலையை சரிபார்க்க
        </a>
      </div>

      <hr style="border: 0; border-top: 1px solid #eeeeee;" />
      <p style="font-size: 14px; color: #555;">Tamil translation:</p>
      <p style="font-style: italic; color: #555;">
        அன்பான ${name}, நீங்கள் வரிசையில் சேர்க்கப்பட்டுள்ளீர்கள். உங்கள் டோக்கன் எண் #${token}. தோராய காத்திருப்பு நேரம் ~${waitMins} நிமிடங்கள்.
      </p>
      <p style="font-size: 12px; color: #999; text-align: center; margin-top: 30px;">ClinicQ © ${new Date().getFullYear()}</p>
    </div>
  `;

  const transporter = getTransporter();
  if (!transporter) {
    console.log(`\n--- [EMAIL MOCK CONFIRMATION] ---\nTo: ${email}\nSubject: ${subject}\nLink: ${trackLink}\nEst. Wait: ${waitMins} mins\n---------------------------------\n`);
    return { success: true, mock: true };
  }

  try {
    await transporter.sendMail({
      from: `"ClinicQ" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: subject,
      html: htmlContent
    });
    console.log(`[EMAIL SUCCESS] Confirmation email sent to ${email}`);
    return { success: true };
  } catch (error) {
    console.error(`[EMAIL FAILURE] Failed sending confirmation to ${email}: ${error.message}`);
    return { success: false, error: error.message };
  }
}

/**
 * Sends an alert email when the patient is 2 tokens away from being called.
 */
async function sendAlmostNextEmail(email, token, name, currentServingToken, waitMins) {
  const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
  const trackLink = `${baseUrl}/patient?track=${token}`;
  
  const subject = `⚠️ Almost Your Turn! Token #${token} | உங்கள் முறை வருகிறது!`;
  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #dc3545; text-align: center;">⚠️ Your Turn is Coming Up!</h2>
      <hr style="border: 0; border-top: 1px solid #eeeeee;" />
      
      <p>Dear <strong>${name}</strong>,</p>
      <p style="font-size: 16px;"><strong>You are 2 patients away!</strong> Please return to the clinic waiting room immediately.</p>
      
      <div style="background-color: #fff3cd; color: #856404; padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid #ffeeba;">
        <strong>Current Token Serving:</strong> #${currentServingToken || 'None'}<br/>
        <strong>Your Token:</strong> #${token}<br/>
        <strong>Est. Wait Remaining:</strong> ~${waitMins} minutes
      </div>

      <div style="text-align: center; margin: 25px 0;">
        <a href="${trackLink}" style="background-color: #007bff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">
          View Live Queue / வரிசையை பார்க்கவும்
        </a>
      </div>

      <hr style="border: 0; border-top: 1px solid #eeeeee;" />
      <p style="font-size: 14px; color: #555;">Tamil translation:</p>
      <p style="font-style: italic; color: #555;">
        நீங்கள் 2 பேருக்கு பின்னால் உள்ளீர்கள்! இப்போதே கிளினிக்கிற்கு திரும்புங்கள். தற்போதைய சேவை டோக்கன்: #${currentServingToken || 'இல்லை'}, உங்கள் டோக்கன்: #${token}, காத்திருப்பு நேரம்: ~${waitMins} நிமிடங்கள்.
      </p>
      <p style="font-size: 12px; color: #999; text-align: center; margin-top: 30px;">ClinicQ © ${new Date().getFullYear()}</p>
    </div>
  `;

  const transporter = getTransporter();
  if (!transporter) {
    console.log(`\n--- [EMAIL MOCK ALMOST-NEXT] ---\nTo: ${email}\nSubject: ${subject}\nLink: ${trackLink}\n---------------------------------\n`);
    return { success: true, mock: true };
  }

  try {
    await transporter.sendMail({
      from: `"ClinicQ" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: subject,
      html: htmlContent
    });
    console.log(`[EMAIL SUCCESS] Alert email sent to ${email}`);
    return { success: true };
  } catch (error) {
    console.error(`[EMAIL FAILURE] Failed sending alert to ${email}: ${error.message}`);
    return { success: false, error: error.message };
  }
}

module.exports = {
  sendConfirmationEmail,
  sendAlmostNextEmail
};
