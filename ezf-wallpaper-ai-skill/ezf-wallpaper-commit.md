# Ezzy Free Wallpaper Organizer — AI Commit Protocol

This document outlines the standard operating procedure for Git commits, branch management, and version updates in **Ezzy Free Wallpaper Organizer**.

---

## 1. Version Increment Rules

> [!IMPORTANT]
> **Mandatory Rules for AI:**
> 1. **No Automatic Versioning:** Do NOT increment the site version unless explicitly instructed by the user.
> 2. **No Automatic Pushing:** Do NOT push changes to GitHub or any remote repository unless explicitly told to do so.
> 3. **Final-Version Restriction:** Do NOT push or merge to the `final-version` branch unless specifically requested.
> 4. **No Live Updates:** Do NOT perform any actions that trigger live site updates (e.g., merging to production branches) without explicit permission.
> 5. **Skip Number 17:** When incrementing the version (`X.Y.Z`), you MUST skip the number `17` in whichever position it falls (e.g., `0.0.16` goes directly to `0.0.18`).
> 6. **Commit Message Format:** Start every commit message with the version number: `vX.Y.Z - <description>`.

### Version Logic
- **Current Starting Version:** `0.0.1`
- **Increment Step:** `+ 0.0.1` (unless the user specifies otherwise).
  - *Example:* `0.0.1` → `0.0.2`, `0.0.16` → `0.0.18` (skip `17`).
  - *Rollover:* When the patch number reaches `.99`, increment the minor version and reset patch to `.0` (e.g., `0.0.99` → `0.1.0`).

### Site Update Checklist (Update Together as One Change)
When the user asks for a version bump, update all of the following together:
- `package.json` (`"version"`)
- `public/common/config.json` (`"version"`)
- `public/common/footer.js` (`DEFAULT_VERSION`)
- `server.js` (`DEFAULT_SETTINGS.version` fallback)
- `public/index.html` (if a version label/meta tag is present)
- `ezf-wallpaper-docs/README.md`, `ezf-wallpaper-docs/PRD.md`, `ezf-wallpaper-docs/DATA_MODEL.md` (keep docs in sync)

*(Note: `wallpapers/local-data/settings.json` is local-only and git-ignored; `server.js` reads the live `version` and `port` from `public/common/config.json`.)*

---

## 2. What to Commit & What to Exclude

### Commit (Tracked Files)
- Application code: `server.js`, `lib/imageDimensions.js`, `public/` (`index.html`, `app.js`, `style.css`, `common/footer.js`, `common/config.json`)
- Documentation & AI skills: `README.md`, `ezf-wallpaper-docs/`, `ezf-wallpaper-ai-skill/`, `lib/adding-wallpaper-skill.md`
- Project tooling: `package.json`, `start-wallpaper-organizer.bat`, `.vscode/launch.json`, `.gitignore`

### Do NOT Commit (Ignored Files)
- `wallpapers/` (including `wallpapers/local-data/` with `settings.json`, `wallpapers.json`, `folders.json`, `wallpapers/current-wallpaper/`, and `wallpapers/favorite-wallpaper/`) — excluded via `.gitignore` so large image binaries and local file paths/confidential settings stay local.
- `node_modules/`, `.DS_Store`, `Thumbs.db`, `npm-debug.log*`.

---

## 3. Git Workflow & Branches

### Repository Branches
- `main` — Base stable branch
- `new-featurers1` — Active feature development branch (**default working branch**)
- `final-version` — Release / live deployment branch (restricted)

### Step-by-Step Workflow
1. **Verify Status & Branch:**
   - Confirm you are on `new-featurers1` (`git branch`) and check `git status` so no unintended or ignored files are staged.
2. **Commit Locally (when requested):**
   - Stage changes (`git add .`) and commit with the version-prefixed message:
     - *Example:* `git commit -m "v0.0.2 - Add common footer and tag filtering"`
3. **Synchronize Branches (only when explicitly instructed):**
   - Update `main` (and `final-version` only if explicitly requested) and push all requested branches to the remote repository.
4. **Stay on `new-featurers1`:**
   - After committing or pushing, always ensure `new-featurers1` remains checked out for continued development. Do not switch away unless the user explicitly asks.

---

## 4. Live Deployment
Pushes to `final-version` (when explicitly authorized) may trigger automated workflows or live deployments. Keeping the `vX.Y.Z - <description>` prefix on every commit message ensures clean release tracking.
