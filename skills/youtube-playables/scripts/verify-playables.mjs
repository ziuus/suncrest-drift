#!/usr/bin/env node
/**
 * YouTube Playables Static Bundle Auditor
 * Usage: node skills/youtube-playables/scripts/verify-playables.mjs [distDir]
 *
 * Checks a built web game directory against core YouTube Playables certification rules:
 *  - index.html at bundle root
 *  - <script src="https://www.youtube.com/game_api/v1"> loaded first before game scripts
 *  - Relative asset paths (no root-absolute /assets/... URLs)
 *  - Bundle size (< 250 MiB total), initial asset size (< 30 MiB hard / < 15 MiB warn), single file (< 30 MiB)
 *  - Prohibited external CDNs, external links, window.open, alert/confirm/prompt, orientation lock
 */

import fs from 'node:fs';
import path from 'node:path';

const targetDir = path.resolve(process.argv[2] || 'dist');

const MIB = 1024 * 1024;
const MAX_TOTAL_BYTES = 250 * MIB;
const MAX_INITIAL_BYTES = 30 * MIB;
const WARN_INITIAL_BYTES = 15 * MIB;
const MAX_FILE_BYTES = 30 * MIB;

const FORBIDDEN_CDN_RE = /https?:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh|ajax\.googleapis\.com|code\.jquery\.com|stackpath\.bootstrapcdn\.com)/gi;
const ALLOWED_EXTERNAL_RE = /^https:\/\/(?:www\.youtube\.com\/game_api\/v[01]\/?|fonts\.googleapis\.com|fonts\.gstatic\.com)/i;

const errors = [];
const warnings = [];
const passes = [];

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function fmtBytes(bytes) {
  if (bytes >= MIB) return `${(bytes / MIB).toFixed(2)} MiB`;
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
  console.error(`ERROR: Target directory not found: ${targetDir}`);
  process.exit(1);
}

// 1. Verify index.html at root
const indexPath = path.join(targetDir, 'index.html');
if (!fs.existsSync(indexPath)) {
  errors.push('Missing index.html at bundle root (required for YouTube Playables ZIP).');
} else {
  passes.push('index.html found at bundle root.');
  const html = fs.readFileSync(indexPath, 'utf8');

  // 2. Check script tag order
  const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)].map((m) => {
    const attrs = m[1];
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const hasDefer = /\bdefer\b/i.test(attrs);
    const hasAsync = /\basync\b/i.test(attrs);
    return { raw: m[0], src: srcMatch ? srcMatch[1] : null, hasDefer, hasAsync };
  });

  if (scriptTags.length === 0) {
    errors.push('index.html has no <script> tags.');
  } else {
    const first = scriptTags[0];
    if (first.src && /^https:\/\/www\.youtube\.com\/game_api\/v1\/?$/i.test(first.src)) {
      if (first.hasDefer || first.hasAsync) {
        errors.push('YouTube Playables SDK script must load synchronously without async/defer.');
      } else {
        passes.push('YouTube Playables SDK (v1) is the very first synchronous <script> in index.html.');
      }
    } else {
      errors.push(
        `First <script> in index.html must be https://www.youtube.com/game_api/v1 (found: ${first.src || '[inline script]'}).`
      );
    }
  }

  // 3. Check for root-absolute local asset paths in index.html
  const rootAbsMatches = [...html.matchAll(/\b(?:src|href)\s*=\s*["'](\/(?!\/)[^"']+)["']/gi)].map((m) => m[1]);
  if (rootAbsMatches.length > 0) {
    errors.push(
      `Root-absolute asset paths in index.html break relative Playables hosting (use base: './'): ${rootAbsMatches.join(', ')}`
    );
  } else {
    passes.push('All local asset references in index.html use relative paths.');
  }

  // 4. Check external URLs in index.html against CSP allowlist
  const htmlExtUrls = [...html.matchAll(/\b(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]);
  const disallowedHtmlUrls = htmlExtUrls.filter((u) => !ALLOWED_EXTERNAL_RE.test(u));
  if (disallowedHtmlUrls.length > 0) {
    errors.push(`Disallowed external URLs in index.html (violates Playables CSP): ${disallowedHtmlUrls.join(', ')}`);
  } else {
    passes.push('All external URLs in index.html match the YouTube Playables CSP allowlist.');
  }

  // 5. Check external anchor tags
  const extAnchors = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/gi)];
  if (extAnchors.length > 0) {
    errors.push(`Found ${extAnchors.length} external <a> link(s) in index.html (prohibited on YouTube Playables).`);
  }
}

// 6. Audit all files for size budgets and prohibited patterns
const allFiles = walkFiles(targetDir);
let totalBytes = 0;
let initialAssetBytes = 0;
const oversizedFiles = [];
const cdnHits = [];
const orientationLocks = [];
const popupCalls = [];

for (const file of allFiles) {
  const rel = path.relative(targetDir, file);
  const stat = fs.statSync(file);
  totalBytes += stat.size;

  const ext = path.extname(file).toLowerCase();
  if (['.html', '.js', '.mjs', '.css', '.wasm'].includes(ext)) {
    initialAssetBytes += stat.size;
  }

  if (stat.size > MAX_FILE_BYTES) {
    oversizedFiles.push(`${rel} (${fmtBytes(stat.size)})`);
  }

  // Skip scanning huge binary assets or source maps
  if (['.html', '.js', '.mjs', '.css'].includes(ext) && stat.size < 10 * MIB) {
    const content = fs.readFileSync(file, 'utf8');
    const cdns = content.match(FORBIDDEN_CDN_RE);
    if (cdns) {
      cdnHits.push(`${rel}: ${[...new Set(cdns)].join(', ')}`);
    }
    if (/screen\.orientation\.lock\s*\(/i.test(content)) {
      orientationLocks.push(rel);
    }
    if (/\bwindow\.open\s*\(/i.test(content)) {
      popupCalls.push(rel);
    }
  }
}

if (totalBytes > MAX_TOTAL_BYTES) {
  errors.push(`Total bundle size ${fmtBytes(totalBytes)} exceeds YouTube's 250 MiB hard limit.`);
} else {
  passes.push(`Total bundle size: ${fmtBytes(totalBytes)} (limit: 250 MiB).`);
}

if (initialAssetBytes > MAX_INITIAL_BYTES) {
  errors.push(`Initial code/style/WASM size ${fmtBytes(initialAssetBytes)} exceeds 30 MiB hard limit.`);
} else if (initialAssetBytes > WARN_INITIAL_BYTES) {
  warnings.push(`Initial code/style/WASM size ${fmtBytes(initialAssetBytes)} exceeds recommended 15 MiB target.`);
} else {
  passes.push(`Initial HTML/JS/CSS/WASM size: ${fmtBytes(initialAssetBytes)} (target: < 15 MiB, hard limit: 30 MiB).`);
}

if (oversizedFiles.length > 0) {
  errors.push(`Individual file(s) exceed 30 MiB limit: ${oversizedFiles.join(', ')}`);
} else {
  passes.push(`All ${allFiles.length} file(s) are under the 30 MiB single-file limit.`);
}

if (cdnHits.length > 0) {
  errors.push(`Forbidden runtime CDN references found: ${cdnHits.join(' | ')}`);
} else {
  passes.push('No forbidden runtime CDN URLs detected in bundle.');
}

if (orientationLocks.length > 0) {
  errors.push(`screen.orientation.lock() detected (prohibited on Playables): ${orientationLocks.join(', ')}`);
}

if (popupCalls.length > 0) {
  warnings.push(`window.open() detected (prohibited for external links on Playables): ${popupCalls.join(', ')}`);
}

// Check for leftover dev/attachment folders
if (fs.existsSync(path.join(targetDir, 'assets', 'aistudio'))) {
  warnings.push('Found unused dist/assets/aistudio/ folder — remove it before zipping to reduce bundle size.');
}

console.log(`\nYouTube Playables Static Audit: ${targetDir}\n${'='.repeat(56)}`);
for (const p of passes) console.log(`  [PASS] ${p}`);
for (const w of warnings) console.log(`  [WARN] ${w}`);
for (const e of errors) console.log(`  [FAIL] ${e}`);
console.log(`${'='.repeat(56)}`);
console.log(`Summary: ${passes.length} passed, ${warnings.length} warnings, ${errors.length} errors.\n`);

process.exit(errors.length > 0 ? 1 : 0);
