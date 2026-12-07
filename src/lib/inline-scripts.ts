/**
 * نسخه ۳.۴ — منبع واحد اسکریپت‌های اینلاین.
 *
 * چرا جدا شد؟ CSP جدید سایت هیچ 'unsafe-inline' برای اسکریپت ندارد؛ هر اسکریپت
 * اینلاین باید با هش sha256 خودش مجاز شود. هش باید دقیقاً روی همان بایتی حساب
 * شود که مرورگر می‌بیند، پس رشته‌ها اینجا (بدون هیچ تغییری در رندر) نگه داشته
 * می‌شوند و `next.config.ts` از همین ماژول هش می‌سازد.
 *
 * این فایل نباید هیچ import سروری داشته باشد (کامپوننت‌های کلاینت هم از آن
 * می‌خوانند)؛ محاسبه‌ی هش در `src/lib/inline-script-hashes.ts` است.
 */

export const OBSERVER_SCRIPT = `(function(){try{var d=document.documentElement;if(d.dataset.rvBound)return;if(!("IntersectionObserver"in window)){return;}d.dataset.rvBound="1";var o=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("rv-in");o.unobserve(e.target);}});},{rootMargin:"-60px 0px -40px 0px",threshold:0.01});
// نسخه ۳.۵ — عناصری که همین الان داخل viewport هستند **همزمان** rv-in می‌گیرند.
// قبلاً فقط به callback تقاطع واگذار می‌شد؛ در لود موبایل، هیدریشن می‌تواند
// main thread را چند ثانیه اشغال کند و آن callback عقب بیفتد. نتیجه: متن‌های
// بالای صفحه (از جمله کاندید LCP مثل کارت هیرو) تا پایان هیدریشن با opacity 0
// پنهان می‌ماندند و LCP مصنوعی به ~۵ ثانیه می‌رسید. اندازه‌گیری rectها یک‌بار
// و دسته‌ای انجام می‌شود (یک layout)، بعد کلاس‌ها نوشته می‌شوند.
function scan(){var list=[].slice.call(document.querySelectorAll(".rv:not(.rv-in),.rv-stagger:not(.rv-in)"));var vh=window.innerHeight||0,first=[],rest=[],i,r;for(i=0;i<list.length;i++){r=list[i].getBoundingClientRect();if(r.width&&r.height&&r.top<vh-40&&r.bottom>60){first.push(list[i]);}else{rest.push(list[i]);}}d.classList.add("js-ready");for(i=0;i<first.length;i++){first[i].classList.add("rv-in");}for(i=0;i<rest.length;i++){o.observe(rest[i]);}}
if(d.readyState==="loading"){document.addEventListener("DOMContentLoaded",scan);setTimeout(scan,0);}else{scan();}if("MutationObserver"in window){var q=0;new MutationObserver(function(){if(q)return;q=requestAnimationFrame(function(){q=0;scan();});}).observe(d,{childList:true,subtree:true});}}catch(e){}})();`;

export const PARALLAX_SCRIPT = `(function(){try{
if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){return;}
if(!window.matchMedia||!window.matchMedia('(min-width: 1024px)').matches){return;}
if(!('IntersectionObserver' in window)){return;}
var d=document.documentElement;
var els=[];
function collect(){els=[].slice.call(document.querySelectorAll('[data-parallax]')).filter(function(el){return els.indexOf(el)===-1;});}
collect();
d.setAttribute('data-parallax-ready','1');
var visible=new Set();
var io=new IntersectionObserver(function(entries){entries.forEach(function(e){if(e.isIntersecting){visible.add(e.target);}else{visible.delete(e.target);}});},{rootMargin:'120px 0px'});
function observeAll(){collect();els.forEach(function(el){io.observe(el);});}
var running=false;
function frame(){
  var vh=window.innerHeight;
  visible.forEach(function(el){
    var r=el.getBoundingClientRect();
    if(!r.height){return;}
    var amount=parseFloat(el.getAttribute('data-parallax'))||10;
    var progress=(r.top+r.height/2-vh/2)/(vh/2+r.height/2);
    if(progress>1){progress=1;} if(progress<-1){progress=-1;}
    el.style.setProperty('--py', (progress*amount*-1).toFixed(2)+'px');
  });
  running=false;
}
function onScroll(){if(running){return;}running=true;requestAnimationFrame(frame);}
function boot(){observeAll();onScroll();window.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('resize',onScroll,{passive:true});}
if(d.readyState==='loading'){document.addEventListener('DOMContentLoaded',boot);setTimeout(boot,0);}else{boot();}
if('MutationObserver' in window){var q=0;new MutationObserver(function(){if(q){return;}q=requestAnimationFrame(function(){q=0;observeAll();onScroll();});}).observe(d,{childList:true,subtree:true});}
}catch(e){}})();`;

export const INTRO_GATE_SCRIPT = `(function(){try{
var d=document.documentElement;
if(d.getAttribute("data-intro")){
  // شاید اسکریپت دیگری زودتر ست کرده باشد؛ پاک‌سازی را در هر حال تضمین کن
  // تا لایه برای همیشه نماند.
  setTimeout(function(){d.removeAttribute("data-intro");},1300);
  return;
}
var q=location.search;
if(/[?&]motion=0(?:&|$)/.test(q)){return;}
var force=/[?&]motion=1(?:&|$)/.test(q);
if(!force){
  if(window.matchMedia){
    if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){return;}
    // نسخه ۴.۰.۱ — موبایل: لایه‌ی تمام‌صفحه‌ی موشن ورودی بزرگ‌ترین سهم
    // Speed Index در سنجش موبایل بود؛ موشن فقط روی دسکتاپ پخش می‌شود.
    if(window.matchMedia("(max-width: 767px)").matches){return;}
  }
  // صرفه‌جویی داده یا شبکه‌ی بسیار کند: ۱ ثانیه انتظار ارزش این افکت را ندارد.
  var c=navigator.connection;
  if(c&&(c.saveData||c.effectiveType==="slow-2g"||c.effectiveType==="2g")){return;}
  try{if(sessionStorage.getItem("zenox-intro-seen")==="1"){return;}}catch(e){}
}
d.setAttribute("data-intro","on");
try{sessionStorage.setItem("zenox-intro-seen","1");}catch(e){}
setTimeout(function(){d.removeAttribute("data-intro");},1300);
}catch(e){}})();`;

export const SPLASH_DOCK_SCRIPT = `(function(){try{
// نسخه ۳.۵ — این اسکریپت فقط وقتی معنا دارد که موشن ورودی واقعاً پخش شود.
// قبلاً بدون این گارد در هر بازدید (حتی وقتی لایه رندر نمی‌شد) چند بار
// getBoundingClientRect می‌زد و «Forced reflow» تولید می‌کرد.
if(document.documentElement.getAttribute("data-intro")!=="on"){return;}
var done=false;
function dock(){
  if(done){return;}
  var stage=document.querySelector("[data-sb-stage]");
  var hero=document.querySelector("[data-hero-stage]");
  if(!stage||!hero){return;}
  var r=stage.getBoundingClientRect(),h=hero.getBoundingClientRect();
  if(!r.width||!h.width){return;}
  stage.style.setProperty("--dock-x",(h.left+h.width/2-r.left-r.width/2).toFixed(1)+"px");
  stage.style.setProperty("--dock-y",(h.top+h.height/2-r.top-r.height/2).toFixed(1)+"px");
  done=true;
}
// دو rAF: یک فریم برای تکمیل پارس/استایل و فریم بعد برای اندازه‌گیری،
// یعنی یک layout محاسبه‌شده به‌جای چند اندازه‌گیری پشت‌سرهم.
requestAnimationFrame(function(){requestAnimationFrame(dock);});
// این اسکریپت بعد از هیرو تزریق می‌شود؛ listenerهای اضافی فقط reflow تکراری می‌ساختند.
}catch(e){}})();`;

/**
 * نسخه ۴.۰.۱ — بوت‌استرپ تم، اینلاین و پیش از اولین paint.
 *
 * قبلاً `public/theme-init.js` یک اسکریپت parser-blocking خارجی در head بود؛
 * یعنی هر بازدید یک رفت‌وبرگشت کامل قبل از رندر می‌ماند (بخشی از همان
 * Render-blocking ۸۳۰ms گزارش Lighthouse). حالا همان منطق inline در HTML
 * می‌آید: بدون درخواست، بدون کش کهنه و همچنان قبل از اولین paint.
 *
 * ⚠️ این کپی، مرجع است. `public/theme-init.js` برای HTMLهایی که در کش
 * CDN/مرورگر مانده‌اند باقی می‌ماند؛ منطق این دو باید یکی بماند.
 * تصمیم «موشن ورودی پخش شود یا نه» عمداً این‌جا نیست (INTRO_GATE_SCRIPT).
 */
export const THEME_INIT_SCRIPT = `(function () {
  try {
    var el = document.documentElement;
    var cookie = document.cookie.match(/(?:^|; )zenox_theme=(light|dark)(?:;|$)/);
    var stored = cookie ? cookie[1] : null;
    try {
      var ls = localStorage.getItem('zenoxweb-theme');
      if (!stored && (ls === 'dark' || ls === 'light')) stored = ls;
    } catch (e) {}

    var current = el.getAttribute('data-theme');
    if (current === 'dark' || current === 'light') {
      // سرور از کوکی رندر کرده — هم‌گام‌سازی localStorage و پایان.
      if (stored && stored !== current) {
        try { localStorage.setItem('zenoxweb-theme', current); } catch (e) {}
      }
    } else {
      var theme =
        stored === 'dark' || stored === 'light'
          ? stored
          : window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
      el.setAttribute('data-theme', theme);
      document.cookie =
        'zenox_theme=' + theme + '; path=/; max-age=' + 60 * 60 * 24 * 365 + '; samesite=lax' +
        (location.protocol === 'https:' ? '; secure' : '');
    }
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();`;

/**
 * ارسال خودکار فرم درگاه SEP — صفحه‌ی /payment/sep/[orderId].
 * قبلاً اینلاین داخل صفحه بود؛ حالا از همین ماژول می‌آید تا هتش در CSP باشد.
 */
export const PAYMENT_SUBMIT_SCRIPT = `document.getElementById('sep-gateway-form').submit();`;
