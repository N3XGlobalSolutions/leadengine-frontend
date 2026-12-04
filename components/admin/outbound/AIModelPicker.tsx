import React from 'react';
import { Check, Gauge, AlertTriangle } from 'lucide-react';
import { StatusPill, PillTone, Hint, tone } from '../ui/kit';
import { cn } from '../../../utils/cn';
import type { AIModelCatalog, AIModelOption } from '../../../services/outboundAIService';

const BADGE_TONE: Record<string, PillTone> = {
  Recommended: 'green',
  'Lowest cost': 'on',
  'Highest cost': 'amber',
};

const inr = (value: number, digits = 2) =>
  `₹${value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

/** "Compared with GLM 5: about ₹33.91 less per 100 replies (79% cheaper)". */
const comparison = (chosen: AIModelOption, current: AIModelOption) => {
  const diff = current.est_inr_per_100_replies - chosen.est_inr_per_100_replies;
  if (Math.abs(diff) < 0.005) return null;
  const pct = Math.round((Math.abs(diff) / current.est_inr_per_100_replies) * 100);
  return diff > 0
    ? `about ${inr(diff)} less per 100 replies (${pct}% cheaper)`
    : `about ${inr(-diff)} more per 100 replies (${pct}% more expensive)`;
};

/**
 * Choose the AI model for WhatsApp replies. Each card shows the price, a typical cost per
 * 100 replies, speed, what the model is good for and what to watch out for.
 */
export const AIModelPicker: React.FC<{
  isDark: boolean;
  catalog: AIModelCatalog;
  /** The chosen model id; null = system default. */
  value: string | null | undefined;
  onChange: (modelId: string) => void;
  disabled?: boolean;
}> = ({ isDark, catalog, value, onChange, disabled }) => {
  const t = tone(isDark);
  const selectedId = value || catalog.default_model_id;
  const selected = catalog.models.find((m) => m.id === selectedId);
  const current = catalog.models.find((m) => m.id === catalog.effective_model_id);
  const compare = selected && current && selected.id !== current.id ? comparison(selected, current) : null;

  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="AI model for WhatsApp replies" className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {catalog.models.map((m) => {
          const on = m.id === selectedId;
          return (
            <label
              key={m.id}
              className={cn(
                'relative flex flex-col gap-3 p-4 rounded-2xl border-[1.5px] cursor-pointer transition-colors',
                disabled && 'opacity-60 cursor-not-allowed',
                on
                  ? (isDark ? 'border-white bg-neutral-900 ring-[3px] ring-white/15' : 'border-[#0A0A0A] bg-white ring-[3px] ring-black/10')
                  : (isDark ? 'border-neutral-800 bg-neutral-950 hover:border-neutral-600' : 'border-[#E5E5E5] bg-white hover:border-[#A3A3A3]'),
              )}
            >
              <input
                type="radio"
                name="ai-model"
                value={m.id}
                checked={on}
                disabled={disabled}
                onChange={() => onChange(m.id)}
                className="sr-only"
              />

              {/* Name, provider, badges, selection mark */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={cn('m-0 text-[15px] font-extrabold tracking-[-0.01em]', t.text)}>{m.name}</p>
                  <p className={cn('m-0 text-xs font-semibold', t.hint)}>{m.provider}</p>
                </div>
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex-none w-[22px] h-[22px] rounded-full border-[1.5px] flex items-center justify-center',
                    on
                      ? (isDark ? 'bg-white border-white text-black' : 'bg-[#0A0A0A] border-[#0A0A0A] text-white')
                      : (isDark ? 'border-neutral-600' : 'border-[#D4D4D4]'),
                  )}
                >
                  {on && <Check size={13} strokeWidth={3} />}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <StatusPill isDark={isDark} tone={BADGE_TONE[m.badge] || 'soft'}>{m.badge}</StatusPill>
                {m.is_default && <StatusPill isDark={isDark} tone="out">Default</StatusPill>}
                {m.id === catalog.effective_model_id && <StatusPill isDark={isDark} tone="out">In use</StatusPill>}
              </div>

              <p className={cn('m-0 text-[13px] leading-[1.5]', t.muted)}>{m.summary}</p>

              {/* Price */}
              <div className={cn('rounded-xl px-3 py-2.5 flex flex-col gap-0.5', t.soft)}>
                <span className={cn('text-[18px] font-extrabold leading-tight', t.text)}>
                  ≈ {inr(m.est_inr_per_100_replies)}
                  <span className={cn('text-xs font-semibold ml-1', t.muted)}>per 100 replies</span>
                </span>
                <span className={cn('text-[11.5px]', t.hint)}>
                  {inr(m.inr_per_1m.input, 1)} input · {inr(m.inr_per_1m.output, 1)} output per 1M tokens
                  {' '}(${m.usd_per_1m.input.toFixed(2)} / ${m.usd_per_1m.output.toFixed(2)})
                </span>
              </div>

              <span className={cn('flex items-center gap-1.5 text-xs font-bold', t.muted)}>
                <Gauge size={13} aria-hidden="true" /> {m.speed}
              </span>

              <ul className={cn('m-0 pl-4 flex flex-col gap-1 text-[12.5px] leading-[1.45] list-disc', t.text)}>
                {m.good_for.map((g) => <li key={g}>{g}</li>)}
              </ul>

              <p className={cn('m-0 flex items-start gap-1.5 text-[12px] leading-[1.45]', isDark ? 'text-amber-300' : 'text-[#92400E]')}>
                <AlertTriangle size={13} className="mt-0.5 flex-none" aria-hidden="true" /> {m.watch_out}
              </p>
            </label>
          );
        })}
      </div>

      {compare && selected && current && (
        <p role="status" className={cn('m-0 px-3.5 py-2.5 rounded-xl border text-[13px] font-semibold', t.border, t.soft, t.text)}>
          Switching from {current.name} to {selected.name}: {compare}. Save to apply it to new replies.
        </p>
      )}

      <Hint isDark={isDark}>
        {catalog.estimate_basis} Prices: {catalog.price_source}; 1 USD = ₹{catalog.usd_inr_rate.toFixed(2)} ({catalog.usd_inr_rate_date}).
      </Hint>
    </div>
  );
};
