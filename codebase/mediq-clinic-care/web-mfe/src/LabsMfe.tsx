import { useCallback, useEffect, useState } from 'react';
import { mfeFetch } from './api';
import type { MfeContext } from './contract';

interface LabReq {
  id: string;
  requestCode: string;
  testName: string;
  status: string;
  patient: { user: { fullName: string } };
  doctor: { user: { fullName: string } };
}

interface LabReportDetail {
  labRequest: LabReq;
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
      disclaimer: string;
      unavailableReason?: string;
    };
  } | null;
}

export function LabsMfe({ context }: { context: MfeContext }) {
  const [requests, setRequests] = useState<LabReq[]>([]);
  const [selected, setSelected] = useState<LabReportDetail | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    if (!context.authToken) {
      setRequests([]);
      setSelected(null);
      return;
    }
    setError(null);
    try {
      const res = await mfeFetch<{ labRequests: LabReq[] }>(context.apiBaseUrl, '/lab-requests', context.authToken);
      setRequests(res.labRequests);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load lab requests.');
    }
  }, [context.apiBaseUrl, context.authToken]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const openReport = async (id: string) => {
    if (!context.authToken) return;
    setError(null);
    try {
      const detail = await mfeFetch<LabReportDetail>(context.apiBaseUrl, `/lab-reports/${id}`, context.authToken);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load report.');
    }
  };

  const requestSummary = async (id: string) => {
    if (!context.authToken) return;
    setAiBusy(true);
    setError(null);
    try {
      await mfeFetch(context.apiBaseUrl, `/lab-reports/${id}/ai-summary`, context.authToken, { method: 'POST' });
      await openReport(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate plain-language summary.');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="mfe-grid">
      <section className="mfe-card">
        <div className="mfe-card-kicker">Lab Reports MFE</div>
        <h2>Diagnostic Lab Tracker ({requests.length})</h2>
        {error ? <div className="mfe-error">{error}</div> : null}
        {!context.authToken ? (
          <p className="mfe-muted">Sign in above to inspect lab test progress and report biomarkers.</p>
        ) : requests.length === 0 ? (
          <p className="mfe-muted">No lab requests recorded yet.</p>
        ) : (
          <div className="mfe-list-stack">
            {requests.map((r) => (
              <div key={r.id} className="mfe-row-card">
                <div>
                  <strong>{r.testName}</strong> · {r.requestCode}
                  <div className="mfe-muted">
                    {r.patient.user.fullName} · Ordered by {r.doctor.user.fullName}
                  </div>
                </div>
                <div className="mfe-action-group">
                  <span className={r.status === 'READY' ? 'mfe-badge mfe-badge-ok' : 'mfe-badge'}>{r.status}</span>
                  {r.status === 'READY' ? (
                    <button type="button" className="mfe-chip mfe-chip-active" onClick={() => void openReport(r.id)}>
                      Inspect
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mfe-card">
        <div className="mfe-card-kicker">MongoDB Document + De-Identified AI</div>
        <h2>Biomarkers &amp; Plain-Language Summary</h2>
        {!selected?.report ? (
          <p className="mfe-muted">Choose a READY report on the left to inspect abnormal markers and AI summary.</p>
        ) : (
          <div className="mfe-list-stack">
            <div className="mfe-muted">File: {selected.report.originalName}</div>
            {selected.report.markers.map((m, i) => {
              const abnormal = m.flag === 'HIGH' || m.flag === 'LOW';
              return (
                <div key={i} className={abnormal ? 'mfe-row-card mfe-row-alert' : 'mfe-row-card'}>
                  <div>
                    <strong>{m.name}</strong>
                    {m.referenceRange ? <div className="mfe-muted">Reference: {m.referenceRange}</div> : null}
                  </div>
                  <div className="mfe-action-group">
                    <strong>
                      {m.value} {m.unit ?? ''}
                    </strong>
                    {m.flag && m.flag !== 'UNKNOWN' ? (
                      <span
                        className={
                          m.flag === 'HIGH'
                            ? 'mfe-badge mfe-badge-danger'
                            : m.flag === 'LOW'
                              ? 'mfe-badge mfe-badge-warn'
                              : 'mfe-badge mfe-badge-ok'
                        }
                      >
                        {m.flag}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              className="mfe-primary"
              disabled={aiBusy}
              onClick={() => void requestSummary(selected.labRequest.id)}
            >
              {aiBusy ? 'Summarizing…' : 'Explain in Plain Language'}
            </button>
            {selected.report.aiSummary ? (
              <div className="mfe-ai-box">
                <p>
                  {selected.report.aiSummary.plainLanguageSummary ||
                    selected.report.aiSummary.unavailableReason}
                </p>
                <div className="mfe-muted">{selected.report.aiSummary.disclaimer}</div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
