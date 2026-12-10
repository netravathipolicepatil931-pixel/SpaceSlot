import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function normalizeSupabaseUrl(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  return cleaned.replace(/\/rest\/v1$/i, '');
}

const supabaseUrl = normalizeSupabaseUrl(
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
);
const supabaseAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
const supabaseSecretKey = (process.env.SUPABASE_SECRET_KEY || '').trim();

if (!supabaseUrl || !supabaseAnonKey || !supabaseSecretKey) {
  throw new Error(
    'Server Supabase configuration missing: SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and SUPABASE_SECRET_KEY are required.',
  );
}

export const supabaseAdmin: SupabaseClient = createClient(supabaseUrl, supabaseSecretKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  return createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export interface JwtPayloadInfo {
  sub?: string;
  email?: string;
  amr?: Array<{ method?: string; timestamp?: number }>;
}

export function decodeJwtPayload(token: string): JwtPayloadInfo | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = Buffer.from(parts[1], 'base64url').toString('utf8');
    return JSON.parse(json) as JwtPayloadInfo;
  } catch {
    return null;
  }
}

export function hasOtpAuthMethod(token: string): boolean {
  const payload = decodeJwtPayload(token);
  if (!payload || !Array.isArray(payload.amr)) return false;
  return payload.amr.some((entry) => entry.method === 'otp');
}

