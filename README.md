# Sync 7 — Secure PIN-Based Sharing & Client-Side Cybersecurity Toolkit

Sync 7 is a React + Vite frontend for temporary 4-digit PIN-based text and file sharing, paired with a 100% client-side 7-tab Privacy & Cybersecurity Toolkit. All metadata scanning, sanitization, encryption, IOC defanging, payload decoding, and file hashing run strictly in the browser with zero external data leaks.

## The 7 Pillars of Sync 7

### 1. PIN Share & Retrieve (`src/App.jsx`, `src/services/api.js`)
- **Text & File Sharing:** Upload text snippets (`POST /api/shares/text`) or files up to 100MB (`POST /api/shares/file`) to receive a temporary 4-digit PIN.
- **PIN Retrieval:** Retrieve shared text or download attachments (`GET /api/shares/{pin}`, `GET /api/shares/{pin}/download`) with clear handling for expired/purged (`404`) and rate-limited (`429`) responses.
- **Advanced Security Controls:**
  - **Maximum Retrievals:** `Unlimited` (`null`) or `Limited` (minimum `1`).
  - **Expiration Time:** `10 Minutes`, `30 Minutes`, `1 Hour`, `6 Hours`, `12 Hours`, `24 Hours`, `3 Days`, or `7 Days`, with UTC-normalized local expiration display.
  - **Delete After Final Retrieval (`delete_after_limit`):** Automatically purge payloads once `max_retrievals` is reached.
  - **Preserve Original Image Quality (`preserve_original_quality`):** Store and deliver uploaded images without lossy server-side compression.

### 2. Metadata Viewer (`src/components/MetadataTool.jsx`)
- **Images (`exifr`):** Parses EXIF, TIFF, GPS, IPTC, XMP, and JFIF tags locally without uploading the file, flagging detected GPS coordinates with an amber privacy warning and supporting live tag filtering.
- **PDFs (`pdf-lib`):** Extracts page count, PDF Info fields (`Title`, `Author`, `Subject`, `Keywords`, `Creator`, `Producer`, dates), XMP metadata stream presence, and password-protection/encryption status.

### 3. Metadata Remover (`src/components/MetadataTool.jsx`)
- **Images (HTML5 `<canvas>`):** Strips embedded EXIF, GPS, IPTC, and XMP tags by re-encoding images locally through an offscreen canvas (`cleaned_*` PNG, JPEG, or WebP).
- **PDFs (`pdf-lib`):** Clears Info dictionary metadata and removes the catalog XMP `Metadata` stream on unencrypted PDFs.
- **One-Click Share Integration:** Download the sanitized `cleaned_*` file locally or click **Share via PIN** to load it directly into the Sync 7 File Share workflow.

### 4. Zero-Knowledge Text Encryptor (`src/components/TextEncryptor.jsx`)
- **Client-Side Encryption & Decryption:** Uses the browser **Web Crypto API** (`window.crypto.subtle`) with `PBKDF2` (`SHA-256`, `250,000` iterations, 16-byte random salt) and `AES-256-GCM` (12-byte random IV) into a portable JSON payload (`sync7_encrypted: true`). Passphrases never leave the browser.
- **Share & Retrieve Integration:** Includes a strong passphrase generator, **Share Encrypted Text via PIN**, and a one-click **Decrypt in Text Encryptor** button when retrieving encrypted PIN payloads.

### 5. IOC Defanger (`src/components/IocDefanger.jsx`)
- **Defang:** Neutralizes unsafe indicators (`http://` → `hxxp://`, `https://` → `hxxps://`, `.` → `[.]`, `@` → `[@]`) without double-bracketing already defanged text.
- **Refang:** Safely reverses bracketed indicators (`[:]`, `hxxp(s)://`, `[.]`/`[dot]`/`(.)`, `[@]`/`[at]`/`(@)`) in strict order, including URLs with ports, paths, and query parameters.
- **Extract IOCs:** Pulls deduplicated URLs, IPv4 addresses, emails, and MD5/SHA-1/SHA-256 hashes from raw logs/emails and sends outputs straight to **PIN Share** via **Send to PIN Share**.

### 6. Payload Decoder (`src/components/PayloadDecoder.jsx`)
- **5 Local Decoding Modes:**
  - **Base64 (UTF-8):** Handles standard Base64 and Base64Url padding/character validation.
  - **PowerShell UTF-16LE:** Strips optional `-enc` / `-EncodedCommand` flags and decodes UTF-16LE Base64 payloads via `TextDecoder('utf-16le')`.
  - **Recursive URL Decode:** Iteratively decodes multi-encoded URLs (e.g., `%2520` → `%20` → space) and reports pass count.
  - **Hex to Text:** Handles spaced, colon/hyphen-separated, `0x`-prefixed, and `\x`-escaped hex byte strings with even-length validation.
  - **JWT Inspector:** Parses `header.payload.signature`, validates JSON object claims, formats `iat`/`nbf`/`exp` timestamps, and flags **Expired** vs. **Not Expired** tokens.
- **Share Integration:** Includes **Copy**, **Clear**, and **Send to PIN Share**.

### 7. Hash Verifier (`src/components/HashVerifier.jsx`)
- **Client-Side Checksums:** Computes `SHA-256`, `SHA-512`, and `SHA-1` hex digests locally via `window.crypto.subtle.digest` without uploading the file.
- **Verification & Lookup:** Compares trimmed, case-insensitive **Expected Hash** input against all three digests with an explicit **Match (`<algo>`)** or **Mismatch** badge, links to VirusTotal (`https://www.virustotal.com/gui/file/<sha256>`), and supports **Send Hash Summary to PIN Share**.

## Tech Stack
- **UI & Build:** React 18, Vite 5, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`
- **Networking:** `axios`
- **Client-Side Privacy & Security:** `exifr`, `pdf-lib`, HTML5 `<canvas>`, Browser Web Crypto API (`crypto.subtle` AES-256-GCM, PBKDF2-SHA256, SHA-256/512/1), native `TextDecoder`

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
