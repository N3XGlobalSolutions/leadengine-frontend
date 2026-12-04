import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, RefreshCw, IndianRupee, Coins, Database, MessageSquare, Clock, Zap,
  Target, ShieldAlert, Info, ArrowUpDown, Megaphone, BookOpen,
} from 'lucide-react';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { OutboundTabs } from '../../../components/admin/outbound/OutboundTabs';
import { StatsCard } from '../../../components/admin/StatsCard';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import { getAnalytics, OutboundConversationAnalytics, AnalyticsConversationRow } from '../../../services/outboundAIService';
import {
  formatINR, formatUSD, formatTokens, formatPercent, timeAgo, leadStatusLabel,
  scoreColor, toolLabel, OBJECTION_LABELS,
} from '../../../utils/outboundFormat';
import {
  PageContainer, PageHeader, Mark, Card, StatusPill, IconButton, Select, SearchField, SmallLabel, Mono,
  TableCard, Table, Th, Td, trClass, tone, PillTone,
} from '../../../components/admin/ui/kit';
import { cn } from '../../../utils/cn';

type SortKey = 'cost_inr' | 'tokens' | 'last_message_at' | 'lead_score' | 'ai_replies';

/** Outbound lead status → kit pill tone. */
const outboundLeadTone = (status?: string): PillTone =>
  ({ QUALIFIED: 'green', NOT_QUALIFIED: 'grey', OPTED_OUT: 'red', IN_PROGRESS: 'out' } as Record<string, PillTone>)[status || 'IN_PROGRESS'] ?? 'out';

/** Card heading row: optional icon tile + 16px/800 title, optional right-side text, divider below. */
const SectionTitle: React.FC<{ isDark: boolean; icon?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }> = ({ isDark, icon, right, children }) => (
  <div className={cn('flex flex-wrap items-center justify-between gap-3 border-b pb-3', tone(isDark).border)}>
    <h2 className={cn('m-0 flex items-center gap-2.5 text-base font-extrabold tracking-[-0.02em]', tone(isDark).text)}>
      {icon && (
        <span className={cn('w-8 h-8 flex-none rounded-[10px] border flex items-center justify-center',
          isDark ? 'border-neutral-700 text-white' : 'border-[#E5E5E5] text-[#0A0A0A]')}>{icon}</span>
      )}
      {children}
    </h2>
    {right}
  </div>
);

interface ChartTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ dataKey?: string | number; name?: string | number; value?: number | string; color?: string }>;
  label?: string | number;
  isDark: boolean;
}

/** Neutral tooltip card matching the inbound charts. */
const ChartTooltip = ({ active, payload, label, isDark }: ChartTooltipProps) => {
  if (!active || !payload?.length) return null;
  return (
    <div className={cn('px-3.5 py-2.5 rounded-xl border font-jakarta min-w-[180px] shadow-[0_8px_24px_rgba(0,0,0,.08)]',
      isDark ? 'bg-neutral-900 border-neutral-800 text-white' : 'bg-white border-[#E5E5E5] text-[#0A0A0A]')}>
      <p className={cn('m-0 mb-1.5 text-[11.5px] font-bold tracking-[0.08em] uppercase', tone(isDark).hint)}>{label}</p>
      {payload.map((entry) => (
        <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4 text-[13px] leading-6">
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: entry.color }} />
            <span className={tone(isDark).muted}>{entry.name}</span>
          </span>
          <span className="font-extrabold">
            {entry.name === 'Cost (₹)' ? formatINR(Number(entry.value ?? 0)) : formatTokens(Number(entry.value ?? 0))}
          </span>
        </div>
      ))}
    </div>
  );
};

export const OutboundAnalyticsPage: React.FC = () => {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const { isDark } = useAdminTheme();
  const { user } = useAdminAuth();
  const tn = tone(isDark);

  const [analytics, setAnalytics] = useState<OutboundConversationAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [days, setDays] = useState(30);
  const [sortKey, setSortKey] = useState<SortKey>('cost_inr');
  const [search, setSearch] = useState('');

  const fetchAnalytics = useCallback(async () => {
    if (!clientId) return;
    setLoading(true);
    setError('');
    try {
      setAnalytics(await getAnalytics(clientId, days));
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Failed to load analytics');
    }
    setLoading(false);
  }, [clientId, days]);

  useEffect(() => { fetchAnalytics(); }, [fetchAnalytics]);

  const divider = isDark ? 'border-neutral-800' : 'border-[#EEEEEE]';

  // Neutral chart palette (matches the inbound graphs); green only for money.
  const chart = {
    grid: isDark ? '#262626' : '#EEEEEE',
    tick: isDark ? '#737373' : '#6B6B6B',
    input: isDark ? '#FFFFFF' : '#0A0A0A',
    output: isDark ? '#A3A3A3' : '#737373',
    cached: isDark ? '#525252' : '#D4D4D4',
    cost: '#16A34A',
  };

  const rows = useMemo(() => {
    if (!analytics) return [];
    const q = search.trim().toLowerCase();
    const tokens = (r: AnalyticsConversationRow) => r.tokens_input + r.tokens_output + r.tokens_cache_read;
    return analytics.conversations
      .filter((r) => !q || r.lead_name.toLowerCase().includes(q) || r.lead_phone.includes(q) || r.campaign_name.toLowerCase().includes(q))
      .sort((a, b) => {
        switch (sortKey) {
          case 'tokens': return tokens(b) - tokens(a);
          case 'last_message_at': return b.last_message_at.localeCompare(a.last_message_at);
          case 'lead_score': return (b.lead_score ?? -1) - (a.lead_score ?? -1);
          case 'ai_replies': return b.ai_replies - a.ai_replies;
          default: return b.cost_inr - a.cost_inr;
        }
      });
  }, [analytics, search, sortKey]);

  const chartData = useMemo(() => (analytics?.daily || []).map((d) => ({
    ...d,
    label: new Date(d.day + 'T00:00:00').toLocaleDateString([], { day: 'numeric', month: 'short' }),
  })), [analytics]);

  const sortButton = (key: SortKey, label: string) => (
    <button
      type="button"
      onClick={() => setSortKey(key)}
      aria-pressed={sortKey === key}
      className={cn('inline-flex items-center gap-1 bg-transparent border-none p-0 cursor-pointer uppercase tracking-[0.04em] text-xs font-bold',
        sortKey === key ? cn(tn.text, 'underline underline-offset-4') : tn.hint)}
    >
      {label} <ArrowUpDown size={11} />
    </button>
  );

  const t = analytics?.totals;
  const p = analytics?.pricing;

  return (
    <AdminLayout>
      <PageContainer>
        <PageHeader
          isDark={isDark}
          eyebrow="Outbound · WhatsApp"
          title={<>AI <Mark isDark={isDark}>Analytics</Mark></>}
          description="Real token usage and cost of the WhatsApp AI, per day and per conversation."
          actions={
            <>
              <IconButton isDark={isDark} label="Back"
                onClick={() => navigate(user?.role === 'client_admin' ? `/${clientId}/dashboard` : `/admin/clients/${clientId}`)}>
                <ArrowLeft size={18} />
              </IconButton>
              <Select isDark={isDark} aria-label="Date range" value={days} onChange={(e) => setDays(parseInt(e.target.value))} className="h-10">
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
              </Select>
              <IconButton isDark={isDark} label="Refresh" onClick={fetchAnalytics} disabled={loading}>
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </IconButton>
            </>
          }
        />

        <OutboundTabs />

        {error && (
          <div role="alert" className={cn('p-4 rounded-xl border text-sm font-semibold',
            isDark ? 'bg-red-500/10 border-red-500/30 text-red-300' : 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]')}>{error}</div>
        )}

        {loading && !analytics ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className={cn('h-36 rounded-2xl', tn.subtle)} />)}
          </div>
        ) : analytics && t && p && (
          <>
            {/* KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatsCard title="Total AI cost" value={formatINR(t.cost_inr)} icon={IndianRupee}
                description={`${formatUSD(t.cost_usd)} · ${t.llm_calls.toLocaleString()} LLM calls`} />
              <StatsCard title="Tokens used" value={formatTokens(t.tokens_total)} icon={Coins}
                description={`${formatTokens(t.tokens_input)} input · ${formatTokens(t.tokens_output)} output`} />
              <StatsCard title="Cached tokens" value={formatTokens(t.tokens_cache_read)} icon={Database}
                description={p.prompt_caching_supported ? `${formatPercent(t.cache_hit_rate)} of input served from cache` : `Not supported by ${p.llm_model_name || p.llm_model}`} />
              <StatsCard title="Avg cost / conversation" value={formatINR(t.avg_cost_per_conversation_inr)} icon={Target}
                description={`${formatINR(t.avg_cost_per_reply_inr)} per reply · ${formatTokens(Math.round(t.avg_tokens_per_reply))} tokens/reply`} />
              <StatsCard title="Conversations" value={t.conversations.toLocaleString()} icon={MessageSquare}
                description={`${t.active_last_24h} active in the last 24h`} />
              <StatsCard title="AI replies" value={t.ai_replies.toLocaleString()} icon={Zap}
                description={`${t.customer_messages.toLocaleString()} customer messages`} />
              <StatsCard title="Avg reply time" value={`${t.avg_response_time.toFixed(1)}s`} icon={Clock}
                description="From customer message to AI reply" />
              <StatsCard title="Knowledge search tokens" value={formatTokens(t.tokens_embedding)} icon={BookOpen}
                description={`Embeddings · ${formatINR(t.tokens_embedding / 1000 * p.inr_per_1k.embedding)}`} />
            </div>

            {t.tokens_untracked > 0 && (
              <div className={cn('flex items-start gap-2 p-3 rounded-xl border text-xs', tn.card, tn.muted)}>
                <Info size={14} className="mt-0.5 shrink-0" />
                {formatTokens(t.tokens_untracked)} tokens were used before detailed tracking was added. They have no input/output split, so they're not included in the costs above.
              </div>
            )}

            {/* Daily chart */}
            <Card isDark={isDark} className="p-5 gap-4">
              <SectionTitle isDark={isDark} right={<span className={cn('text-xs', tn.hint)}>Tokens (bars) · Cost in ₹ (line)</span>}>
                Daily usage and cost
              </SectionTitle>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 4" stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: chart.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                    <YAxis yAxisId="tokens" tick={{ fontSize: 12, fill: chart.tick }} axisLine={false} tickLine={false} tickFormatter={(v) => formatTokens(v)} width={48} />
                    <YAxis yAxisId="cost" orientation="right" tick={{ fontSize: 12, fill: chart.tick }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Number(v).toFixed(1)}`} width={52} />
                    <Tooltip cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)' }} content={<ChartTooltip isDark={isDark} />} />
                    <Legend wrapperStyle={{ fontSize: 12.5, color: isDark ? '#D4D4D4' : '#333333' }} iconType="circle" iconSize={9} />
                    <Bar yAxisId="tokens" dataKey="tokens_input" name="Input tokens" stackId="t" fill={chart.input} />
                    <Bar yAxisId="tokens" dataKey="tokens_output" name="Output tokens" stackId="t" fill={chart.output} />
                    <Bar yAxisId="tokens" dataKey="tokens_cache_read" name="Cached tokens" stackId="t" fill={chart.cached} radius={[4, 4, 0, 0]} />
                    <Line yAxisId="cost" type="monotone" dataKey="cost_inr" name="Cost (₹)" stroke={chart.cost} strokeWidth={2.5} dot={false}
                      activeDot={{ r: 5, stroke: isDark ? '#171717' : '#FFFFFF', strokeWidth: 2, fill: chart.cost }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Leads, objections, tools */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card isDark={isDark} className="p-5 gap-4">
                <SectionTitle isDark={isDark} icon={<Target size={16} />}>Lead outcomes</SectionTitle>
                <div className="flex flex-col gap-2.5 text-sm">
                  {[
                    ['Qualified', analytics.leads.qualified, 'bg-[#16A34A]'],
                    ['In progress', analytics.leads.in_progress, isDark ? 'bg-white' : 'bg-[#0A0A0A]'],
                    ['Not qualified', analytics.leads.not_qualified, isDark ? 'bg-neutral-500' : 'bg-[#A3A3A3]'],
                    ['Opted out', analytics.leads.opted_out, 'bg-[#DC2626]'],
                  ].map(([label, value, color]) => {
                    const total = Math.max(1, t.conversations);
                    return (
                      <div key={label as string}>
                        <div className="flex justify-between text-xs font-semibold mb-1">
                          <span className={tn.muted}>{label}</span>
                          <span className={tn.text}>{value as number}</span>
                        </div>
                        <div className={cn('h-2 rounded-full overflow-hidden', tn.subtle)}>
                          <div className={cn('h-full rounded-full', color as string)} style={{ width: `${((value as number) / total) * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className={cn('grid grid-cols-2 gap-3 pt-4 border-t text-xs', divider)}>
                  {([
                    ['Qualification rate', formatPercent(analytics.leads.qualification_rate)],
                    ['Avg lead score', analytics.leads.avg_score === null ? '—' : Math.round(analytics.leads.avg_score)],
                    ['Asked for a human', analytics.leads.handoffs],
                    ['Meetings booked', analytics.leads.meetings_booked],
                  ] as const).map(([label, value]) => (
                    <div key={label}>
                      <div className={tn.hint}>{label}</div>
                      <div className={cn('text-lg font-extrabold', tn.text)}>{value}</div>
                    </div>
                  ))}
                </div>
                <p className={cn('m-0 text-[11.5px]', tn.hint)}>Status and score are the AI's evaluation against your Prompt / Instructions.</p>
              </Card>

              <Card isDark={isDark} className="p-5 gap-4">
                <SectionTitle isDark={isDark} icon={<ShieldAlert size={16} />}>Objections raised</SectionTitle>
                {Object.keys(analytics.objections).length === 0 ? (
                  <p className={cn('m-0 text-sm py-6 text-center', tn.muted)}>No objections detected yet.</p>
                ) : (
                  <div className="flex flex-col">
                    {Object.entries(analytics.objections).sort((a, b) => b[1] - a[1]).map(([key, count]) => (
                      <div key={key} className={cn('flex justify-between items-center py-2 border-b last:border-b-0 text-sm', divider)}>
                        <span className={cn('font-semibold', tn.text)}>{OBJECTION_LABELS[key] || key}</span>
                        <StatusPill isDark={isDark} tone="amber" className="h-6 font-techmono">{count}</StatusPill>
                      </div>
                    ))}
                  </div>
                )}
                <p className={cn('m-0 text-[11.5px]', tn.hint)}>Counted once per conversation, as detected by the AI.</p>
              </Card>

              <Card isDark={isDark} className="p-5 gap-4">
                <SectionTitle isDark={isDark} icon={<Zap size={16} />}>Tools used</SectionTitle>
                {Object.keys(analytics.tools).length === 0 ? (
                  <p className={cn('m-0 text-sm py-6 text-center', tn.muted)}>No tools used yet.</p>
                ) : (
                  <div className="flex flex-col">
                    {Object.entries(analytics.tools).sort((a, b) => b[1] - a[1]).map(([name, count]) => (
                      <div key={name} className={cn('flex justify-between items-center py-2 border-b last:border-b-0 text-sm', divider)}>
                        <span className={cn('font-semibold', tn.text)}>{toolLabel(name)}</span>
                        <StatusPill isDark={isDark} tone="soft" className="h-6 font-techmono">{count}</StatusPill>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            {/* Campaign breakdown */}
            {analytics.campaigns.length > 0 && (
              <div className="flex flex-col gap-3">
                <SmallLabel isDark={isDark} className="flex items-center gap-1.5"><Megaphone size={13} /> AI cost by campaign</SmallLabel>
                <TableCard isDark={isDark}>
                  <Table>
                    <thead>
                      <tr>
                        <Th isDark={isDark}>Campaign</Th>
                        <Th isDark={isDark} className="text-right">Conversations</Th>
                        <Th isDark={isDark} className="text-right">Qualified</Th>
                        <Th isDark={isDark} className="text-right">Tokens</Th>
                        <Th isDark={isDark} className="text-right">AI cost</Th>
                        <Th isDark={isDark} className="text-right">Per conversation</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.campaigns.map((c) => (
                        <tr key={c.campaign_id} className={trClass(isDark)}>
                          <Td isDark={isDark} className="font-semibold">{c.campaign_name}</Td>
                          <Td isDark={isDark} className="text-right font-techmono">{c.conversations}</Td>
                          <Td isDark={isDark} className="text-right font-techmono">{c.qualified}</Td>
                          <Td isDark={isDark} className="text-right font-techmono">{formatTokens(c.tokens)}</Td>
                          <Td isDark={isDark} className="text-right font-techmono font-bold">{formatINR(c.cost_inr)}</Td>
                          <Td isDark={isDark} className={cn('text-right font-techmono', tn.muted)}>{formatINR(c.conversations ? c.cost_inr / c.conversations : 0)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </TableCard>
              </div>
            )}

            {/* Per-conversation table */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <SmallLabel isDark={isDark}>Token usage per conversation</SmallLabel>
                <SearchField isDark={isDark} className="w-full sm:w-80" label="Search conversations"
                  placeholder="Search name, phone or campaign..." value={search} onChange={setSearch} />
              </div>
              {rows.length === 0 ? (
                <Card isDark={isDark}><p className={cn('m-0 text-sm py-6 text-center', tn.muted)}>No conversations yet.</p></Card>
              ) : (
                <TableCard isDark={isDark}>
                  <Table className="min-w-[980px]">
                    <thead>
                      <tr>
                        <Th isDark={isDark}>Lead</Th>
                        <Th isDark={isDark}>Campaign</Th>
                        <Th isDark={isDark}>Status</Th>
                        <Th isDark={isDark}>{sortButton('lead_score', 'Score')}</Th>
                        <Th isDark={isDark} className="text-right">{sortButton('ai_replies', 'Replies')}</Th>
                        <Th isDark={isDark} className="text-right">Input</Th>
                        <Th isDark={isDark} className="text-right">Output</Th>
                        <Th isDark={isDark} className="text-right">Cached</Th>
                        <Th isDark={isDark} className="text-right">{sortButton('tokens', 'Total')}</Th>
                        <Th isDark={isDark} className="text-right">{sortButton('cost_inr', 'Cost')}</Th>
                        <Th isDark={isDark} className="text-right">{sortButton('last_message_at', 'Last active')}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const total = r.tokens_input + r.tokens_output + r.tokens_cache_read;
                        return (
                          <tr
                            key={r.conversation_id}
                            onClick={() => navigate(`/admin/clients/${clientId}/outbound/conversations/${r.conversation_id}`)}
                            className={trClass(isDark, true)}
                          >
                            <Td isDark={isDark}>
                              <div className="font-semibold">{r.lead_name || 'Unknown lead'}</div>
                              <Mono isDark={isDark}>{r.lead_phone || '—'}</Mono>
                            </Td>
                            <Td isDark={isDark} className={cn('text-xs', tn.muted)}>{r.campaign_name}</Td>
                            <Td isDark={isDark}>
                              <StatusPill isDark={isDark} tone={outboundLeadTone(r.lead_status)} className="h-6 text-[11px]">
                                {leadStatusLabel(r.lead_status)}
                              </StatusPill>
                            </Td>
                            <Td isDark={isDark}>
                              {r.lead_score === null ? <span className={tn.muted}>—</span> : (
                                <div className="flex items-center gap-2">
                                  <div className={cn('w-12 h-1.5 rounded-full overflow-hidden', tn.subtle)}>
                                    <div className={cn('h-full', scoreColor(r.lead_score))} style={{ width: `${r.lead_score}%` }} />
                                  </div>
                                  <span className="font-techmono text-xs font-bold">{r.lead_score}</span>
                                </div>
                              )}
                            </Td>
                            <Td isDark={isDark} className="text-right font-techmono">{r.ai_replies}</Td>
                            <Td isDark={isDark} className="text-right font-techmono">{formatTokens(r.tokens_input)}</Td>
                            <Td isDark={isDark} className="text-right font-techmono">{formatTokens(r.tokens_output)}</Td>
                            <Td isDark={isDark} className="text-right font-techmono">{formatTokens(r.tokens_cache_read)}</Td>
                            <Td isDark={isDark} className="text-right font-techmono font-semibold">
                              {formatTokens(total)}
                              {r.tokens_untracked > 0 && <div className={cn('text-[10.5px] font-medium', tn.hint)}>+{formatTokens(r.tokens_untracked)} untracked</div>}
                            </Td>
                            <Td isDark={isDark} className="text-right font-techmono font-bold">{formatINR(r.cost_inr)}</Td>
                            <Td isDark={isDark} className={cn('text-right text-xs', tn.muted)}>{timeAgo(r.last_message_at)}</Td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                </TableCard>
              )}
            </div>

            {/* Pricing */}
            <Card isDark={isDark} className="p-5 gap-4">
              <SectionTitle isDark={isDark} icon={<Info size={16} />}>How cost is calculated</SectionTitle>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                <div className={cn('rounded-xl border overflow-hidden', tn.border)}>
                  <Table>
                    <thead>
                      <tr>
                        <Th isDark={isDark}>Per 1,000 tokens</Th>
                        <Th isDark={isDark} className="text-right">USD</Th>
                        <Th isDark={isDark} className="text-right">INR</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {([
                        ['Input', 'input'], ['Output', 'output'], ['Cached input', 'cache_read'], ['Knowledge search (embeddings)', 'embedding'],
                      ] as const).map(([label, key]) => (
                        <tr key={key} className={trClass(isDark)}>
                          <Td isDark={isDark} className="py-2.5">{label}</Td>
                          <Td isDark={isDark} className="py-2.5 text-right font-techmono">${p.usd_per_1k[key]}</Td>
                          <Td isDark={isDark} className="py-2.5 text-right font-techmono">₹{p.inr_per_1k[key].toFixed(4)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
                <div className={cn('flex flex-col gap-2 text-xs leading-relaxed', tn.muted)}>
                  <p className="m-0"><span className={cn('font-bold', tn.text)}>Model:</span> {p.llm_model_name || p.llm_model} (replies) and {p.embedding_model} (knowledge search).</p>
                  <p className="m-0"><span className={cn('font-bold', tn.text)}>Prices:</span> {p.source}.</p>
                  <p className="m-0"><span className={cn('font-bold', tn.text)}>Exchange rate:</span> 1 USD = ₹{p.usd_inr_rate} (reference rate of {p.usd_inr_rate_date}).</p>
                  <p className="m-0"><span className={cn('font-bold', tn.text)}>Token counts</span> come from Bedrock's usage report on every call, so they match AWS billing.</p>
                  <p className="m-0">{p.note}</p>
                </div>
              </div>
            </Card>
          </>
        )}
      </PageContainer>
    </AdminLayout>
  );
};
