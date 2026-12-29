; Per-user offline installer. Emit the uninstaller directly so Linux builds
; do not have to run a Windows executable to generate it.
!include "common.nsh"
!include "MUI2.nsh"
!include "extractAppPackage.nsh"
RequestExecutionLevel user
!define APP_ROOT "$LOCALAPPDATA\Programs\${PRODUCT_NAME}"
InstallDir "${APP_ROOT}"
!define UNINSTALL_REGISTRY_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}"
!define GAME "$INSTDIR\game\${APP_EXECUTABLE_FILENAME}"

!define MUI_WELCOMEPAGE_TEXT "Install ${PRODUCT_NAME} for this user. Setup creates shortcuts on the desktop and in the Start menu.$\r$\n$\r$\nPlease close the game before installing an update. Saved parties are kept separately."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "${GAME}"
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Remove ${PRODUCT_NAME} and its shortcuts? Your saved parties will stay on this computer."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro addLangs

Function .onInit
  !insertmacro check64BitAndSetRegView
FunctionEnd

Section "Game"
  SetShellVarContext current
  ; Keep the application directory private to this installer, even with /D.
  StrCpy $INSTDIR "${APP_ROOT}"
  InitPluginsDir
  SetOutPath "$INSTDIR\game"
  !insertmacro extractEmbeddedAppPackage
  IfFileExists "${GAME}" +2
    Abort "Could not unpack the game executable."
  IfFileExists "$INSTDIR\game\resources\app.asar" +2
    Abort "Could not unpack the game."
  WriteUninstaller "$INSTDIR\${UNINSTALL_FILENAME}"
  CreateShortcut "$DESKTOP\${PRODUCT_NAME}.lnk" "${GAME}" "" "${GAME}" 0
  CreateShortcut "$SMPROGRAMS\${PRODUCT_NAME}.lnk" "${GAME}" "" "${GAME}" 0
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayIcon" "${GAME}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "UninstallString" '"$INSTDIR\${UNINSTALL_FILENAME}"'
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" "EstimatedSize" ${ESTIMATED_SIZE}
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  ; A copied uninstaller must never remove a game folder beside the copy.
  StrCpy $INSTDIR "${APP_ROOT}"
  Delete "$DESKTOP\${PRODUCT_NAME}.lnk"
  Delete "$SMPROGRAMS\${PRODUCT_NAME}.lnk"
  DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
  SetOutPath "$TEMP"
  RMDir /r /REBOOTOK "$INSTDIR\game"
  Delete "$INSTDIR\${UNINSTALL_FILENAME}"
  RMDir "$INSTDIR"
SectionEnd
