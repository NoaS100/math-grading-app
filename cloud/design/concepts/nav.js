// The switcher between the concepts (not part of any design). ?shot hides it for screenshots.
(() => {
  const all = [['queue', 'תור'], ['groups', 'קבוצות'], ['grid', 'מפה'], ['pencil', 'עיפרון'], ['report', 'דוח'], ['combo', '2+4'], ['byq', 'לפי שאלה'], ['byq2', 'לפי שאלה 2'], ['bystudent', 'לפי תלמיד'], ['rules', 'איך אני בודקת'], ['home', 'המבחנים שלי'], ['setup2', 'בניית מבחן'], ['upload', 'העלאה'], ['grades', 'ציונים'], ['usage', 'כמה עבד'], ['exam2', 'עמוד המבחן'], ['students', 'התלמידים'], ['reading', 'בכתב ברור'], ['new4', 'הגדרות וקבוצות']];
  const here = location.pathname.split('/').pop().replace('.html', '');
  const n = document.createElement('nav'); n.className = 'picker';
  n.innerHTML = all.map(([f, t]) => `<a href="${f}.html"${f === here ? ' class="on"' : ''}>${t}</a>`).join('') + '<a href="index.html">כולם</a>';
  document.body.append(n);
  if (/[?&]shot/.test(location.search)) document.body.classList.add('shot');
})();
