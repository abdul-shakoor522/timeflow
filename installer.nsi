; TimeFlow NSIS Installer Configuration
; Custom wizard steps and appearance

!include "MUI2.nsh"
!include "LogicLib.nsh"

; Installer attributes
Name "TimeFlow - Productivity Timer"
OutFile "TimeFlow-Installer.exe"
InstallDir "$PROGRAMFILES\TimeFlow"

; MUI Settings
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_LANGUAGE "English"

; Custom wizardStyle
BrandingText "TimeFlow © 2026 | MIT Licensed"

; Install section
Section "Install TimeFlow"
  SetOutPath "$INSTDIR"
  ; Files are handled by electron-builder
  
  ; Create START Menu shortcuts
  CreateDirectory "$SMPROGRAMS\TimeFlow"
  CreateShortcut "$SMPROGRAMS\TimeFlow\TimeFlow.lnk" "$INSTDIR\TimeFlow.exe"
  CreateShortcut "$SMPROGRAMS\TimeFlow\Uninstall.lnk" "$INSTDIR\Uninstall.exe"
  
  ; Create Desktop shortcut (if user selects)
  ${If} $createDesktopShortcut == 1
    CreateShortcut "$DESKTOP\TimeFlow.lnk" "$INSTDIR\TimeFlow.exe"
  ${EndIf}
  
  ; Create uninstaller
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  
  ; Add to Control Panel Add/Remove Programs
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\TimeFlow" \
    "DisplayName" "TimeFlow"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\TimeFlow" \
    "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\TimeFlow" \
    "Publisher" "TimeFlow Contributors"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\TimeFlow" \
    "URLInfoAbout" "https://github.com/your-username/timeflow"
SectionEnd

; Uninstall section
Section "Uninstall"
  ; Remove START Menu shortcuts
  Delete "$SMPROGRAMS\TimeFlow\TimeFlow.lnk"
  Delete "$SMPROGRAMS\TimeFlow\Uninstall.lnk"
  RMDir "$SMPROGRAMS\TimeFlow"
  
  ; Remove Desktop shortcut
  Delete "$DESKTOP\TimeFlow.lnk"
  
  ; Remove registry entries
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\TimeFlow"
  
  ; Remove installation directory
  RMDir /r "$INSTDIR"
SectionEnd
