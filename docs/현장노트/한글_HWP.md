# 현장 노트 · 한글(HWP) 공식 양식

> 판: `tools/hwp읽기.py`(Python 3.14 · olefile 0.47, 한컴 없이 읽기) · hwplib 1.1.9(Maven Central, `tools/lib/hwp/`에 둠, OpenJDK 17) · 한컴오피스 2024(COM `HWPFrame.HwpObject`, PowerShell `New-Object -ComObject`) · PyMuPDF · rhwp v0.8.7 CLI(쪽 배치 측정 `tools/hwp쪽배치.py`, GitHub edwardkim/rhwp 릴리스 zip, `%USERPROFILE%\tools\rhwp-0.8.7\`)
> 마지막 확인: 2026-10-22 — **새 노트북에는 한컴오피스가 설치되어 있지 않고, 설치하지 않는다**(유호님은 HWP를 쓰지 않는다). 읽기는 「한컴 없이 읽기」, 고치기는 「한컴 없이 HWP 고치기」 절의 도구로 한다. 「설치·실행」·「양식 채우기」 절은 10-14 옛 노트북 실측이다. 10-20 유호님이 고른 대로 **무료 한컴 오피스 뷰어**(2024, `C:\Program Files (x86)\HNC\Office 2024 Viewer\HOffice130\Bin\HwpViewer.exe`)는 깔았다 — 열어 보기만 되고 자동화(COM)는 없다([자세히](#한컴-오피스-뷰어를-조용히-깔면-msiexec는-1603으로-막히고-끝난-뒤에도--wait가-풀리지-않는다-2026-10-20-claude)).
> 쓴 AI: Claude Code(Claude Opus 5.5) — 10-14 Claude 메모에서 옮김(10-17 2차), 10-17 읽기 도구 더함, 10-19 HWP 고치기·쪽 수 어림·대리 문자 출력 고침 더함, 10-20 본문 그림 넣기·줄 단위 쪽 나눔·뷰어 설치 더함 · 10-21 줄을 더할 때의 쪽 끝 밀림·뷰어로 쪽마다 확인 더함 · 10-22 PDF로 내는 양식 채우기(rhwp 자리 글 바꾸기 + PyMuPDF 얹기) 더함

## 먼저 볼 것

> 2026-12-01 최신화: 한컴 없는 HWP·HWPX 작업의 핵심 10건만 추렸다. 상세 항목은 `rg -n "^###" docs/현장노트/한글_HWP.md`로 찾아 읽는다.

- HWP·HWPX 읽기는 LibreOffice 대신 `python -X utf8 tools/hwp읽기.py`로 읽고(배포용 포함), PDF 법령·대용량 PDF는 PyMuPDF로 파일에 써서 찾는다 ([HWP 읽기](#hwp로-온-문서를-읽어야-하는데-한컴오피스가-없다) · [PDF](#공공기관-pdf--법령을-글로-읽으려는데-webfetch는-본문을-못-읽고-pdftotext는-한글이-빠진다-2026-11-05-claude))
- HWP로 제출할 양식은 `set-cell`·`insert-text-in-cell`·`insert-image`로 채우고, `replace-text`와 1쪽 그림 얹기는 쪽을 깨므로 쓰지 않는다 ([자세히](#hwp로-내라는-양식을-한컴-없이-채운다--칸은-set-cell-칸-안-자리는-insert-text-in-cell-그림은-insert-image-replace-text와-1쪽-그림은-쪽을-깬다-2026-10-27-claude))
- 여러 문단 칸에 `set-cell` 뒤 남는 빈 문단은 `merge-paragraph-in-cell`로 합치고, 양식 모음 정리 시 0번 문단은 남긴 채 줄 배치를 지운다 ([자세히](#안내문이-여러-문단인-칸에-set-cell을-쓰면-빈-문단이-남아-칸이-길어지고-양식-모음에서-다른-양식을-지우면-머리말이-사라지거나-빈-첫-쪽이-생긴다--빈-문단은-merge-paragraph-in-cell로-합치고-0번-문단은-남긴-채-줄-배치를-지운다-2026-11-10-claude))
- PDF로 제출할 HWP 양식은 `rhwp edit replace-text` + `export-pdf -p`로 뽑고 표 안의 표 칸·서명은 PyMuPDF로 얹는다 ([자세히](#pdf로-내라는-hwp-양식을-한컴-없이-채운다--자리-글은-rhwp로-바꾸고-표-안의-표-칸은-pdf-위에-얹는다-2026-10-22-claude))
- hwplib 통째 저장은 안 고친 곳까지 바꾼다 → 바뀐 문단만 `patch_section.py`로 패치하고 XML 수정 뒤에는 `linesegarray`를 지운다 ([패치](#hwplib로-통째로-다시-쓰면-고치지-않은-곳도-바뀐다) · [줄배치](#xml로-고친-문단의-줄-배치가-옛-글-그대로-남는다))
- 그림 교체는 원본과 같은 픽셀 크기로 `Repack`만 바꾸고, 본문 새 그림은 표 칸 그림 문단을 복제하는 `build_v11.py`를 쓴다 ([교체](#그림만-바꿔-끼울-때-새-png가-원본과-픽셀-크기가-다르면-잘려-보인다-2026-10-20-claude) · [새 그림](#본문에-새-그림을-넣을-때는-표-칸-안의-그림-문단을-본문-단계로-복제한다-2026-10-20-claude))
- 쪽 수 어림은 이 PC에 한컴 뷰어·Java·휴먼명조가 없을 때 rhwp `dump-pages` 쪽별 높이로 재고, HTML→PDF 변환 시 HWPX 칸 너비·고정 행 높이를 유지한다 ([자세히](#이-pc에는-한컴-뷰어-java-휴먼명조가-없어-hwp쪽배치py가-돌지-않는다--rhwp-dump-pages의-쪽별-높이를-이어-붙여-어림한다-2026-11-16-claude))
- OpenJDK 17 검사기는 `java -Dfile.encoding=UTF-8`을 붙여야 한글 제목이 안 깨지고, 편집기 스크립트는 `if __name__ == "__main__"`으로 import 오실행을 막는다 ([인코딩](#검사기가-고친-묶음마다-첫-제목을-0번-찾음을-낸다) · [import](#다른-스크립트에서-불러온-편집기가-돌아-보기용-pdf를-덮어썼다))
- 뷰어로 연 HWP를 같은 이름으로 덮어쓰면 실패하고 파이프가 오류를 가린다 → 다른 이름으로 만들고 `set -o pipefail`을 켠다 ([자세히](#뷰어로-연-hwp를-같은-이름으로-다시-쓰면-실패하고-파이프로-자른-출력이-그-실패를-가린다-2026-10-21-claude))
- 한컴 없이 빈 양식을 채울 때는 HWPX·DOCX 원본부터 구하고, `fill_hwpx.py`는 그림 자리에 `[[IMG1]]`이 남으니 제출용 HWP에는 쓰지 않는다 ([자세히](#10-14-채우기-도구는-한컴-없이도-돌지만-그림-없는-hwpx만-나온다))

## 목차

[한컴 없이 읽기](#한컴-없이-읽기) · [한컴 없이 HWP 고치기](#한컴-없이-hwp-고치기) · [양식 채우기](#양식-채우기) · [지난 기록](지난기록/한글_HWP.md)

## 한컴 없이 읽기

### HWP로 온 문서를 읽어야 하는데 한컴오피스가 없다
- 증상: 10-17 새 노트북에는 한컴오피스도, `HWPFrame.HwpObject` 등록도, pywin32도 없다. 지원사업 양식·공문·공고문이 HWP로 오면 열 프로그램이 없다.
- 원인: 따로 프로그램이 필요한 것은 아니다. HWP 5.x는 OLE 복합 파일 안에 deflate로 눌린 레코드 스트림(`BodyText/Section*`)이고, HWPX는 zip 안의 XML(`Contents/section*.xml`)이다. 배포용 문서는 `ViewText/Section*`에 AES-128로 잠겨 있고, 열쇠는 그 스트림 머리 레코드(256바이트)에 들어 있다.
- 고침: `python -X utf8 tools/hwp읽기.py <파일.hwp|.hwpx> [--out <글.txt>] [--정보] [--표없이]`를 쓴다. 이 PC 파이썬에 이미 있는 olefile만 쓰고, 원본은 읽기만 한다. 표는 「[표 행×열]」 아래 행마다 `| 칸 | 칸 |`으로 나오고(표 제목은 `(표 제목) …` 한 줄), `--정보`는 판·압축·암호·배포용 여부와 스트림 목록을 보여 준다. 배포용 문서는 파이썬만으로 AES를 풀어 읽는다. 다만 10-17에는 시험할 배포용 파일이 없어서, 형식 문서대로 짠 열쇠 꺼내기는 실제 파일로 확인하지 못했다(풀기에 실패하면 zlib 오류로 멈춘다). 암호를 건 문서는 읽지 않는다.
- 다시 확인: `python -X utf8 tools/hwp읽기.py .tmp/restart-hwp-20261014/template.hwp`와 같은 파일의 `.hwpx`가 둘 다 191줄·표 29개·표 제목 2줄로 같게 나온다(10-19, 표 제목을 따로 적기 전에는 189줄). 10-14에 한글 COM으로 뽑은 `template-text.txt`와 대조하면, 다른 줄은 띄어쓰기와 칸 안 줄바꿈 차이뿐이다(10-17). AES는 FIPS-197 시험값과 Node `aes-128-ecb` 결과로 맞췄고, 배포용 경로는 만든 시험 스트림으로 왕복해 일반 경로와 같은 글이 나왔다. 10-17 이 PC에서 찾은 HWP 12개(판 5.1.0.1·5.1.1.0)와 HWPX 12개가 모두 읽혔다(배포용·암호 문서는 0개). 10-19에는 사용자 폴더의 HWP·HWPX 36개가 표 있음·`--표없이` 두 방식 모두 읽혔다. 11-05에는 실제 배포용 문서(하이코리아 매뉴얼 11-02 판, 3,266,560바이트, `--정보`의 배포용 True · 구역 21)가 6,438줄로 읽혀 열쇠 꺼내기도 실제 파일로 확인했다.

### 공공기관 PDF · 법령을 글로 읽으려는데 WebFetch는 본문을 못 읽고 pdftotext는 한글이 빠진다 (2026-11-05 Claude)
- 증상: 시즌 1 고증에서 대학 · 법무부 PDF를 WebFetch로 열면 압축 스트림뿐이라며 본문을 못 읽는다(원본은 세션의 `tool-results`에 저장된다). 저장된 PDF에 `pdftotext -layout`을 쓰면 한글이 빠진 글이 나오고, Read 도구의 PDF 쪽 보기는 `pdftoppm`이 없어 실패한다. law.go.kr 조문 주소는 WebFetch가 법령 이름만 돌려준다.
- 원인: 한글 글꼴(휴먼명조 등)의 글자 대응을 poppler가 풀지 못하는 파일이 많다. 이 PC의 앞 도구들은 PDF 본문을 풀어 주지 않는다. 콘솔에 바로 찍으면 cp949 인코딩 오류도 난다.
- 고침: 내려받은 파일을 코드로 실행하지 않고 `python -I -X utf8 <스크립트> <pdf> <글.txt>`로 PyMuPDF `page.get_text()`를 파일에 쓴 뒤 `rg`로 찾는다. 스크립트는 받은 파일과 다른 폴더에 둔다. 법령 한 조문은 `https://www.law.go.kr/lsLinkProc.do?joNo=<조 4자리+가지 2자리>&lsClsCd=L&lsNm=<법령명>&mode=11`을 exa 읽기로 연다(제19조의4면 `001904`).
- 다시 확인: 2018 유학생 지침 87쪽 PDF에서 PyMuPDF가 한글 42,014자를 뽑았다. 같은 파일의 `pdftotext -layout`은 숫자 · 기호와 빈칸만 남았다. 출입국관리법 `joNo=001904`가 제19조의4 전문과 시행일을 돌려줬다(11-05).
- 앞선 기록은 [지난기록](지난기록/한글_HWP.md)에 있다.

## 한컴 없이 HWP 고치기

### hwplib로 통째로 다시 쓰면 고치지 않은 곳도 바뀐다
- 증상: 10-19 hwplib 1.1.9로 읽고(`HWPReader.fromFile`) 아무것도 고치지 않은 채 다시 쓰기만(`HWPWriter.toFile`) 해도, `FileHeader`(암호 판 값 4→0), `HwpSummaryInformation`(465→484바이트), DocInfo의 금지 글자 레코드, 본문 문단 ID 579개(0x80000000→0), 구역 정의 머리(47→38바이트), 그림 2장(빈 `CTRL_DATA`가 새로 생기고 그림 레코드가 1바이트 짧아짐)이 바뀌고 `PrvText`·`PrvImage`·`DocOptions/_LinkDoc`이 빠졌다.
- 원인: hwplib는 읽은 객체로 파일을 처음부터 다시 쓴다. 모르는 꼬리 바이트는 버리고, 문단 ID·글자 수 같은 값은 스스로 다시 채운다.
- 고침: 한글로 열어 볼 수 없으니 바뀐 문단만 바꾼다. `.tmp/restart-hwp-20261019/patch_section.py <원본.hwp> <ops.tsv> <새.bin>`이 `BodyText/Section0` 레코드에서 고친 문단의 `PARA_TEXT`와 문단 머리 글자 수만 새로 쓰고 줄 배치 기록(`PARA_LINE_SEG`)을 뺀다(한글이 열 때 다시 잰다 — 10-14 HWPX에서 `linesegarray`를 지운 것과 같다). 새 문단은 옆 문단 레코드를 복제하고, 나머지 레코드는 바이트 그대로 둔다. 이 스트림을 `java/Repack.java`가 hwplib 안의 POIFS로 새 상자에 끼우고, 다른 스트림 12개는 원본 바이트를 옮긴다. 바꾸기 전 글이 원본과 한 글자라도 다르면 쓰지 않고 멈춘다. 표 캡션(「< 매출 실적 >」)은 `TABLE` 레코드 앞의 `LIST_HEADER`라 칸으로 세면 안 된다.
- 다시 확인: `python -I -X utf8 .tmp/restart-hwp-20261019/cmp_streams.py <원본> <새 파일>`이 `BodyText/Section0` 말고 모두 「같음」인지, `java -cp .tmp/restart-hwp-20261019/lib/hwplib-1.1.9.jar .tmp/restart-hwp-20261019/java/ApplyV6.java --check <새 파일> <ops.tsv>`가 「어긋난 곳 없음」인지 본다(10-19 둘 다 통과).

### 검사기가 고친 묶음마다 「첫 제목을 0번 찾음」을 낸다
- 증상: 10-19 v7 원고로 만든 HWP를 `ApplyV6.java --check`로 보자 본문 묶음마다 「v6 첫 제목을 0번 찾음」이 나왔다. 같은 파일을 `tools/hwp읽기.py`로 읽으면 새 글이 제자리에 다 들어 있었다.
- 원인: OpenJDK 17의 소스 파일 바로 실행(`java Foo.java`)은 `.java`를 이 PC 기본 문자셋(MS949)으로 읽어 컴파일한다. `ApplyV6.java` 안의 「 ◦ 」·한글 글자열이 깨져 제목 대조가 어긋난다(Java 18부터는 기본이 UTF-8). 파일 이름에 한글이 있는지와는 상관없었다(ASCII 이름 사본도 같았다).
- 고침: `java -Dfile.encoding=UTF-8 -cp .tmp/restart-hwp-20261019/lib/hwplib-1.1.9.jar .tmp/restart-hwp-20261019/java/ApplyV6.java --check <새 파일> <ops.tsv>`로 돌린다. 화면 글이 깨지면 `-Dstdout.encoding=UTF-8`도 붙인다(이것만으로는 검사가 고쳐지지 않는다).
- 다시 확인: 같은 `work/v7_1차.hwp`가 플래그 없이는 「0번 찾음」, `-Dfile.encoding=UTF-8`로는 「표 칸 61/61 · 본문 묶음 12/12 … 어긋난 곳 없음」이었다(10-19).

### 다른 스크립트에서 불러온 편집기가 돌아 보기용 PDF를 덮어썼다
- 증상: 10-19 쪽 수 어림 스크립트(`estimate_pages.py`)가 `patch_section.py`의 함수를 `from patch_section import …`로 불러오자, 편집기의 `main()`이 어림 스크립트의 인자(`원본.hwp ops.tsv 미리보기.pdf`)로 돌아 재도전 제출 폴더(`~/Documents/메일정리/2026-10-14/재도전/`)의 보기용 `…_미리보기.pdf`를 본문 스트림 바이트(18,509바이트)로 덮어썼다. 이어서 PyMuPDF가 「no objects found」로 그 PDF를 못 열었다.
- 원인: 편집기 파일 끝이 보호 없이 `main()`이었다. 파이썬은 불러올 때 파일 전체를 실행하고, 그때 `sys.argv`는 부른 쪽 것이다. 편집기는 셋째 인자를 출력 경로로 쓴다.
- 고침: 같은 바이트인 사본 `.tmp/restart-hwp-20261014/out/v5.pdf`(SHA256 `291d298f…a4a5`, 10-14 `제출전_확인사항.txt`에 적힌 값과 같음)로 `cp -p` 해 되살렸다. 스크립트 끝은 모두 `if __name__ == '__main__': main()`으로 막고, 편집기는 출력 이름이 `.bin`이 아니면 멈추게 했다. 남의 폴더 파일을 인자로 받는 스크립트는 그 경로를 읽기만 하는지 먼저 본다.
- 다시 확인: `grep -n "^main()" .tmp/restart-hwp-20261019/*.py`가 아무것도 내지 않는지, `sha256sum` 결과가 `제출전_확인사항.txt`의 PDF 값과 같은지 본다.

### 10-14 채우기 도구는 한컴 없이도 돌지만 그림 없는 HWPX만 나온다
- 증상: 10-19 재도전 계획서에 새 BM을 넣으려고 `fill_hwpx.py`(10-14)를 한컴 없는 새 노트북에서 돌렸다. 오류 없이 `v6.hwpx`가 나왔지만 개요 표의 그림 두 장 자리에 `[[IMG1]]`·`[[IMG2]]` 글자가 그대로 남고, HWP 저장·PDF·쪽 수 확인은 할 수 없다.
- 원인: 10-14 길은 그림 넣기와 HWP·PDF 저장을 한글 작업 서버(`hwp_server.ps1`)가 했다. 파이썬 도구는 글과 표 칸만 바꾼다.
- 고침: 원고 고치기는 `content_v5.json`을 복사한 판(`.tmp/restart-hwp-20261019/make_v6.py`가 BM 계산 결과로 만든다)과 HWPX 채우기로 칸·문단이 맞는지까지만 확인한다. 제출할 `.hwp`는 그림이 들어 있는 10-14 최종 파일을 아래 「한컴 없이 HWP 고치기」 길로 고치고, 쪽 수는 같은 절의 어림 도구로 본다.
- 다시 확인: `python -I -X utf8 .tmp/restart-hwp-20261014/fill_hwpx.py .tmp/restart-hwp-20261014/tpl_x .tmp/restart-hwp-20261019/content_v6.json .tmp/restart-hwp-20261019/out/v6.hwpx`가 `leftover_colored_text: []`로 끝나는지 본다(10-19 확인).

### 그림만 바꿔 끼울 때 새 PNG가 원본과 픽셀 크기가 다르면 잘려 보인다 (2026-10-20 Claude)
- 증상: 10-20 재도전 업그레이드판에서 개요 표 그림 2를 서비스 구조도로 바꾸려고 그림 레코드(`SHAPE_COMPONENT_PICTURE`, 태그 0x55)를 읽으니, 자르기 값이 `(0, 0, 82800, 72000)`이고 레코드 꼬리에 같은 두 값이 한 번 더 있었다.
- 원인: 자르기 값과 원래 크기를 원본 그림 픽셀 크기(1104×960)를 96DPI로 친 HWPUNIT(픽셀 × 75)로 적어 둔다. 크기가 다른 그림을 넣으면 한글이 옛 크기로 잘라 보여 줄 수 있다(2배로 찍으면 왼쪽 위 4분의 1만). 이 파일의 `BinData/BIN000n.png` 스트림은 눌리지 않은 PNG 그대로다.
- 고침: 새 그림을 원본과 같은 픽셀 크기(재도전 양식 그림 1 1020×1080, 그림 2 1104×960)에 해상도(pHYs) 덩어리 없이 만든다 — HTML을 저장소 Playwright `chromium.launch({ channel: 'chrome' })`, `deviceScaleFactor: 1`, 같은 viewport·`clip`으로 찍는다. 그다음 `java -cp .tmp/restart-hwp-20261019/lib/hwplib-1.1.9.jar .tmp/restart-hwp-20261019/java/Repack.java <글 고친 판.hwp> BinData/BIN0002.png <새.png> <새 판.hwp>`로 그 스트림만 바꾼다. 칸 크기(64.4×56mm)에서 읽히게 글씨는 28px 이상으로 둔다.
- 다시 확인: `cmp_streams.py <앞 판> <새 판>`이 본문과 `BinData/BIN0002.png`만 「다름」인지, 그림 레코드(태그 0x4c·0x55) 집합이 원본과 같은지, 꺼낸 스트림 해시가 새 PNG와 같은지 본다(10-20 `14faa9e2…aece` 판 모두 통과). 한글로 연 모양은 아직 못 봤다. 본문에 그림을 새로 넣는 일(그림 컨트롤·DocInfo `BIN_DATA` 새로 만들기)은 한글로 확인할 수 없어 하지 않았다.

### 본문에 새 그림을 넣을 때는 표 칸 안의 그림 문단을 본문 단계로 복제한다 (2026-10-20 Claude)
- 증상: 10-20 재도전 그림판(v11)에서 본문에 그림 9장을 새로 넣어야 했다. 한컴 없이 그림 컨트롤을 새로 짜면 칸 하나만 틀려도 「파일 손상」이 날 수 있어 그 전 판까지는 하지 않았다.
- 원인: 그림 하나는 Section0에서 문단 머리(글자 수 9, 제어 마스크 0x800) · 글(`0b00 'gso ' … 0b00 0d00`) · 글자 모양 · 컨트롤 머리(gso, 글자처럼 취급) · 모양 요소(태그 0x4c, 196바이트) · 그림(0x55, 91바이트) 묶음이다. DocInfo에는 그림 목록(BIN_DATA)과 ID_MAPPINGS 첫 칸(그림 수)이 따로 있다.
- 고침: `python -I -X utf8 .tmp/restart-hwp-20261019/v11/build_v11.py <원본.hwp> <ops.tsv> <figs.json> <출력 폴더>`. 원고의 항목 글을 `[[FIG:이름]]`으로 두면, 원본 개요 표의 그림 2 문단(한글이 쓴 레코드)을 본문 단계로 옮겨(단계 −2) 복제한다. 바꾸는 값은 크기(컨트롤 머리 16·20, 모양 요소 20~35와 회전 중심 42·46, 그림 사각형 12~43), 자르기·원래 크기(픽셀 × 75), 그림 번호(71), 인스턴스 ID(컨트롤은 원본 그림 ID 다음부터 2씩, 그림은 컨트롤 + 1에서 0x40000000을 뺌), z 순서(원본 최댓값 + 1부터), 설명 글이다. 문단 모양은 원본 그림 문단과 같은 13(가운데·들여쓰기 없음·줄 간격 130%), 글자 모양은 22(10pt)이고, 줄 배치 기록은 다른 고친 문단처럼 뺀다. DocInfo에는 BIN_DATA `2100 <번호> 0300 'png'`(내장·압축 안 함)를 더하고 그림 수를 늘린다. 스트림은 `java/RepackMulti.java <원본.hwp> <출력 폴더>/repack.tsv <새.hwp>`가 바꾸기와 `BinData/BIN000n.png` 더하기를 한 번에 한다. 그림 PNG는 1980px 폭(165.1mm로 넣음, 34px ≈ 8pt)에 pHYs 없이 찍는다.
- 다시 확인: 그림 없는 원고로 돌리면 Section0이 v10b와 바이트까지 같고 DocInfo는 원본과 같다(10-20). `java -Dfile.encoding=UTF-8 -cp .tmp/restart-hwp-20261019/lib/hwplib-1.1.9.jar .tmp/restart-hwp-20261019/java/CheckV11.java --check <새.hwp> <ops.tsv>`가 그림 문단 수·BinData 수·「어긋난 곳 없음」을 내는지 본다(10-20 v11: 그림 문단 9개 · BinData 11개 통과). **한글(뷰어)로 연 모양은 아직 못 봤다.**

### 한컴 오피스 뷰어를 조용히 깔면 msiexec는 1603으로 막히고, 끝난 뒤에도 `-Wait`가 풀리지 않는다 (2026-10-20 Claude)
- 증상: 10-20 무료 한컴 오피스 뷰어(`HOffice_140_Viewer.exe`, 7-Zip 자동 풀림 꾸러미)를 풀어 `msiexec /i HOffice130Viewer.msi /qn`로 깔면 1603으로 끝났다. 꾸러미 안 `Setup.exe /install /silent /norestart /update-disable /psl-disable`는 관리자 확인(UAC) 뒤 깔렸지만, 그것을 부른 PowerShell `Start-Process -Wait`는 끝나지 않았다.
- 원인: MSI 안의 사용자 지정 동작이 Setup.exe를 거치지 않은 직접 설치를 막는다. 설치가 끝나면 `HncUpdateService`·`HncUpdateTray`가 떠서 남는데(`/update-disable`을 줘도), `-Wait`는 자식 프로세스까지 기다린다. 자동화(COM)는 등록되지 않고, `.hwp` 인쇄 동사(`HwpViewer.exe /p`)는 기본 프린터 「Microsoft Print to PDF」의 저장 창을 띄워 무인으로는 PDF를 못 얻는다.
- 고침: Setup.exe로 깔고 `-Wait` 없이 설치 폴더(`…\HOffice130\Bin\HwpViewer.exe`)와 `.hwp` 연결(`Hwp.Document.130V`)로 끝났는지 본다. 화면 확인은 유호님이 직접 열거나 화면 조작을 허락해야 한다.
- 다시 확인: `Get-ChildItem 'C:\Program Files (x86)\HNC\Office 2024 Viewer\HOffice130\Bin' -Filter HwpViewer.exe`, `cmd /c assoc .hwp`.

### 뷰어로 연 HWP를 같은 이름으로 다시 쓰면 실패하고, 파이프로 자른 출력이 그 실패를 가린다 (2026-10-21 Claude)
- 증상: 10-21 v12를 다시 만들 때 `RepackMulti.java`가 「다른 프로세스가 파일을 사용 중이기 때문에 프로세스가 액세스 할 수 없습니다」로 죽었다. 그런데 `… | tail -1 && …`로 이어 둔 뒤 명령이 그대로 돌아, 검사기와 글 뽑기는 옛 `v12.hwp`를 읽고 「바뀐 곳 없음」처럼 보였다(검사기가 새 원고와 다른 문장을 찍어서 알아챘다).
- 원인: 한컴 뷰어는 읽기 전용으로 열어도 파일을 잡고 있어 같은 경로로 옮겨 쓰기(`Files.move`)가 막힌다. 파이프의 종료 코드는 마지막 명령(`tail`)의 것이라 `&&`가 실패를 못 본다.
- 고침: 뷰어로 연 파일이 있으면 다른 이름(예: `v12b.hwp`)으로 만들고, 그 파일로 검사·글 뽑기를 한다. 이어 붙인 명령은 `set -o pipefail`을 먼저 켜거나 `tail` 없이 돌린다. 뷰어 창은 사용자가 보고 있을 수 있으니 셸에서 닫지 않는다.
- 다시 확인: 만든 파일의 SHA256이 바뀌었는지, 검사기 출력에 「≠ v6」 줄이 없는지 본다.

### 이 PC에는 한컴 뷰어 · Java · 휴먼명조가 없어 `hwp쪽배치.py`가 돌지 않는다 — rhwp `dump-pages`의 쪽별 높이를 이어 붙여 어림한다 (2026-11-16 Claude)
- 증상: 11-16 식품안전 연구과제 제안서(휴먼명조 12pt, 2쪽 한도)를 재려고 `tools/hwp쪽배치.py 재기`를 돌리자 Java를 찾지 못해 멈췄다. `--보정없이`를 줘도 Java를 부른다. 위 「판」 줄과 달리 `C:\Program Files (x86)\HNC`도 없고(뷰어가 지워졌다), `C:\Windows\Fonts`에 휴먼명조도 없다. 같은 날 `rhwp dump-pages`로 재니 양식의 긴 칸이 든 표가 5쪽으로 나왔다.
- 원인: `hwp쪽배치.py`는 hwplib(OpenJDK 17)로 사본을 만든 뒤 rhwp로 잰다. rhwp는 표 속성이 `pageBreak="TABLE"`(쪽 경계에서 나눔)이어도 표의 한 행을 두 쪽에 나누지 않는다. 그래서 긴 행이 다음 쪽으로 통째로 밀린다. 또 HWPX 문단 모양의 여백 값(`prev`, `intent` 등)은 HWPUNIT의 두 배로 적혀 있고, rhwp는 반으로 읽어 그린다. `export-tables` 글은 빈 문단을 세지 않는다.
- 고침: Java를 깔지 않을 때는 `rhwp dump-pages <파일> --compat 2024`의 쪽마다 쓴 높이(usedHeight)를 이어 붙이고, 그 합을 「쪽 본문 높이 × 쪽 수」와 비교해 넘치는 줄 수를 어림한다. 보정이 빠진 값이므로 2줄 이상 여유를 둔다. HWPX 여백 값을 HTML로 옮길 때는 반으로 읽는다(그대로 옮기면 문단 사이가 두 배가 되어 쪽이 넘친다). 문단 수는 `export-tables` 글이 아니라 XML에서 센다.
- 다시 확인: 식품안전 v3는 이 방식으로 약 17줄 넘침, 글을 516자 줄인 v4는 3.29줄 남음으로 나왔다(`SYNK-보관함/지원사업/글묶음_20261116/17_식품안전연구과제/_작업/제출작업/쪽재기/pages_v4.json`). 한글에서 연 쪽 수와는 대조하지 못했다.

## 양식 채우기

### XML로 고친 문단의 줄 배치가 옛 글 그대로 남는다
- 증상: section0.xml에서 글을 바꾼 문단의 줄 나눔이 옛 글 길이에 맞춰진 채로 보일 수 있다(10-14).
- 원인: 문단 안의 `linesegarray`는 한글이 재어 둔 줄 배치 값이다. 글만 바꾸면 이 값이 그대로 남는다.
- 고침: 바꾼 문단의 `linesegarray`를 지운다. 그러면 한글이 열 때 다시 잰다.
- 다시 확인: 고친 HWPX를 한글로 열어 PDF로 뽑고, 그 문단 줄 끝을 본다.

### PDF로 내라는 HWP 양식을 한컴 없이 채운다 — 자리 글은 rhwp로 바꾸고, 표 안의 표 칸은 PDF 위에 얹는다 (2026-10-22 Claude)
- 증상: 모두의창업 서약서 두 장(배포 양식 HWP 7쪽 가운데 붙임 1·붙임 2)을 PDF로 내야 했다. 서명란 「진출자명 | (인)」·「소속 : ___」·「도전자 성명 : ___ (서명 또는 인)」은 바깥 표 칸 안의 작은 표(표 안의 표)라 `rhwp edit set-cell`이 「표 2 는 1x1 입니다」로 막혔다. 10-19에는 같은 양식을 HTML로 다시 짜서 PDF를 만들었는데, 글은 같아도 칸·머리 띠·로고 모양이 원본과 달랐다.
- 원인: rhwp 0.8.7의 `set-cell`·`insert-text-in-cell`은 `export-tables` 격자의 본문 단계 표 번호만 받는다. 표 안의 표는 `export-tables --json`의 `nested`에만 보인다.
- 고침: ① 양식에 이미 있는 자리 글(「2026. 0. 0.」·「○○○○○○」)은 `rhwp edit replace-text <양식.hwp> --find … --replace … -o <새.hwp> --json`으로 바꾼다(`replacedCount`·`changedPages`로 몇 곳인지 본다). ② 낼 쪽만 `rhwp export-pdf <새.hwp> -p <쪽, 0부터> -o <쪽.pdf> --font-path C:\Windows\Fonts`로 뽑는다(로고·머리 띠·「」까지 원본대로 나온다). ③ 빈 칸 글과 서명 그림은 PyMuPDF로 그 PDF 위에 얹는다 — 칸 이름 조각(`get_text('dict')` span)의 `origin` 기준선과 밑줄(`get_drawings()`의 가로선)에 맞추고, 글꼴은 양식과 같은 맑은 고딕(`malgun.ttf`·`malgunbd.ttf`)을 `insert_font` 뒤 `subset_fonts()`로 줄인다(한 쪽 130~150KB). 칸 이름은 조각 글이 **똑같고 서명란 높이에 있는 것**만 찾는다 — 처음에 「소」를 포함 검색했더니 본문 「중소벤처기업부」의 「소」를 집어 소속 값이 본문 둘째 줄 위에 찍혔다. 넣을 글 상자가 양식 글 조각과 겹치면 멈추게 한다. 실행 파일은 `%USERPROFILE%\tools\rhwp-0.8.7\rhwp\rhwp.exe`(폴더 한 단계 안쪽)다.
- 다시 확인: 원본 글(`tools/hwp읽기.py`)의 조항을 띄어쓰기를 지우고 PDF 글과 대조해 바꾼 자리만 다르게 나오는지 보고(PDF 글 추출은 띄어쓰기가 빠진다), 쪽 그림을 110dpi 전체와 220dpi 서명란 확대로 본다. rhwp `export-png`(skia) 그림은 「」가 다음 글자와 겹쳐 보이지만 `export-pdf` 결과를 PyMuPDF로 그리면 정상이라 모양 확인은 PDF로 한다. `replace-text`가 쓴 HWP는 원본(91KB)을 다시 쓴 파일(78KB)이라 HWP로 낼 때는 이 길을 쓰지 않는다.

### HWP로 내라는 양식을 한컴 없이 채운다 — 칸은 `set-cell`, 칸 안 자리는 `insert-text-in-cell`, 그림은 `insert-image`, `replace-text`와 1쪽 그림은 쪽을 깬다 (2026-10-27 Claude)
- 증상: 정직 UCC 응모양식(HWP 3쪽, 「양식 작성하여 … 송부」)을 HWP 그대로 내야 했다. ① 제출일 줄 「2026 년    월    일」을 `replace-text`로 바꾸자 1쪽이 둘로 갈라져 4쪽이 됐다. ② 신청자 이름 옆에 서명 그림을 `insert-image --page 0`으로 얹자 첫 표가 다음 쪽으로 밀려 또 4쪽이 됐다. ③ 화면구성표 8줄(이미지 칸 + 세부내용)은 원래 2쪽 끝에서 3쪽으로 넘어가 줄마다 그림을 넣기 어려웠다.
- 원인: `replace-text`는 문서를 다시 써서 줄 배치가 바뀐다(위 10-22 항목 「HWP로 낼 때는 이 길을 쓰지 않는다」와 같은 일). 1쪽 쪽 좌표 그림은 문서 첫 문단에 붙어 그 문단 높이를 바꾸는 것으로 보인다(3쪽 첫 문단에 붙인 그림 8장은 쪽을 바꾸지 않았다). 원인은 끝까지 재지 않았다.
- 고침: 빈 칸 글은 `rhwp edit set-cell --table N --row R --col C --text …`로 한 칸씩(줄바꿈 불가 · 넘치면 `--json`의 overflow가 알려 줌 — 칸 안에서 줄이 감긴다는 뜻이라 막지 않는다). 여러 문단이 든 칸의 자리 글(제출일 · 신청자)은 `insert-text-in-cell --cell-para <문단> --offset <글자 자리>`로 끼운다 — 「2026 년    월    일」은 문단 1의 8번 자리에 월, 15번 자리에 일. 글이 칸보다 길면 rhwp는 칸을 글 높이로 늘려 그리되 위아래 여백 없이 붙이니, 그런 칸은 `resize-table --vertical --forward`를 적힌 높이가 글 높이를 넘을 때까지(기획의도 11줄 칸에 64걸음) 돌린다 — 그 전에는 몇 걸음을 돌려도 모양이 그대로다. 화면구성표는 표 앞 문단에 `insert-page-break`를 넣어 3쪽 첫머리로 보내고, `resize-table --vertical`(한 걸음 283 HWPUNIT ≈ 2.8pt)을 줄마다 12~16번 돌려 여덟 줄을 한 쪽에 담은 뒤, 그 쪽 PDF의 가로선 · 세로선(PyMuPDF `get_drawings`)으로 칸 자리를 재 `insert-image --page 2 --x --y --width --height`(pt × 100 = HWPUNIT)로 장면 그림을 칸 안에 얹었다. 서명 그림은 빼고 이름만 넣었다(양식 칸이 「신청자 :」만 받는다). 스크립트 `.tmp/contests-20261019/ucc/양식/채우기.py`·`배치.py`·`날짜.py`(git 밖).
- 다시 확인: 단계마다 `rhwp export-pdf`로 쪽 수가 원본과 같은지(이 양식은 3쪽) 보고, 쪽 그림을 80dpi로 뽑아 칸 · 그림 자리를 눈으로 본다. 한컴으로 연 모양은 아직 못 봤다 — 낼 때 같은 내용의 PDF를 함께 붙인다.

### 안내문이 여러 문단인 칸에 `set-cell`을 쓰면 빈 문단이 남아 칸이 길어지고, 양식 모음에서 다른 양식을 지우면 머리말이 사라지거나 빈 첫 쪽이 생긴다 — 빈 문단은 `merge-paragraph-in-cell`로 합치고, 0번 문단은 남긴 채 줄 배치를 지운다 (2026-11-10 Claude)
- 증상: KISA 국민제안서 양식 모음(HWPX, 양식 셋이 한 파일 · 쪽마다 표 하나)에서 한 양식을 채웠다. ① 「개요」 「주요 내용」 칸 아래에 빈 줄이 4~6줄 남아 표가 쪽 밖으로 잘렸다. ② `resize-table --vertical`로 그 행을 줄이려 하자 그 행 대신 위쪽 제목 · 체크 행이 눌렸다. ③ 다른 양식 둘을 `delete-table` · `delete-paragraph`로 지우며 0번 문단까지 지우자 쪽 머리의 기관 로고가 사라졌다. ④ 0번을 남기자 첫 쪽에는 0번 문단만 있고 표가 2쪽에서 시작했다(쪽 나눔 속성을 꺼도 같았다).
- 원인: ① `set-cell`은 칸의 첫 문단에 글을 쓰고 나머지 안내 문단은 비운 채 남긴다. ② `resize-table`은 경계를 한 걸음씩 옮겨 이웃 행에 번지고, 행 높이는 최소 높이라 글이 있으면 줄지도 않는다. ③ 구역 설정과 머리말 컨트롤이 0번 문단에 붙어 있다. ④ 뒤 양식의 첫 문단에 `pageBreak="1"`이 있고, 최상위 문단의 줄 배치(`linesegarray`)가 옛 쪽 위치(`vertpos="0"`)를 품고 있어 rhwp가 그 자리에서 쪽을 넘긴다.
- 고침: ① 칸을 채운 뒤 `Contents/section0.xml`에서 그 칸의 문단 수를 세어, 내가 넣은 줄 수보다 많은 뒤쪽 문단을 `merge-paragraph-in-cell --cell-para k`로 뒤에서부터 합친다. ② `resize-table`은 쓰지 않는다. 쪽을 넘는 표는 `split-table --row`로 한 번 나눈다 — 빈 문단을 없앤 뒤에는 줄이 겹치지 않았다(위 11-08 「고정 높이 칸」 항목의 겹침은 빈 문단이 남은 채 나눈 탓일 수 있다, 추정). ③ 0번 문단은 지우지 않는다. ④ zip을 풀어 `pageBreak="1"`을 0으로 바꾸고 0번을 뺀 최상위 문단의 마지막 `<hp:linesegarray>`를 지운 뒤, 파일 차례와 압축 방식 그대로 다시 묶는다. 체크 칸은 PDF 위에 그리지 않고 `set-cell --keep-style`로 칸 글의 □를 ■로 바꾼다(HWPX와 PDF에 같은 표시가 남는다 — ■가 넓어 줄이 넘어가는 칸이 있으니 쪽 그림으로 본다). 도구는 로컬 보관함 `지원사업/글묶음_20261110/_도구/kisa_양식.py`(git 밖).
- 다시 확인: `rhwp dump-pages <파일>` 첫 줄의 쪽 수가 양식 한 벌 분량이고 1쪽에 0번 문단과 표가 함께 있는지, 쪽 그림 위쪽에 기관 로고가 보이는지 본다. 한컴에서 연 모습은 확인하지 못했다.
