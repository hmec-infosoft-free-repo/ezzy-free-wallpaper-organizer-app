# Ezzy Free Wallpaper Organizer — Documentation

Welcome to the documentation for **Ezzy Free Wallpaper Organizer** (`v0.0.3`), a zero-dependency, local-first Node.js + Vanilla JS web application for organizing desktop wallpapers and syncing curated sets to a Windows Desktop Slideshow folder.

## Document Index

| Document | Description |
| :--- | :--- |
| [PRD.md](./PRD.md) | Product Requirements Document — vision, target users, functional & non-functional requirements, and scope. |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | System Architecture — component design, request/sync flows, Windows integration, and security boundaries. |
| [API_REFERENCE.md](./API_REFERENCE.md) | REST API & Media Reference — all HTTP endpoints, payloads, query/body schemas, and responses. |
| [DATA_MODEL.md](./DATA_MODEL.md) | Data Model & Storage — `wallpapers.json` and `settings.json` schemas, image header parsing, and naming rules. |
| [USER_GUIDE.md](./USER_GUIDE.md) | User & Setup Guide — installation, Windows Slideshow setup, UI workflows, and keyboard shortcuts. |

## Project Quick Facts

- **Author:** Harshal Mevada - HMEC Infosoft
- **License:** MIT
- **Runtime:** Node.js (CommonJS, zero external npm dependencies)
- **Default URL:** `http://localhost:7905` (configurable via `PORT` environment variable)
- **Primary Entry Point:** `server.js` (or `start-wallpaper-organizer.bat` on Windows)
