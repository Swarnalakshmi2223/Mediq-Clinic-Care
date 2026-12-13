import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { LabRequestStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { isMongoConnected } from '../../config/mongo';
import { ILabMarker, LabReportDocument } from '../../models/mongo';
import { AppError } from '../../utils/errors';
import { AuthenticatedUser } from '../../middleware/auth.middleware';
import { enqueueOutboxEvent } from '../../services/outbox.service';
import { recordAuditEvent } from '../../services/audit.service';
import { dispatchNotification } from '../../services/notification.service';
import { generateLabExplanation, MANDATORY_AI_DISCLAIMER } from '../../services/aiLabSummary.service';

const inMemoryReports = new Map<string, Record<string, unknown>>();

export const ALLOWED_LAB_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/plain',
]);

export const ALLOWED_LAB_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.txt']);

export function inferMarkerFlag(
  valueStr: string,
  referenceRange?: string,
  explicitFlag?: ILabMarker['flag']
): ILabMarker['flag'] {
  if (explicitFlag && explicitFlag !== 'UNKNOWN') return explicitFlag;
  if (!referenceRange) return explicitFlag ?? 'UNKNOWN';

  const numericValue = Number.parseFloat(valueStr.replace(/,/g, '').trim());
  if (Number.isNaN(numericValue)) return explicitFlag ?? 'UNKNOWN';

  const rangeMatch = referenceRange.match(/(-?\d+(?:\.\d+)?)\s*(?:-|to)\s*(-?\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const low = Number.parseFloat(rangeMatch[1]);
    const high = Number.parseFloat(rangeMatch[2]);
    if (numericValue < low) return 'LOW';
    if (numericValue > high) return 'HIGH';
    return 'NORMAL';
  }

  const ltMatch = referenceRange.match(/^(?:<|<=)\s*(-?\d+(?:\.\d+)?)/);
  if (ltMatch) {
    return numericValue > Number.parseFloat(ltMatch[1]) ? 'HIGH' : 'NORMAL';
  }

  const gtMatch = referenceRange.match(/^(?:>|>=)\s*(-?\d+(?:\.\d+)?)/);
  if (gtMatch) {
    return numericValue < Number.parseFloat(gtMatch[1]) ? 'LOW' : 'NORMAL';
  }

  return explicitFlag ?? 'UNKNOWN';
}

export async function createLabRequest(
  actor: AuthenticatedUser,
  input: {
    patientId: string;
    consultationId?: string;
    testName: string;
    priority?: 'ROUTINE' | 'URGENT';
    clinicalNotes?: string;
  },
  ipAddress?: string
) {
  if (!actor.doctorId) {
    throw new AppError(403, 'FORBIDDEN', 'Only doctors can create lab test requests.');
  }

  const patient = await prisma.patientProfile.findUnique({ where: { id: input.patientId } });
  if (!patient) {
    throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');
  }

  const requestCode = `REQ-${crypto.randomInt(100, 9999)}`;

  const labRequest = await prisma.$transaction(async (tx) => {
    const reqRecord = await tx.labRequest.create({
      data: {
        consultationId: input.consultationId,
        doctorId: actor.doctorId!,
        patientId: input.patientId,
        requestCode,
        testName: input.testName.trim(),
        priority: input.priority ?? 'ROUTINE',
        clinicalNotes: input.clinicalNotes?.trim(),
        status: 'REQUESTED',
      },
      include: {
        doctor: { include: { user: { select: { fullName: true } } } },
        patient: { include: { user: { select: { fullName: true } } } },
      },
    });

    await enqueueOutboxEvent(tx, 'lab.request.created', reqRecord.id, {
      labRequestId: reqRecord.id,
      requestCode,
      patientId: input.patientId,
      doctorId: actor.doctorId,
      testName: input.testName,
    });

    return reqRecord;
  });

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'LAB_REQUEST_CREATED',
    entityType: 'LabRequest',
    entityId: labRequest.id,
    summary: `Ordered lab test ${labRequest.testName} (${labRequest.requestCode})`,
    ipAddress,
  });

  return labRequest;
}

export async function listLabRequestsForActor(actor: AuthenticatedUser) {
  const where =
    actor.role === 'PATIENT'
      ? { patientId: actor.patientId }
      : actor.role === 'DOCTOR'
        ? { doctorId: actor.doctorId }
        : {};

  return prisma.labRequest.findMany({
    where,
    include: {
      doctor: { select: { id: true, specialty: true, user: { select: { fullName: true } } } },
      patient: { select: { id: true, mrn: true, user: { select: { fullName: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function updateLabRequestStatus(
  actor: AuthenticatedUser,
  labRequestId: string,
  status: LabRequestStatus,
  ipAddress?: string
) {
  const existing = await prisma.labRequest.findUnique({ where: { id: labRequestId } });
  if (!existing) {
    throw new AppError(404, 'LAB_REQUEST_NOT_FOUND', 'Lab request not found.');
  }

  const updated = await prisma.labRequest.update({
    where: { id: labRequestId },
    data: {
      status,
      handledByStaffId: actor.staffId ?? actor.id,
      ...(status === 'SAMPLE_COLLECTED' && !existing.sampleCollectedAt
        ? { sampleCollectedAt: new Date() }
        : {}),
    },
  });

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'LAB_STATUS_UPDATED',
    entityType: 'LabRequest',
    entityId: existing.id,
    summary: `Updated lab request ${existing.requestCode} status to ${status}`,
    ipAddress,
  });

  return updated;
}

export async function uploadLabReport(
  actor: AuthenticatedUser,
  labRequestId: string,
  file: Express.Multer.File,
  metadata: {
    markers?: ILabMarker[];
    extractedText?: string;
    staffNotes?: string;
  },
  ipAddress?: string
) {
  const labReq = await prisma.labRequest.findUnique({
    where: { id: labRequestId },
    include: {
      patient: { include: { user: { select: { id: true, fullName: true } } } },
      doctor: { include: { user: { select: { id: true, fullName: true } } } },
    },
  });

  if (!labReq) {
    throw new AppError(404, 'LAB_REQUEST_NOT_FOUND', 'Lab request not found.');
  }

  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_LAB_MIME_TYPES.has(file.mimetype) || !ALLOWED_LAB_EXTENSIONS.has(ext)) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      'Only PDF, PNG, JPEG, or TXT lab reports are permitted.'
    );
  }

  if (file.size > env.MAX_UPLOAD_SIZE_BYTES) {
    throw new AppError(400, 'FILE_TOO_LARGE', 'Lab report file exceeds maximum allowed size (10 MB).');
  }

  const storageDir = path.resolve(process.cwd(), env.LOCAL_STORAGE_DIR);
  await fs.mkdir(storageDir, { recursive: true });
  const safeFileName = `${labReq.id}_${crypto.randomUUID()}${ext}`;
  const fullPath = path.join(storageDir, safeFileName);
  await fs.writeFile(fullPath, file.buffer);

  const extractedText =
    metadata.extractedText ||
    (file.mimetype === 'text/plain' ? file.buffer.toString('utf8').slice(0, 8000) : undefined);

  const reportPayload = {
    labRequestId: labReq.id,
    patientId: labReq.patientId,
    doctorId: labReq.doctorId,
    uploadedByStaffId: actor.staffId ?? actor.id,
    fileName: safeFileName,
    originalName: file.originalname,
    mimeType: file.mimetype,
    sizeBytes: file.size,
    storageProvider: 'local' as const,
    storageKey: safeFileName,
    extractedText,
    markers: (metadata.markers ?? []).map((marker) => ({
      ...marker,
      flag: inferMarkerFlag(marker.value, marker.referenceRange, marker.flag),
    })),
    staffNotes: metadata.staffNotes,
    aiSummary: {
      status: 'UNAVAILABLE' as const,
      disclaimer: MANDATORY_AI_DISCLAIMER,
      unavailableReason: 'Click "Generate Plain-Language Explanation" to request an informational summary.',
    },
  };

  let mongoDocId = `mem_${labReq.id}`;
  if (isMongoConnected()) {
    const doc = await LabReportDocument.findOneAndUpdate(
      { labRequestId: labReq.id },
      { $set: reportPayload },
      { upsert: true, new: true }
    );
    mongoDocId = String(doc._id);
  } else {
    inMemoryReports.set(labReq.id, reportPayload);
  }

  const now = new Date();
  const updatedReq = await prisma.$transaction(async (tx) => {
    const updated = await tx.labRequest.update({
      where: { id: labReq.id },
      data: {
        status: 'READY',
        handledByStaffId: actor.staffId ?? actor.id,
        mongoReportDocId: mongoDocId,
        reportReadyAt: now,
      },
    });

    await enqueueOutboxEvent(tx, 'LAB_REPORT_UPLOADED', labReq.id, {
      labRequestId: labReq.id,
      requestCode: labReq.requestCode,
      patientId: labReq.patientId,
      doctorId: labReq.doctorId,
    });

    await enqueueOutboxEvent(tx, 'LAB_REPORT_READY', labReq.id, {
      labRequestId: labReq.id,
      requestCode: labReq.requestCode,
      patientId: labReq.patientId,
      doctorId: labReq.doctorId,
    });

    return updated;
  });

  await dispatchNotification({
    userId: labReq.patient.user.id,
    role: 'PATIENT',
    category: 'LAB',
    title: `${labReq.testName} Report Ready`,
    body: `Your ${labReq.testName} report (${labReq.requestCode}) has been uploaded and is ready to view in MediQ.`,
    dedupeKey: `lab_ready_${labReq.id}`,
    metadata: { labRequestId: labReq.id },
  });

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'LAB_REPORT_UPLOADED',
    entityType: 'LabRequest',
    entityId: labReq.id,
    summary: `Uploaded lab report for ${labReq.requestCode} (${file.mimetype}, ${file.size} bytes)`,
    ipAddress,
  });

  return { labRequest: updatedReq, report: reportPayload };
}

async function assertLabAccess(actor: AuthenticatedUser, labRequestId: string) {
  const labReq = await prisma.labRequest.findUnique({
    where: { id: labRequestId },
    include: {
      doctor: { include: { user: { select: { fullName: true } } } },
      patient: { include: { user: { select: { fullName: true } } } },
    },
  });

  if (!labReq) {
    throw new AppError(404, 'LAB_REQUEST_NOT_FOUND', 'Lab request not found.');
  }

  if (actor.role === 'PATIENT' && labReq.patientId !== actor.patientId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only access your own lab reports.');
  }
  if (actor.role === 'DOCTOR' && labReq.doctorId !== actor.doctorId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only access lab reports for your patients.');
  }

  return labReq;
}

export async function getLabReportDetail(actor: AuthenticatedUser, labRequestId: string) {
  const labReq = await assertLabAccess(actor, labRequestId);

  let report: Record<string, unknown> | null = null;
  if (isMongoConnected()) {
    report = await LabReportDocument.findOne({ labRequestId }).lean<Record<string, unknown> | null>();
  } else {
    report = inMemoryReports.get(labRequestId) ?? null;
  }

  return { labRequest: labReq, report };
}

export async function getLabReportFileForDownload(
  actor: AuthenticatedUser,
  labRequestId: string
) {
  const { report } = await getLabReportDetail(actor, labRequestId);
  if (!report || typeof report.storageKey !== 'string') {
    throw new AppError(404, 'REPORT_FILE_NOT_FOUND', 'Lab report file has not been uploaded yet.');
  }

  const storageDir = path.resolve(process.cwd(), env.LOCAL_STORAGE_DIR);
  const fullPath = path.join(storageDir, path.basename(report.storageKey));
  const buffer = await fs.readFile(fullPath);

  return {
    buffer,
    mimeType: String(report.mimeType || 'application/octet-stream'),
    originalName: String(report.originalName || report.fileName || 'lab-report'),
  };
}

export async function generateOrRefreshLabAiSummary(
  actor: AuthenticatedUser,
  labRequestId: string
) {
  const labReq = await assertLabAccess(actor, labRequestId);

  const { report } = await getLabReportDetail(actor, labRequestId);
  if (!report) {
    throw new AppError(404, 'REPORT_NOT_FOUND', 'Upload a lab report before requesting an explanation.');
  }

  const markers = (report.markers as ILabMarker[]) ?? [];
  const extractedText = (report.extractedText as string | undefined) ?? undefined;

  const aiSummary = await generateLabExplanation({
    testName: labReq.testName,
    markers,
    extractedText,
  });

  if (isMongoConnected()) {
    await LabReportDocument.updateOne({ labRequestId }, { $set: { aiSummary } });
  } else {
    inMemoryReports.set(labRequestId, { ...report, aiSummary });
  }

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'LAB_AI_SUMMARY_REQUESTED',
    entityType: 'LabRequest',
    entityId: labRequestId,
    summary: `AI summary status: ${aiSummary.status}`,
  });

  return aiSummary;
}
