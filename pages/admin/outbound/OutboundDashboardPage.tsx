import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Plus, Megaphone, Users, Send, TrendingUp,
  Play, Pause, Eye, Archive, Trash2, RefreshCw, CheckCheck
} from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { OutboundTabs } from '../../../components/admin/outbound/OutboundTabs';
import { StatsCard } from '../../../components/admin/StatsCard';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  Campaign, CampaignStatus, OutboundDashboardStats,
} from '../../../types/outbound';
import {
  getOutboundDashboard, listCampaigns,
  startCampaign, pauseCampaign, resumeCampaign, archiveCampaign, deleteCampaign,
} from '../../../services/outboundService';
import {
  PageContainer, PageHeader, Mark, Card, Button, SearchField, Select, IconButton,
  TableCard, Table, Th, Td, trClass, StatusPill, EmptyState, tone, PillTone,
} from '../../../components/admin/ui/kit';
import { cn } from '../../../utils/cn';

/** Campaign status → pill tone (colour only carries status meaning). */
const CAMPAIGN_STATUS_TONE: Record<CampaignStatus, PillTone> = {
  DRAFT: 'grey',
  READY: 'amber',
  RUNNING: 'green',
  PAUSED: 'orange',
  COMPLETED: 'on',
  FAILED: 'red',
  ARCHIVED: 'out',
};

/** Success / error banner in the kit palette. */
const Notice: React.FC<{ isDark: boolean; kind: 'success' | 'error'; children: React.ReactNode }> = ({ isDark, kind, children }) => (
  <div role={kind === 'error' ? 'alert' : 'status'} className={cn('px-4 py-3 rounded-xl border text-sm font-semibold',
    kind === 'success'
      ? (isDark ? 'bg-green-500/10 text-green-300 border-green-500/30' : 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]')
      : (isDark ? 'bg-red-500/10 text-red-300 border-red-500/30' : 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]'))}>
    {children}
  </div>
);

export const OutboundDashboardPage: React.FC = () => {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const { isDark } = useAdminTheme();
  const { user } = useAdminAuth();
  const t = tone(isDark);

  const [stats, setStats] = useState<OutboundDashboardStats | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchData = useCallback(async () => {
    if (!clientId) return;
    setLoading(true);
    try {
      const [dashStats, campaignList] = await Promise.all([
        getOutboundDashboard(clientId),
        listCampaigns(clientId, statusFilter || undefined),
      ]);
      setStats(dashStats);
      setCampaigns(campaignList);
    } catch (e) {
      console.error('Failed to fetch outbound data:', e);
    }
    setLoading(false);
  }, [clientId, statusFilter]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Auto-refresh for running campaigns
  useEffect(() => {
    const hasRunning = campaigns.some(c => c.status === 'RUNNING');
    if (!hasRunning) return;
    const interval = setInterval(fetchData, 10000);
    return () => clearInterval(interval);
  }, [campaigns, fetchData]);

  const handleAction = async (campaignId: string, action: string) => {
    if (!clientId) return;
    setActionLoading(campaignId);
    setError('');
    try {
      switch (action) {
        case 'start':
          await startCampaign(clientId, campaignId);
          setSuccess('Campaign started!');
          break;
        case 'pause':
          await pauseCampaign(clientId, campaignId);
          setSuccess('Campaign paused.');
          break;
        case 'resume':
          await resumeCampaign(clientId, campaignId);
          setSuccess('Campaign resumed!');
          break;
        case 'archive':
          await archiveCampaign(clientId, campaignId);
          setSuccess('Campaign archived.');
          break;
        case 'delete':
          if (confirm('Are you sure you want to delete this campaign?')) {
            await deleteCampaign(clientId, campaignId);
            setSuccess('Campaign deleted.');
          }
          break;
      }
      await fetchData();
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Action failed');
    }
    setActionLoading(null);
    setTimeout(() => { setSuccess(''); setError(''); }, 4000);
  };

  const filteredCampaigns = campaigns.filter(c => {
    if (searchTerm) {
      return c.name.toLowerCase().includes(searchTerm.toLowerCase());
    }
    return true;
  });

  const statCards = stats ? [
    { label: 'Campaigns', value: stats.total_campaigns, sub: `${stats.running_campaigns} running`, icon: Megaphone },
    { label: 'Total Leads', value: stats.total_leads.toLocaleString(), sub: `${stats.skipped_opted_out} opted out`, icon: Users },
    { label: 'Messages Sent', value: stats.messages_sent.toLocaleString(), sub: `${stats.messages_failed} failed`, icon: Send },
    { label: 'Delivered', value: `${stats.delivery_rate}%`, sub: `${stats.messages_delivered.toLocaleString()} messages`, icon: CheckCheck },
    { label: 'Read', value: `${stats.read_rate}%`, sub: `${stats.messages_read.toLocaleString()} of delivered`, icon: Eye },
    { label: 'Replied', value: `${stats.response_rate}%`, sub: `${stats.replies.toLocaleString()} leads replied`, icon: TrendingUp },
  ] : [];

  const rowIconClass = cn('border-transparent bg-transparent', isDark ? 'hover:bg-neutral-800' : 'hover:bg-[#F2F2F2]');

  return (
    <AdminLayout>
      <PageContainer>
        <div>
          <Button
            isDark={isDark}
            variant="ghost"
            className="min-h-[36px] -ml-2.5"
            onClick={() => {
              if (user?.role === 'client_admin') {
                navigate(`/${clientId}/dashboard`);
              } else {
                navigate(`/admin/clients/${clientId}`);
              }
            }}
          >
            <ArrowLeft size={16} /> Back
          </Button>
        </div>

        <PageHeader
          isDark={isDark}
          eyebrow="Outbound · WhatsApp"
          eyebrowIcon={<Megaphone size={13} aria-hidden="true" />}
          badge={<StatusPill isDark={isDark} tone="out">{campaigns.length} campaign{campaigns.length === 1 ? '' : 's'}</StatusPill>}
          title={<>Outbound <Mark isDark={isDark}>campaigns</Mark></>}
          description="Create and manage outbound messaging campaigns"
          actions={(
            <>
              <IconButton isDark={isDark} label="Refresh" onClick={fetchData} disabled={loading} size={44}>
                <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
              </IconButton>
              <Button isDark={isDark} variant="primary" onClick={() => navigate(`/admin/clients/${clientId}/outbound/campaigns/new`)}>
                <Plus size={18} /> New Campaign
              </Button>
            </>
          )}
        />

        <OutboundTabs />

        {success && <Notice isDark={isDark} kind="success">{success}</Notice>}
        {error && <Notice isDark={isDark} kind="error">{error}</Notice>}

        {/* Stats Grid */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {statCards.map((card) => (
              <StatsCard key={card.label} title={card.label} value={card.value} icon={card.icon} description={card.sub} />
            ))}
          </div>
        )}

        {/* Filters */}
        <Card isDark={isDark} className="p-3.5">
          <div className="flex flex-col sm:flex-row gap-3">
            <SearchField
              isDark={isDark}
              label="Search campaigns"
              placeholder="Search campaigns..."
              value={searchTerm}
              onChange={setSearchTerm}
              className="flex-1"
            />
            <Select
              isDark={isDark}
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="sm:w-48 h-10"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="READY">Ready</option>
              <option value="RUNNING">Running</option>
              <option value="PAUSED">Paused</option>
              <option value="COMPLETED">Completed</option>
              <option value="FAILED">Failed</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
          </div>
        </Card>

        {/* Campaign Table */}
        {!loading && filteredCampaigns.length === 0 ? (
          <EmptyState
            isDark={isDark}
            icon={<Megaphone size={20} aria-hidden="true" />}
            title="No campaigns yet"
            description="Create your first outbound campaign to get started"
            action={(
              <Button isDark={isDark} variant="primary" onClick={() => navigate(`/admin/clients/${clientId}/outbound/campaigns/new`)}>
                <Plus size={18} /> New Campaign
              </Button>
            )}
          />
        ) : (
          <TableCard isDark={isDark}>
            <Table>
              <thead>
                <tr>
                  {['Campaign Name', 'Status', 'Leads', 'Sent', 'Delivered', 'Replied', 'Failed', 'Created', 'Actions'].map(h => (
                    <Th key={h} isDark={isDark}>{h}</Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className={trClass(isDark)}>
                      {Array.from({ length: 9 }).map((_, j) => (
                        <Td key={j} isDark={isDark}>
                          <div className={cn('h-4 rounded animate-pulse', t.subtle)} style={{ width: `${50 + ((i * 9 + j) * 37) % 50}%` }} />
                        </Td>
                      ))}
                    </tr>
                  ))
                ) : (
                  filteredCampaigns.map(c => (
                    <tr
                      key={c.campaign_id}
                      className={trClass(isDark, true)}
                      onClick={() => navigate(`/admin/clients/${clientId}/outbound/campaigns/${c.campaign_id}`)}
                    >
                      <Td isDark={isDark}>
                        <div className="font-bold text-sm">{c.name}</div>
                        {c.created_by && <div className={cn('text-xs mt-0.5', t.hint)}>by {c.created_by}</div>}
                      </Td>
                      <Td isDark={isDark}>
                        <StatusPill isDark={isDark} tone={CAMPAIGN_STATUS_TONE[c.status] ?? 'grey'} className="h-6 text-[11.5px]">
                          {c.status === 'RUNNING' && <span className="w-[7px] h-[7px] rounded-full bg-current animate-pulse" aria-hidden="true" />}
                          {c.status}
                        </StatusPill>
                      </Td>
                      <Td isDark={isDark} className="text-sm font-semibold">{c.total_leads.toLocaleString()}</Td>
                      <Td isDark={isDark} className="text-sm font-semibold">{c.sent_count.toLocaleString()}</Td>
                      <Td isDark={isDark} className="text-sm font-semibold">
                        {(c.delivered_count || 0).toLocaleString()}
                        {c.sent_count > 0 && <span className={cn('ml-1 text-xs font-medium', t.hint)}>({Math.round((c.delivered_count || 0) / c.sent_count * 100)}%)</span>}
                      </Td>
                      <Td isDark={isDark} className="text-sm font-semibold">{(c.response_count || 0).toLocaleString()}</Td>
                      <Td isDark={isDark} className={cn('text-sm font-semibold', c.failed_count > 0 && (isDark ? 'text-red-300' : 'text-[#B91C1C]'))}>{c.failed_count}</Td>
                      <Td isDark={isDark} className={cn('text-sm whitespace-nowrap', t.muted)}>
                        {new Date(c.created_at).toLocaleDateString()}
                      </Td>
                      <Td isDark={isDark} onClick={e => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          <IconButton isDark={isDark} label="View" size={32} className={rowIconClass}
                            onClick={() => navigate(`/admin/clients/${clientId}/outbound/campaigns/${c.campaign_id}`)}>
                            <Eye size={15} />
                          </IconButton>
                          {(c.status === 'READY' || c.status === 'DRAFT') && c.total_leads > 0 && (
                            <IconButton isDark={isDark} label="Start" size={32} className={rowIconClass}
                              onClick={() => handleAction(c.campaign_id, 'start')} disabled={actionLoading === c.campaign_id}>
                              <Play size={15} />
                            </IconButton>
                          )}
                          {c.status === 'RUNNING' && (
                            <IconButton isDark={isDark} label="Pause" size={32} className={rowIconClass}
                              onClick={() => handleAction(c.campaign_id, 'pause')} disabled={actionLoading === c.campaign_id}>
                              <Pause size={15} />
                            </IconButton>
                          )}
                          {c.status === 'PAUSED' && (
                            <IconButton isDark={isDark} label="Resume" size={32} className={rowIconClass}
                              onClick={() => handleAction(c.campaign_id, 'resume')} disabled={actionLoading === c.campaign_id}>
                              <Play size={15} />
                            </IconButton>
                          )}
                          {['DRAFT', 'READY', 'COMPLETED', 'FAILED', 'PAUSED'].includes(c.status) && (
                            <IconButton isDark={isDark} label="Archive" size={32} className={rowIconClass}
                              onClick={() => handleAction(c.campaign_id, 'archive')} disabled={actionLoading === c.campaign_id}>
                              <Archive size={15} />
                            </IconButton>
                          )}
                          {(c.status === 'DRAFT' || c.status === 'ARCHIVED') && (
                            <IconButton isDark={isDark} label="Delete" size={32}
                              className={cn(rowIconClass, isDark ? 'text-red-300' : 'text-[#B91C1C]')}
                              onClick={() => handleAction(c.campaign_id, 'delete')} disabled={actionLoading === c.campaign_id}>
                              <Trash2 size={15} />
                            </IconButton>
                          )}
                        </div>
                      </Td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </TableCard>
        )}
      </PageContainer>
    </AdminLayout>
  );
};
