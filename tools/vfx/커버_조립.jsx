// 커버_조립.jsx — 프리미엄 커버(1080×1920 cover916) 정본 ExtendScript 템플릿(2026-12-07).
// tools/프리미엄커버.mjs --어도비JSX <경로>가 아래 SYNK_COVER 자리에 이번 커버의 글 · 색 · 배치를 채워 넣은 사본을 만든다.
// 사람이 Photoshop 2027(또는 Illustrator 2027)에서 [파일 > 스크립트 > 찾아보기]로 직접 연다 — 무인으로 GUI를 띄우지 않는다.
// 만드는 것: 배경(같은 폴더의 배경 그림이 있으면 배치) · 상하 스크림 · 에디토리얼 프레임 · 배지 · 제목 · 부제 · 워드마크 글자 레이어와
//   cover916 안전선 안내선(상 150 · 하 320 · 좌우 70). 글자는 살아 있는 글자 레이어라 바로 고치고 색보정 조정 레이어를 얹을 수 있다.
// 대상 프로그램 지시문(#target photoshop)은 일부러 두지 않는다 — 두면 Illustrator 2027에서 열어도 Photoshop으로 넘겨져
//   아래 Illustrator 분기가 돌지 않는다(12-07 GC28). 연 프로그램(app.name)을 보고 Photoshop · Illustrator 분기를 고른다.
var SYNK_COVER = /*__SYNK_COVER_DATA__*/null;

(function () {
  if (!SYNK_COVER) { alert('SYNK_COVER 자료가 비었습니다 — tools/프리미엄커버.mjs --어도비JSX로 만든 사본을 여세요.'); return; }
  var C = SYNK_COVER;
  var here = File($.fileName).parent;

  function rgb(hex) {
    var c = new SolidColor();
    c.rgb.hexValue = String(hex).replace('#', '');
    return c;
  }

  function photoshop() {
    var prevUnits = app.preferences.rulerUnits;
    app.preferences.rulerUnits = Units.PIXELS;
    // 12-07 GD35: 중간에 오류가 나도 사용자의 눈금자 단위를 되돌린다
    try { photoshopBody(); } finally { app.preferences.rulerUnits = prevUnits; }
  }

  function photoshopBody() {
    var doc = app.documents.add(C.width, C.height, 72, 'SYNK cover ' + C.preset, NewDocumentMode.RGB, DocumentFill.WHITE);
    // 배경 채움
    doc.selection.selectAll();
    doc.selection.fill(rgb(C.palette.bgTop));
    doc.selection.deselect();
    doc.activeLayer.name = 'BG fill';
    // 배경 그림(같은 폴더에 있으면)
    if (C.background) {
      var bg = new File(here + '/' + C.background);
      if (bg.exists) {
        var placed = app.open(bg);
        placed.flatten();
        // 12-07 GD33 · CD9: 1080×1920을 빈틈없이 덮도록(aspect-fill) 비율을 지켜 키운 뒤 가운데를 잘라낸다
        var pw0 = placed.width.as('px'), ph0 = placed.height.as('px');
        var fit = Math.max(C.width / pw0, C.height / ph0);
        placed.resizeImage(new UnitValue(Math.ceil(pw0 * fit), 'px'), new UnitValue(Math.ceil(ph0 * fit), 'px'), 72, ResampleMethod.BICUBIC);
        placed.resizeCanvas(new UnitValue(C.width, 'px'), new UnitValue(C.height, 'px'), AnchorPosition.MIDDLECENTER);
        placed.selection.selectAll();
        placed.selection.copy();
        placed.close(SaveOptions.DONOTSAVECHANGES);
        app.activeDocument = doc;
        doc.paste();
        doc.activeLayer.name = 'BG image';
      }
    }
    // 스크림(위 · 아래) — 사각형 선택 후 반투명 채움
    function band(name, top, bottom, hex, opacity) {
      var layer = doc.artLayers.add();
      layer.name = name;
      doc.selection.select([[0, top], [C.width, top], [C.width, bottom], [0, bottom]]);
      doc.selection.fill(rgb(hex));
      doc.selection.deselect();
      layer.opacity = opacity;
      return layer;
    }
    band('Scrim top', 0, 520, C.palette.scrim, 45);
    band('Scrim bottom', 1100, C.height, C.palette.scrim, 70);
    // 에디토리얼 프레임
    var frame = doc.artLayers.add();
    frame.name = 'Editorial frame';
    doc.selection.select([[C.frame.inset, C.frame.inset], [C.width - C.frame.inset, C.frame.inset], [C.width - C.frame.inset, C.height - C.frame.inset], [C.frame.inset, C.height - C.frame.inset]]);
    doc.selection.stroke(rgb(C.palette.accent), 2, StrokeLocation.INSIDE);
    doc.selection.deselect();
    // 글자 레이어 — 배지(pill)는 악센트 바탕 도형을 먼저 그리고 SVG와 같은 중앙 기준선에 글자를 올린다(12-07 GC30 · CC9)
    for (var i = 0; i < C.texts.length; i++) {
      var t = C.texts[i];
      if (t.pill) {
        var pl = doc.artLayers.add();
        pl.name = t.role + ' pill';
        var r = t.h / 2;
        var px = t.boxX, py = t.boxY, pw = t.w, ph = t.h;
        // 둥근 끝 알약 모양을 다각형으로 근사(양 끝 반원 12조각씩)
        var pts = [];
        for (var k = 0; k <= 12; k++) { var a1 = -Math.PI / 2 + Math.PI * k / 12; pts.push([px + pw - r + r * Math.cos(a1), py + r + r * Math.sin(a1)]); }
        for (var k2 = 0; k2 <= 12; k2++) { var a2 = Math.PI / 2 + Math.PI * k2 / 12; pts.push([px + r + r * Math.cos(a2), py + r + r * Math.sin(a2)]); }
        doc.selection.select(pts);
        doc.selection.fill(rgb(C.palette.accent));
        doc.selection.deselect();
      }
      var tl = doc.artLayers.add();
      tl.kind = LayerKind.TEXT;
      tl.name = t.role;
      var ti = tl.textItem;
      ti.kind = TextType.POINTTEXT;
      ti.contents = t.lines.join('\r');
      ti.size = new UnitValue(t.fontSize, 'px');
      ti.leading = new UnitValue(t.lineHeight, 'px');
      ti.useAutoLeading = false;
      ti.color = rgb(t.color);
      try { ti.font = t.psFont; } catch (e) { /* 서체가 없으면 기본 서체로 둔다 */ }
      if (t.anchor === 'end') ti.justification = Justification.RIGHT;
      ti.position = [new UnitValue(t.anchor === 'end' ? t.x + t.w : t.x, 'px'), new UnitValue(t.baseline, 'px')];
    }
    // cover916 안전선 안내선
    try {
      doc.guides.add(Direction.HORIZONTAL, new UnitValue(C.safe.top, 'px'));
      doc.guides.add(Direction.HORIZONTAL, new UnitValue(C.height - C.safe.bottom, 'px'));
      doc.guides.add(Direction.VERTICAL, new UnitValue(C.safe.side, 'px'));
      doc.guides.add(Direction.VERTICAL, new UnitValue(C.width - C.safe.side, 'px'));
    } catch (e) { /* 이전 판 Photoshop */ }
  }

  function illustrator() {
    var doc = app.documents.add(DocumentColorSpace.RGB, C.width, C.height);
    var ab = doc.artboards[0];
    ab.artboardRect = [0, C.height, C.width, 0];
    function col(hex) { var h = String(hex).replace('#', ''); var c = new RGBColor(); c.red = parseInt(h.substr(0, 2), 16); c.green = parseInt(h.substr(2, 2), 16); c.blue = parseInt(h.substr(4, 2), 16); return c; }
    var bg = doc.pathItems.rectangle(C.height, 0, C.width, C.height);
    bg.fillColor = col(C.palette.bgTop); bg.stroked = false; bg.name = 'BG fill';
    // 배경 그림(같은 폴더에 있으면) — 12-07 GC29: Illustrator에서도 배치한다
    if (C.background) {
      var bgFile = new File(here + '/' + C.background);
      if (bgFile.exists) {
        try {
          var pi = doc.placedItems.add();
          pi.file = bgFile;
          // 화면을 덮도록(slice) 비율을 지켜 키운다
          var s = Math.max(C.width / pi.width, C.height / pi.height);
          pi.resize(s * 100, s * 100);
          pi.left = (C.width - pi.width) / 2; pi.top = C.height - (C.height - pi.height) / 2;
          pi.name = 'BG image';
        } catch (e) { /* 배치 실패 — 바탕색만 둔다 */ }
      } else {
        alert('배경 ' + C.background + '이 JSX 옆에 없습니다 — 같은 폴더에 복사한 뒤 다시 여세요.');
      }
    }
    // 상하 스크림(12-07 GD34) — Photoshop 분기와 같은 자리 · 불투명도
    function band(name, top, bottom, hex, opacity) {
      var r = doc.pathItems.rectangle(C.height - top, 0, C.width, bottom - top);
      r.filled = true; r.fillColor = col(hex); r.stroked = false; r.opacity = opacity; r.name = name;
      return r;
    }
    band('Scrim top', 0, 520, C.palette.scrim, 45);
    band('Scrim bottom', 1100, C.height, C.palette.scrim, 70);
    var fr = doc.pathItems.rectangle(C.height - C.frame.inset, C.frame.inset, C.width - C.frame.inset * 2, C.height - C.frame.inset * 2);
    fr.filled = false; fr.stroked = true; fr.strokeColor = col(C.palette.accent); fr.strokeWidth = 2; fr.name = 'Editorial frame';
    for (var i = 0; i < C.texts.length; i++) {
      var t = C.texts[i];
      // 배지(pill) 바탕 도형 먼저(12-07 GC30 · CC9)
      if (t.pill) {
        var pill = doc.pathItems.roundedRectangle(C.height - t.boxY, t.boxX, t.w, t.h, t.h / 2, t.h / 2);
        pill.filled = true; pill.fillColor = col(C.palette.accent); pill.stroked = false; pill.name = t.role + ' pill';
      }
      // 점 글자를 기준선 자리에 바로 놓는다(SVG와 같은 기준선) — 오른쪽 맞춤은 상자 오른쪽 끝을 기준점으로
      var ax = t.anchor === 'end' ? t.x + t.w : t.x;
      var tf = doc.textFrames.pointText([ax, C.height - t.baseline]);
      tf.name = t.role;
      tf.contents = t.lines.join('\r');
      tf.textRange.characterAttributes.size = t.fontSize;
      tf.textRange.characterAttributes.fillColor = col(t.color);
      try { tf.textRange.characterAttributes.leading = t.lineHeight; tf.textRange.characterAttributes.autoLeading = false; } catch (e) { /* 이전 판 */ }
      try { tf.textRange.characterAttributes.textFont = app.textFonts.getByName(t.psFont); } catch (e) { /* 기본 서체 */ }
      if (t.anchor === 'end') { try { tf.textRange.paragraphAttributes.justification = Justification.RIGHT; } catch (e) { /* 이전 판 */ } }
    }
    // cover916 안전선 안내선(12-07 GD34) — 위 · 아래 · 좌 · 우 선을 안내선(guides)으로 둔다
    function guide(x1, y1, x2, y2) {
      try { var g = doc.pathItems.add(); g.setEntirePath([[x1, C.height - y1], [x2, C.height - y2]]); g.guides = true; g.name = 'cover916 safe'; } catch (e) { /* 이전 판 */ }
    }
    guide(0, C.safe.top, C.width, C.safe.top);
    guide(0, C.height - C.safe.bottom, C.width, C.height - C.safe.bottom);
    guide(C.safe.side, 0, C.safe.side, C.height);
    guide(C.width - C.safe.side, 0, C.width - C.safe.side, C.height);
  }

  if (/illustrator/i.test(app.name)) illustrator(); else photoshop();
})();
