// The mockup's switcher between proposals: #a, #b, #c in the address. ?shot hides the switcher for screenshots.
(() => {
  const vs = [...document.querySelectorAll('.variant')];
  const pick = document.createElement('nav'); pick.className = 'picker'; pick.setAttribute('aria-label', 'הצעות');
  pick.innerHTML = '<b>הצעה</b>' + vs.map(v => `<a href="#${v.id}">${v.dataset.name}</a>`).join('') + '<a href="index.html">כל המסכים</a>';
  document.body.append(pick);
  const show = () => {
    const id = (location.hash.slice(1) || vs[0].id);
    vs.forEach(v => v.classList.toggle('on', v.id === id));
    pick.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + id));
    window.scrollTo(0, 0);
  };
  addEventListener('hashchange', show); show();
  if (/[?&]shot/.test(location.search)) document.body.classList.add('shot');
})();
