# Sync 7 — Secure PIN-Based Sharing & Client-Side Privacy Toolkit

Sync 7 is a React + Vite frontend for temporary 4-digit PIN-based text and file sharing, paired with a 100% client-side Privacy Toolkit for inspecting/stripping file metadata and encrypting sensitive text before upload.

## Key Features

### 1. Temporary PIN-Based Sharing (`src/App.jsx`, `src/services/api.js`)
- **Text & File Sharing:** Upload text snippets (`POST /api/shares/text`) or files up to 100MB (`POST /api/shares/file`) to receive a temporary 4-digit PIN.
- **PIN Retrieval:** Retrieve shared text or download attachments (`GET /api/shares/{pin}`, `GET /api/shares/{pin}/download`) with clear handling for expired/purged (`404`) and rate-limited (`429`) responses.
- **Advanced Security Controls:**
  - **Maximum Retrievals:** Choose `Unlimited` (`null`) or `Limited` (minimum `1`).
  - **Expiration Time:** `10 Minutes`, `30 Minutes`, `1 Hour`, `6 Hours`, `12 Hours`, `24 Hours`, `3 Days`, or `7 Days`, with UTC-normalized local expiration display.
  - **Delete After Final Retrieval (`delete_after_limit`):** Automatically purge payloads once the retrieval limit is reached.
  - **Preserve Original Image Quality (`preserve_original_quality`):** Store and deliver uploaded images without lossy server-side compression.

### 2. Metadata Viewer & Metadata Remover (`src/components/MetadataTool.jsx`)
All file scanning and sanitization run strictly in the browser—files are never uploaded during inspection or cleaning:
- **Metadata Viewer:**
  - **Images:** Parses EXIF, TIFF, GPS, IPTC, XMP, and JFIF metadata using [`exifr`](https://www.npmjs.com/package/exifr), highlighting detected GPS coordinates with a privacy warning banner and supporting tag filtering.
  - **PDFs:** Inspects PDF document info (`Title`, `Author`, `Subject`, `Keywords`, `Creator`, `Producer`, dates, page count) and XMP metadata presence using [`pdf-lib`](https://www.npmjs.com/package/pdf-lib), including encrypted-PDF detection.
- **Metadata Remover:**
  - **Images:** Strips all embedded metadata by re-encoding the image through an offscreen HTML5 `<canvas>`.
  - **PDFs:** Clears PDF Info fields and removes the catalog XMP `Metadata` stream for unencrypted PDFs.
  - **One-Click Share Integration:** Download the `cleaned_*` file locally or click **Share via PIN** to send it directly into the Sync 7 File Share flow.

### 3. Zero-Knowledge Text Encryptor (`src/components/TextEncryptor.jsx`)
- **Client-Side Encryption & Decryption:** Uses the browser **Web Crypto API** (`window.crypto.subtle`) with `PBKDF2` (`SHA-256`, `250,000` iterations, 16-byte random salt) and `AES-256-GCM` (12-byte random IV) to encrypt plaintext into a portable JSON payload (`sync7_encrypted: true`). Passphrases never leave the browser.
- **Share & Retrieve Integration:**
  - Click **Share Encrypted Text via PIN** to populate the encrypted JSON payload directly into the Sync 7 Text Share form.
  - When retrieving a Sync 7 encrypted payload by PIN, click **Decrypt in Text Encryptor** to pre-fill Decrypt mode automatically.

## Tech Stack
- **UI & Build:** React 18, Vite 5, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`
- **Networking:** `axios`
- **Client-Side Privacy Libraries:** `exifr`, `pdf-lib`, Browser Web Crypto API (`crypto.subtle`)

## Local Development

1. **Install dependencies:**
   ```powershell
   npm.cmd install
   ```
2. **Configure environment (`.env`):**
   ```env
   VITE_API_URL=http://127.0.0.1:8000
   ```
   *(Ensure your FastAPI backend is running on port `8000`.)*
3. **Start the dev server:**
   ```powershell
   npm.cmd run dev
   ```
   Open `http://localhost:5173`.
4. **Build for production:**
   ```powershell
   npm.cmd run build
   ```
