/* Keep fixed UI outside the keyboard, reserve its measured space, and keep the active caret visible while typing. */
(function () {
  'use strict';
  const root = document.documentElement;
  const FIELD_SELECTOR = 'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="button"]):not([type="submit"]),textarea,[contenteditable="true"]';
  let frame = 0, caretFrame = 0, header = null, nav = null;
  let baselineHeight = 0, lastIsLandscape = null, mirror = null;
  const timers = [];
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;

  function schedule() {
    if (!frame) frame = requestAnimationFrame(measure);
  }

  function scheduleCaret(withFollowUps = false) {
    if (!caretFrame) caretFrame = requestAnimationFrame(keepCaretVisible);
    if (withFollowUps && typeof setTimeout === 'function') {
      while (timers.length) clearTimeout(timers.pop());
      timers.push(setTimeout(() => requestAnimationFrame(keepCaretVisible), 120));
      timers.push(setTimeout(() => requestAnimationFrame(keepCaretVisible), 320));
    }
  }

  function isTypingElement(el) {
    return !!(el && typeof el.matches === 'function' && el.matches(FIELD_SELECTOR));
  }

  function measure() {
    frame = 0;
    const nextHeader = document.querySelector('.glass-header'), nextNav = document.querySelector('.glass-nav');
    if (nextHeader !== header || nextNav !== nav) {
      observer?.disconnect();
      header = nextHeader;
      nav = nextNav;
      if (header) observer?.observe(header);
      if (nav) observer?.observe(nav);
    }
    let headerBottom = 0;
    if (header) {
      const bounds = header.getBoundingClientRect();
      headerBottom = bounds.bottom;
      root.style.setProperty('--header-height', bounds.height + 'px');
      root.style.setProperty('--header-bottom', bounds.bottom + 'px');
    }
    const content = document.querySelector('#screen-container');
    const clipTop = header && content ? Math.max(0, headerBottom - content.getBoundingClientRect().top) : 0;
    root.style.setProperty('--screen-clip-top', clipTop + 'px');
    root.classList.toggle('content-under-header', clipTop > 0);
    if (nav) root.style.setProperty('--nav-height', nav.getBoundingClientRect().height + 'px');

    const viewport = window.visualViewport;
    const winHeight = window.innerHeight || innerHeight;
    const height = viewport?.height || winHeight;
    const vTop = viewport?.offsetTop || 0;
    root.style.setProperty('--visual-height', height + 'px');
    root.style.setProperty('--visual-top', vTop + 'px');

    const active = document.activeElement;
    const typing = isTypingElement(active);
    const isLandscape = innerWidth > winHeight;
    if (lastIsLandscape !== isLandscape) {
      lastIsLandscape = isLandscape;
      baselineHeight = Math.max(winHeight, height);
    } else if (!typing && Math.abs((viewport?.scale || 1) - 1) < 0.05) {
      baselineHeight = Math.max(baselineHeight, winHeight, height);
    } else if (!baselineHeight) {
      baselineHeight = Math.max(winHeight, height);
    }

    const shrunkFromWindow = winHeight - height > 110;
    const shrunkFromBaseline = baselineHeight - height > 110;
    const kbOpen = innerWidth <= 900 && typing && Math.abs((viewport?.scale || 1) - 1) < 0.05 && (shrunkFromWindow || shrunkFromBaseline);
    const kbOffset = kbOpen ? Math.max(0, winHeight - (vTop + height)) : 0;
    root.style.setProperty('--keyboard-offset', kbOffset + 'px');
    root.classList.toggle('keyboard-open', kbOpen);

    const modal = document.getElementById('confirm-overlay'), arena = document.getElementById('fullscreen-focus-arena');
    root.classList.toggle('dialog-open', !!((modal && !modal.classList.contains('hidden')) || (arena && !arena.classList.contains('hidden'))));

    if (kbOpen) scheduleCaret(false);
  }

  function findScrollParent(node) {
    let cur = node?.parentElement;
    while (cur && cur !== document.body && cur !== root) {
      if (typeof getComputedStyle === 'function') {
        const style = getComputedStyle(cur);
        if (/(auto|scroll)/.test(style.overflowY) && cur.scrollHeight > cur.clientHeight + 2) return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function measureTextareaCaret(textarea) {
    if (typeof getComputedStyle !== 'function' || !document.createElement) return null;
    if (!mirror) {
      mirror = document.createElement('div');
      mirror.setAttribute('aria-hidden', 'true');
      mirror.style.cssText = 'position:fixed;top:-9999px;left:-9999px;visibility:hidden;pointer-events:none;white-space:pre-wrap;overflow-wrap:break-word;word-wrap:break-word;';
    }
    if (!mirror.isConnected && document.body?.appendChild) document.body.appendChild(mirror);
    const cs = getComputedStyle(textarea);
    for (const prop of ['boxSizing','width','fontFamily','fontSize','fontWeight','fontStyle','letterSpacing','lineHeight','textTransform','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth']) {
      mirror.style[prop] = cs[prop];
    }
    const pos = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : (textarea.value || '').length;
    mirror.textContent = (textarea.value || '').slice(0, pos);
    const span = document.createElement('span');
    span.textContent = '\u200b';
    mirror.appendChild(span);
    const lineHeight = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 16) * 1.5;
    return { top: span.offsetTop, height: lineHeight };
  }

  function keepCaretVisible() {
    caretFrame = 0;
    const active = document.activeElement;
    if (!isTypingElement(active) || typeof active.getBoundingClientRect !== 'function') return;

    const viewport = window.visualViewport;
    const winHeight = window.innerHeight || innerHeight;
    const vHeight = viewport?.height || winHeight;
    const vTop = viewport?.offsetTop || 0;
    if (innerWidth > 900) return;

    let safeTop = vTop + 14;
    if (header && typeof header.getBoundingClientRect === 'function' && !active.closest?.('.confirm-overlay,.pdf-reader,.auth-screen')) {
      const hb = header.getBoundingClientRect();
      if (hb.height > 0 && hb.bottom > 0 && hb.bottom < vHeight * 0.45) {
        safeTop = Math.max(safeTop, hb.bottom + 12);
      }
    }
    const safeBottom = vTop + vHeight - 20;
    if (safeBottom <= safeTop + 36) return;

    let caretTop, caretBottom;
    const tag = (active.tagName || '').toUpperCase();

    if (tag === 'TEXTAREA') {
      const m = measureTextareaCaret(active);
      if (m && active.scrollHeight > active.clientHeight + 2) {
        const minVisible = active.scrollTop + 8;
        const maxVisible = active.scrollTop + active.clientHeight - m.height - 14;
        if (m.top > maxVisible) active.scrollTop = m.top - active.clientHeight + m.height + 18;
        else if (m.top < minVisible) active.scrollTop = Math.max(0, m.top - 12);
      }
      const box = active.getBoundingClientRect();
      if (m) {
        caretTop = box.top + (m.top - active.scrollTop);
        caretBottom = caretTop + m.height + 10;
      } else {
        caretTop = box.top;
        caretBottom = box.bottom;
      }
    } else if (active.isContentEditable || active.getAttribute?.('contenteditable') === 'true') {
      let rect = null;
      const sel = typeof window.getSelection === 'function' ? window.getSelection() : null;
      if (sel && sel.rangeCount) {
        const range = sel.getRangeAt(0);
        if (active.contains?.(range.startContainer)) {
          const rects = range.getClientRects?.();
          if (rects && rects.length) rect = rects[rects.length - 1];
          else rect = range.getBoundingClientRect?.();
          if ((!rect || (rect.top === 0 && rect.bottom === 0)) && range.startContainer) {
            const el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
            if (el && el !== active && typeof el.getBoundingClientRect === 'function') rect = el.getBoundingClientRect();
          }
        }
      }
      if (rect && active.scrollHeight > active.clientHeight + 2) {
        const box = active.getBoundingClientRect();
        if (rect.bottom > box.bottom - 16) {
          active.scrollTop += rect.bottom - (box.bottom - 20);
          rect = sel?.rangeCount ? sel.getRangeAt(0).getBoundingClientRect?.() : rect;
        } else if (rect.top < box.top + 10) {
          active.scrollTop -= (box.top + 14) - rect.top;
          rect = sel?.rangeCount ? sel.getRangeAt(0).getBoundingClientRect?.() : rect;
        }
      }
      const fallback = active.getBoundingClientRect();
      if (rect && (rect.height > 0 || rect.top > 0)) {
        caretTop = rect.top;
        caretBottom = Math.max(rect.bottom, rect.top + 24) + 8;
      } else {
        caretTop = fallback.top;
        caretBottom = Math.min(fallback.bottom, fallback.top + 48);
      }
    } else {
      const box = active.getBoundingClientRect();
      caretTop = box.top;
      caretBottom = box.bottom + 6;
    }

    let delta = 0;
    if (caretBottom > safeBottom) delta = caretBottom - safeBottom + 12;
    else if (caretTop < safeTop) delta = caretTop - safeTop - 12;

    if (Math.abs(delta) > 2) {
      const scroller = findScrollParent(active);
      if (scroller) {
        scroller.scrollTop += delta;
      } else if (typeof window.scrollBy === 'function') {
        window.scrollBy(0, delta);
      }
    }
  }

  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('scroll', schedule, { passive: true });
  window.visualViewport?.addEventListener('resize', () => { schedule(); scheduleCaret(false); }, { passive: true });
  window.visualViewport?.addEventListener('scroll', schedule, { passive: true });
  document.addEventListener('focusin', event => { schedule(); if (isTypingElement(event?.target || document.activeElement)) scheduleCaret(true); });
  document.addEventListener('focusout', schedule);
  document.addEventListener('input', () => { if (isTypingElement(document.activeElement)) scheduleCaret(false); });
  document.addEventListener('keyup', () => { if (isTypingElement(document.activeElement)) scheduleCaret(false); });
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  window.EmmaResponsive = { refresh: schedule, keepCaretVisible: () => scheduleCaret(false) };
  schedule();
})();
