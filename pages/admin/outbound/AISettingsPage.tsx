import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Save, Bot, ShieldAlert, CheckCircle2, Cpu, Sparkles } from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { OutboundTabs } from '../../../components/admin/outbound/OutboundTabs';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  getAISettings, updateAISettings, getAIModels, OutboundAISettings, AIModelCatalog,
} from '../../../services/outboundAIService';
import { AIModelPicker } from '../../../components/admin/outbound/AIModelPicker';
import {
  PageContainer, PageHeader, Mark, Card, CardHeader, Field, Input, Textarea, Select, Button, Switch, Hint, tone,
} from '../../../components/admin/ui/kit';
import { cn } from '../../../utils/cn';

const MAX_INSTRUCTIONS_LENGTH = 6000;

const INSTRUCTIONS_PLACEHOLDER = `Example:
You are Priya from ABC Academy, following up with people who enquired about our teacher-training courses.

Conversation flow:
1. Greet them by name and ask which course they are interested in (B.Ed, D.El.Ed or Montessori).
2. Ask for their highest qualification.
3. Ask whether they prefer online or offline classes, and their city.
4. Ask when they would like to start.

Qualification: the lead is qualified if they are a graduate and want to start within 3 months.
If qualified, offer a call with a counsellor. If not, thank them and say the team will keep them posted.

Rules: don't quote fees; say a counsellor will share the fee details.`;

export const AISettingsPage: React.FC = () => {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const { isDark } = useAdminTheme();
  const { user } = useAdminAuth();

  const [settings, setSettings] = useState<OutboundAISettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [models, setModels] = useState<AIModelCatalog | null>(null);
  const [modelsError, setModelsError] = useState('');

  const fetchModels = useCallback(async () => {
    if (!clientId) return;
    try {
      setModels(await getAIModels(clientId));
      setModelsError('');
    } catch (e: any) {
      setModelsError(e?.response?.data?.detail || 'Could not load the AI model list');
    }
  }, [clientId]);

  const fetchSettings = useCallback(async () => {
    if (!clientId) return;
    setLoading(true);
    try {
      const data = await getAISettings(clientId);
      // Existing clients only have the old business summary: start the new
      // Prompt / Instructions field from it so nothing they wrote is lost.
      setSettings({
        ...data,
        agent_instructions: data.agent_instructions || data.business_summary || '',
      });
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Failed to load AI settings');
    }
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    fetchSettings();
    fetchModels();
  }, [fetchSettings, fetchModels]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !settings) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await updateAISettings(clientId, settings);
      setSuccess('Outbound AI settings updated successfully!');
      fetchModels(); // refresh which model is "In use"
      setTimeout(() => setSuccess(''), 4000);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Failed to update AI settings');
    }
    setSaving(false);
  };

  const handleToggle = (key: keyof OutboundAISettings) => {
    if (!settings) return;
    setSettings({
      ...settings,
      [key]: !settings[key],
    });
  };

  const handleChange = (key: keyof OutboundAISettings, value: any) => {
    if (!settings) return;
    setSettings({
      ...settings,
      [key]: value,
    });
  };

  const t = tone(isDark);
  const instructionsLength = settings?.agent_instructions?.length || 0;

  const capabilities: { key: keyof OutboundAISettings; title: string; help: string }[] = [
    { key: 'enable_scheduling', title: 'Meeting Scheduling', help: 'Allow agent to check and book slots' },
    { key: 'enable_product_search', title: 'Product Search', help: 'Allow agent to query catalog inventory' },
    { key: 'enable_knowledge_search', title: 'Document RAG Search', help: 'Search company files for grounding answers' },
  ];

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
          eyebrowIcon={<Cpu size={13} aria-hidden="true" />}
          title={<>Outbound <Mark isDark={isDark}>AI settings</Mark></>}
          description="Configure voice identity, tone parameters, and capability modules"
        />

        <OutboundTabs />

        {/* Messages */}
        {success && (
          <div role="status" className={cn('px-4 py-3 rounded-xl border text-sm font-semibold flex items-center gap-2',
            isDark ? 'bg-green-500/10 text-green-300 border-green-500/30' : 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]')}>
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}
        {error && (
          <div role="alert" className={cn('px-4 py-3 rounded-xl border text-sm font-semibold flex items-center gap-2',
            isDark ? 'bg-red-500/10 text-red-300 border-red-500/30' : 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]')}>
            <ShieldAlert size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20" aria-label="Loading AI settings">
            <div className={cn('animate-spin h-8 w-8 border-4 border-t-transparent rounded-full', isDark ? 'border-white' : 'border-[#111111]')} />
          </div>
        ) : (
          settings && (
            <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Left/Middle panels: settings fields */}
              <div className="lg:col-span-2 flex flex-col gap-6 min-w-0">
                <Card isDark={isDark}>
                  <CardHeader
                    isDark={isDark}
                    title={<span className="flex items-center gap-2"><Bot size={18} aria-hidden="true" /> Agent Persona Configuration</span>}
                    help="Who the WhatsApp agent is and how it talks to your leads."
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <Field isDark={isDark} label="Agent Name" htmlFor="ai-name" required>
                      <Input
                        isDark={isDark}
                        id="ai-name"
                        type="text"
                        required
                        value={settings.ai_name}
                        onChange={(e) => handleChange('ai_name', e.target.value)}
                        placeholder="e.g. Sarah Jennings"
                      />
                    </Field>
                    <Field isDark={isDark} label="Primary Language" htmlFor="ai-language">
                      <Select
                        isDark={isDark}
                        id="ai-language"
                        value={settings.primary_language}
                        onChange={(e) => handleChange('primary_language', e.target.value)}
                        className="w-full h-[46px]"
                      >
                        <option value="en">English (US)</option>
                        <option value="es">Spanish</option>
                        <option value="fr">French</option>
                        <option value="de">German</option>
                        <option value="pt">Portuguese</option>
                        <option value="hi">Hindi</option>
                      </Select>
                    </Field>
                    <Field isDark={isDark} label="Sales Tone" htmlFor="ai-tone">
                      <Select
                        isDark={isDark}
                        id="ai-tone"
                        value={settings.sales_tone}
                        onChange={(e) => handleChange('sales_tone', e.target.value)}
                        className="w-full h-[46px]"
                      >
                        <option value="Professional and informative">Professional and informative</option>
                        <option value="Friendly, conversational and warm">Friendly, conversational and warm</option>
                        <option value="Direct, assertive and value-driven">Direct, assertive and value-driven</option>
                        <option value="Consultative, analytical and helper-driven">Consultative, analytical and helper-driven</option>
                      </Select>
                    </Field>
                    <Field isDark={isDark} label="Conversation Style" htmlFor="ai-style">
                      <Input
                        isDark={isDark}
                        id="ai-style"
                        type="text"
                        value={settings.conversation_style}
                        onChange={(e) => handleChange('conversation_style', e.target.value)}
                        placeholder="e.g. Natural text flow with occasional emoji"
                      />
                    </Field>
                  </div>

                  <Field isDark={isDark} label="Target Audience Profile" htmlFor="ai-audience">
                    <Input
                      isDark={isDark}
                      id="ai-audience"
                      type="text"
                      value={settings.target_audience}
                      onChange={(e) => handleChange('target_audience', e.target.value)}
                      placeholder="e.g. Small business owners seeking CRM solutions"
                    />
                  </Field>

                  <Field
                    isDark={isDark}
                    htmlFor="ai-instructions"
                    required
                    label={(
                      <span className="flex items-baseline justify-between gap-3 w-full">
                        <span>Prompt / Instructions</span>
                        <span className={cn('text-[11.5px] font-semibold ml-auto',
                          instructionsLength > MAX_INSTRUCTIONS_LENGTH * 0.9 ? (isDark ? 'text-amber-300' : 'text-[#92400E]') : t.hint)}>
                          {instructionsLength} / {MAX_INSTRUCTIONS_LENGTH}
                        </span>
                      </span>
                    )}
                    hint={(
                      <>
                        The main instruction for the WhatsApp AI: who it is, the conversation flow, which questions to
                        ask and how to qualify a lead. Company facts are answered from your uploaded knowledge base, and
                        products or meetings are only looked up when the customer asks for them. Shorter, clear
                        instructions use fewer tokens per message.
                      </>
                    )}
                  >
                    <Textarea
                      isDark={isDark}
                      id="ai-instructions"
                      rows={14}
                      required
                      maxLength={MAX_INSTRUCTIONS_LENGTH}
                      value={settings.agent_instructions || ''}
                      onChange={(e) => handleChange('agent_instructions', e.target.value)}
                      className="font-techmono text-xs leading-relaxed"
                      placeholder={INSTRUCTIONS_PLACEHOLDER}
                    />
                  </Field>
                </Card>

                <Card isDark={isDark}>
                  <CardHeader
                    isDark={isDark}
                    title={<span className="flex items-center gap-2"><Sparkles size={18} aria-hidden="true" /> AI model</span>}
                    help="The model that writes your WhatsApp replies. Compare price and strengths, pick one and save. It applies to new replies right away; past costs stay as they were."
                  />
                  {models ? (
                    <AIModelPicker
                      isDark={isDark}
                      catalog={models}
                      value={settings.llm_model_id}
                      onChange={(id) => handleChange('llm_model_id', id)}
                      disabled={saving}
                    />
                  ) : modelsError ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <p className={cn('m-0 text-sm font-semibold', isDark ? 'text-red-300' : 'text-[#991B1B]')}>{modelsError}</p>
                      <Button isDark={isDark} variant="secondary" className="min-h-[36px] text-[13px]" onClick={fetchModels}>Try again</Button>
                    </div>
                  ) : (
                    <p className={cn('m-0 text-sm', t.muted)}>Loading models…</p>
                  )}
                </Card>
              </div>

              {/* Right panel: toggles and bounds */}
              <div className="flex flex-col gap-6 min-w-0">
                <Card isDark={isDark}>
                  <CardHeader isDark={isDark} title="Capabilities & Limits" help="Choose what the agent may do on its own." />

                  <div className="flex flex-col gap-4">
                    {capabilities.map(({ key, title, help }) => (
                      <div key={key} className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className={cn('m-0 font-bold text-sm', t.text)}>{title}</h3>
                          <p className={cn('m-0 text-xs mt-0.5', t.muted)}>{help}</p>
                        </div>
                        <Switch isDark={isDark} on={!!settings[key]} onToggle={() => handleToggle(key)} label={title} />
                      </div>
                    ))}
                  </div>

                  <div className={cn('border-t pt-5', t.border)}>
                    <Field isDark={isDark} label="Maximum Response Length" htmlFor="ai-max-length">
                      <div className="flex items-center gap-3">
                        <Input
                          isDark={isDark}
                          id="ai-max-length"
                          type="number"
                          min={50}
                          max={1500}
                          value={settings.max_response_length}
                          onChange={(e) => handleChange('max_response_length', parseInt(e.target.value))}
                        />
                        <span className={cn('text-xs font-semibold', t.muted)}>characters</span>
                      </div>
                    </Field>
                    <Hint isDark={isDark} className="mt-2">
                      Prevents AI from generating overly long paragraphs in WhatsApp chats. Recommended limit: 400-600.
                    </Hint>
                  </div>
                </Card>

                {/* Submit button */}
                <Button isDark={isDark} variant="primary" type="submit" disabled={saving} className="w-full">
                  <Save size={18} aria-hidden="true" />
                  {saving ? 'Saving changes...' : 'Save AI Configuration'}
                </Button>
              </div>
            </form>
          )
        )}
      </PageContainer>
    </AdminLayout>
  );
};
