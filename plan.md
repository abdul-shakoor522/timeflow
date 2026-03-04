# Plan: Professional Desktop App Upgrade

**TL;DR:** Transform TimeFlow from an early-beta personal project into a production-grade open-source Pomodoro app by focusing on 3 pillars: **Reliability** (error recovery, crash prevention), **Performance** (handle 1000+ tasks), and **Polish** (WCAG-compliant UI, complete docs). Target: GitHub releases with auto-updates, single-user local MySQL, MIT licensed. Timeline: ~8-12 weeks in phases.

**Your Priorities Aligned:**
- ✅ **Stability & Reliability** → Error recovery, testing, monitoring
- ✅ **Performance & Scale** → DB optimization, pagination, lazy loading
- ✅ **Polish & UX/A11y** → WCAG 2.1 AA, dark/light themes, refined animations

---

## Phase 1: Foundation & Testing (Weeks 1-2)

### Core Goals
Establish testing infrastructure, fix critical bugs, document architecture

**Steps**

1. **Set up testing framework**
   - Add Jest (unit tests) + Playwright (E2E tests)
   - Create test configs in `tests/` directory
   - Add CI/CD pipeline with GitHub Actions (auto-test on push)
   - Target: 70%+ code coverage for critical paths (timer, DB, IPC)

2. **Create comprehensive documentation**
   - `README.md` - Features, screenshots, installation, quick start
   - `ARCHITECTURE.md` - Main process, preload, renderer flow diagrams
   - `DEVELOPMENT.md` - Setup, testing, building locally
   - `DATABASE.md` - Schema, migrations, admin

3. **Fix critical bugs & add input validation**
   - Add guards to all IPC handlers in `main.js`
   - Validate form inputs before DB writes in `renderer/app.js`
   - Implement try-catch on timer loop and DB queries
   - Add null-safety checks on DOM queries

4. **Set up code quality**
   - Configure ESLint for JS best practices
   - Add EditorConfig for consistent formatting
   - Create CONTRIBUTING.md guidelines
   - Add pre-commit hooks via husky

**Verification**
- Test: `npm test` passes all tests
- Build: `npm run build` creates distributable exe
- Docs: README is complete with 3+ screenshots
- Quality: ESLint shows 0 critical errors

---

## Phase 2: Reliability & Error Handling (Weeks 3-4)

### Core Goals
Make the app crash-resilient with proper error recovery and logging

**Steps**

1. **Implement comprehensive error handling**
   - Wrap all async DB calls in try-catch with user feedback
   - Add retry logic (3x with exponential backoff) for DB connections
   - Create error dialog UI component for user-facing errors
   - Log errors to persistent file (not just console)

2. **Add database resilience**
   - Implement connection pool health checks every 30s
   - Auto-reconnect if MySQL drops with notification
   - Queue failed writes locally, replay on reconnect
   - Add transaction support for multi-step operations (e.g., delete project + tasks atomically)

3. **Hardening timer reliability**
   - Add backup timer using `setInterval` + `requestAnimationFrame`
   - Persist timer state to disk every 5s
   - Recover timer state on app restart
   - Handle window focus/blur gracefully

4. **Implement crash recovery**
   - Add global process error handlers in `main.js`
   - Create crash dump file on unhandled rejection
   - Show "Sorry, crashed!" dialog with recovery options
   - Implement app.quit() guards to prevent unsafe exits

**Verification**
- Manually kill MySQL → app shows "Reconnecting..." banner, queues writes, resumes when MySQL returns
- Crash timer with DevTools → timer recovers state on restart
- Fill logs: Check `~/.timeflow/logs/` contains dated error logs

---

## Phase 3: Performance & Scalability (Weeks 5-6)

### Core Goals
Ensure smooth operation with 1000+ tasks and projects

**Steps**

1. **Database optimization**
   - Add indexes to `database/migrations.js`:
     - `tasks(project_id)` - Foreign key lookups
     - `tasks(status)` - Filter queries
     - `time_entries(task_id, started_at)` - Summary analytics
     - `time_entries(started_at)` - Date-range queries
   - Add query analysis: `EXPLAIN SELECT...` for slow queries
   - Implement query caching for summary data (5min TTL)

2. **Pagination & lazy loading**
   - Load projects in chunks (50 at a time) in `renderer/app.js`
   - Implement virtual scrolling for task list (render only visible items)
   - Add "Load more" button for old time entries
   - Profile bundle size, remove unused Chart.js features

3. **UI rendering optimization**
   - Convert DOM updates to DocumentFragment batching
   - Throttle scroll event listeners
   - Memoize expensive calculations in JS (summary totals)
   - Use CSS `contain` property on scrollable containers

4. **Memory management**
   - Profile with Chromium DevTools
   - Remove circular references in state object
   - Unload inactive tabs/months in summary (keep only 3 months in memory)

**Verification**
- Load 1000 tasks → app loads in <2s, scroll is 60fps
- Summary chart with 1yr data → generates in <500ms
- Memory: Heap under 150MB after 1hr of use

---

## Phase 4: Security & Data Protection (Weeks 7-8)

### Core Goals
Encrypt sensitive data, harden IPC, add permission system

**Steps**

1. **Secure database credentials**
   - Encrypt MySQL password in `database/db.js` config file using `crypto`
   - Use environment variables for `DB_PASSWORD` (optional override)
   - Never log plaintext credentials
   - Add master password option for app startup

2. **Validate all IPC messages**
   - Create validation schema objects in `preload.js`
   - Validate input types/ranges before passing to main process
   - Sanitize string inputs with DOMPurify equivalent
   - Log suspicious IPC attempts

3. **Add data backup & export**
   - Implement "Export all data" feature → JSON file
   - Add "Import data" feature with conflict resolution
   - Auto-backup to `~/.timeflow/backups/` weekly
   - Implement "Cloud" sync stub for future expansion

4. **Code signing for distribution**
   - Generate/acquire code signing certificate (DigiCert or free alternative)
   - Sign exe in electron-builder config
   - Create publisherInfo in electron-builder config
   - Document certificate renewal process

**Verification**
- Test: Load app, change DB password, restart, verify connection works
- Test: Corrupt IPC message (send wrong type), verify error handling
- Test: Export data → JSON is valid and reimportable
- Build: Signed exe passes Windows SmartScreen

---

## Phase 5: Data Backup & Code Signing (Weeks 9-10)

### Core Goals
Implement automated data backup system and prepare code signing for secure distribution

**Steps**

1. **Implement automated weekly backup**
   - Create backup directory at `~/.timeflow/backups/`
   - Dump MySQL database weekly to `.sql` file with timestamp (e.g., `backup_2026-03-04.sql`)
   - Include schedule in `main.js` using Node.js `node-cron` or simple timer
   - Compress backups to .gz format to save space
   - Keep last 8 backups (2 months rolling window)
   - Add "Backup now" button in settings modal
   - Display last backup timestamp in settings

2. **Implement backup restore feature**
   - Add "Restore from backup" option in settings
   - Show list of available backups with dates and file sizes
   - Confirm destructive action with user (will overwrite current data)
   - Restore selected backup by re-importing SQL
   - Show success/error message to user
   - Validate backup file integrity before restore

3. **Code signing for distribution**
   - Generate/acquire code signing certificate (DigiCert, free Windows Dev, or self-signed for testing)
   - Add certificate path to `electron-builder.yml` config
   - Configure signing in build process: `certificateFile`, `certificatePassword`
   - Create publisherInfo in electron-builder for installer branding
   - Test signed exe passes Windows SmartScreen validation
   - Document certificate renewal process and expiration alerts

**Verification**
- Backup: Weekly backup created automatically in `~/.timeflow/backups/`
- Restore: Can restore from backup list, data matches original
- Backup size: Compressed backups <5MB each (test with 1000 tasks)
- Signing: Exe shows "Verified by [publisher]" in Windows Properties
- SmartScreen: Signed exe does not trigger Windows Defender warnings
- Certificate: Renewal timeline documented

---

## Phase 6: Distribution & Launch (Weeks 11-12)

### Core Goals
Set up professional distribution, auto-updates, release infrastructure

**Steps**

1. **Configure electron-builder for releases**
   - Create `electron-builder.yml` with:
     - NSIS installer config (custom background, checkboxes for startmenu/desktop)
     - Auto-updater settings (GitHub releases feed)
     - Code signing certificate path
     - Staging/production URLs
   - Test build: `npm run build:win`

2. **Set up GitHub releases with auto-updates**
   - Create GitHub release workflow (GitHub Actions)
   - Generate portable + installer exe artifacts
   - Add release notes (CHANGELOG.md format)
   - Configure electron-updater in `main.js` to check for updates weekly
   - Add "Check for Updates" menu item

3. **Finalize metadata & licensing**
   - Add MIT license (LICENSE.txt)
   - Update package.json with: description, author, repository, homepage, bugs
   - Create CHANGELOG.md with version history
   - Add code comments in all public functions

4. **Launch marketing & community**
   - Create /docs folder with user guide (screenshots, GIFs)
   - Set up discussions/issues templates (.github/)
   - Write announcement blog post or Reddit post
   - Add badge to README: "Open Source • MIT Licensed"

**Verification**
- Download exe from GitHub releases → installer works
- Install app → starts successfully
- Check for updates: App finds new version (mocked in test)
- Uninstall → cleanly removes from Windows
- Code review: All sections documented in code

---

## Decisions Made

- **Audience:** Individual freelancers → Single-user, local MySQL (no cloud complexity)
- **Distribution:** GitHub releases with auto-updates → Developer-friendly, zero cost
- **License:** MIT → Business-friendly, popular in open-source
- **Testing:** Jest + Playwright → Standard industry tools, good Electron support
- **Theme:** Light + Dark → Professional polish
- **Type Safety:** Vanilla JS with JSDoc → No build step, easier contributions
- **Crash Reporting:** Local logs only (no Sentry) → Respects privacy, open-source compatible

---

## Success Metrics

| Metric | Target | Phase |
|--------|--------|-------|
| Test Coverage | 70%+ | 1 |
| Zero Critical Bugs | ✓ | 2 |
| Handle 1000 tasks @ 60fps | ✓ | 3 |
| WCAG AA Audit | 0 violations | 5 |
| GitHub Stars | 50+ | 6 |
| Auto-update Rate | >60% | 6 |

---

## Risk Mitigation

| Risk | Impact | Mitigation |
|------|--------|-----------|
| MySQL dependency | Users unfamiliar with databases | Provide XAMPP installer link + video guide in docs |
| Breaking changes | Existing users can't upgrade | Implement data migration system, version schema |
| Performance regression | New features slow app | Add performance tests in CI/CD, benchmark before merge |
| Accessibility compliance | Excludes users with disabilities | Mandatory axe audit before each release |

---

## Current App Assessment

**Maturity Level:** INTERMEDIATE (Early Beta) - **Score: 4.3/10**

### Strengths
- ✅ Well-organized codebase with clear separation of concerns
- ✅ Proper Context Isolation for security
- ✅ Excellent design system with dark theme
- ✅ Core features solid (timer, projects, tasks, analytics, PDF export)
- ✅ SQL injection protection via parameterized queries

### Critical Gaps
- ❌ Minimal error recovery (no retry logic, connection pooling issues)
- ❌ No testing framework (0% test coverage)
- ❌ DB credentials in plaintext (security vulnerability)
- ❌ No crash reporting or persistent logging
- ❌ Missing documentation (no README, API docs, architecture guide)
- ❌ No automated backup/restore
- ❌ No update mechanism
- ❌ Limited accessibility (WCAG compliance untested)
- ❌ Performance not optimized for 1000+ tasks
- ❌ No CI/CD pipeline

### Not Production-Ready For
- Enterprise deployment (lacks monitoring, logging, backup)
- Team use (no multi-user architecture)
- SaaS (no cloud backend)
- Large-scale users (performance issues at scale)

---

## Phase 1 Kickoff (When Approved)

Ready to start **Phase 1: Foundation & Testing** which includes:
1. Setting up Jest + Playwright
2. Creating README, ARCHITECTURE, DATABASE docs
3. Adding input validation to forms
4. ESLint configuration
5. GitHub Actions CI/CD

This phase typically takes 2 weeks and immediately improves code quality and maintainability.