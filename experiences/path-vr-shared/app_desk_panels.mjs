// The paper card, the order list on the monitor and the progress chips of the six desks that handle orders.
import { make } from './workplace_app.mjs?v=1';

/**
 * listName: id prefix and prop of the monitor list ('pos', 'emr', 'erp'); listTitle(caseId): its heading.
 * paper: name of the paper step ('card', 'chart', 'docs'); confirmText: its button when the data has none.
 * mono, alert: row names of the paper set in the number face or in the warning colour.
 */
export function deskPanels({ listName, listTitle, paper, confirmText, mono = [], alert = [] }) {
  const paperOpen = `${paper}Open`;
  const listOpen = `${listName}Open`;
  const confirmMethod = `confirm${paper[0].toUpperCase()}${paper.slice(1)}`;

  return (app) => {
    const { $, state, sfx, pilot, render, act, T } = app;
    const { view } = app.job;

    function renderProgress(snap) {
      const box = $('progress-chips');
      const chips = view.progressChips(snap);
      box.classList.toggle('hidden', !chips);
      const sr = $('progress-chips-text');
      if (!chips) {
        if (sr.textContent) sr.textContent = '';
        return;
      }
      const label = T(chips.label);
      if (sr.textContent !== label) sr.textContent = label;
      box.querySelectorAll('.chip').forEach((el, i) => {
        el.classList.toggle('is-done', chips.chips[i].done);
        el.classList.toggle('is-now', chips.chips[i].now);
      });
    }

    function renderPaper(snap) {
      const card = $('doc-card');
      const wasHidden = card.classList.contains('hidden');
      card.classList.toggle('hidden', !snap[paperOpen]);
      if (app.job.focusPanels && snap[paperOpen] && wasHidden) $(`btn-${paper}-ok`)?.focus();
      if (!snap[paperOpen] || card.dataset.case === snap.caseId) return;
      card.dataset.case = snap.caseId;
      const doc = snap.docCard;
      $('doc-tag').textContent = doc.tag;
      $('doc-title').textContent = T(doc.title);
      $(`btn-${paper}-ok`).textContent = T(doc.confirm || confirmText);
      const rows = $('doc-rows');
      rows.textContent = '';
      for (const [k, v] of doc.rows) {
        const row = document.createElement('div');
        const dd = make('dd', alert.includes(k) ? 'alert' : mono.includes(k) ? 'mono' : '', v);
        row.append(make('dt', '', k), dd);
        rows.append(row);
      }
    }

    // Buttons are made once per case and then only updated, so keyboard focus survives a wrong pick.
    function renderList(snap) {
      const box = $(`${listName}-orders`);
      const perks = $(`${listName}-perks`);
      if (box.dataset.case !== snap.caseId) {
        box.replaceChildren();
        perks.replaceChildren();
        box.dataset.case = snap.caseId;
        const title = T(listTitle(snap.caseId));
        $(`${listName}-title`).textContent = title;
        $(`${listName}-panel`).setAttribute('aria-label', title);
      }
      for (const o of snap.orders) {
        let b = box.querySelector(`[data-order="${o.no}"]`);
        if (!b) {
          b = document.createElement('button');
          b.type = 'button';
          b.dataset.order = o.no;
          const st = make('span', 'order-state');
          st.append(make('span', 'order-status'), make('span', 'order-note'));
          b.append(make('span', 'order-no'), st);
          b.addEventListener('click', () => pickOrder(o.no));
          box.append(b);
        }
        b.className = `order-btn${o.selectable ? '' : ' is-locked'}${snap.orderHint?.no === o.no && !snap.orderHint?.perk ? ' is-wrong' : ''}`;
        b.querySelector('.order-no').textContent = o.no;
        b.querySelector('.order-status').textContent = T(o.status);
        b.querySelector('.order-note').textContent = T(o.note);
        b.setAttribute('aria-label', app.ui.lang === 'ko' ? view.orderLabel(o) : app.orderLabel(o));
        if (snap.orderHint?.no === o.no) b.setAttribute('aria-describedby', `${listName}-hint`);
        else b.removeAttribute('aria-describedby');
      }
      // The third case has two requests: both chips must be on before its order can be confirmed.
      renderPerks(perks, snap, app, togglePerk);
      $(`${listName}-hint`).textContent = T(snap.orderHint?.text || '');
    }

    function pickOrder(no) {
      const res = state.selectOrder(no);
      if (res.ok) sfx.playTap();
      else if (res.hint) sfx.playWarn();
      render(res.snapshot);
    }

    const togglePerk = (id) => act(state.togglePerk(id));
    const confirmPaper = () => { act(state[confirmMethod]()); };

    return {
      listPanelId: `${listName}-panel`,
      listProp: listName,
      confirmButtonId: `btn-${paper}-ok`,
      paperNames: [paper],
      paperSound: 'playPaper',
      cardClass: 'case',
      doneBoxId: 'done-case',
      markCards: true,
      caseId: (snap) => snap.caseId,
      isOpen: (snap) => snap[paperOpen] || snap[listOpen],
      isListOpen: (snap) => snap[listOpen],
      toastFor: (prev, snap) => view.caseToast(prev, snap, pilot),
      renderProgress,
      renderPaper,
      renderList,
      confirmPaper,
      forget() {
        $('doc-card').dataset.case = '';
        $(`${listName}-orders`).dataset.case = '';
      },
      handleXrAction(id) {
        if (id === `${paper}-ok`) confirmPaper();
        else if (id.startsWith('order-')) pickOrder(id.slice(6));
        else if (id.startsWith('perk-')) togglePerk(id.slice(5));
        else return false;
        return true;
      },
      handle: { [confirmMethod]: confirmPaper, selectOrder: pickOrder, togglePerk: (id) => togglePerk(id).ok }
    };
  };
}

/** Request chips under the list; made once and then only updated. */
export function renderPerks(box, snap, { T }, togglePerk) {
  box.classList.toggle('hidden', !snap.perkOptions.length);
  for (const p of snap.perkOptions) {
    let c = box.querySelector(`[data-perk="${p.id}"]`);
    if (!c) {
      c = make('button', 'perk-chip');
      c.type = 'button';
      c.dataset.perk = p.id;
      c.addEventListener('click', () => togglePerk(p.id));
      box.append(c);
    }
    c.textContent = T(p.label);
    c.setAttribute('aria-pressed', p.on ? 'true' : 'false');
  }
}
