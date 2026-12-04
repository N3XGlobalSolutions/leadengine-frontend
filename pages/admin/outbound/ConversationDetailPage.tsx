import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft, Bot, User, Wrench, Clock, Coins, RefreshCw, Target, IndianRupee, ClipboardList,
  ShieldAlert, Hand, Image as ImageIcon, FileText, MessageSquare, Megaphone, BookOpen,
} from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { OutboundTabs } from '../../../components/admin/outbound/OutboundTabs';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import {
  getConversation, getConversationMessages, getConversationMemory, getPricing,
  OutboundConversation, OutboundAIMessage, LeadProfile, PricingInfo,
} from '../../../services/outboundAIService';
import { getCampaign } from '../../../services/outboundService';
import {
  formatINR, formatUSD, formatTokens, formatDateTime, humanize, leadStatusLabel,
  scoreColor, toolLabel, OBJECTION_LABELS,
} from '../../../utils/outboundFormat';
import {
  PageContainer, PageHeader, Card, StatusPill, IconButton, Button, SmallLabel, Mono, tone, PillTone,
} from '../../../components/admin/ui/kit';
import { cn } from '../../../utils/cn';

/** Outbound lead status → kit pill tone. */
const outboundLeadTone = (status?: string): PillTone =>
  ({ QUALIFIED: 'green', NOT_QUALIFIED: 'grey', OPTED_OUT: 'red', IN_PROGRESS: 'out' } as Record<string, PillTone>)[status || 'IN_PROGRESS'] ?? 'out';

/** Side-panel card heading: bordered icon tile + 16px/800 title, divider below. */
const PanelTitle: React.FC<{ isDark: boolean; icon: React.ReactNode; children: React.ReactNode }> = ({ isDark, icon, children }) => (
  <div className={cn('flex items-center gap-2.5 border-b pb-3', tone(isDark).border)}>
    <span className={cn('w-8 h-8 flex-none rounded-[10px] border flex items-center justify-center',
      isDark ? 'border-neutral-700 text-white' : 'border-[#E5E5E5] text-[#0A0A0A]')}>{icon}</span>
    <h2 className={cn('m-0 text-base font-extrabold tracking-[-0.02em]', tone(isDark).text)}>{children}</h2>
  </div>
);

export const ConversationDetailPage: React.FC = () => {
  const { clientId, conversationId } = useParams<{ clientId: string; conversationId: string }>();
  const navigate = useNavigate();
  const { isDark } = useAdminTheme();
  const t = tone(isDark);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [conversation, setConversation] = useState<OutboundConversation | null>(null);
  const [messages, setMessages] = useState<OutboundAIMessage[]>([]);
  const [memory, setMemory] = useState<any>(null);
  const [pricing, setPricing] = useState<PricingInfo | null>(null);
  const [campaignName, setCampaignName] = useState('');
  const [loading, setLoading] = useState(true);
  const [expandedTool, setExpandedTool] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!clientId || !conversationId) return;
    setLoading(true);
    try {
      const [meta, chatHistory, memProfile, price] = await Promise.all([
        getConversation(clientId, conversationId),
        getConversationMessages(clientId, conversationId),
        getConversationMemory(clientId, conversationId).catch(() => null),
        getPricing(clientId).catch(() => null),
      ]);
      setConversation(meta);
      setMessages(chatHistory);
      setMemory(memProfile);
      setPricing(price);
      getCampaign(clientId, meta.campaign_id).then((c) => setCampaignName(c.name)).catch(() => setCampaignName(''));
    } catch (e) {
      console.error('Failed to load conversation details:', e);
    }
    setLoading(false);
  }, [clientId, conversationId]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const rate = pricing?.usd_inr_rate || 0;
  const inr = (usd?: number) => formatINR((usd || 0) * rate);
  const divider = isDark ? 'border-neutral-800' : 'border-[#EEEEEE]';
  const profile: LeadProfile = memory?.preferences?.lead_profile || {};
  const collected = Object.entries(profile.collected || {});
  const score = conversation?.lead_score ?? profile.score ?? null;
  const objections = conversation?.objections?.length ? conversation.objections : (profile.objections || []);

  const row = (label: string, value: React.ReactNode) => (
    <div className={cn('flex justify-between items-center gap-3 py-2 border-b last:border-b-0 text-sm', divider)}>
      <span className={t.muted}>{label}</span>
      <span className={cn('font-semibold text-right', t.text)}>{value}</span>
    </div>
  );

  const toolSummary = (payload: any): string => {
    if (!payload || typeof payload !== 'object') return '';
    if (payload.success === false) return payload.error || 'Failed';
    if (Array.isArray(payload.results)) return `${payload.results.length} result${payload.results.length === 1 ? '' : 's'}`;
    if (Array.isArray(payload.products)) return `${payload.products.length} products`;
    if (payload.images_queued) return `${payload.images_queued} photo(s) of ${payload.product_name}`;
    if (payload.product?.name) return payload.product.name;
    if (payload.product_name) return payload.product_name;
    return 'Done';
  };

  return (
    <AdminLayout>
      <PageContainer>
        <PageHeader
          isDark={isDark}
          eyebrow="Outbound · WhatsApp"
          badge={conversation && (
            <StatusPill isDark={isDark} tone={outboundLeadTone(conversation.lead_status)}>
              {leadStatusLabel(conversation.lead_status)}
            </StatusPill>
          )}
          title={conversation?.lead_name || 'Conversation'}
          description={
            <>
              <Mono isDark={isDark} className="text-[13px]">{conversation?.lead_phone || '—'}</Mono>
              {campaignName && (
                <> · Campaign:{' '}
                  <Link to={`/admin/clients/${clientId}/outbound/campaigns/${conversation?.campaign_id}`}
                    className={cn('font-bold underline underline-offset-2', t.text)}>{campaignName}</Link>
                </>
              )}
            </>
          }
          actions={
            <>
              <IconButton isDark={isDark} label="Back to conversations" onClick={() => navigate(`/admin/clients/${clientId}/outbound/conversations`)}>
                <ArrowLeft size={18} />
              </IconButton>
              <Button isDark={isDark} variant="secondary" onClick={fetchData} disabled={loading}>
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
              </Button>
            </>
          }
        />

        <OutboundTabs />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Chat thread */}
          <section className={cn('lg:col-span-2 flex flex-col h-[720px] rounded-2xl border overflow-hidden', isDark ? 'bg-neutral-950 border-neutral-800' : 'bg-[#F7F7F7] border-[#E5E5E5]')}>
            <div className={cn('p-4 border-b flex items-center justify-between shrink-0', t.card)}>
              <div className="flex items-center gap-3">
                <span className={cn('h-9 w-9 rounded-[10px] border flex items-center justify-center', isDark ? 'border-neutral-700 text-white' : 'border-[#E5E5E5] text-[#0A0A0A]')}>
                  <MessageSquare size={17} />
                </span>
                <div>
                  <h3 className={cn('m-0 font-extrabold text-sm', t.text)}>WhatsApp conversation</h3>
                  <p className={cn('m-0 text-xs', t.muted)}>{messages.filter((m) => m.role !== 'tool').length} messages · stage {conversation ? humanize(conversation.stage.toLowerCase()) : '—'}</p>
                </div>
              </div>
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-4">
              {loading ? (
                <div className="flex flex-col gap-4 animate-pulse">
                  {[64, 56, 72].map((w, i) => (
                    <div key={i} className={cn('flex', i % 2 ? 'justify-end' : 'justify-start')}>
                      <div className={cn('h-14 rounded-2xl', isDark ? 'bg-neutral-800' : 'bg-[#E5E5E5]')} style={{ width: `${w * 4}px` }} />
                    </div>
                  ))}
                </div>
              ) : messages.length === 0 ? (
                <p className={cn('text-sm text-center py-20', t.muted)}>No messages yet.</p>
              ) : messages.map((m) => {
                if (m.role === 'tool') {
                  let payload: any = {};
                  try { payload = JSON.parse(m.content || '{}'); } catch { payload = { content: m.content }; }
                  const success = m.metadata?.success !== false;
                  return (
                    <div key={m.message_id} className="flex justify-center">
                      <div className={cn('w-full max-w-lg rounded-xl border px-3 py-2 text-xs', t.card, t.muted)}>
                        <button type="button" className="w-full flex justify-between items-center gap-2 bg-transparent border-none cursor-pointer p-0 text-inherit"
                          aria-expanded={expandedTool === m.message_id}
                          onClick={() => setExpandedTool(expandedTool === m.message_id ? null : m.message_id)}>
                          <span className={cn('flex items-center gap-2 font-semibold', t.text)}>
                            <Wrench size={12} /> Tool result: {toolSummary(payload)}
                          </span>
                          <StatusPill isDark={isDark} tone={success ? 'green' : 'red'} className="h-5 px-2 text-[10px]">
                            {success ? 'OK' : 'Error'}
                          </StatusPill>
                        </button>
                        {expandedTool === m.message_id && (
                          <pre className={cn('mt-2 p-2 rounded-lg overflow-x-auto text-[11px] font-techmono whitespace-pre-wrap', isDark ? 'bg-black text-neutral-300' : 'bg-[#0A0A0A] text-neutral-200')}>
                            {JSON.stringify(payload, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  );
                }

                const isCustomer = m.role === 'user';
                const isToolCallStub = m.role === 'assistant' && m.tool_calls?.length && !m.content;
                if (isToolCallStub) {
                  return (
                    <div key={m.message_id} className="flex justify-center">
                      <span className={cn('text-[11px] font-semibold px-3 py-1 rounded-full border', isDark ? 'border-neutral-800 text-neutral-400' : 'border-[#E5E5E5] text-[#525252] bg-white')}>
                        AI used: {m.tool_calls!.map((tc) => toolLabel(tc.name)).join(', ')}
                      </span>
                    </div>
                  );
                }

                const md = m.metadata || {};
                return (
                  <div key={m.message_id} className={cn('flex gap-2.5', isCustomer ? 'justify-start' : 'justify-end')}>
                    {isCustomer && (
                      <span className={cn('h-8 w-8 rounded-[10px] border flex items-center justify-center shrink-0 mt-1', isDark ? 'bg-neutral-900 border-neutral-700 text-neutral-300' : 'bg-white border-[#E5E5E5] text-[#525252]')}>
                        <User size={16} />
                      </span>
                    )}
                    <div className="max-w-[80%] flex flex-col gap-1">
                      <div className={cn('rounded-2xl px-4 py-3 text-sm leading-relaxed',
                        isCustomer
                          ? cn('border rounded-tl-none', isDark ? 'bg-neutral-900 border-neutral-800 text-neutral-100' : 'bg-white border-[#E5E5E5] text-[#0A0A0A]')
                          : cn('rounded-tr-none', isDark ? 'bg-white text-black' : 'bg-[#0A0A0A] text-white'))}>
                        <p className="m-0 whitespace-pre-wrap">{m.content}</p>
                        {!isCustomer && md.media && md.media.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {md.media.map((media, i) => (
                              <a key={i} href={media.link} target="_blank" rel="noreferrer"
                                className={cn('inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg no-underline',
                                  isDark ? 'bg-black/10 text-black hover:bg-black/20' : 'bg-white/15 text-white hover:bg-white/25')}>
                                {media.type === 'image' ? <ImageIcon size={12} /> : <FileText size={12} />}
                                {media.type === 'image' ? 'Photo sent' : 'Brochure sent'}{media.caption ? `: ${media.caption}` : ''}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[10.5px] font-semibold', !isCustomer && 'justify-end', t.hint)}>
                        <span>{new Date(m.timestamp).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                        {!isCustomer && md.latency !== undefined && <span className="flex items-center gap-1"><Clock size={10} /> {Number(md.latency).toFixed(1)}s</span>}
                        {!isCustomer && md.tokens_input !== undefined && (
                          <span className="flex items-center gap-1" title="Input / output tokens">
                            <Coins size={10} /> {formatTokens(md.tokens_input)} in · {formatTokens(md.tokens_output)} out
                            {(md.tokens_cache_read || 0) > 0 && <> · {formatTokens(md.tokens_cache_read)} cached</>}
                          </span>
                        )}
                        {!isCustomer && md.tokens_input === undefined && md.tokens !== undefined && <span className="flex items-center gap-1"><Coins size={10} /> {formatTokens(md.tokens)} tokens</span>}
                        {!isCustomer && md.cost_usd !== undefined && rate > 0 && <span className={cn('flex items-center gap-1', t.text)}><IndianRupee size={10} />{inr(md.cost_usd).replace('₹', '')}</span>}
                        {!isCustomer && md.tools && md.tools.length > 0 && <span className="flex items-center gap-1"><Wrench size={10} /> {md.tools.map(toolLabel).join(', ')}</span>}
                        {!isCustomer && (md.knowledge_hits || 0) > 0 && <span className="flex items-center gap-1"><BookOpen size={10} /> {md.knowledge_hits} KB</span>}
                      </div>
                    </div>
                    {!isCustomer && (
                      <span className={cn('h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0 mt-1', isDark ? 'bg-white text-black' : 'bg-[#0A0A0A] text-white')}>
                        <Bot size={16} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Side panels */}
          <div className="flex flex-col gap-6">
            {loading && !conversation ? (
              <div className="flex flex-col gap-6 animate-pulse">
                <div className={cn('h-56 rounded-2xl', t.subtle)} />
                <div className={cn('h-56 rounded-2xl', t.subtle)} />
              </div>
            ) : conversation && (
              <>
                {/* Lead qualification (real) */}
                <Card isDark={isDark} className="p-5 gap-4">
                  <PanelTitle isDark={isDark} icon={<Target size={16} />}>Lead qualification</PanelTitle>
                  <div>
                    <div className="flex justify-between items-center mb-1.5">
                      <SmallLabel isDark={isDark}>Lead score</SmallLabel>
                      <span className={cn('font-extrabold font-techmono', t.text)}>{score === null ? 'Not scored yet' : `${score}/100`}</span>
                    </div>
                    <div className={cn('h-2.5 rounded-full overflow-hidden', t.subtle)}>
                      <div className={cn('h-full rounded-full', scoreColor(score))} style={{ width: `${score || 0}%` }} />
                    </div>
                    {(conversation.lead_score_reason || profile.score_reason) && (
                      <p className={cn('m-0 text-xs mt-2 leading-relaxed', t.muted)}>{conversation.lead_score_reason || profile.score_reason}</p>
                    )}
                  </div>

                  <div>
                    <SmallLabel isDark={isDark} className="flex items-center gap-1.5 mb-2"><ClipboardList size={12} /> Details collected</SmallLabel>
                    {collected.length === 0 ? (
                      <p className={cn('m-0 text-xs', t.muted)}>Nothing collected yet.</p>
                    ) : (
                      <div className={cn('rounded-xl border', t.border)}>
                        {collected.map(([key, value]) => (
                          <div key={key} className={cn('flex justify-between gap-3 px-3 py-2 border-b last:border-b-0 text-xs', divider)}>
                            <span className={t.muted}>{humanize(key)}</span>
                            <span className={cn('font-semibold text-right', t.text)}>{value}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {objections.length > 0 && (
                    <div>
                      <SmallLabel isDark={isDark} className="flex items-center gap-1.5 mb-1.5"><ShieldAlert size={12} /> Objections</SmallLabel>
                      <div className="flex flex-wrap gap-1.5">
                        {objections.map((o) => (
                          <StatusPill key={o} isDark={isDark} tone="amber" className="h-6 text-[11px]">{OBJECTION_LABELS[o] || o}</StatusPill>
                        ))}
                      </div>
                    </div>
                  )}
                  {conversation.handoff_requested && (
                    <div className={cn('flex items-center gap-2 p-2.5 rounded-xl border text-xs font-semibold',
                      isDark ? 'bg-orange-500/10 border-orange-500/30 text-orange-300' : 'bg-[#FFEDD5] border-[#FED7AA] text-[#9A3412]')}>
                      <Hand size={14} className="flex-none" /> Customer asked for a person, or the AI couldn't help. Follow up manually.
                    </div>
                  )}
                  <p className={cn('m-0 text-[11.5px]', t.hint)}>Status and score are the AI's evaluation against your Prompt / Instructions, based on what the customer actually said.</p>
                </Card>

                {/* AI usage & cost */}
                <Card isDark={isDark} className="p-5 gap-3">
                  <PanelTitle isDark={isDark} icon={<IndianRupee size={16} />}>AI usage & cost</PanelTitle>
                  <div>
                    <div className={cn('text-[30px] font-extrabold tracking-[-0.03em] leading-tight', t.text)}>{rate ? inr(conversation.cost_usd) : '—'}</div>
                    <div className={cn('text-xs', t.muted)}>{formatUSD(conversation.cost_usd)} for this conversation</div>
                  </div>
                  <div>
                    {row('AI replies', conversation.response_count)}
                    {row('LLM calls', conversation.llm_calls)}
                    {row('Input tokens', formatTokens(conversation.tokens_input))}
                    {row('Output tokens', formatTokens(conversation.tokens_output))}
                    {row('Cached tokens', formatTokens(conversation.tokens_cache_read))}
                    {row('Knowledge search tokens', formatTokens(conversation.tokens_embedding))}
                    {row('Avg reply time', `${conversation.response_count ? (conversation.response_time_sum / conversation.response_count).toFixed(1) : 0}s`)}
                  </div>
                  {conversation.token_usage_sum > conversation.tokens_input + conversation.tokens_output + conversation.tokens_cache_read + conversation.tokens_cache_write && (
                    <p className={cn('m-0 text-[11.5px]', t.hint)}>
                      Includes {formatTokens(conversation.token_usage_sum - conversation.tokens_input - conversation.tokens_output - conversation.tokens_cache_read - conversation.tokens_cache_write)} tokens from before detailed tracking (not priced).
                    </p>
                  )}
                </Card>

                {/* Conversation info */}
                <Card isDark={isDark} className="p-5 gap-3">
                  <PanelTitle isDark={isDark} icon={<Megaphone size={16} />}>Conversation</PanelTitle>
                  <div>
                    {row('Started', formatDateTime(conversation.started_at))}
                    {row('Last message', formatDateTime(conversation.last_message_at))}
                    {row('Customer messages', conversation.customer_message_count)}
                    {row('Stage', humanize(conversation.stage.toLowerCase()))}
                    {memory?.interested_products?.length > 0 && row('Interested in', memory.interested_products.join(', '))}
                    {Object.keys(conversation.tool_counts || {}).length > 0 && row('Tools used', Object.entries(conversation.tool_counts).map(([k, v]) => `${toolLabel(k)} ×${v}`).join(', '))}
                  </div>
                  {memory?.conversation_summary && (
                    <div>
                      <SmallLabel isDark={isDark} className="block mb-1">AI summary of earlier messages</SmallLabel>
                      <p className={cn('m-0 text-xs leading-relaxed', t.muted)}>{memory.conversation_summary}</p>
                    </div>
                  )}
                </Card>
              </>
            )}
          </div>
        </div>
      </PageContainer>
    </AdminLayout>
  );
};
