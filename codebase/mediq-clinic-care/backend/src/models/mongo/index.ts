import mongoose, { Schema, Document } from 'mongoose';

export interface ILabMarker {
  name: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  flag?: 'NORMAL' | 'HIGH' | 'LOW' | 'UNKNOWN';
}

export interface ILabReportDocument extends Document {
  labRequestId: string;
  patientId: string;
  doctorId: string;
  uploadedByStaffId: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: 'local' | 's3';
  storageKey: string;
  extractedText?: string;
  markers: ILabMarker[];
  staffNotes?: string;
  aiSummary?: {
    status: 'READY' | 'UNAVAILABLE' | 'FAILED';
    plainLanguageSummary?: string;
    keyObservations?: string[];
    questionsForDoctor?: string[];
    disclaimer: string;
    provider?: string;
    model?: string;
    generatedAt?: Date;
    unavailableReason?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const labReportSchema = new Schema<ILabReportDocument>(
  {
    labRequestId: { type: String, required: true, unique: true, index: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String, required: true, index: true },
    uploadedByStaffId: { type: String, required: true },
    fileName: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    storageProvider: { type: String, enum: ['local', 's3'], default: 'local' },
    storageKey: { type: String, required: true },
    extractedText: { type: String },
    markers: [
      {
        name: { type: String, required: true },
        value: { type: String, required: true },
        unit: String,
        referenceRange: String,
        flag: { type: String, enum: ['NORMAL', 'HIGH', 'LOW', 'UNKNOWN'], default: 'UNKNOWN' },
      },
    ],
    staffNotes: String,
    aiSummary: {
      status: { type: String, enum: ['READY', 'UNAVAILABLE', 'FAILED'] },
      plainLanguageSummary: String,
      keyObservations: [String],
      questionsForDoctor: [String],
      disclaimer: String,
      provider: String,
      model: String,
      generatedAt: Date,
      unavailableReason: String,
    },
  },
  { timestamps: true }
);

export const LabReportDocument =
  mongoose.models.LabReportDocument ||
  mongoose.model<ILabReportDocument>('LabReportDocument', labReportSchema);

export interface INotificationRecord extends Document {
  userId: string;
  role: string;
  category: 'QUEUE' | 'DELAY' | 'MEDICINE' | 'LAB' | 'FOLLOW_UP' | 'SYSTEM';
  title: string;
  body: string;
  isRead: boolean;
  readAt?: Date;
  dedupeKey?: string;
  metadata?: Record<string, unknown>;
  deliveries: Array<{
    channel: 'IN_APP' | 'SOCKET' | 'PUSH';
    status: 'SENT' | 'DELIVERED' | 'FAILED' | 'SKIPPED';
    attemptedAt: Date;
    errorMessage?: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotificationRecord>(
  {
    userId: { type: String, required: true, index: true },
    role: { type: String, required: true },
    category: {
      type: String,
      enum: ['QUEUE', 'DELAY', 'MEDICINE', 'LAB', 'FOLLOW_UP', 'SYSTEM'],
      required: true,
    },
    title: { type: String, required: true },
    body: { type: String, required: true },
    isRead: { type: Boolean, default: false, index: true },
    readAt: Date,
    dedupeKey: { type: String, index: true, sparse: true },
    metadata: Schema.Types.Mixed,
    deliveries: [
      {
        channel: { type: String, enum: ['IN_APP', 'SOCKET', 'PUSH'], required: true },
        status: { type: String, enum: ['SENT', 'DELIVERED', 'FAILED', 'SKIPPED'], required: true },
        attemptedAt: { type: Date, default: Date.now },
        errorMessage: String,
      },
    ],
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, createdAt: -1 });

export const NotificationRecord =
  mongoose.models.NotificationRecord ||
  mongoose.model<INotificationRecord>('NotificationRecord', notificationSchema);

export interface IMedicineDoseLog extends Document {
  medicineScheduleId: string;
  patientId: string;
  medicineName: string;
  dosage: string;
  scheduledForDate: string; // YYYY-MM-DD
  scheduledTimeLocal: string; // HH:mm
  status: 'TAKEN' | 'MISSED' | 'SKIPPED';
  note?: string;
  recordedAt: Date;
}

const medicineDoseLogSchema = new Schema<IMedicineDoseLog>(
  {
    medicineScheduleId: { type: String, required: true, index: true },
    patientId: { type: String, required: true, index: true },
    medicineName: { type: String, required: true },
    dosage: { type: String, required: true },
    scheduledForDate: { type: String, required: true },
    scheduledTimeLocal: { type: String, required: true },
    status: { type: String, enum: ['TAKEN', 'MISSED', 'SKIPPED'], required: true },
    note: String,
    recordedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

medicineDoseLogSchema.index(
  { medicineScheduleId: 1, scheduledForDate: 1 },
  { unique: true }
);

export const MedicineDoseLog =
  mongoose.models.MedicineDoseLog ||
  mongoose.model<IMedicineDoseLog>('MedicineDoseLog', medicineDoseLogSchema);

export interface IAuditEventPayload extends Document {
  actorUserId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: Date;
}

const auditEventSchema = new Schema<IAuditEventPayload>(
  {
    actorUserId: { type: String, required: true, index: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, required: true, index: true },
    summary: { type: String, required: true },
    metadata: Schema.Types.Mixed,
    ipAddress: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditEventSchema.index({ createdAt: -1 });

export const AuditEventPayload =
  mongoose.models.AuditEventPayload ||
  mongoose.model<IAuditEventPayload>('AuditEventPayload', auditEventSchema);
