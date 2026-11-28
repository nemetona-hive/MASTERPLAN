' Starts the MASTERPLAN server at Windows login: no console, no browser window.
'
' Same launch as launch-hidden.vbs (read its header for why a .vbs and why
' window style 0), plus run.sh's --no-browser. Clicking the desktop shortcut
' later finds the server already up on :3005 and only opens the app.
'
' A copy of this file lives in the Windows Startup folder as MASTERPLAN.vbs,
' %APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\, and the repo is its
' source of truth: re-copy it after editing. A copy, not a shortcut to the
' \\wsl.localhost\... path, because a .vbs there trips Windows' security prompt.
' Delete the copy to stop starting at login.
'
' If the server fails to start there is no message; the app opens to a page
' that fails to connect. Run ./run.sh from a WSL shell to see why.
CreateObject("WScript.Shell").Run "wsl.exe -d Ubuntu-26.04 --cd /home/nemetona/NEMETONA-hive/MASTERPLAN -e bash ./run.sh --no-browser", 0, False
