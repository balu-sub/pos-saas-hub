import { supabase } from '../supabase';

const CONFIG_STORE_ID = 'SYS-SUPERADMIN-AUTH';
const LOCAL_HASH_KEY = 'plannest_sa_pwd_hash';
const HASH_SALT = 'PLANNEST_SA_AUTH_V1_2026_';

const VALID_ADMIN_IDS = ['admin', 'superadmin', 'balu', 'balu-sub', 'master', 'pln-admin'];
const DEFAULT_PASSWORDS = ['1234', 'admin', 'master1234'];

export function isSuperAdminIdentifier(identifier) {
  const lower = String(identifier || '').trim().toLowerCase();
  return VALID_ADMIN_IDS.includes(lower);
}

export async function hashSuperAdminPassword(password) {
  const text = HASH_SALT + String(password || '');
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic encoding if SubtleCrypto is unavailable
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) >>> 0;
  }
  return `fallback_${h.toString(16)}_${text.length}`;
}

export async function getStoredSuperAdminHash() {
  try {
    const { data, error } = await supabase
      .from('stores')
      .select('bill_config')
      .eq('id', CONFIG_STORE_ID)
      .maybeSingle();

    if (!error && data?.bill_config?.superadmin_password_hash) {
      const remoteHash = String(data.bill_config.superadmin_password_hash);
      try {
        localStorage.setItem(LOCAL_HASH_KEY, remoteHash);
      } catch {}
      return remoteHash;
    }
  } catch {}

  try {
    return localStorage.getItem(LOCAL_HASH_KEY) || null;
  } catch {
    return null;
  }
}

export async function verifySuperAdminPassword(password) {
  const cleanPwd = String(password || '').trim();
  if (!cleanPwd) return false;

  const storedHash = await getStoredSuperAdminHash();
  if (storedHash) {
    const enteredHash = await hashSuperAdminPassword(cleanPwd);
    return enteredHash === storedHash;
  }

  return DEFAULT_PASSWORDS.includes(cleanPwd);
}

export async function verifySuperAdminCredentials(identifier, password) {
  if (!isSuperAdminIdentifier(identifier)) return false;
  return await verifySuperAdminPassword(password);
}

export async function updateSuperAdminPassword(currentPassword, newPassword) {
  const cleanCurrent = String(currentPassword || '').trim();
  const cleanNew = String(newPassword || '').trim();

  if (!cleanCurrent) {
    throw new Error('Please enter your current SuperAdmin password.');
  }
  if (cleanNew.length < 4) {
    throw new Error('New password must be at least 4 characters long.');
  }

  const isValidCurrent = await verifySuperAdminPassword(cleanCurrent);
  if (!isValidCurrent) {
    throw new Error('Current password is incorrect.');
  }

  const newHash = await hashSuperAdminPassword(cleanNew);
  const nowIso = new Date().toISOString();

  const { data: existing } = await supabase
    .from('stores')
    .select('id')
    .eq('id', CONFIG_STORE_ID)
    .maybeSingle();

  const payload = {
    name: 'System SuperAdmin Auth',
    apptype: 'system_config',
    bill_prefix: 'SYS',
    starting_bill_no: 1,
    is_active: false,
    bill_config: {
      superadmin_password_hash: newHash,
      updated_at: nowIso,
    },
  };

  if (existing?.id) {
    const { error } = await supabase
      .from('stores')
      .update(payload)
      .eq('id', CONFIG_STORE_ID);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from('stores')
      .insert([{ id: CONFIG_STORE_ID, ...payload }]);
    if (error) throw error;
  }

  try {
    localStorage.setItem(LOCAL_HASH_KEY, newHash);
  } catch {}

  return true;
}
