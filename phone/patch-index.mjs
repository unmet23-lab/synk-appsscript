// 앱 사본의 index.html 끝에 알림 조각 한 줄을 붙인다(이미 있으면 그대로)
import { readFileSync, writeFileSync } from 'node:fs'; const f = process.argv[2]; let s = readFileSync(f, 'utf8'); if (!s.includes('/__probe.js')) { s = s.replace('</body>', '  <script src="/__probe.js"></script>\n</body>'); writeFileSync(f, s); } console.log('붙음', s.includes('/__probe.js'));
