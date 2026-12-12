import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { SplitRow } from '@/design-system/components/Layout';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { API_BASE_URL, apiRequest, ApiError, getStoredToken } from '@/lib/api';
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
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Lab Reports & Plain-Language Summary"
    >
      {loading ? <LoadingState message="Loading lab requests & reports..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadRequests} /> : null}

      {!loading && !error && requests.length === 0 ? (
        <EmptyState
          icon="biotech"
          title="No reports yet"
          description="Lab reports will appear here once ordered by your doctor and uploaded by clinic staff."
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
                  variant={selectedDetail?.labRequest.id === req.id ? 'highlight' : 'elevated'}
                >
                  <View style={styles.rowBetween}>
                    <View style={styles.flexOne}>
                      <Text style={styles.title}>
                        {req.testName} ({req.requestCode})
                      </Text>
                      <Text style={styles.sub}>Ordered by {req.doctor.user.fullName}</Text>
                    </View>
                    <StatusBadge
                      label={req.status.replace('_', ' ')}
                      tone={req.status === 'READY' ? 'success' : 'info'}
                      icon={req.status === 'READY' ? 'check-circle' : 'science'}
                    />
                  </View>

                  {req.status === 'READY' ? (
                    <Button
                      label="View Report & Summary"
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
              <Card variant="highlight">
                <Text style={styles.title}>{selectedDetail.labRequest.testName}</Text>
                {selectedDetail.report ? (
                  <>
                    <Text style={styles.sub}>File: {selectedDetail.report.originalName}</Text>
                    {selectedDetail.report.markers.map((m, idx) => (
                      <View key={idx} style={styles.markerRow}>
                        <View>
                          <Text style={styles.markerName}>{m.name}</Text>
                          {m.referenceRange ? (
                            <Text style={styles.sub}>Reference: {m.referenceRange}</Text>
                          ) : null}
                        </View>
                        <Text style={styles.markerVal}>
                          {m.value} {m.unit ?? ''}
                        </Text>
                      </View>
                    ))}

                    <View style={styles.actions}>
                      <Button
                        label="Download Original Report"
                        variant="secondary"
                        icon="download"
                        onPress={() =>
                          void downloadReport(
                            selectedDetail.labRequest.id,
                            selectedDetail.report?.originalName ?? 'lab-report'
                          )
                        }
                      />
                      <Button
                        label="Generate Plain-Language Explanation"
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
                            {selectedDetail.report.aiSummary.questionsForDoctor?.map((q, idx) => (
                              <Text key={idx} style={styles.sub}>
                                • {q}
                              </Text>
                            ))}
                          </>
                        ) : (
                          <Text style={styles.body}>
                            {selectedDetail.report.aiSummary.unavailableReason}
                          </Text>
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
                description="Click 'View Report & Summary' on a completed lab request to inspect measured markers and download the report."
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
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flexOne: { flex: 1 },
  title: { ...typography.headlineSm, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  body: { ...typography.bodyMd, color: colors.textPrimary },
  markerRow: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  markerName: { ...typography.labelLg, color: colors.textPrimary },
  markerVal: { ...typography.monoMd, color: colors.primary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  aiBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.infoContainer,
    gap: spacing.xs,
  },
  aiHeading: { ...typography.labelLg, color: colors.onInfoContainer },
  disclaimer: { ...typography.labelSm, color: colors.onInfoContainer, marginTop: 4 },
});
