import type { FluteProfile } from '../music/types';

export interface SwaraTextProps {
  label: string;
  isDevanagari?: boolean;
  className?: string;
  testId?: string;
}

/**
 * Formats a flute profile name without duplicating lengthInches when
 * profile.name already contains it (e.g. "G Base Bansuri (~25–26 in)").
 */
export function formatFluteProfileLabel(profile: FluteProfile): string {
  if (!profile.lengthInches || profile.name.includes(profile.lengthInches)) {
    return profile.name;
  }
  return `${profile.name} (${profile.lengthInches})`;
}

/**
 * Renders a swara label cleanly. For Devanagari Taar (upper-octave) notes
 * that carry the Latin combining dot above (U+0307), strips U+0307 to avoid
 * font tofu boxes in Noto Sans Devanagari and draws a crisp CSS overdot.
 */
export function SwaraText({
  label,
  isDevanagari = false,
  className,
  testId,
}: SwaraTextProps) {
  const hasTaarDot = label.includes('\u0307');
  const displayText = hasTaarDot ? label.replace(/\u0307/g, '') : label;

  const classes = [
    className,
    isDevanagari ? 'devanagari' : null,
    hasTaarDot ? 'swara-taar' : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={classes || undefined}
      data-taar={hasTaarDot ? 'true' : undefined}
      data-testid={testId}
    >
      {displayText}
    </span>
  );
}
