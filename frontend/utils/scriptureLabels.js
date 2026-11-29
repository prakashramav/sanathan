/**
 * Shared hierarchical unit label mapping for Sanskrit epics and flat scriptures.
 * Maps level-1 section types (Kanda -> Sarga, Parva -> Adhyaya) cleanly without
 * duplicating conditional UI logic across overview and reader pages.
 */
export function getEpicUnitLabels(sectionType) {
  if (sectionType === 'Kanda') {
    return {
      sectionType: 'Kanda',
      sectionPlural: 'Kandas',
      unitSingular: 'Sarga',
      unitPlural: 'Sargas',
      unitShort: 'Sarga',
      readAction: 'Read Sarga',
    };
  }

  if (sectionType === 'Parva') {
    return {
      sectionType: 'Parva',
      sectionPlural: 'Parvas',
      unitSingular: 'Adhyaya',
      unitPlural: 'Adhyayas',
      unitShort: 'Adhyaya',
      readAction: 'Read Adhyaya',
    };
  }

  if (sectionType === 'Mandala') {
    return {
      sectionType: 'Mandala',
      sectionPlural: 'Mandalas',
      unitSingular: 'Sukta',
      unitPlural: 'Suktas',
      unitShort: 'Sukta',
      readAction: 'Read Sukta',
    };
  }

  if (sectionType === 'Book') {
    return {
      sectionType: 'Kanda',
      sectionPlural: 'Kandas',
      unitSingular: 'Sukta',
      unitPlural: 'Suktas',
      unitShort: 'Sukta',
      readAction: 'Read Sukta',
    };
  }

  if (sectionType === 'Ashtaka') {
    return {
      sectionType: 'Part',
      sectionPlural: 'Parts',
      unitSingular: 'Section',
      unitPlural: 'Sections',
      unitShort: 'Sec.',
      readAction: 'Read Section',
    };
  }

  return {
    sectionType: sectionType || 'Chapter',
    sectionPlural: sectionType ? `${sectionType}s` : 'Chapters',
    unitSingular: 'Chapter',
    unitPlural: 'Chapters',
    unitShort: 'Ch.',
    readAction: sectionType ? `Open ${sectionType}` : null,
  };
}
