import React, { useEffect, useState } from 'react';
import {
  Terminal,
  Save,
  RotateCcw,
  History,
  CheckCircle2,
  AlertTriangle,
  Power,
  RefreshCw,
} from 'lucide-react';
import {
  adminGetPrompts,
  adminGetPromptHistory,
  adminSavePromptVersion,
  adminSetPromptVersionStatus,
  PromptRecord,
} from '../api';

const FEATURE_META: Record<string, { label: string; placeholders: string[] }> = {
  resume_analyze: {
    label: 'Resume Journey — Analyze',
    placeholders: ['{{file_name}}', '{{job_description}}', '{{build_mode_instructions}}', '{{resume_text}}'],
  },
  resume_build: {
    label: 'Resume Journey — ATS Builder',
    placeholders: ['{{mode_label}}', '{{job_description}}', '{{candidate_details_json}}', '{{raw_resume_block}}'],
  },
  padhao_sikhao: {
    label: 'Padhao Sikhao',
    placeholders: ['{{skill_name}}', '{{target_role}}', '{{user_level}}', '{{topic_context}}'],
  },
};

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function AdminPromptsManager() {
  const [prompts, setPrompts] = useState<PromptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFeature, setSelectedFeature] = useState<string>('');
  const [history, setHistory] = useState<PromptRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [draftText, setDraftText] = useState('');
  const [activateOnSave, setActivateOnSave] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [expandedVersionId, setExpandedVersionId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const flash = (type: 'ok' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadHistory = async (featureName: string, syncDraft = false) => {
    setLoadingHistory(true);
    try {
      const res = await adminGetPromptHistory(featureName);
      const versions = res?.versions || [];
      setHistory(versions);
      if (syncDraft) {
        const active = versions.find((v) => v.is_active) || versions[0];
        setDraftText(active ? active.prompt_text : '');
      }
    } catch (e: any) {
      flash('error', e?.message || 'Failed to load prompt history');
    } finally {
      setLoadingHistory(false);
    }
  };

  const loadAllPrompts = async (preserveSelection = true) => {
    setLoading(true);
    try {
      const res = await adminGetPrompts();
      const rows = res?.prompts || [];
      setPrompts(rows);
      const targetFeature =
        preserveSelection && selectedFeature && rows.some((r) => r.feature_name === selectedFeature)
          ? selectedFeature
          : rows[0]?.feature_name || '';
      if (targetFeature) {
        setSelectedFeature(targetFeature);
        await loadHistory(targetFeature, !preserveSelection || targetFeature !== selectedFeature);
      }
    } catch (e: any) {
      flash('error', e?.message || 'Failed to load prompts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllPrompts(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectFeature = async (row: PromptRecord) => {
    setSelectedFeature(row.feature_name);
    setDraftText(row.prompt_text || '');
    setActivateOnSave(true);
    setExpandedVersionId(null);
    await loadHistory(row.feature_name, true);
  };

  const handleSaveNewVersion = async () => {
    if (!selectedFeature) return;
    if (!draftText.trim()) {
      flash('error', 'Prompt text cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      const res = await adminSavePromptVersion(selectedFeature, {
        prompt_text: draftText.trim(),
        is_active: activateOnSave,
      });
      setHistory(res.versions || []);
      await loadAllPrompts(true);
      flash('ok', res.message || 'New prompt version saved.');
    } catch (e: any) {
      flash('error', e?.message || 'Could not save prompt version');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (ver: PromptRecord, nextActive: boolean) => {
    setTogglingId(ver.id);
    try {
      const res = await adminSetPromptVersionStatus(ver.id, nextActive);
      setHistory(res.versions || []);
      if (nextActive) {
        setDraftText(ver.prompt_text);
      }
      await loadAllPrompts(true);
      flash('ok', res.message || `Version v${ver.version} updated.`);
    } catch (e: any) {
      flash('error', e?.message || 'Could not update prompt version status');
    } finally {
      setTogglingId(null);
    }
  };

  const currentSummary = prompts.find((p) => p.feature_name === selectedFeature) || null;
  const meta = FEATURE_META[selectedFeature] || {
    label: selectedFeature,
    placeholders: [],
  };

  return (
    <div className="admin-plans-container">
      <div className="admin-plans-top-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div className="admin-plans-header-left">
          <div className="admin-panel-badge" style={{ color: 'var(--violet-700)', background: 'var(--lavender-50)' }}>
            <Terminal size={12} />
            Database Prompts
          </div>
          <h2>AI Prompts Table (Resume Journey &amp; Padhao Sikhao)</h2>
          <p>Har AI call database ke active prompt se chalti hai. Edit karne par naya version save hota hai aur purane sabhi versions history me safe rehte hain.</p>
        </div>
        <button
          type="button"
          className="admin-btn"
          onClick={() => loadAllPrompts(true)}
          disabled={loading}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            border: '1px solid #E2E8F0',
            background: '#FFFFFF',
            color: '#1E293B',
            borderRadius: 10,
            padding: '9px 14px',
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            margin: '0 0 14px',
            padding: '11px 14px',
            borderRadius: 11,
            fontSize: 13.5,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: notice.type === 'ok' ? '#EAFBF1' : '#FDECEA',
            color: notice.type === 'ok' ? '#16A34A' : '#B3492F',
          }}
        >
          {notice.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          {notice.text}
        </div>
      )}

      {/* Prompts Table */}
      <div style={{ background: '#fff', border: '1px solid #E6E3F7', borderRadius: 14, overflow: 'hidden', marginBottom: 18 }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13.5 }}>
            <thead>
              <tr style={{ background: '#F8F7FD', borderBottom: '1px solid #E6E3F7', color: '#475569', fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                <th style={{ padding: '12px 16px' }}>Feature Name</th>
                <th style={{ padding: '12px 16px' }}>Prompt Text</th>
                <th style={{ padding: '12px 16px' }}>Version</th>
                <th style={{ padding: '12px 16px' }}>Status</th>
                <th style={{ padding: '12px 16px' }}>Last Updated</th>
                <th style={{ padding: '12px 16px', textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && prompts.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 20, color: '#64748B', textAlign: 'center' }}>
                    Loading prompts from database…
                  </td>
                </tr>
              ) : prompts.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 20, color: '#64748B', textAlign: 'center' }}>
                    No prompts found in database.
                  </td>
                </tr>
              ) : (
                prompts.map((row) => {
                  const isSel = row.feature_name === selectedFeature;
                  const fMeta = FEATURE_META[row.feature_name];
                  return (
                    <tr
                      key={row.feature_name}
                      onClick={() => handleSelectFeature(row)}
                      style={{
                        borderBottom: '1px solid #F1F5F9',
                        background: isSel ? '#F5F3FF' : '#FFFFFF',
                        cursor: 'pointer',
                      }}
                    >
                      <td style={{ padding: '12px 16px', fontWeight: 700, color: '#1E293B', whiteSpace: 'nowrap' }}>
                        <div>{fMeta?.label || row.feature_name}</div>
                        <code style={{ fontSize: 11.5, color: '#6D28D9', fontWeight: 600 }}>{row.feature_name}</code>
                      </td>
                      <td style={{ padding: '12px 16px', color: '#475569', maxWidth: 340 }}>
                        <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {row.prompt_text}
                        </div>
                      </td>
                      <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                        <span style={{ fontWeight: 700, color: '#4338CA', background: '#EEF2FF', padding: '3px 9px', borderRadius: 999, fontSize: 12 }}>
                          v{row.version}
                        </span>
                        {row.total_versions && row.total_versions > 1 && (
                          <span style={{ marginLeft: 6, fontSize: 11.5, color: '#64748B' }}>({row.total_versions} saved)</span>
                        )}
                      </td>
                      <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            borderRadius: 999,
                            padding: '3px 10px',
                            background: row.is_active ? '#EAFBF1' : '#F1F5F9',
                            color: row.is_active ? '#16A34A' : '#64748B',
                          }}
                        >
                          {row.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', color: '#64748B', fontSize: 12.5, whiteSpace: 'nowrap' }}>
                        {formatDateTime(row.updated_at)}
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectFeature(row);
                          }}
                          style={{
                            border: '1px solid #C7D2FE',
                            background: isSel ? '#4F46E5' : '#EEF2FF',
                            color: isSel ? '#FFFFFF' : '#4F46E5',
                            borderRadius: 8,
                            padding: '6px 12px',
                            fontSize: 12.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Edit / History
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Feature Editor & Version History */}
      {selectedFeature && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', gap: 18, alignItems: 'start', width: '100%', minWidth: 0 }}>
          {/* Prompt Editor */}
          <div style={{ background: '#fff', border: '1px solid #E6E3F7', borderRadius: 14, padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, color: '#0F172A' }}>{meta.label}</h3>
                <code style={{ fontSize: 12, color: '#6D28D9' }}>{selectedFeature}</code>
              </div>
              {currentSummary && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 999, background: '#EEF2FF', color: '#4338CA' }}>
                    {currentSummary.active_version ? `Active: v${currentSummary.active_version}` : `Latest: v${currentSummary.version} (Inactive)`}
                  </span>
                </div>
              )}
            </div>

            {meta.placeholders.length > 0 && (
              <div style={{ marginBottom: 10, fontSize: 12, color: '#475569', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: '8px 10px' }}>
                <strong style={{ color: '#334155' }}>Template variables:</strong>{' '}
                {meta.placeholders.map((ph) => (
                  <code key={ph} style={{ marginRight: 6, background: '#EEF2FF', color: '#4338CA', padding: '1px 5px', borderRadius: 4 }}>
                    {ph}
                  </code>
                ))}
              </div>
            )}

            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              rows={15}
              placeholder="Enter AI prompt template..."
              style={{
                width: '100%',
                boxSizing: 'border-box',
                border: '1.4px solid #E2E8F0',
                borderRadius: 11,
                background: '#FBFAFE',
                padding: 12,
                fontSize: 12.5,
                lineHeight: 1.55,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                color: '#0F172A',
                resize: 'vertical',
                outline: 'none',
              }}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={activateOnSave}
                  onChange={(e) => setActivateOnSave(e.target.checked)}
                />
                Naya version turant Active set karein
              </label>

              <button
                type="button"
                disabled={saving || !draftText.trim()}
                onClick={handleSaveNewVersion}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  border: 'none',
                  borderRadius: 10,
                  padding: '10px 18px',
                  fontWeight: 700,
                  fontSize: 13.5,
                  color: '#fff',
                  cursor: saving || !draftText.trim() ? 'not-allowed' : 'pointer',
                  background: saving || !draftText.trim() ? '#94A3B8' : 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)',
                }}
              >
                <Save size={15} /> {saving ? 'Saving…' : 'Save New Version'}
              </button>
            </div>
          </div>

          {/* Version History */}
          <div style={{ background: '#fff', border: '1px solid #E6E3F7', borderRadius: 14, padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <History size={16} color="#4F46E5" />
              <h3 style={{ margin: 0, fontSize: 16, color: '#0F172A' }}>
                Version History ({history.length})
              </h3>
            </div>

            {loadingHistory ? (
              <p style={{ margin: 0, fontSize: 13, color: '#64748B' }}>Loading history…</p>
            ) : history.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: '#64748B' }}>No version history yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 440, overflowY: 'auto' }}>
                {history.map((ver) => {
                  const isExpanded = expandedVersionId === ver.id;
                  const busy = togglingId === ver.id;
                  return (
                    <div
                      key={ver.id}
                      style={{
                        border: ver.is_active ? '1.5px solid #4F46E5' : '1px solid #E2E8F0',
                        borderRadius: 11,
                        padding: 12,
                        background: ver.is_active ? '#F5F3FF' : '#FAFAFC',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 800, fontSize: 13, color: '#1E293B' }}>v{ver.version}</span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              borderRadius: 999,
                              padding: '2px 9px',
                              background: ver.is_active ? '#DCFCE7' : '#E2E8F0',
                              color: ver.is_active ? '#15803D' : '#475569',
                            }}
                          >
                            {ver.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <span style={{ fontSize: 11.5, color: '#64748B' }}>{formatDateTime(ver.updated_at)}</span>
                      </div>

                      <div
                        style={{
                          marginTop: 8,
                          fontSize: 12,
                          color: '#475569',
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                          whiteSpace: isExpanded ? 'pre-wrap' : 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxHeight: isExpanded ? 220 : undefined,
                          overflowY: isExpanded ? 'auto' : undefined,
                          background: '#fff',
                          border: '1px solid #E2E8F0',
                          borderRadius: 8,
                          padding: '6px 8px',
                        }}
                      >
                        {ver.prompt_text}
                      </div>

                      <div style={{ display: 'flex', gap: 8, marginTop: 9, flexWrap: 'wrap' }}>
                        {!ver.is_active ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleStatus(ver, true)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              border: 'none',
                              borderRadius: 8,
                              padding: '6px 11px',
                              fontSize: 12,
                              fontWeight: 700,
                              background: '#4F46E5',
                              color: '#fff',
                              cursor: busy ? 'not-allowed' : 'pointer',
                            }}
                          >
                            <RotateCcw size={13} /> {busy ? 'Updating…' : 'Restore / Activate'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleStatus(ver, false)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              border: '1px solid #FCA5A5',
                              borderRadius: 8,
                              padding: '6px 11px',
                              fontSize: 12,
                              fontWeight: 600,
                              background: '#FEF2F2',
                              color: '#DC2626',
                              cursor: busy ? 'not-allowed' : 'pointer',
                            }}
                          >
                            <Power size={13} /> {busy ? 'Updating…' : 'Deactivate'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedVersionId(isExpanded ? null : ver.id)}
                          style={{
                            border: '1px solid #CBD5E1',
                            borderRadius: 8,
                            padding: '6px 10px',
                            fontSize: 12,
                            fontWeight: 600,
                            background: '#fff',
                            color: '#334155',
                            cursor: 'pointer',
                          }}
                        >
                          {isExpanded ? 'Collapse' : 'View Full'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftText(ver.prompt_text)}
                          style={{
                            border: '1px solid #CBD5E1',
                            borderRadius: 8,
                            padding: '6px 10px',
                            fontSize: 12,
                            fontWeight: 600,
                            background: '#fff',
                            color: '#4F46E5',
                            cursor: 'pointer',
                          }}
                        >
                          Load in Editor
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
