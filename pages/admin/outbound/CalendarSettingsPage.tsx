import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Save, Calendar, CheckCircle2, ShieldAlert, KeyRound, Loader2 } from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { OutboundTabs } from '../../../components/admin/outbound/OutboundTabs';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import { getCalendarSettings, updateCalendarSettings, testCalendarConnection, OutboundCalendarSettings } from '../../../services/outboundAIService';
import {
  PageContainer, PageHeader, Mark, Card, CardHeader, Field, Input, Button, StatusPill, tone,
} from '../../../components/admin/ui/kit';
import { cn } from '../../../utils/cn';

/** Success / error banner in the kit's status colours. */
const Notice: React.FC<{ isDark: boolean; kind: 'success' | 'error'; children: React.ReactNode }> = ({ isDark, kind, children }) => (
  <div role={kind === 'error' ? 'alert' : 'status'}
    className={cn('flex items-center gap-2.5 px-4 py-3 rounded-xl border text-sm font-semibold',
      kind === 'success'
        ? (isDark ? 'bg-green-500/10 border-green-500/30 text-green-300' : 'bg-[#DCFCE7] border-[#BBF7D0] text-[#166534]')
        : (isDark ? 'bg-red-500/10 border-red-500/30 text-red-300' : 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]'))}>
    {kind === 'success' ? <CheckCircle2 size={18} className="flex-none" /> : <ShieldAlert size={18} className="flex-none" />}
    <span>{children}</span>
  </div>
);

export const CalendarSettingsPage: React.FC = () => {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const { isDark } = useAdminTheme();
  const { user } = useAdminAuth();
  const t = tone(isDark);

  const [settings, setSettings] = useState<OutboundCalendarSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [testResult, setTestResult] = useState<'success' | 'failed' | null>(null);

  const fetchSettings = useCallback(async () => {
    if (!clientId) return;
    setLoading(true);
    try {
      const data = await getCalendarSettings(clientId);
      setSettings(data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Failed to load calendar settings');
    }
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !settings) return;
    setSaving(true);
    setError('');
    setSuccess('');
    setTestResult(null);
    try {
      await updateCalendarSettings(clientId, settings);
      setSuccess('Calendar settings saved successfully!');
      setTimeout(() => setSuccess(''), 4000);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Failed to update calendar settings');
    }
    setSaving(false);
  };

  const handleTestConnection = async () => {
    if (!clientId) return;
    setTesting(true);
    setError('');
    setSuccess('');
    setTestResult(null);
    try {
      const res = await testCalendarConnection(clientId);
      if (res.connected) {
        setTestResult('success');
        setSuccess('OAuth connection tested successfully. Google Calendar is fully operational!');
      } else {
        setTestResult('failed');
        setError('Connection failed. Please verify your Client ID, Secret, and Refresh Token.');
      }
    } catch (e: any) {
      setTestResult('failed');
      setError(e?.response?.data?.detail || 'Connection test failed with API error.');
    }
    setTesting(false);
  };

  const handleDayToggle = (day: string) => {
    if (!settings) return;
    const days = [...settings.working_days];
    const index = days.indexOf(day);
    if (index > -1) {
      days.splice(index, 1);
    } else {
      days.push(day);
    }
    setSettings({ ...settings, working_days: days });
  };

  const handleChange = (key: keyof OutboundCalendarSettings, value: any) => {
    if (!settings) return;
    setSettings({ ...settings, [key]: value });
  };

  const goBack = () => {
    if (user?.role === 'client_admin') {
      navigate(`/${clientId}/dashboard`);
    } else {
      navigate(`/admin/clients/${clientId}`);
    }
  };

  const weekDays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

  return (
    <AdminLayout>
      <PageContainer>
        <PageHeader
          isDark={isDark}
          eyebrow="Outbound · WhatsApp"
          badge={testResult === 'success'
            ? <StatusPill isDark={isDark} tone="green" dot="#16A34A">Connected</StatusPill>
            : testResult === 'failed'
              ? <StatusPill isDark={isDark} tone="red" dot="#DC2626">Not connected</StatusPill>
              : undefined}
          title={<>Calendar <Mark isDark={isDark}>integration</Mark></>}
          description="Connect Google Calendar so the AI can book meetings, set your working hours, and test the credentials."
          actions={
            <Button isDark={isDark} variant="secondary" onClick={goBack}>
              <ArrowLeft size={16} /> Back to client
            </Button>
          }
        />

        <OutboundTabs />

        {success && <Notice isDark={isDark} kind="success">{success}</Notice>}
        {error && <Notice isDark={isDark} kind="error">{error}</Notice>}

        {loading ? (
          <div className={cn('flex items-center justify-center gap-2 py-20 text-sm font-semibold', t.muted)}>
            <Loader2 size={18} className="animate-spin" /> Loading calendar settings...
          </div>
        ) : (
          settings && (
            <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Credentials */}
              <Card isDark={isDark} className="lg:col-span-2">
                <CardHeader
                  isDark={isDark}
                  title={<span className="inline-flex items-center gap-2"><KeyRound size={18} /> Google API OAuth credentials</span>}
                  help="To enable automated scheduling, configure the Google Calendar API OAuth details. Request offline scopes so you get a persistent refresh token."
                />

                <Field isDark={isDark} label="Google Client ID" htmlFor="cal-client-id">
                  <Input
                    id="cal-client-id"
                    isDark={isDark}
                    type="text"
                    value={settings.google_client_id || ''}
                    onChange={(e) => handleChange('google_client_id', e.target.value)}
                    placeholder="12345-abc.apps.googleusercontent.com"
                  />
                </Field>

                <Field isDark={isDark} label="Google Client Secret" htmlFor="cal-client-secret">
                  <Input
                    id="cal-client-secret"
                    isDark={isDark}
                    type="password"
                    value={settings.google_client_secret || ''}
                    onChange={(e) => handleChange('google_client_secret', e.target.value)}
                    placeholder="••••••••••••••••••••••••"
                  />
                </Field>

                <Field isDark={isDark} label="OAuth Refresh Token" htmlFor="cal-refresh-token">
                  <Input
                    id="cal-refresh-token"
                    isDark={isDark}
                    type="password"
                    value={settings.google_refresh_token || ''}
                    onChange={(e) => handleChange('google_refresh_token', e.target.value)}
                    placeholder="••••••••••••••••••••••••"
                  />
                </Field>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Field isDark={isDark} label="Calendar ID" htmlFor="cal-id">
                    <Input
                      id="cal-id"
                      isDark={isDark}
                      type="text"
                      value={settings.calendar_id}
                      onChange={(e) => handleChange('calendar_id', e.target.value)}
                    />
                  </Field>
                  <Field isDark={isDark} label="Account timezone" htmlFor="cal-tz">
                    <Input
                      id="cal-tz"
                      isDark={isDark}
                      type="text"
                      value={settings.timezone}
                      onChange={(e) => handleChange('timezone', e.target.value)}
                      placeholder="e.g. Asia/Kolkata, America/New_York"
                    />
                  </Field>
                </div>
              </Card>

              {/* Availability + actions */}
              <div className="flex flex-col gap-6">
                <Card isDark={isDark}>
                  <CardHeader
                    isDark={isDark}
                    title={<span className="inline-flex items-center gap-2"><Calendar size={18} /> Availability</span>}
                    help="When the AI may offer meeting slots."
                  />

                  <Field isDark={isDark} label="Working days">
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Working days">
                      {weekDays.map((day) => {
                        const selected = settings.working_days.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => handleDayToggle(day)}
                            className={cn('min-h-[36px] px-3 rounded-full text-xs font-bold uppercase tracking-[0.06em] border cursor-pointer transition-colors',
                              selected
                                ? (isDark ? 'bg-white text-black border-white' : 'bg-[#0A0A0A] text-white border-[#0A0A0A]')
                                : (isDark ? 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:bg-neutral-800' : 'bg-white text-[#333333] border-[#E5E5E5] hover:bg-[#F7F7F7]'))}
                          >
                            {day.substring(0, 3)}
                          </button>
                        );
                      })}
                    </div>
                  </Field>

                  <div className="grid grid-cols-2 gap-4">
                    <Field isDark={isDark} label="Hours start" htmlFor="cal-start">
                      <Input
                        id="cal-start"
                        isDark={isDark}
                        type="text"
                        value={settings.working_hours_start}
                        onChange={(e) => handleChange('working_hours_start', e.target.value)}
                        placeholder="09:00"
                      />
                    </Field>
                    <Field isDark={isDark} label="Hours end" htmlFor="cal-end">
                      <Input
                        id="cal-end"
                        isDark={isDark}
                        type="text"
                        value={settings.working_hours_end}
                        onChange={(e) => handleChange('working_hours_end', e.target.value)}
                        placeholder="17:00"
                      />
                    </Field>
                  </div>

                  <div className={cn('grid grid-cols-2 gap-4 pt-[18px] border-t', t.border)}>
                    <Field isDark={isDark} label="Duration (min)" htmlFor="cal-duration">
                      <Input
                        id="cal-duration"
                        isDark={isDark}
                        type="number"
                        value={settings.meeting_duration}
                        onChange={(e) => handleChange('meeting_duration', parseInt(e.target.value))}
                      />
                    </Field>
                    <Field isDark={isDark} label="Buffer (min)" htmlFor="cal-buffer">
                      <Input
                        id="cal-buffer"
                        isDark={isDark}
                        type="number"
                        value={settings.buffer}
                        onChange={(e) => handleChange('buffer', parseInt(e.target.value))}
                      />
                    </Field>
                  </div>
                </Card>

                <div className="flex flex-col gap-3">
                  <Button isDark={isDark} variant="secondary" onClick={handleTestConnection} disabled={saving || testing} className="w-full">
                    {testing ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
                    {testing ? 'Testing connection...' : 'Test OAuth connection'}
                  </Button>
                  <Button isDark={isDark} variant="primary" type="submit" disabled={saving || testing} className="w-full">
                    <Save size={16} />
                    {saving ? 'Saving changes...' : 'Save configuration'}
                  </Button>
                </div>
              </div>
            </form>
          )
        )}
      </PageContainer>
    </AdminLayout>
  );
};
