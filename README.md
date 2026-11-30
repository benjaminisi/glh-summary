# GLH-Summary — Inner Liberty Edition

A **100% client-side, privacy-first static web application** that turns multi-page (~170–190 page) Genetic Lifehacks interpretation PDFs into an accessible, interactive **Grand Summary of Genomic Hot Spots** for functional health clients and their coaches.

---

## Key Capabilities

- **100% On-Device Privacy:** Zero genetic data leaves the user's browser automatically. All PDF reading (`pdfjs-dist`), scoring, and summary reconstitution (`pdf-lib`) run locally in memory.
- **Grand Summary & 1-Click Section Navigation:**
  - Toggle between **Individual Sections (`Article:`)** and **Broad Categories (`Topic:`)**.
  - Accessible patterned stacked bars (stripes + dots + high-contrast text labels — never relying on color alone) for **Homozygous (2 Risk Alleles)**, **Heterozygous (1 Risk Allele)**, **Typical / Non-Risk**, **Protective (Green)**, and **Untested (`--`)** SNPs.
  - Click any section to open the **in-app PDF page viewer** scrolled and highlighted right at that table, or expand an inline **large-print SNP table** directly inside the card.
- **Hidden-by-Default Sorting & Focus Controls + 1-Click Reset:**
  - Default sort uses a balanced hot-spot score: **50/50 Ratio & Count** for Homozygous SNPs, **30% weight** for Heterozygous SNPs, and **50/50 Ratio & Count** for Heterozygous SNPs.
  - Smoothly blend **Ratio ↔ Count** (`0%–100%`) for Homozygous SNPs, adjust **Heterozygous Weight (`0%–100%`)** with its own **Ratio ↔ Count** slider, toggle whether untested `--` rows are included in percentage denominators, and filter small-denominator (`1-SNP`) sections.
- **Audited PDF Saving & Health Coach Sharing:**
  - Generates a **single combined PDF** with the Grand Summary prepended at the front (complete with clickable internal `/GoTo` links and PDF sidebar Bookmarks/Outlines) or a compact **Summary-Only PDF** for printing.
  - Stamps an explicit **Active Focus & Slider Settings Audit Box** (plus any starred **Coaching Focus List** items) onto Page 1 of every saved/shared PDF.
  - Supports **URL startup query parameters** so coaches can send clients a pre-configured link:
    ```text
    https://benjaminisi.github.io/glh-summary/?driveFolder=https://drive.google.com/drive/folders/YOUR_FOLDER_ID&coachName=Coach+Name
    ```
  - Supports optional 1-click zero-login uploads via [`scripts/google-apps-script-dropbox.gs`](./scripts/google-apps-script-dropbox.gs), Google OAuth Drive uploads, or Guided Save & Open Shared Drive Folder.
- **Swappable Branding:**
  - All brand colors, typography, logo SVG, copy, domain (`innerliberty.com`), and Drive placeholders live in [`src/branding/branding.config.ts`](./src/branding/branding.config.ts) and [`src/branding/BrandLogo.tsx`](./src/branding/BrandLogo.tsx).

---

## Local Development

```bash
npm install
npm run dev      # Start local dev server
npm test         # Run automated Vitest suite
npm run build    # Type-check and build static ./dist bundle
```

---

## GitHub Pages Deployment (`main` + `demo*` Preview Branches)

Configured automatically via [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) publishing to the `gh-pages` branch:

> **One-time GitHub Repo Setting:** Under **Settings → Pages → Build and deployment**, set **Source** to **Deploy from a branch** and select **`gh-pages` / `/ (root)`**.

- **Production (`main`):** Any push or merge to `main` deploys to:
  `https://benjaminisi.github.io/glh-summary/` (without touching `./previews/*`).
- **Live Branch Previews (`demo*`):** Pushing any branch starting with `demo` (e.g., `demo-ui`, `demo-scoring`) deploys to its own isolated preview URL without overwriting `main`:
  `https://benjaminisi.github.io/glh-summary/previews/<branch-name>/`
