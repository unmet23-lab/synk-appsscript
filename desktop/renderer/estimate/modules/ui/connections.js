function renderBoxesList() {
  var pane = refs.connList;
  var top = pane.scrollTop;
  keepFocus(refs.boxesListRegion, function () {
    clearNode(refs.boxesListRegion);
    buildBoxList(refs.boxesListRegion);
  });
  pane.scrollTop = top;
  renderBoxDetail();
  updateSheetNav();
}

function buildBoxList(R) {
  var boxes = state.data.boxes || [];
  R.appendChild(el('p', 't-k', '메일 연결'));
  if (boxes.length) sayLines(R, '메일함 ' + boxes.length + '곳이', '연결되어 있습니다.');
  else sayLines(R, '아직 연결된', '메일함이 없습니다.');
  R.appendChild(el('p', 't-tail', isDemoMode() ? '예시 계정입니다. 실제 메일함과 연결되지 않습니다.' : '원본 메일함은 읽기만 하고 바꾸거나 지우지 않습니다.'));
  var ul = el('ul', 't-list');
  boxes.forEach(function (box) { ul.appendChild(boxRow(box)); });
  var addItem = el('li', 't-item');
  var add = el('button', 't-row');
  add.type = 'button';
  add.setAttribute('data-row-key', 'b:new');
  add.setAttribute('data-fk', 'row:b:new');
  if (!state.selectedBoxId) add.setAttribute('aria-current', 'true');
  var addMain = el('span', 't-main');
  var addLabel = el('span', 't-add');
  addLabel.appendChild(icon('plus'));
  addLabel.appendChild(document.createTextNode('새 메일함 연결'));
  addMain.appendChild(addLabel);
  add.appendChild(addMain);
  add.addEventListener('click', function () { selectBox(null, { open: true }); });
  addItem.appendChild(add);
  ul.appendChild(addItem);
  R.appendChild(ul);
}

function boxRow(box) {
  var providerName = PROVIDER_LABELS[box.provider] || '메일 서비스';
  var bad = /^(error|failed)$/i.test(String(box.phase || '').trim());
  var li = el('li', 't-item' + (bad ? ' late' : ''));
  var b = el('button', 't-row');
  b.type = 'button';
  b.setAttribute('data-row-key', 'b:' + box.id);
  b.setAttribute('data-fk', 'row:b:' + box.id);
  b.dataset.boxSelect = String(box.id);
  if (state.selectedBoxId === box.id) b.setAttribute('aria-current', 'true');
  var main = el('span', 't-main');
  main.appendChild(el('span', 't-t', box.label || providerName));
  var d = el('span', 't-d');
  d.appendChild(el('em', '', phaseLabel(box.phase)));
  d.appendChild(document.createTextNode(providerName + (isDemoMode() ? ' 예시 계정' : '')));
  main.appendChild(d);
  b.appendChild(main);
  b.appendChild(el('span', 't-meta', shortTime(box.completedAt)));
  b.addEventListener('click', function () { selectBox(box.id, { open: true }); });
  b.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    var at = menuPoint(e, b);
    selectBox(box.id);
    openCtx(at.x, at.y, [
      { label: '열기', run: function () { selectBox(box.id, { open: true }); } },
      { label: '연결 해제', disabled: isDemoMode() || isLocked(), run: function () { askDisconnect(box.id); } }
    ], 'row:b:' + box.id);
  });
  li.appendChild(b);
  return li;
}

function selectBox(id, opts) {
  opts = opts || {};
  var changed = state.selectedBoxId !== (id || null);
  state.selectedBoxId = id || null;
  if (state.confirmDisconnectBoxId && state.confirmDisconnectBoxId !== id) state.confirmDisconnectBoxId = null;
  if (state.activeTab !== 'connections') {
    state.activeTab = 'connections';
    state.sheet = false;
    closeCtx();
    syncTabVisibility();
    renderTopRegion();
  }
  renderBoxesList();
  if (changed) refs.connDetail.scrollTop = 0;
  revealCurrent('connections');
  if (opts.open) setSheet(true);
}

function askDisconnect(id) {
  if (isDemoMode() || isLocked()) return;
  state.selectedBoxId = id;
  state.confirmDisconnectBoxId = id;
  if (state.activeTab !== 'connections') {
    state.activeTab = 'connections';
    state.sheet = false;
    syncTabVisibility();
    renderTopRegion();
  }
  renderBoxesList();
  setSheet(true);
  var cancelBtn = findByData(refs.connDetail, 'data-cancel-disconnect', String(id));
  if (cancelBtn) cancelBtn.focus();
}

function renderBoxDetail() {
  var box = null;
  (state.data.boxes || []).forEach(function (b) { if (b.id === state.selectedBoxId) box = b; });
  keepFocus(refs.boxDetailRegion, function () {
    clearNode(refs.boxDetailRegion);
    if (box) refs.boxDetailRegion.appendChild(buildBoxDetail(box));
  });
  placeConnect();
}

function buildBoxDetail(box) {
  var providerName = PROVIDER_LABELS[box.provider] || '메일 서비스';
  var bad = /^(error|failed)$/i.test(String(box.phase || '').trim());
  var w = el('div', 'd-wrap');
  var k = el('p', 'd-k');
  k.appendChild(el('span', bad ? 'late' : 'on', phaseLabel(box.phase)));
  k.appendChild(el('span', '', providerName));
  if (isDemoMode()) k.appendChild(el('span', '', '예시 계정'));
  w.appendChild(k);
  w.appendChild(el('h2', 'd-h', box.label || providerName));
  w.appendChild(el('p', 'd-lead', isDemoMode()
    ? '예시 계정이라 실제 메일함과 연결되지 않습니다.'
    : '이 메일함을 읽기만 합니다. 원본 메일은 메일 서비스에 그대로 남습니다.'));
  var sec = el('section', 'd-sec');
  sec.appendChild(secHead('연결 상태'));
  sec.appendChild(tabRows([
    ['상태', phaseLabel(box.phase)],
    ['마지막 전체 확인', formatKoreanTime(box.completedAt) || '아직 없음'],
    Number.isInteger(box.checked) && box.checked >= 0 ? ['확인한 항목', box.checked + '개', 'n'] : null,
    box.detail ? ['읽은 범위', box.detail] : null,
    box.connectionNote && box.connectionNote !== box.detail ? ['안내', box.connectionNote] : null
  ]));
  w.appendChild(sec);
  var act = el('div', 'd-btns actions');
  var ask = el('button', 'danger', '연결 해제');
  ask.type = 'button';
  ask.setAttribute('data-fk', 'disconnect');
  ask.disabled = isDemoMode() || isLocked();
  ask.addEventListener('click', function () { askDisconnect(box.id); });
  act.appendChild(ask);
  w.appendChild(act);
  if (!isDemoMode() && state.confirmDisconnectBoxId === box.id) {
    w.appendChild(buildDisconnectConfirm(box, providerName));
  }
  return w;
}

function guardExplicitActivation(btn) {
  var repeatBlocked = false;
  var spaceArmed = false;
  function clearRepeatBlock() {
    repeatBlocked = false;
  }
  btn.addEventListener('pointerdown', clearRepeatBlock);
  btn.addEventListener('mousedown', clearRepeatBlock);
  btn.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      if (e.repeat) {
        repeatBlocked = true;
        e.preventDefault();
        Promise.resolve().then(clearRepeatBlock);
        return;
      }
      repeatBlocked = false;
      if (e.key === ' ' || e.key === 'Spacebar') {
        spaceArmed = true;
      }
    }
  });
  btn.addEventListener('keyup', function (e) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      if (e.key === ' ' || e.key === 'Spacebar') {
        if (!spaceArmed) {
          repeatBlocked = true;
          e.preventDefault();
          Promise.resolve().then(clearRepeatBlock);
          return;
        }
        spaceArmed = false;
      }
      repeatBlocked = false;
    }
  });
  btn.addEventListener('blur', function () {
    repeatBlocked = false;
    spaceArmed = false;
  });
  return function (e) {
    if (repeatBlocked && (!e || e.detail === 0)) {
      repeatBlocked = false;
      if (e) e.preventDefault();
      return true;
    }
    return false;
  };
}

function buildDisconnectConfirm(box, providerName) {
  var confirmBox = el('div', 'notice');
  var noticeId = 'disconnect-notice-' + String(box.id).replace(/[^a-zA-Z0-9_-]/g, '_');
  var confirmNotice = el(
    'p',
    '',
    (box.label || providerName) +
      ' 메일함을 솔리오에서 연결 해제할까요? 이 PC에 저장한 이 메일함의 문의, 견적, 인계 기록과 여기서 기억한 가격표가 지워집니다. 원본 메일은 메일 서비스에 남습니다.'
  );
  confirmNotice.id = noticeId;
  confirmBox.setAttribute('role', 'group');
  confirmBox.setAttribute('aria-labelledby', noticeId);
  confirmBox.appendChild(confirmNotice);
  var confirmActions = el('div', 'actions');
  var confirmYes = el('button', 'danger', '연결 해제 확인');
  confirmYes.type = 'button';
  confirmYes.dataset.confirmDisconnect = String(box.id);
  confirmYes.setAttribute('aria-describedby', noticeId);
  confirmYes.disabled = isLocked();
  var confirmNo = el('button', '', '취소');
  confirmNo.type = 'button';
  confirmNo.dataset.cancelDisconnect = String(box.id);
  confirmNo.disabled = Boolean(isLocked());
  var ignoreConfirmRepeatClick = guardExplicitActivation(confirmYes);
  confirmYes.addEventListener('click', function (e) {
    if (ignoreConfirmRepeatClick(e)) return;
    if (isLocked()) return;
    var targetId = box.id;
    confirmYes.disabled = true;
    confirmNo.disabled = true;
    runAction('disconnect', { id: targetId, confirm: true }, '메일함 연결을 해제했습니다. 원본 메일함은 그대로 있습니다.', false).then(function (ok) {
      if (ok) {
        state.confirmDisconnectBoxId = null;
        if (state.selectedBoxId === targetId) {
          state.selectedBoxId = null;
        }
      }
      renderBoxesList();
    });
  });
  var ignoreCancelRepeatClick = guardExplicitActivation(confirmNo);
  confirmNo.addEventListener('click', function (e) {
    if (ignoreCancelRepeatClick(e)) return;
    if (isLocked()) return;
    state.confirmDisconnectBoxId = null;
    renderBoxesList();
    var backBtn = findByData(refs.connDetail, 'data-fk', 'disconnect');
    if (backBtn && !backBtn.disabled) backBtn.focus();
  });
  confirmActions.appendChild(confirmYes);
  confirmActions.appendChild(confirmNo);
  confirmBox.appendChild(confirmActions);
  return confirmBox;
}

function renderBoxConnectHeaderAndButtons() {
  var cap = state.data.capabilities;
  clearNode(refs.boxConnectHeader);
  var k = el('p', 'd-k');
  k.appendChild(el('span', 'on', '메일함 연결'));
  if (isDemoMode()) k.appendChild(el('span', '', '예시 화면'));
  refs.boxConnectHeader.appendChild(k);
  refs.boxConnectHeader.appendChild(el('h2', 'd-h', '쓰는 메일을 고릅니다.'));
  var lead = isDemoMode()
    ? '실제 연결은 PC 솔리오의 견적 비서에서 합니다. 여기서는 연결 방법만 미리 봅니다.'
    : (!cap.connect
      ? '이 앱에는 아직 메일 연결 설정이 없습니다.'
      : '고른 메일함을 읽기만 합니다. 원본 메일은 바꾸거나 지우지 않습니다.');
  refs.boxConnectHeader.appendChild(el('p', 'd-lead', lead));
  if (cap.connectionNote && (isDemoMode() || state.connectForm.provider !== 'gmail' || cap.connectionNote !== '네이버는 IMAP 앱 비밀번호로 연결해요. Gmail과 Outlook은 솔리오 전용 앱 연결 설정이 필요해요.')) {
    refs.boxConnectHeader.appendChild(el('p', 'notice', cap.connectionNote));
  }

  var providers = cap.providers || PROVIDERS;
  if (providers.indexOf(state.connectForm.provider) === -1 && providers.length > 0) {
    state.connectForm.provider = providers[0];
  }
  // 처음 고른 서비스는 연결할 수 있는 첫 서비스로 둔다. 회원이 고른 뒤에는 바꾸지 않는다(0.5.8 Fable — 공개 빌드는 네이버만 준비돼 있다).
  if (!state.connectForm.chosen && !isDemoMode() && cap.readyProviders.length && cap.readyProviders.indexOf(state.connectForm.provider) === -1) {
    state.connectForm.provider = cap.readyProviders[0];
  }

  keepFocus(refs.boxConnectProviderRow, function () {
    clearNode(refs.boxConnectProviderRow);
    for (var i = 0; i < providers.length; i++) {
      (function (prov) {
        var isReady = Boolean(cap.connect && cap.readyProviders.indexOf(prov) !== -1);
        var label = (PROVIDER_LABELS[prov] || '메일 서비스') + (isDemoMode() || isReady ? '' : (prov === 'gmail' ? ' (연결 준비)' : ' (준비 중)'));
        var on = state.connectForm.provider === prov;
        var btn = el('button', on ? 'selected' : '', label);
        btn.type = 'button';
        btn.dataset.provider = prov;
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.setAttribute('data-fk', 'prov:' + prov);
        btn.addEventListener('click', function () {
          state.connectForm.chosen = true;
          if (state.connectForm.provider !== prov) {
            state.connectForm.provider = prov;
            state.connectForm.password = '';
            renderBoxConnectHeaderAndButtons();
            renderBoxConnectBody();
          }
          var focusedBtn = refs.boxConnectProviderRow.querySelector('button[data-provider="' + prov + '"]');
          if (focusedBtn) focusedBtn.focus();
        });
        refs.boxConnectProviderRow.appendChild(btn);
      })(providers[i]);
    }
  });
  syncInteractiveLocks();
}

function renderBoxConnectBody() {
  clearNode(refs.boxConnectBody);
  refs.naverPasswordInput = null;
  refs.connectSubmitBtn = null;
  state.renderedConnectKey = getConnectRenderKey();

  var prov = state.connectForm.provider;
  var cap = state.data.capabilities;
  var isReady = Boolean(cap.connect && cap.readyProviders.indexOf(prov) !== -1);
  var providerTitle = PROVIDER_LABELS[prov] || '메일 서비스';

  function submitRow(label, disabled) {
    var row = el('div', 'd-btns actions');
    var btn = el('button', 'go', label);
    btn.type = 'button';
    btn.disabled = Boolean(disabled);
    btn.setAttribute('data-primary', '');
    btn.setAttribute('data-fk', 'connect');
    row.appendChild(btn);
    refs.boxConnectBody.appendChild(row);
    refs.connectSubmitBtn = btn;
    return btn;
  }

  // 연결 안내 한 구역: 이 창의 다른 구역처럼 제목 줄 아래에 둔다
  function guideSec(title, body) {
    var sec = el('section', 'd-sec');
    sec.appendChild(secHead(title));
    sec.appendChild(body);
    refs.boxConnectBody.appendChild(sec);
    return sec;
  }

  if (isDemoMode()) {
    var demoGuides = {
      gmail: '아직 Gmail을 연결하지 않아 예시 문의가 보입니다. 새 PC라면 먼저 견적 비서 창을 닫고 ‘내 가게’에서 ‘가게 업무’를 연 뒤, ‘자료’의 ‘새 PC에서 Gmail 연결 준비’에서 ‘설정 파일 선택’을 하세요. 그다음 견적 비서에서 Gmail을 선택해 따로 동의하세요.',
      naver: '네이버 메일 환경설정에서 IMAP을 켜고, 앱 비밀번호는 네이버ID 보안설정의 2단계 인증 관리에서 발급하세요. PC의 솔리오에서 견적 비서를 열고 메일 연결에 주소와 앱 비밀번호를 넣으면 됩니다.',
      outlook: 'PC의 솔리오에서 견적 비서를 열고 메일 연결을 고르세요. 브라우저에서 Microsoft 계정에 로그인해 메일 읽기를 허용하면 연결됩니다.'
    };
    refs.boxConnectBody.appendChild(
      el('p', 'd-note', demoGuides[prov] || 'PC의 솔리오에서 견적 비서를 열고 메일 연결을 고르세요.')
    );
    return;
  }

  if (prov === 'naver') {
    if (!hasLiveApi || !isReady) {
      refs.boxConnectBody.appendChild(
        el(
          'p',
          'd-note',
          '네이버 메일은 메일 환경설정에서 IMAP 사용을 켜고, 네이버ID 보안설정의 2단계 인증 관리에서 발급한 앱 비밀번호로 연결합니다. 연결 준비가 확인되기 전에는 앱 비밀번호 입력칸이 열리지 않습니다.'
        )
      );
      submitRow('네이버 메일함 연결', true);
      syncInteractiveLocks();
      return;
    }

    refs.boxConnectBody.appendChild(el(
      'p',
      'd-note',
      '메일 환경설정에서 IMAP을 켠 뒤, 로그인 비밀번호가 아니라 네이버ID 보안설정의 2단계 인증 관리에서 발급한 앱 비밀번호를 넣어 주세요. 연결을 누르면 비밀번호 칸은 바로 비워집니다.'
    ));

    var grid = el('div', 'grid');

    var addrField = el('label', 'field');
    addrField.appendChild(el('span', '', '네이버 메일 주소'));
    var addrInput = el('input', '');
    addrInput.type = 'email';
    addrInput.name = 'address';
    addrInput.placeholder = 'example@naver.com'; // 공개허용: 주소 입력 형식을 보여 주는 예시 자리표시자.
    addrInput.autocomplete = 'off';
    addrInput.value = state.connectForm.address;
    addrInput.addEventListener('input', function () {
      state.connectForm.address = addrInput.value;
    });
    addrField.appendChild(addrInput);
    grid.appendChild(addrField);

    var pwField = el('label', 'field');
    pwField.appendChild(el('span', '', '네이버 앱 비밀번호'));
    var pwInput = el('input', '');
    pwInput.type = 'password';
    pwInput.name = 'password';
    pwInput.placeholder = '앱 비밀번호';
    pwInput.autocomplete = 'new-password';
    pwInput.value = state.connectForm.password;
    pwInput.addEventListener('input', function () {
      state.connectForm.password = pwInput.value;
    });
    pwField.appendChild(pwInput);
    grid.appendChild(pwField);

    refs.naverPasswordInput = pwInput;
    refs.boxConnectBody.appendChild(grid);

    var naverBtn = submitRow('네이버 메일함 연결', false);
    naverBtn.addEventListener('click', function () {
      var address = String(state.connectForm.address || '').trim();
      var password = String(state.connectForm.password || '');
      if (!address || !password) {
        setNotice('네이버 메일 주소와 앱 비밀번호를 모두 넣어 주세요.', true);
        return;
      }
      var payload = {
        provider: 'naver',
        address: address,
        password: password
      };
      state.connectForm.password = '';
      pwInput.value = '';
      runAction('connect', payload, '네이버 메일함을 연결했습니다.', false);
    });
  } else {
    if (!isReady && prov === 'gmail') {
      var steps = el('ol', 'd-steps');
      [
        '솔리오 데스크톱 앱에서 견적 비서 창을 닫고 ‘내 가게’에서 ‘가게 업무’를 연 뒤 ‘자료’를 누릅니다.',
        '‘새 PC에서 Gmail 연결 준비’에서 ‘설정 파일 선택’을 눌러 PC 소유자가 Google에서 직접 발급받은 데스크톱 앱용 설정 파일이나 기존 솔리오 메일 설정 파일 중 하나를 고릅니다.',
        '설정 파일을 저장해도 메일은 열리지 않습니다. 다시 견적 비서에서 ‘메일 연결’을 눌러 Gmail을 고르고 별도로 동의합니다.'
      ].forEach(function (text, i) {
        var item = el('li');
        var copy = el('span');
        text.split(/(‘[^’]+’)/).filter(Boolean).forEach(function (part) {
          copy.appendChild(part.charAt(0) === '‘' ? el('b', '', part) : document.createTextNode(part));
        });
        item.appendChild(el('small', 'n', '0' + (i + 1)));
        item.appendChild(copy);
        steps.appendChild(item);
      });
      guideSec('새 PC 연결 준비 순서', steps).appendChild(
        el('p', 'd-note', '파일이 없으면 설정 담당자에게 도움을 요청하세요. 비밀번호와 설정 파일은 보내지 마세요.')
      );
    } else if (!isReady) {
      var vendor = prov === 'outlook' ? 'Microsoft' : providerTitle;
      refs.boxConnectBody.appendChild(
        el(
          'p',
          'd-note',
          providerTitle + ' 연결은 ' + vendor + ' 앱 등록이 끝나야 쓸 수 있습니다. 등록이 끝나면 브라우저 로그인으로 읽기 전용 연결을 합니다.'
        )
      );
    } else {
      refs.boxConnectBody.appendChild(
        el('p', 'd-note', providerTitle + ' 계정은 브라우저 로그인 창에서 인증해 연결합니다.')
      );
    }
    if (prov === 'gmail') {
      var scope = el('dl', 'd-scope');
      [
        ['동의 직후', '자동 확인이 꺼져도 선택한 계정에서 보관한 메일과 스팸함, 휴지통을 포함해 기존 대화 본문까지 읽기 시작합니다.'],
        ['5분마다 확인은 선택', '지원 업종(케이크 공방, 꽃집, 사진관, 주문제작)일 때 자동 확인을 따로 켜면 솔리오 앱이 실행되는 동안 연결된 메일함 전체를 확인합니다.'],
        ['읽기 전용', '견적 비서는 메일을 보내거나 수정하거나 삭제하지 않습니다.']
      ].forEach(function (row) {
        var line = el('div');
        line.appendChild(el('dt', '', row[0]));
        line.appendChild(el('dd', '', row[1]));
        scope.appendChild(line);
      });
      guideSec('읽는 메일함과 확인 범위', scope).appendChild(
        el('p', 'notice', '주문 전용 Gmail 연결을 권장합니다. Google 심사를 아직 제출하지 않아 미인증 앱 안내나 조직 차단이 뜨면 연결을 멈춰 주세요.')
      );
    }
    var oauthBtn = submitRow('브라우저에서 ' + providerTitle + ' 연결', !isReady);
    oauthBtn.addEventListener('click', function () {
      if (!state.data.capabilities.connect || state.data.capabilities.readyProviders.indexOf(prov) === -1) return;
      runAction('connect', { provider: prov }, providerTitle + ' 메일함을 연결했습니다.', false);
    });
  }

  syncInteractiveLocks();
}
