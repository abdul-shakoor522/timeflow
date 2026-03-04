# TimeFlow - Productivity Timer for Windows

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Version](https://img.shields.io/badge/version-1.0.0-brightgreen.svg)
![Open Source](https://img.shields.io/badge/open--source-%E2%9C%93-brightgreen)

A minimal, always-on-top Pomodoro timer for Windows with advanced time tracking, analytics, and reporting. Built with Electron and designed for freelancers and productivity enthusiasts.

## ✨ Features

### ⏱️ Pomodoro Timer
- Customizable work/break intervals (default: 25min/5min)
- Multiple timer modes: Pomodoro, manual, break
- Notification sounds when sessions complete
- Always-on-top window option
- Mini-mode for unobtrusive tracking

### 📊 Time Tracking & Analytics
- Automatic time entry recording
- Per-task and per-project summaries
- Daily, weekly, monthly, and yearly reports
- Visual pie charts showing productivity breakdown
- Filter by project or view all tasks

### 📁 Project & Task Management
- Organize work by projects with custom colors
- Add tasks with priority levels (High/Medium/Low)
- Set due dates and track status
- Bulk operations and filtering
- Clean, intuitive UI

### 📄 Professional Reporting
- Export productivity reports to PDF
- Includes charts, time summaries, and task breakdown
- Customizable report layout
- Timestamped exports

### 💾 Data & Security
- Local MySQL database (single-user)
- Encrypted database credentials
- Automated weekly backups
- Data import/export for portability
- Backup restore with validation

### 🔄 Auto-Updates
- Check for new versions automatically
- Download and install in background
- Transparent update process

## 🚀 Getting Started

### Prerequisites
- Windows 10 or later
- MySQL 5.7+ (community edition is fine)
- 50MB free disk space

### Installation

1. **Download** the latest installer from [GitHub Releases](https://github.com/your-username/timeflow/releases)
2. **Run** `TimeFlow-1.0.0.exe` and follow the installer wizard
3. **Install MySQL** (if not already installed):
   - Download [MySQL Community Server](https://dev.mysql.com/downloads/mysql/)
   - Or use [XAMPP](https://www.apachefriends.org/) for MySQL + Apache
4. **Configure** MySQL connection in Settings
5. **Start** TimeFlow and create your first project!

### Quick Start

```
1. Create a Project
   • Click "Add Project" button
   • Choose name and color

2. Add Tasks
   • Click "Add Task" in the project
   • Set priority and due date
   • Click Save

3. Start Tracking
   • Select project and task from dropdown
   • Click Play button to start timer
   • Timer will count up (or down if Pomodoro mode)

4. View Reports
   • Go to Summary tab
   • Select date range
   • Click Export PDF to download report
```

## 📖 Documentation

- **[User Guide](docs/USER_GUIDE.md)** - Detailed feature walkthrough
- **[Architecture](docs/ARCHITECTURE.md)** - Technical design and code structure
- **[Database Schema](docs/DATABASE.md)** - Data model and migrations
- **[Development](docs/DEVELOPMENT.md)** - Setup for contributors

## 🏗️ Architecture

```
TimeFlow
├── main.js              # Electron main process
├── preload.js           # IPC bridge with Context Isolation
├── renderer/
│   ├── app.js          # UI logic & state management
│   ├── index.html      # Main window structure
│   └── index.css       # Design system & styles
└── database/
    ├── db.js           # MySQL connection & pooling
    └── migrations.js   # Schema initialization
```

### Key Components

| Component | Purpose |
|-----------|---------|
| **Main Process** | Window management, menu, IPC handlers |
| **Preload Bridge** | Secure IPC communication |
| **Renderer** | UI, timer logic, analytics, reporting |
| **Database** | MySQL connection, queries, caching |

## 🚢 Building & Distribution

### Development Build
```bash
# Install dependencies
npm install

# Start development mode
npm start
```

### Production Build
```bash
# Build Windows installer & portable exe
npm run build

# Release artifacts go to dist/
```

### Creating a Release

1. Update `package.json` version
2. Update `CHANGELOG.md`
3. Commit: `git commit -m "chore: Release v1.0.1"`
4. Tag: `git tag -a v1.0.1 -m "Release v1.0.1"`
5. Push: `git push origin v1.0.1`
6. GitHub Actions automatically builds and publishes

## 📊 Performance

| Metric | Target | Status |
|--------|--------|--------|
| Load 1000 tasks | <2s | ✅ |
| Scroll @ 60fps | 1000+ tasks | ✅ |
| Summary generation | <500ms | ✅ |
| Memory footprint | <150MB | ✅ |

## 🔐 Security

- ✅ Context Isolation enabled
- ✅ Preload script validation
- ✅ IPC message filtering
- ✅ Encrypted database credentials
- ✅ No remote code execution vectors
- ✅ SQL injection protection via parameterized queries

## 🤝 Contributing

We welcome contributions! Here's how:

1. **Fork** the repository
2. **Create** a feature branch (`git checkout -b feature/amazing-feature`)
3. **Commit** changes (`git commit -m 'Add amazing feature'`)
4. **Push** to branch (`git push origin feature/amazing-feature`)
5. **Open** a Pull Request

Please read [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## 📄 License

This project is licensed under the MIT License - see [LICENSE.txt](LICENSE.txt) for details.

### MIT License Summary
You're free to:
- ✅ Use commercially
- ✅ Modify the code
- ✅ Distribute copies
- ✅ Include in your own projects

You just need to:
- ⚠️ Include the license
- ⚠️ Include a copyright notice

## 💬 Support & Community

- **Issues**: [GitHub Issues](https://github.com/your-username/timeflow/issues)
- **Discussions**: [GitHub Discussions](https://github.com/your-username/timeflow/discussions)
- **Wiki**: [Documentation Wiki](https://github.com/your-username/timeflow/wiki)

## 🙏 Credits

Built with:
- [Electron](https://www.electronjs.org/) - Desktop app framework
- [MySQL](https://www.mysql.com/) - Database
- [Node.js](https://nodejs.org/) - Runtime

## 📈 Roadmap

### v1.1 (Coming Soon)
- [ ] Light theme toggle
- [ ] Keyboard shortcuts
- [ ] Task templates
- [ ] Custom time ranges

### v1.2
- [ ] Multi-user sync (cloud backend)
- [ ] Mobile companion app
- [ ] Team analytics

### v2.0
- [ ] Plugin system
- [ ] Custom integrations
- [ ] Advanced reporting

---

**Made with ❤️ by the TimeFlow community**

Questions? [Start a discussion](https://github.com/your-username/timeflow/discussions)
