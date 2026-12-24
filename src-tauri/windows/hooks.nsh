; TailCN NSIS hooks — register bundled open-source tailscaled as Windows service,
; configure Windows Defender Firewall rules for direct P2P NAT traversal (UDP 41641),
; and cleanly unhook on uninstall when owned by this installation.

!macro NSIS_HOOK_POSTINSTALL
  DetailPrint "Configuring TailCN bundled networking daemon..."
  IfFileExists "$INSTDIR\kernel\tailscaled.exe" 0 skip_kernel
  IfFileExists "$INSTDIR\kernel\wintun.dll" 0 skip_kernel

  ; Stop any existing Tailscale service first so ImagePath and binaries can update cleanly.
  nsExec::ExecToLog 'net stop Tailscale'
  Pop $0

  ; Ensure %ProgramData%\Tailscale exists for server-state.conf and Logs.
  CreateDirectory "$COMMONPROGRAMDATA\Tailscale"
  CreateDirectory "$COMMONPROGRAMDATA\Tailscale\Logs"

  ; Register/re-point the Windows "Tailscale" service to our bundled tailscaled.exe.
  nsExec::ExecToLog '"$INSTDIR\kernel\tailscaled.exe" install-system-daemon'
  Pop $0
  DetailPrint "install-system-daemon exit=$0"
  nsExec::ExecToLog 'sc config Tailscale binPath= "\"$INSTDIR\kernel\tailscaled.exe\"" start= auto'
  Pop $0
  DetailPrint "sc config binPath exit=$0"

  ; Ensure service startup type is auto (prevents error 1058 if previously disabled).
  nsExec::ExecToLog 'sc config Tailscale start= auto'
  Pop $0
  nsExec::ExecToLog 'sc failure Tailscale reset= 86400 actions= restart/3000/restart/5000/restart/10000'
  Pop $0

  ; Idempotent Windows Firewall rules for direct P2P WireGuard connectivity (prevents forced DERP fallback).
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="TailCN tailscaled (In)"'
  Pop $0
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="TailCN tailscaled (In)" dir=in action=allow program="$INSTDIR\kernel\tailscaled.exe" enable=yes profile=any'
  Pop $0
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="TailCN WireGuard UDP 41641"'
  Pop $0
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="TailCN WireGuard UDP 41641" dir=in action=allow protocol=UDP localport=41641 enable=yes profile=any'
  Pop $0

  nsExec::ExecToLog 'net start Tailscale'
  Pop $0
  DetailPrint "net start Tailscale exit=$0"
  Goto done_kernel

  skip_kernel:
    DetailPrint "Bundled kernel not found; GUI-only install"
  done_kernel:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Only stop and unregister the service when ImagePath still points to this install tree.
  DetailPrint "Checking Tailscale service ImagePath..."
  nsExec::ExecToStack 'cmd /c sc qc Tailscale | find /I "$INSTDIR\kernel\tailscaled.exe"'
  Pop $0
  Pop $1
  StrCmp $0 "0" stop_ours skip_stop

  stop_ours:
    DetailPrint "Stopping and removing TailCN-owned Tailscale service..."
    nsExec::ExecToLog 'net stop Tailscale'
    Pop $0
    nsExec::ExecToLog '"$INSTDIR\kernel\tailscaled.exe" uninstall-system-daemon'
    Pop $0
    nsExec::ExecToLog 'sc delete Tailscale'
    Pop $0
    nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="TailCN tailscaled (In)"'
    Pop $0
    nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="TailCN WireGuard UDP 41641"'
    Pop $0
    Goto done_unhook

  skip_stop:
    DetailPrint "Service not owned by this install; leaving existing service intact"
  done_unhook:
!macroend
