# PDF-Doc — Modern Web-Based PDF Toolkit

📦 **GitHub Repository:** [https://github.com/Vishnu-000/pdf-doc](https://github.com/Vishnu-000/pdf-doc)  
🌐 **Live Web Application:** [https://pdf-doc-app.web.app](https://pdf-doc-app.web.app) (also mirrored at [https://pdf-doc-8a5d7.web.app](https://pdf-doc-8a5d7.web.app))  
📋 **Implementation & Roadmap Tracker:** See [PROGRESS.md](PROGRESS.md) for full phase breakdown, test matrices, and architecture notes.

> **Current Status:** 🚀 **All 24 Tools Active & 100% In-Browser Ready**  
> Complete privacy-first PDF & Office document toolkit with zero server uploads required.  
> 🧪 **40 Unit Tests Passing** across **25 test suites** with Vitest (`tsc -b && vite build` green).

---

**PDF-Doc** is a professional, privacy-first, all-in-one PDF utility suite inspired by iLovePDF's intuitive UX. All **24 tools** execute **100% client-side in your browser** using `pdf-lib`, `pdf.js`, `jszip`, and pure TypeScript cryptography/OOXML engines—complemented by an optional **FastAPI + Redis/RQ** backend scaffold for self-hosted deployments.

## 🚀 Key Highlights & Architecture

- **Tool-Registry Pattern:** Every tool is self-contained in `frontend/src/tools/<id>/` with metadata (`id`, `name`, `category`, `icon`, `mode`), pure processing logic, unit tests, and UI options panel. The Homepage Grid, Category Filter Pills, Search Dropdown, and Header Mega-Menu are generated dynamically from `frontend/src/registry/index.ts`.
- **Universal `ToolShell` Wizard:** Standardized 4-step workflow:
  1. **Upload:** Responsive drag-and-drop zone with format and multi-file validation.
  2. **Workspace & Options:** Interactive page thumbnail grid (drag-and-drop reordering, rotation, deletion, duplication), multi-file queue, or document readiness card paired with a parameter sidebar.
  3. **Progress:** Deterministic real-time progress bar.
  4. **Result:** Success summary, output file stats, and instant download.
- **In-Browser PDF Security:** Pure TypeScript Standard Security Handler encryption (`protect-pdf`) with configurable print/copy/modify permissions, and lossless RC4/AES-128 + universal `pdfjs-dist` decryption (`unlock-pdf`).
- **In-Browser Office Conversions:**
  - **Word to PDF** (`.docx`/`.doc` headings, paragraphs, lists, tables, embedded images)
  - **Excel to PDF** (`.xlsx`/`.csv`/`.tsv` auto-sized tables & gridlines)
  - **PowerPoint to PDF** (`.pptx` 16:9 & 4:3 slides with titles, bullets, embedded graphics)
  - **PDF to Word** (layout-aware text & heading reconstruction into `.docx`)
- **Advanced PDF & Word Editor (`doc-editor`):** Interactive visual PDF canvas (click-to-edit existing text lines with whiteout masking, add text boxes, highlight, redact, freehand draw, insert images, rotate/delete pages, Find & Replace) and structured Word (`.docx`) block & table editor exporting to `.docx` or `.pdf`.
- **PDF Intelligence & Bulk Workflows:**
  - **OCR PDF:** Preserves existing text layers and applies contrast-enhanced Tesseract.js OCR on scanned pages to produce Searchable PDFs or `.txt`.
  - **Compare PDF:** Dual-document textual line diff + pixel-level visual diff generating a PDF comparison report.
  - **Batch Process PDFs:** Bulk rotate, watermark, page-number, compress, or password-protect multiple PDFs into a `.zip` archive.
  - **AI Document Chat:** BM25 + MMR + intent-aware Q&A engine with multi-passage supporting citations, Executive Briefing, Verified Findings & Metrics, Comprehensive Digest, and tailored PDF report export.
- **Polished UI/UX Design System:** Dynamic MegaMenu catalog with outside-click and `Escape` dismissal, decoupled `PageGrid` preview/select modes, and bidirectional range inputs (`1-3, 5`).
- **SEO & Web Discoverability:** Clean History API tool URLs (`/<tool-id>`) with automatic legacy hash redirects, dynamic per-route metadata, canonical URLs, Open Graph & Twitter cards, Schema.org JSON-LD (`WebSite`, `SoftwareApplication`, `WebApplication`, `BreadcrumbList`, `FAQPage`), `robots.txt`, `sitemap.xml`, `site.webmanifest`, and `og-image.png`.
- **Google & Email/Password Sign-In + Online Cloud Vault:** Optional Firebase Authentication (`src/contexts/AuthContext.tsx`) supporting Google Sign-In, Email/Password Sign-In, Account Creation, and Password Reset, paired with a per-user Cloud Vault (`src/lib/cloud-vault.ts`, `VaultModal`) backed by Firebase Storage / chunked Firestore and strict per-user `firestore.rules` and `storage.rules` so users can store repeated templates and important PDFs online and load/save them right from `ToolShell`.

---

## 🛠️ Tech Stack

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v3.4 + Lucide Icons
- **PDF & Document Engines:** `pdf-lib`, `pdfjs-dist`, `jszip`, pure TypeScript PDF crypto (`src/lib/pdf-crypto.ts`), OOXML parser/builder (`src/lib/office-utils.ts`), and dynamic SEO manager (`src/lib/seo.ts`)
- **Testing & Quality:** Vitest + TypeScript (`tsc -b`) + Oxlint
- **Optional Backend API & Queue:** FastAPI (Python 3.12) + Uvicorn + `pypdf` + Redis 7 + RQ Worker
- **Hosting & Deployment:** Firebase Hosting (`https://pdf-doc-app.web.app` & `https://pdf-doc-8a5d7.web.app`) + Docker Compose

---

## 📂 Active Tools Catalog (24 In-Browser Tools)

| Tool | Category | Mode | Features |
| :--- | :--- | :---: | :--- |
| **Merge PDF** | Organize PDF | In-Browser | Drag-and-drop multi-file ordering, merge into a single PDF |
| **Split PDF** | Organize PDF | In-Browser | Split by custom page ranges or extract all pages into a ZIP archive |
| **Remove Pages** | Organize PDF | In-Browser | Visual page selection grid; click pages to delete; synchronized range inputs |
| **Extract Pages** | Organize PDF | In-Browser | Visual thumbnail selection; export as one PDF or separate PDFs in a ZIP |
| **Organize PDF** | Organize PDF | In-Browser | Drag-and-drop thumbnail reordering, per-page rotation, duplication & deletion |
| **Batch Process PDFs** | Organize PDF | In-Browser | Bulk rotate, watermark, page-number, compress, or protect multiple PDFs to ZIP |
| **Edit PDF & Word** | Edit PDF | In-Browser | Interactive PDF text/highlight/redact/draw/image editor & `.docx` block/table editor |
| **Rotate PDF** | Edit PDF | In-Browser | Rotate 90°, 180°, or 270° clockwise / counter-clockwise across all or custom pages |
| **Page Numbers** | Edit PDF | In-Browser | Add page numbers with 6 placement anchors, customizable typography, and formats |
| **Add Watermark** | Edit PDF | In-Browser | Text watermarks with custom rotation (-90° to 90°), opacity, font size, and color |
| **Sign PDF** | Edit PDF | In-Browser | Draw, Type, or Upload signature with interactive positioning and page targeting |
| **JPG to PDF** | Convert to PDF | In-Browser | Convert JPG, PNG, and WebP images with orientation, page sizes, and margins |
| **Word to PDF** | Convert to PDF | In-Browser | Convert DOCX/DOC documents with headings, lists, tables, and embedded images |
| **Excel to PDF** | Convert to PDF | In-Browser | Convert XLSX, CSV, and TSV spreadsheets into paginated, auto-sized PDF tables |
| **PowerPoint to PDF** | Convert to PDF | In-Browser | Convert PPTX presentations into crisp 16:9 or 4:3 PDF slides |
| **PDF to JPG** | Convert from PDF | In-Browser | Render PDF pages to high-res JPG or PNG (150/300 DPI); download image or ZIP |
| **PDF to Word** | Convert from PDF | In-Browser | Layout-aware PDF text & heading extraction into editable `.docx` documents |
| **Compress PDF** | Optimize PDF | In-Browser | 3 compression presets (*Extreme*, *Recommended*, *Low*) with size telemetry |
| **Repair PDF** | Optimize PDF | In-Browser | Dual-tier recovery: standard xref/trailer rebuild + deep stream reconstruction |
| **Protect PDF** | PDF Security | In-Browser | 128-bit password encryption with print, copy, and modify permission controls |
| **Unlock PDF** | PDF Security | In-Browser | Decrypt and remove password & permission locks from protected PDFs |
| **OCR PDF** | PDF Intelligence | In-Browser | Recognize text from scanned PDFs to produce Searchable PDFs or `.txt` files |
| **Compare PDF** | PDF Intelligence | In-Browser | Side-by-side textual & pixel-level visual comparison generating a PDF diff report |
| **AI Document Chat** | PDF Intelligence | In-Browser | Executive Briefing, Findings & Metrics, Comprehensive Digest, Q&A & PDF export |

---

## 💻 Getting Started

### 1. Prerequisites
- **Node.js:** v18+ (tested on Node v24)
- **Python:** 3.10+ (optional, for self-hosted backend)
- **Docker & Docker Compose** (optional, for containerized full-stack run)

### 2. Running Locally (Development Mode)

#### Run Frontend:
```bash
cd frontend
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

#### Run Optional Backend (FastAPI):
```bash
cd backend
python -m venv venv
# On Windows:
.\venv\Scripts\activate
# On Linux/macOS:
source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Backend API docs available at: [http://localhost:8000/docs](http://localhost:8000/docs)

### 3. Running with Docker Compose
```bash
docker compose up --build
```
- **Frontend:** [http://localhost:3000](http://localhost:3000)
- **Backend API:** [http://localhost:8000](http://localhost:8000)
- **Redis:** `localhost:6379`

---

## 🧪 Running Unit Tests & Build

```bash
cd frontend
npm test         # Run all 25 Vitest test suites (40 tests)
npm run build    # Type-check (tsc -b) and build production bundle
npm run lint     # Run oxlint
```

---

## 📁 Project Structure

```
Pdf-Doc-Tool/
├── docker-compose.yml             # Orchestration for Frontend, Backend, Redis, Worker
├── firebase.json                  # Firebase Hosting configuration (serves frontend/dist)
├── firestore.rules                # Per-user Firestore security rules for Cloud Vault
├── storage.rules                  # Per-user Firebase Storage security rules for Cloud Vault
├── PROGRESS.md                    # Detailed implementation tracker & milestone history
├── README.md                      # Project documentation
├── backend/                       # Optional FastAPI backend & RQ worker
│   ├── Dockerfile
│   ├── requirements.txt
│   └── app/
│       ├── main.py                # Healthcheck & API routes
│       └── workers/tasks.py       # RQ background task workers
└── frontend/                      # React + Vite + TypeScript + Tailwind CSS
    ├── public/
    │   ├── pdf.worker.min.mjs     # Standalone PDF.js worker
    │   ├── favicon.svg            # Brand icon
    │   ├── og-image.png           # 1200x630 Open Graph social share preview
    │   ├── robots.txt             # Search crawler directives
    │   ├── sitemap.xml            # Sitemap covering Home & all 24 tool URLs
    │   └── site.webmanifest       # PWA manifest
    ├── src/
    │   ├── components/
    │   │   ├── common/            # Dropzone, FileList, PageGrid, ProgressBar, Icon
    │   │   ├── layout/            # Header, MegaMenu, Footer
    │   │   ├── shell/             # ToolShell 4-step wizard + Cloud Vault save/pick
    │   │   └── vault/             # VaultModal (My Online PDF Vault)
    │   ├── contexts/              # AuthContext (Google & Email/Password Sign-In state)
    │   ├── registry/              # Central registry & category definitions
    │   ├── tools/                 # 24 self-contained tool modules (metadata, logic, tests, Component)
    │   ├── lib/                   # pdf-renderer, pdf-crypto, office-utils, seo, firebase, cloud-vault, zip-utils, file-utils
    │   ├── pages/                 # HomePage, ToolPage
    │   └── App.tsx                # Clean History API router + legacy hash redirects & SEO sync
    └── vite.config.ts
```

---

## 🌐 Deployment & Live Site

The frontend application is deployed to **Firebase Hosting**:
- **Live URL:** [https://pdf-doc-app.web.app](https://pdf-doc-app.web.app) (primary) / [https://pdf-doc-8a5d7.web.app](https://pdf-doc-8a5d7.web.app)
- **Firebase Project:** `pdf-doc-8a5d7`

To deploy updates manually from the repository root:
```bash
cd frontend
npm run build
cd ..
firebase deploy --only hosting
```

---

## 🔒 Privacy & Security
All 24 PDF, Office conversion, interactive document editing, encryption/decryption, OCR, comparison, batch, and AI intelligence operations run directly inside your browser memory. Files are never logged or uploaded to external servers.
