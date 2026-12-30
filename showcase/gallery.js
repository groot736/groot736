const buttons = document.querySelectorAll('.filters button');
const projects = [...document.querySelectorAll('article')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function reveal(cards) {
  if (reduced.matches || !window.Motion) return;
  const { animate, stagger } = window.Motion;
  animate(cards, {opacity: [0.4,1], y: [12,0]}, {duration: 0.35, delay:stagger(0.045)});
}
buttons.forEach(button => {
  button.onclick = () => {
    const category = button.textContent;
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    projects.forEach(card => card.hidden = category !== 'All' && category !== card.dataset.kind);
    const visible = projects.filter(card => !card.hidden);
    document.querySelector('output').textContent = visible.length + (visible.length === 1 ? ' project':' projects');
    reveal(visible);
  };
});
reveal(projects);
