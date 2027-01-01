import { Sparkles } from 'lucide-react';
import type { SongSection } from '../music/types';

export interface SectionBarProps {
  sections: SongSection[];
  activeSectionId: string;
  onSelectSection: (sectionId: string) => void;
}

export function SectionBar({
  sections,
  activeSectionId,
  onSelectSection,
}: SectionBarProps) {
  const activeSection =
    sections.find((s) => s.id === activeSectionId) ?? sections[0] ?? null;

  return (
    <section className="section-bar" aria-label="Song sections">
      <div className="section-chips" role="group" aria-label="Choose section">
        {sections.map((section) => {
          const isActive = section.id === activeSection?.id;
          return (
            <button
              key={section.id}
              type="button"
              className={`section-chip${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              onClick={() => onSelectSection(section.id)}
            >
              {section.label}
            </button>
          );
        })}
      </div>

      {activeSection && (
        <div className="section-details">
          <p className="section-description">{activeSection.description}</p>
          {activeSection.tip && (
            <div className="section-tip" role="note">
              <Sparkles size={15} className="section-tip-icon" aria-hidden="true" />
              <span>{activeSection.tip}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
