import { t } from './i18n';
// Subscription tiers from Table 1.1 of the business plan.
// This version uses a demo plan switcher: changing plan does not charge anyone.

export type PlanId = 'free' | 'basic' | 'plus' | 'premium';

export type Feature =
  | 'dailyCheckIn'
  | 'missedCheckInAlerts'
  | 'sos'
  | 'routineChecklist'
  | 'familyFeed'
  | 'manualLocation'
  | 'checkInHistory'
  // Family Basic
  | 'kumustaMoments'
  | 'commentsReactions'
  | 'familyCalendar'
  | 'onDemandLocation'
  | 'milestoneReminders'
  // Family Plus
  | 'familyPulse'
  | 'liveLocation'
  | 'safeArrival'
  | 'voiceCheckIn'
  | 'smartAlerts'
  // Family Premium
  | 'advancedLocationAlerts'
  | 'customSharingSchedules'
  | 'smsNotifications'
  | 'unlimitedMoments'
  | 'activityReports'
  | 'prioritySupport';

export interface Plan {
  id: PlanId;
  name: string;
  /** Short label used on plan badges, e.g. "PLUS". */
  label: string;
  maxMembers: number;
  monthlyPricePhp: number;
  features: Feature[];
  highlights: string[];
}

const free: Feature[] = [
  'dailyCheckIn',
  'missedCheckInAlerts',
  'sos',
  'routineChecklist',
  'familyFeed',
  'manualLocation',
  'checkInHistory',
];
const basic: Feature[] = [
  ...free,
  'kumustaMoments',
  'commentsReactions',
  'familyCalendar',
  'onDemandLocation',
  'milestoneReminders',
];
const plus: Feature[] = [...basic, 'familyPulse', 'liveLocation', 'safeArrival', 'voiceCheckIn', 'smartAlerts'];
const premium: Feature[] = [
  ...plus,
  'advancedLocationAlerts',
  'customSharingSchedules',
  'smsNotifications',
  'unlimitedMoments',
  'activityReports',
  'prioritySupport',
];

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    name: 'Free',
    label: 'FREE',
    maxMembers: 2,
    monthlyPricePhp: 0,
    features: free,
    highlights: [
      t("Daily check-in"),
      t("Missed check-in alerts"),
      t("One-Tap SOS"),
      t("Routine Checklist"),
      t("Manual location"),
      t("Family updates"),
    ],
  },
  basic: {
    id: 'basic',
    name: 'Family Basic',
    label: 'BASIC',
    maxMembers: 4,
    monthlyPricePhp: 99,
    features: basic,
    highlights: [t("Kumusta Moments"), t("Comments and reactions"), t("Family calendar"), t("On-demand location")],
  },
  plus: {
    id: 'plus',
    name: 'Family Plus',
    label: 'PLUS',
    maxMembers: 6,
    monthlyPricePhp: 149,
    features: plus,
    highlights: [t("Family Pulse"), t("Live location"), t("Safe Arrival"), t("Voice check-in"), t("Smart Family Alerts")],
  },
  premium: {
    id: 'premium',
    name: 'Family Premium',
    label: 'PREMIUM',
    maxMembers: 10,
    monthlyPricePhp: 229,
    features: premium,
    highlights: [t("SMS notifications"), t("Unlimited Moments"), t("Activity reports"), t("Custom location schedules"), t("Priority support")],
  },
};

export const PLAN_ORDER: PlanId[] = ['free', 'basic', 'plus', 'premium'];

export function hasFeature(plan: PlanId | undefined, feature: Feature): boolean {
  return PLANS[plan ?? 'free'].features.includes(feature);
}

/** The cheapest plan that includes a feature, for "Available on ..." labels. */
export function planFor(feature: Feature): Plan {
  const id = PLAN_ORDER.find((p) => PLANS[p].features.includes(feature)) ?? 'premium';
  return PLANS[id];
}

/** Kumusta Moments (photo and voice posts) per circle per month below Premium. */
export const MOMENTS_PER_MONTH = 30;

/** Length of the pilot "free trial" of Family Plus. */
export const TRIAL_DAYS = 30;

/** Badge colours for plan labels on screens. */
export const PLAN_BADGE: Record<PlanId, { fg: string; bg: string }> = {
  free: { fg: '#146B43', bg: '#E3F4EA' },
  basic: { fg: '#1D4ED8', bg: '#E0EAFF' },
  plus: { fg: '#7E22CE', bg: '#F1E4FD' },
  premium: { fg: '#9A6700', bg: '#FFF1CC' },
};
