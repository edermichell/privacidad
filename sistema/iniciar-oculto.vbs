' Inicia el sistema sin ventana (lo usa el inicio automático con Windows).
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
carpeta = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = carpeta
If Not fso.FolderExists(carpeta & "\data") Then fso.CreateFolder(carpeta & "\data")
sh.Environment("PROCESS")("LOG_FILE") = carpeta & "\data\servidor.log"
sh.Run "node --no-warnings server.js", 0, False
