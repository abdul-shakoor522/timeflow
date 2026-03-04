// Runs all table migrations in order.
// Safe to run multiple times (CREATE TABLE IF NOT EXISTS).

async function runMigrations(pool) {
  const conn = pool;

  await conn.execute(`
    CREATE TABLE IF NOT EXISTS projects (
      id         INT AUTO_INCREMENT PRIMARY KEY,
      name       VARCHAR(255) NOT NULL,
      color      VARCHAR(20)  NOT NULL DEFAULT '#6ad314',
      created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await conn.execute(`
    CREATE TABLE IF NOT EXISTS tasks (
      id         INT AUTO_INCREMENT PRIMARY KEY,
      project_id INT          NOT NULL,
      title      VARCHAR(255) NOT NULL,
      priority   ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
      due_date   DATE         NULL,
      status     ENUM('todo','in_progress','done') NOT NULL DEFAULT 'todo',
      created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await conn.execute(`
    CREATE TABLE IF NOT EXISTS time_entries (
      id               INT AUTO_INCREMENT PRIMARY KEY,
      task_id          INT     NULL,
      started_at       DATETIME NULL,
      ended_at         DATETIME NULL,
      duration_seconds INT     NOT NULL DEFAULT 0,
      entry_type       ENUM('work','break') NOT NULL DEFAULT 'work',
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await conn.execute(`
    CREATE TABLE IF NOT EXISTS settings (
      \`key\`   VARCHAR(100) PRIMARY KEY,
      value    TEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Force task_id to be nullable for existing users
  try {
    await conn.execute('ALTER TABLE time_entries MODIFY task_id INT NULL');
  } catch (e) { /* Already NULL or table missing */ }

  // Seed default settings (INSERT IGNORE = skip if already exists)
  const defaults = [
    ['pomodoro_work_minutes', '25'],
    ['pomodoro_break_minutes', '5'],
    ['always_on_top', 'true'],
    ['idle_reminder_minutes', '20'],
  ];

  for (const [key, value] of defaults) {
    await conn.execute(
      'INSERT IGNORE INTO settings (`key`, value) VALUES (?, ?)',
      [key, value]
    );
  }

  // ─── PERFORMANCE INDEXES ────────────────────────────────────────────────────
  // These indexes dramatically speed up queries for filtering, joining, and grouping
  
  // Tasks indexes
  try {
    await conn.execute('CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id)');
    await conn.execute('CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status)');
    await conn.execute('CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at DESC)');
  } catch (e) { /* Index may already exist */ }

  // Time entries indexes (critical for summary queries)
  try {
    await conn.execute('CREATE INDEX IF NOT EXISTS idx_time_entries_task_id ON time_entries(task_id)');
    await conn.execute('CREATE INDEX IF NOT EXISTS idx_time_entries_started_at ON time_entries(started_at DESC)');
    await conn.execute('CREATE INDEX IF NOT EXISTS idx_time_entries_entry_type ON time_entries(entry_type)');
    // Composite index for summary WHERE clauses
    await conn.execute('CREATE INDEX IF NOT EXISTS idx_time_entries_type_date ON time_entries(entry_type, started_at DESC)');
  } catch (e) { /* Index may already exist */ }

  // Projects indexes
  try {
    await conn.execute('CREATE INDEX IF NOT EXISTS idx_projects_created_at ON projects(created_at DESC)');
  } catch (e) { /* Index may already exist */ }

  console.log('✅ Migrations complete (with performance indexes)');
}

module.exports = { runMigrations };
