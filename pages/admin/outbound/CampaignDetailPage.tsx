import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  ArrowLeft, Play, Pause, Archive, Upload, Users, Send, AlertTriangle, CheckCircle2, Clock, FileText,
  Edit3, Trash2, Download, RefreshCw, History, XCircle, Eye, CheckCheck, MessageSquare, Ban, Target,
  IndianRupee, Hand, FileCheck2, Type, PencilLine, X,
} from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { OutboundTabs } from '../../../components/admin/outbound/OutboundTabs';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import {
  Campaign, CampaignStats, CampaignAuditEntry, OutboundLead, UploadResponse, CampaignStatus,
  CampaignUpdate, WhatsAppTemplate, ManualLeadsResult,
} from '../../../types/outbound';
import {
  getCampaign, getCampaignStats, getCampaignHistory, listCampaignLeadsPage, LEADS_PAGE_MAX, uploadLeads, updateCampaign,
  startCampaign, pauseCampaign, resumeCampaign, archiveCampaign, downloadInvalidLeads, downloadDuplicateLeads,
  deleteLead, updateLead, bulkDeleteLeads, listWhatsAppTemplates, addManualLeads, MANUAL_LEADS_MAX,
} from '../../../services/outboundService';
import { TemplateParamEditor, fillTemplate, sampleParams } from '../../../components/admin/outbound/TemplateParamEditor';
import {
  ManualLeadsEditor, ManualLeadsResultView, ManualLeadRow, newManualRow, filledManualLeads,
} from '../../../components/admin/outbound/ManualLeadsEditor';
import { formatINR, formatTokens, formatDateTime } from '../../../utils/outboundFormat';
import {
  PageContainer, PageHeader, Card, CardHeader, Field, Input, Textarea, Select, Button, IconButton, StatusPill,
  PillTone, FilterChip, Segmented, SearchField, TableCard, Table, Th, Td, trClass, EmptyState, SmallLabel, TechTag,
  Hint, tone, buttonClass,
} from '../../../components/admin/ui/kit';
import { cn } from '../../../utils/cn';

/** Campaign status → pill tone (same mapping as the campaigns list). */
const CAMPAIGN_STATUS_TONE: Record<CampaignStatus, PillTone> = {
  DRAFT: 'grey', READY: 'amber', RUNNING: 'green', PAUSED: 'orange', COMPLETED: 'on', FAILED: 'red', ARCHIVED: 'out',
};

/** Lead message status → pill tone. */
const LEAD_STATUS_TONE: Record<string, PillTone> = {
  PENDING: 'grey', QUEUED: 'soft', SENDING: 'amber', SENT: 'out', DELIVERED: 'out', READ: 'green', FAILED: 'red', SKIPPED: 'orange',
};
const LEAD_STATUS_LABEL: Record<string, string> = { SKIPPED: 'OPTED OUT' };

const apiError = (e: any, fallback: string): string => {
  const d = e?.response?.data;
  return d?.detail?.[0]?.msg || (typeof d?.detail === 'string' ? d.detail : '') || d?.error?.message || fallback;
};

/** Leads fetched per "page" in the Leads tab. */
const LEADS_PAGE_SIZE = 50;

/** Success / error / warning message strip in the kit colours. */
const Banner: React.FC<{ isDark: boolean; kind: 'success' | 'error' | 'warn'; children: React.ReactNode }> = ({ isDark, kind, children }) => {
  const styles = {
    success: isDark ? 'bg-green-500/10 border-green-500/30 text-green-300' : 'bg-[#DCFCE7] border-[#BBF7D0] text-[#166534]',
    error: isDark ? 'bg-red-500/10 border-red-500/30 text-red-300' : 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]',
    warn: isDark ? 'bg-amber-500/10 border-amber-500/30 text-amber-300' : 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]',
  }[kind];
  return <div role={kind === 'success' ? 'status' : 'alert'} className={cn('p-3.5 rounded-xl border text-sm font-semibold', styles)}>{children}</div>;
};

export const CampaignDetailPage: React.FC = () => {
  const { clientId, campaignId } = useParams<{ clientId: string; campaignId: string }>();
  const navigate = useNavigate();
  const { isDark } = useAdminTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [stats, setStats] = useState<CampaignStats | null>(null);
  // Leads are loaded one page at a time, and only while the Leads tab is open.
  const [leads, setLeads] = useState<OutboundLead[]>([]);
  const [leadsCursor, setLeadsCursor] = useState<string | null>(null);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState('');
  // The filter key the loaded leads belong to; null means "reload when the Leads tab is shown".
  const [leadsLoadedFor, setLeadsLoadedFor] = useState<string | null>(null);
  const leadsRequestRef = useRef(0);
  const leadsInFlightKeyRef = useRef<string | null>(null);
  const leadsRef = useRef<OutboundLead[]>([]);
  leadsRef.current = leads;

  // Audit history is loaded only when the History tab is opened.
  const [history, setHistory] = useState<CampaignAuditEntry[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState<'overview' | 'leads' | 'history'>('overview');

  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<UploadResponse | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // Adding leads on the Overview tab: file upload or typed in by hand
  const [leadInput, setLeadInput] = useState<'file' | 'manual'>('file');
  const [manualRows, setManualRows] = useState<ManualLeadRow[]>(() => [newManualRow(), newManualRow(), newManualRow()]);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualResult, setManualResult] = useState<ManualLeadsResult | null>(null);

  // Message editing
  const [editingMessage, setEditingMessage] = useState(false);
  const [draft, setDraft] = useState<CampaignUpdate>({});
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [templatesError, setTemplatesError] = useState('');

  const [selectedLeads, setSelectedLeads] = useState<Set<string>>(new Set());
  const [leadSearch, setLeadSearch] = useState('');
  const [leadStatusFilter, setLeadStatusFilter] = useState('');
  const [editingLead, setEditingLead] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');

  // Search is sent to the server, so wait until the user stops typing.
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(leadSearch.trim()), 300);
    return () => clearTimeout(t);
  }, [leadSearch]);
  const leadsKey = `${leadStatusFilter}|${debouncedSearch}`;

  // Header, funnel and overview: just the campaign and its stats (both cheap single reads).
  const fetchSummary = useCallback(async () => {
    if (!clientId || !campaignId) return;
    // allSettled: one failing request must not hide the part that loaded fine.
    const [c, s] = await Promise.allSettled([
      getCampaign(clientId, campaignId),
      getCampaignStats(clientId, campaignId),
    ]);
    if (c.status === 'fulfilled') setCampaign(c.value);
    if (s.status === 'fulfilled') setStats(s.value);

    const failed = [c, s].filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    failed.forEach((r) => console.error('Failed to load campaign data:', r.reason));
    if (c.status === 'rejected' && c.reason?.response?.status === 404) {
      setLoadError('Campaign not found.');
    } else if (failed.length > 0) {
      setLoadError('Some campaign data could not be loaded. Refresh the page to try again.');
    } else {
      setLoadError('');
    }
    setLoading(false);
  }, [clientId, campaignId]);

  // 'reset' loads the first page for the current filters; 'more' appends the next page.
  const loadLeads = useCallback(async (mode: 'reset' | 'more') => {
    if (!clientId || !campaignId) return;
    if (mode === 'more' && !leadsCursor) return;
    const requestId = mode === 'reset' ? ++leadsRequestRef.current : leadsRequestRef.current;
    const key = leadsKey;
    if (mode === 'reset') {
      leadsInFlightKeyRef.current = key;
      setSelectedLeads(new Set());
    }
    setLeadsLoading(true);
    setLeadsError('');
    try {
      const page = await listCampaignLeadsPage(clientId, campaignId, {
        limit: LEADS_PAGE_SIZE,
        cursor: mode === 'more' ? leadsCursor : null,
        status: leadStatusFilter,
        search: debouncedSearch,
      });
      if (requestId !== leadsRequestRef.current) return; // filters changed meanwhile
      setLeads((prev) => (mode === 'reset' ? page.items : [...prev, ...page.items]));
      setLeadsCursor(page.next_cursor);
    } catch (e) {
      if (requestId !== leadsRequestRef.current) return;
      console.error('Failed to load leads:', e);
      setLeadsError('Could not load leads.');
    } finally {
      if (requestId === leadsRequestRef.current) {
        setLeadsLoading(false);
        if (mode === 'reset') {
          leadsInFlightKeyRef.current = null;
          setLeadsLoadedFor(key);
        }
      }
    }
  }, [clientId, campaignId, leadsCursor, leadStatusFilter, debouncedSearch, leadsKey]);

  // While a campaign runs: refresh the rows already on screen, without loading more pages.
  const refreshLoadedLeads = useCallback(async () => {
    if (!clientId || !campaignId || leadsLoading) return;
    const requestId = leadsRequestRef.current;
    const count = Math.min(Math.max(leadsRef.current.length, LEADS_PAGE_SIZE), LEADS_PAGE_MAX);
    try {
      const page = await listCampaignLeadsPage(clientId, campaignId, {
        limit: count,
        status: leadStatusFilter,
        search: debouncedSearch,
      });
      if (requestId !== leadsRequestRef.current) return;
      if (leadsRef.current.length <= page.items.length) {
        setLeads(page.items);
        setLeadsCursor(page.next_cursor);
      } else {
        const byId = new Map(page.items.map((l) => [l.lead_id, l]));
        setLeads((prev) => prev.map((l) => byId.get(l.lead_id) ?? l));
      }
    } catch (e) {
      console.error('Failed to refresh leads:', e); // keep the current rows; the next refresh retries
    }
  }, [clientId, campaignId, leadsLoading, leadStatusFilter, debouncedSearch]);

  const loadHistory = useCallback(async () => {
    if (!clientId || !campaignId) return;
    try {
      setHistory(await getCampaignHistory(clientId, campaignId));
      setHistoryError('');
    } catch (e) {
      console.error('Failed to load audit history:', e);
      setHistoryError('Could not load audit history. Refresh the page to try again.');
    }
    setHistoryLoaded(true);
  }, [clientId, campaignId]);

  // After a change (upload, start, pause, message edit): refresh the summary, and mark
  // leads and history as stale so they reload now if their tab is open, or when it is opened.
  const fetchData = useCallback(async () => {
    setLeadsLoadedFor(null);
    setHistoryLoaded(false);
    await fetchSummary();
  }, [fetchSummary]);

  useEffect(() => { fetchSummary(); }, [fetchSummary]);

  useEffect(() => {
    if (activeTab !== 'leads' || leadsLoadedFor === leadsKey || leadsInFlightKeyRef.current === leadsKey) return;
    loadLeads('reset');
  }, [activeTab, leadsKey, leadsLoadedFor, loadLeads]);

  useEffect(() => {
    if (activeTab === 'history' && !historyLoaded) loadHistory();
  }, [activeTab, historyLoaded, loadHistory]);

  // Live updates while sending: summary always; leads/history only if that tab is open.
  const pollRef = useRef<() => void>(() => {});
  pollRef.current = () => {
    fetchSummary();
    if (activeTab === 'leads' && leadsLoadedFor === leadsKey) refreshLoadedLeads();
    if (activeTab === 'history' && historyLoaded) loadHistory();
  };
  useEffect(() => {
    if (campaign?.status !== 'RUNNING') return;
    const interval = setInterval(() => pollRef.current(), 5000);
    return () => clearInterval(interval);
  }, [campaign?.status]);

  const showMessage = (msg: string, type: 'success' | 'error') => {
    if (type === 'success') setSuccess(msg); else setError(msg);
    setTimeout(() => { setSuccess(''); setError(''); }, 5000);
  };

  // Message handed over by the create page ("Campaign created with N leads").
  const location = useLocation();
  useEffect(() => {
    const notice = (location.state as { notice?: string } | null)?.notice;
    if (!notice) return;
    const failedLeads = notice.includes('were not added');
    if (failedLeads) setError(notice); else setSuccess(notice);
    const timer = setTimeout(() => { setSuccess(''); setError(''); }, 8000);
    navigate(location.pathname, { replace: true, state: null }); // show it once
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAddManualLeads = async () => {
    const leadsToAdd = filledManualLeads(manualRows);
    if (!clientId || !campaignId || leadsToAdd.length === 0) return;
    setManualSaving(true);
    setManualResult(null);
    try {
      const result = await addManualLeads(clientId, campaignId, leadsToAdd);
      setManualResult(result);
      setManualRows([newManualRow(), newManualRow(), newManualRow()]);
      showMessage(`${result.added} lead(s) added`, 'success');
      await fetchData();
    } catch (err: any) {
      showMessage(apiError(err, 'Could not add leads'), 'error');
    }
    setManualSaving(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !clientId || !campaignId) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['csv', 'xlsx', 'xls', 'txt'].includes(ext) || file.size > 10 * 1024 * 1024) {
      showMessage(file.size > 10 * 1024 * 1024 ? 'File is larger than 10MB.' : 'Use a CSV, XLSX, XLS or TXT file.', 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setUploading(true);
    setUploadResult(null);
    try {
      const result = await uploadLeads(clientId, campaignId, file);
      setUploadResult(result);
      showMessage(`Upload complete: ${result.summary.valid} valid leads imported`, 'success');
      await fetchData();
    } catch (err: any) {
      showMessage(apiError(err, 'Upload failed'), 'error');
    }
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAction = async (action: 'start' | 'pause' | 'resume' | 'archive') => {
    if (!clientId || !campaignId) return;
    setActionLoading(true);
    try {
      if (action === 'start') { await startCampaign(clientId, campaignId); showMessage('Campaign started. Messages are being sent in the background.', 'success'); }
      if (action === 'pause') { await pauseCampaign(clientId, campaignId); showMessage('Campaign paused.', 'success'); }
      if (action === 'resume') { await resumeCampaign(clientId, campaignId); showMessage('Campaign resumed.', 'success'); }
      if (action === 'archive') { await archiveCampaign(clientId, campaignId); showMessage('Campaign archived.', 'success'); }
      await fetchData();
    } catch (err: any) {
      showMessage(apiError(err, 'Action failed'), 'error');
    }
    setActionLoading(false);
  };

  const openMessageEditor = async () => {
    if (!campaign || !clientId) return;
    setDraft({
      message_type: campaign.message_type || 'text',
      message_template: campaign.message_template,
      template_name: campaign.template_name || null,
      template_language: campaign.template_language || null,
      template_body: campaign.template_body || '',
      template_params: campaign.template_params || [],
    });
    setEditingMessage(true);
    try {
      const res = await listWhatsAppTemplates(clientId);
      setTemplates(res.templates || []);
      setTemplatesError(res.error || '');
    } catch (e: any) {
      setTemplatesError(e?.response?.data?.detail || 'Could not load templates');
    }
  };

  const draftTemplate = useMemo(
    () => templates.find((t) => t.name === draft.template_name && t.language === draft.template_language) || null,
    [templates, draft.template_name, draft.template_language]
  );

  const saveMessage = async () => {
    if (!clientId || !campaignId) return;
    try {
      await updateCampaign(clientId, campaignId, draft);
      setEditingMessage(false);
      showMessage('Message saved.', 'success');
      await fetchData();
    } catch (err: any) {
      showMessage(apiError(err, 'Failed to save'), 'error');
    }
  };

  const handleDeleteLead = async (leadId: string) => {
    if (!clientId || !campaignId || !confirm('Delete this lead?')) return;
    try {
      await deleteLead(clientId, campaignId, leadId);
      setLeads((prev) => prev.filter((l) => l.lead_id !== leadId));
      setSelectedLeads((prev) => { const next = new Set(prev); next.delete(leadId); return next; });
      await fetchSummary();
    } catch { showMessage('Failed to delete lead', 'error'); }
  };

  const handleBulkDelete = async () => {
    if (!clientId || !campaignId || selectedLeads.size === 0) return;
    if (!confirm(`Delete ${selectedLeads.size} leads?`)) return;
    try {
      await bulkDeleteLeads(clientId, campaignId, Array.from(selectedLeads));
      showMessage(`${selectedLeads.size} leads deleted`, 'success');
      const deleted = selectedLeads;
      setLeads((prev) => prev.filter((l) => !deleted.has(l.lead_id)));
      setSelectedLeads(new Set());
      await fetchSummary();
    } catch { showMessage('Bulk delete failed', 'error'); }
  };

  const handleSaveLeadEdit = async (leadId: string) => {
    if (!clientId || !campaignId) return;
    try {
      const updated = await updateLead(clientId, campaignId, leadId, { name: editName, phone: editPhone });
      setLeads((prev) => prev.map((l) => (l.lead_id === leadId ? { ...updated, conversation_id: l.conversation_id } : l)));
      setEditingLead(null);
    } catch (err: any) {
      showMessage(apiError(err, 'Failed to update'), 'error');
    }
  };

  // Search and status filtering happen on the server; `leads` already holds only matching rows.
  const leadsFiltered = !!(leadStatusFilter || debouncedSearch);

  if (loading) {
    const block = isDark ? 'bg-neutral-800' : 'bg-[#EDEDED]';
    return (
      <AdminLayout>
        <PageContainer>
          <div className="animate-pulse flex flex-col gap-6" aria-busy="true" aria-label="Loading campaign">
            <div className={cn('h-6 w-44 rounded-full', block)} />
            <div className={cn('h-10 w-80 max-w-full rounded-lg', block)} />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((i) => <div key={i} className={cn('h-24 rounded-2xl', block)} />)}
            </div>
            <div className={cn('h-64 rounded-2xl', block)} />
          </div>
        </PageContainer>
      </AdminLayout>
    );
  }

  const backToCampaigns = () => navigate(`/admin/clients/${clientId}/outbound`);

  if (!campaign) {
    return (
      <AdminLayout>
        <PageContainer>
          <OutboundTabs />
          <EmptyState isDark={isDark} icon={<AlertTriangle size={20} />}
            title={loadError || 'Campaign not found.'}
            description="It may have been deleted, or the link is out of date."
            action={<Button isDark={isDark} onClick={backToCampaigns}><ArrowLeft size={15} /> Back to campaigns</Button>} />
        </PageContainer>
      </AdminLayout>
    );
  }

  const t = tone(isDark);
  const editable = ['DRAFT', 'READY'].includes(campaign.status);
  const isTemplate = campaign.message_type === 'template';
  const running = campaign.status === 'RUNNING';
  const canStart = campaign.status === 'READY' || (campaign.status === 'DRAFT' && campaign.total_leads > 0);
  const manualCount = filledManualLeads(manualRows).length;
  const good = isDark ? 'text-green-300' : 'text-[#166534]';
  const bad = isDark ? 'text-red-300' : 'text-[#B91C1C]';
  const warn = isDark ? 'text-orange-300' : 'text-[#9A3412]';
  const checkboxClass = cn('w-4 h-4 cursor-pointer', isDark ? 'accent-white' : 'accent-black');

  const funnel = stats ? [
    { label: 'Total leads', value: stats.total_leads, icon: Users, sub: `${stats.pending} pending` },
    { label: 'Sent', value: stats.sent, icon: Send, sub: 'Accepted by WhatsApp' },
    { label: 'Delivered', value: stats.delivered, icon: CheckCheck, sub: `${stats.delivery_rate}% of sent` },
    { label: 'Read', value: stats.read, icon: Eye, sub: `${stats.read_rate}% of delivered` },
    { label: 'Replied', value: stats.response_count, icon: MessageSquare, sub: `${stats.response_rate}% of sent` },
    { label: 'Failed', value: stats.failed, icon: XCircle, sub: 'See reasons in Leads', accent: stats.failed > 0 ? bad : undefined },
    { label: 'Opted out', value: stats.skipped, icon: Ban, sub: 'Not messaged' },
  ] : [];

  const historyIcon = (action: string) => {
    if (action.includes('STARTED') || action.includes('RESUMED')) return { icon: <Play size={14} />, cls: isDark ? 'bg-green-500/15 text-green-300' : 'bg-[#DCFCE7] text-[#166534]' };
    if (action.includes('PAUSED')) return { icon: <Pause size={14} />, cls: isDark ? 'bg-amber-500/15 text-amber-300' : 'bg-[#FEF3C7] text-[#92400E]' };
    if (action.includes('FAILED')) return { icon: <AlertTriangle size={14} />, cls: isDark ? 'bg-red-500/15 text-red-300' : 'bg-[#FEE2E2] text-[#991B1B]' };
    if (action.includes('COMPLETED')) return { icon: <CheckCircle2 size={14} />, cls: isDark ? 'bg-white text-black' : 'bg-[#0A0A0A] text-white' };
    const icon = action.includes('IMPORT') ? <Upload size={14} /> : action.includes('CREATED') ? <Clock size={14} /> : <FileText size={14} />;
    return { icon, cls: cn(t.subtle, t.text) };
  };

  return (
    <AdminLayout>
      <PageContainer>
        <PageHeader
          isDark={isDark}
          eyebrow="Outbound · WhatsApp"
          badge={<>
            <StatusPill isDark={isDark} tone={CAMPAIGN_STATUS_TONE[campaign.status]}>
              <span className={cn('w-[7px] h-[7px] rounded-full bg-current', running && 'animate-pulse')} />
              {campaign.status}
            </StatusPill>
            <StatusPill isDark={isDark} tone="soft">
              {isTemplate ? <FileCheck2 size={12} /> : <Type size={12} />} {isTemplate ? 'Template' : 'Free text'}
            </StatusPill>
          </>}
          title={<span className="break-words">{campaign.name}</span>}
          description={<>
            Created {formatDateTime(campaign.created_at)}{campaign.created_by ? ` by ${campaign.created_by}` : ''}
            {campaign.started_at && ` · started ${formatDateTime(campaign.started_at)}`}
            {campaign.completed_at && ` · finished ${formatDateTime(campaign.completed_at)}`}
          </>}
          actions={<>
            <IconButton isDark={isDark} label="Back to campaigns" onClick={backToCampaigns}><ArrowLeft size={17} /></IconButton>
            <IconButton isDark={isDark} label="Refresh" onClick={fetchData}><RefreshCw size={16} /></IconButton>
            {!['RUNNING', 'ARCHIVED'].includes(campaign.status) && (
              <Button isDark={isDark} variant="secondary" disabled={actionLoading} onClick={() => handleAction('archive')}>
                <Archive size={16} /> Archive
              </Button>
            )}
            {running && (
              <Button isDark={isDark} variant="secondary" disabled={actionLoading} onClick={() => handleAction('pause')}>
                <Pause size={16} /> Pause
              </Button>
            )}
            {campaign.status === 'PAUSED' && (
              <Button isDark={isDark} variant="primary" disabled={actionLoading} onClick={() => handleAction('resume')}>
                <Play size={16} /> Resume
              </Button>
            )}
            {canStart && (
              <Button isDark={isDark} variant="primary" disabled={actionLoading} onClick={() => handleAction('start')}>
                <Play size={16} /> Start campaign
              </Button>
            )}
          </>}
        />

        <OutboundTabs />

        {success && <Banner isDark={isDark} kind="success">{success}</Banner>}
        {error && <Banner isDark={isDark} kind="error">{String(error)}</Banner>}
        {loadError && <Banner isDark={isDark} kind="warn">{loadError}</Banner>}

        {/* Delivery funnel */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {funnel.map((s) => (
              <div key={s.label} className={cn('rounded-2xl border p-4 flex flex-col gap-1 min-w-0', t.card)}>
                <span className={cn('flex items-center gap-1.5 text-[12px] font-bold', t.muted)}>
                  <s.icon size={14} className={s.accent || t.hint} /> {s.label}
                </span>
                <span className={cn('text-[24px] font-extrabold tracking-[-0.02em] leading-tight', s.accent || t.text)}>{s.value.toLocaleString()}</span>
                <span className={cn('text-[11.5px] leading-snug', t.hint)}>{s.sub}</span>
              </div>
            ))}
          </div>
        )}

        {stats && ['RUNNING', 'PAUSED'].includes(campaign.status) && (
          <Card isDark={isDark} className="gap-3 py-5">
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span className={cn('font-bold', t.text)}>Sending progress</span>
              <span className={cn('font-semibold', t.muted)}>{stats.progress_percent}% · {stats.pending} left</span>
            </div>
            <div className={cn('w-full h-2.5 rounded-full overflow-hidden', t.subtle)} role="progressbar"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={stats.progress_percent} aria-label="Sending progress">
              <div className={cn('h-full rounded-full transition-all duration-1000', isDark ? 'bg-white' : 'bg-[#0A0A0A]')}
                style={{ width: `${stats.progress_percent}%` }} />
            </div>
          </Card>
        )}

        {/* Section tabs */}
        <div role="tablist" aria-label="Campaign sections" className="flex flex-wrap gap-2">
          <FilterChip isDark={isDark} selected={activeTab === 'overview'} onClick={() => setActiveTab('overview')}>Overview</FilterChip>
          <FilterChip isDark={isDark} selected={activeTab === 'leads'} onClick={() => setActiveTab('leads')} count={campaign.total_leads.toLocaleString()}>Leads</FilterChip>
          <FilterChip isDark={isDark} selected={activeTab === 'history'} onClick={() => setActiveTab('history')}>Audit history</FilterChip>
        </div>

        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* AI results */}
            {stats && (
              <Card isDark={isDark} className="lg:col-span-2">
                <CardHeader isDark={isDark}
                  title={<span className="flex items-center gap-2"><Target size={17} /> AI conversation results</span>}
                  help="What happened once leads replied and the AI took over."
                  right={<Link to={`/admin/clients/${clientId}/outbound/conversations`} className={buttonClass(isDark, 'secondary', 'min-h-[38px] text-[13px]')}>View conversations</Link>} />
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                  {([
                    ['Conversations', stats.conversations, t.text],
                    ['Qualified', stats.qualified, good],
                    ['Not qualified', stats.not_qualified, t.text],
                    ['Opted out', stats.opted_out, bad],
                    ['Need follow-up', stats.handoffs, stats.handoffs > 0 ? warn : t.text],
                  ] as const).map(([label, value, cls]) => (
                    <div key={label} className={cn('rounded-xl p-3.5 flex flex-col gap-1', t.soft)}>
                      <SmallLabel isDark={isDark}>{label}</SmallLabel>
                      <span className={cn('text-[22px] font-extrabold leading-tight', cls)}>{value.toLocaleString()}</span>
                    </div>
                  ))}
                  <div className={cn('rounded-xl p-3.5 flex flex-col gap-1', t.soft)}>
                    <SmallLabel isDark={isDark} className="flex items-center gap-1"><IndianRupee size={11} /> AI cost</SmallLabel>
                    <span className={cn('text-[22px] font-extrabold leading-tight', t.text)}>{formatINR(stats.ai_cost_inr)}</span>
                    <span className={cn('text-[11.5px]', t.hint)}>{formatTokens(stats.ai_tokens)} tokens</span>
                  </div>
                </div>
                {stats.handoffs > 0 && (
                  <p className={cn('m-0 text-[13px] font-semibold flex items-center gap-1.5', warn)}>
                    <Hand size={14} /> {stats.handoffs} lead(s) asked for a person or needed help the AI couldn't give.
                  </p>
                )}
              </Card>
            )}

            {/* Message */}
            <Card isDark={isDark}>
              <CardHeader isDark={isDark} title="Message"
                help={isTemplate ? 'Approved WhatsApp template' : 'Free-text message'}
                right={editable && !editingMessage ? (
                  <Button isDark={isDark} variant="secondary" className="min-h-[36px] text-[13px]" onClick={openMessageEditor}>
                    <PencilLine size={14} /> Edit
                  </Button>
                ) : undefined} />

              {editingMessage ? (
                <div className="flex flex-col gap-4">
                  <Segmented isDark={isDark} ariaLabel="Message type"
                    value={draft.message_type || 'text'}
                    onChange={(v) => setDraft({ ...draft, message_type: v })}
                    options={[{ value: 'template', label: 'Approved template' }, { value: 'text', label: 'Free text' }]} />
                  {draft.message_type === 'template' ? (
                    <>
                      <Field isDark={isDark} label="Template" htmlFor="edit-template">
                        <Select isDark={isDark} id="edit-template" className="w-full"
                          value={draftTemplate ? `${draftTemplate.name}|${draftTemplate.language}` : ''}
                          onChange={(e) => {
                            const tpl = templates.find((x) => `${x.name}|${x.language}` === e.target.value);
                            setDraft({
                              ...draft,
                              template_name: tpl?.name || null,
                              template_language: tpl?.language || null,
                              template_body: tpl?.body || '',
                              template_params: tpl ? Array.from({ length: tpl.body_param_count }, (_, i) => (i === 0 ? '{{name}}' : '')) : [],
                            });
                          }}>
                          <option value="">Select an approved template</option>
                          {templates.map((tpl) => (
                            <option key={`${tpl.name}|${tpl.language}`} value={`${tpl.name}|${tpl.language}`} disabled={!tpl.supported}>
                              {tpl.name} ({tpl.language}){tpl.supported ? '' : ' · not supported'}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      {templatesError && <p className={cn('m-0 text-[12.5px] font-semibold', warn)}>{templatesError}</p>}
                      {draftTemplate && draftTemplate.body_param_count > 0 && (
                        <TemplateParamEditor count={draftTemplate.body_param_count} values={draft.template_params || []}
                          onChange={(values) => setDraft({ ...draft, template_params: values })} />
                      )}
                    </>
                  ) : (
                    <Field isDark={isDark} label="Message" htmlFor="edit-message"
                      hint="Free text only reaches people who messaged you in the last 24 hours.">
                      <Textarea isDark={isDark} id="edit-message" rows={6} value={draft.message_template || ''}
                        onChange={(e) => setDraft({ ...draft, message_template: e.target.value })} />
                    </Field>
                  )}
                  <div className="flex gap-2">
                    <Button isDark={isDark} variant="primary" className="min-h-[38px]" onClick={saveMessage}>Save message</Button>
                    <Button isDark={isDark} variant="ghost" className="min-h-[38px]" onClick={() => setEditingMessage(false)}>Cancel</Button>
                  </div>
                </div>
              ) : isTemplate ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <TechTag isDark={isDark}>{campaign.template_name || 'no template'}</TechTag>
                    {campaign.template_language && <span className={t.hint}>{campaign.template_language}</span>}
                  </div>
                  <div className={cn('p-3.5 rounded-2xl rounded-tl-md border whitespace-pre-wrap text-sm leading-relaxed', t.soft, t.border, t.text)}>
                    {fillTemplate(campaign.template_body || '', sampleParams(campaign.template_params || [])) || '—'}
                  </div>
                  {(campaign.template_params || []).length > 0 && (
                    <div className={cn('flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px]', t.muted)}>
                      {(campaign.template_params || []).map((p, i) => (
                        <span key={i} className="inline-flex items-center gap-1.5">
                          <TechTag isDark={isDark}>{`{{${i + 1}}}`}</TechTag>
                          = {p === '{{name}}' ? 'lead name' : p === '{{phone}}' ? 'lead phone' : `“${p}”`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className={cn('p-3.5 rounded-2xl rounded-tl-md border whitespace-pre-wrap text-sm leading-relaxed', t.soft, t.border, campaign.message_template ? t.text : t.hint)}>
                    {campaign.message_template || 'No message set'}
                  </div>
                  <p className={cn('m-0 text-[12.5px] font-semibold flex items-start gap-1.5', warn)}>
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" /> Free text is only delivered to people who messaged you in the last 24 hours.
                  </p>
                </div>
              )}
            </Card>

            {/* Add leads: file upload or typed in */}
            <Card isDark={isDark}>
              <CardHeader isDark={isDark} title="Add leads"
                help={editable
                  ? `${campaign.total_leads.toLocaleString()} lead${campaign.total_leads === 1 ? '' : 's'} in this campaign. Upload a file or type numbers in.`
                  : 'Leads can only be added while the campaign is Draft or Ready.'} />
              {editable ? (
                <div className="flex flex-col gap-4">
                  <Segmented<'file' | 'manual'> isDark={isDark} ariaLabel="How to add leads" value={leadInput} onChange={setLeadInput}
                    options={[
                      { value: 'file', label: <><Upload size={13} /> Upload a file</> },
                      { value: 'manual', label: <><PencilLine size={13} /> Type them in</> },
                    ]} />

                  {leadInput === 'file' ? (
                    <>
                      <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls,.txt" onChange={handleFileUpload} className="hidden" />
                      <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading}
                        className={cn('w-full py-8 px-4 border-2 border-dashed rounded-2xl flex flex-col items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait',
                          isDark ? 'border-neutral-700 hover:border-neutral-500 hover:bg-neutral-800/40' : 'border-[#D4D4D4] hover:border-[#0A0A0A] hover:bg-[#FAFAFA]')}>
                        <span className={cn('w-11 h-11 rounded-xl flex items-center justify-center', t.subtle, t.text)}>
                          <Upload size={20} className={uploading ? 'animate-bounce' : ''} />
                        </span>
                        <span className={cn('text-sm font-bold', t.text)}>{uploading ? 'Processing…' : 'Click to upload CSV, XLSX or TXT'}</span>
                        <span className={cn('text-xs', t.hint)}>Max 10MB · needs a phone column (name optional)</span>
                      </button>
                      {uploadResult && (
                        <div className={cn('flex flex-col gap-3 p-3.5 rounded-xl border', t.border, t.soft)}>
                          <p className={cn('m-0 text-[13px] font-bold', t.text)}>Upload summary</p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12.5px]">
                            <span className={t.muted}>Uploaded <b className={t.text}>{uploadResult.summary.total_uploaded}</b></span>
                            <span className={good}>Valid <b>{uploadResult.summary.valid}</b></span>
                            <span className={bad}>Invalid <b>{uploadResult.summary.invalid}</b></span>
                            <span className={warn}>Duplicates <b>{uploadResult.summary.duplicates}</b></span>
                          </div>
                          {uploadResult.summary.detected_name_column && (
                            <Hint isDark={isDark}>
                              Columns used: name → “{uploadResult.summary.detected_name_column}”, phone → “{uploadResult.summary.detected_phone_column}”
                            </Hint>
                          )}
                          {(uploadResult.invalid_count > 0 || uploadResult.duplicate_count > 0) && (
                            <div className="flex flex-wrap gap-2">
                              {uploadResult.invalid_count > 0 && (
                                <Button isDark={isDark} variant="secondary" className="min-h-[34px] text-[12.5px] px-3"
                                  onClick={() => clientId && campaignId && downloadInvalidLeads(clientId, campaignId)}>
                                  <Download size={13} /> Invalid rows (CSV)
                                </Button>
                              )}
                              {uploadResult.duplicate_count > 0 && (
                                <Button isDark={isDark} variant="secondary" className="min-h-[34px] text-[12.5px] px-3"
                                  onClick={() => clientId && campaignId && downloadDuplicateLeads(clientId, campaignId)}>
                                  <Download size={13} /> Duplicates (CSV)
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <ManualLeadsEditor isDark={isDark} rows={manualRows} onChange={setManualRows} max={MANUAL_LEADS_MAX} disabled={manualSaving} />
                      <div>
                        <Button isDark={isDark} variant="primary" disabled={manualSaving || manualCount === 0} onClick={handleAddManualLeads}>
                          {manualSaving ? 'Adding…' : manualCount > 0 ? `Add ${manualCount} lead${manualCount === 1 ? '' : 's'}` : 'Add leads'}
                        </Button>
                      </div>
                      {manualResult && <ManualLeadsResultView isDark={isDark} result={manualResult} />}
                    </>
                  )}
                </div>
              ) : null}
            </Card>

            {/* Configuration */}
            <Card isDark={isDark} className="lg:col-span-2">
              <CardHeader isDark={isDark} title="Sending configuration" />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {([
                  ['Batch size', String(campaign.batch_size)],
                  ['Message delay', `${campaign.message_delay_seconds}s`],
                  ['Batch delay', `${campaign.batch_delay_seconds}s`],
                  ['Lead file', campaign.original_filename || 'None'],
                ] as const).map(([label, value]) => (
                  <div key={label} className="flex flex-col gap-1 min-w-0">
                    <SmallLabel isDark={isDark}>{label}</SmallLabel>
                    <span className={cn('text-sm font-bold truncate', t.text)} title={value}>{value}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {activeTab === 'leads' && (
          <div className="flex flex-col gap-4">
            <Card isDark={isDark} className="p-4 gap-3 sm:flex-row sm:items-center">
              <SearchField isDark={isDark} className="flex-1" label="Search leads" placeholder="Search by name or phone"
                value={leadSearch} onChange={setLeadSearch} />
              <Select isDark={isDark} aria-label="Filter by status" className="w-full sm:w-48"
                value={leadStatusFilter} onChange={(e) => setLeadStatusFilter(e.target.value)}>
                <option value="">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="SENT">Sent</option>
                <option value="DELIVERED">Delivered</option>
                <option value="READ">Read</option>
                <option value="REPLIED">Replied</option>
                <option value="FAILED">Failed</option>
                <option value="SKIPPED">Opted out</option>
              </Select>
              {selectedLeads.size > 0 && (
                <Button isDark={isDark} variant="secondary" className={cn('min-h-[40px]', bad)} onClick={handleBulkDelete}>
                  <Trash2 size={15} /> Delete {selectedLeads.size} selected
                </Button>
              )}
            </Card>

            <TableCard isDark={isDark}
              footer={(leads.length > 0 || leadsCursor || leadsError) ? (
                <>
                  <span>
                    {leadsFiltered
                      ? `Showing ${leads.length} matching lead${leads.length === 1 ? '' : 's'}`
                      : `Showing ${leads.length} of ${campaign.total_leads.toLocaleString()} leads`}
                    {leadsError && leads.length > 0 && <span className={cn('ml-2', bad)}>{leadsError}</span>}
                  </span>
                  {(leadsCursor || leadsError) && (
                    <Button isDark={isDark} variant="secondary" className="min-h-[36px] text-[13px]" disabled={leadsLoading}
                      onClick={() => loadLeads(leadsError && !leadsCursor ? 'reset' : 'more')}>
                      {leadsLoading ? 'Loading…' : leadsError ? 'Try again' : 'Load more'}
                    </Button>
                  )}
                </>
              ) : undefined}>
              <Table>
                <thead>
                  <tr>
                    <Th isDark={isDark} className="w-10">
                      <input type="checkbox" aria-label="Select all loaded leads" className={checkboxClass}
                        checked={selectedLeads.size === leads.length && leads.length > 0}
                        onChange={(e) => setSelectedLeads(e.target.checked ? new Set(leads.map((l) => l.lead_id)) : new Set())} />
                    </Th>
                    <Th isDark={isDark}>Name</Th>
                    <Th isDark={isDark}>Phone</Th>
                    <Th isDark={isDark}>Status</Th>
                    <Th isDark={isDark}>Updated</Th>
                    <Th isDark={isDark} className="text-right">Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {leads.length === 0 ? (
                    <tr>
                      <Td isDark={isDark} colSpan={6} className={cn('py-14 text-center', leadsError ? bad : t.muted)}>
                        {leadsLoading ? 'Loading leads…'
                          : leadsError ? leadsError
                          : leadsFiltered ? (leadsCursor ? 'No matching leads found yet. Load more to keep searching.' : 'No leads match your search.')
                          : editable ? 'No leads yet. Add them from the Overview tab.' : 'This campaign has no leads.'}
                      </Td>
                    </tr>
                  ) : leads.map((lead) => {
                    const isEditing = editingLead === lead.lead_id;
                    const lastTime = lead.replied_at || lead.read_at || lead.delivered_at || lead.sent_at;
                    return (
                      <tr key={lead.lead_id} className={trClass(isDark)}>
                        <Td isDark={isDark}>
                          <input type="checkbox" aria-label={`Select ${lead.name || lead.phone}`} className={checkboxClass}
                            checked={selectedLeads.has(lead.lead_id)}
                            onChange={(e) => {
                              const next = new Set(selectedLeads);
                              if (e.target.checked) next.add(lead.lead_id); else next.delete(lead.lead_id);
                              setSelectedLeads(next);
                            }} />
                        </Td>
                        <Td isDark={isDark}>
                          {isEditing
                            ? <Input isDark={isDark} aria-label="Lead name" className="h-9 min-w-[140px]" value={editName} onChange={(e) => setEditName(e.target.value)} />
                            : <span className="font-semibold">{lead.name || <span className={t.hint}>—</span>}</span>}
                        </Td>
                        <Td isDark={isDark}>
                          {isEditing
                            ? <Input isDark={isDark} aria-label="Lead phone" className="h-9 min-w-[150px] font-techmono" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
                            : <span className={cn('font-techmono text-[13px]', t.muted)}>{lead.phone}</span>}
                        </Td>
                        <Td isDark={isDark}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusPill isDark={isDark} tone={LEAD_STATUS_TONE[lead.message_status] || 'grey'}>
                              {LEAD_STATUS_LABEL[lead.message_status] || lead.message_status}
                            </StatusPill>
                            {lead.replied_at && (lead.conversation_id ? (
                              <Link to={`/admin/clients/${clientId}/outbound/conversations/${lead.conversation_id}`} className="no-underline hover:opacity-80">
                                <StatusPill isDark={isDark} tone="purple"><MessageSquare size={11} /> Replied · view chat</StatusPill>
                              </Link>
                            ) : (
                              <StatusPill isDark={isDark} tone="purple"><MessageSquare size={11} /> Replied</StatusPill>
                            ))}
                          </div>
                          {lead.error_reason && <p className={cn('m-0 mt-1 text-[11.5px] max-w-[320px]', bad)}>{lead.error_reason}</p>}
                        </Td>
                        <Td isDark={isDark} className={cn('text-xs whitespace-nowrap', t.muted)}>{lastTime ? formatDateTime(lastTime) : '—'}</Td>
                        <Td isDark={isDark}>
                          <div className="flex items-center justify-end gap-1.5">
                            {isEditing ? (
                              <>
                                <IconButton isDark={isDark} size={32} label="Save lead" onClick={() => handleSaveLeadEdit(lead.lead_id)}><CheckCircle2 size={15} /></IconButton>
                                <IconButton isDark={isDark} size={32} label="Cancel edit" onClick={() => setEditingLead(null)}><X size={15} /></IconButton>
                              </>
                            ) : editable && (
                              <>
                                <IconButton isDark={isDark} size={32} label="Edit lead"
                                  onClick={() => { setEditingLead(lead.lead_id); setEditName(lead.name || ''); setEditPhone(lead.phone); }}>
                                  <Edit3 size={14} />
                                </IconButton>
                                <IconButton isDark={isDark} size={32} label="Delete lead" className={bad} onClick={() => handleDeleteLead(lead.lead_id)}>
                                  <Trash2 size={14} />
                                </IconButton>
                              </>
                            )}
                          </div>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableCard>
          </div>
        )}

        {activeTab === 'history' && (
          <Card isDark={isDark}>
            <CardHeader isDark={isDark} title={<span className="flex items-center gap-2"><History size={17} /> Audit history</span>}
              help="Every change made to this campaign and who made it." />
            {!historyLoaded && history.length === 0 ? (
              <p className={cn('m-0 text-sm', t.muted)}>Loading audit history…</p>
            ) : historyError ? (
              <p className={cn('m-0 text-sm font-semibold', bad)}>{historyError}</p>
            ) : history.length === 0 ? (
              <p className={cn('m-0 text-sm', t.muted)}>No audit entries yet.</p>
            ) : (
              <ol className="relative m-0 p-0 list-none flex flex-col gap-4">
                <span aria-hidden="true" className={cn('absolute left-4 top-2 bottom-2 w-px', isDark ? 'bg-neutral-800' : 'bg-[#E5E5E5]')} />
                {history.map((entry) => {
                  const { icon, cls } = historyIcon(entry.action);
                  return (
                    <li key={entry.log_id} className="relative flex gap-4">
                      <span className={cn('flex-none w-8 h-8 rounded-full flex items-center justify-center z-10', cls)}>{icon}</span>
                      <div className="flex-1 min-w-0 pt-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className={cn('text-sm font-bold', t.text)}>{entry.action.replace(/_/g, ' ')}</span>
                          <span className={cn('text-xs', t.hint)}>{formatDateTime(entry.created_at)}</span>
                        </div>
                        <p className={cn('m-0 mt-0.5 text-[13px]', t.muted)}>{entry.description}</p>
                        {entry.user_name && <p className={cn('m-0 text-xs', t.hint)}>by {entry.user_name}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        )}
      </PageContainer>
    </AdminLayout>
  );
};
