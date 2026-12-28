// התראות בלבד. אין כאן שמירה של דפים, כדי שעדכונים לאפליקציה יגיעו מיד
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',v=>v.waitUntil(self.clients.claim()));
self.addEventListener('push',v=>{
  let m={};try{m=v.data.json()}catch{}
  const d=m.data||{},n=m.notification||{};
  v.waitUntil(self.registration.showNotification(d.title||n.title||'אזרחות עם אסף',{body:d.body||n.body||'',icon:'icon/icon-192.png',badge:'icon/badge.png',dir:'rtl',lang:'he',tag:d.tag||undefined,data:{go:/^#[\w-]*$/.test(d.url||'')?d.url:'#inbox'}}));
});
self.addEventListener('notificationclick',v=>{
  v.notification.close();const go=v.notification.data?.go||'#inbox';
  v.waitUntil((async()=>{
    const l=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>c.url.startsWith(self.registration.scope)&&!c.url.includes('#admin'));
    if(l[0]){l[0].postMessage({go});return l[0].focus()}
    return self.clients.openWindow(self.registration.scope+go);
  })());
});
