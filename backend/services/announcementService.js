/**
 * Optional server-side Text-to-Speech fallback using Google Cloud TTS.
 * Standard announcements are triggered client-side via the Web Speech API.
 */
async function generateTTSBuffer(text, languageCode = 'en-IN') {
  // If Google Cloud credentials are set, this could be instantiated:
  // const textToSpeech = require('@google-cloud/text-to-speech');
  // const client = new textToSpeech.TextToSpeechClient();
  
  // For standard deployment, since client-side Web Speech API is the primary channel,
  // we return a mock indicator if keys are missing.
  console.log(`[TTS SERVER FALLBACK] Generating voice buffer for: "${text}" [${languageCode}]`);
  
  // Return mock buffer object
  return {
    mock: true,
    text,
    languageCode,
    contentType: 'audio/mp3',
    data: Buffer.from([])
  };
}

module.exports = {
  generateTTSBuffer
};
