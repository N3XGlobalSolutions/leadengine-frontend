import React from 'react';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import { Input, Select, SmallLabel, TechTag, tone } from '../ui/kit';
import { cn } from '../../../utils/cn';

/** Fill {{1}}, {{2}}... in a template body. */
export const fillTemplate = (body: string, params: string[]): string =>
  (body || '').replace(/\{\{(\d+)\}\}/g, (match, n) => {
    const value = params[parseInt(n, 10) - 1];
    return value ? value : match;
  });

/** Sample values used for the preview. */
export const sampleParams = (params: string[]): string[] =>
  params.map((p) => (p || '').replace(/\{\{name\}\}/g, 'Priya').replace(/\{\{phone\}\}/g, '+919876543210'));

interface Props {
  count: number;
  values: string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
}

/** Map each template variable to the lead's name, phone or fixed text. */
export const TemplateParamEditor: React.FC<Props> = ({ count, values, onChange, disabled }) => {
  const { isDark } = useAdminTheme();
  const t = tone(isDark);

  const setValue = (index: number, value: string) => {
    const next = Array.from({ length: count }, (_, i) => values[i] || '');
    next[index] = value;
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <SmallLabel isDark={isDark}>Template variables</SmallLabel>
      {Array.from({ length: count }, (_, i) => {
        const value = values[i] || '';
        const mode = value === '{{name}}' ? 'name' : value === '{{phone}}' ? 'phone' : 'custom';
        return (
          <div key={i} className="grid grid-cols-[3rem_10rem_1fr] gap-2 items-center">
            <TechTag isDark={isDark} className="text-center">{`{{${i + 1}}}`}</TechTag>
            <Select
              isDark={isDark}
              className="h-9 text-[12.5px]"
              value={mode}
              disabled={disabled}
              aria-label={`Variable ${i + 1} source`}
              onChange={(e) => setValue(i, e.target.value === 'name' ? '{{name}}' : e.target.value === 'phone' ? '{{phone}}' : '')}
            >
              <option value="name">Lead name</option>
              <option value="phone">Lead phone</option>
              <option value="custom">Fixed text</option>
            </Select>
            {mode === 'custom' ? (
              <Input
                isDark={isDark}
                className="h-9"
                value={value}
                disabled={disabled}
                aria-label={`Variable ${i + 1} text`}
                onChange={(e) => setValue(i, e.target.value)}
                placeholder="Text for every lead"
              />
            ) : (
              <span className={cn('text-[12.5px]', t.hint)}>
                {mode === 'name' ? 'Uses each lead’s name (“there” if missing)' : 'Uses each lead’s phone number'}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};
