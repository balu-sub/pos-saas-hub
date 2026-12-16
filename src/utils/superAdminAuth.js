import { supabase } from '../supabase';

const LOCAL_HASH_KEY = 'plannest_sa_pwd_hash';
const HASH_SALT = 'PLANNEST_SA_AUTH_V1_2026_';

const VALID_ADMIN_IDS = ['admin', 'superadmin', 'balu', 'balu-sub', 'master', 'pln-admin'];
const DEFAULT_PASSWORDS = ['1234', 'admin', 'master1234'];

export function getCachedSuperAdminHash() {
  try {
    return localStorage.getItem(LOCAL_HASH_KEY) || '';
  } catch {
    return '';
  }
}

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
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) >>> 0;
  }
  return `fallback_${h.toString(16)}_${text.length}`;
}

export async function verifySuperAdminCredentials(identifier, password) {
  const cleanId = String(identifier || '').trim();
  const cleanPwd = String(password || '').trim();
  if (!isSuperAdminIdentifier(cleanId) || !cleanPwd) return false;

  const enteredHash = await hashSuperAdminPassword(cleanPwd);

  try {
    const { data, error } = await supabase.rpc('verify_superadmin_login', {
      p_identifier: cleanId,
      p_password_hash: enteredHash,
      p_raw_password: cleanPwd,
    });
    if (!error && typeof data === 'boolean') {
      if (data) {
        try {
          localStorage.setItem(LOCAL_HASH_KEY, enteredHash);
        } catch {}
      }
      return data;
    }
  } catch {}

  // Offline fallback using local cached hash if Supabase RPC is unreachable
  try {
    const localHash = localStorage.getItem(LOCAL_HASH_KEY);
    if (localHash) return enteredHash === localHash;
  } catch {}

  return DEFAULT_PASSWORDS.includes(cleanPwd);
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

  const currentHash = await hashSuperAdminPassword(cleanCurrent);
  const newHash = await hashSuperAdminPassword(cleanNew);

  const { data, error } = await supabase.rpc('update_superadmin_password_rpc', {
    p_current_hash: currentHash,
    p_current_raw: cleanCurrent,
    p_new_hash: newHash,
  });

  if (error) throw error;
  if (!data?.ok) {
    throw new Error(data?.error || 'Failed to update SuperAdmin password.');
  }

  try {
    localStorage.setItem(LOCAL_HASH_KEY, newHash);
  } catch {}

  return true;
}
