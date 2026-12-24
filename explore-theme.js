/* Visual theme only. Automatic Taipei day/night remains the default. */
(() => {
  const clock = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Taipei',hour:'2-digit',hourCycle:'h23'});
  let mode = 'auto';
  try {const stored=sessionStorage.getItem('explore-forest-mode');if(['auto','day','night'].includes(stored))mode=stored;} catch {}
  const refresh=()=>{
    const hour=Number(clock.format(new Date()));
    document.documentElement.dataset.forestTheme=mode==='auto'?(hour>=6&&hour<18?'day':'night'):mode;
  };
  refresh();
  setInterval(refresh,60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  document.addEventListener('DOMContentLoaded',()=>{
    const select=document.getElementById('forestMode');
    if(!select)return;
    select.value=mode;
    select.addEventListener('change',()=>{
      if(!['auto','day','night'].includes(select.value))return;
      mode=select.value;
      try {sessionStorage.setItem('explore-forest-mode',mode)} catch {}
      refresh();
    });
  });
})();
