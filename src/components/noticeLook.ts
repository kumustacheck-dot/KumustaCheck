import type { IconName } from './ui';
import type { PlanId } from '../lib/plans';
import { colors } from '../lib/theme';
import type { NotificationType } from '../lib/types';

/** Icon, colours and plan label for each kind of notification (Notifications screen and Home). */
export const NOTICE_LOOK: Record<NotificationType, { icon: IconName; color: string; bg: string; plan?: PlanId }> = {
  missed_checkin: { icon: 'time-outline', color: colors.call, bg: colors.callSoft },
  sos: { icon: 'warning-outline', color: colors.danger, bg: colors.dangerSoft },
  sos_resolved: { icon: 'shield-checkmark-outline', color: colors.primary, bg: colors.primarySoft },
  followup: { icon: 'people-outline', color: colors.primary, bg: colors.primarySoft },
  checkin: { icon: 'checkmark', color: colors.primary, bg: colors.primarySoft },
  routine: { icon: 'list-outline', color: colors.primary, bg: colors.primarySoft },
  post: { icon: 'chatbubble-outline', color: colors.primary, bg: colors.primarySoft },
  comment: { icon: 'chatbubbles-outline', color: '#1D4ED8', bg: '#E0EAFF', plan: 'basic' },
  mention: { icon: 'at-outline', color: colors.primary, bg: colors.primarySoft },
  feeling: { icon: 'happy-outline', color: colors.call, bg: colors.callSoft },
  calendar: { icon: 'calendar-outline', color: '#1D4ED8', bg: '#E0EAFF', plan: 'basic' },
  location_request: { icon: 'location-outline', color: '#1D4ED8', bg: '#E0EAFF', plan: 'basic' },
  location_response: { icon: 'location-outline', color: '#1D4ED8', bg: '#E0EAFF', plan: 'basic' },
  location_stopped: { icon: 'eye-off-outline', color: colors.textMuted, bg: '#EEF1F0' },
  status: { icon: 'flag-outline', color: colors.primary, bg: colors.primarySoft },
  plan: { icon: 'star-outline', color: '#7E22CE', bg: '#F1E4FD' },
  trip: { icon: 'flag-outline', color: '#7E22CE', bg: '#F1E4FD', plan: 'plus' },
  pulse: { icon: 'pulse-outline', color: '#7E22CE', bg: '#F1E4FD', plan: 'plus' },
  smart_alert: { icon: 'alert-circle-outline', color: colors.call, bg: colors.callSoft, plan: 'plus' },
  support: { icon: 'help-buoy-outline', color: colors.primary, bg: colors.primarySoft },
  circle: { icon: 'people-outline', color: colors.primary, bg: colors.primarySoft },
};
