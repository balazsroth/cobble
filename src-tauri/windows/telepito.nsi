; A Cobble telepítője. Rendszergazdai jog nem kell, csak a saját felhasználóhoz telepít.
Unicode true
!include MUI2.nsh
!include FileFunc.nsh
!ifndef VER
  !define VER "0.1.0"
!endif
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Cobble"
!define WV "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
Name "Cobble"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Cobble"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "${SRC}\icons\icon.ico"
!define MUI_UNICON "${SRC}\icons\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Cobble.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Hungarian"
VIProductVersion "${VER}.0"
VIAddVersionKey /LANG=1038 "ProductName" "Cobble"
VIAddVersionKey /LANG=1038 "FileDescription" "Cobble telepítő"
VIAddVersionKey /LANG=1038 "FileVersion" "${VER}"
VIAddVersionKey /LANG=1038 "LegalCopyright" "Cobble"

Function .onInit
  ; A megjelenítéshez a Windows WebView2 része kell. Windows 11-en gyárilag ott van.
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\${WV}" "pv"
  StrCmp $0 "" 0 ok
  ReadRegStr $0 HKLM "SOFTWARE\${WV}" "pv"
  StrCmp $0 "" 0 ok
  ReadRegStr $0 HKCU "Software\${WV}" "pv"
  StrCmp $0 "" 0 ok
  MessageBox MB_YESNO|MB_ICONINFORMATION "A Cobble futásához a Microsoft WebView2 kell, ami hiányzik erről a gépről. Megnyissam a Microsoft letöltőoldalát? A telepítés közben folytatódik." /SD IDNO IDNO ok
  ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/"
ok:
FunctionEnd

Section
  SetOutPath "$INSTDIR"
  ; Frissítéskor a futó Cobble zárolja a saját fájlját.
retry:
  ClearErrors
  SetOverwrite try
  File "/oname=Cobble.exe" "${BIN}\cobble.exe"
  IfErrors 0 copied
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Zárd be a futó Cobble ablakot, majd próbáld újra." /SD IDCANCEL IDRETRY retry
  Abort
copied:
  SetOverwrite on
  ; Csak a Linuxon fordított változatnak kell külön.
  File /nonfatal "${BIN}\WebView2Loader.dll"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Cobble.lnk" "$INSTDIR\Cobble.exe"

  WriteRegStr HKCU "Software\Classes\Cobble.Lap" "" "Cobble lap"
  ; Külön ikonfájl, verziószámmal, mert a Windows a régi ikont megjegyezné.
  Delete "$INSTDIR\lap-*.ico"
  File "/oname=lap-${VER}.ico" "${SRC}\icons\icon.ico"
  WriteRegStr HKCU "Software\Classes\Cobble.Lap\DefaultIcon" "" "$INSTDIR\lap-${VER}.ico"
  WriteRegStr HKCU "Software\Classes\Cobble.Lap\shell\open\command" "" '"$INSTDIR\Cobble.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\.cobble" "" "Cobble.Lap"
  WriteRegStr HKCU "Software\Classes\.cobble" "PerceivedType" "text"
  WriteRegStr HKCU "Software\Classes\.cobble\OpenWithProgids" "Cobble.Lap" ""
  WriteRegStr HKCU "Software\Classes\.lapka" "" "Cobble.Lap"

  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Cobble"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\Cobble.exe"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" $0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
  ; A lapjaid (Dokumentumok\Cobble) a helyükön maradnak.
  Delete "$INSTDIR\Cobble.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\lap-*.ico"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Cobble.lnk"
  DeleteRegKey HKCU "Software\Classes\Cobble.Lap"
  DeleteRegKey HKCU "Software\Classes\.cobble"
  DeleteRegKey HKCU "Software\Classes\.lapka"
  DeleteRegKey HKCU "${UNKEY}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
