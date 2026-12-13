import { NavItem } from '@/design-system/components/AppShell';

export const PATIENT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/(app)/patient', icon: 'dashboard', section: 'Care & Visits' },
  { label: 'Find Doctors', href: '/(app)/patient/doctors', icon: 'search', section: 'Care & Visits' },
  { label: 'Appointments', href: '/(app)/patient/appointments', icon: 'calendar-month', section: 'Care & Visits' },
  { label: 'Live Queue', href: '/(app)/patient/queue', icon: 'groups', section: 'Care & Visits' },
  { label: 'Medicines', href: '/(app)/patient/prescriptions', icon: 'medication', section: 'Clinical Records' },
  { label: 'Lab Reports', href: '/(app)/patient/labs', icon: 'biotech', section: 'Clinical Records' },
  { label: 'Follow-Ups', href: '/(app)/patient/followups', icon: 'event-repeat', section: 'Clinical Records' },
  { label: 'Notifications', href: '/(app)/notifications', icon: 'notifications', section: 'Account' },
  { label: 'Profile & Settings', href: '/(app)/profile', icon: 'settings', section: 'Account' },
];

export const DOCTOR_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/(app)/doctor', icon: 'dashboard', section: 'Patient Flow' },
  { label: 'Consult & Prescribe', href: '/(app)/doctor?section=clinical', icon: 'medical-services', section: 'Patient Flow' },
  { label: 'Break & Availability', href: '/(app)/doctor?section=availability', icon: 'pause-circle-outline', section: 'Operations' },
  { label: 'Ordered Labs', href: '/(app)/doctor?section=labs', icon: 'biotech', section: 'Operations' },
  { label: 'Day Schedule', href: '/(app)/doctor?section=schedule', icon: 'calendar-month', section: 'Operations' },
  { label: 'Notifications', href: '/(app)/notifications', icon: 'notifications', section: 'Account' },
  { label: 'Profile & Settings', href: '/(app)/profile', icon: 'settings', section: 'Account' },
];

export const STAFF_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/(app)/staff', icon: 'dashboard', section: 'Front Desk' },
  { label: 'Arrivals & Check-In', href: '/(app)/staff?section=arrivals', icon: 'how-to-reg', section: 'Front Desk' },
  { label: 'Walk-In & Register', href: '/(app)/staff?section=walkin', icon: 'person-add', section: 'Front Desk' },
  { label: 'Lab Processing Desk', href: '/(app)/staff?section=labs', icon: 'biotech', section: 'Clinical Support' },
  { label: 'Doctor Delays', href: '/(app)/staff?section=delays', icon: 'schedule', section: 'Clinical Support' },
  { label: 'Notifications', href: '/(app)/notifications', icon: 'notifications', section: 'Account' },
  { label: 'Profile & Settings', href: '/(app)/profile', icon: 'settings', section: 'Account' },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/(app)/admin', icon: 'dashboard', section: 'Clinic Operations' },
  { label: 'Add Staff & Doctors', href: '/(app)/admin?section=onboarding', icon: 'person-add', section: 'Clinic Operations' },
  { label: 'Departments', href: '/(app)/admin?section=departments', icon: 'domain', section: 'Clinic Operations' },
  { label: 'Patients', href: '/(app)/admin?section=patients', icon: 'people', section: 'Clinic Directory' },
  { label: 'Doctors', href: '/(app)/admin?section=doctors', icon: 'medical-services', section: 'Clinic Directory' },
  { label: 'Clinic Staff', href: '/(app)/admin?section=staff', icon: 'support-agent', section: 'Clinic Directory' },
  { label: 'Infrastructure Health', href: '/(app)/admin?section=health', icon: 'monitor', section: 'Governance' },
  { label: 'Audit Trail', href: '/(app)/admin?section=audit', icon: 'fact-check', section: 'Governance' },
  { label: 'Notifications', href: '/(app)/notifications', icon: 'notifications', section: 'Account' },
  { label: 'Profile & Settings', href: '/(app)/profile', icon: 'settings', section: 'Account' },
];
