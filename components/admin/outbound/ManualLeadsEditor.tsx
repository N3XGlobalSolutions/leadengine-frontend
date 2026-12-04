import React, { useState } from 'react';
import { Plus, Trash2, ClipboardList } from 'lucide-react';
import { Button, IconButton, Input, Textarea, Hint, tone } from '../ui/kit';
import { cn } from '../../../utils/cn';
import type { ManualLeadInput, ManualLeadsResult } from '../../../types/outbound';

export interface ManualLeadRow extends ManualLeadInput {
  id: string;
}

let rowSeq = 0;
export const newManualRow = (name = '', phone = ''): ManualLeadRow => ({ id: `row-${++rowSeq}`, name, phone });

/** Rows that have a phone number, ready to send to the API. */
export const filledManualLeads = (rows: ManualLeadRow[]): ManualLeadInput[] =>
  rows
    .filter((r) => r.phone.trim())
    .map((r) => ({ name: (r.name || '').trim() || undefined, phone: r.phone.trim() }));

/** Light client-side check; the server does the real phone validation. */
const looksLikePhone = (phone: string) => (phone.match(/\d/g) || []).length >= 7;

/** Parse pasted lines: "Name, phone", "Name<TAB>phone", "phone, Name" or just "phone". */
export const parsePastedLeads = (text: string): ManualLeadRow[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/[,\t;|]/).map((p) => p.trim()).filter(Boolean);
      if (parts.length === 1) return newManualRow('', parts[0]);
      const phoneIdx = parts.findIndex(looksLikePhone);
      if (phoneIdx === -1) return newManualRow(parts[0], parts.slice(1).join(' '));
      const name = parts.filter((_, i) => i !== phoneIdx).join(' ');
      return newManualRow(name, parts[phoneIdx]);
    });

/**
 * Editable list of leads typed in by hand (name optional, phone required),
 * with a "paste a list" box for adding many at once.
 */
export const ManualLeadsEditor: React.FC<{
  isDark: boolean;
  rows: ManualLeadRow[];
  onChange: (rows: ManualLeadRow[]) => void;
  max: number;
  disabled?: boolean;
}> = ({ isDark, rows, onChange, max, disabled }) => {
  const t = tone(isDark);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const filled = rows.filter((r) => r.phone.trim()).length;
  const update = (id: string, patch: Partial<ManualLeadRow>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const remove = (id: string) => {
    const next = rows.filter((r) => r.id !== id);
    onChange(next.length ? next : [newManualRow()]);
  };

  const addPasted = () => {
    const parsed = parsePastedLeads(pasteText);
    if (!parsed.length) return;
    const kept = rows.filter((r) => r.phone.trim() || (r.name || '').trim());
    onChange([...kept, ...parsed].slice(0, max));
    setPasteText('');
    setPasteOpen(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className={cn('rounded-xl border overflow-hidden', t.border)}>
        <div className={cn('grid grid-cols-[1fr_1fr_40px] gap-2 px-3 py-2 text-[11.5px] font-bold tracking-[0.06em] uppercase', t.subtle, t.hint)}>
          <span>Name <span className="normal-case tracking-normal font-medium">(optional)</span></span>
          <span>Phone number</span>
          <span className="sr-only">Remove</span>
        </div>
        <div className="flex flex-col gap-2 p-3 max-h-[360px] overflow-y-auto">
          {rows.map((row, i) => {
            const bad = row.phone.trim() !== '' && !looksLikePhone(row.phone);
            return (
              <div key={row.id} className="grid grid-cols-[1fr_1fr_40px] gap-2 items-start">
                <Input isDark={isDark} value={row.name || ''} placeholder="Priya Sharma" aria-label={`Lead ${i + 1} name`}
                  disabled={disabled} className="h-10" onChange={(e) => update(row.id, { name: e.target.value })} />
                <Input isDark={isDark} value={row.phone} placeholder="+91 98765 43210" aria-label={`Lead ${i + 1} phone`}
                  inputMode="tel" invalid={bad} disabled={disabled} className="h-10 font-techmono"
                  onChange={(e) => update(row.id, { phone: e.target.value })} />
                <IconButton isDark={isDark} label={`Remove lead ${i + 1}`} disabled={disabled} onClick={() => remove(row.id)}>
                  <Trash2 size={15} />
                </IconButton>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button isDark={isDark} variant="secondary" className="min-h-[38px]" disabled={disabled || rows.length >= max}
          onClick={() => onChange([...rows, newManualRow()])}>
          <Plus size={15} /> Add row
        </Button>
        <Button isDark={isDark} variant="ghost" className="min-h-[38px]" disabled={disabled} onClick={() => setPasteOpen((v) => !v)}>
          <ClipboardList size={15} /> {pasteOpen ? 'Close paste box' : 'Paste a list'}
        </Button>
        <span className={cn('ml-auto text-[12.5px] font-semibold', t.muted)}>{filled} lead{filled === 1 ? '' : 's'} · max {max}</span>
      </div>

      {pasteOpen && (
        <div className={cn('flex flex-col gap-2 p-3 rounded-xl border', t.border, t.soft)}>
          <Textarea isDark={isDark} rows={5} value={pasteText} onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Priya Sharma, +91 98765 43210\nRahul, 9123456780\n+14155552671'} aria-label="Paste leads, one per line" />
          <div className="flex items-center justify-between gap-2">
            <Hint isDark={isDark}>One lead per line: “Name, phone” or just the phone. Copy straight from Excel works too.</Hint>
            <Button isDark={isDark} variant="primary" className="min-h-[38px]" disabled={!pasteText.trim()} onClick={addPasted}>
              Add to list
            </Button>
          </div>
        </div>
      )}

      <Hint isDark={isDark}>Numbers without a country code are treated as Indian (+91). Invalid numbers and duplicates are skipped and listed after saving.</Hint>
    </div>
  );
};

/** Summary shown after manual leads are saved: how many were added, and which were skipped and why. */
export const ManualLeadsResultView: React.FC<{ isDark: boolean; result: ManualLeadsResult }> = ({ isDark, result }) => {
  const t = tone(isDark);
  const skipped = [...result.invalid, ...result.duplicates];
  return (
    <div className={cn('flex flex-col gap-2 p-3.5 rounded-xl border text-[13px]', t.border, t.soft)}>
      <p className={cn('m-0 font-bold', t.text)}>
        {result.added} lead{result.added === 1 ? '' : 's'} added
        {skipped.length > 0 && <span className={cn('font-semibold', t.muted)}> · {skipped.length} skipped</span>}
      </p>
      {skipped.length > 0 && (
        <ul className={cn('m-0 pl-4 flex flex-col gap-0.5 max-h-40 overflow-y-auto', t.muted)}>
          {skipped.map((s, i) => (
            <li key={i}><span className="font-techmono">{s.phone}</span>{s.name ? ` (${s.name})` : ''}: {s.reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
};
