# Content schema (مخطط المحتوى)

All educational content lives in `content/` as static JSON. The website never invents content: everything shown in a lesson comes from these files, and every file here must be derived **only** from the Google Drive sources listed in `sources/manifest.json`.

```
content/
  drive.config.json          Drive root folder + excluded folders
  index.json                 list of subject ids (order = display order)
  <subjectId>/
    subject.json             subject metadata, sources, units, lesson list
    lessons/<lessonId>.json  one file per lesson
```

Validate with: `node scripts/validate-content.mjs` (must print 0 errors).

---

## 1. Golden rules for authors (human or AI)

1. **Only the Drive files.** No internet, no outside knowledge presented as reference content. No invented definitions, rules, questions or answers.
2. **Cite everything.** Every block, glossary item, "don't forget" item and question carries `src` (see §4). Page numbers are the PDF page index (1-based) as seen in a PDF viewer; for slides use the slide number.
3. **Missing info:** if something is needed but not in the sources, use a `note` block with `variant: "missing"` and say: «هذه المعلومة غير متوفرة في المرجع.» — never fill the gap from memory.
4. **Conflicts:** if two files disagree, add a `note` block with `variant: "conflict"` showing both statements and both sources. Do not pick one silently. Also list it in `subject.json → conflicts`.
5. **Illustrative examples you add** (to aid understanding) must be marked `"authored": true` and must not introduce new facts/rules — they only re-apply what the source states.
6. **Exam emphasis** (`note` with `variant: "exam"`) only when the source supports it (past exams, quizzes, "important" marks, review guides in the Drive).
7. **Completeness over brevity:** cover every point in the source pages for that lesson, large or small.

---

## 2. `index.json`

```json
{ "subjects": ["python1", "datascience", "calculus1", "evolve2"] }
```

## 3. `subject.json`

```json
{
  "id": "python1",
  "title": "برمجة بايثون 1",
  "lang": "ar",                     // "ar" (RTL, Arabic UI) or "en" (LTR English UI + optional Arabic translation)
  "icon": "code",                   // icon name from js/icons.js
  "color": "#6366f1",               // accent color
  "description": "…",               // 1–2 sentences, from the sources
  "driveFolder": "برمجة بايثون 1",
  "sources": [                      // every Drive file used by this subject
    { "id": "py-l1", "name": "CS1011-Lecture1-Study-Guide.pdf", "path": "برمجة بايثون 1/شروحات للشابتر/CS1011-Lecture1-Study-Guide.pdf", "url": "https://drive.google.com/file/d/…/view", "kind": "guide" }
  ],
  "units": [
    { "id": "u1", "title": "الوحدة 1: مقدمة", "lessons": ["l01", "l02"] }
  ],
  "lessons": [
    { "id": "l01", "unitId": "u1", "title": "…", "minutes": 25, "summary": "one line", "status": "ready" }   // status: "ready" | "pending"
  ],
  "conflicts": [ { "text": "…", "sources": [ {"file":"a","page":3}, {"file":"b","page":9} ] } ]
}
```

`kind` ∈ `book | guide | summary | slides | quiz | exam | solutions | map | other`.

## 4. Source reference `src`

```json
{ "file": "py-l1", "page": 4 }            // single page
{ "file": "py-l1", "page": "4-6" }        // range
{ "file": "py-l1", "page": 4, "unit": "Lecture 1" }
```
`file` must be an `id` from `subject.sources`. `src` may also be an array of these.

## 5. Lesson file

```json
{
  "id": "l01",
  "subjectId": "python1",
  "title": "…",
  "intro": [ Block ],
  "sections": [
    { "id": "s1", "title": "…", "blocks": [ Block ], "check": [ Question ] }   // check = "اختبر فهمك" (2–4 short questions)
  ],
  "summary": [ Block ],
  "glossary": [ { "term": "Variable", "def": "…", "ar": "optional translation (English subjects)", "src": {…} } ],
  "dontForget": [ { "text": "…", "src": {…} } ],
  "questions": [ Question ],          // lesson quiz bank: aim for 15–30, all types, mixed difficulty
  "flashcards": [ { "front": "…", "back": "…", "src": {…} } ]   // optional extra cards (glossary is auto-turned into cards)
}
```

For **English subjects** (`lang: "en"`) every text field may carry an Arabic translation in a sibling field named `ar` (blocks: `ar`; list items: `itemsAr`; table: `rowsAr`; questions: `qAr`, `explainAr`; glossary: `ar`). Translations are *translations* of the same text, nothing more.

### Inline formatting (inside any text string)
- `**bold**`, `` `code` ``, `==highlight==`, line breaks with `\n`.
- Math: wrap in `$…$` → rendered LTR in a math style (use Unicode: `x²`, `√x`, `∫`, `lim_{x→a}` written as `lim(x→a)`, `≤ ≥ ≠ ∞ π`, fractions as `(a)/(b)` or `a/b`).

### Blocks
| type | fields |
|---|---|
| `p` | `text` |
| `h` | `text` (sub-heading inside a section) |
| `list` | `items: [text]`, `ordered?: bool` |
| `def` | `term`, `text` (definition) |
| `example` | `title?`, `text?`, `code?`, `lang?`, `output?`, `explain` , `authored?` |
| `code` | `code`, `lang` (default python), `output?`, `caption?` |
| `math` | `text` (one formula / derivation line per `\n`) , `caption?` |
| `note` | `variant`: `info` \| `important` \| `exam` \| `tip` \| `warning` \| `missing` \| `conflict`, `text`, `title?` |
| `table` | `headers: [text]`, `rows: [[text]]`, `caption?` |
| `image` | `file` (path under `content/<subjectId>/img/`), `alt`, `caption?` |
| `diagram` | see below |

Every block may carry `src`.

### Diagrams (`type: "diagram"`) — interactive; click an element to see its explanation
| kind | fields |
|---|---|
| `flow` | `title`, `steps: [{label, detail}]` — animated step-by-step flowchart |
| `cycle` | `title`, `steps: [{label, detail}]` — circular process |
| `mindmap` | `title`, `center`, `branches: [{label, detail, children?: [{label, detail}]}]` |
| `timeline` | `title`, `events: [{label, when?, detail}]` |
| `compare` | `title`, `columns: [text]`, `rows: [{label, cells: [text]}]` — visual comparison |
| `hierarchy` | `title`, `root: {label, detail, children: [...]}` — tree |
| `cards` | `title`, `items: [{label, detail, icon?}]` — click-to-reveal concept cards |

### Questions
Common fields: `id` (unique in lesson, e.g. `q1`), `type`, `difficulty` (1 easy, 2 medium, 3 hard), `skill` (`recall` | `understanding` | `applied`), `explain` (why the answer is right), `src`.

| type | fields |
|---|---|
| `mcq` | `q`, `options: [text]`, `answer: index`, `whyWrong?: {"<index>": "why this option is wrong"}` |
| `tf` | `q`, `answer: true/false`, `whyWrong?: "explain the misconception"` |
| `fill` | `q` containing `____`, `answers: [accepted strings]` (case/space-insensitive match) |
| `match` | `q?`, `pairs: [{left, right}]` (3–6 pairs) |
| `order` | `q`, `items: [text in the CORRECT order]` (3–7 items) |
| `short` | `q`, `answer` (model answer), `keywords: [key terms]` — student self-grades after seeing the model answer |

Questions that come verbatim (or nearly) from a quiz/exam in the Drive should add `"origin": "quiz"` or `"origin": "exam"`.
