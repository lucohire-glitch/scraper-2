import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __envDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__envDir, '../../.env') });

function getDatabaseUrl() {
  const envUrl = (process.env.DATABASE_URL || '').trim();
  const fallback = 'postgresql://postgres.mmwirkaraakfmazqgagy:5lOBEPh0zxDn4rsM@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres';
  if (!envUrl) return fallback;
  try {
    const parsed = new URL(envUrl);
    if (
      !parsed.hostname ||
      parsed.hostname === 'base' ||
      (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') ||
      (parsed.hostname.startsWith('db.') && parsed.hostname.endsWith('.supabase.co'))
    ) {
      console.warn(`[DB CONFIG] Invalid or IPv6 DATABASE_URL hostname "${parsed.hostname}". Using verified Supabase IPv4 pooler.`);
      return fallback;
    }
    return envUrl;
  } catch {
    return fallback;
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  corsOrigins: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) : true,
  databaseUrl: getDatabaseUrl(),
  jwt: {
    secret: process.env.JWT_SECRET || 'lucohire-super-secret-change-in-prod',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
    folder: process.env.CLOUDINARY_UPLOAD_FOLDER || 'lucohire',
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || 'rzp_live_TwQkwrg2UgCNh1',
    keySecret: process.env.RAZORPAY_KEY_SECRET || 'yFgnRf0VmGbjpsFR5ropYYrb',
  },
  oauth: {
    google: {
      clientId: (process.env.GOOGLE_CLIENT_ID || '229774911337-cs1qkiri0q3bhdcpi7bqbqiaj0thqe4q.apps.googleusercontent.com').replace(/^"|"$/g, '').trim(),
      clientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').replace(/^"|"$/g, '').trim(),
    },
    facebook: {
      appId: (process.env.FACEBOOK_APP_ID || '').replace(/^"|"$/g, '').trim(),
      appSecret: (process.env.FACEBOOK_APP_SECRET || '').replace(/^"|"$/g, '').trim(),
    },
    linkedin: {
      clientId: (process.env.LINKEDIN_CLIENT_ID || '').replace(/^"|"$/g, '').trim(),
      clientSecret: (process.env.LINKEDIN_CLIENT_SECRET || '').replace(/^"|"$/g, '').trim(),
    },
  },
};
