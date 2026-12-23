# The installer in the app's own colours (the tokens in src/index.css). electron-builder includes this file by itself.
!define MUI_BGCOLOR "F4ECDA"   # paper
!define MUI_TEXTCOLOR "2A241B" # paper-ink
!define HEADER_BGCOLOR "17191D" # surface
!define HEADER_TEXTCOLOR "ECE9E2" # ink
!define HEADER_MUTEDCOLOR "A9A79F" # muted
SetFont "Segoe UI" 9

!macro customHeader # runs last, when the window's own variables exist
  ManifestDPIAware true # sharp text on scaled screens

  !ifndef BUILD_UNINSTALLER
  Function themeWindow
    # Title bar: background and text (0x00BBGGRR). Windows 11 only, older versions ignore it.
    System::Call 'dwmapi::DwmSetWindowAttribute(p$HWNDPARENT, i35, *i0x1D1917, i4)'
    System::Call 'dwmapi::DwmSetWindowAttribute(p$HWNDPARENT, i36, *i0xE2E9EC, i4)'

    SetCtlColors $HWNDPARENT "" "${MUI_BGCOLOR}"
    SetCtlColors $mui.Header.Background "" "${HEADER_BGCOLOR}"
    SetCtlColors $mui.Header.Image "" "${HEADER_BGCOLOR}"
    SetCtlColors $mui.Header.Text "${HEADER_TEXTCOLOR}" "${HEADER_BGCOLOR}"
    SetCtlColors $mui.Header.SubText "${HEADER_MUTEDCOLOR}" "${HEADER_BGCOLOR}"
    SetCtlColors $mui.Branding.Background "" "${MUI_BGCOLOR}"
    SetCtlColors $mui.Branding.Text "6B6354" "${MUI_BGCOLOR}"
    # The corners around the rounded buttons
    SetCtlColors $mui.Button.Next "" "${MUI_BGCOLOR}"
    SetCtlColors $mui.Button.Cancel "" "${MUI_BGCOLOR}"
    SetCtlColors $mui.Button.Back "" "${MUI_BGCOLOR}"
  FunctionEnd
  !endif
!macroend

# The .exe is left exactly as Electron ships it, because antivirus programs hold back a changed one for up to a
# minute. So our icon is a file next to it, and the shortcuts and the Windows app list point to that.
!macro iconOnShortcut LINK
  ${If} ${FileExists} "${LINK}"
    CreateShortCut "${LINK}" "$appExe" "" "$INSTDIR\resources\icon.ico" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "${LINK}" "${APP_ID}"
  ${EndIf}
!macroend

!macro customInstall
  !insertmacro iconOnShortcut "$newStartMenuLink"
  !insertmacro iconOnShortcut "$newDesktopLink"
  !insertmacro iconOnShortcut "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\${SHORTCUT_NAME}.lnk"
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "DisplayIcon" "$INSTDIR\resources\icon.ico"
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)' # show the icons now
!macroend

!ifndef BUILD_UNINSTALLER
  !define MUI_CUSTOMFUNCTION_GUIINIT themeWindow

  # Paints the page and everything on it.
  Function themePage
    FindWindow $0 "#32770" "" $HWNDPARENT
    SetCtlColors $0 "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
    StrCpy $1 0
    loop:
      FindWindow $1 "" "" $0 $1
      StrCmp $1 0 done
      SetCtlColors $1 "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
      Goto loop
    done:
    # Progress bar (only on the install page). Windows ignores its colours until its theme is off.
    GetDlgItem $1 $0 1004
    System::Call 'uxtheme::SetWindowTheme(p$1, w" ", w" ")'
    SendMessage $1 0x409 0 0x4A73D9 # PBM_SETBARCOLOR, the orange of the logo
    SendMessage $1 0x2001 0 0xC0D9E4 # PBM_SETBKCOLOR
  FunctionEnd

  !macro customWelcomePage # first hook: colours the "who is it for" page that follows
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW themePage
  !macroend

  # The folder page is added here, not with "allowToChangeInstallationDirectory", because only here it can be coloured.
  !macro customPageAfterChangeDir
    !include StrContains.nsh
    !insertmacro skipPageIfUpdated
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW themePage
    !insertmacro MUI_PAGE_DIRECTORY

    # Always install in a folder of our own: the uninstaller deletes the whole folder.
    Function ownFolder
      ${StrContains} $0 "${APP_FILENAME}" $INSTDIR
      ${If} $0 == ""
        StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
      ${EndIf}
    FunctionEnd
    !define MUI_PAGE_CUSTOMFUNCTION_PRE ownFolder
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW themePage
  !macroend
!endif
