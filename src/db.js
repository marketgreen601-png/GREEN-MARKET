'use strict';
const { createClient } = require('@supabase/supabase-js');
const { config } = require('./config');

let client = null;

function db() {
  if (!client) {
    if (!config.supabaseUrl || !config.supabaseSecretKey) {
      throw new Error('SUPABASE_NOT_CONFIGURED');
    }
    client = createClient(config.supabaseUrl, config.supabaseSecretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

// Supabase javobidagi xatoni tashlaydi
function must({ data, error }) {
  if (error) {
    const e = new Error(error.message || 'DB_ERROR');
    e.db = error;
    throw e;
  }
  return data;
}

/** Audit yozuvi fonda yoziladi — javobni kutib turmaydi. */
function audit(actor, action, details) {
  Promise.resolve()
    .then(() => db().from('audit_log').insert({ actor, action, details }))
    .then((r) => { if (r && r.error) console.warn('[audit]', r.error.message); }, (e) => console.warn('[audit]', e.message));
  return Promise.resolve();
}

module.exports = { db, must, audit };
