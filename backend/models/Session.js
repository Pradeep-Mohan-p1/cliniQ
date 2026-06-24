const mongoose = require('mongoose');

const SessionSchema = new mongoose.Schema({
  date: { 
    type: Date, 
    required: true, 
    unique: true,
    default: () => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d;
    }
  },
  avgConsultMinutes: { 
    type: Number, 
    default: 7 
  },
  consultTimeLogs: { 
    type: [Number], 
    default: [] 
  },
  currentServingToken: { 
    type: Number, 
    default: null 
  },
  currentServingName: { 
    type: String, 
    default: '' 
  },
  totalServed: { 
    type: Number, 
    default: 0 
  },
  lastCallTime: { 
    type: Date, 
    default: null 
  }
}, {
  // Enables optimistic concurrency control (version __v checking on saves)
  optimisticConcurrency: true
});

const SessionModel = mongoose.model('Session', SessionSchema);
module.exports = require('./fallbackDb')('Session', SessionModel);
