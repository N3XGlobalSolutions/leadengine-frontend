import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, MessageSquare, RefreshCw, ChevronRight, Coins, Hand, Bot } from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { OutboundTabs } from '../../../components/admin/outbound/OutboundTabs';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import { listConversations, getPricing, OutboundConversation } from '../../../services/outboundAIService';
import {
  formatINR, formatTokens, timeAgo, leadStatusLabel, scoreColor, LEAD_STATUS_META,
} from '../../../utils/outboundFormat';
import {
  PageContainer, PageHeader, Mark, Card, SearchField, Select, FilterChip, StatusPill, EmptyState, IconButton,
  InitialTile, SmallLabel, Mono, tone, PillTone,
} from '../../../components/admin/ui/kit';
import { cn } from '../../../utils/cn';

type SortKey = 'recent' | 'score' | 'cost';

/** Outbound lead status → kit pill tone. */
const outboundLeadTone = (status?: string): PillTone =>
  ({ QUALIFIED: 'green', NOT_QUALIFIED: 'grey', OPTED_OUT: 'red', IN_PROGRESS: 'out' } as Record<string, PillTone>)[status || 'IN_PROGRESS'] ?? 'out';

export const ConversationsPage: React.FC = () => {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const { isDark } = useAdminTheme();
  const { user } = useAdminAuth();
  const t = tone(isDark);

  const [conversations, setConversations] = useState<OutboundConversation[]>([]);
  const [rate, setRate] = useState(0);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('recent');

  const fetchConversations = useCallback(async () => {
    if (!clientId) return;
    setLoading(true);
    try {
      const [data, pricing] = await Promise.all([listConversations(clientId), getPricing(clientId).catch(() => null)]);
      setConversations(data);
      setRate(pricing?.usd_inr_rate || 0);
    } catch (e) {
      console.error('Failed to load conversations:', e);
    }
    setLoading(false);
  }, [clientId]);

  useEffect(() => { fetchConversations(); }, [fetchConversations]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: conversations.length };
    conversations.forEach((x) => { c[x.lead_status] = (c[x.lead_status] || 0) + 1; });
    return c;
  }, [conversations]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return conversations
      .filter((c) => !statusFilter || c.lead_status === statusFilter)
      .filter((c) => !q
        || (c.lead_name || '').toLowerCase().includes(q)
        || (c.lead_phone || '').includes(q)
        || (c.last_customer_message || '').toLowerCase().includes(q))
      .sort((a, b) => {
        if (sortKey === 'score') return (b.lead_score ?? -1) - (a.lead_score ?? -1);
        if (sortKey === 'cost') return b.cost_usd - a.cost_usd;
        return b.last_message_at.localeCompare(a.last_message_at);
      });
  }, [conversations, statusFilter, searchTerm, sortKey]);

  const chip = (key: string, label: string) => (
    <FilterChip key={key} isDark={isDark} selected={(statusFilter || 'ALL') === key}
      onClick={() => setStatusFilter(key === 'ALL' ? '' : key)} count={counts[key] || 0}>
      {label}
    </FilterChip>
  );

  return (
    <AdminLayout>
      <PageContainer>
        <PageHeader
          isDark={isDark}
          eyebrow="Outbound · WhatsApp"
          badge={<StatusPill isDark={isDark} tone="out">{conversations.length} total</StatusPill>}
          title={<><Mark isDark={isDark}>Conversations</Mark></>}
          description="Leads who replied to a campaign, with the AI's qualification and cost."
          actions={
            <>
              <IconButton isDark={isDark} label="Back"
                onClick={() => navigate(user?.role === 'client_admin' ? `/${clientId}/dashboard` : `/admin/clients/${clientId}`)}>
                <ArrowLeft size={18} />
              </IconButton>
              <IconButton isDark={isDark} label="Refresh" onClick={fetchConversations} disabled={loading}>
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </IconButton>
            </>
          }
        />

        <OutboundTabs />

        <Card isDark={isDark} className="p-3.5 gap-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <SearchField isDark={isDark} className="flex-1" label="Search conversations"
              placeholder="Search by name, phone or message..." value={searchTerm} onChange={setSearchTerm} />
            <Select isDark={isDark} aria-label="Sort conversations" value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)} className="sm:w-52 h-10">
              <option value="recent">Most recent</option>
              <option value="score">Highest score</option>
              <option value="cost">Highest AI cost</option>
            </Select>
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by lead status">
            {chip('ALL', 'All')}
            {Object.entries(LEAD_STATUS_META).map(([key, meta]) => chip(key, meta.label))}
          </div>
        </Card>

        {loading && conversations.length === 0 ? (
          <div className="flex flex-col gap-3 animate-pulse">
            {[1, 2, 3].map((i) => <div key={i} className={cn('h-24 rounded-2xl', t.subtle)} />)}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            isDark={isDark}
            icon={<MessageSquare size={20} />}
            title={conversations.length ? 'No matching conversations' : 'No conversations yet'}
            description="Conversations appear here when a lead replies to a campaign message."
          />
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((c) => (
              <button
                type="button"
                key={c.conversation_id}
                onClick={() => navigate(`/admin/clients/${clientId}/outbound/conversations/${c.conversation_id}`)}
                className={cn('group w-full text-left rounded-2xl border p-4 flex flex-col md:flex-row md:items-center gap-4 cursor-pointer transition-colors focus:outline-none focus-visible:ring-[3px]',
                  t.card,
                  isDark ? 'hover:border-neutral-600 hover:bg-neutral-800/40 focus-visible:ring-white/20' : 'hover:border-[#D4D4D4] hover:bg-[#FAFAFA] focus-visible:ring-black/15')}
              >
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <InitialTile isDark={isDark} name={c.lead_name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn('font-extrabold', t.text)}>{c.lead_name || 'Unknown lead'}</span>
                      <Mono isDark={isDark}>{c.lead_phone}</Mono>
                      <StatusPill isDark={isDark} tone={outboundLeadTone(c.lead_status)} className="h-6 text-[11px]">
                        {leadStatusLabel(c.lead_status)}
                      </StatusPill>
                      {c.handoff_requested && (
                        <StatusPill isDark={isDark} tone="orange" className="h-6 text-[11px]">
                          <Hand size={11} /> Needs follow-up
                        </StatusPill>
                      )}
                    </div>
                    <p className={cn('m-0 text-sm mt-1 truncate', t.muted)}>
                      {c.last_customer_message ? `“${c.last_customer_message}”` : 'No customer message yet'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-5 md:gap-6 text-xs shrink-0">
                  <div className="w-24">
                    <SmallLabel isDark={isDark} className="block mb-1 text-[10.5px]">Score</SmallLabel>
                    {c.lead_score === null ? <span className={t.muted}>—</span> : (
                      <div className="flex items-center gap-1.5">
                        <div className={cn('flex-1 h-1.5 rounded-full overflow-hidden', t.subtle)}>
                          <div className={cn('h-full', scoreColor(c.lead_score))} style={{ width: `${c.lead_score}%` }} />
                        </div>
                        <span className={cn('font-techmono font-bold', t.text)}>{c.lead_score}</span>
                      </div>
                    )}
                  </div>
                  <div>
                    <SmallLabel isDark={isDark} className="block mb-1 text-[10.5px]">Replies</SmallLabel>
                    <span className={cn('flex items-center gap-1 font-semibold', t.text)}><Bot size={12} /> {c.response_count}</span>
                  </div>
                  <div>
                    <SmallLabel isDark={isDark} className="block mb-1 text-[10.5px]">AI cost</SmallLabel>
                    <span className={cn('flex items-center gap-1 font-techmono font-bold', t.text)}>
                      {rate ? formatINR(c.cost_usd * rate) : '—'}
                    </span>
                    <span className={cn('flex items-center gap-1 text-[10.5px]', t.hint)}><Coins size={10} /> {formatTokens(c.tokens_input + c.tokens_output + c.tokens_cache_read)}</span>
                  </div>
                  <div className="text-right hidden sm:block">
                    <SmallLabel isDark={isDark} className="block mb-1 text-[10.5px]">Last active</SmallLabel>
                    <span className={cn('font-semibold', t.text)}>{timeAgo(c.last_message_at)}</span>
                  </div>
                  <ChevronRight className={cn('transition-transform group-hover:translate-x-0.5', t.hint)} size={18} />
                </div>
              </button>
            ))}
          </div>
        )}
      </PageContainer>
    </AdminLayout>
  );
};
