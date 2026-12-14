/**
 * Shared hierarchical unit label mapping for Sanskrit epics and flat scriptures.
 * Maps level-1 section types (Kanda -> Sarga, Parva -> Adhyaya) cleanly without
 * duplicating conditional UI logic across overview and reader pages.
 */
const SLUG_UNIT_OVERRIDES = {
  'satapatha-brahmana': { sectionType: 'Kanda', sectionPlural: 'Kandas', unitSingular: 'Adhyaya', unitPlural: 'Adhyayas', unitShort: 'Adhy.', readAction: 'Read Adhyaya' },
  'taittiriya-brahmana': { sectionType: 'Ashtaka', sectionPlural: 'Ashtakas', unitSingular: 'Prapathaka', unitPlural: 'Prapathakas', unitShort: 'Prap.', readAction: 'Read Prapathaka' },
  'jaiminiya-brahmana': { sectionType: 'Kanda', sectionPlural: 'Kandas', unitSingular: 'Section', unitPlural: 'Sections', unitShort: 'Sec.', readAction: 'Read Section' },
  'charaka-samhita': { sectionType: 'Sthana', sectionPlural: 'Sthanas', unitSingular: 'Adhyaya', unitPlural: 'Adhyayas', unitShort: 'Adhy.', readAction: 'Read Adhyaya' },
  'kasyapa-samhita-ayurveda': { sectionType: 'Sthana', sectionPlural: 'Sthanas', unitSingular: 'Adhyaya', unitPlural: 'Adhyayas', unitShort: 'Adhy.', readAction: 'Read Adhyaya' },
  'bhela-samhita': { sectionType: 'Sthana', sectionPlural: 'Sthanas', unitSingular: 'Adhyaya', unitPlural: 'Adhyayas', unitShort: 'Adhy.', readAction: 'Read Adhyaya' },
  'ashtanga-sangraha': { sectionType: 'Sthana', sectionPlural: 'Sthanas', unitSingular: 'Adhyaya', unitPlural: 'Adhyayas', unitShort: 'Adhy.', readAction: 'Read Adhyaya' },
  'aitareya-brahmana': { sectionType: 'Panchika', sectionPlural: 'Panchikas', unitSingular: 'Adhyaya', unitPlural: 'Adhyayas', unitShort: 'Adhy.', readAction: 'Read Adhyaya' },
  'aitareya-aranyaka': { sectionType: 'Aranyaka', sectionPlural: 'Aranyakas', unitSingular: 'Adhyaya', unitPlural: 'Adhyayas', unitShort: 'Adhy.', readAction: 'Read Adhyaya' },
  'patanjali-mahabhashya': { sectionType: 'Adhyaya', sectionPlural: 'Adhyayas', unitSingular: 'Pada', unitPlural: 'Padas', unitShort: 'Pada', readAction: 'Read Pada' },
  'sarngadhara-samhita': { sectionType: 'Khanda', sectionPlural: 'Khandas', unitSingular: 'Adhyaya', unitPlural: 'Adhyayas', unitShort: 'Adhy.', readAction: 'Read Adhyaya' },
  'bhavaprakasha': { sectionType: 'Khanda', sectionPlural: 'Khandas', unitSingular: 'Adhyaya', unitPlural: 'Adhyayas', unitShort: 'Adhy.', readAction: 'Read Adhyaya' },
  'panchatantra': { sectionType: 'Tantra', sectionPlural: 'Tantras', unitSingular: 'Katha', unitPlural: 'Kathas', unitShort: 'Katha', readAction: 'Read Katha' },
  'hitopadesha': { sectionType: 'Book', sectionPlural: 'Books', unitSingular: 'Katha', unitPlural: 'Kathas', unitShort: 'Katha', readAction: 'Read Katha' },
  'narayaniyam': { sectionType: 'Dashakam', sectionPlural: 'Dashakams', unitSingular: 'Dashakam', unitPlural: 'Dashakams', unitShort: 'Dash.', readAction: 'Read Dashakam' },
  'sri-rudram': { sectionType: 'Prashna', sectionPlural: 'Prashnas', unitSingular: 'Anuvaka', unitPlural: 'Anuvakas', unitShort: 'Anu.', readAction: 'Read Anuvaka' },
  'shiva-sutras': { sectionType: 'Unmesha', sectionPlural: 'Unmeshas', unitSingular: 'Unmesha', unitPlural: 'Unmeshas', unitShort: 'Unm.', readAction: 'Read Unmesha' },
  'pratyabhijnahridayam': { sectionType: 'Sutra', sectionPlural: 'Sutras', unitSingular: 'Sutra', unitPlural: 'Sutras', unitShort: 'Sutra', readAction: 'Read Sutra' },
  'naishadhiyacharita': { sectionType: 'Sarga', sectionPlural: 'Sargas', unitSingular: 'Sarga', unitPlural: 'Sargas', unitShort: 'Sarga', readAction: 'Read Sarga' },
  'abhijnanashakuntalam': { sectionType: 'Act', sectionPlural: 'Acts', unitSingular: 'Act', unitPlural: 'Acts', unitShort: 'Act', readAction: 'Read Act' },
  'amarakosha': { sectionType: 'Kanda', sectionPlural: 'Kandas', unitSingular: 'Kanda', unitPlural: 'Kandas', unitShort: 'Kanda', readAction: 'Read Kanda' },
  'aryabhatiya': { sectionType: 'Pada', sectionPlural: 'Padas', unitSingular: 'Pada', unitPlural: 'Padas', unitShort: 'Pada', readAction: 'Read Pada' },
};

export function getEpicUnitLabels(sectionType, slug = '') {
  if (slug && SLUG_UNIT_OVERRIDES[slug]) {
    return SLUG_UNIT_OVERRIDES[slug];
  }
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
    if (slug === 'padma-samhita') {
      return {
        sectionType: 'Pada',
        sectionPlural: 'Padas',
        unitSingular: 'Adhyaya',
        unitPlural: 'Adhyayas',
        unitShort: 'Adhy.',
        readAction: 'Read Adhyaya',
      };
    }
    if (slug === 'vaikhanasa-bhrigu-samhita') {
      return {
        sectionType: 'Adhikara',
        sectionPlural: 'Adhikaras',
        unitSingular: 'Adhyaya',
        unitPlural: 'Adhyayas',
        unitShort: 'Adhy.',
        readAction: 'Read Adhyaya',
      };
    }
    if (slug === 'ishvara-pratyabhijna-karika') {
      return {
        sectionType: 'Adhikara',
        sectionPlural: 'Adhikaras',
        unitSingular: 'Ahnika',
        unitPlural: 'Ahnikas',
        unitShort: 'Ahnika',
        readAction: 'Read Ahnika',
      };
    }
    if (slug === 'yoga-vasishtha') {
      return {
        sectionType: 'Prakarana',
        sectionPlural: 'Prakaranas',
        unitSingular: 'Sarga',
        unitPlural: 'Sargas',
        unitShort: 'Sarga',
        readAction: 'Read Sarga',
      };
    }
    if (['vishnudharmottara-purana', 'ganesha-purana', 'garga-samhita'].includes(slug)) {
      return {
        sectionType: 'Khanda',
        sectionPlural: 'Khandas',
        unitSingular: 'Adhyaya',
        unitPlural: 'Adhyayas',
        unitShort: 'Adhy.',
        readAction: 'Read Adhyaya',
      };
    }
    if (slug === 'kalki-purana') {
      return {
        sectionType: 'Amsa',
        sectionPlural: 'Amsas',
        unitSingular: 'Adhyaya',
        unitPlural: 'Adhyayas',
        unitShort: 'Adhy.',
        readAction: 'Read Adhyaya',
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
