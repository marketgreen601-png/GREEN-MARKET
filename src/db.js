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

async function audit(actor, action, details) {
  try {
    await db().from('audit_log').insert({ actor, action, details });
  } catch (_) { /* audit hech qachon asosiy ishni to'xtatmaydi */ }
}

module.exports = { db, must, audit };
