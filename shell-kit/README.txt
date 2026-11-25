Totd desktop shell (Windows + Mac)

같은 클라우드 앱(https://totd.apps.grok.bot)을 띄우는 팝업 껍데입니다.
빌드는 각자 OS에서 하세요. (Windows exe는 Windows에서, Mac 앱은 Mac에서)

공통 준비
- Node.js LTS 설치
- 이 zip을 풀고, 풀린 폴더로 이동

======== Windows ========
PowerShell:

  npm.cmd install
  npm.cmd run dist:win

결과:
  release\Totd-0.1.0-portable.exe

======== Mac ========
Terminal:

  npm install
  npm run dist:mac

결과 (Apple Silicon / Intel 각각):
  release/Totd-0.1.0-mac-arm64.dmg
  release/Totd-0.1.0-mac-x64.dmg
  (zip도 같이 생김)

처음 실행 시 "확인된 개발자가 아닙니다"면:
  앱 우클릭 → 열기 → 열기
  (서명 없는 빌드라서 한 번만 허용하면 됨)

아이콘: build/icon.ico (Win), build/icon.png (Mac)
로그에 default Electron icon 이면 build 폴더가 빠진 것 — zip 다시 받으세요.
