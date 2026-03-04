const mysql = require('mysql2/promise');
const migrations = require('./migrations');
const path = require('path');
const fs = require('fs');
const os = require('os');

// ─── QUERY CACHE ────────────────────────────────────────────────────────────
// Simple in-memory cache for expensive queries (TTL prevents stale data)
const queryCache = {
  storage: {},
  set(key, value, ttlMs = 5 * 60 * 1000) {
    this.storage[key] = { value, expireAt: Date.now() + ttlMs };
    console.log(`📦 Cached: ${key}`);
  },
  get(key) {
    const cached = this.storage[key];
    if (!cached) return null;
    if (Date.now() > cached.expireAt) {
      delete this.storage[key];
      return null;
    }
    return cached.value;
  },
  clear(pattern = null) {
    if (!pattern) {
      this.storage = {};
      return;
    }
    Object.keys(this.storage).forEach(k => {
      if (k.includes(pattern)) delete this.storage[k];
    });
  }
};

// ─── Config ──────────────────────────────────────────────────────────────────
const CONFIG_DIR = path.join(os.homedir(), '.timeflow');
const CONFIG_FILE = path.join(CONFIG_DIR, 'db-config.json');

const DEFAULT_CONFIG = {
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: '',
    database: 'timeflow',
};

function loadConfig() {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
        }
    } catch (e) {
        console.warn('Could not read db-config.json, using defaults');
    }
    return DEFAULT_CONFIG;
}

function saveConfig(config) {
    if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
}

// ─── Connection Pool ─────────────────────────────────────────────────────────
let pool = null;
let status = { connected: false, error: null };

async function initialize() {
    const config = loadConfig();

    // First connect without selecting a database → create it if needed
    const adminPool = await mysql.createPool({
        host: config.host,
        port: config.port,
        user: config.user,
        password: config.password,
        waitForConnections: true,
        connectionLimit: 2,
    });

    const [rows] = await adminPool.execute(
        `CREATE DATABASE IF NOT EXISTS \`${config.database}\`
     CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await adminPool.end();

    // Now create the real pool pointing at our database
    pool = await mysql.createPool({
        host: config.host,
        port: config.port,
        user: config.user,
        password: config.password,
        database: config.database,
        waitForConnections: true,
        connectionLimit: 10,
        timezone: 'Z',
    });

    // Run migrations
    await migrations.runMigrations(pool);

    status = { connected: true, error: null };
    console.log(`✅ Connected to MySQL → ${config.database}`);
    return pool;
}

function getConnection() {
    if (!pool) throw new Error('Database not initialized');
    return pool;
}

function getStatus() {
    return status;
}

module.exports = { 
    initialize, 
    getConnection, 
    getStatus, 
    loadConfig, 
    saveConfig,
    getCache: () => queryCache,
    clearCache: (pattern) => queryCache.clear(pattern)
};
