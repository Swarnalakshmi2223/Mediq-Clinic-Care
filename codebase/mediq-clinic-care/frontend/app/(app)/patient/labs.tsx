import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { PageHeader, SplitRow } from '@/design-system/components/Layout';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { API_BASE_URL, apiRequest, ApiError, getStoredToken } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';
import { PATIENT_NAV } from './queue';

interface LabRequestItem {
  id: string;
  requestCode: string;
  testName: string;
  status: string;
  createdAt: string;
  doctor: { user: { fullName: string } };
}

interface LabReportDetail {
  labRequest: LabRequestItem;
  report: {
    originalName: string;
    markers: Array<{
      name: string;
      value: string;
      unit?: string;
      referenceRange?: string;
      flag?: string;
    }>;
    aiSummary?: {
      status: 'READY' | 'UNAVAILABLE' | 'FAILED';
      plainLanguageSummary?: string;
      keyObservations?: string[];
      questionsForDoctor?: string[];
      disclaimer: string;
      unavailableReason?: string;
      provider?: string;
      model?: string;
    };
  } | null;
}

export default function PatientLabsScreen() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<LabRequestItem[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<LabReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ labRequests: LabRequestItem[] }>('/lab-requests');
      setRequests(res.labRequests);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load lab reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useMediQSocket({
    onNotification: () => void loadRequests(),
  });

  if (!user) return null;

  const openReport = async (labRequestId: string) => {
    setError(null);
    try {
      const detail = await apiRequest<LabReportDetail>(`/lab-reports/${labRequestId}`);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open report.');
    }
  };

  const generateAiSummary = async (labRequestId: string) => {
    setAiBusy(true);
    setError(null);
    try {
      await apiRequest(`/lab-reports/${labRequestId}/ai-summary`, { method: 'POST' });
      await openReport(labRequestId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to request AI summary.');
    } finally {
      setAiBusy(false);
    }
  };

  const downloadReport = async (labRequestId: string, fileName: string) => {
    setError(null);
    try {
      const token = await getStoredToken();
      const res = await fetch(`${API_BASE_URL}/lab-reports/${labRequestId}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error?.message || 'Unable to download report.');
      }
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName || 'lab-report';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download report.');
    }
  };

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Lab Reports"
    >
      <PageHeader
        title="Diagnostic Lab Reports"
        subtitle="Track sample collection status, inspect measured values, download files, and read plain-language explanations."
        actions={
          <Button label="Refresh" variant="secondary" size="sm" icon="refresh" onPress={loadRequests} />
        }
      />

      {loading ? <LoadingState message="Loading lab requests & reports..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadRequests} /> : null}

      {!loading && !error && requests.length === 0 ? (
        <EmptyState
          icon="biotech"
          title="No lab reports yet"
          description="Lab reports appear here once ordered by your doctor and uploaded by Clinic Staff."
          actionLabel="Refresh Reports"
          onAction={loadRequests}
        />
      ) : null}

      {!loading && requests.length > 0 ? (
        <SplitRow
          leftWeight={5}
          rightWeight={7}
          left={
            <View style={{ gap: spacing.md }}>
              {requests.map((req) => (
                <Card
                  key={req.id}
                  padding="md"
                  variant={selectedDetail?.labRequest.id === req.id ? 'highlight' : 'elevated'}
                >
                  <View style={styles.rowBetween}>
                    <View style={styles.flexOne}>
                      <Text style={styles.title}>{req.testName}</Text>
                      <Text style={styles.sub}>
                        {req.requestCode} • Ordered by {req.doctor.user.fullName}
                      </Text>
                    </View>
                    <StatusBadge
                      label={req.status.replace('_', ' ')}
                      tone={req.status === 'READY' ? 'success' : 'info'}
                      icon={req.status === 'READY' ? 'check-circle' : 'science'}
                    />
                  </View>

                  {req.status === 'READY' ? (
                    <Button
                      label="Open Report & Summary"
                      size="sm"
                      icon="description"
                      onPress={() => void openReport(req.id)}
                    />
                  ) : null}
                </Card>
              ))}
            </View>
          }
          right={
            selectedDetail ? (
              <Card variant="highlight" fullHeight>
                <View style={styles.rowBetween}>
                  <View style={styles.flexOne}>
                    <Text style={styles.title}>{selectedDetail.labRequest.testName}</Text>
                    {selectedDetail.report ? (
                      <Text style={styles.sub}>
                        Attached file: {selectedDetail.report.originalName}
                      </Text>
                    ) : null}
                  </View>
                  <StatusBadge label="Ready" tone="success" icon="verified" />
                </View>

                {selectedDetail.report ? (
                  <>
                    <View style={{ gap: spacing.sm }}>
                      {selectedDetail.report.markers.map((m, idx) => {
                        const isHigh = m.flag === 'HIGH';
                        const isLow = m.flag === 'LOW';
                        const isNormal = m.flag === 'NORMAL';
                        return (
                          <View
                            key={idx}
                            style={[
                              styles.markerRow,
                              isHigh ? styles.markerRowHigh : isLow ? styles.markerRowLow : null,
                            ]}
                          >
                            <View style={styles.flexOne}>
                              <Text style={styles.markerName}>{m.name}</Text>
                              {m.referenceRange ? (
                                <Text style={styles.sub}>Reference: {m.referenceRange}</Text>
                              ) : null}
                            </View>
                            <View style={styles.markerRight}>
                              <Text style={styles.markerVal}>
                                {m.value} {m.unit ?? ''}
                              </Text>
                              {isHigh || isLow || isNormal ? (
                                <StatusBadge
                                  label={m.flag!}
                                  tone={isHigh ? 'error' : isLow ? 'warning' : 'success'}
                                  icon={isHigh || isLow ? 'warning' : 'check-circle'}
                                />
                              ) : null}
                            </View>
                          </View>
                        );
                      })}
                    </View>

                    <View style={styles.actions}>
                      <Button
                        label="Download Original"
                        variant="secondary"
                        size="sm"
                        icon="download"
                        onPress={() =>
                          void downloadReport(
                            selectedDetail.labRequest.id,
                            selectedDetail.report?.originalName ?? 'lab-report'
                          )
                        }
                      />
                      <Button
                        label="Explain in Plain Language"
                        size="sm"
                        loading={aiBusy}
                        icon="auto-awesome"
                        onPress={() => void generateAiSummary(selectedDetail.labRequest.id)}
                      />
                    </View>

                    {selectedDetail.report.aiSummary ? (
                      <View style={styles.aiBox}>
                        <Text style={styles.aiHeading}>Plain-Language Explanation</Text>
                        {selectedDetail.report.aiSummary.status === 'READY' ? (
                          <>
                            <Text style={styles.body}>
                              {selectedDetail.report.aiSummary.plainLanguageSummary}
                            </Text>
                            {selectedDetail.report.aiSummary.keyObservations?.map((observation, idx) => (
                              <Text key={`observation-${idx}`} style={styles.sub}>
                                - {observation}
                              </Text>
                            ))}
                            {selectedDetail.report.aiSummary.questionsForDoctor?.map((q, idx) => (
                              <Text key={idx} style={styles.sub}>
                                • {q}
                              </Text>
                            ))}
                          </>
                        ) : (
                          <>
                            {selectedDetail.report.aiSummary.plainLanguageSummary ? (
                              <Text style={styles.body}>
                                {selectedDetail.report.aiSummary.plainLanguageSummary}
                              </Text>
                            ) : null}
                            {selectedDetail.report.aiSummary.keyObservations?.map((observation, idx) => (
                              <Text key={`fallback-observation-${idx}`} style={styles.sub}>
                                - {observation}
                              </Text>
                            ))}
                            <Text style={styles.sub}>
                              {selectedDetail.report.aiSummary.unavailableReason}
                            </Text>
                          </>
                        )}
                        <Text style={styles.disclaimer}>
                          {selectedDetail.report.aiSummary.disclaimer}
                        </Text>
                      </View>
                    ) : null}
                  </>
                ) : (
                  <Text style={styles.sub}>Report file metadata is not attached yet.</Text>
                )}
              </Card>
            ) : (
              <EmptyState
                icon="description"
                title="Select a Ready Lab Report"
                description="Choose a completed report on the left to inspect biomarkers, download the original file, or view an informational summary."
              />
            )
          }
        />
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: spacing.sm,
  },
  flexOne: { flex: 1, minWidth: 0, gap: 2 },
  title: { ...typography.titleMd, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  body: { ...typography.bodyMd, color: colors.textPrimary },
  markerRow: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  markerRowHigh: {
    backgroundColor: colors.errorContainer,
    borderColor: colors.errorBorder,
  },
  markerRowLow: {
    backgroundColor: colors.warningContainer,
    borderColor: colors.warningBorder,
  },
  markerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  markerName: { ...typography.labelMd, color: colors.textPrimary },
  markerVal: { ...typography.monoMd, color: colors.primary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  aiBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.infoContainer,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    gap: spacing.xs,
  },
  aiHeading: { ...typography.labelMd, color: colors.onInfoContainer },
  disclaimer: { ...typography.labelSm, color: colors.onInfoContainer, marginTop: 4 },
});
