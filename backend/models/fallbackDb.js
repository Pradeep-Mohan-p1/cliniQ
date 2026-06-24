const mongoose = require('mongoose');

// In-memory data store for patients and sessions
const stores = {
  Patient: [],
  Session: []
};

// Global flag to track if we should force fallback
let forceFallback = false;

function getStore(modelName) {
  return stores[modelName];
}

// Simple query matcher for in-memory docs
function matchQuery(doc, query) {
  if (!query) return true;
  for (const key in query) {
    const val = query[key];
    if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      if ('$gte' in val) {
        if (!(doc[key] >= val.$gte)) return false;
      }
      if ('$in' in val) {
        if (!val.$in.includes(doc[key])) return false;
      }
    } else {
      if (doc[key] instanceof Date && val instanceof Date) {
        if (doc[key].getTime() !== val.getTime()) return false;
      } else if (doc[key] !== val) {
        return false;
      }
    }
  }
  return true;
}

// Thenable Mongoose Query Mock
class MongooseQuery {
  constructor(execFn) {
    this.execFn = execFn;
    this.sortObj = null;
  }

  sort(sortObj) {
    this.sortObj = sortObj;
    return this;
  }

  async then(resolve, reject) {
    try {
      const res = await this.execFn(this.sortObj);
      resolve(res);
    } catch (err) {
      reject(err);
    }
  }
}

// Wrap real models with Proxy
function wrapModel(modelName, realModel) {
  const defaults = modelName === 'Patient' ? {
    status: 'waiting',
    addedAt: () => new Date(),
    estimatedWaitMinutes: 0,
    notificationSent: false,
    smsDeliveryFailed: false,
    whatsappSent: false,
    whatsappFailed: false
  } : {
    avgConsultMinutes: 7,
    consultTimeLogs: [],
    currentServingToken: null,
    currentServingName: '',
    totalServed: 0,
    lastCallTime: null
  };

  class InMemoryDoc {
    constructor(data) {
      // Copy defaults
      for (const key in defaults) {
        if (typeof defaults[key] === 'function') {
          this[key] = defaults[key]();
        } else {
          this[key] = defaults[key];
        }
      }
      // Copy passed data
      Object.assign(this, data);
      
      if (!this._id) {
        this._id = modelName + '_' + Math.random().toString(36).substr(2, 9);
      }
      this.__v = 0;
    }

    async save() {
      const store = getStore(modelName);
      const index = store.findIndex(d => d._id === this._id);
      
      if (index === -1) {
        // Assign token for Patient if not present
        if (modelName === 'Patient' && !this.token) {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const todayPatients = store.filter(p => p.addedAt >= today);
          const maxToken = todayPatients.reduce((max, p) => p.token > max ? p.token : max, 0);
          this.token = maxToken + 1;
        }
        store.push(this);
      } else {
        // Simulate Mongoose Versioning conflict if optimisticConcurrency is enabled
        if (modelName === 'Session' && this.__v !== store[index].__v) {
          const versionError = new Error('[CONCURRENCY ALERT] Optimistic locking conflict.');
          versionError.name = 'VersionError';
          throw versionError;
        }
        this.__v += 1;
        store[index] = this;
      }
      return this;
    }
  }

  // Model constructor wrapper (allows new Patient(data) or new Session(data))
  function ModelConstructor(data) {
    if (mongoose.connection.readyState === 1 && !forceFallback) {
      try {
        return new realModel(data);
      } catch (err) {
        console.warn(`[Mongoose Fallback] Creating document failed, switching to in-memory: ${err.message}`);
        forceFallback = true;
      }
    }
    return new InMemoryDoc(data);
  }

  // Define static query helper methods
  ModelConstructor.find = function(query) {
    return new MongooseQuery(async (sortObj) => {
      if (mongoose.connection.readyState === 1 && !forceFallback) {
        try {
          return await realModel.find(query);
        } catch (err) {
          console.warn(`[Mongoose Fallback] find query failed, switching to in-memory: ${err.message}`);
          forceFallback = true;
        }
      }
      
      // Run in memory
      const store = getStore(modelName);
      let results = store.filter(doc => matchQuery(doc, query));
      if (sortObj) {
        results.sort((a, b) => {
          for (const key in sortObj) {
            const dir = sortObj[key];
            if (a[key] < b[key]) return -1 * dir;
            if (a[key] > b[key]) return 1 * dir;
          }
          return 0;
        });
      }
      // Return wrapped docs that have .save()
      return results.map(r => r instanceof InMemoryDoc ? r : new InMemoryDoc(r));
    });
  };

  ModelConstructor.findOne = function(query) {
    return new MongooseQuery(async (sortObj) => {
      if (mongoose.connection.readyState === 1 && !forceFallback) {
        try {
          // If sorting is chained, we return the real query so it can chain
          if (sortObj) {
            return await realModel.findOne(query).sort(sortObj);
          }
          return await realModel.findOne(query);
        } catch (err) {
          console.warn(`[Mongoose Fallback] findOne query failed, switching to in-memory: ${err.message}`);
          forceFallback = true;
        }
      }

      // Run in memory
      const store = getStore(modelName);
      let results = store.filter(doc => matchQuery(doc, query));
      if (sortObj) {
        results.sort((a, b) => {
          for (const key in sortObj) {
            const dir = sortObj[key];
            if (a[key] < b[key]) return -1 * dir;
            if (a[key] > b[key]) return 1 * dir;
          }
          return 0;
        });
      }
      const match = results[0] || null;
      return match ? (match instanceof InMemoryDoc ? match : new InMemoryDoc(match)) : null;
    });
  };

  ModelConstructor.countDocuments = function(query) {
    return new MongooseQuery(async () => {
      if (mongoose.connection.readyState === 1 && !forceFallback) {
        try {
          return await realModel.countDocuments(query);
        } catch (err) {
          console.warn(`[Mongoose Fallback] countDocuments failed, switching to in-memory: ${err.message}`);
          forceFallback = true;
        }
      }

      // Run in memory
      const store = getStore(modelName);
      return store.filter(doc => matchQuery(doc, query)).length;
    });
  };

  return ModelConstructor;
}

module.exports = wrapModel;
