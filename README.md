# PS 01: The Lost & Found Detective

An AI-powered multimodal campus Lost & Found web application built with **Node.js**, **Express**, and the official **Google GenAI SDK (`@google/genai`)** using **`gemini-2.5-flash`**, designed for one-command deployment on **Google Cloud Run**.

---

## Architecture Overview

```text
+-------------------------------------------------------------------+
|  Browser UI (public/index.html, styles.css, app.js)               |
|  - Semantic HTML5, accessible labels, keyboard-navigable modal    |
|  - Report Lost/Found + JPEG/PNG preview + Verify Ownership flow   |
+---------------------------------+---------------------------------+
                                  | REST / JSON + Multipart FormData
                                  v
+-------------------------------------------------------------------+
|  Express API Server (src/app.js, src/routes/api.js)               |
|  - Security headers (CSP, nosniff, DENY frames)                   |
|  - Input sanitization & JPEG/PNG magic-byte image validation      |
+---------------------------------+---------------------------------+
                                  |
          +-----------------------+-----------------------+
          v                                               v
+-------------------------------+       +---------------------------+
| DetectiveService              |       | DataStore (seedData.js)   |
| (src/services/detectiveService| <---> | - 3 Lost + 3 Found items  |
| - Orchestrates analysis,      |       | - Masked contacts &       |
|   matching & verification     |       |   hidden expectedClues    |
+---------------+---------------+       +---------------------------+
                |
                v
+-------------------------------------------------------------------+
| GeminiService (src/services/geminiService.js)                     |
| - Primary: @google/genai -> gemini-2.5-flash (multimodal JSON)    |
| - Fallback: Deterministic heuristic engine if GEMINI_API_KEY      |
|   is unset or unreachable (zero-crash health checks)              |
+-------------------------------------------------------------------+
```

### Core Capabilities
1. **Report Lost & Found Items:** Submit Lost or Found reports with Title, Category (`Electronics`, `ID Card`, `Wallet`, `Books`, `Accessories`, `Other`), Description, Campus Location, Timestamp, Contact Email, and optional JPEG/PNG upload (up to 5 MB).
2. **AI Multimodal Detective (`gemini-2.5-flash`):** Extracts structured visual and identifying attributes from uploaded photos and text descriptions, then scores Lost vs. Found pairs (`0–100%`) across visual traits, brand, color, location proximity, and timeline.
3. **Agentic Ownership Verification:** For every match with confidence `>= 50%`, Gemini autonomously generates **3 specific, non-leaking ownership verification questions** targeting subtle item details (pins, scratches, inner pocket items, lanyard attachments, etc.). Expected clues remain strictly server-side. Answering correctly in the **Verify Ownership** modal triggers AI evaluation, marks the pair as `recovered`, and dispatches a simulated recovery notification with a recovery code.
4. **Preloaded Campus Demo Data:** Launches with 3 realistic Lost items and 3 matching Found items (Blue Dell Laptop Backpack, Campus Student ID Card, Matte Black Sony Wireless Earbuds) plus pre-computed matches so judges can test matching and verification immediately.

---

## Local Setup

### Prerequisites
- Node.js `>= 20` (tested on Node `v22.17.1`)
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) *(optional — the app gracefully runs in deterministic fallback mode if `GEMINI_API_KEY` is omitted)*

### Installation & Run
```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=your_actual_key

# 3. Start the server (default port 8080)
GEMINI_API_KEY=your_actual_key npm start
```

Open `http://localhost:8080` in your browser.

---

## Running Tests

The automated test suite uses Node's built-in test runner (`node --test`) with zero extra test dependencies:

```bash
npm test
```

Tests in `tests/validation.test.js` and `tests/api.test.js` verify:
- Input sanitization (XSS angle-bracket stripping), email validation & masking, and JPEG/PNG binary magic-byte validation
- `/api/health` and defensive HTTP security headers
- Preloaded 3 Lost + 3 Found demo dataset and strict hiding of server-side `expectedClues` and private emails
- End-to-end Lost/Found matching, failed ownership verification, approved verification, and simulated recovery notification
- Live `@google/genai` integration path using an injected mock `gemini-2.5-flash` client with multipart PNG upload

---

## Google Cloud Run Deployment

The repository includes a production `Dockerfile` configured to run as a non-root `node` user and listen on `PORT` (default `8080`).

### Deploy Directly from Source
```bash
gcloud run deploy lost-found-detective \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
```

### Or Build & Push Container Image
```bash
gcloud builds submit --tag gcr.io/YOUR_PROJECT_ID/lost-found-detective
gcloud run deploy lost-found-detective \
  --image gcr.io/YOUR_PROJECT_ID/lost-found-detective \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
```
