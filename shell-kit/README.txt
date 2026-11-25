Totd desktop shell (Windows portable exe)

1) Install Node.js LTS if needed
2) In this folder (PowerShell):

   npm.cmd install
   npm.cmd run dist

3) Result:
   release\Totd-0.1.0-portable.exe

Icon: build\icon.ico (pixel blue heart).
If the build log says "default Electron icon is used", the icon file is missing — unzip again so build\icon.ico exists.
