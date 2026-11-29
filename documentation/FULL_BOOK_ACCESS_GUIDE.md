# How to Access and Read a Complete Scripture From Starting to Ending

In **SANATANA DHARMA**, every scripture is structured hierarchically:
$$\text{Scripture} \longrightarrow \text{Editions} \longrightarrow \text{Chapters} \longrightarrow \text{Verses/Passages} \longrightarrow \text{Multilingual Translations}$$

This guide explains the three primary methods to access, read, and export an entire book from the very first verse to the final conclusion.

---

## Method 1: Continuous Reading in the Web App (Chapter by Chapter)

The platform’s Multilingual Reader is designed for seamless sequential reading:

1. **Navigate to the Scripture**:
   - Go to [http://localhost:3000/scriptures](http://localhost:3000/scriptures) and select a scripture (e.g. **Bhagavad Gita** or **Isha Upanishad**).
2. **Start at Chapter 1**:
   - Click **"Start Reading (Chapter 1)"** on the scripture page or go directly to:
     - **Bhagavad Gita Chapter 1**: `http://localhost:3000/scriptures/bhagavad-gita/chapter/1`
     - **Isha Upanishad Complete**: `http://localhost:3000/scriptures/isha-upanishad/chapter/1`
3. **Sequential Reading**:
   - Read each verse in your preferred script (**Devanagari**, **Telugu**, or **Romanized IAST**) alongside translations in **Sanskrit**, **Telugu**, **Hindi**, and **English**.
   - Listen to verse-by-verse chanting using the audio player.
4. **Advance to Next Chapter**:
   - At the bottom of each chapter, click the **"Next Chapter (Ch. X)"** button to advance sequentially until the final chapter is reached.
5. **Jump to Any Chapter**:
   - Use the **Chapter Dropdown** in the header to jump to any chapter from Chapter 1 to Chapter 18 at any time.

---

## Method 2: Retrieve the Entire Book via API (`/api/v1/scriptures/:slug/full`)

If you want the entire book data (all chapters, verses, transliterations, word-by-word meanings, and multilingual translations) in a single structured JSON response:

### Endpoint
```http
GET http://localhost:5000/api/v1/scriptures/:slug/full
```

### Examples
- **Bhagavad Gita (All 18 Chapters)**:
  ```bash
  curl http://localhost:5000/api/v1/scriptures/bhagavad-gita/full
  ```
- **Isha Upanishad (All 18 Mantras)**:
  ```bash
  curl http://localhost:5000/api/v1/scriptures/isha-upanishad/full
  ```

### Sample Response Structure
```json
{
  "success": true,
  "data": {
    "scripture": {
      "title": "Bhagavad Gita",
      "sanskritTitle": "श्रीमद्भगवद्गीता",
      "slug": "bhagavad-gita",
      "totalChapters": 18,
      "totalPassages": 700
    },
    "totalChapters": 18,
    "totalPassages": 700,
    "chapters": [
      {
        "chapterNumber": 1,
        "title": "Arjuna Vishada Yoga",
        "sanskritTitle": "अर्जुनविषादयोगः",
        "passages": [
          {
            "passageNumber": 1,
            "displayReference": "BG 1.1",
            "sanskritText": "धृतराष्ट्र उवाच । धर्मक्षेत्रे कुरुक्षेत्रे...",
            "transliteration": "dhṛtarāṣṭra uvāca | dharmakṣetre kurukṣetre...",
            "translations": [
              { "language": "en", "translatedText": "Dhritarashtra said...", "translator": "Dr. S. Radhakrishnan" },
              { "language": "te", "translatedText": "ధృతరాష్ట్రుడు పలికెను...", "translator": "గీతా ప్రెస్ గోరఖ్‌పూర్" },
              { "language": "hi", "translatedText": "धृतराष्ट्र बोले...", "translator": "गीताप्रेस गोरखपुर" }
            ]
          }
        ]
      }
    ]
  }
}
```

---

## Method 3: Ingesting Any Complete Scripture via Bulk Importer

To import a complete classical book from open digital Sanskrit archives (such as GRETIL, Muktabodha, or SanskritDocuments.org) from starting to ending:

1. Prepare a JSON file with the book structure (e.g. `my-scripture.json`):
   ```json
   {
     "scripture": {
       "title": "Katha Upanishad",
       "slug": "katha-upanishad",
       "sanskritTitle": "कठोपनिषद्",
       "transliteratedTitle": "Kaṭhopaniṣad",
       "categorySlug": "upanishads",
       "totalChapters": 2,
       "totalPassages": 119
     },
     "chapters": [
       {
         "chapterNumber": 1,
         "title": "First Valli",
         "sanskritTitle": "प्रथमा वल्ली",
         "passages": [
           {
             "passageNumber": 1,
             "sanskritText": "ॐ उशन् ह वै वाजश्रवसः सर्ववेदसं ददौ...",
             "transliteration": "om uśan ha vai vājaśravasaḥ...",
             "translations": [
               { "language": "en", "translatedText": "Desirous of heavenly fruits, Vajashravasa gave away all his possessions...", "translator": "Swami Gambhirananda" }
             ]
           }
         ]
       }
     ]
   }
   ```

2. Run the ingestion script:
   ```bash
   node scripts/ingest-book.js path/to/my-scripture.json
   ```
   The entire book will be validated, indexed, and published immediately in the library and reader.
