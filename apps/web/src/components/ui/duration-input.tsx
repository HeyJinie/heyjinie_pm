'use client';

import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { formatMinutes, toMinutes, type DurationUnit } from '@/lib/duration';

/** A number plus a unit (minutes, hours or working days), so nobody has to guess. */
export function DurationInput({
  value,
  unit,
  onValueChange,
  onUnitChange,
}: {
  value: string;
  unit: DurationUnit;
  onValueChange: (value: string) => void;
  onUnitChange: (unit: DurationUnit) => void;
}) {
  const minutes = toMinutes(value, unit);
  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <Input
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          inputMode="decimal"
          aria-label="Time spent"
          className="w-20"
        />
        <Select
          value={unit}
          onChange={(event) => onUnitChange(event.target.value as DurationUnit)}
          aria-label="Unit"
          className="w-36"
        >
          <option value="minutes">minutes</option>
          <option value="hours">hours</option>
          <option value="days">days (8 h)</option>
        </Select>
      </div>
      {minutes !== null && minutes > 0 ? (
        <p className="text-xs text-muted-foreground">= {formatMinutes(minutes)}</p>
      ) : null}
    </div>
  );
}
