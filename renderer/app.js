/* ═══════════════════════════════════════════════════════════════════════════
   TimeFlow – app.js  (Renderer Process)
   All UI logic: timer display, tabs, modals, projects, tasks, summary
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

// ─── State ────────────────────────────────────────────────────────────────────
const state = {
    projects: [],
    tasks: [],
    selectedProjectId: null,
    editingProjectId: null,
    editingTaskId: null,
    taskFilter: 'all',
    isMiniMode: false,
    summaryPeriod: 'today',
    summaryView: 'projects', // 'projects' | 'tasks'

    timer: {
        running: false,
        seconds: 0,
        mode: 'work',   // 'work' | 'break'
        pomodoroEnabled: false,
        workSeconds: 25 * 60,
        breakSeconds: 5 * 60,
        selectedProjectId: null,
        selectedTaskId: null,
    },

    settings: {
        workMins: 25,
        breakMins: 5,
        alwaysOnTop: true,
        dbHost: 'localhost',
        dbPort: 3306,
        dbUser: 'root',
        dbPassword: '',
        soundEnabled: true,
        idleMins: 20,
    },

    pagination: {
        projects: { limit: 50, offset: 0, hasMore: true, total: 0 },
        tasks: { limit: 100, offset: 0, hasMore: true, total: 0 },
    },
};

const audioPool = {
    work: new Audio('assets/sounds/work_start.mp3'),
    break: new Audio('assets/sounds/break_start.mp3'),
    finish: new Audio('assets/sounds/finish.mp3')
};

function playSound(type) {
    if (!state.settings.soundEnabled) return;
    const audio = audioPool[type];
    if (audio) {
        audio.currentTime = 0;
        audio.play().catch(() => { /* ignore errors if files missing */ });
    }
}

// ─── DOM refs ─────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const $$ = (sel) => document.querySelectorAll(sel);

// Timer
const elTimerDisplay = $('timer-display');
const elTimerLabel = $('timer-label');
const elRingProgress = $('ring-progress');
const elTimerRing = $('timer-ring');
const elBtnPlay = $('btn-play');
const elIconPlay = $('icon-play');
const elIconPause = $('icon-pause');
const elBtnReset = $('btn-reset');
const elBtnSkip = $('btn-skip');
const elTogglePomodoro = $('toggle-pomodoro');
const elModeWork = $('mode-chip-work');
const elModeBreak = $('mode-chip-break');
const elSelectProject = $('select-project');
const elSelectTask = $('select-task');

// Tabs
const tabBtns = $$('.tab-btn');
const tabPanes = $$('.tab-pane');

// Panes
const elProjectsList = $('projects-list');
const elEmptyProjects = $('empty-projects');
const elTasksList = $('tasks-list');
const elEmptyTasks = $('empty-tasks');
const elSummaryTotal = $('summary-total');
const elSummaryBars = $('summary-bars');
const elEmptySummary = $('empty-summary');
const elSelectPeriod = $('select-period');
const elBtnExportPDF = $('btn-export-pdf');
const elBtnMaximize = $('btn-maximize');

let summaryChart = null;
const elModalOverlay = $('modal-overlay');

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get CSS custom property value from root element
 * @param {string} varName - CSS variable name (without --)
 * @returns {string} - CSS variable value
 */
function getCSSVariable(varName) {
    return getComputedStyle(document.documentElement).getPropertyValue(`--${varName}`).trim();
}

if (elBtnMaximize) {
    elBtnMaximize.addEventListener('click', () => {
        if (window.timeflow) window.timeflow.window.maximize();
    });
}

function formatTime(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    if (h > 0) {
        return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDuration(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    if (h > 0) return `${h}h:${String(m).padStart(2, '0')}m`;
    return `${m}m`;
}

function escHtml(str) {
    if (typeof str !== 'string') return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function playSound(type) {
    if (!state.settings.soundEnabled) return;
    const audio = new Audio(`assets/sounds/${type}.mp3`);
    audio.play().catch(e => console.warn('Audio play failed:', e));
}

/**
 * Batch DOM operations using DocumentFragment for better performance
 * @param {Element} container - Target container to append to
 * @param {Array} items - Items to render
 * @param {Function} renderFn - Function that takes item and returns element
 */
function batchDOMUpdate(container, items, renderFn) {
    const fragment = document.createDocumentFragment();
    items.forEach(item => {
        const el = renderFn(item);
        if (el) fragment.appendChild(el);
    });
    container.innerHTML = '';
    container.appendChild(fragment);
}

/**
 * Throttle function to limit callback execution (default 50ms)
 * @param {Function} callback - Function to throttle
 * @param {number} delayMs - Throttle delay in milliseconds
 */
function throttle(callback, delayMs = 50) {
    let lastRun = 0;
    return function(...args) {
        const now = Date.now();
        if (now - lastRun >= delayMs) {
            lastRun = now;
            callback.apply(this, args);
        }
    };
}

/**
 * Memoization cache for expensive calculations
 */
const memoCache = {
    summary: {},
    set(key, value) {
        this.summary[key] = { value, timestamp: Date.now() };
    },
    get(key, maxAgeMs = 60000) {
        const cached = this.summary[key];
        if (!cached) return null;
        if (Date.now() - cached.timestamp > maxAgeMs) {
            delete this.summary[key];
            return null;
        }
        return cached.value;
    },
    clear(pattern = null) {
        if (!pattern) {
            this.summary = {};
            return;
        }
        Object.keys(this.summary).forEach(k => {
            if (k.includes(pattern)) delete this.summary[k];
        });
    }
};

function updateSummaryChart(rows) {
    const canvas = $('summary-chart');
    const container = $('summary-graph-container');
    if (!canvas || !container) return;

    if (!rows || rows.length === 0) {
        container.style.display = 'none';
        return;
    }

    // Ensure container is visible before initializing chart
    container.style.display = 'flex';

    if (summaryChart) {
        summaryChart.destroy();
        summaryChart = null;
    }

    // Give a tiny moment for layout to settle (important for animation-affected sizing)
    setTimeout(() => {
        const ctx = canvas.getContext('2d');
        const labels = rows.map(r => r.name);
        const data = rows.map(r => r.seconds / 60); // In minutes
        const colors = rows.map(r => r.color);

        // @ts-ignore
        summaryChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    backgroundColor: colors,
                    hoverOffset: 12,
                    borderWidth: 2,
                    borderColor: '#141418' // Match surface bg
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '72%',
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: '#1e1e24',
                        titleColor: '#e8e8f0',
                        bodyColor: '#9898b0',
                        borderColor: 'rgba(255,255,255,0.08)',
                        borderWidth: 1,
                        padding: 10,
                        callbacks: {
                            label: function (context) {
                                let val = context.raw;
                                const h = Math.floor(val / 60);
                                const m = Math.round(val % 60);
                                return ` ${context.label}: ${h > 0 ? h + 'h ' : ''}${m}m`;
                            }
                        }
                    }
                }
            }
        });
    }, 50);
}

function formatDate(dateStr) {
    if (!dateStr) return null;
    const d = new Date(dateStr);
    const now = new Date();
    const diff = d - now;
    const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
    if (days < 0) return { text: `${Math.abs(days)}d overdue`, overdue: true };
    if (days === 0) return { text: 'Due today', overdue: false };
    if (days === 1) return { text: 'Due tomorrow', overdue: false };
    return { text: `Due ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, overdue: false };
}

function openModal(id) {
    elModalOverlay.classList.add('open');
    $$('.modal').forEach(m => m.classList.remove('active'));
    $(id).classList.add('active');
}

function closeModal() {
    elModalOverlay.classList.remove('open');
    $$('.modal').forEach(m => m.classList.remove('active'));
}

async function dbQuery(sql, params = []) {
    if (!window.timeflow) return { success: false, rows: [] };
    const result = await window.timeflow.db.query(sql, params);
    if (!result.success) console.error('DB error:', result.error);
    return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// TIMER RING
// ─────────────────────────────────────────────────────────────────────────────

const RING_CIRCUMFERENCE = 2 * Math.PI * 68; // r=68
const MINI_CIRCUMFERENCE = 2 * Math.PI * 48; // r=48

function updateRing(seconds, totalSeconds) {
    const t = state.timer;
    let progress = 0;

    if (totalSeconds > 0) {
        if (t.pomodoroEnabled) {
            // User requested: 100% -> 0% decrease
            progress = Math.max(0, (totalSeconds - seconds) / totalSeconds);
        } else {
            // Manual mode: 0% -> 100% fill
            progress = Math.min(1, seconds / totalSeconds);
        }
    }

    // Main Ring
    // dashOffset 0 = Full circle, offset CIRCUMFERENCE = Empty circle
    const dashOffset = RING_CIRCUMFERENCE * (1 - progress);
    elRingProgress.style.strokeDashoffset = dashOffset;

    // Mini Ring
    const miniOffset = MINI_CIRCUMFERENCE * (1 - progress);
    const elMiniProgress = $('mini-ring-progress');
    if (elMiniProgress) {
        elMiniProgress.style.strokeDashoffset = miniOffset;
    }
}

function updateTimerUI(seconds) {
    const t = state.timer;
    const limit = t.mode === 'work' ? t.workSeconds : t.breakSeconds;
    const display = t.pomodoroEnabled
        ? formatTime(Math.max(0, limit - seconds))
        : formatTime(seconds);

    elTimerDisplay.textContent = display;
    $('mini-timer-text').textContent = display;
    elTimerLabel.textContent = t.running ? (t.mode === 'work' ? 'RUNNING' : 'BREAK') : (seconds > 0 ? 'PAUSED' : 'READY');

    elTimerRing.dataset.mode = t.mode;
    $('mini-view').dataset.mode = t.mode; // Set mode for CSS targeting
    updateRing(seconds, t.pomodoroEnabled ? limit : Math.max(seconds, 1));

    // Mode chips
    elModeWork.setAttribute('aria-pressed', t.mode === 'work' ? 'true' : 'false');
    elModeBreak.setAttribute('aria-pressed', t.mode === 'break' ? 'true' : 'false');
    elModeWork.classList.toggle('active', t.mode === 'work');
    elModeBreak.classList.toggle('active', t.mode === 'break');

    // Play/Pause icon
    if (t.running) {
        elIconPlay.style.display = 'none';
        elIconPause.style.display = '';
    } else {
        elIconPlay.style.display = '';
        elIconPause.style.display = 'none';
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// TIMER CONTROLS
// ─────────────────────────────────────────────────────────────────────────────

elBtnPlay.addEventListener('click', async () => {
    const t = state.timer;
    if (t.running) {
        await window.timeflow.timer.pause();
        t.running = false;
    } else {
        // Don't allow starting work without task/project
        if (t.mode === 'work' && !t.selectedTaskId) {
            alert('Please select a project and task before starting work.');
            return;
        }

        await window.timeflow.timer.start({
            taskId: t.selectedTaskId,
            projectId: t.selectedProjectId,
            pomodoroEnabled: t.pomodoroEnabled,
            workSeconds: t.workSeconds,
            breakSeconds: t.breakSeconds,
            mode: t.mode,
        });
        t.running = true;
    }
    updateTimerUI(t.seconds);
});

elBtnReset.addEventListener('click', async () => {
    await window.timeflow.timer.reset();
    state.timer.running = false;
    state.timer.seconds = 0;
    updateTimerUI(0);
    loadSummary();
});

elBtnSkip.addEventListener('click', async () => {
    const t = state.timer;
    await window.timeflow.timer.reset();
    t.running = false;
    t.seconds = 0;
    t.mode = t.mode === 'work' ? 'break' : 'work';
    await window.timeflow.timer.setMode(t.mode);
    updateTimerUI(0);
});

elTogglePomodoro.addEventListener('change', async () => {
    state.timer.pomodoroEnabled = elTogglePomodoro.checked;
    if (state.timer.running) {
        await window.timeflow.timer.reset();
        state.timer.running = false;
        state.timer.seconds = 0;
    }
    updateTimerUI(0);
});

// Mode chips
[elModeWork, elModeBreak].forEach(btn => {
    btn.addEventListener('click', async () => {
        if (state.timer.running) return; // Can't switch while running
        const mode = btn.dataset.mode;
        state.timer.mode = mode;
        state.timer.seconds = 0;
        await window.timeflow.timer.setMode(mode);
        updateTimerUI(0);
    });
});

// Timer selector sync
elSelectProject.addEventListener('change', () => {
    state.timer.selectedProjectId = elSelectProject.value ? parseInt(elSelectProject.value) : null;
    populateTaskSelect(state.timer.selectedProjectId);
});

elSelectTask.addEventListener('change', () => {
    state.timer.selectedTaskId = elSelectTask.value ? parseInt(elSelectTask.value) : null;
});

// IPC tick from main process
if (window.timeflow) {
    window.timeflow.timer.onTick((data) => {
        state.timer.seconds = data.seconds;
        state.timer.running = data.running;
        state.timer.mode = data.mode;
        updateTimerUI(data.seconds);
    });

    window.timeflow.timer.onSessionEnd((data) => {
        state.timer.mode = data.nextMode;
        state.timer.seconds = 0;
        state.timer.running = state.timer.pomodoroEnabled;
        updateTimerUI(0);
        loadSummary();
    });

    // Handle sounds from main process notifications
    window.timeflow.audio.onPlay((type) => {
        playSound(type);
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// TABS
// ─────────────────────────────────────────────────────────────────────────────

tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        tabBtns.forEach(b => { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
        tabPanes.forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        $(`pane-${tab}`).classList.add('active');
        if (tab === 'summary') loadSummary();
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// PROJECTS
// ─────────────────────────────────────────────────────────────────────────────

async function loadProjects(append = false) {
    const p = state.pagination.projects;
    const offset = append ? p.offset : 0;
    
    // Reset pagination on fresh load
    if (!append) {
        p.offset = 0;
    }
    
    // Get total count
    const countRes = await dbQuery('SELECT COUNT(*) as count FROM projects');
    p.total = countRes.rows?.[0]?.count || 0;
    
    // Load paginated batch
    const result = await dbQuery(
        'SELECT * FROM projects ORDER BY created_at DESC LIMIT ? OFFSET ?',
        [p.limit, offset]
    );
    
    const newProjects = result.rows || [];
    
    // Append or replace
    if (append) {
        state.projects = state.projects.concat(newProjects);
    } else {
        state.projects = newProjects;
    }
    
    // Update pagination state
    p.offset = offset + p.limit;
    p.hasMore = p.offset < p.total;
    
    renderProjects();
    populateProjectSelects();
}

function renderProjects() {
    const projects = state.projects;
    
    if (projects.length === 0) {
        elProjectsList.innerHTML = '';
        elEmptyProjects.style.display = '';
        return;
    }
    elEmptyProjects.style.display = 'none';

    // Use DocumentFragment to batch all DOM inserts
    const fragment = document.createDocumentFragment();

    projects.forEach(p => {
        const li = document.createElement('li');
        li.className = 'project-item';
        if (p.id === state.selectedProjectId) li.classList.add('selected');
        li.dataset.id = p.id;

        const taskCount = state.tasks.filter(t => t.project_id === p.id).length;

        li.innerHTML = `
      <div class="project-dot" style="--c:${p.color}; background:${p.color}; box-shadow:0 0 8px ${p.color}40;"></div>
      <div class="project-info">
        <div class="project-name">${escHtml(p.name)}</div>
        <div class="project-meta">${taskCount} task${taskCount !== 1 ? 's' : ''}</div>
      </div>
      <div class="item-actions">
        <button class="action-btn edit" data-id="${p.id}" title="Edit" aria-label="Edit project">✎</button>
        <button class="action-btn delete" data-id="${p.id}" title="Delete" aria-label="Delete project">✕</button>
      </div>
    `;

        li.addEventListener('click', (e) => {
            if (e.target.closest('.item-actions')) return;
            state.selectedProjectId = p.id;
            renderProjects();
            loadTasks();
            // Switch to tasks tab
            tabBtns.forEach(b => { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
            tabPanes.forEach(p2 => p2.classList.remove('active'));
            $('tab-tasks').classList.add('active');
            $('tab-tasks').setAttribute('aria-selected', 'true');
            $('pane-tasks').classList.add('active');
        });

        li.querySelector('.edit').addEventListener('click', (e) => {
            e.stopPropagation();
            openProjectModal(p.id);
        });

        li.querySelector('.delete').addEventListener('click', async (e) => {
            e.stopPropagation();
            if (confirm(`Delete project "${p.name}"? All tasks and time entries will be removed.`)) {
                try {
                    await dbQuery('DELETE FROM projects WHERE id=?', [p.id]);
                    if (state.selectedProjectId === p.id) state.selectedProjectId = null;
                    await loadProjects();
                    await loadTasks();
                    window.timeflow?.db?.clearCache?.('summary');
                } catch (err) {
                    console.error('Failed to delete project:', err);
                    alert('Failed to delete project. Please try again.');
                }
            }
        });

        fragment.appendChild(li);
    });

    // Add "Load more" button if there are more projects
    if (state.pagination.projects.hasMore) {
        const li = document.createElement('li');
        li.className = 'project-item load-more-btn';
        li.innerHTML = '<button class="btn-load-more" style="width:100%; padding:12px; background:rgba(106,173,20,0.1); border:none; cursor:pointer; border-radius:8px; color:var(--accent); font-weight:600; margin-top:8px;">↓ Load more projects...</button>';
        li.querySelector('button').addEventListener('click', () => {
            li.querySelector('button').innerHTML = 'Loading...';
            li.querySelector('button').disabled = true;
            loadProjects(true).then(() => {
                li.remove();
            });
        });
        fragment.appendChild(li);
    }

    // Batch insert: clear and append all at once
    elProjectsList.innerHTML = '';
    elProjectsList.appendChild(fragment);
}

function openProjectModal(editId = null) {
    state.editingProjectId = editId;
    $('modal-project-title').textContent = editId ? 'Edit Project' : 'New Project';
    $('edit-project-id').value = editId || '';

    const project = editId ? state.projects.find(p => p.id === editId) : null;
    $('input-project-name').value = project ? project.name : '';

    // Reset swatches
    $$('#color-swatches .swatch').forEach(s => {
        s.classList.toggle('active', project ? s.dataset.color === project.color : s.dataset.color === '#6ad314');
        s.setAttribute('aria-pressed', s.classList.contains('active') ? 'true' : 'false');
    });

    openModal('modal-project');
    setTimeout(() => $('input-project-name').focus(), 100);
}

$('btn-add-project').addEventListener('click', () => openProjectModal());

$('btn-save-project').addEventListener('click', async () => {
    const name = $('input-project-name').value.trim();
    const color = ($$('#color-swatches .swatch.active')[0] || {}).dataset?.color || '#6ad314';
    const editId = state.editingProjectId;

    if (!name) { $('input-project-name').focus(); return; }

    if (editId) {
        await dbQuery('UPDATE projects SET name=?, color=? WHERE id=?', [name, color, editId]);
    } else {
        await dbQuery('INSERT INTO projects (name, color) VALUES (?, ?)', [name, color]);
    }

    closeModal();
    await loadProjects();
    await loadTasks();
    // Clear cached summary so it refreshes on next view
    window.timeflow?.db?.clearCache?.('summary');
});

// ─────────────────────────────────────────────────────────────────────────────

async function loadTasks(append = false) {
    const projectId = state.selectedProjectId;
    const p = state.pagination.tasks;
    const offset = append ? p.offset : 0;
    
    // Reset pagination on fresh load (only when not appending)
    if (!append) {
        p.offset = 0;
    }

    let sql = `SELECT t.*, p.name AS project_name, p.color AS project_color
                FROM tasks t JOIN projects p ON t.project_id = p.id`;
    let countSql = 'SELECT COUNT(*) as count FROM tasks t JOIN projects p ON t.project_id = p.id';
    let params = [];

    if (projectId) {
        sql += ' WHERE t.project_id = ?';
        countSql += ' WHERE t.project_id = ?';
        params = [projectId];
    }
    
    // Get total count for pagination
    const countRes = await dbQuery(countSql, params);
    p.total = countRes.rows?.[0]?.count || 0;
    
    sql += ' ORDER BY t.created_at DESC LIMIT ? OFFSET ?';
    params.push(p.limit, offset);

    const result = await dbQuery(sql, params);
    const newTasks = result.rows || [];
    
    // Append or replace
    if (append) {
        state.tasks = state.tasks.concat(newTasks);
    } else {
        state.tasks = newTasks;
    }
    
    // Update pagination state
    p.offset = offset + p.limit;
    p.hasMore = p.offset < p.total;
    
    renderTasks();
    renderProjects(); // refresh task counts
}

function getFilteredTasks() {
    let filtered = state.taskFilter === 'all'
        ? state.tasks
        : state.tasks.filter(t => t.status === state.taskFilter);

    // Smart Sorting: 
    // 1. Status (To do first)
    // 2. Priority (High -> Medium -> Low)
    // 3. Due Date
    const prioMap = { high: 3, medium: 2, low: 1 };

    return filtered.sort((a, b) => {
        // Sort by status first (completed at bottom)
        if (a.status === 'done' && b.status !== 'done') return 1;
        if (a.status !== 'done' && b.status === 'done') return -1;

        // Sort by priority
        if (prioMap[b.priority] !== prioMap[a.priority]) {
            return prioMap[b.priority] - prioMap[a.priority];
        }

        // Sort by due date
        if (a.due_date && b.due_date) return new Date(a.due_date) - new Date(b.due_date);
        if (a.due_date) return -1;
        if (b.due_date) return 1;

        return 0;
    });
}

function renderTasks() {
    const tasks = getFilteredTasks();

    // Update Title/Breadcrumb for filtered view
    const titleEl = $('pane-tasks').querySelector('.pane-title');
    if (state.selectedProjectId) {
        const p = state.projects.find(proj => proj.id === state.selectedProjectId);
        titleEl.innerHTML = `Tasks: <span style="color:${p?.color || 'var(--accent)'}">${escHtml(p?.name || 'Project')}</span> <button class="action-btn" id="btn-clear-filter" style="display:inline; margin-left:5px; font-size:10px;" title="Clear filter">✕</button>`;
        $('btn-clear-filter').onclick = () => {
            state.selectedProjectId = null;
            loadTasks();
        };
    } else {
        titleEl.textContent = 'All Tasks';
    }

    if (tasks.length === 0) {
        elTasksList.innerHTML = '';
        elEmptyTasks.style.display = '';
        return;
    }
    elEmptyTasks.style.display = 'none';

    // Use DocumentFragment to batch all DOM inserts
    const fragment = document.createDocumentFragment();

    tasks.forEach(task => {
        const li = document.createElement('li');
        li.className = `task-item${task.status === 'done' ? ' done' : ''}`;
        li.dataset.id = task.id;

        const prioColor = {
            high: 'var(--priority-high)',
            medium: 'var(--priority-med)',
            low: 'var(--priority-low)',
        }[task.priority] || 'transparent';

        li.style.setProperty('--prio-color', prioColor);

        const due = task.due_date ? formatDate(task.due_date) : null;
        const isDone = task.status === 'done';
        const isUrgent = due && due.overdue && !isDone;

        li.className = `task-item${isDone ? ' done' : ''}${isUrgent ? ' urgent' : ''}`;
        li.dataset.id = task.id;
        const checkCls = isDone ? 'task-check checked' : 'task-check';
        const checkVal = isDone ? '✓' : '';

        li.innerHTML = `
      <button class="${checkCls}" data-id="${task.id}" aria-label="Toggle complete">${checkVal}</button>
      <div class="task-info">
        <div class="task-title">${escHtml(task.title)}</div>
        <div class="task-meta">
          <span class="prio-badge ${task.priority}">${task.priority}</span>
          ${due ? `<span class="task-due${due.overdue ? ' overdue' : ''}">${due.text}</span>` : ''}
          ${!state.selectedProjectId ? `<span class="task-project-tag" style="--dot-c:${task.project_color}">${escHtml(task.project_name)}</span>` : ''}
        </div>
      </div>
      <div class="item-actions">
        <button class="action-btn track" data-id="${task.id}" data-project="${task.project_id}" title="Track time" aria-label="Track time">⏱</button>
        <button class="action-btn edit"   data-id="${task.id}" title="Edit"   aria-label="Edit task">✎</button>
        <button class="action-btn delete" data-id="${task.id}" title="Delete" aria-label="Delete task">✕</button>
      </div>
    `;

        // Toggle complete
        li.querySelector('.task-check').addEventListener('click', async (e) => {
            e.stopPropagation();
            const newStatus = task.status === 'done' ? 'todo' : 'done';
            await dbQuery('UPDATE tasks SET status=? WHERE id=?', [newStatus, task.id]);
            await loadTasks();
        });

        // Track time
        li.querySelector('.track').addEventListener('click', (e) => {
            e.stopPropagation();
            state.timer.selectedTaskId = task.id;
            state.timer.selectedProjectId = task.project_id;
            elSelectProject.value = task.project_id;
            populateTaskSelect(task.project_id, task.id);

            // Switch to timer (scroll top)
            window.scrollTo(0, 0);
        });

        // Edit
        li.querySelector('.edit').addEventListener('click', (e) => {
            e.stopPropagation();
            openTaskModal(task);
        });

        // Delete
        li.querySelector('.delete').addEventListener('click', async (e) => {
            e.stopPropagation();
            if (confirm(`Delete task "${task.title}"?`)) {
                try {
                    await dbQuery('DELETE FROM tasks WHERE id=?', [task.id]);
                    await loadTasks();
                    window.timeflow?.db?.clearCache?.('summary');
                } catch (err) {
                    console.error('Failed to delete task:', err);
                    alert('Failed to delete task. Please try again.');
                }
            }
        });

        fragment.appendChild(li);
    });

    // Add "Load more" button if there are more tasks
    if (state.pagination.tasks.hasMore) {
        const li = document.createElement('li');
        li.className = 'task-item load-more-btn';
        li.innerHTML = '<button class="btn-load-more" style="width:100%; padding:12px; background:rgba(106,173,20,0.1); border:none; cursor:pointer; border-radius:8px; color:var(--accent); font-weight:600; margin-top:8px;">↓ Load more tasks...</button>';
        li.querySelector('button').addEventListener('click', () => {
            li.querySelector('button').innerHTML = 'Loading...';
            li.querySelector('button').disabled = true;
            loadTasks(true).then(() => {
                li.remove();
            });
        });
        fragment.appendChild(li);
    }

    // Batch insert: clear and append all at once
    elTasksList.innerHTML = '';
    elTasksList.appendChild(fragment);
}

// Filter buttons
$$('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        $$('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.taskFilter = btn.dataset.filter;
        renderTasks();
    });
});

// Auto-load more tasks when scrolling near bottom (80% scroll) - with throttle
let taskScrollLoadingInProgress = false;
if (elTasksList && elTasksList.parentElement) {
    const taskContainer = elTasksList.parentElement;
    
    // Throttled scroll handler (50ms) to prevent excessive callbacks
    const throttledScroll = throttle(() => {
        if (taskScrollLoadingInProgress || !state.pagination.tasks.hasMore) return;
        
        const scrollPercentage = (taskContainer.scrollTop + taskContainer.clientHeight) / taskContainer.scrollHeight;
        if (scrollPercentage > 0.8) {
            taskScrollLoadingInProgress = true;
            loadTasks(true).then(() => {
                taskScrollLoadingInProgress = false;
            }).catch(() => {
                taskScrollLoadingInProgress = false;
            });
        }
    }, 50);
    
    taskContainer.addEventListener('scroll', throttledScroll, { passive: true });
}

function openTaskModal(task = null) {
    state.editingTaskId = task ? task.id : null;
    $('modal-task-title').textContent = task ? 'Edit Task' : 'New Task';
    $('edit-task-id').value = task ? task.id : '';
    $('input-task-name').value = task ? (task.title || task.name) : '';
    let dueStr = '';
    if (task && task.due_date) {
        // Handle both ISO strings and Date objects
        const d = new Date(task.due_date);
        if (!isNaN(d.getTime())) {
            dueStr = d.toISOString().split('T')[0];
        }
    }
    $('input-task-due').value = dueStr;
    $('input-task-status').value = task ? task.status : 'todo';

    // Priority buttons
    $$('#priority-btns .prio-btn').forEach(b => {
        const active = task ? b.dataset.priority === task.priority : b.dataset.priority === 'medium';
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    // Populate project select
    const sel = $('input-task-project');
    sel.innerHTML = '<option value="">— Select Project —</option>';
    state.projects.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        if (task ? task.project_id === p.id : state.selectedProjectId === p.id) {
            opt.selected = true;
        }
        sel.appendChild(opt);
    });

    openModal('modal-task');
    setTimeout(() => $('input-task-name').focus(), 100);
}

$('btn-add-task').addEventListener('click', () => openTaskModal());

$('btn-save-task').addEventListener('click', async () => {
    const title = $('input-task-name').value.trim();
    const projectId = $('input-task-project').value;
    const priority = ($$('#priority-btns .prio-btn.active')[0] || {}).dataset?.priority || 'medium';
    const dueDate = $('input-task-due').value || null;
    const status = $('input-task-status').value || 'todo';
    const editId = state.editingTaskId;

    if (!title) { $('input-task-name').focus(); return; }
    if (!projectId) { $('input-task-project').focus(); return; }

    if (editId) {
        await dbQuery(
            'UPDATE tasks SET title=?, project_id=?, priority=?, due_date=?, status=? WHERE id=?',
            [title, projectId, priority, dueDate, status, editId]
        );
    } else {
        await dbQuery(
            'INSERT INTO tasks (title, project_id, priority, due_date, status) VALUES (?,?,?,?,?)',
            [title, projectId, priority, dueDate, status]
        );
    }

    closeModal();
    await loadTasks();
    // Clear cached summary
    window.timeflow?.db?.clearCache?.('summary');
});

// Priority picker
$$('#priority-btns .prio-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        $$('#priority-btns .prio-btn').forEach(b => {
            b.classList.remove('active');
            b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// SUMMARY
// ─────────────────────────────────────────────────────────────────────────────

elSelectPeriod.addEventListener('change', () => {
    state.summaryPeriod = elSelectPeriod.value;
    loadSummary();
});

// Summary View Toggle (Projects vs Tasks)
$$('#pane-summary .filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        $$('#pane-summary .filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.summaryView = btn.dataset.view;
        loadSummary();
    });
});

elBtnExportPDF.addEventListener('click', async () => {
    const total = elSummaryTotal.textContent;
    const reportType = state.summaryView === 'tasks' ? 'Tasks' : 'Projects';
    const timestamp = new Date().toLocaleString('en-US', {
        dateStyle: 'full',
        timeStyle: 'medium'
    });

    // Get primary color from CSS
    const primaryColor = getCSSVariable('accent');

    // Format the period with actual dates
    let periodDisplay = '';
    const today = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    
    if (state.summaryPeriod === 'today') {
        periodDisplay = today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    } else if (state.summaryPeriod === 'week') {
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - 6);
        periodDisplay = `${formatter.format(weekStart)} - ${formatter.format(today)}`;
    } else if (state.summaryPeriod === 'month') {
        periodDisplay = today.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    } else if (state.summaryPeriod === 'last3months') {
        const threeMonthsAgo = new Date(today);
        threeMonthsAgo.setMonth(today.getMonth() - 3);
        periodDisplay = `${formatter.format(threeMonthsAgo)} - ${formatter.format(today)}`;
    } else if (state.summaryPeriod === 'year') {
        periodDisplay = today.getFullYear().toString();
    } else {
        periodDisplay = elSelectPeriod.options[elSelectPeriod.selectedIndex].text;
    }

    // Convert Chart to Image for PDF
    const chartCanvas = $('summary-chart');
    const chartImg = chartCanvas.toDataURL('image/png');

    const itemsHtml = Array.from($$('.summary-bar-item')).map(item => {
        const nameEl = item.querySelector('.summary-bar-name');
        const timeEl = item.querySelector('.summary-bar-time');
        const colorSpan = nameEl?.querySelector('span[style*="background"]');
        
        if (!nameEl || !timeEl) return '';

        // Extract color from the colored circle in the DOM
        let color = '#999'; // default fallback
        if (colorSpan) {
            const style = colorSpan.getAttribute('style');
            const bgMatch = style.match(/background:([^;]+)/);
            if (bgMatch) {
                color = bgMatch[1];
            }
        }

        return `
            <tr>
                <td style="padding: 12px; border: 1px solid #eee;">
                    <div style="font-weight: 500; display: flex; align-items: center; gap: 8px;">
                        <span style="width:10px;height:10px;border-radius:50%;background:${color};flex-shrink:0;"></span>
                        ${nameEl.innerText}
                    </div>
                </td>
                <td style="padding: 12px; border: 1px solid #eee; text-align: right; font-weight: 600;">
                    ${timeEl.innerText}
                </td>
            </tr>
        `;
    }).join('');

    const pdfHtml = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #1a1a1a; padding: 20px;">
        <div style="text-align: center; margin-bottom: 40px; border-bottom: 2px solid ${primaryColor}; padding-bottom: 24px;">
            <h1 style="color: ${primaryColor}; margin: 0; font-size: 32px; letter-spacing: -0.5px;">TimeFlow</h1>
            <div style="font-size: 18px; font-weight: 600; color: #333; margin-top: 5px;">Productivity Analysis Report</div>
            <div style="color: #303030; font-size: 12px; margin-top: 8px; text-transform: uppercase; letter-spacing: 1.2px; font-weight: 500;">
                Report by ${reportType} • ${periodDisplay}
            </div>
        </div>
        
        <div style="text-align: center; margin-bottom: 45px; background: #fafafa; padding: 40px 20px; border-radius: 16px; border: 1px solid #eee; box-shadow: 0 4px 12px rgba(0,0,0,0.02);">
            <div style="color: #303030; font-size: 12px; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 12px; font-weight: 700;">Total Tracked Time</div>
            <div style="font-size: 52px; font-weight: 800; color: ${primaryColor}; line-height: 1;">${total}</div>
            <div style="color: #303030; font-size: 11px; margin-top: 15px; font-weight: 500;">Generated on ${timestamp}</div>
        </div>
        
        <div style="text-align:center; margin-bottom: 50px;">
            <div style="font-size: 13px; font-weight: 700; margin-bottom: 25px; color: #777; text-transform: uppercase; letter-spacing: 1.5px;">Activity Distribution</div>
            <img src="${chartImg}" style="width: 250px; height: auto;" />
        </div>

        <div style="font-size: 15px; font-weight: 800; margin-bottom: 18px; color: #333; border-left: 5px solid ${primaryColor}; padding-left: 14px; text-transform: uppercase; letter-spacing: 0.8px;">
            Breakdown Analysis
        </div>
        
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 40px; background: white;">
            <thead>
                <tr style="background: #f8f9fa;">
                    <th style="padding: 16px; text-align: left; border-bottom: 2px solid #eee; font-weight: 700; color: #444; font-size: 14px;">Title</th>
                    <th style="padding: 16px; text-align: right; border-bottom: 2px solid #eee; font-weight: 700; color: #444; font-size: 14px;">Duration & Share</th>
                </tr>
            </thead>
            <tbody>
                ${itemsHtml}
            </tbody>
        </table>
    </div>
  `;

    const btnText = elBtnExportPDF.innerHTML;
    elBtnExportPDF.innerHTML = 'Exporting...';
    elBtnExportPDF.disabled = true;

    try {
        const result = await window.timeflow.summary.exportPDF(pdfHtml);
        if (result.success) {
            // Worked!
        } else if (result.error) {
            alert('Export failed: ' + result.error);
        }
    } finally {
        elBtnExportPDF.innerHTML = btnText;
        elBtnExportPDF.disabled = false;
    }
});

async function loadSummary() {
    let dateFilter = '';
    const p = state.summaryPeriod;
    if (p === 'today') dateFilter = ` AND DATE(te.started_at) = CURDATE()`;
    else if (p === 'week') dateFilter = ` AND te.started_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)`;
    else if (p === 'month') dateFilter = ` AND te.started_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`;
    else if (p === 'last3months') dateFilter = ` AND te.started_at >= DATE_SUB(CURDATE(), INTERVAL 3 MONTH)`;
    else if (p === 'year') dateFilter = ` AND te.started_at >= DATE_FORMAT(CURDATE(), '%Y-01-01')`;

    let groupedQuery = '';
    if (state.summaryView === 'tasks') {
        groupedQuery = `
            SELECT t.title AS name, IFNULL(p.color, '#6ad314') AS color, SUM(te.duration_seconds) AS seconds
            FROM time_entries te
            JOIN tasks t ON te.task_id = t.id
            LEFT JOIN projects p ON t.project_id = p.id
            WHERE te.entry_type = 'work'${dateFilter}
            GROUP BY t.id, t.title, p.color
            ORDER BY seconds DESC
        `;
    } else {
        groupedQuery = `
            SELECT IFNULL(p.name, 'No Project') AS name, IFNULL(p.color, '#6b6b80') AS color, SUM(te.duration_seconds) AS seconds
            FROM time_entries te
            LEFT JOIN tasks t ON te.task_id = t.id
            LEFT JOIN projects p ON t.project_id = p.id
            WHERE te.entry_type = 'work'${dateFilter}
            GROUP BY p.id, name, color
            ORDER BY seconds DESC
        `;
    }

    const groupedRes = await dbQuery(groupedQuery);
    const totalRes = await dbQuery(`
        SELECT entry_type, SUM(duration_seconds) AS seconds
        FROM time_entries te
        WHERE 1=1 ${dateFilter}
        GROUP BY entry_type
    `);

    const stats = (totalRes.rows || []).reduce((acc, r) => {
        acc[r.entry_type] = Number(r.seconds) || 0;
        return acc;
    }, { work: 0, break: 0 });

    const totalWork = stats.work || 0;
    const totalBreak = stats.break || 0;

    // Update Global Totals
    const elViewType = $('summary-view-type');
    if (elViewType) elViewType.textContent = (state.summaryView === 'tasks' ? 'by task' : 'by project');

    elSummaryTotal.textContent = formatDuration(totalWork);

    // Update Analytics Chart
    updateSummaryChart(groupedRes.rows || []);

    const elWorkContainer = $('summary-work-bars');
    const elRestContainer = $('summary-rest-bars');
    if (!elWorkContainer || !elRestContainer) return;

    elWorkContainer.innerHTML = '';
    elRestContainer.innerHTML = '';

    const rows = groupedRes.rows || [];
    if (rows.length === 0 && totalBreak === 0) {
        elEmptySummary.style.display = '';
        $('summary-details').style.display = 'none';
        return;
    }
    elEmptySummary.style.display = 'none';
    $('summary-details').style.display = 'block';

    // Render Each Productivity Bar
    rows.forEach(row => {
        const rowSeconds = Number(row.seconds) || 0;
        const pct = totalWork > 0 ? Math.round((rowSeconds / totalWork) * 100) : 0;
        const item = document.createElement('div');
        item.className = 'summary-bar-item';
        item.innerHTML = `
            <div class="summary-bar-info">
                <span class="summary-bar-name">
                    <span style="width:8px;height:8px;border-radius:50%;background:${row.color};display:inline-block;flex-shrink:0;"></span>
                    ${escHtml(row.name)}
                </span>
                <span class="summary-bar-time">${formatDuration(rowSeconds)} · ${pct}%</span>
            </div>
            <div class="summary-bar-track">
                <div class="summary-bar-fill" style="--bar-color:${row.color}; width:0%"></div>
            </div>
        `;
        elWorkContainer.appendChild(item);

        // Trigger fill animation
        setTimeout(() => {
            const fill = item.querySelector('.summary-bar-fill');
            if (fill) fill.style.width = pct + '%';
        }, 50);
    });

    // Add Break Time Summary if applicable
    if (totalBreak > 0) {
        const breakItem = document.createElement('div');
        breakItem.className = 'summary-bar-item';
        breakItem.innerHTML = `
            <div class="summary-bar-info">
                <span class="summary-bar-name"><span style="width:8px;height:8px;border-radius:50%;background:var(--accent-break);display:inline-block;"></span> ☕ Break Time</span>
                <span class="summary-bar-time">${formatDuration(totalBreak)}</span>
            </div>
            <div class="summary-bar-track"><div class="summary-bar-fill" style="--bar-color:var(--accent-break); width:100%"></div></div>
        `;
        elRestContainer.appendChild(breakItem);
    }
}
// ─────────────────────────────────────────────────────────────────────────────
// SETTINGS
// ─────────────────────────────────────────────────────────────────────────────

$('btn-settings').addEventListener('click', async () => {
    $('input-work-mins').value = state.settings.workMins;
    $('input-break-mins').value = state.settings.breakMins;
    $('input-idle-mins').value = state.settings.idleMins;
    $('toggle-always-on-top').checked = state.settings.alwaysOnTop;
    $('toggle-sounds').checked = state.settings.soundEnabled;

    // Load DB Config
    if (window.timeflow) {
        const config = await window.timeflow.db.getConfig();
        $('input-db-host').value = config.host || 'localhost';
        $('input-db-port').value = config.port || 3306;
        $('input-db-user').value = config.user || 'root';
        $('input-db-name').value = config.database || 'timeflow';
        $('input-db-password').value = config.password || '';
    }

    openModal('modal-settings');
});

$('btn-save-settings').addEventListener('click', async () => {
    const workMins = Math.max(1, parseInt($('input-work-mins').value) || 25);
    const breakMins = Math.max(1, parseInt($('input-break-mins').value) || 5);
    const idleMins = Math.max(1, parseInt($('input-idle-mins').value) || 20);
    const aot = $('toggle-always-on-top').checked;
    const sounds = $('toggle-sounds').checked;

    state.settings.workMins = workMins;
    state.settings.breakMins = breakMins;
    state.settings.idleMins = idleMins;
    state.settings.alwaysOnTop = aot;
    state.settings.soundEnabled = sounds;

    state.timer.workSeconds = workMins * 60;
    state.timer.breakSeconds = breakMins * 60;

    // 1. Sync Timer Settings to Main
    if (window.timeflow) {
        window.timeflow.timer.updateSettings({
            workSeconds: state.timer.workSeconds,
            breakSeconds: state.timer.breakSeconds,
            idleMins: state.settings.idleMins
        });
    }

    // 2. Sync DB Config to Main & Reconnect
    if (window.timeflow) {
        const dbConfig = {
            host: $('input-db-host').value.trim() || 'localhost',
            port: parseInt($('input-db-port').value) || 3306,
            user: $('input-db-user').value.trim() || 'root',
            password: $('input-db-password').value,
            database: $('input-db-name').value.trim() || 'timeflow'
        };
        const result = await window.timeflow.db.saveConfig(dbConfig);
        if (!result.success) {
            alert(`Database Connection Failed: ${result.error}`);
            $('db-banner').style.display = '';
        } else {
            $('db-banner').style.display = 'none';
        }
    }

    // 3. Persist individual settings to DB (if possible)
    try {
        await dbQuery("INSERT INTO settings (`key`,value) VALUES ('pomodoro_work_minutes',?) ON DUPLICATE KEY UPDATE value=?", [String(workMins), String(workMins)]);
        await dbQuery("INSERT INTO settings (`key`,value) VALUES ('pomodoro_break_minutes',?) ON DUPLICATE KEY UPDATE value=?", [String(breakMins), String(breakMins)]);
        await dbQuery("INSERT INTO settings (`key`,value) VALUES ('always_on_top',?) ON DUPLICATE KEY UPDATE value=?", [String(aot), String(aot)]);
        await dbQuery("INSERT INTO settings (`key`,value) VALUES ('sound_enabled',?) ON DUPLICATE KEY UPDATE value=?", [String(sounds), String(sounds)]);
        await dbQuery("INSERT INTO settings (`key`,value) VALUES ('idle_reminder_minutes',?) ON DUPLICATE KEY UPDATE value=?", [String(idleMins), String(idleMins)]);
    } catch (e) {
        console.error("Failed to save settings to DB (might be disconnected)", e);
    }

    // Apply always-on-top
    if (window.timeflow) window.timeflow.window.setAlwaysOnTop(aot);

    // Reset timer UI if not running
    if (!state.timer.running) updateTimerUI(0);

    closeModal();
    loadProjects(); // Refresh everything in case DB changed
});

// ─────────────────────────────────────────────────────────────────────────────
// MODAL CLOSE
// ─────────────────────────────────────────────────────────────────────────────

document.addEventListener('click', (e) => {
    if (e.target.dataset.close) closeModal();
    if (e.target === elModalOverlay) closeModal();
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
});

// ─────────────────────────────────────────────────────────────────────────────
// WINDOW CONTROLS
// ─────────────────────────────────────────────────────────────────────────────

$('btn-minimize').addEventListener('click', () => {
    window.timeflow?.window.minimize();
});

// Mini Mode
async function toggleMiniMode() {
    state.isMiniMode = !state.isMiniMode;
    document.body.classList.toggle('is-mini', state.isMiniMode);
    $('mini-view').style.display = state.isMiniMode ? 'flex' : 'none';

    if (window.timeflow) {
        await window.timeflow.window.setMiniMode(state.isMiniMode);
    }
}

$('btn-mini-mode').addEventListener('click', toggleMiniMode);

$('mini-view').addEventListener('dblclick', toggleMiniMode);

$('btn-maximize-mini').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMiniMode();
});

// ─────────────────────────────────────────────────────────────────────────────
// SELECTS — populate helpers
// ─────────────────────────────────────────────────────────────────────────────

function populateProjectSelects() {
    // Timer project select
    const val = elSelectProject.value;
    elSelectProject.innerHTML = '<option value="">Select project…</option>';
    state.projects.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id; opt.textContent = p.name;
        if (String(p.id) === val) opt.selected = true;
        elSelectProject.appendChild(opt);
    });

    // Task modal project select
    const selTask = $('input-task-project');
    const valTask = selTask.value;
    selTask.innerHTML = '<option value="">— Select Project —</option>';
    state.projects.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id; opt.textContent = p.name;
        if (String(p.id) === valTask) opt.selected = true;
        selTask.appendChild(opt);
    });
}

async function populateTaskSelect(projectId, selectTaskId = null) {
    elSelectTask.innerHTML = '<option value="">Select task…</option>';
    if (!projectId) return;

    const result = await dbQuery(
        `SELECT id, title FROM tasks WHERE project_id=? AND status != 'done' ORDER BY created_at DESC`,
        [projectId]
    );
    (result.rows || []).forEach(t => {
        const opt = document.createElement('option');
        opt.value = t.id; opt.textContent = t.title;
        if (selectTaskId && t.id === selectTaskId) opt.selected = true;
        elSelectTask.appendChild(opt);
    });

    if (selectTaskId) state.timer.selectedTaskId = selectTaskId;
}

// ─────────────────────────────────────────────────────────────────────────────
// ESCAPE HTML
// ─────────────────────────────────────────────────────────────────────────────

function escHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ─────────────────────────────────────────────────────────────────────────────
// SETTINGS LOADER (from DB on startup)
// ─────────────────────────────────────────────────────────────────────────────

async function loadSettings() {
    const result = await dbQuery('SELECT `key`, value FROM settings');
    (result.rows || []).forEach(row => {
        if (row.key === 'pomodoro_work_minutes') state.settings.workMins = parseInt(row.value) || 25;
        if (row.key === 'pomodoro_break_minutes') state.settings.breakMins = parseInt(row.value) || 5;
        if (row.key === 'always_on_top') state.settings.alwaysOnTop = row.value === 'true';
        if (row.key === 'sound_enabled') state.settings.soundEnabled = row.value === 'true';
        if (row.key === 'idle_reminder_minutes') state.settings.idleMins = parseInt(row.value) || 20;
    });

    state.timer.workSeconds = state.settings.workMins * 60;
    state.timer.breakSeconds = state.settings.breakMins * 60;

    // IMPORTANT: Sync these loaded settings to the Main process immediately
    if (window.timeflow) {
        window.timeflow.timer.updateSettings({
            workSeconds: state.timer.workSeconds,
            breakSeconds: state.timer.breakSeconds,
            idleMins: state.settings.idleMins
        });
        window.timeflow.window.setAlwaysOnTop(state.settings.alwaysOnTop);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────────────────────────────────────

async function init() {
    // Check DB connection
    if (window.timeflow) {
        const status = await window.timeflow.db.getStatus();
        $('db-banner').style.display = status.connected ? 'none' : '';
    }

    await loadSettings();
    await loadProjects();
    await loadTasks();

    // Restore timer state from main process
    if (window.timeflow) {
        const timerState = await window.timeflow.timer.getState();
        state.timer.seconds = timerState.seconds;
        state.timer.running = timerState.running;
        state.timer.mode = timerState.mode;
        state.timer.pomodoroEnabled = timerState.pomodoroEnabled;
        state.timer.workSeconds = timerState.workSeconds;
        state.timer.breakSeconds = timerState.breakSeconds;

        elTogglePomodoro.checked = timerState.pomodoroEnabled;
        updateTimerUI(timerState.seconds);
    }
}

init().catch(console.error);
