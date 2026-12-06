; Orkestro Classic for Windows installer: extra pages for the electron-builder wizard.
; A welcome page, and after the folder page a page with the shortcuts to create (both on).
; The shortcuts are made here (electron-builder's own are off) and removed on uninstall.

; electron-builder includes this file before its own MUI2 include: MUI2 is needed here already
; (it guards against a second include).
!include MUI2.nsh
!include nsDialogs.nsh
!include LogicLib.nsh

LangString OrkShortcutsTitle 1033 "Shortcuts"
LangString OrkShortcutsTitle 1049 "Ярлыки"
LangString OrkShortcutsSub 1033 "Where should Orkestro Classic get a shortcut?"
LangString OrkShortcutsSub 1049 "Где создать ярлыки Orkestro Classic?"
LangString OrkDesktop 1033 "Desktop shortcut"
LangString OrkDesktop 1049 "Ярлык на рабочем столе"
LangString OrkStartMenu 1033 "Start menu shortcut"
LangString OrkStartMenu 1049 "Ярлык в меню «Пуск»"

!ifndef BUILD_UNINSTALLER
  Var OrkDesktopBox
  Var OrkStartBox
  Var OrkWantDesktop
  Var OrkWantStart

  !macro customInit
    ; Both on, also when the wizard is skipped (silent install).
    StrCpy $OrkWantDesktop ${BST_CHECKED}
    StrCpy $OrkWantStart ${BST_CHECKED}
  !macroend

  !macro customWelcomePage
    !insertmacro MUI_PAGE_WELCOME
  !macroend

  !macro customPageAfterChangeDir
    Page custom OrkShortcutsPage OrkShortcutsLeave
  !macroend

  Function OrkShortcutsPage
    !insertmacro MUI_HEADER_TEXT "$(OrkShortcutsTitle)" "$(OrkShortcutsSub)"
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateCheckbox} 0 0 100% 12u "$(OrkDesktop)"
    Pop $OrkDesktopBox
    ${NSD_SetState} $OrkDesktopBox $OrkWantDesktop
    ${NSD_CreateCheckbox} 0 20u 100% 12u "$(OrkStartMenu)"
    Pop $OrkStartBox
    ${NSD_SetState} $OrkStartBox $OrkWantStart
    nsDialogs::Show
  FunctionEnd

  Function OrkShortcutsLeave
    ${NSD_GetState} $OrkDesktopBox $OrkWantDesktop
    ${NSD_GetState} $OrkStartBox $OrkWantStart
  FunctionEnd

  !macro customInstall
    ${If} $OrkWantDesktop == ${BST_CHECKED}
      CreateShortCut "$DESKTOP\Orkestro Classic.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${EndIf}
    ${If} $OrkWantStart == ${BST_CHECKED}
      CreateShortCut "$SMPROGRAMS\Orkestro Classic.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${EndIf}
  !macroend
!endif

!macro customUnInstall
  Delete "$DESKTOP\Orkestro Classic.lnk"
  Delete "$SMPROGRAMS\Orkestro Classic.lnk"
!macroend
