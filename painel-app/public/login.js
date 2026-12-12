const f = document.getElementById('f'), erro = document.getElementById('erro');
f.addEventListener('submit', async (e) => {
  e.preventDefault(); erro.textContent = '';
  const b = f.querySelector('button'); b.disabled = true;
  try {
    const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(f))) });
    if (r.ok) { location.replace('/'); return; }
    erro.textContent = (await r.json()).erro || 'Não foi possível entrar.';
  } catch { erro.textContent = 'Sem conexão. Tente de novo.'; }
  b.disabled = false;
});
