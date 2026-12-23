# The installer in the app's own look (the start screen in index.html). electron-builder includes this file by itself.
#
#   Welcome ──► Installing ──► Ready          drawn here, on one dark window
#      └─ Options: who for, which folder
#
# The uninstaller looks the same: Uninstall? ──► Removing ──► Removed. electron-builder compiles this file a second
# time for it, with BUILD_UNINSTALLER. NSIS wants "un." before the names of its functions: that is ${UN}.
#
# Pictures: build/installer/art.py. Silent runs (automatic updates) show and unpack none of this.
SetFont "Segoe UI" 9

!define BG "0E0F11"      # app
!define INK "ECE9E2"
!define MUTED "A9A79F"
!define WINDOW_W 640     # inside the window, at 100%
!define WINDOW_H 440
!define MOVIE_W 560      # the numbers art.py prints
!define MOVIE_OPEN 0x000D0000 # last frame, first frame
!define MOVIE_TIPS 0x01F3000E
!define MOVIE_TICK 0x01FF01F4
!define BYE_OPEN 0x000D0000
!define BYE_PAGES 0x002D000E
!define BYE_CLOSE 0x003F002E

# Is the app open? The standard check starts hidden PowerShell commands and kills the app. Antivirus programs distrust
# that, and killing can lose the reader's last change. Here Windows says if the program file is in use, and the app is
# asked to close.
!macro appIsOpen OUT
  # GENERIC_WRITE, no sharing, OPEN_EXISTING. Error 32: a running program holds the file.
  System::Call 'kernel32::CreateFile(t "$INSTDIR\${APP_EXECUTABLE_FILENAME}", i 0x40000000, i 0, p 0, i 3, i 0, p 0) p.r0 ?e'
  Pop ${OUT}
  System::Call 'kernel32::CloseHandle(p r0)'
!macroend

!macro customCheckAppRunning
  !insertmacro appIsOpen $1
  ${If} $1 == 32
    ${IfNot} ${isUpdated} # an update starts while the app is closing by itself
    ${AndIf} ${Cmd} `MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDCANCEL`
      Quit
    ${EndIf}
    ${Do}
      ${For} $3 1 40 # 10 seconds
        FindWindow $2 "Chrome_WidgetWin_1" "${PRODUCT_NAME}"
        ${If} $2 <> 0
          System::Call 'user32::PostMessage(p r2, i 0x10, p 0, p 0)' # WM_CLOSE
        ${EndIf}
        Sleep 250
        !insertmacro appIsOpen $1
        ${If} $1 != 32
          ${ExitFor}
        ${EndIf}
      ${Next}
      ${If} $1 != 32
        ${ExitDo}
      ${EndIf}
      ${IfNot} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY`
        Quit
      ${EndIf}
    ${Loop}
  ${EndIf}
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

!macro customHeader # runs last, when the window's own variables exist
  ManifestDPIAware true # sharp text on scaled screens
!macroend

!ifdef BUILD_UNINSTALLER
  !define UN "un."
  !define MUI_CUSTOMFUNCTION_UNGUIINIT un.openWindow
!else
  !define UN ""
  !define MUI_CUSTOMFUNCTION_GUIINIT openWindow
!endif
  !include nsDialogs.nsh
  AutoCloseWindow true # from "installing" straight to "ready"

  Var scale      # of the screen: 100, 125, 150...
  Var movieScale # the nearest movie we have
  Var page       # the page inside the window
  Var movie
  Var titleFont
  Var textFont
  Var smallFont
  Var note
  Var hot        # the button under the mouse
  # Each button: its window, and its two pictures.
  !macro buttonVars NAME
    Var ${NAME}
    Var ${NAME}Img
    Var ${NAME}Hot
  !macroend
  !insertmacro buttonVars close
  Var title
  Var subtitle
!ifdef BUILD_UNINSTALLER
  !insertmacro buttonVars uninstall
  !insertmacro buttonVars keep
!else
  !include StrContains.nsh
  Var everyone   # 1: install for all users
  Var folder     # chosen in Options, or empty
  Var target     # the folder shown in Options
  Var folderText
  Var radioMe
  Var radioAll
  !insertmacro buttonVars install
  !insertmacro buttonVars options
  !insertmacro buttonVars change
  !insertmacro buttonVars done
  !insertmacro buttonVars open
  Var o1 # what Options shows
  Var o2
  Var o3
  Var o4
  Var o5
  Var o6
!endif

  # OUT = a length at 100%, in this screen's pixels
  !macro px OUT LENGTH
    IntOp ${OUT} ${LENGTH} * $scale
    IntOp ${OUT} ${OUT} / 100
  !macroend

  !macro font OUT NAME SIZE WEIGHT
    !insertmacro px $0 -${SIZE} # below zero: the height of the letters
    System::Call 'gdi32::CreateFontW(i r0, i 0, i 0, i 0, i ${WEIGHT}, i 0, i 0, i 0, i 1, i 0, i 0, i 5, i 0, w "${NAME}") p .r1'
    StrCpy ${OUT} $1
  !macroend

  # A real button (keyboard, screen reader) that shows our picture. Windows' own edge, 4 px wide, is cut off.
  !macro btn NAME TEXT CX Y W H
    !insertmacro px $R4 ${W}
    !insertmacro px $R5 ${H}
    Push "$PLUGINSDIR\${NAME}.png"
    Push $R4
    Push $R5
    Call ${UN}loadPng
    Pop $${NAME}Img
    Push "$PLUGINSDIR\${NAME}-hover.png"
    Push $R4
    Push $R5
    Call ${UN}loadPng
    Pop $${NAME}Hot
    !insertmacro px $R6 ${CX}
    IntOp $R7 $R4 / 2
    IntOp $R6 $R6 - $R7
    IntOp $R6 $R6 - 4
    !insertmacro px $R7 ${Y}
    IntOp $R7 $R7 - 4
    IntOp $R4 $R4 + 8
    IntOp $R5 $R5 + 8
    nsDialogs::CreateControl BUTTON ${DEFAULT_STYLES}|${WS_TABSTOP}|${BS_BITMAP} 0 $R6 $R7 $R4 $R5 "${TEXT}"
    Pop $${NAME}
    System::Call 'uxtheme::SetWindowTheme(p $${NAME}, w " ", w " ")'
    SendMessage $${NAME} ${BM_SETIMAGE} ${IMAGE_BITMAP} $${NAME}Img
    IntOp $R4 $R4 - 5
    IntOp $R5 $R5 - 5
    System::Call 'gdi32::CreateRectRgn(i 5, i 5, i R4, i R5) p .R6'
    System::Call 'user32::SetWindowRgn(p $${NAME}, p R6, i 1)'
    ${NSD_OnClick} $${NAME} ${UN}${NAME}Click
  !macroend

  !macro label OUT TEXT X Y W H FONT COLOR STYLE
    !insertmacro px $R4 ${X}
    !insertmacro px $R5 ${Y}
    !insertmacro px $R6 ${W}
    !insertmacro px $R7 ${H}
    nsDialogs::CreateControl STATIC ${DEFAULT_STYLES}|${STYLE} 0 $R4 $R5 $R6 $R7 "${TEXT}"
    Pop ${OUT}
    SendMessage ${OUT} ${WM_SETFONT} ${FONT} 1
    SetCtlColors ${OUT} "${COLOR}" "${BG}"
  !macroend

  # The movie, on the page $page. HEIGHT is less than the movie's where nothing is drawn below the book.
  # The control plays it by itself, so it also moves while files are copied.
  !macro addMovie FRAMES STILL TIMES HEIGHT
    System::Call '*(i 8, i 0x80) p .r9'
    System::Call 'comctl32::InitCommonControlsEx(p r9)'
    System::Free $9
    IntOp $R6 ${MOVIE_W} * $movieScale
    IntOp $R6 $R6 / 100
    IntOp $R7 ${HEIGHT} * $movieScale
    IntOp $R7 $R7 / 100
    !insertmacro px $R4 ${WINDOW_W}
    IntOp $R4 $R4 - $R6
    IntOp $R4 $R4 / 2
    !insertmacro px $R5 44
    System::Call 'user32::CreateWindowExW(i 0, w "SysAnimate32", w "", i 0x50000000, i R4, i R5, i R6, i R7, p $page, p 0, p 0, p 0) p .s'
    Pop $movie
    System::Call 'user32::SendMessageW(p $movie, i 0x467, p 0, w "$PLUGINSDIR\movie.avi")' # ACM_OPEN
    System::Call 'user32::SetWindowPos(p $movie, p 0, i 0, i 0, i R6, i R7, i 0x16)' # opening it changed the size
    # Whoever turned animations off in Windows gets a still picture.
    System::Call 'user32::SystemParametersInfoW(i 0x1042, i 0, *i 1 r0, i 0)'
    ${If} $0 = 0
      SendMessage $movie 0x465 1 ${STILL}
    ${Else}
      SendMessage $movie 0x465 ${TIMES} ${FRAMES} # ACM_PLAY
    ${EndIf}
  !macroend

  !macro newPage
    nsDialogs::Create 1018
    Pop $page
    SetCtlColors $page "" "${BG}"
    StrCpy $hot 0
  !macroend

  # Swaps the picture of the button the mouse is over.
  !macro hover NAME
    ${If} $hot = $${NAME}
      SendMessage $${NAME} ${BM_SETIMAGE} ${IMAGE_BITMAP} $${NAME}Img
    ${EndIf}
    ${If} $0 = $${NAME}
      SendMessage $${NAME} ${BM_SETIMAGE} ${IMAGE_BITMAP} $${NAME}Hot
    ${EndIf}
  !macroend

  !macro underMouse
    System::Call 'user32::GetCursorPos(*l .r0)'
    System::Call 'user32::WindowFromPoint(l r0) p .r0'
  !macroend

  !macro press ID # of the window's own buttons: 1 = Next
    SendMessage $HWNDPARENT 0x408 ${ID} 0
  !macroend

  !macro visible WINDOW YES
    ShowWindow ${WINDOW} ${YES}
  !macroend

  !macro picture FILE
    File "/oname=$PLUGINSDIR\${FILE}.png" "${BUILD_RESOURCES_DIR}\installer\${FILE}.png"
    File "/oname=$PLUGINSDIR\${FILE}-hover.png" "${BUILD_RESOURCES_DIR}\installer\${FILE}-hover.png"
  !macroend

  # What the installer and the uninstaller both use.
  !macro windowFunctions MOVIE WORKING WORKING_FRAMES WORKING_STILL
  Function ${UN}openWindow
    # Title bar: no icon and no text. Both stay on the taskbar.
    System::Call '*(i 3, i 3) p .r9' # WTNCA_NODRAWCAPTION | WTNCA_NODRAWICON
    System::Call 'uxtheme::SetWindowThemeAttribute(p $HWNDPARENT, i 1, p r9, i 8)'
    System::Free $9
    # Its colour is the page's (0x00BBGGRR). Windows 11 only, older versions ignore it.
    System::Call 'dwmapi::DwmSetWindowAttribute(p$HWNDPARENT, i20, *i1, i4)'
    System::Call 'dwmapi::DwmSetWindowAttribute(p$HWNDPARENT, i35, *i0x110F0E, i4)'
    SetCtlColors $HWNDPARENT "" "${BG}"

    System::Call 'user32::GetDC(p 0) p .r1'
    System::Call 'gdi32::GetDeviceCaps(p r1, i 88) i .r0'
    System::Call 'user32::ReleaseDC(p 0, p r1)'
    IntOp $scale $0 * 100
    IntOp $scale $scale / 96
    ${If} $scale > 200
      StrCpy $scale 200
    ${EndIf}
    StrCpy $movieScale 100
    ${If} $scale >= 150
      StrCpy $movieScale 150
    ${EndIf}
    ${If} $scale >= 200
      StrCpy $movieScale 200
    ${EndIf}

    !insertmacro font $titleFont "Georgia" 32 400
    !insertmacro font $textFont "Segoe UI" 16 400
    !insertmacro font $smallFont "Segoe UI" 13 400

    InitPluginsDir
    ${If} $movieScale = 200
      File "/oname=$PLUGINSDIR\movie.avi" "${BUILD_RESOURCES_DIR}\installer\${MOVIE}-200.avi"
    ${ElseIf} $movieScale = 150
      File "/oname=$PLUGINSDIR\movie.avi" "${BUILD_RESOURCES_DIR}\installer\${MOVIE}-150.avi"
    ${Else}
      File "/oname=$PLUGINSDIR\movie.avi" "${BUILD_RESOURCES_DIR}\installer\${MOVIE}-100.avi"
    ${EndIf}
    !insertmacro picture close
    !ifdef BUILD_UNINSTALLER
      !insertmacro picture uninstall
      !insertmacro picture keep
    !else
      !insertmacro picture install
      !insertmacro picture options
      !insertmacro picture change
      !insertmacro picture done
      !insertmacro picture open
    !endif

    # Everything the standard window shows (header, lines, Back, Next, Cancel) goes out of sight. It must still
    # exist: our buttons press "Next".
    StrCpy $1 0
    ${Do}
      FindWindow $1 "" "" $HWNDPARENT $1
      ${If} $1 = 0
        ${Break}
      ${EndIf}
      System::Call 'user32::SetWindowPos(p r1, p 0, i -4000, i 0, i 0, i 0, i 0x15)'
    ${Loop}

    # Our size, in the middle of the screen. $2 and $3: the frame around the inside.
    System::Call '*(i, i, i, i) p .r9'
    System::Call 'user32::GetWindowRect(p $HWNDPARENT, p r9)'
    System::Call '*$9(i .r4, i .r5, i .r2, i .r3)'
    IntOp $2 $2 - $4
    IntOp $3 $3 - $5
    System::Call 'user32::GetClientRect(p $HWNDPARENT, p r9)'
    System::Call '*$9(i, i, i .r4, i .r5)'
    IntOp $2 $2 - $4
    IntOp $3 $3 - $5
    !insertmacro px $6 ${WINDOW_W}
    !insertmacro px $7 ${WINDOW_H}
    # Every page takes the place of this control: the whole window.
    GetDlgItem $1 $HWNDPARENT 1018
    System::Call 'user32::SetWindowPos(p r1, p 0, i 0, i 0, i r6, i r7, i 0x14)'
    IntOp $2 $2 + $6
    IntOp $3 $3 + $7
    System::Call 'user32::SystemParametersInfoW(i 48, i 0, p r9, i 0)' # the screen without the taskbar
    System::Call '*$9(i .r4, i .r5, i .r6, i .r7)'
    System::Free $9
    IntOp $4 $4 + $6
    IntOp $4 $4 - $2
    IntOp $4 $4 / 2
    IntOp $5 $5 + $7
    IntOp $5 $5 - $3
    IntOp $5 $5 / 2
    System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r4, i r5, i r2, i r3, i 0x34)'
  FunctionEnd

  # A PNG as a Windows picture of W x H pixels. In: file, W, H on the stack. Out: the picture.
  Function ${UN}loadPng
    Exch $R2 # H
    Exch
    Exch $R1 # W
    Exch 2
    Exch $R0 # file
    Push $1
    Push $2
    Push $3
    Push $4
    System::Call '*(i 1, p 0, i 0, i 0) p .r4'
    System::Call 'gdiplus::GdiplusStartup(*p .R3, p r4, p 0)'
    System::Free $4
    System::Call 'gdiplus::GdipCreateBitmapFromFile(w R0, *p .r1)'
    System::Call 'gdiplus::GdipCreateBitmapFromScan0(i R1, i R2, i 0, i 0x26200A, p 0, *p .r2)'
    System::Call 'gdiplus::GdipGetImageGraphicsContext(p r2, *p .r3)'
    System::Call 'gdiplus::GdipSetInterpolationMode(p r3, i 7)' # the smoothest
    System::Call 'gdiplus::GdipDrawImageRectI(p r3, p r1, i 0, i 0, i R1, i R2)'
    System::Call 'gdiplus::GdipCreateHBITMAPFromBitmap(p r2, *p .r4, i 0xFF0E0F11)'
    System::Call 'gdiplus::GdipDeleteGraphics(p r3)'
    System::Call 'gdiplus::GdipDisposeImage(p r2)'
    System::Call 'gdiplus::GdipDisposeImage(p r1)'
    System::Call 'gdiplus::GdiplusShutdown(p R3)'
    StrCpy $R0 $4
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $R1
    Pop $R2
    Exch $R0
  FunctionEnd

  Function ${UN}workingPage
    FindWindow $page "#32770" "" $HWNDPARENT
    SetCtlColors $page "" "${BG}"
    !insertmacro px $R6 ${WINDOW_W}
    !insertmacro px $R7 ${WINDOW_H}
    System::Call 'user32::SetWindowPos(p $page, p 0, i 0, i 0, i R6, i R7, i 0x14)'
    # Of the standard page only the progress bar stays: slim, in the app's colours.
    StrCpy $1 0
    ${Do}
      FindWindow $1 "" "" $page $1
      ${If} $1 = 0
        ${Break}
      ${EndIf}
      System::Call 'user32::SetWindowPos(p r1, p 0, i -4000, i 0, i 0, i 0, i 0x15)'
    ${Loop}
    GetDlgItem $1 $page 1004
    System::Call 'uxtheme::SetWindowTheme(p r1, w " ", w " ")'
    System::Call 'user32::SetWindowLongW(p r1, i -20, i 0)' # no sunken edge
    SendMessage $1 0x409 0 0x7AA2E8 # PBM_SETBARCOLOR: accent
    SendMessage $1 0x2001 0 0x332D2A # PBM_SETBKCOLOR: line
    !insertmacro px $R4 160
    !insertmacro px $R5 318
    !insertmacro px $R6 320
    !insertmacro px $R7 4
    System::Call 'user32::SetWindowPos(p r1, p 0, i R4, i R5, i R6, i R7, i 0x34)'

    !insertmacro px $R4 40
    !insertmacro px $R5 340
    !insertmacro px $R6 560
    !insertmacro px $R7 24
    System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w "${WORKING}", i 0x50000001, i R4, i R5, i R6, i R7, p $page, p 0, p 0, p 0) p .s'
    Pop $note
    SendMessage $note ${WM_SETFONT} $smallFont 1
    SetCtlColors $note "${MUTED}" "${BG}"
    !insertmacro addMovie ${WORKING_FRAMES} ${WORKING_STILL} -1 230
  FunctionEnd

  Function ${UN}closeClick
    Pop $0
    !insertmacro press 1
  FunctionEnd
  !macroend

  # The X of the window, switched off while installing, works again.
  !macro closable
    GetDlgItem $0 $HWNDPARENT 2
    EnableWindow $0 1
    System::Call 'user32::GetSystemMenu(p $HWNDPARENT, i 0) p .r0'
    System::Call 'user32::EnableMenuItem(p r0, i 0xF060, i 0)'
  !macroend

!ifndef BUILD_UNINSTALLER
  # The first page. Its place is also where all functions are made: electron-builder's own helpers exist only from here.
  !macro customWelcomePage
  !insertmacro windowFunctions movie "Installing. This can take a minute." ${MOVIE_TIPS} 0x01EE01EE

  # ---- Welcome, and Options on the same page ----

  Function welcomePage
    # After the administrator question a second installer takes over: it goes straight on.
    ${If} ${UAC_IsInnerInstance}
    ${OrIf} ${isUpdated}
    ${OrIf} ${isForAllUsers}
    ${OrIf} ${isForCurrentUser}
      Abort
    ${EndIf}
    StrCpy $everyone 0
    ${If} $installMode == "all" # that is how it is installed already
      StrCpy $everyone 1
    ${EndIf}
    StrCpy $folder ""
    StrCpy $target $INSTDIR

    !insertmacro newPage
    !insertmacro label $title "Vocabulary Reader" 40 212 560 44 $titleFont ${INK} ${SS_CENTER}
    !insertmacro label $subtitle "Read. Save words. Remember them." 40 258 560 26 $textFont ${MUTED} ${SS_CENTER}
    !insertmacro btn install "Install" 320 304 224 50
    !insertmacro btn options "Options" 320 362 104 38
    SectionGetSize 0 $1
    IntOp $1 $1 / 1024
    ${If} $hasPerUserInstallation == "1"
    ${OrIf} $hasPerMachineInstallation == "1"
      StrCpy $0 "Version ${VERSION}  ·  Updates the app you have. Your books and words stay."
    ${Else}
      StrCpy $0 "Version ${VERSION}  ·  $1 MB  ·  Free"
    ${EndIf}
    !insertmacro label $note "$0" 40 410 560 20 $smallFont ${MUTED} ${SS_CENTER}

    !insertmacro label $o1 "Options" 72 44 496 44 $titleFont ${INK} 0
    !insertmacro label $o2 "Who will use the app?" 72 108 496 24 $textFont ${MUTED} 0
    !insertmacro label $o3 "Only me" 100 140 468 24 $textFont ${INK} ${SS_NOTIFY}
    !insertmacro label $o4 "Everyone on this computer (Windows asks for an administrator)" 100 174 468 24 $textFont ${INK} ${SS_NOTIFY}
    !insertmacro label $o5 "Folder" 72 226 496 24 $textFont ${MUTED} 0
    !insertmacro label $folderText "$target" 72 258 376 24 $textFont ${INK} 0x8080 # path with "..." in the middle, & as it is
    !insertmacro label $o6 "" 72 290 496 20 $smallFont ${MUTED} 0
    # The circles are only as wide as themselves: Windows would write their text in black. The labels do that job.
    !insertmacro px $R4 72
    !insertmacro px $R5 142
    !insertmacro px $R6 17
    nsDialogs::CreateControl BUTTON ${DEFAULT_STYLES}|${WS_TABSTOP}|${WS_GROUP}|${BS_AUTORADIOBUTTON} 0 $R4 $R5 $R6 $R6 "Only me"
    Pop $radioMe
    !insertmacro px $R5 176
    nsDialogs::CreateControl BUTTON ${DEFAULT_STYLES}|${BS_AUTORADIOBUTTON} 0 $R4 $R5 $R6 $R6 "Everyone on this computer"
    Pop $radioAll
    System::Call 'uxtheme::SetWindowTheme(p $radioMe, w "DarkMode_Explorer", p 0)'
    System::Call 'uxtheme::SetWindowTheme(p $radioAll, w "DarkMode_Explorer", p 0)'
    SetCtlColors $radioMe "${INK}" "${BG}"
    SetCtlColors $radioAll "${INK}" "${BG}"
    ${NSD_OnClick} $radioMe forMe
    ${NSD_OnClick} $radioAll forAll
    ${NSD_OnClick} $o3 forMe
    ${NSD_OnClick} $o4 forAll
    !insertmacro btn change "Change folder" 514 252 104 38
    !insertmacro btn done "Done" 122 346 104 38
    # Last: it plays at once, and on the first run an antivirus can hold up the rest for seconds.
    !insertmacro addMovie ${MOVIE_OPEN} 0x000D000D 1 158
    Call showFolder
    StrCpy $0 0
    Call showOptions

    ${NSD_CreateTimer} welcomeHover 60
    nsDialogs::Show
    ${NSD_KillTimer} welcomeHover
  FunctionEnd

  Function welcomeHover
    !insertmacro underMouse
    ${If} $0 <> $hot
      !insertmacro hover install
      !insertmacro hover options
      !insertmacro hover change
      !insertmacro hover done
      StrCpy $hot $0
    ${EndIf}
  FunctionEnd

  # $0 = 1: the options, 0: the welcome
  Function showOptions
    ${If} $0 = 1
      StrCpy $1 ${SW_HIDE}
      StrCpy $2 ${SW_SHOW}
    ${Else}
      StrCpy $1 ${SW_SHOW}
      StrCpy $2 ${SW_HIDE}
    ${EndIf}
    !insertmacro visible $movie $1
    !insertmacro visible $title $1
    !insertmacro visible $subtitle $1
    !insertmacro visible $install $1
    !insertmacro visible $options $1
    !insertmacro visible $note $1
    !insertmacro visible $o1 $2
    !insertmacro visible $o2 $2
    !insertmacro visible $o3 $2
    !insertmacro visible $o4 $2
    !insertmacro visible $o5 $2
    !insertmacro visible $o6 $2
    !insertmacro visible $radioMe $2
    !insertmacro visible $radioAll $2
    !insertmacro visible $folderText $2
    !insertmacro visible $change $2
    !insertmacro visible $done $2
    ${If} $0 = 1
      ${NSD_SetFocus} $done
    ${Else}
      ${NSD_SetFocus} $install
    ${EndIf}
  FunctionEnd

  Function optionsClick
    Pop $0
    StrCpy $0 1
    Call showOptions
  FunctionEnd

  Function doneClick
    Pop $0
    StrCpy $0 0
    Call showOptions
  FunctionEnd

  Function forMe
    Pop $0
    StrCpy $everyone 0
    Call newMode
  FunctionEnd

  Function forAll
    Pop $0
    StrCpy $everyone 1
    Call newMode
  FunctionEnd

  # Another user mode has another usual folder. It replaces a folder chosen before.
  Function newMode
    StrCpy $folder ""
    ${If} $everyone = 1
      !insertmacro setInstallModePerAllUsers
    ${Else}
      !insertmacro setInstallModePerUser
    ${EndIf}
    StrCpy $target $INSTDIR
    Call showFolder
  FunctionEnd

  Function showFolder
    ${If} $everyone = 1
      SendMessage $radioAll ${BM_SETCHECK} ${BST_CHECKED} 0
      SendMessage $radioMe ${BM_SETCHECK} ${BST_UNCHECKED} 0
    ${Else}
      SendMessage $radioMe ${BM_SETCHECK} ${BST_CHECKED} 0
      SendMessage $radioAll ${BM_SETCHECK} ${BST_UNCHECKED} 0
    ${EndIf}
    ${NSD_SetText} $folderText "$target"
    Call space
    ${If} $2 == ""
      ${NSD_SetText} $o6 "Needs $1 MB."
    ${ElseIf} $2 > 2048
      IntOp $2 $2 / 1024
      ${NSD_SetText} $o6 "Needs $1 MB. $2 GB free."
    ${Else}
      ${NSD_SetText} $o6 "Needs $1 MB. $2 MB free."
    ${EndIf}
  FunctionEnd

  # $1 = MB needed, $2 = MB free on the drive of $target (empty when Windows doesn't say)
  Function space
    SectionGetSize 0 $1
    IntOp $1 $1 / 1024
    ${GetRoot} "$target" $2
    ${DriveSpace} "$2\" "/D=F /S=M" $2
  FunctionEnd

  Function changeClick
    Pop $0
    nsDialogs::SelectFolderDialog "Install Vocabulary Reader in this folder:" "$target"
    Pop $0
    ${If} $0 != error
      StrCpy $folder $0
      # A folder of our own: the uninstaller deletes the whole folder.
      ${StrContains} $1 "${APP_FILENAME}" $folder
      ${If} $1 == ""
        ${GetRoot} "$folder" $1
        ${If} $folder == "$1\"
          StrCpy $folder $1
        ${EndIf}
        StrCpy $folder "$folder\${APP_FILENAME}"
      ${EndIf}
      StrCpy $target $folder
      Call showFolder
    ${EndIf}
  FunctionEnd

  Function installClick
    Pop $0
    !insertmacro press 1
  FunctionEnd

  Function welcomeLeave
    Call space
    ${If} $2 != ""
    ${AndIf} $2 < $1
      MessageBox MB_OK|MB_ICONEXCLAMATION "There is not enough space on this drive: $1 MB needed, $2 MB free.$\r$\nChoose another folder in Options."
      Abort
    ${EndIf}
    ${If} $everyone = 1
    ${AndIfNot} ${UAC_IsAdmin}
      ShowWindow $HWNDPARENT ${SW_HIDE}
      !insertmacro UAC_RunElevated
      ${If} $0 = 0
      ${AndIf} $1 = 1
        Quit # the second installer did the work
      ${EndIf}
      ShowWindow $HWNDPARENT ${SW_SHOW}
      BringToFront
      ${If} $0 <> 1223 # not simply "No" to Windows' question
        MessageBox MB_OK|MB_ICONEXCLAMATION "$(loginWithAdminAccount)"
      ${EndIf}
      Abort
    ${EndIf}
  FunctionEnd

  # ---- Installing ----

  Function useFolder
    ${If} ${UAC_IsInnerInstance}
      !insertmacro UAC_AsUser_GetGlobalVar $folder
    ${EndIf}
    ${If} $folder != ""
      StrCpy $INSTDIR $folder
    ${EndIf}
  FunctionEnd

  # ---- Ready ----

  Function finishPage
    !insertmacro newPage
    !insertmacro label $title "Your library is ready" 40 236 560 44 $titleFont ${INK} ${SS_CENTER}
    !insertmacro label $subtitle "Open a PDF and select a word you don't know." 40 282 560 26 $textFont ${MUTED} ${SS_CENTER}
    !insertmacro btn open "Open Vocabulary Reader" 320 324 264 50
    !insertmacro btn close "Close" 320 382 104 38
    !insertmacro addMovie ${MOVIE_TICK} 0x01FF01FF 1 190
    !insertmacro closable
    ${NSD_SetFocus} $open
    ${NSD_CreateTimer} finishHover 60
    nsDialogs::Show
    ${NSD_KillTimer} finishHover
  FunctionEnd

  Function finishHover
    !insertmacro underMouse
    ${If} $0 <> $hot
      !insertmacro hover open
      !insertmacro hover close
      StrCpy $hot $0
    ${EndIf}
  FunctionEnd

  Function openClick
    Pop $0
    HideWindow
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
    !insertmacro press 1
  FunctionEnd

  Page custom welcomePage welcomeLeave
  !macroend

  # electron-builder's own "who is it for" page: answered already.
  !macro customInstallMode
    ${If} $everyone == "1"
      StrCpy $isForceMachineInstall 1
    ${ElseIf} $everyone == "0"
      StrCpy $isForceCurrentInstall 1
    ${EndIf}
  !macroend

  !macro customPageAfterChangeDir
    !define MUI_PAGE_CUSTOMFUNCTION_PRE useFolder
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW workingPage
  !macroend

  !macro customFinishPage
    Page custom finishPage
  !macroend
!else
  # ---- The uninstaller ----

  # These pages come before electron-builder's own ones, and the last one quits, so the own ones are never seen.
  !macro customUnWelcomePage
  !insertmacro windowFunctions bye "Removing the app. Your words stay." ${BYE_PAGES} 0x002D002D

  Function un.askPage
    # Installed twice, for one user and for everyone: this is about the copy that was started. Windows' list of apps
    # says which one it means (/allusers, /currentuser), and then only one of the two is "1" here.
    ${If} $hasPerUserInstallation == "1"
    ${AndIf} $hasPerMachineInstallation == "1"
      ${If} ${UAC_IsInnerInstance} # asked already, before the administrator question
        !insertmacro setInstallModePerAllUsers
        Abort
      ${EndIf}
      # NSIS starts a copy of the uninstaller, with its real folder and a "\" at the end of the command.
      System::Call 'kernel32::GetCommandLineW() w .r1'
      StrCpy $3 "$perMachineInstallationFolder\"
      StrLen $2 $3
      StrCpy $1 $1 "" -$2
      ${If} $1 == $3
        StrCpy $INSTDIR $perMachineInstallationFolder
      ${EndIf}
    ${EndIf}

    !insertmacro newPage
    !insertmacro label $title "Uninstall Vocabulary Reader?" 40 212 560 44 $titleFont ${INK} ${SS_CENTER}
    # True as long as package.json has no "deleteAppDataOnUninstall": the data is in %APPDATA%, not in the app's folder.
    !insertmacro label $subtitle "Your PDF files, saved words and reading places stay on this computer." 40 258 560 26 $textFont ${MUTED} ${SS_CENTER}
    !insertmacro btn uninstall "Uninstall" 320 304 224 50
    !insertmacro btn keep "Keep it" 320 362 104 38
    !insertmacro label $note "$INSTDIR" 40 410 560 20 $smallFont ${MUTED} 0x8081 # in the middle, "..." when it is long
    !insertmacro addMovie ${BYE_OPEN} 0x000D000D 1 158
    ${NSD_SetFocus} $uninstall
    ${NSD_CreateTimer} un.askHover 60
    nsDialogs::Show
    ${NSD_KillTimer} un.askHover
  FunctionEnd

  Function un.askHover
    !insertmacro underMouse
    ${If} $0 <> $hot
      !insertmacro hover uninstall
      !insertmacro hover keep
      StrCpy $hot $0
    ${EndIf}
  FunctionEnd

  Function un.uninstallClick
    Pop $0
    !insertmacro press 1
  FunctionEnd

  Function un.keepClick
    Pop $0
    SendMessage $HWNDPARENT ${WM_CLOSE} 0 0
  FunctionEnd

  Function un.askLeave
    ${If} $hasPerUserInstallation == "1"
    ${AndIf} $hasPerMachineInstallation == "1"
    ${AndIf} $INSTDIR == $perMachineInstallationFolder
      !insertmacro setInstallModePerAllUsers # not an administrator yet: starts again as one, and quits here
    ${EndIf}
  FunctionEnd

  Function un.removedPage
    !insertmacro newPage
    !insertmacro label $title "The app is removed" 40 222 560 44 $titleFont ${INK} ${SS_CENTER}
    !insertmacro label $subtitle "Install it again any time: your words will be there." 40 268 560 26 $textFont ${MUTED} ${SS_CENTER}
    !insertmacro btn close "Close" 320 322 104 38
    !insertmacro addMovie ${BYE_CLOSE} 0x003F003F 1 170
    !insertmacro closable
    ${NSD_SetFocus} $close
    ${NSD_CreateTimer} un.removedHover 60
    nsDialogs::Show
    ${NSD_KillTimer} un.removedHover
  FunctionEnd

  Function un.removedHover
    !insertmacro underMouse
    ${If} $0 <> $hot
      !insertmacro hover close
      StrCpy $hot $0
    ${EndIf}
  FunctionEnd

  Function un.removedLeave
    Quit
  FunctionEnd

  UninstPage custom un.askPage un.askLeave
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.workingPage
  !insertmacro MUI_UNPAGE_INSTFILES
  UninstPage custom un.removedPage un.removedLeave
  !macroend
!endif
