/**
 * Shared hierarchical unit label mapping for Sanskrit epics and flat scriptures.
 * Maps level-1 section types (Kanda -> Sarga, Parva -> Adhyaya) cleanly without
 * duplicating conditional UI logic across overview and reader pages.
 */
export function getEpicUnitLabels(sectionType, slug = '') {
  if (sectionType === 'Kanda') {
    if (slug === 'paraskara-grihyasutra') {
      return {
        sectionType: 'Kanda',
        sectionPlural: 'Kandas',
        unitSingular: 'Kandika',
        unitPlural: 'Kandikas',
        unitShort: 'Kan.',
        readAction: 'Read Kandika',
      };
    }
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
    if (slug === 'kautilya-arthashastra') {
      return {
        sectionType: 'Adhikarana',
        sectionPlural: 'Adhikaranas',
        unitSingular: 'Adhyaya',
        unitPlural: 'Adhyayas',
        unitShort: 'Adhy.',
        readAction: 'Read Adhyaya',
      };
    }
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

  if (sectionType === 'Skandha') {
    return {
      sectionType: 'Skandha',
      sectionPlural: 'Skandhas',
      unitSingular: 'Adhyaya',
      unitPlural: 'Adhyayas',
      unitShort: 'Adhy.',
      readAction: 'Read Adhyaya',
    };
  }

  if (sectionType === 'Volume') {
    return {
      sectionType: 'Samhita',
      sectionPlural: 'Samhitas',
      unitSingular: 'Adhyaya',
      unitPlural: 'Adhyayas',
      unitShort: 'Adhy.',
      readAction: 'Read Adhyaya',
    };
  }

  if (sectionType === 'Part') {
    if (slug === 'panini-ashtadhyayi' || slug === 'purva-mimamsa-sutras' || slug === 'brahma-sutras') {
      return {
        sectionType: 'Adhyaya',
        sectionPlural: 'Adhyayas',
        unitSingular: 'Pada',
        unitPlural: 'Padas',
        unitShort: 'Pada',
        readAction: 'Read Pada',
      };
    }
    if (slug === 'nyaya-sutras' || slug === 'vaisheshika-sutras') {
      return {
        sectionType: 'Adhyaya',
        sectionPlural: 'Adhyayas',
        unitSingular: 'Ahnika',
        unitPlural: 'Ahnikas',
        unitShort: 'Ahnika',
        readAction: 'Read Ahnika',
      };
    }
    if (slug === 'yajnavalkya-smriti') {
      return {
        sectionType: 'Adhyaya',
        sectionPlural: 'Adhyayas',
        unitSingular: 'Prakarana',
        unitPlural: 'Prakaranas',
        unitShort: 'Prak.',
        readAction: 'Read Prakarana',
      };
    }
    if (slug === 'narada-smriti') {
      return {
        sectionType: 'Part',
        sectionPlural: 'Parts',
        unitSingular: 'Title',
        unitPlural: 'Titles',
        unitShort: 'Title',
        readAction: 'Read Title',
      };
    }
    return {
      sectionType: 'Part',
      sectionPlural: 'Parts',
      unitSingular: 'Adhyaya',
      unitPlural: 'Adhyayas',
      unitShort: 'Adhy.',
      readAction: 'Read Adhyaya',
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
