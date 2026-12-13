import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { LabRequestStatus } from '@prisma/client';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { aiRateLimiter } from '../../middleware/rateLimit.middleware';
import { AppError, asyncHandler } from '../../utils/errors';
import { env } from '../../config/env';
import {
  createLabRequest,
  generateOrRefreshLabAiSummary,
  getLabReportDetail,
  getLabReportFileForDownload,
  listLabRequestsForActor,
  updateLabRequestStatus,
  uploadLabReport,
} from './labs.service';

export const labsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_SIZE_BYTES },
});

const createRequestSchema = z.object({
  patientId: z.string().min(1),
  consultationId: z.string().optional(),
  testName: z.string().min(2).max(160),
  priority: z.enum(['ROUTINE', 'URGENT']).optional(),
  clinicalNotes: z.string().max(600).optional(),
});

const statusSchema = z.object({
  status: z.nativeEnum(LabRequestStatus),
});

const markerSchema = z.object({
  name: z.string().min(1),
  value: z.string().min(1),
  unit: z.string().optional(),
  referenceRange: z.string().optional(),
  flag: z.enum(['NORMAL', 'HIGH', 'LOW', 'UNKNOWN']).optional(),
});

labsRouter.post(
  '/lab-requests',
  requireAuth,
  requireRole('DOCTOR'),
  asyncHandler(async (req, res) => {
    const input = createRequestSchema.parse(req.body);
    const labRequest = await createLabRequest(req.user!, input, req.ip);
    res.status(201).json({ labRequest });
  })
);

labsRouter.get(
  '/lab-requests',
  requireAuth,
  asyncHandler(async (req, res) => {
    const labRequests = await listLabRequestsForActor(req.user!);
    res.json({ labRequests });
  })
);

labsRouter.patch(
  '/lab-requests/:id/status',
  requireAuth,
  requireRole('CLINIC_STAFF', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const { status } = statusSchema.parse(req.body);
    const labRequest = await updateLabRequestStatus(
      req.user!,
      String(req.params.id),
      status,
      req.ip
    );
    res.json({ labRequest });
  })
);

labsRouter.post(
  '/lab-reports/:labRequestId/upload',
  requireAuth,
  requireRole('CLINIC_STAFF'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'FILE_REQUIRED', 'Please attach a lab report file.');
    }
    let parsedMarkers: Array<z.infer<typeof markerSchema>> = [];
    if (typeof req.body.markersJson === 'string' && req.body.markersJson.trim()) {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(req.body.markersJson);
      } catch {
        throw new AppError(
          400,
          'INVALID_MARKERS_JSON',
          'markersJson must contain a valid JSON array of lab markers.'
        );
      }
      parsedMarkers = z.array(markerSchema).parse(parsedJson);
    }
    const result = await uploadLabReport(
      req.user!,
      String(req.params.labRequestId),
      req.file,
      {
        markers: parsedMarkers,
        extractedText:
          typeof req.body.extractedText === 'string' ? req.body.extractedText : undefined,
        staffNotes: typeof req.body.staffNotes === 'string' ? req.body.staffNotes : undefined,
      },
      req.ip
    );
    res.status(201).json(result);
  })
);

labsRouter.get(
  '/lab-reports/:labRequestId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await getLabReportDetail(req.user!, String(req.params.labRequestId));
    res.json(result);
  })
);

labsRouter.get(
  '/lab-reports/:labRequestId/download',
  requireAuth,
  asyncHandler(async (req, res) => {
    const fileData = await getLabReportFileForDownload(
      req.user!,
      String(req.params.labRequestId)
    );
    res.setHeader('Content-Type', fileData.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${fileData.originalName.replace(/"/g, '')}"`
    );
    res.send(fileData.buffer);
  })
);

labsRouter.post(
  '/lab-reports/:labRequestId/ai-summary',
  requireAuth,
  requireRole('PATIENT', 'DOCTOR'),
  aiRateLimiter,
  asyncHandler(async (req, res) => {
    const aiSummary = await generateOrRefreshLabAiSummary(
      req.user!,
      String(req.params.labRequestId)
    );
    res.json({ aiSummary });
  })
);
