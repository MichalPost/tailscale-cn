; TailCN NSIS hooks — register bundled open-source tailscaled as Windows service.
; Always (re)point the "Tailscale" service to our kernel so closing/uninstalling
; the official GUI cannot leave ImagePath stranded on Program Files\Tailscale.

!macro NSIS_HOOK_POSTINSTALL
  DetailPrint "Installing TailCN networking service..."
  IfFileExists "$INSTDIR\kernel\tailscaled.exe" 0 skip_kernel
  IfFileExists "$INSTDIR\kernel\wintun.dll" 0 skip_kernel

  ; Re-register even if a Tailscale service already exists (official or older TailCN).
  nsExec::ExecToLog '"$INSTDIR\kernel\tailscaled.exe" install-system-daemon'
  Pop $0
  DetailPrint "install-system-daemon exit=$0"

  nsExec::ExecToLog 'net start Tailscale'
  Pop $0
  DetailPrint "net start Tailscale exit=$0"
  Goto done_kernel

  skip_kernel:
    DetailPrint "Bundled kernel not found; GUI-only install"
  done_kernel:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Only stop the service when it is still pointed at this install tree.
  DetailPrint "Checking Tailscale service ImagePath..."
  nsExec::ExecToStack 'cmd /c sc qc Tailscale | find /I "$INSTDIR\kernel\tailscaled.exe"'
  Pop $0
  Pop $1
  StrCmp $0 "0" stop_ours skip_stop

  stop_ours:
    DetailPrint "Stopping TailCN-owned Tailscale service..."
    nsExec::ExecToLog 'net stop Tailscale'
    Pop $0
    Goto done_unhook

  skip_stop:
    DetailPrint "Service not owned by this install; leave running"
  done_unhook:
!macroend
