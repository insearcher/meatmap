// Only claim a vertical drag. A reader scrolling through an article should
// reach the top before a new downward gesture can dismiss it.
export function watchSheetDrag(sheet, article, expanded, change) {
  let drag;
  function reset() {
    drag = null;
    sheet.removeAttribute('data-moving');
    sheet.style.removeProperty('--pull');
  }
  function start(event) {
    reset();
    if (event.touches.length !== 1) return;
    if (expanded && article.scrollTop > 0 && !event.target.closest('.sheetBar')) return;
    const { clientX, clientY } = event.touches[0];
    drag = { x: clientX, y: clientY, dy: 0, time: event.timeStamp };
  }
  function move(event) {
    if (!drag) return;
    if (event.touches.length !== 1 || !event.cancelable) return reset();
    const { clientX, clientY } = event.touches[0];
    const dx = clientX - drag.x, dy = clientY - drag.y;
    if (!drag.active) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
      if (Math.abs(dx) >= Math.abs(dy) || (expanded && dy < 0)) return reset();
      drag.active = true;
      sheet.setAttribute('data-moving', '');
    }
    event.preventDefault();
    drag.dy = dy;
    sheet.style.setProperty('--pull', dy + 'px');
  }
  function finish(event) {
    if (!drag?.active) return reset();
    if (event.cancelable) event.preventDefault();
    const { dy, time } = drag;
    reset();
    const distance = Math.abs(dy);
    const flick = distance >= 20 && distance >= (event.timeStamp - time) * 0.45;
    if (distance < 48 && !flick) return;
    if (dy > 0) change('closed');
    else if (!expanded) change('full');
  }
  sheet.addEventListener('touchstart', start, { passive: true });
  sheet.addEventListener('touchmove', move, { passive: false });
  sheet.addEventListener('touchend', finish, { passive: false });
  sheet.addEventListener('touchcancel', reset);
  return () => {
    reset();
    sheet.removeEventListener('touchstart', start);
    sheet.removeEventListener('touchmove', move);
    sheet.removeEventListener('touchend', finish);
    sheet.removeEventListener('touchcancel', reset);
  };
}
