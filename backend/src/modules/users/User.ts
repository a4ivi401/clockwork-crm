import type { Locale } from '../../core/i18n/Locale.js';

export interface UserRecord {
  id: string;
  login: string;
  passwordHash: string;
  name: string;
  avatarPath: string | null;
  hourlyRate: number;
  paymentDetails: string;
  locale: Locale;
  createdAt: Date;
}

/** Public (safe to serialize) view of a user. */
export interface UserProfile {
  id: string;
  login: string;
  name: string;
  avatarUrl: string | null;
  hourlyRate: number;
  paymentDetails: string;
  locale: Locale;
}

export function toProfile(u: UserRecord): UserProfile {
  return {
    id: u.id,
    login: u.login,
    name: u.name,
    avatarUrl: u.avatarPath ? `/api/uploads/${u.avatarPath}` : null,
    hourlyRate: u.hourlyRate,
    paymentDetails: u.paymentDetails,
    locale: u.locale,
  };
}
