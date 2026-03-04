const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell, Notification, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const db = require('./database/db');

// Auto-updater for GitHub releases
const { autoUpdater } = require('electron-updater');

let printWindow = null; // for headless printing

function showNotification(title, body, soundType = null) {
    if (Notification.isSupported()) {
        const notif = new Notification({
            title,
            body,
            silent: !!soundType, // if we play custom sound, silence system one
        });

        notif.on('click', () => {
            if (mainWindow) {
                if (mainWindow.isMinimized()) mainWindow.restore();
                mainWindow.show();
                mainWindow.focus();
            }
        });

        notif.show();

        if (soundType) {
            sendToRenderer('audio:play', { type: soundType });
        }
    }
}

let idleInterval = null;
let idleSeconds = 0;

function resetIdleCheck() {
    idleSeconds = 0;
}

function startIdleCheck() {
    if (idleInterval) clearInterval(idleInterval);
    idleInterval = setInterval(() => {
        if (!timerState.running && !timerState.paused) {
            idleSeconds++;
            const limit = (timerState.idleMins || 20) * 60;
            if (idleSeconds >= limit) {
                showNotification('TimeFlow Tracker', 'Don\'t forget to start tracking your time!', 'work_start');
                idleSeconds = 0; // Remind every X minutes if still idle
            }
        } else {
            idleSeconds = 0;
        }
    }, 1000);
}

let mainWindow;
let tray;
let timerInterval = null;

// ─── Timer State (lives in main process, survives minimize) ───────────────────
let timerState = {
    running: false,
    paused: false,
    seconds: 0,
    taskId: null,
    projectId: null,
    mode: 'work',          // 'work' | 'break'
    pomodoroEnabled: false,
    workSeconds: 25 * 60,
    breakSeconds: 5 * 60,
    idleMins: 20,
    startedAt: null,
};

// ─── Window ───────────────────────────────────────────────────────────────────
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 400,
        height: 720,
        minWidth: 320,
        minHeight: 450,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        resizable: true,
        skipTaskbar: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });

    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

    // Intercept close → hide to tray instead
    mainWindow.on('close', (e) => {
        if (!app.isQuiting) {
            e.preventDefault();
            mainWindow.hide();
        }
        return false;
    });
}

// ─── System Tray ─────────────────────────────────────────────────────────────
function createTray() {
    // Simple 16x16 purple square as placeholder icon
    const iconData = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAASklEQVQ4y2NgGAWDHfz' +
        'Pz8//TwMMAGgBQIYlFRoIoZSYAAQYuFQgyiKRhUCUBkGHCQEmGDMYAAAABJRU5ErkJggg==',
        'base64'
    );
    const icon = nativeImage.createFromBuffer(iconData);

    tray = new Tray(icon);
    tray.setToolTip('TimeFlow – Time Tracker');

    const contextMenu = Menu.buildFromTemplate([
        {
            label: 'Show TimeFlow',
            click: () => { mainWindow.show(); mainWindow.focus(); },
        },
        { type: 'separator' },
        {
            label: 'Quit TimeFlow',
            click: () => {
                app.isQuiting = true;
                app.quit();
            },
        },
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('click', () => { mainWindow.show(); mainWindow.focus(); });
    tray.on('double-click', () => { mainWindow.show(); mainWindow.focus(); });
}

// ─── Timer Logic (runs in main process) ──────────────────────────────────────
function startTimer() {
    if (timerInterval) return;
    timerState.running = true;
    timerState.paused = false;
    if (!timerState.startedAt) {
        timerState.startedAt = new Date().toISOString();
    }

    showNotification(
        timerState.mode === 'work' ? 'Deep Work Started' : 'Break Started',
        timerState.mode === 'work' ? 'Focus time – Make it count!' : 'Take a moment to breathe.',
        timerState.mode === 'work' ? 'work_start' : 'break_start'
    );

    timerInterval = setInterval(() => {
        timerState.seconds++;

        if (timerState.pomodoroEnabled) {
            const limit = timerState.mode === 'work'
                ? timerState.workSeconds
                : timerState.breakSeconds;

            if (timerState.seconds >= limit) {
                clearInterval(timerInterval);
                timerInterval = null;
                timerState.running = false;

                // Save completed session to DB (Work or Break)
                saveTimeEntry(timerState.mode, timerState.seconds);

                const completedMode = timerState.mode;
                timerState.mode = completedMode === 'work' ? 'break' : 'work';
                timerState.seconds = 0;
                timerState.startedAt = null;

                sendToRenderer('timer:session-end', {
                    completedMode,
                    nextMode: timerState.mode,
                });

                showNotification(
                    completedMode === 'work' ? 'Sprint Finished!' : 'Break Finished!',
                    completedMode === 'work' ? 'Time for a well-deserved break.' : 'Time to get back to work!',
                    'finish'
                );

                // Correctly auto-start the next session (Pomodoro flow)
                startTimer();
                return;
            }
        }

        sendToRenderer('timer:tick', {
            seconds: timerState.seconds,
            mode: timerState.mode,
            running: timerState.running,
            workSeconds: timerState.workSeconds,
            breakSeconds: timerState.breakSeconds,
            pomodoroEnabled: timerState.pomodoroEnabled,
        });
    }, 1000);
}

function pauseTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
    timerState.running = false;
    timerState.paused = true;
}

function resetTimer() {
    const entry = {
        taskId: timerState.taskId,
        startedAt: timerState.startedAt,
        endedAt: new Date().toISOString(),
        durationSeconds: timerState.seconds,
        entryType: timerState.mode,
    };

    pauseTimer();

    if (timerState.seconds > 0) {
        saveTimeEntry(timerState.mode, timerState.seconds);
    }

    timerState.seconds = 0;
    timerState.paused = false;
    timerState.startedAt = null;

    return entry;
}

function saveTimeEntry(entryType, durationSeconds) {
    if (durationSeconds <= 0) return;
    try {
        const conn = db.getConnection();
        conn.execute(
            `INSERT INTO time_entries (task_id, started_at, ended_at, duration_seconds, entry_type)
       VALUES (?, ?, ?, ?, ?)`,
            [
                timerState.taskId || null,
                timerState.startedAt,
                new Date().toISOString(),
                durationSeconds,
                entryType,
            ]
        );
    } catch (err) {
        console.error('Failed to save time entry:', err);
    }
}

function sendToRenderer(channel, data) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(channel, data);
    }
}

// ─── IPC: Timer ──────────────────────────────────────────────────────────────
ipcMain.handle('timer:start', (_, data) => {
    if (data.taskId !== undefined) timerState.taskId = data.taskId;
    if (data.projectId !== undefined) timerState.projectId = data.projectId;
    if (data.pomodoroEnabled !== undefined) timerState.pomodoroEnabled = data.pomodoroEnabled;
    if (data.workSeconds !== undefined) timerState.workSeconds = data.workSeconds;
    if (data.breakSeconds !== undefined) timerState.breakSeconds = data.breakSeconds;
    if (data.mode !== undefined) timerState.mode = data.mode;
    startTimer();
    return { success: true, state: timerState };
});

ipcMain.handle('timer:pause', () => {
    pauseTimer();
    return { success: true };
});

ipcMain.handle('timer:reset', async () => {
    const entry = resetTimer();
    return { success: true, entry };
});

ipcMain.handle('timer:get-state', () => timerState);

// ─── PDF EXPORT ─────────────────────────────────────────────────────────────
ipcMain.handle('export-pdf', async (event, htmlContent) => {
    const { filePath } = await dialog.showSaveDialog({
        title: 'Export Summary to PDF',
        defaultPath: path.join(app.getPath('documents'), `TimeFlow-Report-${new Date().toISOString().replace(/:/g, '-').split('.')[0]}.pdf`),
        filters: [{ name: 'PDF Files', extensions: ['pdf'] }]
    });

    if (!filePath) return { success: false };

    // Create a hidden window to render the PDF
    const printWin = new BrowserWindow({
        show: false,
        webPreferences: { nodeIntegration: false }
    });

    // We use a simple template for the PDF
    const fullHtml = `
    <html>
      <head>
        <style>
          body { font-family: 'Segoe UI', Arial, sans-serif; padding: 40px; color: #333; }
          .header { text-align: center; margin-bottom: 40px; border-bottom: 2px solid #6ad314; padding-bottom: 20px; }
          h1 { color: #6ad314; margin-bottom: 5px; }
          .meta { color: #666; font-size: 14px; }
          .summary-hero { text-align: center; margin-bottom: 40px; background: #f8f9fa; padding: 30px; border-radius: 12px; }
          .total-time { font-size: 42px; font-weight: bold; color: #6ad314; }
          .section-title { font-size: 18px; font-weight: bold; margin-bottom: 20px; color: #444; border-left: 4px solid #6ad314; padding-left: 10px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
          th { text-align: left; background: #eee; padding: 12px; border: 1px solid #ddd; }
          td { padding: 12px; border: 1px solid #ddd; }
          .footer { margin-top: 50px; text-align: center; font-size: 12px; color: #999; border-top: 1px solid #eee; padding-top: 10px; }
        </style>
      </head>
      <body>
        ${htmlContent}
        <div class="footer">Generated by TimeFlow Desktop App</div>
      </body>
    </html>
  `;

    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fullHtml)}`);

    try {
        const data = await printWin.webContents.printToPDF({
            printBackground: true,
            marginsType: 0, // No margins (handled by CSS)
            pageSize: 'A4'
        });
        fs.writeFileSync(filePath, data);
        printWin.close();
        shell.openPath(filePath);
        return { success: true, path: filePath };
    } catch (err) {
        printWin.close();
        return { success: false, error: err.message };
    }
});

ipcMain.handle('timer:setMode', (_, { mode }) => {
    if (!timerState.running) {
        timerState.mode = mode;
        timerState.seconds = 0;
    }
    return { success: true };
});

ipcMain.handle('timer:updateSettings', (_, { workSeconds, breakSeconds, idleMins }) => {
    timerState.workSeconds = workSeconds;
    timerState.breakSeconds = breakSeconds;
    if (idleMins !== undefined) timerState.idleMins = idleMins;
    return { success: true };
});

// ─── IPC: Window ─────────────────────────────────────────────────────────────
ipcMain.handle('window:minimize', () => {
    mainWindow.minimize();
});

ipcMain.handle('window:maximize', () => {
    if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
    } else {
        mainWindow.maximize();
    }
});

ipcMain.handle('window:hide', () => {
    mainWindow.hide();
});

ipcMain.handle('window:setAlwaysOnTop', (_, { value }) => {
    mainWindow.setAlwaysOnTop(value);
});

ipcMain.handle('window:setMiniMode', (_, { enabled }) => {
    if (enabled) {
        mainWindow.setMinimumSize(0, 0); // Allow shrinking
        mainWindow.setResizable(true);   // Must be resizable to setSize on some platforms
        mainWindow.setSize(100, 100);
        mainWindow.setResizable(false);  // Then lock it
        mainWindow.setAlwaysOnTop(true, 'screen-saver');
        mainWindow.setHasShadow(false);
    } else {
        mainWindow.setResizable(true);
        mainWindow.setMinimumSize(320, 450);
        mainWindow.setSize(400, 720);
        mainWindow.setAlwaysOnTop(true);
        mainWindow.setHasShadow(true);
    }
    mainWindow.center();
});

// ─── IPC: Database ────────────────────────────────────────────────────────────
ipcMain.handle('db:query', async (_, { sql, params }) => {
    try {
        const conn = db.getConnection();
        const [rows] = await conn.execute(sql, params || []);
        return { success: true, rows };
    } catch (err) {
        console.error('DB query error:', err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('db:getStatus', async () => {
    return db.getStatus();
});

ipcMain.handle('db:getConfig', async () => {
    return db.loadConfig();
});

ipcMain.handle('db:saveConfig', async (_, { config }) => {
    db.saveConfig(config);
    // Restart DB connection pool
    try {
        await db.initialize();
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// Check for updates (can be called from renderer UI)
ipcMain.handle('app:checkForUpdates', async () => {
    try {
        const result = await autoUpdater.checkForUpdates();
        if (result && result.updateInfo) {
            return {
                available: result.updateInfo.version !== app.getVersion(),
                currentVersion: app.getVersion(),
                latestVersion: result.updateInfo.version,
                releaseNotes: result.updateInfo.releaseNotes
            };
        }
        return { available: false, currentVersion: app.getVersion() };
    } catch (err) {
        console.error('Update check error:', err);
        return { available: false, error: err.message, currentVersion: app.getVersion() };
    }
});

// ─── App Lifecycle ────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
    if (process.platform === 'win32') {
        app.setAppUserModelId('com.timeflow.app');
    }
    createWindow();
    createTray();

    // Auto-start with Windows
    app.setLoginItemSettings({
        openAtLogin: true,
        path: process.execPath,
    });

    // Initialize database
    try {
        await db.initialize();
        console.log('Database initialized successfully');
        startIdleCheck();
    } catch (err) {
        console.error('Database initialization failed:', err.message);
    }

    // Setup auto-updater
    try {
        autoUpdater.checkForUpdatesAndNotify();
        // Check for updates weekly
        setInterval(() => {
            autoUpdater.checkForUpdates().catch(err => {
                console.log('Update check failed:', err);
            });
        }, 7 * 24 * 60 * 60 * 1000); // Every 7 days
    } catch (err) {
        console.log('Auto-updater not available:', err.message);
    }
});

// Prevent app from quitting when all windows are closed (tray app)
app.on('window-all-closed', (e) => {
    e.preventDefault();
});

app.on('activate', () => {
    if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
    }
});
