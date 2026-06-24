const mongoose = require('mongoose');

const PatientSchema = new mongoose.Schema({
  token: { 
    type: Number, 
    required: true 
  },
  name: { 
    type: String, 
    required: true,
    trim: true 
  },
  age: { 
    type: Number, 
    required: true 
  },
  phone: { 
    type: String, 
    required: true,
    validate: {
      validator: function(v) {
        // Custom +91XXXXXXXXXX or standard international format check
        return /^\+?[1-9]\d{1,14}$/.test(v);
      },
      message: props => `${props.value} is not a valid phone number!`
    }
  },
  email: { 
    type: String, 
    trim: true,
    lowercase: true,
    default: ''
  },
  complaint: { 
    type: String, 
    required: true,
    trim: true 
  },
  triage: { 
    type: String, 
    enum: ['urgent', 'moderate', 'normal'], 
    default: 'normal' 
  },
  triageReason: { 
    type: String, 
    default: '' 
  },
  status: { 
    type: String, 
    enum: ['waiting', 'serving', 'served', 'skipped'], 
    default: 'waiting' 
  },
  addedAt: { 
    type: Date, 
    default: Date.now 
  },
  calledAt: { 
    type: Date 
  },
  servedAt: { 
    type: Date 
  },
  estimatedWaitMinutes: { 
    type: Number, 
    default: 0 
  },
  notificationSent: { 
    type: Boolean, 
    default: false 
  },
  smsDeliveryFailed: {
    type: Boolean,
    default: false
  },
  whatsappSent: {
    type: Boolean,
    default: false
  },
  whatsappFailed: {
    type: Boolean,
    default: false
  }
});

// Indexing for sorted queue retrieval performance
PatientSchema.index({ status: 1, triage: 1, token: 1 });

const PatientModel = mongoose.model('Patient', PatientSchema);
module.exports = require('./fallbackDb')('Patient', PatientModel);
