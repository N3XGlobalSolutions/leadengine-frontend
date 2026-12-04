import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw, AlertTriangle, FileCheck2, Type, Upload, PencilLine, Clock3, FileText, X } from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { OutboundTabs } from '../../../components/admin/outbound/OutboundTabs';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import { CampaignCreate, WhatsAppTemplate } from '../../../types/outbound';
import { createCampaign, listWhatsAppTemplates, uploadLeads, addManualLeads, MANUAL_LEADS_MAX } from '../../../services/outboundService';
import { TemplateParamEditor, fillTemplate, sampleParams } from '../../../components/admin/outbound/TemplateParamEditor';
import { ManualLeadsEditor, ManualLeadRow, newManualRow, filledManualLeads } from '../../../components/admin/outbound/ManualLeadsEditor';
import {
  PageContainer, PageHeader, Mark, Card, CardHeader, Field, Input, Textarea, Select, Button, IconButton, StatusPill,
  Segmented, CheckDot, Hint, TechTag, SmallLabel, tone, buttonClass,
} from '../../../components/admin/ui/kit';
import { cn } from '../../../utils/cn';

type LeadSource = 'file' | 'manual' | 'later';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_TYPES = ['csv', 'xlsx', 'xls', 'txt'];

const apiError = (e: any, fallback: string): string => {
  const d = e?.response?.data;
  return d?.detail?.[0]?.msg || (typeof d?.detail === 'string' ? d.detail : '') || d?.error?.message || fallback;
};

export const CampaignCreatePage: React.FC = () => {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const { isDark } = useAdminTheme();
  const t = tone(isDark);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<CampaignCreate>({
    name: '',
    message_type: 'template',
    message_template: '',
    template_name: null,
    template_language: null,
    template_body: '',
    template_params: [],
    batch_size: 10,
    message_delay_seconds: 5,
    batch_delay_seconds: 60,
  });
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [templatesError, setTemplatesError] = useState('');
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Leads step
  const [leadSource, setLeadSource] = useState<LeadSource>('file');
  const [leadFile, setLeadFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [manualRows, setManualRows] = useState<ManualLeadRow[]>(() => [newManualRow(), newManualRow(), newManualRow()]);

  const loadTemplates = async () => {
    if (!clientId) return;
    setTemplatesLoading(true);
    setTemplatesError('');
    try {
      const res = await listWhatsAppTemplates(clientId);
      setTemplates(res.templates || []);
      if (res.error) setTemplatesError(res.error);
    } catch (e: any) {
      setTemplatesError(apiError(e, 'Could not load WhatsApp templates'));
    }
    setTemplatesLoading(false);
  };

  useEffect(() => { loadTemplates(); }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = useMemo(
    () => templates.find((x) => x.name === form.template_name && x.language === form.template_language) || null,
    [templates, form.template_name, form.template_language]
  );

  const chooseTemplate = (key: string) => {
    const tpl = templates.find((x) => `${x.name}|${x.language}` === key);
    if (!tpl) {
      setForm({ ...form, template_name: null, template_language: null, template_body: '', template_params: [] });
      return;
    }
    setForm({
      ...form,
      template_name: tpl.name,
      template_language: tpl.language,
      template_body: tpl.body,
      template_params: Array.from({ length: tpl.body_param_count }, (_, i) => (i === 0 ? '{{name}}' : '')),
    });
  };

  const pickFile = (file: File | null) => {
    setFileError('');
    if (!file) { setLeadFile(null); return; }
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!FILE_TYPES.includes(ext)) { setFileError('Use a CSV, XLSX, XLS or TXT file.'); return; }
    if (file.size > MAX_FILE_BYTES) { setFileError('File is larger than 10 MB.'); return; }
    if (file.size === 0) { setFileError('File is empty.'); return; }
    setLeadFile(file);
  };

  const manualLeads = filledManualLeads(manualRows);
  const isTemplate = form.message_type === 'template';
  const paramsComplete = !isTemplate || (form.template_params || []).every((p) => p.trim());
  const messageReady = isTemplate ? !!selected && paramsComplete : !!(form.message_template || '').trim();
  const leadsReady = leadSource === 'later' || (leadSource === 'file' ? !!leadFile : manualLeads.length > 0);
  const canSubmit = !!form.name.trim() && messageReady && leadsReady;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !canSubmit) return;
    setSaving(true);
    setError('');
    let campaignId: string;
    try {
      const payload: CampaignCreate = isTemplate
        ? { ...form, message_template: '' }
        : { ...form, template_name: null, template_language: null, template_body: '', template_params: [] };
      campaignId = (await createCampaign(clientId, payload)).campaign_id;
    } catch (err: any) {
      setError(apiError(err, 'Failed to create campaign'));
      setSaving(false);
      return;
    }

    // The campaign exists now; add the leads. If that fails, open the campaign so they can retry there.
    let notice = '';
    try {
      if (leadSource === 'file' && leadFile) {
        const res = await uploadLeads(clientId, campaignId, leadFile);
        notice = `Campaign created with ${res.summary.valid} lead(s) from ${leadFile.name}`
          + (res.summary.invalid || res.summary.duplicates ? ` (${res.summary.invalid} invalid, ${res.summary.duplicates} duplicates skipped).` : '.');
      } else if (leadSource === 'manual' && manualLeads.length) {
        const res = await addManualLeads(clientId, campaignId, manualLeads);
        const skipped = res.invalid.length + res.duplicates.length;
        notice = `Campaign created with ${res.added} lead(s)` + (skipped ? ` (${skipped} skipped: invalid or duplicate).` : '.');
      }
    } catch (err: any) {
      notice = `Campaign created, but the leads were not added: ${apiError(err, 'upload failed')}. Add them from the campaign page.`;
    }
    navigate(`/admin/clients/${clientId}/outbound/campaigns/${campaignId}`, { state: notice ? { notice } : undefined });
  };

  const preview = isTemplate
    ? (selected ? fillTemplate(selected.body, sampleParams(form.template_params || [])) : '')
    : (form.message_template || '').replace(/\{\{name\}\}/g, 'Priya').replace(/\{\{phone\}\}/g, '+919876543210');

  const choiceCard = (active: boolean, onClick: () => void, icon: React.ReactNode, title: string, desc: string) => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn('flex-1 text-left p-4 rounded-xl border-[1.5px] transition-colors flex items-start gap-3',
        active
          ? (isDark ? 'border-white bg-neutral-800' : 'border-[#111111] bg-[#F7F7F7]')
          : (isDark ? 'border-neutral-700 hover:bg-neutral-800/60' : 'border-[#E5E5E5] hover:bg-[#FAFAFA]'))}
    >
      <span className={cn('w-9 h-9 flex-none rounded-[10px] border flex items-center justify-center', isDark ? 'border-neutral-700 text-white' : 'border-[#E5E5E5] text-[#0A0A0A]')}>{icon}</span>
      <span className="flex-1 min-w-0">
        <span className={cn('block text-sm font-bold', t.text)}>{title}</span>
        <span className={cn('block text-[12.5px] mt-0.5 leading-[1.5]', t.muted)}>{desc}</span>
      </span>
      {active && <CheckDot isDark={isDark} size={20} />}
    </button>
  );

  const summaryRows: [string, React.ReactNode][] = [
    ['Name', form.name || '—'],
    ['Message', isTemplate ? 'Approved template' : 'Free text'],
    ['Template', isTemplate ? (selected ? `${selected.name} (${selected.language})` : 'Not selected') : '—'],
    ['Leads', leadSource === 'later' ? 'Add later' : leadSource === 'file' ? (leadFile ? leadFile.name : 'No file chosen') : `${manualLeads.length} entered`],
    ['Speed', `${form.batch_size}/batch · ${form.message_delay_seconds}s · ${form.batch_delay_seconds}s`],
  ];
  const missing = !form.name.trim() ? 'Add a campaign name' : !messageReady ? 'Complete the message' : !leadsReady ? 'Add leads or choose “Add later”' : '';

  return (
    <AdminLayout>
      <PageContainer>
        <PageHeader
          isDark={isDark}
          eyebrow="Outbound · WhatsApp"
          title={<>Create a <Mark isDark={isDark}>campaign</Mark></>}
          description="Send a WhatsApp message to a list of leads. The AI handles their replies."
          actions={
            <Link to={`/admin/clients/${clientId}/outbound`} className={buttonClass(isDark, 'secondary')}>
              <ArrowLeft size={16} /> Back to campaigns
            </Link>
          }
        />
        <OutboundTabs />

        {error && (
          <div role="alert" className={cn('p-3.5 rounded-xl border text-sm font-semibold', isDark ? 'bg-red-500/10 border-red-500/30 text-red-300' : 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]')}>{error}</div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
          <div className="flex flex-col gap-6 min-w-0">
            {/* 1. Details */}
            <Card isDark={isDark}>
              <CardHeader isDark={isDark} title="1. Campaign details" help="A name only your team sees." />
              <Field isDark={isDark} label="Campaign name" htmlFor="campaign-name" required>
                <Input isDark={isDark} id="campaign-name" value={form.name} required
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. B.Ed admissions follow-up – Nov" />
              </Field>
            </Card>

            {/* 2. Message */}
            <Card isDark={isDark}>
              <CardHeader isDark={isDark} title="2. Message" help="The first WhatsApp message each lead receives." />
              <div className="flex flex-col sm:flex-row gap-3">
                {choiceCard(isTemplate, () => setForm({ ...form, message_type: 'template' }), <FileCheck2 size={17} />,
                  'Approved template (recommended)', 'Reaches every lead, including people who never messaged you.')}
                {choiceCard(!isTemplate, () => setForm({ ...form, message_type: 'text' }), <Type size={17} />,
                  'Free text', 'Only delivered to people who messaged you in the last 24 hours.')}
              </div>

              {isTemplate ? (
                <div className="flex flex-col gap-4">
                  <Field isDark={isDark} label="WhatsApp template" htmlFor="template" required>
                    <div className="flex gap-2">
                      <Select isDark={isDark} id="template" className="flex-1 min-w-0"
                        value={selected ? `${selected.name}|${selected.language}` : ''}
                        onChange={(e) => chooseTemplate(e.target.value)} disabled={templatesLoading}>
                        <option value="">{templatesLoading ? 'Loading approved templates...' : 'Select an approved template'}</option>
                        {templates.map((tpl) => (
                          <option key={`${tpl.name}|${tpl.language}`} value={`${tpl.name}|${tpl.language}`} disabled={!tpl.supported}>
                            {tpl.name} ({tpl.language}) · {tpl.category}{tpl.supported ? '' : ' · not supported'}
                          </option>
                        ))}
                      </Select>
                      <IconButton isDark={isDark} label="Reload templates" size={42} onClick={loadTemplates}>
                        <RefreshCw size={16} className={templatesLoading ? 'animate-spin' : ''} />
                      </IconButton>
                    </div>
                  </Field>
                  {templatesError && (
                    <div className={cn('flex items-start gap-2 p-3 rounded-xl border text-[12.5px] font-medium', isDark ? 'bg-amber-500/10 border-amber-500/30 text-amber-300' : 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]')}>
                      <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span>{templatesError}</span>
                    </div>
                  )}
                  {!templatesLoading && !templatesError && templates.length === 0 && (
                    <Hint isDark={isDark}>No approved templates found. Create one in WhatsApp Manager and wait for approval.</Hint>
                  )}
                  {selected && selected.body_param_count > 0 && (
                    <TemplateParamEditor count={selected.body_param_count} values={form.template_params || []}
                      onChange={(values) => setForm({ ...form, template_params: values })} />
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className={cn('flex items-start gap-2 p-3 rounded-xl border text-[12.5px] font-medium', isDark ? 'bg-amber-500/10 border-amber-500/30 text-amber-300' : 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]')}>
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>WhatsApp only delivers free text to people who messaged your business number in the last 24 hours. For new leads, use an approved template.</span>
                  </div>
                  <Field isDark={isDark} label="Message text" htmlFor="message-text" required>
                    <Textarea isDark={isDark} id="message-text" rows={6} value={form.message_template}
                      onChange={(e) => setForm({ ...form, message_template: e.target.value })}
                      placeholder={'Hello {{name}},\n\nThanks for your enquiry. Would you like more details?'} />
                  </Field>
                  <div className="flex flex-wrap gap-2 items-center">
                    <SmallLabel isDark={isDark}>Insert</SmallLabel>
                    {['{{name}}', '{{phone}}'].map((v) => (
                      <button key={v} type="button" onClick={() => setForm({ ...form, message_template: (form.message_template || '') + v })}>
                        <TechTag isDark={isDark} className="cursor-pointer">{v}</TechTag>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {preview && (
                <div className="flex flex-col gap-2">
                  <SmallLabel isDark={isDark}>Preview · sample lead “Priya”</SmallLabel>
                  <div className={cn('max-w-md p-3.5 rounded-2xl rounded-tl-md text-sm whitespace-pre-wrap border leading-[1.55]', t.soft, t.border, t.text)}>
                    {selected?.header_text && <div className="font-bold mb-1">{selected.header_text}</div>}
                    {preview}
                    {selected?.footer && <div className={cn('text-xs mt-2', t.hint)}>{selected.footer}</div>}
                    {selected && selected.buttons.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {selected.buttons.map((b) => <StatusPill key={b} isDark={isDark} tone="out">{b}</StatusPill>)}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </Card>

            {/* 3. Leads */}
            <Card isDark={isDark}>
              <CardHeader isDark={isDark} title="3. Leads" help="Who receives the message. Upload a file, type them in, or add them later from the campaign page."
                right={
                  <Segmented<LeadSource> isDark={isDark} ariaLabel="How to add leads" value={leadSource} onChange={setLeadSource}
                    options={[
                      { value: 'file', label: <><Upload size={14} /> Upload</> },
                      { value: 'manual', label: <><PencilLine size={14} /> Manual</> },
                      { value: 'later', label: <><Clock3 size={14} /> Later</> },
                    ]} />
                } />

              {leadSource === 'file' && (
                <div className="flex flex-col gap-2">
                  <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls,.txt" className="hidden"
                    onChange={(e) => { pickFile(e.target.files?.[0] || null); e.target.value = ''; }} />
                  {leadFile ? (
                    <div className={cn('flex items-center gap-3 p-3.5 rounded-xl border', t.border, t.soft)}>
                      <span className={cn('w-10 h-10 flex-none rounded-[10px] border flex items-center justify-center', t.card)}><FileText size={18} /></span>
                      <span className="flex-1 min-w-0">
                        <span className={cn('block text-sm font-bold truncate', t.text)}>{leadFile.name}</span>
                        <span className={cn('block text-[12.5px]', t.hint)}>{(leadFile.size / 1024).toFixed(1)} KB · uploaded when you create the campaign</span>
                      </span>
                      <IconButton isDark={isDark} label="Remove file" onClick={() => setLeadFile(null)}><X size={16} /></IconButton>
                    </div>
                  ) : (
                    <button type="button" onClick={() => fileInputRef.current?.click()}
                      className={cn('w-full py-9 border-2 border-dashed rounded-xl flex flex-col items-center gap-2 transition-colors',
                        isDark ? 'border-neutral-700 hover:border-neutral-500 hover:bg-neutral-800/40' : 'border-[#D4D4D4] hover:border-[#A3A3A3] hover:bg-[#FAFAFA]')}>
                      <Upload size={22} className={t.muted} />
                      <span className={cn('text-sm font-bold', t.text)}>Choose a CSV, XLSX or TXT file</span>
                      <span className={cn('text-xs', t.hint)}>Max 10 MB · needs a phone column (name optional)</span>
                    </button>
                  )}
                  {fileError && <p role="alert" className="m-0 text-[12.5px] font-semibold text-[#B91C1C]">{fileError}</p>}
                </div>
              )}

              {leadSource === 'manual' && (
                <ManualLeadsEditor isDark={isDark} rows={manualRows} onChange={setManualRows} max={MANUAL_LEADS_MAX} disabled={saving} />
              )}

              {leadSource === 'later' && (
                <Hint isDark={isDark}>The campaign is saved as a draft. Open it later to upload a file or enter leads by hand.</Hint>
              )}
            </Card>

            {/* 4. Speed */}
            <Card isDark={isDark}>
              <CardHeader isDark={isDark} title="4. Sending speed" help="Slower sending is safer for new WhatsApp numbers." />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {([
                  ['batch_size', 'Batch size', 1, 100, 'Messages per batch'],
                  ['message_delay_seconds', 'Message delay', 1, 60, 'Seconds between messages'],
                  ['batch_delay_seconds', 'Batch delay', 10, 600, 'Seconds between batches'],
                ] as const).map(([key, label, min, max, hint]) => (
                  <Field key={key} isDark={isDark} label={label} htmlFor={key} hint={`${hint} (${min}-${max})`}>
                    <Input isDark={isDark} id={key} type="number" min={min} max={max} value={form[key] as number}
                      onChange={(e) => setForm({ ...form, [key]: parseInt(e.target.value) || min })} />
                  </Field>
                ))}
              </div>
            </Card>
          </div>

          <aside className="flex flex-col gap-4 lg:sticky lg:top-5">
            <Card isDark={isDark} className="gap-3.5">
              <CardHeader isDark={isDark} title="Summary" />
              <dl className="m-0 flex flex-col gap-2.5 text-[13px]">
                {summaryRows.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt className={t.muted}>{label}</dt>
                    <dd className={cn('m-0 font-bold text-right min-w-0 truncate', t.text)}>{value}</dd>
                  </div>
                ))}
              </dl>
              <div className={cn('pt-3 border-t flex items-center justify-between gap-2', t.border)}>
                <span className={cn('text-[13px]', t.muted)}>Ready</span>
                <StatusPill isDark={isDark} tone={canSubmit ? 'green' : 'amber'}>{canSubmit ? 'Ready to create' : missing}</StatusPill>
              </div>
              <Button isDark={isDark} variant="primary" type="submit" disabled={saving || !canSubmit} className="w-full">
                {saving ? 'Creating...' : 'Create campaign'}
              </Button>
            </Card>

            <Card isDark={isDark} className="gap-3">
              <SmallLabel isDark={isDark}>What happens next</SmallLabel>
              <ol className="m-0 p-0 list-none flex flex-col gap-2.5">
                {['Campaign is created as a draft', 'Your leads are added', 'Review the leads and message', 'Start: the AI handles every reply'].map((s, i) => (
                  <li key={s} className={cn('flex gap-2.5 items-start text-[13px]', t.muted)}>
                    <span className={cn('flex-none w-5 h-5 rounded-full text-[11px] font-extrabold flex items-center justify-center', isDark ? 'bg-white text-black' : 'bg-[#111111] text-white')}>{i + 1}</span>
                    {s}
                  </li>
                ))}
              </ol>
            </Card>
          </aside>
        </form>
      </PageContainer>
    </AdminLayout>
  );
};
