export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'MediQ Clinic Care API',
    version: '1.0.0',
    description:
      'REST BFF API for MediQ cross-platform clinic management (Patient, Doctor, Clinic Staff, Admin).',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'System & database dependency health check',
        responses: { '200': { description: 'Healthy' }, '503': { description: 'Degraded' } },
      },
    },
    '/auth/register': {
      post: {
        summary: 'Register a new patient account',
        responses: { '201': { description: 'Patient registered' }, '409': { description: 'Duplicate account' } },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Sign in with email/phone and password',
        responses: { '200': { description: 'Authenticated' }, '401': { description: 'Invalid credentials' } },
      },
    },
    '/auth/otp/request': {
      post: { summary: 'Request a 6-digit login OTP', responses: { '200': { description: 'Issued' } } },
    },
    '/auth/otp/verify': {
      post: { summary: 'Verify 6-digit OTP and sign in', responses: { '200': { description: 'Authenticated' } } },
    },
    '/auth/forgot-password': {
      post: { summary: 'Request password reset code', responses: { '200': { description: 'Issued' } } },
    },
    '/auth/reset-password': {
      post: { summary: 'Reset password using verification code', responses: { '200': { description: 'Updated' } } },
    },
    '/auth/me': {
      get: {
        summary: 'Get authenticated user profile',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'User profile' } },
      },
    },
    '/users/me': {
      patch: {
        summary: 'Update user profile and accessibility preferences',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Updated profile' } },
      },
    },
    '/departments': {
      get: { summary: 'List active clinic departments', responses: { '200': { description: 'Department list' } } },
    },
    '/doctors': {
      get: { summary: 'Search doctors by name, specialty, department, or date', responses: { '200': { description: 'Doctor list' } } },
    },
    '/doctors/{doctorId}': {
      get: { summary: 'Get doctor profile and schedule', responses: { '200': { description: 'Doctor details' } } },
    },
    '/appointment-slots': {
      get: { summary: 'Compute available appointment slots for a doctor and date', responses: { '200': { description: 'Available slots' } } },
    },
    '/appointments': {
      get: { summary: 'List role-scoped appointments', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Appointments' } } },
      post: { summary: 'Book appointment and generate atomic queue token', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Booked' }, '409': { description: 'Slot conflict' } } },
    },
    '/appointments/{id}/cancel': {
      post: { summary: 'Cancel an appointment and release slot', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Cancelled' } } },
    },
    '/appointments/{id}/reschedule': {
      post: { summary: 'Reschedule an appointment to a new available slot', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Rescheduled' } } },
    },
    '/queue/doctor/{doctorId}': {
      get: { summary: 'Get live doctor queue snapshot and wait estimates', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Queue snapshot' } } },
    },
    '/queue/{appointmentId}/check-in': {
      post: { summary: 'Clinic Staff check-in for appointment', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Checked in' } } },
    },
    '/queue/{appointmentId}/call': {
      post: { summary: 'Doctor starts consultation for waiting token', security: [{ bearerAuth: [] }], responses: { '200': { description: 'In consultation' } } },
    },
    '/queue/{appointmentId}/complete': {
      post: { summary: 'Doctor completes consultation and updates rolling duration', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Completed' } } },
    },
    '/doctor-availability': {
      get: { summary: 'List clinic-wide doctor availability and delayed visits', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Availability' } } },
    },
    '/doctor-availability/me': {
      post: { summary: 'Update doctor status/break/emergency and notify affected patients', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Updated' } } },
    },
    '/doctor-availability/me/resume': {
      post: { summary: 'Resume doctor availability and recalculate queue', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Resumed' } } },
    },
    '/prescriptions': {
      get: { summary: 'List role-scoped digital prescriptions', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Prescriptions' } } },
      post: { summary: 'Create and finalize digital prescription (Doctor)', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/medicine-schedules': {
      get: { summary: 'Get patient daily medicine reminder schedule', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Schedules' } } },
    },
    '/medicine-logs': {
      post: { summary: 'Record medicine dose Taken/Missed/Skipped', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Logged' } } },
    },
    '/lab-requests': {
      get: { summary: 'List role-scoped lab requests', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Requests' } } },
      post: { summary: 'Doctor orders a lab test', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Ordered' } } },
    },
    '/lab-reports/{labRequestId}/upload': {
      post: { summary: 'Clinic Staff uploads lab report file and markers', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Uploaded' } } },
    },
    '/lab-reports/{labRequestId}/ai-summary': {
      post: { summary: 'Generate de-identified plain-language lab summary', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Summary or safe unavailable state' } } },
    },
    '/follow-ups': {
      get: { summary: 'List follow-up recommendations', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Follow-ups' } } },
      post: { summary: 'Doctor recommends follow-up', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Recommended' } } },
    },
    '/follow-ups/{id}/book': {
      post: { summary: 'Book follow-up recommendation via slot validation', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Booked' } } },
    },
    '/notifications': {
      get: { summary: 'List authenticated user notifications', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Notifications' } } },
    },
    '/admin/overview': {
      get: { summary: 'Admin clinic-wide KPIs and monitoring', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Overview' } } },
    },
  },
};
