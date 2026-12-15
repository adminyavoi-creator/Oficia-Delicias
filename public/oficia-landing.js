// Keep existing OAuth recovery links and notification links valid at the original origin.
const query = new URLSearchParams(location.search);
const fragment = new URLSearchParams(location.hash.slice(1));
if (['mp_link','mp_return','code','token_hash','error','error_description','oficia_screen','oficia_bookingId','oficia_spaceId','remodelacion','payment_id','collection_id','preference_id'].some(key => query.has(key)) || ['access_token','refresh_token','error','type'].some(key => fragment.has(key))) {
  location.replace('/app/' + location.search + location.hash);
}
if ('serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js', {scope:'/'}).catch(() => {}); }, {once:true});
const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab) {
  for (const item of tabs) {
    const selected = item === tab;
    item.setAttribute('aria-selected', String(selected));
    item.tabIndex = selected ? 0 : -1;
    document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
  }
}
for (const [index, tab] of tabs.entries()) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    const next = event.key === 'ArrowRight' ? (index+1)%tabs.length : event.key === 'ArrowLeft' ? (index+tabs.length-1)%tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : -1;
    if (next >= 0) { event.preventDefault();selectTab(tabs[next]);tabs[next].focus(); }
  });
}
const dialog = document.getElementById('intro-video');
const video = dialog.querySelector('video');
for (const trigger of document.querySelectorAll('[data-play-video]')) {
  trigger.addEventListener('click', () => {
    dialog.showModal();video.currentTime=0;
    video.play().catch(() => { /* Native controls remain available if playback is blocked. */ });
  });
}
document.getElementById('close-video').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => video.pause());
for (const link of document.querySelectorAll('.mobile-nav a')) link.addEventListener('click', () => { document.querySelector('.mobile-nav').open=false; });
