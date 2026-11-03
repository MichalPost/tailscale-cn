; TailCN NSIS hooks — register open-source tailscaled as Windows service.

!macro NSIS_HOOK_POSTINSTALL
  DetailPrint "Installing TailCN networking service..."
  IfFileExists "$INSTDIR\kernel\tailscaled.exe" 0 skip_kernel
  IfFileExists "$INSTDIR\kernel\wintun.dll" 0 skip_kernel

  nsExec::ExecToLog 'sc.exe query Tailscale'
  Pop $0
  StrCmp $0 "0" service_exists do_install

  service_exists:
    DetailPrint "Tailscale service already present; skip install-system-daemon"
    Goto start_service

  do_install:
    nsExec::ExecToLog '"$INSTDIR\kernel\tailscaled.exe" install-system-daemon'
    Pop $0
    DetailPrint "install-system-daemon exit=$0"

  start_service:
    nsExec::ExecToLog 'net start Tailscale'
    Pop $0
    DetailPrint "net start Tailscale exit=$0"
    Goto done_kernel

  skip_kernel:
    DetailPrint "Bundled kernel not found; GUI-only install"
  done_kernel:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DetailPrint "Stopping Tailscale service..."
  nsExec::ExecToLog 'net stop Tailscale'
  Pop $0
!macroend
