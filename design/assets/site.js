(function(){var C=window.CO,cur='pk';
function $(s,c){return(c||document).querySelector(s)}function $$(s,c){return[].slice.call((c||document).querySelectorAll(s))}
var auto=1;try{var v=localStorage.getItem('lv_cur');if(v==='pk'||v==='usd'){cur=v;auto=0}}catch(e){}
var tz='',lang='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){}try{lang=(navigator.languages&&navigator.languages[0])||navigator.language||''}catch(e){}
if(auto)cur=(tz==='Asia/Karachi'||/-PK$/i.test(lang))?'pk':'usd';
try{var th=localStorage.getItem('lv_theme');if(th==='light'||th==='dark')document.documentElement.setAttribute('data-theme',th)}catch(e){}
function fmt(o){return cur==='pk'?'Rs '+o.pkr.toLocaleString('en-US'):'$'+o.usd.toLocaleString('en-US')}
function esc(t){return String(t).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
$$('[data-theme-btn]').forEach(function(b){b.addEventListener('click',function(){var n=document.documentElement.getAttribute('data-theme')==='light'?'dark':'light';document.documentElement.setAttribute('data-theme',n);try{n===(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark')?localStorage.removeItem('lv_theme'):localStorage.setItem('lv_theme',n)}catch(e){}})});
$$('[data-email]').forEach(function(a){a.textContent=C.contact.email;a.href='mailto:'+C.contact.email});$$('[data-wa]').forEach(function(e){e.innerHTML='<a href="https://wa.me/923176226556">'+esc(C.contact.whatsapp)+'</a>'});
$$('[data-year]').forEach(function(e){e.textContent=new Date().getFullYear()});
$$('[data-studio-links]').forEach(function(ul){ul.innerHTML='<li><a href="'+C.motherUrl+'">Layervia Studio (group)</a></li>'+C.studios.map(function(s){return'<li><a href="'+s.url+'"><i class="stud-i" style="background:'+s.color+'"></i>'+esc(s.name)+'</a></li>'}).join('')});
var b=$('[data-menu]'),n=$('[data-nav]');if(b)b.addEventListener('click',function(){var o=n.classList.toggle('open');b.setAttribute('aria-expanded',o)});
function plan(p){return'<div class="plan"><h3>'+esc(p.name)+'</h3><p style="color:var(--mu);margin:0">'+esc(p.pitch)+'</p><div class="price">'+fmt(p)+' <small>'+(cur==='pk'?'PKR':'USD')+(p.per?' '+esc(p.per):' &middot; from')+'</small></div>'+(p.delivery?'<small style="color:var(--mu)">Delivery: '+esc(p.delivery)+'</small>':'')+'<ul>'+p.features.map(function(f){return'<li>'+esc(f)+'</li>'}).join('')+'</ul><a class="btn ghost" href="contact">Ask about this</a></div>'}
function render(){
 $$('[data-plans]').forEach(function(box){box.innerHTML=C.tiers.map(function(t){return'<div class="tier">'+esc(t.name)+'</div><div class="plans">'+t.items.map(plan).join('')+'</div>'}).join('')+(C.plans.length?'<div class="tier">Monthly care and support plans</div><div class="plans">'+C.plans.map(plan).join('')+'</div>':'')});
 $$('[data-bundles]').forEach(function(box){box.innerHTML='<div class="plans">'+C.bundles.map(function(x){return'<div class="plan"><h3>'+esc(x.name)+'</h3><p style="color:var(--mu);margin:0">'+esc(x.pitch)+'</p><div class="price">'+fmt(x)+'</div><ul>'+x.inc.map(function(f){return'<li>'+esc(f)+'</li>'}).join('')+'</ul></div>'}).join('')+'</div>'});
 $$('[data-addons]').forEach(function(box){box.innerHTML='<table class="t"><thead><tr><th>Add-on</th><th>'+(cur==='pk'?'PKR':'USD (approx.)')+'</th></tr></thead><tbody>'+C.addons.map(function(a){return'<tr><td>'+esc(a.name)+'<small>'+esc(a.note)+'</small></td><td>'+fmt(a)+'</td></tr>'}).join('')+'</tbody></table>'});
 $$('[data-from]').forEach(function(box){box.innerHTML='<table class="t"><thead><tr><th>Studio</th><th>Starting from ('+(cur==='pk'?'PKR':'USD')+')</th></tr></thead><tbody>'+C.from.map(function(a){return'<tr><td>'+esc(a.name)+'<small>'+esc(a.pack)+'</small></td><td>'+fmt(a)+'</td></tr>'}).join('')+'</tbody></table>'});
 $$('[data-pay]').forEach(function(box){box.innerHTML='<table class="t"><thead><tr><th>Project size</th><th>Payment plan</th></tr></thead><tbody>'+C.pay[cur==='pk'?'pk':'intl'].map(function(a){return'<tr><td>'+esc(a[0])+'</td><td style="white-space:normal;font-weight:400">'+esc(a[1])+'</td></tr>'}).join('')+'</tbody></table>'});
 $$('[data-toggle] button').forEach(function(x){x.setAttribute('aria-pressed',String(x.getAttribute('data-cur')===cur))})}
$$('[data-toggle] button').forEach(function(x){x.addEventListener('click',function(){cur=x.getAttribute('data-cur');try{localStorage.setItem('lv_cur',cur)}catch(e){}render()})});
render();
if(auto&&window.fetch){try{fetch('https://api.country.is/',{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){var c=d&&d.country==='PK'?'pk':'usd';if(c!==cur){cur=c;render()}}).catch(function(){})}catch(e){}}
})();
(function(){window.CO.studios.forEach(function(s){var e=document.getElementById(s.id);if(e){var l=document.createElement('a');l.href=s.url;l.textContent='Visit '+s.name;l.className='btn ghost';(e.querySelector('.wrap')||e).appendChild(l);l.style.marginTop='22px'}})})();

/* ===== Layervia FX ===== */
(function(){var d=document,root=d.documentElement,calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
function el(t,c,p){var e=d.createElement(t);e.className=c;(p||d.body).appendChild(e);return e}
var bar=el('div','lv-bar'),load=el('div','lv-load');load.addEventListener('animationend',function(){load.remove()});
var top=el('button','lv-top');top.type='button';top.textContent='\u2191';top.setAttribute('aria-label','Back to top');
top.addEventListener('click',function(){scrollTo({top:0,behavior:calm?'auto':'smooth'})});
var head=d.querySelector('header.site');
/* progress bar uses the site's own accent colour (set in CSS) */
var tick=false;
function paint(){tick=false;var max=root.scrollHeight-innerHeight,p=max>0?Math.min(1,Math.max(0,scrollY/max)):0;
 bar.style.transform='scaleX('+p+')';top.style.setProperty('--p',p*100);
 top.classList.toggle('show',scrollY>500);if(head)head.classList.toggle('scrolled',scrollY>20)}
function req(){if(!tick){tick=true;requestAnimationFrame(paint)}}
addEventListener('scroll',req,{passive:true});addEventListener('resize',req);paint();

/* theme: follow the device until the visitor picks one */
var sys=matchMedia('(prefers-color-scheme: light)'),meta=d.querySelector('meta[name=theme-color]');
function label(){var light=root.getAttribute('data-theme')==='light';
 [].forEach.call(d.querySelectorAll('[data-theme-btn]'),function(b){b.textContent=light?'\u263E Dark':'\u2600 Light';b.setAttribute('aria-label','Switch to '+(light?'dark':'light')+' mode')});
 if(meta)meta.content=getComputedStyle(root).getPropertyValue('--bg').trim()}
new MutationObserver(label).observe(root,{attributes:true,attributeFilter:['data-theme']});label();
function follow(){var v=null;try{v=localStorage.getItem('lv_theme')}catch(e){}if(v!=='light'&&v!=='dark')root.setAttribute('data-theme',sys.matches?'light':'dark')}
if(sys.addEventListener)sys.addEventListener('change',follow);
addEventListener('pageshow',function(){var v=null;try{v=localStorage.getItem('lv_theme')}catch(e){}if(v==='light'||v==='dark')root.setAttribute('data-theme',v);else follow()});

/* reveal on scroll */
if(!calm&&'IntersectionObserver' in window){
 var io=new IntersectionObserver(function(list){var n=0;list.forEach(function(en){if(!en.isIntersecting)return;var t=en.target;io.unobserve(t);
  var delay=Math.min(n++,5)*90;t.style.setProperty('--dl',delay+'ms');t.classList.add('in');
  setTimeout(function(){t.classList.remove('rv','in');t.style.removeProperty('--dl')},delay+800)})},{rootMargin:'0px 0px -40px 0px'});
 var sel='main .section .eyebrow,main .section h2,main .section .lead,main .section .cta-row,main .card,main .plan,main .tier,main details.faq,main table.t,main form.contact,main .note,main .toggle,footer .fgrid>div';
 var watch=function(){[].forEach.call(d.querySelectorAll(sel),function(e){if(e.dataset.rv||e.closest('.hero,.page-head'))return;e.dataset.rv=1;e.classList.add('rv');io.observe(e)})};
 watch();
 [].forEach.call(d.querySelectorAll('[data-plans],[data-bundles],[data-addons],[data-from],[data-pay]'),function(box){new MutationObserver(watch).observe(box,{childList:true})});
}

/* cursor glow on cards, gentle tilt on the hero art */
if(!calm&&matchMedia('(hover:hover)').matches){
 d.addEventListener('pointermove',function(e){var c=e.target.closest&&e.target.closest('.card,.plan');if(!c)return;var r=c.getBoundingClientRect();c.style.setProperty('--mx',e.clientX-r.left+'px');c.style.setProperty('--my',e.clientY-r.top+'px')},{passive:true});
 var art=d.querySelector('.hero-art');if(art){art.addEventListener('pointermove',function(e){var r=art.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;art.style.transform='perspective(900px) rotateY('+x*9+'deg) rotateX('+(-y*9)+'deg)'});art.addEventListener('pointerleave',function(){art.style.transform=''})}}

/* menu: close properly */
var btn=d.querySelector('[data-menu]'),nav=d.querySelector('[data-nav]');
if(btn&&nav){
 var sync=function(){var o=nav.classList.contains('open');btn.textContent=o?'\u2715':'\u2630';btn.setAttribute('aria-expanded',o)};
 var close=function(){nav.classList.remove('open');sync()};
 btn.addEventListener('click',sync);
 nav.addEventListener('click',function(e){var a=e.target.closest('a');if(!a)return;if(a.getAttribute('href')==='#')e.preventDefault();else close()});
 d.addEventListener('click',function(e){if(head&&!head.contains(e.target))close()});
 d.addEventListener('keydown',function(e){if(e.key==='Escape')close()});
}
var main=d.querySelector('main');if(main){main.id=main.id||'main';if(!main.hasAttribute('tabindex'))main.setAttribute('tabindex','-1');var s=d.createElement('a');s.className='skip';s.href=location.pathname+location.search+'#'+main.id;s.textContent='Skip to content';d.body.insertBefore(s,d.body.firstChild)}
})();

/* ===== Layervia app layer: login link, quote backend, chat assistant ===== */
(function(){var d=document;
 if(d.querySelector('link[data-lv-app]'))return;
 var css=d.createElement('link');css.rel='stylesheet';css.href='/assets/layervia-ui.css';css.setAttribute('data-lv-app','1');d.head.appendChild(css);
 ['/assets/lv-config.js','/assets/layervia-knowledge.js','/assets/layervia-brain.js','/assets/layervia-app.js','/assets/layervia-widget.js'].forEach(function(src){
  var s=d.createElement('script');s.src=src;s.async=false;d.head.appendChild(s);
 });
})();
