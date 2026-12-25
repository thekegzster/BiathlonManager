// The quick look at an athlete on My Team: opens beside the "i" while the mouse is on it.
(function () {
  let button = null;
  const box = () => document.getElementById('mt_peek');

  function place() {
    const peek = box(), card = peek && peek.querySelector('.peek__card');
    if (!peek) return;
    const ready = button && button.isConnected && card && card.dataset.name === button.dataset.name;
    peek.classList.toggle('is-on', !!ready);
    if (!ready) return;
    const at = button.getBoundingClientRect(), w = peek.offsetWidth, h = peek.offsetHeight;
    const right = at.right + 10;
    peek.style.left = (right + w > innerWidth - 8 ? Math.max(8, at.left - 10 - w) : right) + 'px';
    peek.style.top  = Math.max(8, Math.min(at.top - 24, innerHeight - h - 8)) + 'px';
  }
  function open(e) {
    const over = e.target.closest && e.target.closest('.peek-btn');
    if (!over || over === button) return;
    button = over;
    Shiny.setInputValue('mt_peek_name', over.dataset.name);
    place();
  }
  function close() { if (button) { button = null; place(); } }

  document.addEventListener('mouseover', open);
  document.addEventListener('focusin', open);
  document.addEventListener('mouseout', e => { if (button && !button.contains(e.relatedTarget)) close(); });
  document.addEventListener('focusout', close);
  document.addEventListener('dragstart', close);
  document.addEventListener('scroll', close, true);
  $(document).on('shiny:value', e => { if (e.name === 'mt_peek') setTimeout(place); });
})();
