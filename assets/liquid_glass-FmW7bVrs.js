var Ds=Object.defineProperty;var Os=(t,e,n)=>e in t?Ds(t,e,{enumerable:!0,configurable:!0,writable:!0,value:n}):t[e]=n;var xt=(t,e,n)=>Os(t,typeof e!="symbol"?e+"":e,n);import{r as oe,j as ge}from"./react_vendor-Dw1SOEuV.js";const zs="modulepreload",Is=function(t,e){return new URL(t,e).href},ja={},yu=function(e,n,a){let o=Promise.resolve();if(n&&n.length>0){let s=function(u){return Promise.all(u.map(f=>Promise.resolve(f).then(m=>({status:"fulfilled",value:m}),m=>({status:"rejected",reason:m}))))};const l=document.getElementsByTagName("link"),i=document.querySelector("meta[property=csp-nonce]"),c=(i==null?void 0:i.nonce)||(i==null?void 0:i.getAttribute("nonce"));o=s(n.map(u=>{if(u=Is(u,a),u in ja)return;ja[u]=!0;const f=u.endsWith(".css"),m=f?'[rel="stylesheet"]':"";if(!!a)for(let v=l.length-1;v>=0;v--){const A=l[v];if(A.href===u&&(!f||A.rel==="stylesheet"))return}else if(document.querySelector(`link[href="${u}"]${m}`))return;const b=document.createElement("link");if(b.rel=f?"stylesheet":zs,f||(b.as="script"),b.crossOrigin="",b.href=u,c&&b.setAttribute("nonce",c),document.head.appendChild(b),f)return new Promise((v,A)=>{b.addEventListener("load",v),b.addEventListener("error",()=>A(new Error(`Unable to preload CSS for ${u}`)))})}))}function r(s){const l=new Event("vite:preloadError",{cancelable:!0});if(l.payload=s,window.dispatchEvent(l),!l.defaultPrevented)throw s}return o.then(s=>{for(const l of s||[])l.status==="rejected"&&r(l.reason);return e().catch(r)})};var _s=4,$r=(t,e)=>!!(t.compareDocumentPosition(e)&_s),Ns=(t,e)=>$r(t,e)?-1:1,Us=16,Ws=32;function $s(t){let e=t.length<Us?null:t[0].el.parentNode;for(;e&&!t.every(({el:n})=>e.contains(n));)e=e.parentNode;if(e){const n=new Map(t.map(s=>[s.el,s])),a=[],o=t[0].el.ownerDocument.createTreeWalker(e,1);let r=t.length*Ws;for(let s=e;s&&r--;s=o.nextNode()){const l=n.get(s);if(l&&a.push(l)===t.length)return a}}return t.sort((n,a)=>Ns(n.el,a.el))}function Xs(){const t=new Map;let e,n=[],a=!1,o;const r=new Set,s=u=>t.get(u.key)===u;function l(u,f){var g;o??(o=new MutationObserver(()=>e=void 0));const m=(g=f[f.length-1])==null?void 0:g.el;for(const{el:b}of u)for(let v=b.parentNode;v&&!r.has(v)&&(r.add(v),o.observe(v,{childList:!0}),!v.contains(m));v=v.parentNode);}function i(){const u=[...t.values()],f=$s(u.filter(m=>m.el.isConnected));return f.length<u.length?f:(typeof MutationObserver<"u"&&(o==null||o.disconnect(),r.clear(),l(f,f)),e=f)}function c(u){const f=n.filter(s);if(f.some(g=>!g.el.isConnected))return;const m=u.filter(s);if(!(f.length*Math.log2(m.length+2)>m.length)){for(const g of f){let b=0,v=m.length;for(;b<v;){const A=b+v>>1;$r(m[A].el,g.el)?b=A+1:v=A}m.splice(b,0,g)}return o&&l(f,m),m}}return{list(){return o!=null&&o.takeRecords().length&&(e=void 0),e&&(n.length||a)&&(e=c(e)),n=[],a=!1,e??i()},add(u){return e&&t.has(u.key)&&(a=!0),t.set(u.key,u),e&&n.push(u),()=>{s(u)&&(t.delete(u.key),a=!0,t.size||(o==null||o.disconnect(),r.clear(),e=void 0))}},get:u=>t.get(u),size:()=>t.size}}var Gs=t=>t.isTrusted;function Hs(t){for(let e=t.parentElement;e;e=e.parentElement){if(!(e instanceof HTMLFieldSetElement)||!e.disabled)continue;const n=e.querySelector(":scope > legend");if(!(n!=null&&n.contains(t)))return!0}return!1}var Ya=new WeakMap;function qs(t,e){let n,a,o=!0;const r=()=>{if(a){a.disconnect();for(let i=t.parentElement;i!=null&&i.closest("fieldset");i=i.parentElement)a.observe(i,{childList:!0,attributeFilter:["disabled"]})}const l=Hs(t);l!==n&&e(n=l)},s=()=>{o&&(typeof MutationObserver<"u"&&(a=new MutationObserver(r)),r(),Ya.set(t,r))};return t.isConnected?s():queueMicrotask(s),()=>{o=!1,a==null||a.disconnect(),Ya.delete(t)}}var js=(t,e)=>qs(t,n=>e.set({formDisabled:n}));function Xr(t,e){try{return e()}finally{}}function ka(t){return t.tagName==="BUTTON"?"button":t.matches("a[href]")?"link":"other"}function Ys(t){return{role:(e,n)=>t(e,n)==="other"?"button":void 0,roles:["button"]}}function Vs(t,e){const n=t==="button",a=t==="unknown",o=n||a,r=e.disabled&&!e.focusable,l=r&&!o?"-1":t==="other"?"0":void 0;return{type:o?e.type:void 0,disabled:o&&r?"":void 0,"aria-disabled":e.disabled&&(a||!(n&&r))?"true":void 0,tabindex:e.tabindex??l}}function Gr(t,e){Gs(t)?Xr("keyboard",()=>e.click()):e.click()}function Ks(t,e){t.target!==e||ka(e)!=="other"||(t.key==="Enter"?(t.preventDefault(),t.repeat||Gr(t,e)):t.key===" "&&t.preventDefault())}function Zs(t,e){t.target===e&&t.key===" "&&ka(e)==="other"&&Gr(t,e)}var po=new WeakMap,Mn,Fo=!1;function Js(t){try{t()}finally{}}function Qs(t){const e=Mn,n={starts:[]};Mn=n;let a;try{a=t()}finally{Mn=e}return po.set(a,n),e?e.starts.push(()=>(ma(a),()=>Ta(a))):!Fo&&typeof document<"u"&&ma(a),a}function ei(t){const e=Fo;Fo=!0;try{return t()}finally{Fo=e}}function Hr(t){Mn&&Mn.starts.push(t)}function ti(t,e){const n=Mn,a={starts:[]};Mn=a;try{e()}finally{Mn=n}const o=po.get(t);if(o){o.starts.push(...a.starts);for(const r of o.stops?a.starts:[]){const s=r();s&&o.stops.push(s)}}}function ma(t){const e=po.get(t);if(!e||e.stops)return;const n=e.stops=[];for(const a of e.starts){const o=a();o&&n.push(o)}}function Ta(t){const e=po.get(t),n=e==null?void 0:e.stops;n&&(e.stops=void 0,n.forEach(a=>a()))}function ni(t){Ta(t),po.delete(t)}var oi=Symbol.for("ui-sdk.controller.attach"),ai=Symbol.for("ui-sdk.controller.detach");function Va(t,e){var n;(n=t==null?void 0:t[oi])==null||n.call(t,e)}function Ka(t,e){var n;(n=t==null?void 0:t[ai])==null||n.call(t,e)}function ri(t,e){let n=t.options().controller,a=!1;Hr(()=>(a=!0,Va(n,e),()=>{a=!1,Ka(n,e)})),t.onOptions(({controller:o})=>{o!==n&&(Ka(n,e),n=o,a&&Va(o,e))})}var si=new WeakMap;function ii(t,e,n,a){const o=si.get(t);if(!o)return n;let r=n??{};for(const s of o){if(!n&&s.from==="state")continue;const l={...a,...r},i=s.from==="state"?t.view(l,()=>s.derive(l)):s.derive(r,a,e);r={...r};for(const c of s.keys)i&&c in i?r[c]=i[c]:s.from==="state"&&(r[c]=l[c])}return n||Object.keys(r).length?r:void 0}var Oo=new Set;function Ra(t){Oo.add(t),queueMicrotask(()=>{Oo.delete(t)&&t()})}function li(){for(const t of Oo)Oo.delete(t),t()}var Za=()=>{var t;return globalThis[t=Symbol.for("ui-sdk.styles@1")]??(globalThis[t]=new WeakMap)},jo=new WeakMap;function qr(t){var a,o,r;if(jo.has(t))return jo.get(t);let e;for(let s=t;s&&!e;s=(o=(a=s.defaultView)==null?void 0:a.frameElement)==null?void 0:o.ownerDocument)e=(r=s.head)==null?void 0:r.querySelector('meta[property="csp-nonce"]');const n=e?e.nonce||e.getAttribute("nonce")||"":null;return jo.set(t,n),n}function ci(t,e,n){if(!t.head)return;const a=t.defaultView;qr(t)===""&&a&&"adoptedStyleSheets"in t?di(t,a,e,n):ui(t,e,n)}var Yo=new WeakMap;function ui(t,e,n){const a=t.getElementById(e);if(a){if(Yo.get(a)===n)return;a.textContent!==n&&(a.textContent=n),Yo.set(a,n);return}const o=t.createElement("style");o.id=e;const r=qr(t);r&&(o.nonce=r),o.textContent=n,Yo.set(o,n);const s=t.head.querySelectorAll(':scope > style[id^="ui-sdk-"]');s.length?s[s.length-1].after(o):t.head.prepend(o)}function di(t,e,n,a){let o=Za().get(t);o||Za().set(t,o=new Map);let r=o.get(n);r||o.set(n,r={sheet:new e.CSSStyleSheet,css:""}),r.css!==a&&(r.sheet.replaceSync(a),r.css=a),t.adoptedStyleSheets.includes(r.sheet)||(t.adoptedStyleSheets=[...t.adoptedStyleSheets,r.sheet])}function fi(t){ci(t,"ui-sdk-hidden",'@layer ui-sdk { :where([data-slot][hidden]:not([hidden="until-found"])) { display: none !important } }')}function hi(t,e,n,a){return t.addEventListener(e,n,a),()=>t.removeEventListener(e,n,a)}function mi(t){const e="nativeEvent"in t?t.nativeEvent:t;return e.isComposing===!0||e.keyCode===229}var zo=new WeakSet;function Io(t,e){return Object.is(t,e)?!0:!Array.isArray(t)||!Array.isArray(e)||t.length!==e.length||zo.has(t)||zo.has(e)?!1:t.every((n,a)=>Object.is(n,e[a]))}var Ja=t=>{if(typeof t!="object"||t===null)return!1;const e=Object.getPrototypeOf(t);return e===Object.prototype||e===null};function pi(t,e){return pa(t,e,void 0)}function pa(t,e,n){if(Object.is(t,e))return!0;const a=Array.isArray(t)&&Array.isArray(e);if(!a&&!(Ja(t)&&Ja(e)))return!1;if(n){for(let r=0;r<n.length;r+=2)if(n[r]===t&&n[r+1]===e)return!0}const o=n??[];o.push(t,e);try{if(a){const i=t,c=e;if(i.length!==c.length||zo.has(i)||zo.has(c))return!1;for(let u=0;u<i.length;u++)if(!pa(i[u],c[u],o))return!1;return!0}const r=t,s=e,l=Object.keys(r);if(l.length!==Object.keys(s).length)return!1;for(const i of l)if(!(i in s)||!pa(r[i],s[i],o))return!1;return!0}finally{o.length-=2}}function gi(t,e){let n=t,a=0,o=0,r,s,l=!1,i;const c=new Set,u=new Map;let f;const m={get(){return i??g()},set(v,A=!1){if(r&&!A&&!l){const x=g();if(x!==n){const w={...x};for(const P in v)delete w[P];m.set(w,!0)}}const L=[];for(const x in v)Io(n[x],v[x])||L.push(x);if(!L.length)return;const y=n;n={...n,...v};const M=L.every(x=>e.includes(x));b(L,y,M,A)},subscribe(v){return c.add(v),()=>{c.delete(v)}},setFanout(v){f=v},follow(v){r=v},view(v,A){const L=i;i=v;try{return A()}finally{i=L}}};function g(){if(!r||l)return n;l=!0;let v;try{v=r(n)}finally{l=!1}if(!v)return n;if((s==null?void 0:s.state)===n&&s.over===v)return s.result;let A=n;for(const L in v)if(!Io(n[L],v[L])){A={...n,...v};break}return s={state:n,over:v,result:A},A}function b(v,A,L,y){L||a++,y||o++;const M=x=>x(L,y,v);c.forEach(M);for(const[x,w]of u)(!v.length||v.some(P=>!Object.hasOwn(x,P)))&&w.forEach(M);f==null||f(v,A,M)}return Pn.set(m,{state:()=>n,renders:()=>a,writes:()=>o,touch:()=>b([],n,!1,!1),skipping:u}),m}var Pn=new WeakMap;function Aa(t,e,n){return Ca(Pn.get(t).skipping,e,n)}function Ca(t,e,n){let a=t.get(e);return a||t.set(e,a=new Set),a.add(n),()=>{a.delete(n),!a.size&&t.get(e)===a&&t.delete(e)}}var bo=t=>Pn.get(t).state(),jr=t=>Pn.get(t).renders(),vi=(t,e)=>{Pn.set(t,Pn.get(e))},wi=t=>Pn.get(t).touch(),xo=t=>typeof t=="object"&&t!==null&&!Array.isArray(t),Qa=new WeakMap;function Yr(t){const e=Qa.get(t);if(e)return e;const n={selectors:new Map,selecting:new Map};return Qa.set(t,n),t.setFanout((a,o,r)=>{const s=t.get();for(const l of a){const i=n.selecting.get(l);if(!i)continue;const c=f=>{var m;return(m=n.selectors.get(`${String(l)}:${f}`))==null?void 0:m.forEach(r)},u=o[l];for(const[f,m]of i)f(u,s[l],c)===!0&&m.forEach(r)}}),n}function Vo(t){const e=Object.entries(t).filter(([,o])=>xo(o)||typeof o=="function"||o.length>0),n=(o,r)=>xo(o)?o.values(r):typeof o=="function"?o(r):o,a=(o,r)=>{const s=Bn(o,r);return e.map(([l,i])=>[l,n(i,s)])};return{reading(o,r){const s=Bn(o,r);return new Map(Object.entries(t).flatMap(([l,i])=>xo(i)?[]:[[l,n(i,s)]]))},selection(o,r){const s=a(o,r);return s.length?JSON.stringify(s):""},subscribe(o,r,s){const l=[Aa(o.store,t,r)];for(const[i,c]of a(o,s)){const u=t[i],f=xo(u)?u.moved:va;l.push(...c.map(m=>ga(o.store,i,m,r,f))),f!==va&&l.push(Vr(o.store,i,f,r))}return()=>l.forEach(i=>i())}}}function ga(t,e,n,a,o=va){const r=Vr(t,e,o,()=>{}),s=Ca(Yr(t).selectors,`${String(e)}:${n}`,a);return()=>{s(),r()}}function Vr(t,e,n,a){const{selecting:o}=Yr(t);let r=o.get(e);r||o.set(e,r=new Map);const s=Ca(r,n,a);return()=>{s(),!r.size&&o.get(e)===r&&o.delete(e)}}function va(t,e,n){if(t==null?t=er(e,t):e==null&&(e=er(t,e)),wa(t)&&wa(e)){for(const r in t)(!Object.hasOwn(e,r)||!Object.is(t[r],e[r]))&&n(r);for(const r in e)Object.hasOwn(t,r)||n(r);return}if(!Array.isArray(t)||!Array.isArray(e))return[t,e].forEach(n);let a=0,o=0;for(;a<t.length&&t[a]===e[a];)a++;for(;o<t.length-a&&o<e.length-a&&t[t.length-1-o]===e[e.length-1-o];)o++;for(const r of[t,e])for(let s=a;s<r.length-o;s++)n(r[s])}var wa=t=>!!t&&Object.getPrototypeOf(t)===Object.prototype,bi=[],xi={},er=(t,e)=>Array.isArray(t)?bi:wa(t)?xi:e,fo=t=>t.owner,an=t=>fo(t).slots[t.slot],Bn=(t,e)=>({id:t.id,key:t.key,props:e,api:t.api}),tr=(t,e=t.props)=>({el:t.el,id:t.id,key:t.key,props:e,store:t.store,api:t.api});function Kr(t){const{parts:e}=t.owner,n=`${t.slot}:${t.key}`;e.has(n)||e.set(n,t),t.leases++;let a=!0;return()=>{if(!a||(a=!1,--t.leases))return;const{owner:o}=t;o.released.length||queueMicrotask(()=>Zr(o)),o.released.push(t)}}function yi(t){const{owner:e}=t;e.released.length||queueMicrotask(()=>Zr(e)),e.released.push(t)}function Zr(t){for(const e of t.released){const n=`${e.slot}:${e.key}`;!e.leases&&t.parts.get(n)===e&&t.parts.delete(n)}t.released=[]}function ba(t,e=t.props,n=t.store.get()){var u;const a=an(t),o=Bn(t,e),r=(u=a.attrs)==null?void 0:u.call(a,n,o),s=a.role,l=typeof s=="function"?s(n,o):s,{name:i}=fo(t),c={"data-slot":t.slot==="root"?i:`${i}-${t.slot}`,...s===void 0?void 0:{role:l},...r};return s!==void 0&&(c.role=l),Fi(t,c)}var Mi=new Set(["aria-label","aria-labelledby","aria-description","title","autocomplete","autocapitalize","autocorrect","spellcheck","inputmode","enterkeyhint"]);function Si(t,e){let n;for(const a in t)t[a]!==void 0&&Mi.has(a)&&e(a)&&((n??(n={...t}))[a]=void 0);return n??t}function nr(t,e=t.props,n=t.store.get()){var a,o;return((o=(a=an(t)).state)==null?void 0:o.call(a,n,Bn(t,e)))??{}}function xa(t,e=t.props,n=t.store.get()){var a,o;return((o=(a=an(t)).present)==null?void 0:o.call(a,n,Bn(t,e)))??!0}var Ei=t=>{var e;return(e=an(t).direct)==null?void 0:e.names},ki=(t,e=t.props)=>{var n;return((n=an(t).selects)==null?void 0:n.selection(t,e))??""},Ti={};function Ri(t,e,n=t.props){const a=an(t).selects,o=[Kr(t),a?a.subscribe(t,e,n):Aa(t.store,Ti,e)];return()=>o.forEach(r=>r())}function Jr(t){const{on:e,press:n}=an(t),a={};for(const o in e){const r=e[o];a[o]=s=>{var l;s.defaultPrevented||Ii(s)||((l=fo(t).sleeping)==null||l.wake(),r(s,tr(t)))}}return typeof n=="function"&&!a.click&&(a.click=o=>{var r;o.defaultPrevented||((r=fo(t).sleeping)==null||r.wake(),n(tr(t),o))}),a}function Ai(t,e){t.props!==e&&(t.props=e,Qr(t))}function Qr(t){var e;(e=t.propsListeners)==null||e.forEach(n=>n())}function es(t,e){const n=t.propsListeners??(t.propsListeners=new Set);return n.add(e),()=>{n.delete(e)}}var or=new WeakMap;function Ci(t){const e=an(t);let n=or.get(e);return n===void 0&&(n=!!e.attrs&&"hidden"in e.attrs(t.store.get(),Bn(t,t.props)),or.set(e,n)),n}function Li(t,e,n={by:"core"}){var m;const a=t,{parts:o}=a.owner,r=`${t.slot}:${t.key}`;!t.el&&(o.get(r)??a)===a&&(o.delete(r),o.set(r,a));const s={};t.el=e,a.binding=s;const l=[Kr(a)];Ci(t)&&fi(e.ownerDocument);for(const[g,b]of Object.entries(Jr(t)))(n.by==="core"||n.attaches!=="all"&&!n.attaches.includes(g))&&l.push(hi(e,g,b));const i=an(t);i.live&&l.push(i.live.attach(t,e)),n.by==="framework"&&i.direct&&l.push(i.direct.attach(t,e));const c=(m=i.asleep)==null?void 0:m.call(i,e,t);c&&l.push(c);const u=()=>{var b;const g=(b=i.bind)==null?void 0:b.call(i,e,t);g&&l.push(g)},{sleeping:f}=a.owner;return f&&i.bind?(f.binds.add(u),l.push(()=>f.binds.delete(u))):u(),i.attrs&&typeof MutationObserver<"u"&&l.push(Bi(a,e)),()=>{l.forEach(g=>g()),a.binding===s&&(t.el=a.binding=void 0,a.own!==void 0&&ya(a))}}function ts(t,e){const n=t;if(n.ref)return n.ref;let a=null,o=()=>{};return n.ref=r=>{r!==a&&(o(),a=r,o=r?Li(t,r,e):()=>{})}}var ar=["aria-activedescendant","aria-controls","aria-describedby","aria-details","aria-errormessage","aria-flowto","aria-labelledby","aria-owns","for","headers"],ns=t=>{var e,n;return(n=(e=an(t)).attrs)==null?void 0:n.call(e,t.store.get(),Bn(t,{...t.props,id:void 0})).id};function Fi(t,e){var r;const{owner:n}=t;if(!((r=n.named)!=null&&r.size)||!ar.some(s=>e[s]))return e;const a=Pi(n,t.store);if(!a.size)return e;const o={...e};for(const s of ar){const l=o[s];l&&(o[s]=l.split(" ").map(i=>a.get(i)??i).join(" "))}return o}function Pi(t,e){var o;const n=jr(e);if(((o=t.aliases)==null?void 0:o.version)===n)return t.aliases.map;const a=new Map;for(const r of t.named){const s=ns(r);s!==void 0&&s!==r.own&&a.set(s,r.own)}return t.aliases={version:n,map:a},a}function Bi(t,e){(e.hasAttribute("id")||t.own!==void 0)&&ya(t);const n=new MutationObserver(()=>ya(t));return n.observe(e,{attributeFilter:["id"]}),()=>n.disconnect()}function ya(t){const{owner:e}=t;e.unread||(e.unread=new Set,Ra(()=>Di(e,t.store))),e.unread.add(t)}function Di(t,e){const n=t.unread;t.unread=void 0;let a=t.renamed===!0;t.renamed=void 0;for(const o of n)a=os(o,o.el&&Oi(o.el))||a;a&&wi(e)}var Oi=t=>t.localName==="form"?t.getAttribute("id"):t.id;function zi(t,e){t.el||typeof e!="string"||!an(t).attrs||os(t,e)&&(fo(t).renamed=!0)}function os(t,e){const n=ns(t),a=e&&e!==n?e:void 0;if(a===t.own)return!1;const{owner:o}=t;return t.own=a,o.named??(o.named=new Set),a===void 0?o.named.delete(t):o.named.add(t),o.aliases=void 0,n!==void 0}function Ii(t){return(t.type==="keydown"||t.type==="keyup")&&mi(t)}var to={},no=new Set,_i=new WeakMap;function Ni(t,e,n){let a,o;const r=()=>{a==null||a(),a=void 0,o&&no.delete(o),o=void 0};Hr(()=>{if(to.add)a=to.add(t,e,n);else if(typeof document<"u"&&(no.add(o=new WeakRef(t)),_i.set(t,()=>{var s;return a=(s=to.add)==null?void 0:s.call(to,t,e,n)}),no.size%1e3===0))for(const s of no)s.deref()||no.delete(s);return r})}function Ui(t){const e=t.slots(s=>s),n=t.name,a=t.label??n,o=s=>{var R,F;let l=s;const i=s.id,c=gi({...t.state(l),...(R=t.sync)==null?void 0:R.call(t,l)},t.live??[]),u=[],f=[],m=Object.create(e),g=new Set;function b(D){var z;g.has(D)||(g.add(D),Object.assign(m,D.slots),j(),(z=D.extend)==null||z.call(D,P))}const v={name:n,label:a,slots:m,parts:new Map,released:[]},{parts:A}=v;function L(D={}){return D.id??(D.value==null?"":String(D.value))}let y;function M(D,z={},N=!1){const X=L(z),V=`${D}:${X}`;let $=A.get(V);if(!$)A.set(V,$={slot:D,key:X,id:i,get api(){return P},store:c,props:z,el:void 0,owner:v,leases:0}),N&&yi($);else if(N)return $;return $.props=z,Qr($),$}function x(D,z){var X,V;if(z===void 0){for(const $ of A.values())if($.slot===D&&((X=$.el)!=null&&X.isConnected))return $.el;return}const N=(V=A.get(`${D}:${z}`))==null?void 0:V.el;return N!=null&&N.isConnected?N:void 0}const w={id:i,label:a,store:c,options:()=>l,onOptions:D=>f.push(D),onDestroy:D=>u.push(D),parts:()=>A.values(),element:x,props:(D,z="")=>{var X;const N=y==null?void 0:y[D];return N&&L(N)===z?N:(X=A.get(`${D}:${z}`))==null?void 0:X.props}};let P;function I(){P=t.api(w),ri(w,P)}function j(){const{sleeping:D}=v;if(D){v.sleeping=void 0,ti(B,I);for(const z of[...D.binds])z()}}(F=t.asleep)!=null&&F.call(t,l)?v.sleeping={wake:j,binds:new Set}:I();let te=!1;const re=(D,z)=>{var N;return ii(c,D,(N=t.sync)==null?void 0:N.call(t,D),z)},B={types:void 0,name:n,id:i,get:c.get,subscribe:c.subscribe,get api(){return j(),P},part:M,use:b,preview(D){const z=re({...D,id:i},c.get()),N=c.get();for(const X in z)if(!Io(N[X],z[X]))return{...N,...z}},view(D,z,N){const X=y;y=N;try{return c.view(D,z)}finally{y=X}},setOptions(D){const z=bo(c);l=D.id===i?D:{...D,id:i},v.sleeping&&!t.asleep(l)&&j();const X=re(l,z);let V;try{for(const ie of f)V=ie(l,X)??V;const $=bo(c)===z?X:re(l,bo(c));$&&Xr(V,()=>c.set($,!0))}finally{}},startState:D=>t.state({...D,id:i}),follow(D){let z,N;const X=(V=bo(c),$)=>{if($)return re({...$,id:i},V);if(te)return N;const ie=D();return((z==null?void 0:z.options)!==ie||z.state!==V)&&(z={options:ie,state:V},N=re({...ie,id:i},V)),N};return c.follow(X),X},destroy(){te||(te=!0,ni(B),Js(()=>u.forEach(D=>D())))}};return vi(B,c),Ni(B,A,t),B},r=s=>Qs(()=>o(s));return Object.defineProperty(r,"name",{value:n}),Object.assign(r,{options:t.options,slots:e})}var rr=new WeakMap;function as(t){let e=rr.get(t);if(!e){const{options:n,slots:a={}}=t;e={options:{debug:"boolean",...n},slots:Object.fromEntries(Object.entries(a).map(([o,r])=>[o,r.props??{}]))},rr.set(t,e)}return e}var Ko=t=>jr(t),Wi=typeof window<"u"&&typeof document<"u";function La(t){return!!t&&Wi&&getComputedStyle(t).direction==="rtl"}function rs(t,e,n){if(e==="both")return $i(t,n)??(t==="Home"?"first":t==="End"?"last":void 0);const a=e==="vertical"?"ArrowDown":n?"ArrowLeft":"ArrowRight",o=e==="vertical"?"ArrowUp":n?"ArrowRight":"ArrowLeft";if(t===a)return 1;if(t===o)return-1;if(t==="Home")return"first";if(t==="End")return"last"}function $i(t,e){if(t==="ArrowDown"||t===(e?"ArrowLeft":"ArrowRight"))return 1;if(t==="ArrowUp"||t===(e?"ArrowRight":"ArrowLeft"))return-1}function Xi(t,e=null){var o;const n=t.filter(r=>r.focusable);if(e!==null&&n.some(r=>r.key===e))return e;const a=n.filter(r=>!r.disabled);return((o=a.find(r=>r.preferred)??a[0]??n[0])==null?void 0:o.key)??null}function Gi(t,e){return t==="Home"||t==="End"?!0:t==="ArrowUp"||t==="ArrowDown"?e.usesUpDown:t!=="ArrowLeft"&&t!=="ArrowRight"||e.start===null||e.end===null?!1:e.start!==e.end?!0:t===(e.rtl?"ArrowRight":"ArrowLeft")?e.start>0:e.end<e.length}function Hi(t,e,n,a){if(e==="first")return 0;if(e==="last")return n-1;const o=t+e;return a?(o%n+n)%n:Math.max(0,Math.min(n-1,o))}var Zo=new WeakMap;function qi(t,e){const n=Zo.get(t);if(n)return void n.push(e);const a=[e];Zo.set(t,a),Ra(()=>{Zo.delete(t);const o={};for(const r of a)r(o);t.set(o)})}function ji(t,e,{now:n=!1}={}){const a=o=>n?t.set({[e]:o}):qi(t,r=>r[e]=o);return a(!0),()=>a(!1)}function Yi(t){var n;const e=t;return!!(((n=e==null?void 0:e.isDefaultPrevented)==null?void 0:n.call(e))??(e==null?void 0:e.defaultPrevented))}function ss(...t){const e={};for(const n of t)for(const a in n){const o=n[a];if(o===void 0)continue;const r=e[a];r===void 0?e[a]=o:a==="className"&&r?e.className=`${r} ${o}`:a==="style"&&r?e.style=Vi(r,o):a==="ref"&&r?e.ref=Ki(r,o):/^on[A-Z]/.test(a)&&typeof r=="function"&&typeof o=="function"?e[a]=(...s)=>{o(...s),Yi(s[0])||r(...s)}:e[a]=o}return e}function Vi(t,e){if(typeof t!="function"&&typeof e!="function")return{...t,...e};const n=(a,o)=>typeof a=="function"?a(o):a;return a=>({...n(t,a),...n(e,a)})}var sr=new WeakMap;function Jo(t,e){if(typeof t=="function")return t(e);t&&(t.current=e)}function Ki(t,e){if(!t||!e)return t??e;let n=sr.get(t);n||sr.set(t,n=new WeakMap);let a=n.get(e);return a||(a=o=>{const r=[Jo(t,o),Jo(e,o)];return()=>r.forEach((s,l)=>typeof s=="function"?s():Jo(l?e:t,null))},n.set(e,a)),a}function is(t){let e=t,n=e;for(;(n==null?void 0:n.$$typeof)===Symbol.for("react.lazy");)e=n._init(n._payload),n=e;return e}function Zi(t,e,n,a={}){if(typeof e.className=="function"&&(e={...e,className:e.className(a)}),typeof e.style=="function"&&(e={...e,style:e.style(a)}),typeof e.children=="function"&&(e={...e,children:e.children(a)}),typeof n=="function")return n(e,a);const o=is(n);return o?oe.cloneElement(o,ss(e,o.props)):oe.createElement(t,e)}var ls=(t,e="")=>Object.fromEntries(t.split(" ").map(n=>[n.toLowerCase(),e+n])),cs={class:"className",for:"htmlFor",checked:"defaultChecked",...ls("tabIndex readOnly inputMode enterKeyHint autoComplete autoCapitalize autoCorrect spellCheck contentEditable maxLength minLength")},Ji=new Set(["hidden","disabled","readonly","required","inert","checked","multiple"]),yo=new Map;function Qi(t){let e=yo.get(t);if(e)return e;e={};for(const n of t.split(";")){const a=n.indexOf(":");if(a===-1)continue;const o=n.slice(0,a).trim();e[o.startsWith("--")?o:o.replace(/-(\w)/g,(r,s)=>s.toUpperCase())]=n.slice(a+1).trim()}return yo.size>=500&&yo.clear(),yo.set(t,e),e}var us=Object.assign(ls("Click KeyDown KeyUp ContextMenu PointerDown MouseDown PointerUp PointerMove","on"),{dblclick:"onDoubleClick",focusin:"onFocus",focusout:"onBlur",input:"onChange",submit:"onSubmit"}),ds={by:"framework",attaches:Object.keys(us)};function el(t){const e={};for(const n in t){const a=t[n];a!==void 0&&(e[cs[n]??n]=Ji.has(n)?!0:n==="style"?Qi(a):a)}return e}function fs(t,e){const n=`ui-sdk-${oe.useId()}`,a=(b={})=>ei(()=>t({...e,...b,controller:void 0,id:n})),[o,r]=oe.useState(()=>a());oe.useLayoutEffect(()=>ma(o),[o]);const s={...e,id:n},l=ol(e),i=o.get(),c=Fa(l,()=>o.preview(s)),u=c&&{options:s,outers:l,base:i,state:c,handed:!1,pending:new Set};oe.useLayoutEffect(()=>{tl(o,s,u,l)});const f=oe.useRef({mounted:0,destroyed:!1});oe.useEffect(()=>{const b=f.current;return b.mounted++,io.delete(o),In==null||In.unregister(b),b.destroyed&&(b.destroyed=!1,r(a(sl(t,o,e)))),()=>{b.mounted--,queueMicrotask(()=>{if(b.mounted||b.destroyed)return;Ta(o);const v=()=>{b.destroyed=!0,o.destroy()};Ba.has(o)?Da(o)?rl(o,v):v():In==null||In.register(b,o,b)})}},[o]),oe.useEffect(()=>li());const m=oe.useMemo(()=>({primitive:t,instance:o,get state(){return Pa(this)},get api(){return o.api}}),[o]);if(!u)return m;const g=al(m,{});return ho.set(g,u),g}var ho=new WeakMap,Hn;function tl(t,e,n,a){n&&(n.handed=!0);const o=Hn;Hn=n;try{Fa(a,()=>t.setOptions(e))}finally{Hn=o}}var nl=new WeakMap;function ol(t){let e;for(const n in t){const a=nl.get(t[n]);a&&(e??(e=[])).push(a)}return e}function Fa(t,e){if(!t)return e();let n=e;for(const a of t){const o=n;n=()=>_o(a,o)}return n()}function al(t,e){const n=Object.defineProperties({},{...Object.getOwnPropertyDescriptors(t),...Object.getOwnPropertyDescriptors(e),state:{get:()=>Pa(n),enumerable:!0}}),a=ho.get(t);return a&&ho.set(n,a),n}function Pa(t){const{instance:e}=t,n=e.get(),a=ho.get(t);return!a||a.handed?n:(a.base!==n&&(a.base=n,a.state=Fa(a.outers,()=>e.preview(a.options))),a.state??n)}function _o(t,e,n){const a=Pa(t);return a===t.instance.get()&&!n?e(a):t.instance.view(a,()=>e(a),n)}var Ba=new WeakMap,Da=t=>{var e;return!!((e=Ba.get(t))!=null&&e.isConnected)},In=typeof FinalizationRegistry>"u"?void 0:new FinalizationRegistry(t=>t.destroy()),io=new Map,Qo;function rl(t,e){io.set(t,e),Qo??(Qo=setInterval(()=>{for(const[n,a]of io)Da(n)||(io.delete(n),a());io.size||(clearInterval(Qo),Qo=void 0)},1e3))}function sl(t,e,n){const a=as(t).options,o=e.get(),r={};for(const s in o){const l=`default${s[0].toUpperCase()}${s.slice(1)}`;l in a&&n[s]===void 0&&(r[l]=o[s])}return r}var ir=new WeakMap;function il(t){let e=ir.get(t);if(e)return e;const n=ts(t,ds);let a=!1;return e=o=>{if(a=!o,o)return n(o);queueMicrotask(()=>{a&&n(null)})},ir.set(t,e),e}function ll(t,e,n,a){zi(t,n.id);const o={};for(const[s,l]of Object.entries(Jr(t))){const i=us[s];i&&(o[i]=c=>{l(c.nativeEvent),c.nativeEvent.defaultPrevented&&!c.isDefaultPrevented()&&c.preventDefault()})}const r=Si(ba(t,e,a),s=>n[cs[s]??s]!=null);return ss(o,n,el(r),{id:n.id,ref:il(t)})}function cl(t,e,n=[]){const a=Object.keys(t);return a.length===Object.keys(e).length&&a.every(o=>t[o]===e[o]||n.includes(o))}var ea=new WeakMap;function ul(t,e){for(const n in{...t,...e})if(!(typeof t[n]=="function"&&typeof e[n]=="function")&&!Io(t[n],e[n]))return!0;return!1}function dl(t,e,n,a){const{instance:o}=t,[,r]=oe.useReducer(g=>g+1,0),s=o.part(e,n,!0),l=_o(t,g=>({handle:t,around:a,props:n,snapshot:nr(s,n,g),read:new Set,attrs:ba(s,n,g),present:xa(s,n,g),version:Ko(o)}),a),i=new Proxy(l.snapshot,{get(g,b){return typeof b=="string"&&l.read.add(b),g[b]}}),c=oe.useRef(l),u=ho.get(t);u&&!u.handed&&u.pending.add(c);const f=oe.useCallback((g,b=!1)=>{const v=c.current;_o(v.handle,L=>{if(v.read.size){const M=nr(s,v.props,L);for(const x of v.read)if(!pi(M[x],v.snapshot[x]))return v.snapshot=M,!0}const y=xa(s,v.props,L);return y!==v.present?!0:Ko(o)===v.version&&!b?!1:(v.version=Ko(o),y&&!cl(ba(s,v.props,L),v.attrs,g?void 0:Ei(s)))},v.around)&&r()},[o,s]);oe.useLayoutEffect(()=>{var b;const g=s.props!==n&&ul(s.props,n);Ai(s,n),u==null||u.pending.delete(c),s.el&&!Da(o)&&Ba.set(o,s.el),c.current=l,f(!0),g&&((b=ea.get(o))==null||b.forEach(v=>v()))});const m=ki(s,n);return oe.useLayoutEffect(()=>{const g=()=>f(!0,!0);let b=ea.get(o);b||ea.set(o,b=new Set),b.add(g);const v=Ri(s,()=>{Hn!=null&&Hn.pending.has(c)||f(!1)},c.current.props);return()=>{b.delete(g),v()}},[s,m,f]),i}var ta=t=>typeof t=="object"?t.kind:t,lr=(t,e)=>{if(typeof t!="object")return;const[n,a=e]=t.from.split(".");return{slot:n,prop:a}},Mo=t=>t.replace(/(^|-)(\w)/g,(e,n,a)=>a.toUpperCase());function na(t,e){const n={},a={};for(const o in t)(o in e?n:a)[o]=t[o];return[n,a]}var cr=new WeakMap;function Oa(t){let e=cr.get(t);return e||cr.set(t,e={context:oe.createContext(null),provides:new Set,keyed:new Set}),e}function fl({handle:t,children:e}){const{context:n}=Oa(t.primitive),a=oe.useMemo(()=>({handle:t,around:{}}),[t]);return ge.jsx(n.Provider,{value:a,children:e})}function No(t,e,n,a={},o="div"){const r=typeof t=="function"?t:t.primitive,{context:s,provides:l,keyed:i}=Oa(r),c=oe.useContext(s),u=typeof t=="function"?c==null?void 0:c.handle:t;if(!u)throw new Error(`The ${r.name} ${e} part must be used inside its root.`);const{render:f,...m}=a,g=oe.useMemo(()=>({handle:u,around:{}}),[u]),b=(c==null?void 0:c.handle)===u?c:g,v=i.has(e)?{...n,value:n.id}:n,A=l.has(e)?{handle:u,around:{...b.around,[e]:v},shown:{...b.shown,[e]:n}}:b,L=dl(u,e,n,A.shown),y=u.instance.part(e,n,!0);oe.useLayoutEffect(()=>()=>ts(y,ds)(null),[y]);const M=_o(u,w=>{if(!xa(y,n,w))return;const P=is(f),I=oe.isValidElement(P)?P.props.id:void 0,j=I===void 0?m:{...m,id:I};return ll(y,n,j,w)},A.shown),x=M?Zi(o,M,f,L):null;return A===c?x:ge.jsx(s.Provider,{value:A,children:x})}function hl(t,e){const n=as(t),{context:a,provides:o,keyed:r}=Oa(t);for(const[c,u]of Object.entries(n.slots))for(const f in u){const m=lr(u[f],f);m&&o.add(m.slot),ta(u[f])==="key"&&r.add(c)}const s=Mo(t.name??""),l={};function i(c){const[u,f]=na(c,n.options),m=fs(t,u);return e.root?No(m,"root",...na(f,n.slots.root??{}),e.root):ge.jsx(fl,{handle:m,children:c.children})}i.displayName=s,l.Root=i;for(const[c,u]of Object.entries(e)){if(c==="root")continue;const f=n.slots[c]??{},m=Object.keys(f).filter(v=>ta(f[v])==="id"),g=Object.keys(f).find(v=>ta(f[v])==="key"),b=v=>{var M;const[A,L]=na(v,f);v.id!==void 0&&(L.id=v.id);for(const x of m){const w=oe.useId();A[x]??(A[x]=w)}const y=oe.useContext(a);g&&(A.id??(A.id=(M=y==null?void 0:y.handle.api)==null?void 0:M.internal.keyOf(A[g])));for(const x in f){const w=f[x],P=lr(w,x);if(!P||A[x]!==void 0)continue;const I=y==null?void 0:y.around[P.slot];if(!I&&w.required)throw new Error(`<${b.displayName}> must be used inside <${s}${Mo(P.slot)}>.`);A[x]=I==null?void 0:I[P.prop]}return No(t,c,A,L,u)};b.displayName=s+Mo(c),l[Mo(c)]=b}return l}const co=t=>!!t&&t!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(t)&&!/\/\s*0\)$/.test(t);function xn(t,e){const n=[];let a=0,o=0;for(let r=0;r<t.length;r++){const s=t[r];s==="("?a++:s===")"?a--:s===e&&a===0&&(n.push(t.slice(o,r)),o=r+1)}return n.push(t.slice(o)),n.map(r=>r.trim()).filter(Boolean)}const mo=(t,e)=>t.endsWith("%")?e*parseFloat(t)/100:parseFloat(t)||0;function _n(t,e){if(!t)return e/2;const n=/^calc\(([-\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(t);return n?e*Number(n[1])/100+(n[2]==="-"?-1:1)*Number(n[3]):/^-?[\d.]/.test(t)?mo(t,e):t==="left"||t==="top"?0:t==="right"||t==="bottom"?e:e/2}function za(t,e,n){let[a,o,r,s]=xn(t," ");return s?[a==="right"?e-_n(o,e):_n(o,e),r==="bottom"?n-_n(s,n):_n(s,n)]:((a==="top"||a==="bottom"||o==="left"||o==="right")&&([a,o]=[o,a]),[_n(a,e),_n(o,n)])}const ur=new WeakMap;function Xn(t,e=""){const n=ur.get(t);if(n&&n.key===e)return n.ok;let a=!1;try{const o=document.createElement("canvas");o.width=o.height=1;const r=o.getContext("2d",{willReadFrequently:!0});r&&(r.drawImage(t,0,0,1,1),r.getImageData(0,0,1,1),a=!0)}catch{}return ur.set(t,{key:e,ok:a}),a}const oa=new WeakMap;function Ia(t,e){if(t.complete)return t.naturalWidth>0;if(!e)return!1;let n=oa.get(t);if(!n){const a=n=new Set;oa.set(t,a),t.addEventListener("load",()=>{oa.delete(t),a.forEach(o=>o())},{once:!0})}return n.add(e),!1}const ml=t=>{try{const e=new URL(t,location.href);return e.protocol==="data:"||e.protocol==="blob:"||e.origin===location.origin}catch{return!1}},So=new Map;function hs(t){let e=So.get(t);return e||(So.size>200&&So.clear(),e=new Image,ml(t)||(e.crossOrigin="anonymous"),e.decoding="async",e.src=t,So.set(t,e)),e}function dr(t,e,n,a,o,r,s){const l=s.objectFit;let i=o.w,c=o.h;if(l!=="fill"){const g=Math.min(o.w/n,o.h/a),b=l==="cover"?Math.max(o.w/n,o.h/a):l==="none"?1:l==="scale-down"?Math.min(1,g):g;i=n*b,c=a*b}const[u,f]=za(s.objectPosition,o.w-i,o.h-c),m=r>0||i>o.w+.5||c>o.h+.5;m&&(t.save(),t.beginPath(),t.roundRect(o.x,o.y,o.w,o.h,r),t.clip()),t.drawImage(e,o.x+u,o.y+f,i,c),m&&t.restore()}const fr=new WeakMap;let hr=!1;function pl(t,e,n,a,o,r){if(hr)return;const s=`${n}|${r}|${Math.round(a.w)}x${Math.round(a.h)}`;let l=fr.get(e);if(!l||l.key!==s){const i=e.cloneNode(!0),c=[e,...e.querySelectorAll("*")],u=[i,...i.querySelectorAll("*")];c.forEach((m,g)=>{const b=getComputedStyle(m),v=u[g];v.removeAttribute("class"),v.style.fill=b.fill,v.style.stroke=b.stroke,v.style.animation="none"}),i.setAttribute("xmlns","http://www.w3.org/2000/svg"),i.setAttribute("width",String(a.w)),i.setAttribute("height",String(a.h)),i.style.color=n;const f=new Image;f.src=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(i))}`,l={key:s,image:f},fr.set(e,l)}Ia(l.image,o)&&(Xn(l.image)?t.drawImage(l.image,a.x,a.y,a.w,a.h):hr=!0)}function mr(t,e){const n=[];for(const a of t){const o=xn(a," "),r=[];for(;o.length&&/^-?[\d.]+(%|px)$/.test(o[o.length-1]);)r.unshift(o.pop());if(!o.length)continue;const s=o.join(" ").replace(/currentcolor/gi,e);r.length||n.push({color:s,at:null,px:!1});for(const l of r)n.push({color:s,at:parseFloat(l),px:l.endsWith("px")})}return n.length>1?n:null}function gl(t,e){var b;const n=/^url\((['"]?)(.*)\1\)$/.exec(t);if(n)return{kind:"url",src:n[2]};const a=/^(repeating-)?(linear|radial)-gradient\(([\s\S]*)\)$/.exec(t);if(!a)return null;const o=!!a[1],r=xn(a[3],","),s=r[0]??"",l=s.replace(/\bin\s+[\w-]+(\s+\w+\s+hue)?/i,"").trim(),i=l===""&&s!=="";if(a[2]==="linear"){let v=Math.PI,A="",L=i;if(/^to\s/.test(l)){const M=/top/.test(l)?"t":/bottom/.test(l)?"b":"",x=/left/.test(l)?"l":/right/.test(l)?"r":"";M&&x?A=M+x:v={t:0,r:Math.PI/2,b:Math.PI,l:Math.PI*1.5}[M||x]??Math.PI,L=!0}else if(/^-?[\d.]+(deg|grad|rad|turn)$/.test(l)){const M=parseFloat(l);v=l.endsWith("turn")?M*Math.PI*2:l.endsWith("grad")?M*Math.PI/200:l.endsWith("rad")?M:M*Math.PI/180,L=!0}const y=mr(L?r.slice(1):r,e);return y&&{kind:"linear",repeating:o,stops:y,angle:v,corner:A}}const c=i||/^(circle|ellipse|closest-|farthest-|at\s|-?[\d.]+(px|%))/.test(l),[u="",f="center"]=c?l.split(/\s*\bat\s+/):[],m=u.match(/-?[\d.]+(px|%)/g)??[],g=mr(c?r.slice(1):r,e);return g&&{kind:"radial",repeating:o,stops:g,circle:/circle/.test(u)||m.length===1,extent:((b=/(closest|farthest)-(side|corner)/.exec(u))==null?void 0:b[0])??"farthest-corner",size:m,at:f}}const Eo=new Map;function vl(t){const e=t.backgroundImage,n=/currentcolor/i.test(e)?`${e}|${t.color}`:e;let a=Eo.get(n);return a||(Eo.size>300&&Eo.clear(),a=xn(e,",").map(o=>gl(o,t.color)),Eo.set(n,a)),a}function pr(t){const e=/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(t);if(e)return`rgba(${e[1]}, ${e[2]}, ${e[3]}, 0)`;const n=/^([a-z-]+\([^/)]+?)\s*(\/[^)]*)?\)$/.exec(t);return n?`${n[1]} / 0)`:t}function gr(t,e,n,a=1){const o=t.map(u=>u.at===null?null:u.px?u.at/Math.max(e,1e-6):u.at/100);o[0]===null&&(o[0]=0),o[o.length-1]===null&&(o[o.length-1]=1);for(let u=1;u<o.length;u++){if(o[u]===null){let f=u;for(;o[f]===null;)f++;const m=o[u-1],g=Math.max(o[f],m);for(let b=u;b<f;b++)o[b]=m+(g-m)*(b-u+1)/(f-u+1)}o[u]=Math.max(o[u],o[u-1])}let r=[];t.forEach((u,f)=>{const m=o[f],g=t[f-1],b=t[f+1],v=!co(u.color),A=v&&!!g&&co(g.color),L=v&&!!b&&co(b.color);A&&r.push([m,pr(g.color)]),L&&r.push([m,pr(b.color)]),!A&&!L&&r.push([m,u.color])});let s=r[0][0],l=r[r.length-1][0];const i=l-s;if(n&&i>1e-4){const u=Math.floor(-s/i),f=Math.ceil((a-s)/i)-u;if(f>200)return null;const m=r;r=[];for(let g=u;g<u+f;g++)for(const[b,v]of m)r.push([b+g*i,v]);s+=u*i,l=s+f*i}const c=Math.max(l-s,.02/Math.max(e,1e-6));return{from:s,to:s+c,stops:r.map(([u,f])=>[Math.min(1,Math.max(0,(u-s)/c)),f])}}function wl(t,e,n,a){if(e.kind==="linear"){let b=e.angle;if(e.corner){const P=Math.atan2(a,n);b={tr:P,br:Math.PI-P,bl:Math.PI+P,tl:-P}[e.corner]??P}const v=Math.sin(b),A=Math.cos(b),L=Math.abs(n*v)+Math.abs(a*A),y=gr(e.stops,L,e.repeating);if(!y)return;const M=P=>n/2+v*L*(P-.5),x=P=>a/2-A*L*(P-.5),w=t.createLinearGradient(M(y.from),x(y.from),M(y.to),x(y.to));for(const[P,I]of y.stops)w.addColorStop(P,I);t.fillStyle=w,t.fillRect(0,0,n,a);return}const[o,r]=za(e.at,n,a),s=[Math.abs(o),Math.abs(n-o)],l=[Math.abs(r),Math.abs(a-r)],i=e.extent.startsWith("closest")?Math.min:Math.max;let c=i(...s),u=i(...l);if(e.size.length?(c=mo(e.size[0],n),u=e.size[1]?mo(e.size[1],a):c):e.circle?c=u=e.extent.endsWith("corner")?Math.hypot(c,u):i(c,u):e.extent.endsWith("corner")&&(c*=Math.SQRT2,u*=Math.SQRT2),c<.01||u<.01)return;const f=gr(e.stops,c,e.repeating,Math.hypot(Math.max(...s)/c,Math.max(...l)/u));if(!f)return;const m=Math.max(0,c*f.from),g=t.createRadialGradient(0,0,m,0,0,Math.max(c*f.to,m+.001));for(const[b,v]of f.stops)g.addColorStop(b,v);t.save(),t.translate(o,r),t.scale(1,u/c),t.fillStyle=g,t.fillRect(-o,-r*c/u,n,a*c/u),t.restore()}function bl(t,e,n,a,o){const r=vl(e),s=xn(e.backgroundSize,","),l=xn(e.backgroundPosition,","),i=xn(e.backgroundRepeat,",");for(let c=r.length-1;c>=0;c--){const u=r[c];if(!u)continue;let f=null,m=n.w,g=n.h;if(u.kind==="url"){if(f=hs(u.src),!Ia(f,o)||!Xn(f))continue;m=f.naturalWidth,g=f.naturalHeight}const b=s[c%s.length]??"auto";if(b==="cover"||b==="contain"){const R=(b==="cover"?Math.max:Math.min)(n.w/m,n.h/g);m*=R,g*=R}else{const[R="auto",F="auto"]=xn(b," "),D=m/g;R!=="auto"&&(m=mo(R,n.w)),F!=="auto"&&(g=mo(F,n.h)),f&&R!=="auto"&&F==="auto"&&(g=m/D),f&&R==="auto"&&F!=="auto"&&(m=g*D)}if(!(m>=.5&&g>=.5))continue;const[v,A]=za(l[c%l.length]??"0% 0%",n.w-m,n.h-g),L=i[c%i.length]??"repeat",[y,M=y]=L.split(" "),x=L!=="repeat-y"&&y!=="no-repeat",w=L!=="repeat-x"&&M!=="no-repeat",P=n.x+v,I=n.y+A,j=x?Math.floor((a.x-P)/m):0,te=x?Math.floor((a.x+a.w-P-.01)/m):0,re=w?Math.floor((a.y-I)/g):0,B=w?Math.floor((a.y+a.h-I-.01)/g):0;if(!((te-j+1)*(B-re+1)>400))try{for(let R=re;R<=B;R++)for(let F=j;F<=te;F++)t.save(),t.translate(P+F*m,I+R*g),f?t.drawImage(f,0,0,m,g):wl(t,u,m,g),t.restore()}catch{t.restore()}}}function xl(t,e,n,a,o,r,s,l){const i=e.textContent??"";let c=i.replace(/\s+/g," ").trim();if(!c)return;l.selectNodeContents(e);const u=[...l.getClientRects()].filter(M=>M.width>.5);if(!u.some(s))return;const f=n.textTransform;f==="uppercase"?c=c.toLocaleUpperCase(r):f==="lowercase"?c=c.toLocaleLowerCase(r):f==="capitalize"&&(c=c.replace(/(^|\s)(\S)/g,(M,x,w)=>x+w.toUpperCase()));const m=n.direction==="rtl";t.font=`${n.fontStyle} ${n.fontWeight} ${n.fontSize} ${n.fontFamily}`,"letterSpacing"in t&&(t.letterSpacing=n.letterSpacing==="normal"?"0px":n.letterSpacing),t.direction=m?"rtl":"ltr",t.textAlign="left",t.fillStyle=n.color,t.textBaseline="alphabetic";const g=t.measureText("Hgİş"),b=g.fontBoundingBoxAscent,v=g.fontBoundingBoxDescent,A=t.measureText(" ").width,L=c.split(" ");let y=0;u.forEach((M,x)=>{let w="";if(x===u.length-1)w=L.slice(y).join(" ");else for(;y<L.length;){const j=w?`${w} ${L[y]}`:L[y];if(w&&t.measureText(j).width>M.width+1)break;w=j,y++}if(!w||!s(M))return;const P=x===0&&!m&&/^\s/.test(i)&&M.width-t.measureText(w).width>A*.5?A:0,I=M.top-o+(M.height-(b+v))/2+b;t.fillText(w,M.left-a+P,I)})}let vn;function yl(t,e,n,a){const o=t.getTransform(),r=o.a,s=o.d,l=Math.max(0,Math.floor(e.x*r+o.e)),i=Math.max(0,Math.floor(e.y*s+o.f)),c=Math.min(t.canvas.width,Math.ceil((e.x+e.w)*r+o.e))-l,u=Math.min(t.canvas.height,Math.ceil((e.y+e.h)*s+o.f))-i;if(c<1||u<1)return;const f=Math.ceil(a*r*3);vn??(vn=document.createElement("canvas")),vn.width=c+2*f,vn.height=u+2*f;const m=vn.getContext("2d");m&&(m.imageSmoothingEnabled=!1,m.drawImage(t.canvas,l,i,c,u,f,f,c,u),m.drawImage(vn,f,f,1,u,0,f,f,u),m.drawImage(vn,f+c-1,f,1,u,f+c,f,f,u),m.drawImage(vn,0,f,c+2*f,1,0,0,c+2*f,f),m.drawImage(vn,0,f+u-1,c+2*f,1,0,f+u,c+2*f,f),t.save(),t.beginPath(),t.roundRect(e.x,e.y,e.w,e.h,n),t.clip(),t.setTransform(1,0,0,1,0,0),t.globalAlpha=1,t.clearRect(l,i,c,u),t.filter=`blur(${a*r}px)`,t.drawImage(vn,l-f,i-f),t.restore())}function Ml(t,e){const n=t.position!=="static",a=(n||e)&&t.zIndex!=="auto"&&parseInt(t.zIndex,10)||0;return a?[a<0?0:3,a]:[n||t.opacity!=="1"||t.transform!=="none"||t.filter!=="none"||t.isolation==="isolate"||(t.backdropFilter||"none")!=="none"?2:1,0]}function Sl(t,e){if(!t||t==="none")return null;const n=/^path\((?:[a-z-]+\s*,\s*)?["'](.*)["']\)$/s.exec(t);if(n){const v=new Path2D;return v.addPath(new Path2D(n[1]),new DOMMatrix().translate(e.x,e.y)),v}const a=/^inset\((.*)\)$/s.exec(t);if(!a)return null;const[o,r=""]=a[1].split(/\s+round\s+/),s=(v,A)=>v.endsWith("%")?parseFloat(v)/100*A:parseFloat(v)||0,l=o.trim().split(/\s+/),i=s(l[0],e.h),c=s(l[1]??l[0],e.w),u=s(l[2]??l[0],e.h),f=s(l[3]??l[1]??l[0],e.w),m=Math.max(0,e.w-f-c),g=Math.max(0,e.h-i-u),b=new Path2D;return b.roundRect(e.x+f,e.y+i,m,g,Math.min(r?s(r.trim().split(/\s+/)[0],Math.min(m,g)):0,m/2,g/2)),b}const El=["Top","Right","Bottom","Left"],Nn=(t,e)=>[2*t[0]-e[0],2*t[1]-e[1]],vr=t=>t.width<=0||t.height<=0||t.width<=1&&t.height<=1;let oo;function kl(t){if((oo==null?void 0:oo.of)===t)return oo.is;let e;try{e=Intl.getCanonicalLocales(t)[0]}catch{}return oo={of:t,is:e},e}function Go(t,e,n){const{origin:a,region:o,pinnedIn:r,skip:s,onStale:l,cacheKey:i=document.documentElement.className,found:c}=n,u=a.left,f=a.top,m=[],g=y=>!o||y.right>o.left&&y.left<o.right&&y.bottom>o.top&&y.top<o.bottom,b=kl(document.documentElement.lang),v=document.createRange(),A=(y,M,x=!1,w=getComputedStyle(y),P)=>{if(s!=null&&s(y)||w.display==="none"||w.visibility==="hidden")return;const I=M*Number(w.opacity);if(I<.01)return;if(!x&&y!==e&&(w.position==="fixed"||w.position==="sticky")){m.push({element:y,opacity:M}),c==null||c.pinned.push(y);return}const j=()=>{const R=/flex|grid/.test(w.display),F=[];if(w.contentVisibility==="hidden")return;const D=y instanceof HTMLDetailsElement&&!y.open?y.querySelector(":scope > summary"):void 0;for(const z of y.childNodes){if(D!==void 0&&z!==D)continue;if(!(z instanceof Element)){F.push({node:z,childStyle:null,layer:1,z:0});continue}const N=getComputedStyle(z);let X;if(N.position!=="fixed"&&N.position!=="sticky"&&N.display!=="contents"&&(X=z.getBoundingClientRect(),vr(X)||!g(X)))continue;const[V,$]=Ml(N,R);F.push({node:z,childStyle:N,layer:V,z:$,rect:X})}F.sort((z,N)=>z.layer-N.layer||z.z-N.z);for(const{node:z,childStyle:N,rect:X}of F)N?A(z,I,!1,N,X):z.nodeType===Node.TEXT_NODE&&(t.globalAlpha=I,xl(t,z,w,u,f,b,g,v))};if(w.display==="contents"){j();return}const te=P??y.getBoundingClientRect();if(vr(te)||!g(te))return;if(c){if(x)c.touched=!0;else if(!c.loose){const R=y.style;c.loose=w.animationName!=="none"||w.backgroundImage!=="none"&&w.backgroundAttachment.includes("fixed")||!!R&&!!(R.transform||R.translate||R.rotate||R.scale)}}const re={x:te.left-u,y:te.top-f,w:te.width,h:te.height},B=Sl(w.clipPath,re);B&&(t.save(),t.clip(B));try{L(y,w,te,re,I,j)}finally{B&&t.restore()}},L=(y,M,x,w,P,I)=>{const j=Math.min(parseFloat(M.borderTopLeftRadius)||0,x.width/2,x.height/2),te=/blur\(([\d.]+)px\)/.exec(M.backdropFilter);te&&yl(t,w,j,Number(te[1])),t.globalAlpha=P;const re=M.backgroundClip!=="text";if(re&&co(M.backgroundColor)&&(t.beginPath(),t.roundRect(w.x,w.y,w.w,w.h,j),t.fillStyle=M.backgroundColor,t.fill()),re&&M.backgroundImage!=="none"){const R={...w};o&&(R.x=Math.max(w.x,o.left-u),R.y=Math.max(w.y,o.top-f),R.w=Math.min(w.x+w.w,o.right-u)-R.x,R.h=Math.min(w.y+w.h,o.bottom-f)-R.y);const F=M.backgroundAttachment.includes("fixed")?{x:-u,y:-f,w:innerWidth,h:innerHeight}:w;t.save(),t.beginPath(),t.roundRect(w.x,w.y,w.w,w.h,j),t.clip(),bl(t,M,F,R,l),t.restore()}if(M.borderWidth!=="0px"){const R=El.map(ie=>({width:parseFloat(M[`border${ie}Width`])||0,line:M[`border${ie}Style`],color:M[`border${ie}Color`]})),[F,D,z,N]=R.map(ie=>ie.width),X=R.every(ie=>ie.width===F&&ie.line===R[0].line&&ie.color===R[0].color),V=[[w.x,w.y],[w.x+w.w,w.y],[w.x+w.w,w.y+w.h],[w.x,w.y+w.h]],$=[[w.x+N,w.y+F],[w.x+w.w-D,w.y+F],[w.x+w.w-D,w.y+w.h-z],[w.x+N,w.y+w.h-z]];R.forEach(({width:ie,line:Pe,color:Ue},Z)=>{if(!(!(ie>0)||Pe==="none"||!co(Ue)||X&&Z>0)){if(t.save(),t.beginPath(),X)t.roundRect(w.x+ie/2,w.y+ie/2,w.w-ie,w.h-ie,Math.max(0,j-ie/2));else{const[fe,ze,T,ve]=[V[Z],V[(Z+1)%4],$[(Z+1)%4],$[Z]];j>0&&(t.roundRect(w.x,w.y,w.w,w.h,j),t.clip(),t.beginPath());for(const[Se,Be]of[Nn(fe,ve),Nn(ze,T),Nn(T,ze),Nn(ve,fe)])t.lineTo(Se,Be);t.clip(),t.beginPath();const ye=[(fe[0]+ve[0])/2,(fe[1]+ve[1])/2],Ne=[(ze[0]+T[0])/2,(ze[1]+T[1])/2];t.moveTo(...Nn(ye,Ne)),t.lineTo(...Nn(Ne,ye))}t.lineWidth=ie,t.strokeStyle=Ue,t.setLineDash(Pe==="dashed"?[4,3]:[]),t.stroke(),t.restore()}})}if(y instanceof SVGSVGElement){pl(t,y,M.color,w,l,i);return}if(y instanceof HTMLCanvasElement){y.width&&y.height&&Xn(y)&&t.drawImage(y,w.x,w.y,w.w,w.h);return}if(y instanceof HTMLImageElement){const R=y.currentSrc||y.src;if(!R)return;const F=y.complete&&y.naturalWidth&&Xn(y,R)?y:hs(R);Ia(F,l)&&Xn(F,R)&&dr(t,F,F.naturalWidth,F.naturalHeight,w,j,M);return}if(y instanceof HTMLVideoElement){y.readyState>=2&&y.videoWidth&&Xn(y,y.currentSrc)&&dr(t,y,y.videoWidth,y.videoHeight,w,j,M);return}const B=y!==e&&M.overflow!=="visible"&&y!==document.body&&y!==document.documentElement;B&&(t.save(),t.beginPath(),t.roundRect(w.x,w.y,w.w,w.h,j),t.clip()),I(),B&&t.restore()};A(e,1);for(let y=0;y<m.length;y++){if(r){const M=m[y].element.getBoundingClientRect();if(!(M.right>r.left&&M.left<r.right&&M.bottom>r.top&&M.top<r.bottom))continue}A(m[y].element,m[y].opacity,!0)}t.globalAlpha=1}function ms(t,e,n,a,o){Go(t,e,{...o,origin:n,region:{left:n.left-a,top:n.top-a,right:n.left+n.width+a,bottom:n.top+n.height+a}})}function Ft(t,e,{omega:n,zeta:a},o){const r=t.x-e;if(a>.9995){const i=t.v+n*r,c=Math.exp(-n*o);t.x=e+(r+i*o)*c,t.v=(t.v-n*i*o)*c}else{const i=n*Math.sqrt(1-a*a),c=(t.v+a*n*r)/i,u=Math.exp(-a*n*o),f=Math.cos(i*o),m=Math.sin(i*o),g=(r*f+c*m)*u;t.x=e+g,t.v=u*i*(c*f-r*m)-a*n*g}const s=Math.max(1,Math.abs(e)),l=Math.abs(t.x-e)<5e-4*s&&Math.abs(t.v)<.005*s;return l&&(t.x=e,t.v=0),!l}const uo={amount:3.55,stack:3,select:.45,selectReach:1.6,selectSpread:1.2,selectLeave:.5,reach:1.65,spread:3,hold:.2,riseSpeed:60,fadeSpeed:5.5,spreadSpeed:5,cover:.9,coverUntil:.1,coverFadeSpeed:10,halo:.35},Xe={line:1,band:.7,depth:.58,fall:1,soft:1,gain:1.8,dim:.65,under:.08,underFull:.24,reach:.55,reachMin:24,reachMax:96,near:.25,mid:.35,far:.4,bounce:.6,tint:1},Ma={...uo,reach:.7,spread:.7,riseSpeed:24,coverUntil:.5},Tl={hold:.05,riseSpeed:90,fadeSpeed:11,spreadSpeed:10};({...uo});({...Ma});const dn={strength:.3,strengthDark:.16,press:1,size:.9,sizeMin:36,sizeMax:180,rise:.24,riseBounce:.2,fade:.42},Vt={press:{omega:16,zeta:.6},hoverX:{omega:17,zeta:.42},hoverY:{omega:12,zeta:.34},dropletOut:{omega:5,zeta:.72},dropletIn:{omega:13,zeta:.7},budBody:{omega:9,zeta:.6},budOut:{omega:10.8,zeta:.75},budIn:{omega:31.46,zeta:1},slide:{omega:14,zeta:.75},drag:{omega:40,zeta:.999}},ct={smallUntil:72,smallReach:4,smallReachPerPx:.15,reach:3,reachPerPx:.04,reachMax:10,resistance:.55,follow:.18,followPerPx:5e-4,release:.5,releaseBounce:.42,stretch:.5,stretchPerSpeed:7e-5,stretchPerDrift:5e-5,smallStretchMax:.2,stretchMax:.12,driftIn:12,driftOut:10},yn={on:!0,reach:1.2,reachMin:2,reachMax:6,light:.07,lightFade:1};function ps(t){return Math.min(Math.max(yn.reach*t,yn.reachMin),Math.max(yn.reachMin,yn.reachMax))}const fn={wait:.117,lead:.05,stagger:.02,from:.5,seed:.35,grown:.55,grownStep:.05,overshoot:.06,softness:.26},aa=new WeakSet,Rl=new Set;function Mu(t){typeof document<"u"&&(document.documentElement.dataset.glassTempo="quick"),Rl.forEach(e=>e())}const gs=`[data-glass-tempo=quick]{--glass-swap-time:.25s;--glass-swap-ease:cubic-bezier(0.23,1,0.32,1);--glass-letter-time:.25s;--glass-letter-ease:cubic-bezier(0.23,1,0.32,1)}
[data-glass-tempo=default]{--glass-swap-time:.38s;--glass-swap-ease:cubic-bezier(.2,.8,.2,1);--glass-letter-time:.4s;--glass-letter-ease:ease-out}`;function wr(t,e,n=.55){return e>0?Math.sign(t)*e*(1-1/(Math.abs(t)*n/e+1)):0}const Ze=(t,e,n)=>t+(e-t)*n,K=(t,e=0,n=1)=>Math.max(e,Math.min(n,t)),hn=(t,e,n)=>{const a=K((n-t)/(e-t));return a*a*(3-2*a)},Un=(t,e,n)=>[Ze(t[0],e[0],n),Ze(t[1],e[1],n),Ze(t[2],e[2],n)],Al=t=>`rgb(${Math.round(t[0]*255)} ${Math.round(t[1]*255)} ${Math.round(t[2]*255)})`,Cl=t=>!!t&&t!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(t)&&!/\/\s*0\)$/.test(t);function Ho(t){for(let e=t;e;e=e.parentElement){const n=getComputedStyle(e).backgroundColor;if(Cl(n))return n}return getComputedStyle(document.documentElement).colorScheme.includes("dark")?"black":"white"}const lo=120,br=["uDrops[0]","uDrops[1]","uDrops[2]","uDrops[3]"],Ll=`#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`,Fl=`#version 300 es
precision highp float;
uniform vec2 uSize, uCenter, uHalf, uLightDir;
uniform float uUnit, uDevicePx, uRadius, uBevel, uBodyX, uBand, uFieldRadius;
// The body's four corners, where they differ (GlassLens.corners): top left, top right, bottom
// right, bottom left. uCorners is their radius, uFieldCorners the radius the bend follows at each
// (as uRadius and uFieldRadius, which all four equal on every other glass).
uniform vec4 uCorners, uFieldCorners;
uniform vec3 uDrop;
// More droplets (GlassLens.droplets), four at most: centre, radius, bridge softness.
uniform vec4 uDrops[4];
uniform float uDropCount;
uniform vec4 uBlob;
uniform vec2 uBlobShape, uBlobNeck, uBlobFade;
uniform float uRim, uCaustic, uInner, uTopRefl, uTopBase, uRimWidth, uFresnel;
uniform float uShadow, uShadowSoft, uShadowOffset, uShadowFlush;
uniform float uLightMix, uEdgeClear;
uniform vec3 uSurface, uColor, uBorder;
uniform float uBorderWidth, uBorderAlpha;
// An outline (GlassLens.outline): its colour and opacity, and its width.
uniform vec4 uOutline;
uniform float uOutlineWidth;
uniform sampler2D uBack, uFront;
uniform float uTextured, uRefract, uMag, uDisp, uBlurCenter, uBlurEdge, uBlurShift, uFrost, uFrostBlur, uFrostMix;
uniform float uFrostEdge, uSaturation, uBendCurve, uEdgeBand;
uniform vec2 uRadial;
uniform vec4 uBezel;
uniform float uBezelShine;
uniform vec4 uGlow;
uniform vec2 uGlowHalo;
uniform float uGlowBlob;
uniform vec4 uLight;
uniform vec4 uBlobMat;
uniform vec4 uBlobLine;
uniform vec4 uBlobLook;
// The frost of large glass, worked out beforehand at a fraction of the size (FROST_PASS in the
// engine). uFrostPass.x: 0 = no such picture, the frost is worked out here as ever; 1 = this draw
// is that picture; 2 = this draw reads it. Then how many pixels one of its texels covers each
// way, and 1 / (that x the picture's size), to find a pixel in it.
uniform sampler2D uFrostPic;
uniform vec4 uFrostPass;
// How many halvings smaller the picture of the page was painted (BACK_SKIP in the engine): its
// mip levels are read that many lower.
uniform float uBackSkip;
uniform float uCssPx;
uniform sampler2D uAround;
uniform vec4 uAroundBox;
uniform float uAroundScale, uReach;
uniform vec4 uMirror, uSeen;
uniform vec2 uBounce;
uniform float uFall, uSoft;
uniform vec2 uUnder;
// The glass this one melts into (COHESION), up to four, in this glass's design units. uNear: centre
// (from the lens centre) and half size. uNearShape: corner radius, the radius its bend follows (as
// uFieldRadius), the bridge's softness, bevel. What the two share across the bridge: uNearTint
// (tint colour and how much of it covers clear glass, or the colour of tinted glass), uNearLine
// (rim line colour and opacity), uNearLook (bend, 1 = clear, rim line width, cursor light angle),
// uNearShade (shadow, its softness and offset, its design unit in this glass's), uNearMirror (as
// uMirror.z, uReach and uSoft, and how much it mirrors, × this glass's) and the light of a press,
// uNearGlow and uNearLight (as uGlow and uLight).
// uNearPair: 1 = that glass's canvas lies over this one's; how joined the two are (0 = apart, 1 =
// the bridge between them has some body: the light of a press on either fills both).
uniform float uNearCount;
uniform vec4 uNear[4], uNearShape[4], uNearTint[4], uNearLine[4], uNearLook[4], uNearShade[4], uNearMirror[4], uNearGlow[4], uNearLight[4];
uniform vec2 uNearPair[4];
// How far the light of a press runs into the glass it reaches before it has faded (× its half height).
uniform float uNearFade;
out vec4 outColor;

// design units -> texture uv (textures are uploaded flipped: top row at v = 1)
vec2 toUv(vec2 d) {
  vec2 q = d * uUnit;
  return clamp(vec2(q.x / uSize.x, 1.0 - q.y / uSize.y), vec2(0.0005), vec2(0.9995));
}
vec3 backdrop(vec2 st, float lod) {
  vec4 c = textureLod(uBack, st, max(lod - uBackSkip, 0.0));
  return c.rgb + (1.0 - c.a) * uSurface;
}
// What surrounds the glass (GlassLens.reflection), at a point of the canvas in design units and
// blurred over spread. Where the picture is empty, or there is none, it is the surface colour.
vec3 around(vec2 d, float spread) {
  vec2 st = clamp((d - uAroundBox.xy) / uAroundBox.zw, vec2(0.002), vec2(0.998));
  vec4 c = textureLod(uAround, vec2(st.x, 1.0 - st.y), log2(max(spread * uAroundScale, 1.0)));
  return c.rgb + (1.0 - c.a) * uSurface;
}
// Frosted glass: the backdrop under a gaussian blur of deviation sigma (design units),
// gathered from 32 taps on a golden-angle spiral out to 2.5 deviations. Each tap reads a
// mip about as wide as the gap between taps, so the frost stays smooth while the backdrop moves.
vec3 frosted(vec2 p, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    float w = exp(-0.5 * r * r / (sigma * sigma));
    sum += backdrop(toUv(p + r * vec2(cos(a), sin(a))), lod) * w;
    total += w;
  }
  return sum / total;
}
// The sharp bend: the backdrop at p pushed by bend, its colours split slightly.
vec3 bent(vec2 p, vec2 bend, float split, float lod) {
  return vec3(
    backdrop(toUv(p + bend * (1.0 + split)), lod).r,
    backdrop(toUv(p + bend), lod).g,
    backdrop(toUv(p + bend * (1.0 - split)), lod).b);
}
float roundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// The body: a rounded box with a radius of its own in each corner. (The four distances agree
// where the quadrants meet: away from a corner, a rounded box does not depend on its radius.)
float bodyRect(vec2 p, vec4 r) {
  return roundRect(p, uHalf, p.x < 0.0 ? (p.y < 0.0 ? r.x : r.w) : (p.y < 0.0 ? r.y : r.z));
}
float melt(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0);
  return mix(a, b, h) - k * h * (1.0 - h);
}
// The glass shape: a pill body, smoothly unioned with a separating droplet.
float bodyShape(vec2 p) {
  float body = bodyRect(p - vec2(uBodyX, 0.0), uCorners);
  if (uDrop.y > 0.0) {
    float d = length(p - vec2(uDrop.x, 0.0)) - uDrop.y;
    float k = max(uDrop.z, 1e-3);
    float h = clamp(0.5 + 0.5 * (d - body) / k, 0.0, 1.0);
    body = mix(d, body, h) - k * h * (1.0 - h);
  }
  // A row of droplets: each melts into the body and the droplets before it, so they leave as a chain.
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uDropCount) break;
    body = melt(length(p - uDrops[i].xy) - uDrops[i].z, body, max(uDrops[i].w, 1e-3));
  }
  return body;
}
// ...and with the optional second box (uBlobShape.y = its bridge softness, 0 = none).
float blobSoft(vec2 p) {
  float k = uBlobShape.y;
  if (uBlobNeck.y > 0.0) {
    float n = (p.x - uBlobNeck.x) / uBlobNeck.y;
    // A peaked falloff: as the softness drops, the bridge thins into a thread before it breaks.
    k *= exp(0.2 - sqrt(n * n + 0.04));
  }
  // On a small body the bridge belongs to the side that faces the second box: towards the far
  // edge the softness fades out (uBlobFade: how much, and how far in), or it raises a ridge there.
  if (uBlobFade.x > 0.0) {
    float back = smoothstep(-uHalf.y, -uHalf.y + 2.0 * uHalf.y * max(uBlobFade.y, 0.01), p.y * sign(uBlob.y));
    k *= mix(1.0, back, uBlobFade.x);
  }
  return max(k, 1e-3);
}
// The glass's own shape: the body, its droplet and its blob.
float selfShape(vec2 p) {
  float s = bodyShape(p);
  if (uBlobShape.y <= 0.0) return s;
  return melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), s, blobSoft(p));
}
// A glass this one melts into (COHESION): a rounded box.
float nearBox(int i, vec2 p) {
  return roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].x);
}
// The shape: its own, melted into every glass within reach.
float shape(vec2 p) {
  float s = selfShape(p);
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    s = melt(nearBox(i, p), s, max(uNearShape[i].z, 1e-3));
  }
  return s;
}
// What casts the drop shadow: the body alone once a blob has a glass of its own.
float caster(vec2 p) {
  return uBlobShape.y > 0.0 && uBlobLine.z > 0.5 ? bodyShape(p) : shape(p);
}
// The body with corners at least as round as the bend is deep (see uBand in main).
float field(vec2 p) {
  float f = bodyRect(p - vec2(uBodyX, 0.0), uFieldCorners);
  if (uBlobShape.y > 0.0) f = melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), f, blobSoft(p));
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    f = melt(roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].y), f, max(uNearShape[i].z, 1e-3));
  }
  return f;
}
// The reference darkens linear colour; on sRGB values the same factor is k^(1/2.2).
float dim(float k) { return pow(clamp(k, 0.0, 1.0), 1.0 / 2.2); }
vec3 dim(vec3 k) { return pow(clamp(k, 0.0, 1.0), vec3(1.0 / 2.2)); }
float height(vec2 p, float bevel) {
  float t = pow(clamp(-shape(p) / bevel, 0.0, 1.0), 1.0 / 1.4);
  return sqrt(1.0 - (1.0 - t) * (1.0 - t));
}
// Radial bend (the SVG card's): towards the centre, strongest at the rim, fading over the
// half size. uRadial is the full bend per axis (design units); uEdgeBand / 0.35 = bendDepth.
float radialRatio(float d) {
  return clamp(1.0 - abs(d) / (min(uHalf.x, uHalf.y) * uEdgeBand / 0.35), 0.0, 1.0);
}
// d = shape(q): the caller has it already.
vec2 radialBend(vec2 q, float d) {
  vec2 c = q - vec2(uBodyX, 0.0);
  float k = pow(radialRatio(d), uBendCurve) * smoothstep(1.5 * uCssPx, -0.5 * uCssPx, d);
  return -c / max(length(c), 1e-4) * k * uRadial;
}
// Frost after the bend: every tap is bent on its own, and taps outside the glass are left
// out (the SVG filter saw nothing beyond the card), so the rim keeps its colour.
vec3 frostedRadial(vec2 q, float dq, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    vec2 t = q + r * vec2(cos(a), sin(a));
    // One shape per tap: it masks the tap and bends it.
    float dt = shape(t);
    float w = exp(-0.5 * r * r / (sigma * sigma)) * step(dt, 0.0);
    sum += backdrop(toUv(uCenter + t + radialBend(t, dt)), lod) * w;
    total += w;
  }
  return total > 1e-4 ? sum / total : backdrop(toUv(uCenter + q + radialBend(q, dq)), lod);
}
// How much of the frost this deep in the glass is read from the picture (0 = worked out here).
// Within four of the picture's texels of the rim it is worked out in full: it changes too fast
// there for a smaller picture. The picture fades in over the inner half of that band.
float frostDeep(float d) {
  if (uFrostPass.x < 1.5) return 0.0;
  float band = 4.0 * uFrostPass.y * uDevicePx;
  return 1.0 - smoothstep(-band, -0.5 * band, d);
}
vec3 frostPicture() {
  return texture(uFrostPic, gl_FragCoord.xy * uFrostPass.zw).rgb;
}

void main() {
  // The frost's own pass draws one texel for every uFrostPass.y pixels each way, and a little
  // past the rim, so that a pixel on the rim finds its neighbours in the picture.
  bool pre = uFrostPass.x > 0.5 && uFrostPass.x < 1.5;
  vec2 fc = pre ? gl_FragCoord.xy * uFrostPass.y : gl_FragCoord.xy;
  float frostReach = pre ? 1.0 + 2.0 * uFrostPass.y * uDevicePx : 1.0;
  vec2 px = vec2(fc.x, uSize.y - fc.y);
  vec2 local = px / uUnit - uCenter;
  float dist = shape(local);

  // Melted into other glass (COHESION), both canvases draw one body: each its own side of the line
  // where the two glasses are as near (side: how much nearer the nearest neighbour is here). What
  // the look depends on is shared across the bridge: a neighbour takes r / (1 + Σ r) of it, none
  // deep in this glass, half on that line, all of it deep in its own glass. Both canvases work out
  // the same values on the line, so it does not show. Without neighbours, each is this glass's own.
  float side = -1.0;
  float share = 1.0;
  float mine = dist;
  float nearTotal = 1.0;
  float nearT[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float nearD[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float scale = 1.0;
  float bevel = uBevel;
  float refract = uRefract;
  float blurShift = uBlurShift;
  float shadowAmount = uShadow;
  float shadowSoft = uShadowSoft;
  float shadowOffset = uShadowOffset;
  float ny = local.y / uHalf.y;
  float nx = (local.x - uBodyX) / uHalf.x;
  float ly = local.y;
  vec2 lightDir = uLightDir;
  vec3 lineColor = uBorder;
  float lineAlpha = step(1e-4, uBorderWidth) * uBorderAlpha;
  float lineWidth = uBorderWidth;
  vec3 mirrorShape = vec3(uMirror.z, uReach, uSoft);
  float glowNear = 0.0;
  float lightNear = 0.0;
  float ownLight = 1.0;
  if (uNearCount > 0.0) {
    mine = selfShape(local);
    float nearest = 1e9;
    float sumScale = 1.0;
    float sumBevel = uBevel;
    float sumRefract = uRefract;
    vec3 sumShadow = vec3(uShadow, uShadowSoft, uShadowOffset);
    vec3 sumPlace = vec3(ny, nx, ly);
    vec2 sumDir = uLightDir;
    vec3 sumLine = uBorder * lineAlpha;
    float sumAlpha = lineAlpha;
    float sumWidth = uBorderWidth * lineAlpha;
    vec3 sumMirror = mirrorShape;
    float apartAll = 0.0;
    float glowJoined = 0.0;
    float lightJoined = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float d = nearBox(i, local);
      nearD[i] = d;
      nearest = min(nearest, d);
      // How far this point has gone over to the neighbour: 0 to 1 across the bridge's softness.
      float t = clamp(0.5 + (mine - d) / max(uNearShape[i].z, 1e-3), 0.0, 1.0);
      nearT[i] = t;
      float r = t / max(1.0 - t, 1e-4);
      nearTotal += r;
      vec4 n = uNear[i];
      sumScale += r * uNearShade[i].w;
      sumBevel += r * uNearShape[i].w;
      sumRefract += r * uNearLook[i].x;
      sumShadow += r * uNearShade[i].xyz;
      sumPlace += r * vec3((local.y - n.y) / n.w, (local.x - n.x) / n.z, local.y - n.y);
      sumDir += r * vec2(cos(uNearLook[i].w), sin(uNearLook[i].w));
      float a = uNearLine[i].w;
      sumLine += r * a * uNearLine[i].rgb;
      sumAlpha += r * a;
      sumWidth += r * a * uNearLook[i].z;
      sumMirror += r * uNearMirror[i].xyz;
      // The light of a press on either glass: shared like the rest while they are apart, and all of
      // it everywhere once they are joined, so it runs on through the whole body.
      // ...fading as it goes deeper into this glass from the line between them, as a reflection would.
      float join = uNearPair[i].y * exp(-max(d - mine, 0.0) / max(uHalf.y * uNearFade, 0.5));
      float apart = r * (1.0 - join);
      apartAll += apart;
      vec2 gd = (local - uNearGlow[i].xy) / max(uNearGlow[i].z, 1.0);
      float glow = uNearGlow[i].w * exp(-dot(gd, gd));
      float light = uNearLight[i].w * max(1.0 - length(local - uNearLight[i].xy) / max(uNearLight[i].z, 1e-3), 0.0);
      glowNear += apart * glow;
      lightNear += apart * light;
      glowJoined += join * glow;
      lightJoined += join * light;
    }
    side = mine - nearest;
    share = clamp(0.5 - side / (4.0 * uDevicePx), 0.0, 1.0);
    // Lengths built into the look (in design units) follow the shared design unit.
    scale = sumScale / nearTotal;
    bevel = sumBevel / nearTotal;
    refract = sumRefract / nearTotal;
    blurShift = uBlurShift + log2(max(scale, 1e-3));
    shadowAmount = sumShadow.x / nearTotal;
    shadowSoft = sumShadow.y / nearTotal;
    shadowOffset = sumShadow.z / nearTotal;
    ny = sumPlace.x / nearTotal;
    nx = sumPlace.y / nearTotal;
    ly = sumPlace.z / nearTotal;
    if (dot(sumDir, sumDir) > 1e-6) lightDir = normalize(sumDir);
    lineAlpha = sumAlpha / nearTotal;
    if (sumAlpha > 1e-4) {
      lineColor = sumLine / sumAlpha;
      lineWidth = sumWidth / sumAlpha;
    }
    mirrorShape = sumMirror / nearTotal;
    glowNear = glowNear / nearTotal + glowJoined;
    lightNear = lightNear / nearTotal + lightJoined;
    ownLight = 1.0 - apartAll / nearTotal;
  }

  // Drop shadow: tight + ambient, kept near the glass, faded before the canvas edge.
  float vFade = smoothstep(-0.1, 0.9, ny) * 0.92 + 0.08;
  // (uShadowFlush: the shadow is whole from the edge on, with no lighter band between it and the glass.)
  float outside = mix(smoothstep(-4.0 * scale, 14.0 * scale, dist), 1.0, uShadowFlush);
  float near = 1.0 - smoothstep(-6.0 * scale, shadowSoft, caster(local - vec2(0.0, shadowOffset)));
  float far = 1.0 - smoothstep(-10.0 * scale, shadowSoft * 1.5, caster(local - vec2(0.0, shadowOffset * 1.6)));
  float border = min(min(px.x, px.y), min(uSize.x - px.x, uSize.y - px.y));
  float sh = clamp((near + far) * shadowAmount * vFade * outside, 0.0, 0.85) * smoothstep(0.0, 14.0, border);
  vec4 outsideCol = vec4(0.0, 0.0, 0.0, 1.0 - dim(1.0 - sh));

  // Glow (see below): its strength here. It stays inside the glass unless a halo is asked for
  // (uGlowHalo: 1 = around the body, 2 = around the blob; and how much).
  float glowAt = 0.0;
  if (uGlow.w > 0.0) {
    vec2 gd = (local - uGlow.xy) / max(uGlow.z, 1.0);
    glowAt = uGlow.w * exp(-dot(gd, gd));
    if (uGlowHalo.x > 0.5) {
      // Past that edge it brightens the page the same way: the page's own colour at its
      // brightest, laid over just thick enough to lift the surface colour to L^(1 / (1 + halo)).
      float edgeDist = uGlowHalo.x > 1.5 ? roundRect(local - uBlob.xy, uBlob.zw, uBlobShape.x) : bodyRect(local - vec2(uBodyX, 0.0), uCorners);
      float halo = glowAt * uGlowHalo.y * exp(-max(edgeDist, 0.0) / 28.0) * smoothstep(0.0, 14.0, border);
      float pageL = max(dot(uSurface, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
      float pageMax = max(max(uSurface.r, uSurface.g), uSurface.b);
      float cover = clamp((pow(pageL, 1.0 / (1.0 + halo)) / pageL - 1.0) * pageMax / max(1.0 - pageMax, 1e-3), 0.0, 1.0);
      outsideCol = vec4(uSurface / max(pageMax, 1e-3) * cover, cover + outsideCol.a * (1.0 - cover));
    }
  }

  // Outside the glass the shadow (and the halo) is the whole pixel: about half of every canvas
  // stops here, before the bevel, the bend and the light are worked out.
  float aa = max(fwidth(dist), 1e-4);
  float mask = 1.0 - smoothstep(-aa, aa, dist);
  // Past the line, the neighbour's own canvas draws the body: here only this glass's share of the
  // shadow the two cast together. Along the line the two canvases cross-fade over a few px: the
  // one beneath draws its glass a little past the line, and the one above fades in over it, so
  // what little the two pictures differ by (each blurs its own picture of the page) does not show
  // as a line. cover: how much of the glass this canvas draws here.
  float cover = 1.0;
  if (uNearCount > 0.0) {
    outsideCol *= share;
    float fade = 4.0 * uCssPx;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float s = mine - nearD[i];
      if (uNearPair[i].x > 0.5) cover *= step(s, fade + 2.0 * uDevicePx);
      else cover *= smoothstep(fade, -fade, s);
    }
    if (cover <= 0.0 && !pre) {
      outColor = outsideCol * (1.0 - mask);
      return;
    }
  }
  if (mask <= 0.0 && !pre) {
    outColor = outsideCol;
    return;
  }

  // The lighting belongs to the body. A melted blob takes none of it (no reflection, inner
  // shading, rim light or caustic): its face stays flat, and the light fades out where it begins.
  float lit = 1.0;
  if (uBlobShape.y > 0.0) lit = 1.0 - smoothstep(-2.0, 8.0, bodyRect(local - vec2(uBodyX, 0.0), uCorners));
  // A blob with a glass of its own: its tint, frost and bend take over where the light leaves.
  float own = (1.0 - lit) * uBlobLine.z;
  float frostCover = mix(uFrost, uBlobMat.x, own);
  float frostBlur = mix(uFrostBlur, uBlobMat.y, own);
  float bendCurve = mix(uBendCurve, uBlobMat.z, own);
  float edgeBand = mix(uEdgeBand, uBlobMat.w, own);

  // Surface normal from the bevel height field.
  float e = 1.25 * scale;
  float h = height(local, bevel);
  vec2 grad = vec2(height(local + vec2(e, 0.0), bevel) - h, height(local + vec2(0.0, e), bevel) - h) / e;
  vec3 normal = normalize(vec3(-grad * 42.0 * scale, 1.0));
  float depth = clamp(1.0 - h, 0.0, 1.0);
  float edge = 1.0 - smoothstep(0.0, bevel * edgeBand, -dist);
  vec2 dir = normalize(vec2(shape(local + vec2(e, 0.0)) - dist, shape(local + vec2(0.0, e)) - dist) + 1e-6);

  vec3 glass;
  if (uTextured > 0.5 && uBezel.x > 0.0) {
    // Bezel bend (Glisse's optics, MIT). uBezel: the bevel's width, the pull at the very edge
    // (design units), the zoom, and how far apart the colours are read along the pull.
    // The way in from the rim turns smoothly round each corner: that of a shape whose corners
    // are at least as round as the bevel is wide (the field; see uFieldRadius).
    float fd = field(local);
    vec2 way = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
    float x = clamp(-dist / uBezel.x, 0.0, 1.0);
    float pull = uBezel.y * (1.0 - sqrt((2.0 - x) * x));
    vec2 middle = uCenter + vec2(uBodyX, 0.0);
    vec2 base = middle + (local - vec2(uBodyX, 0.0)) / uBezel.z - way * pull;
    vec2 spread = way * pull * uBezel.w;
    // (Read apart by under a fifth of a device px, the colours are one reading.)
    bool split = dot(spread, spread) * uUnit * uUnit >= 0.04;
    if (frostBlur > 0.0 && dist < frostReach) {
      // Frosted: each colour gathers its own patch, where the weight of its readings lies.
      // (Deep in large glass it is read from the frost's own picture, as on every other bend.)
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) {
        vec3 here = split
          ? vec3(frosted(base + spread * 0.7778, frostBlur).r, frosted(base, frostBlur).g, frosted(base - spread * 0.7778, frostBlur).b)
          : frosted(base, frostBlur);
        frost = mix(here, frost, deep);
      }
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = frost;
    } else if (split) {
      // Seven readings along the bend: red weighted to the far end, blue to the near, green
      // between, each as soft as the readings are apart, so the colours run into each other.
      float wide = max(log2(max(length(spread) * uUnit / 3.0, 1.0)), 0.0);
      vec3 a = backdrop(toUv(base + spread), wide);
      vec3 b = backdrop(toUv(base + spread * 0.6667), wide);
      vec3 c = backdrop(toUv(base + spread * 0.3333), wide);
      vec3 d = backdrop(toUv(base), wide);
      vec3 f = backdrop(toUv(base - spread * 0.3333), wide);
      vec3 g = backdrop(toUv(base - spread * 0.6667), wide);
      vec3 k = backdrop(toUv(base - spread), wide);
      glass = vec3(
        (a.r + b.r * 0.6667 + c.r * 0.3333) * 0.5,
        (b.g * 0.3333 + c.g * 0.6667 + d.g + f.g * 0.6667 + g.g * 0.3333) / 3.0,
        (f.b * 0.3333 + g.b * 0.6667 + k.b) * 0.5);
    } else {
      glass = backdrop(toUv(base), 0.0);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5 && (uRadial.x > 0.0 || uRadial.y > 0.0)) {
    // Radial bend, then frost: the old SVG card's rim.
    float ratio = radialRatio(dist);
    float sharpLod = max(uBlurShift, 0.0);
    if (uFrostBlur > 0.0 && dist < frostReach) {
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frostedRadial(local, dist, uFrostBlur * mix(1.0, uFrostEdge, pow(ratio, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod), frost, uFrostMix) : frost;
    } else {
      glass = bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5) {
    // Refraction: magnify the middle, bend inwards at the rim, split colours slightly.
    // A lens with square corners (uBand > 0) bends deeper than its corner radius. The
    // bend then follows a shape whose corners are at least that round: on the real
    // shape its direction would break along the diagonals. Mask and light keep the real shape.
    float bendEdge = edge;
    vec2 bendDir = dir;
    if (uBand > 0.0) {
      float fd = field(local);
      bendDir = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
      bendEdge = 1.0 - smoothstep(0.0, uBand, -fd);
    }
    vec2 magnified = local / (uMag * h + 1.0);
    vec2 bend = -bendDir * refract * pow(bendEdge, bendCurve);
    float split = uDisp * 0.35 * (1.0 - own);
    float lod = max(mix(uBlurCenter, uBlurEdge, pow(bendEdge, 1.3)) + blurShift, 0.0);
    vec2 at = uCenter + magnified;
    if (frostBlur > 0.0 && dist < frostReach) {
      // Frosted (inside the glass only: outside, nothing of it shows). The frost hides the
      // colour split, so one bent point is enough; uFrostMix lets the sharp bend show through.
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frosted(at + bend, frostBlur * mix(1.0, uFrostEdge, pow(bendEdge, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(at, bend, split, lod), frost, uFrostMix) : frost;
    } else {
      glass = bent(at, bend, split, lod);
    }
    // Vibrancy: what shows through, more (or less) saturated; a blob's own glass has its own.
    float vivid = mix(uSaturation, uBlobLook.w, own);
    if (vivid != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, vivid), 0.0);
  } else {
    // Tinted glass: its own colour in the middle, thinning towards the rim.
    glass = mix(uSurface, uColor, 1.0 - edge * uEdgeClear);
  }

  // (The frost's own pass ends here: where there is no frost, its picture is empty.)
  if (pre) {
    outColor = vec4(0.0);
    return;
  }

  // Top reflection.
  float top = ((1.0 - smoothstep(-0.05, 0.75, ny)) * (1.0 - nx * 0.12) * uTopRefl * 0.6 + uTopBase) * lit;
  vec3 topDim = dim(1.0 - vec3(1.0, 1.0, 0.72) * top);
  glass *= topDim;
  vec3 seenThrough = glass;

  // Frosted resting state: a still lens is the flat highlight colour.
  glass = mix(glass, mix(uColor, uBlobLook.rgb, own), frostCover * step(0.5, uTextured));
  // Melted into a neighbour (COHESION), the glass turns into that one's tint or colour across the
  // bridge. Clear glass beside tinted turns all the way by the line, for the tinted side cannot
  // draw what lies behind: that one keeps its own look, and the clear side meets it there.
  float mirrorShare = 1.0;
  if (uNearCount > 0.0) {
    vec3 sumLook = glass;
    float sumW = 1.0;
    float sumMirrors = 1.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      bool clearNear = uNearLook[i].y > 0.5;
      float t = clearNear == (uTextured > 0.5) ? nearT[i] : (clearNear ? 0.0 : min(1.0, 2.0 * nearT[i]));
      float w = t / max(1.0 - t, 1e-4);
      vec3 look = clearNear ? mix(seenThrough, uNearTint[i].rgb, uNearTint[i].a) : mix(uSurface, uNearTint[i].rgb, 1.0 - edge * uEdgeClear) * topDim;
      sumLook += w * look;
      sumW += w;
      sumMirrors += w * uNearMirror[i].w;
    }
    glass = sumLook / sumW;
    // What it mirrors is shared the same way: towards tinted glass, which mirrors nothing, it fades
    // out. Each canvas mirrors its own picture of the surroundings, so the mirror fades out across
    // the bridge too, to nothing on the line: the middle of one body mirrors nothing anyway.
    mirrorShare = sumMirrors / sumW;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      mirrorShare *= 1.0 - 4.0 * nearT[i] * (1.0 - nearT[i]);
    }
  }

  // Inner shading: just inside the rim, a wide band on the left, a deep ring.
  float up = clamp(-dir.y, 0.0, 1.0);
  float right = clamp(dir.x, 0.0, 1.0);
  float left = clamp(-dir.x, 0.0, 1.0);
  float down = clamp(dir.y, 0.0, 1.0);
  float inner = uInner * lit;
  float innerBand = smoothstep(bevel * -0.19, bevel * -0.024, dist);
  glass *= dim(1.0 - innerBand * (up + left * 0.6 + right * 0.3 + down * 0.15) * inner * 2.2);
  float deepBand = smoothstep(bevel * -0.73, bevel * -0.13, dist);
  glass *= dim(1.0 - deepBand * left * inner * 2.0);
  float hx = (dist + bevel * 0.45) / (bevel * 0.26);
  float ring = exp(-hx * hx);
  glass *= dim(1.0 - ring * (right * 0.9 + up * 0.5 + left * 0.4 + down * 0.3) * inner * 1.5);

  // Rim light + fresnel; leans a little towards the cursor when there is one.
  float fresnel = pow(clamp(1.0 - normal.z, 0.0, 1.0), 6.0);
  float rimW = max(uDevicePx * 1.1, scale) * uRimWidth;
  float rimLine = 1.0 - smoothstep(0.0, rimW * 1.6, abs(dist + rimW * 1.8));
  float fall = exp(-(ly / (30.0 * scale)) * (ly / (30.0 * scale)));
  float studio = right * right * fall * 0.9 + down * down * 0.2 + left * left * 0.55;
  float lightCos = dot(dir, lightDir);
  float facing = clamp(lightCos, 0.0, 1.0);
  float away = clamp(-lightCos, 0.0, 1.0);
  float aimed = facing * facing * 0.9 + away * away * 0.55;
  float lean = uLightMix * 0.4;
  float rimDir = mix(studio, aimed, lean);
  float front = mix(right, facing, lean);
  float back = mix(left, away, lean);
  // What this point of the glass mirrors. The bevel is a curved mirror: its very edge looks far
  // out, the way the rim faces there, and the look shortens with depth, down to nothing at the
  // band's inner end (uMirror.z). So a neighbour's picture is squeezed into the rim, deepest
  // where it is nearest and thinner as the rim turns away from it: a crescent on a round glass,
  // on a pill a band that tapers round the ends. Each point gathers a soft patch of the
  // surroundings (uSoft wide) at three places along its look, so the picture has no hard edge.
  // What the glass lies on is gathered the same way on the rim's inner side, as far in as the
  // look goes out (no further than the glass's shorter half): the mirror shows what differs from
  // that, so a picture the glass lies on is not taken for a neighbour. It counts once it differs
  // from the page's surface by more than a neighbour's colour can reach in through those soft
  // patches (uUnder: from where, and where in full): on a plain page it is the surface itself.
  float into = clamp(-dist / mirrorShape.x, 0.0, 1.0);
  float look = mirrorShape.y * (1.0 - into);
  vec2 rimAt = uCenter + local - dir * dist;
  vec2 across = vec2(-dir.y, dir.x) * mirrorShape.z * 0.7;
  bool mirrors = uMirror.x + uMirror.y > 0.0 && into < 1.0;
  float inside = min(uHalf.x, uHalf.y);
  vec3 seen = vec3(0.0);
  vec3 under = mirrors ? vec3(0.0) : uSurface;
  for (int i = 0; i < 3; i++) {
    float ahead = look * (0.4 + 0.3 * float(i));
    vec2 at = rimAt + dir * ahead;
    seen += (around(at, mirrorShape.z) * 0.4 + around(at + across, mirrorShape.z) * 0.3 + around(at - across, mirrorShape.z) * 0.3) * uSeen[i];
    if (mirrors) {
      vec2 below = rimAt - dir * min(ahead, inside);
      under += (around(below, mirrorShape.z) * 0.4 + around(below + across, mirrorShape.z) * 0.3 + around(below - across, mirrorShape.z) * 0.3) * uSeen[i];
    }
  }
  vec3 lies = abs(under - uSurface);
  under = mix(uSurface, under, smoothstep(uUnder.x, uUnder.y, max(max(lies.r, lies.g), lies.b)));
  // The light is white where it lands; the far side and the bottom are lit by what bounces back
  // from the surroundings, and take their colour (white from anything dark or grey).
  float seenMax = max(max(seen.r, seen.g), seen.b);
  vec3 bounce = mix(vec3(1.0), seen / max(seenMax, 1e-3), smoothstep(0.08, 0.5, seenMax) * uBounce.y);
  vec3 rimCol = mix(vec3(1.0), bounce, down * 0.6);
  rimCol = mix(rimCol, bounce * uBounce.x, back * 0.85);
  glass += rimCol * (rimLine * rimDir * uRim + fresnel * front * uFresnel * step(0.001, uRim)) * lit;

  // Reflection: the rim mirrors what differs from what the glass lies on (the page's surface, or
  // the picture under it). A neighbour of another colour shows on the rim that faces it; a darker
  // one dims it a little. What lies under the glass itself shows through it and is mirrored
  // nowhere: the tint covers the glass to its edge.
  // (uMirror: on the line, in the band inside it, that band's depth, the dimming. uSeen.w: the gain.)
  // much: how far what is seen differs from what is under; hue: that difference at full strength.
  vec3 differs = (seen - under) * uSeen.w;
  float much = max(max(abs(differs.r), abs(differs.g)), abs(differs.b));
  vec3 hue = differs / max(much, 1e-4);
  much = min(much, 1.0);
  // On the rim it is the rim light's own line, no thicker; the band begins inside that line.
  float band = pow(1.0 - into, uFall) * uMirror.y * smoothstep(0.0, rimW * 1.8, -dist);
  float mirror = min(lit * max(rimLine * uMirror.x, band), 1.0) * much * mirrorShare;
  // What it lacks of the colour under the glass is taken out of the glass; then the glass is
  // lifted towards the neighbour's colour: dark glass mirrors it on any page.
  glass *= 1.0 - max(-hue, 0.0) * mirror * uMirror.w;
  glass += max(clamp(under + hue, 0.0, 1.0) - glass, 0.0) * mirror;

  // Glow: light let in at one point, fading smoothly with distance. It brightens whatever glass
  // is near, evenly from the middle to the rim, a melted blob included (the halo is above),
  // unless the light is kept to the body (uGlowBlob: how much of it the blob takes).
  // Melted, the light of a press on a neighbour runs on into this side of the bridge.
  float glassL = max(dot(glass, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  float glowHere = glowAt * mix(uGlowBlob, 1.0, lit);
  if (uNearCount > 0.0) glowHere = glowHere * ownLight + glowNear;
  glass *= pow(glassL, 1.0 / (1.0 + glowHere)) / glassL;

  // Pointer light (LIGHT): white laid over the glass, strongest where the press landed and falling
  // off evenly to nothing at its radius. (uLight: its centre, its radius, how white.)
  float white = uLight.w > 0.0 ? uLight.w * max(1.0 - length(local - uLight.xy) / max(uLight.z, 1e-3), 0.0) : 0.0;
  if (uNearCount > 0.0) white = white * ownLight + lightNear;
  if (white > 0.0) glass = mix(glass, vec3(1.0), min(white, 1.0));

  // Caustic: warm light gathering inside the bottom edge.
  glass += vec3(1.0, 0.92, 0.86) * smoothstep(0.72, 0.98, depth) * down * uCaustic * lit;

  // Bordered body (outline buttons): a flat line just inside the edge.
  glass = mix(glass, lineColor, smoothstep(-lineWidth - aa, -lineWidth + aa, dist) * lineAlpha);
  // An outline on the very edge, over that line: what is left of the line shows just inside it.
  if (uOutlineWidth > 0.0) glass = mix(glass, uOutline.rgb, smoothstep(-uOutlineWidth - aa, -uOutlineWidth + aa, dist) * uOutline.a);
  // The light on a bezel's rim (Glisse's, as iOS draws it): a line brightest at the very edge
  // and gone 1.22px in, slightly bowed. A light from the upper left lights the left side and the
  // top, its echo the right side and the bottom; it fades out over the corners between and is a
  // little wider on the two it faces.
  if (uBezelShine > 0.0) {
    float toLight = abs(dir.x + dir.y);
    float along = max(-dist, 0.0) / (1.22 * uCssPx * sqrt(max(1.0, toLight)));
    if (along < 1.0) glass = mix(glass, vec3(1.0), uBezelShine * pow(min(1.0, toLight), 1.5) * (1.0 - pow(along, 1.5)));
  }
  // ...and the line of a blob with its own glass, in its own shade.
  glass = mix(glass, vec3(uBlobLine.w), smoothstep(-uBlobLine.x - aa, -uBlobLine.x + aa, dist) * uBlobLine.y * own);
  vec4 col = mix(outsideCol, vec4(clamp(glass, 0.0, 1.0), 1.0), mask * cover);
  // Front layer (selected labels) sits on the frosted pill and fades as the lens clears.
  vec4 fg = texture(uFront, gl_FragCoord.xy / uSize) * mask * cover * uFrost * step(0.5, uTextured);
  outColor = fg + col * (1.0 - fg.a);
}
`;function Pl(){const t=document.createElement("canvas"),e=t.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1});if(!e)return null;const n=(d,h)=>{const E=e.createShader(d);return E?(e.shaderSource(E,h),e.compileShader(E),E):null},a=n(e.VERTEX_SHADER,Ll),o=n(e.FRAGMENT_SHADER,Fl),r=e.createProgram();if(!a||!o||!r)return null;if(e.attachShader(r,a),e.attachShader(r,o),e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS)){for(const d of[a,o])e.getShaderParameter(d,e.COMPILE_STATUS)||console.warn("[liquid-glass] shader failed to compile",e.getShaderInfoLog(d));return null}e.useProgram(r),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW);const s=e.getAttribLocation(r,"a");e.enableVertexAttribArray(s),e.vertexAttribPointer(s,2,e.FLOAT,!1,0,0);const l=()=>{const d=document.createElement("canvas");return{canvas:d,ctx:d.getContext("2d")}},i=d=>{e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,d?e.LINEAR_MIPMAP_LINEAR:e.LINEAR)},c=d=>{const h=e.createTexture();return e.bindTexture(e.TEXTURE_2D,h),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,1,1,0,e.RGBA,e.UNSIGNED_BYTE,new Uint8Array(4)),i(d),d&&e.generateMipmap(e.TEXTURE_2D),h},u=l(),f=(d,h,E,S)=>{const p=h.width,k=h.height;if(!d.tex||d.w!==p||d.h!==k?(d.tex&&e.deleteTexture(d.tex),d.tex=e.createTexture(),e.bindTexture(e.TEXTURE_2D,d.tex),i(E),e.texStorage2D(e.TEXTURE_2D,E?Math.floor(Math.log2(Math.max(p,k)))+1:1,e.RGBA8,p,k),d.w=p,d.h=k,S=null):e.bindTexture(e.TEXTURE_2D,d.tex),S&&u.ctx){const C=Math.min(p,Math.max(u.canvas.width,S.w)),U=Math.min(k,Math.max(u.canvas.height,S.h));(u.canvas.width!==C||u.canvas.height!==U)&&(u.canvas.width=C,u.canvas.height=U),S={x:Math.min(S.x,p-C),y:Math.min(S.y,k-U),w:C,h:U};const G=u.ctx;G.globalCompositeOperation="copy",G.imageSmoothingEnabled=!1,G.drawImage(h,S.x,S.y,S.w,S.h,0,0,S.w,S.h),e.texSubImage2D(e.TEXTURE_2D,0,S.x,k-S.y-S.h,e.RGBA,e.UNSIGNED_BYTE,u.canvas)}else S=null,e.texSubImage2D(e.TEXTURE_2D,0,0,0,e.RGBA,e.UNSIGNED_BYTE,h);return E&&e.generateMipmap(e.TEXTURE_2D),S??null},m=l(),g=l();if(!m.ctx||!g.ctx)return null;const b=12,v=new Map;let A=0;const L=(d,h)=>{const E=l();return E.canvas.width=d,E.canvas.height=h,E},y=(d,h,E,S)=>{const p=`${d}x${h}|${E}x${S}`;let k=v.get(p);if(!k){if(v.size>=b){let C="",U=1/0;for(const[H,Y]of v)Y.used<U&&([C,U]=[H,Y.used]);const G=v.get(C);for(const H of G?[G.back,G.front]:[])H&&(H.canvas.width=H.canvas.height=0);v.delete(C)}v.set(p,k={back:L(d,h),front:null,used:0})}return E&&!k.front&&(k.front=L(E,S)),k.used=++A,k},M={most:2},x=(d,h)=>{var p,k;const E=d.refraction;if(!E||(p=d.blob)!=null&&p.material||K(E.blurMix??1)<1)return 0;const S=Math.max(0,E.blur??0)*Math.min(1,Math.max(.05,((k=d.tune)==null?void 0:k.frostEdge)??1))*h;return S>0?K(Math.floor(Math.log2(S*.8)-.5),0,M.most):0},w=new Map,P=l();if(!P.ctx)return null;const I=[],j=new Map,te=.5,re=400,B=2e3;let R=!1,F=!1;const D={back:c(!0),front:c(!1)};e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,D.front),e.activeTexture(e.TEXTURE0);const z=120;e.pixelStorei(e.UNPACK_FLIP_Y_WEBGL,!0),e.pixelStorei(e.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),e.uniform1i(e.getUniformLocation(r,"uBack"),0),e.uniform1i(e.getUniformLocation(r,"uFront"),1),e.uniform1i(e.getUniformLocation(r,"uAround"),2);const N={area:15e4,sigma:5,texel:2.5,most:3};e.uniform1i(e.getUniformLocation(r,"uFrostPic"),3);const X=e.getUniformLocation(r,"uFrostPass");let V=0;const $={tex:null,fbo:null,w:0,h:0,broken:!1},ie=(d,h)=>{if($.broken)return!1;if($.tex&&$.w>=d&&$.h>=h)return!0;const E=Math.max($.w,d),S=Math.max($.h,h);return $.tex&&e.deleteTexture($.tex),$.tex=e.createTexture(),e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,$.tex),i(!1),e.texStorage2D(e.TEXTURE_2D,1,e.RGBA8,E,S),$.fbo??($.fbo=e.createFramebuffer()),e.bindFramebuffer(e.FRAMEBUFFER,$.fbo),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,$.tex,0),$.broken=e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE,e.bindFramebuffer(e.FRAMEBUFFER,null),$.w=E,$.h=S,!$.broken},Pe=new Map,Ue=d=>(Pe.has(d)||Pe.set(d,e.getUniformLocation(r,d)),Pe.get(d)??null),Z=[],fe=[],ze=[],T=(d,h,E,S,p)=>{fe.push(d),ze.push(E===void 0?1:S===void 0?2:p===void 0?3:4),Z.push(h,E??0,S??0,p??0)},ve=new Map,ye=()=>{for(let d=0;d<fe.length;d++){const h=d*4,E=Z[h],S=Z[h+1],p=Z[h+2],k=Z[h+3];let C=ve.get(fe[d]);if(C&&C[0]===E&&C[1]===S&&C[2]===p&&C[3]===k)continue;C?[C[0],C[1],C[2],C[3]]=[E,S,p,k]:ve.set(fe[d],C=[E,S,p,k]);const U=Ue(fe[d]);ze[d]===1?e.uniform1f(U,E):ze[d]===2?e.uniform2f(U,E,S):ze[d]===3?e.uniform3f(U,E,S,p):e.uniform4f(U,E,S,p,k)}},Ne=new WeakMap,Se=new Set,Be=window.matchMedia("(prefers-reduced-motion: reduce)");let Je=!1;const ut=document.createElement("canvas");ut.width=ut.height=1;const W=ut.getContext("2d",{willReadFrequently:!0}),Mt=/^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|black|white|transparent)$/i,et=new Map,St=d=>{if(!W)return[1,1,1,1];const h=Mt.test(d)&&!/currentcolor/i.test(d),E=h?et.get(d):void 0;if(E)return[E[0],E[1],E[2],E[3]];const S=document.createElement("span");S.style.color=d,document.body.appendChild(S);const p=getComputedStyle(S).color;S.remove(),W.clearRect(0,0,1,1),W.fillStyle=p,W.fillRect(0,0,1,1);const[k,C,U,G]=W.getImageData(0,0,1,1).data;return h&&(et.size>400&&et.clear(),et.set(d,[k/255,C/255,U/255,G/255])),[k/255,C/255,U/255,G/255]},Ee={x:0,y:0,active:!1,moved:!1,mix:0},Ae={x:0,y:0,over:null,id:-1},Ce=new Map;let qe=!1;const dt=d=>d.canvas.parentElement,Bt=d=>!!d.blob&&Math.abs(Ae.x-(d.sx-d.bodyX+d.blob.x))<=d.blob.hx&&Math.abs(Ae.y-(d.sy+d.blob.y))<=d.blob.hy,wt=(d,h)=>{if((Math.abs(Ae.x-h.sx)>h.hx||Math.abs(Ae.y-h.sy)>h.hy)&&!Bt(h))return!1;if(h.free)return!0;const E=dt(d);return!!E&&Ae.over instanceof Node&&E.contains(Ae.over)&&!E.matches(':disabled, [data-disabled], [aria-disabled="true"]')},Et=d=>{const h=dt(d);for(const[E,S]of Ce){const p=dt(E);if(E!==d&&!S.free&&E.visible&&h&&p&&p!==h&&h.contains(p)&&wt(E,S))return!1}return!0},tt=(d,h,E)=>{const S=Ce.get(d);if(!S)return!1;const p=S.press||S.key,k=p?dn.press:0;if(E){const C=S.glow.x!==k;return S.glow.x=k,S.glow.v=0,C}return Ft(S.glow,k,p?{omega:2*Math.PI/Math.max(dn.rise,.01),zeta:K(1-dn.riseBounce,.05,1)}:{omega:2*Math.PI/Math.max(dn.fade,.01),zeta:1},h)},at=":is([role=option],[role=menuitem],[data-glass-item],[data-glass-pick])",Ve=new Map,_=(d,h=!1)=>{if(h)return{..._(d),...Tl};if(d<=0)return uo;if(d>=1)return Ma;const E={...uo};for(const S of Object.keys(E))E[S]=Ze(uo[S],Ma[S],d);return E},ee=(d,h,E,S,p,k=!1,C=!1)=>{const U=dt(d);if(!U)return null;let G=Ve.get(d);G||Ve.set(d,G={glow:{x:0,v:0},spread:{x:0,v:0},x:0,y:0,hold:0,level:0,small:0,height:0,by:-1,key:!1,choice:!1,halo:!1,brief:!1});const H=U.getBoundingClientRect();G.glow.x<.08&&(G.spread.x=G.spread.v=0),G.x=h===void 0?0:K(h-(H.left+H.width/2),-H.width/2,H.width/2),G.y=E===void 0?0:K(E-(H.top+H.height/2),-H.height/2,H.height/2),G.choice=!!S,G.halo=k,G.brief=C,G.height=(S??p??U).offsetHeight,G.small=S?0:1-hn(2,2.4,(p??U).offsetWidth/Math.max(G.height,1));const Y=_(G.small,G.brief);return G.level=Math.min(Math.max(G.glow.x,0)+(S?Y.select:1),Y.stack),G.hold=Y.hold,Oe(),G},J=(d,h,E)=>{const S=Ve.get(d);if(!S)return!1;if(E){const H=S.glow.x!==0;return S.glow.x=S.glow.v=S.spread.x=S.spread.v=S.hold=0,H}const p=S.by!==-1||S.key||S.hold>0,k=S.hold>0;S.hold=Math.max(0,S.hold-h);const C=_(S.small,S.brief),U=Ft(S.glow,p?S.level:0,{omega:p?C.riseSpeed:C.fadeSpeed,zeta:1},h),G=Ft(S.spread,p||S.glow.x>.004?1:0,{omega:C.spreadSpeed,zeta:1},h);return k||U||G&&S.glow.x>.004},le=d=>{const h=Ve.get(d);if(!h||h.glow.x<=.004)return;const E=_(h.small,h.brief),S=Math.max(.5,d.grow??1),p=K(h.spread.x),k=h.choice?E.selectReach+E.selectSpread*p:E.reach+E.spread*p;return{x:h.x/S,y:h.y/S,r:h.height*k,amount:Math.max(0,h.glow.x)*E.amount,blob:1,halo:h.halo?{around:"body",amount:E.halo}:void 0}},he=new Map,je=d=>{let h=he.get(d);return h||he.set(d,h={x:{x:0,v:0},y:{x:0,v:0},by:null,driftX:0,driftY:0,own:null,moved:"",scaled:""}),h},ke=(d,h)=>{const E=d.getBoundingClientRect();return{x:E.left+E.width/2-h.x.x,y:E.top+E.height/2-h.y.x}},nt=(d,h)=>{h.by=null,d.held=!1},ft=(d,h,E)=>{const S=he.get(d);if(!S&&d.grow===void 0)return!1;const p=dt(d);if(!p)return!1;const k=S??je(d);k.by&&d.pull!==!0&&nt(d,k);let C=1,U=1,G=!1;if(E)k.x.x=k.x.v=k.y.x=k.y.v=k.driftX=k.driftY=0;else if(k.by||k.x.x!==0||k.y.x!==0||k.x.v!==0||k.y.v!==0||k.driftX!==0||k.driftY!==0){const bt=Math.max(p.offsetWidth,1),pt=Math.max(p.offsetHeight,1),Gt=Math.max(bt,pt),st=Gt<=ct.smallUntil;let Pt=0,cn=0;const Re=k.by;if(Re){const De=ke(p,k),we=st?Re.nowX-Re.x-(De.x-Re.cx):Re.nowX-K(Re.nowX,De.x-bt/2,De.x+bt/2),me=st?Re.nowY-Re.y-(De.y-Re.cy):Re.nowY-K(Re.nowY,De.y-pt/2,De.y+pt/2),xe=st?ct.smallReach+ct.smallReachPerPx*Gt:Math.min(ct.reachMax,ct.reach+ct.reachPerPx*Gt);Pt=wr(we,xe,ct.resistance),cn=wr(me,xe,ct.resistance),h>0&&(k.driftX+=((De.x-Re.lastX)/h-k.driftX)*Math.min(1,h*ct.driftIn),k.driftY+=((De.y-Re.lastY)/h-k.driftY)*Math.min(1,h*ct.driftIn)),Re.lastX=De.x,Re.lastY=De.y}else k.driftX=Math.abs(k.driftX)<1?0:k.driftX*Math.exp(-h*ct.driftOut),k.driftY=Math.abs(k.driftY)<1?0:k.driftY*Math.exp(-h*ct.driftOut);const Ht=Re?{omega:2*Math.PI/(ct.follow+ct.followPerPx*Re.size),zeta:1}:{omega:2*Math.PI/ct.release,zeta:1-ct.releaseBounce},Ge=Ft(k.x,Pt,Ht,h),ot=Ft(k.y,cn,Ht,h),it=st?ct.smallStretchMax:ct.stretchMax,qt=(De,we,me)=>Math.min(it,ct.stretch*Math.abs(De.x)/we+ct.stretchPerSpeed*Math.abs(De.v)+ct.stretchPerDrift*Math.abs(me)),Tt=qt(k.x,bt,k.driftX),yt=qt(k.y,pt,k.driftY);C=(1+Tt)/Math.sqrt(1+yt),U=(1+yt)/Math.sqrt(1+Tt),G=!!Re||Ge||ot||k.driftX!==0||k.driftY!==0}const H=Math.abs(k.x.x)>.01||Math.abs(k.y.x)>.01,Y=`${k.x.x.toFixed(3)}px`,Q=`${k.y.x.toFixed(3)}px`,ae=H?k.own?`calc(${k.own[0]} + ${Y}) calc(${k.own[1]??"0px"} + ${Q})`:`${Y} ${Q}`:"",pe=d.grow??1,_e=Math.abs(C-1)<1e-4&&Math.abs(U-1)<1e-4,rt=_e?pe===1?"":pe.toFixed(4):`${(pe*C).toFixed(5)} ${(pe*U).toFixed(5)}`;(ae!==k.moved||rt!==k.scaled)&&(G=!0),ae!==k.moved&&(p.style.translate=k.moved=ae),rt!==k.scaled&&(p.style.scale=k.scaled=rt);const q=d.pulled??(d.pulled={x:0,y:0,sx:1,sy:1});return q.x=H?k.x.x:0,q.y=H?k.y.x:0,q.sx=_e?1:C,q.sy=_e?1:U,G},O=d=>{const h=Ee.x-d.screenX,E=Ee.y-d.screenY,S=Math.hypot(h,E),p=d.cursorLight?Ee.mix:0;return{aim:p>0&&S>.5?Math.round(Math.atan2(E,h)*(360/Math.PI))*Math.PI/360:-Math.PI/2,mix:p}},ce=(d,h)=>{const E=h.pointerLight!==!1?K(d.glow.x):0;if(E<=0)return null;const S=.2126*h.surface[0]+.7152*h.surface[1]+.0722*h.surface[2],p=d.onBlob&&d.blob?Math.max(d.blob.hx,d.blob.hy):Math.max(h.hx,h.hy),k=K(dn.size*2*p,dn.sizeMin,Math.max(dn.sizeMin,dn.sizeMax));return[d.x,d.y,k,E*K(Ze(dn.strengthDark,dn.strength,hn(.25,.6,S)))]},se=4,Me=Array.from({length:se},(d,h)=>["uNear","uNearShape","uNearTint","uNearLine","uNearLook","uNearShade","uNearMirror","uNearGlow","uNearLight"].map(E=>`${E}[${h}]`)),Ie=Array.from({length:se},(d,h)=>`uNearPair[${h}]`),Te=Me[0].length*4+2,be=d=>{var h;return d.refraction?d.strength*Math.max(0,((h=d.tune)==null?void 0:h.mirror)??1)*K((1-d.refraction.frost)/.4):0},de=d=>{const h=d.reflection?K(d.reflection.height*Xe.reach,Xe.reachMin,Math.max(Xe.reachMin,Xe.reachMax)):0;return{deep:Math.max(.01,Xe.depth)*Math.max(1,Math.min(d.hx,d.hy,h||1/0)),reach:be(d)>0&&d.reflection?h:0,soft:Math.max(0,Xe.soft)*h}},ue=new Map;let We=new Set,Ct=!1;const rn=(d,h)=>{const E=dt(d);if(!E||!h||h.width<2||h.height<2)return null;const S=h.scale&&h.scale>0?h.scale:1,p=Math.max(0,Math.min(h.radius,h.hx-.5,h.hy-.5)),k=h.refraction?(h.band??0)*h.unit:0;return{v:d,m:h,host:E,g:S,sx:h.screenX,sy:h.screenY,x:h.screenX+h.bodyX*S,y:h.screenY,hx:Math.max(h.hx,.5*h.unit)*S,hy:Math.max(h.hy,.5*h.unit)*S,r:p*S,fr:Math.min(Math.max(p,k),Math.max(0,Math.min(h.hx,h.hy)-.5))*S,rest:lo*h.unit*S,du:h.unit*S}},sn=(d,h,E,S,p)=>{const k=1/d.du,C=h.m,U=C.refraction,G=C.border?Math.max(0,C.borderWidth??1):0,H=C.border??C.color;p.push((h.x-d.sx)*k,(h.y-d.sy)*k,h.hx*k,h.hy*k),p.push(h.r*k,h.fr*k,Math.max(E*k,.001),Math.max(C.bevel,2)*h.du*k),p.push(C.color[0],C.color[1],C.color[2],U?K(U.frost):0),p.push(H[0],H[1],H[2],G>0?K(C.borderAlpha??1):0),p.push(((U==null?void 0:U.refract)??0)*h.du*k,U?1:0,G*h.g*k,O(C).aim),p.push(C.shadow*C.strength,C.shadowSoftness*h.du*k,C.shadowOffset*h.du*k,h.du*k);const Y=de(C),Q=be(d.m);p.push(Y.deep*h.g*k,Y.reach*h.g*k,Y.soft*h.g*k,Q>0?be(C)/Q:0);const ae=C.glow??le(h.v);ae?p.push((h.sx+ae.x*h.g-d.sx)*k,(h.sy+ae.y*h.g-d.sy)*k,ae.r*h.g*k,Math.max(0,ae.amount)):p.push(0,0,1,0);const pe=Ce.get(h.v),_e=pe?ce(pe,C):null;_e?p.push((h.sx+_e[0]*h.g-d.sx)*k,(h.sy+_e[1]*h.g-d.sy)*k,_e[2]*h.g*k,_e[3]):p.push(0,0,1,0),p.push(d.host.compareDocumentPosition(h.host)&Node.DOCUMENT_POSITION_FOLLOWING?1:0,S)},Le=d=>{const h=[],E=new Set;for(const C of Se){if(C.button!==!0||!C.visible)continue;E.add(C);let U=d.get(C);U===void 0&&d.set(C,U=C.lens(!1));const G=rn(C,U);G&&h.push(G)}We=E;const S=new Set,p=new Set,k=new Set;for(const C of h){const U=[];for(const ae of h){if(ae===C||C.host.contains(ae.host)||ae.host.contains(C.host))continue;const pe=ps(Math.min(C.rest,ae.rest));if(pe<=0)continue;const _e=Math.max(Math.abs(ae.x-C.x)-C.hx-ae.hx,Math.abs(ae.y-C.y)-C.hy-ae.hy),rt=pe*(1-hn(.5,1,_e/pe));rt>.05&&U.push({b:ae,gap:_e,k:rt,join:(1-hn(pe/4,pe/2,_e))*K(yn.light)})}U.sort((ae,pe)=>ae.gap-pe.gap);const G=[],H=[];for(const{b:ae,k:pe,join:_e}of U.slice(0,se))sn(C,ae,pe,_e,G),H.push(ae.host);const Y=ue.get(C.v);(((Y==null?void 0:Y.length)??0)!==G.length||G.some((ae,pe)=>ae!==Y[pe]))&&S.add(C.v),G.length?(ue.set(C.v,G),k.add(C.v)):ue.delete(C.v);const Q=C.v.near??[];(Q.length!==H.length||H.some(ae=>!Q.includes(ae)))&&(C.v.near=H.length?H:void 0,p.add(C.v))}for(const C of[...ue.keys()])k.has(C)||(ue.delete(C),S.add(C));return{changed:S,regrouped:p}},Lt={grain:32,most:.85},ht=(d,h,E,S,p,k)=>{var Gt,st;const C=h.refraction;if(!(C!=null&&C.part)||k||(C.blur??0)>0||(C.radial??0)>0||C.bezel&&C.bezel.depth>0||C.magnify<=-1||h.blob||h.droplet&&h.droplet.r>0||(Gt=h.droplets)!=null&&Gt.length||d.button===!0&&yn.on&&((st=ue.get(d))!=null&&st.length))return null;const U=h.unit,G=C.magnify>=0?1:1/(1+C.magnify),H=Math.max(h.hx,U/2)+2,Y=Math.max(h.hy,U/2)+2,Q=Math.abs(C.refract)*(1+.35*Math.abs(C.dispersion))*U,ae=Math.max(C.blurCenter,C.blurEdge)+Math.log2(Math.max(U*E/2.27,.001)),pe=2**(Math.ceil(Math.max(ae,0))+2)+4,_e=(Pt,cn,Re)=>{const Ht=Math.max(0,Math.floor(K(Pt*E,0,Re)-pe)),Ge=Math.min(Re,Math.ceil(K(cn*E,0,Re)+pe)),ot=Math.min(Re,Math.ceil((Ge-Ht)/Lt.grain)*Lt.grain);return[Math.max(0,Math.min(Ht,Re-ot)),ot]},[rt,q]=_e(h.cx+Math.min(0,G*(h.bodyX-H))-Q,h.cx+Math.max(0,G*(h.bodyX+H))+Q,S),[bt,pt]=_e(h.cy-G*Y-Q,h.cy+G*Y+Q,p);return q*pt<Lt.most*S*p?{x:rt,y:bt,w:q,h:pt}:null},mt=(d,h)=>!d||!!h&&d.x<=h.x&&d.y<=h.y&&d.x+d.w>=h.x+h.w&&d.y+d.h>=h.y+h.h,kt={pad:3,most:.85},$t=(d,h,E,S,p,k)=>{var Gt;if(p||k||d.blob||d.droplet&&d.droplet.r>0||(Gt=d.droplets)!=null&&Gt.length)return null;const C=d.unit,U=Math.max(d.hx/C,.5),G=Math.max(d.hy/C,.5);let H=U,Y=G,Q=G;if(d.shadow*d.strength>0){const st=d.shadowSoftness,Pt=d.shadowOffset;if(!(st>0)||!Number.isFinite(Pt))return null;H=U+1.5*st,Y=G+Math.max(0,st-Pt,1.5*st-1.6*Pt),Q=G+Math.max(0,st+Pt,1.5*st+1.6*Pt)}const ae=C*h,pe=(d.cx+d.bodyX)/C,_e=d.cy/C,rt=Math.max(0,Math.floor((pe-H)*ae)-kt.pad),q=Math.min(E,Math.ceil((pe+H)*ae)+kt.pad),bt=Math.max(0,Math.floor((_e-Y)*ae)-kt.pad),pt=Math.min(S,Math.ceil((_e+Q)*ae)+kt.pad);return q>rt&&pt>bt&&(q-rt)*(pt-bt)<kt.most*E*S?{x:rt,y:bt,w:q-rt,h:pt-bt}:null},Kt=(d,h,E,S)=>{var jt,Tn,Rn,vo,An,bn,un,zt,$a,Xa,Ga,Ha,qa;const p=S!==void 0?S:d.lens(h);let k=Ne.get(d);if(k||Ne.set(d,k={sent:[],box:""}),!p||p.width<2||p.height<2){d.ctx.clearRect(0,0,d.canvas.width,d.canvas.height),k.sent.length=0;return}const C=`${p.left}|${p.top}|${p.width}|${p.height}`;if(C!==k.box){k.box=C;const ne=d.canvas.style;ne.left=`${p.left}px`,ne.top=`${p.top}px`,ne.width=`${p.width}px`,ne.height=`${p.height}px`}const U=Math.min(window.devicePixelRatio||1,2),G=Math.max(2,Math.round(p.width*U)),H=Math.max(2,Math.round(p.height*U));(d.canvas.width!==G||d.canvas.height!==H)&&(d.canvas.width=G,d.canvas.height=H,k.sent.length=0);const Y=p.unit,Q=p.refraction;let ae=!0,pe,_e;const rt=!!Q&&Q.paint.length>1,q=x(p,U),bt=Q!=null&&Q.part?ht(d,p,U,G,H,q):null;if(Q){pe=w.get(d),pe||w.set(d,pe={back:{tex:null,w:0,h:0},front:{tex:null,w:0,h:0},w:0,h:0,skip:0,at:0,held:null});const ne=performance.now(),It=pe.w===G&&pe.h===H&&pe.skip===q,_t=mt(pe.held,bt);if(ae=!E&&It&&_t&&ne-pe.at<z,!ae){const Yt=q?Math.max(2,Math.ceil(G/2**q)):G,gn=q?Math.max(2,Math.ceil(H/2**q)):H,Nt=y(Yt,gn,rt?G:0,rt?H:0);Nt.back.ctx.setTransform(1,0,0,1,0,0),Nt.back.ctx.clearRect(0,0,Yt,gn),q?Nt.back.ctx.setTransform(Yt/p.width,0,0,gn/p.height,0,0):Nt.back.ctx.setTransform(U,0,0,U,0,0),rt&&Nt.front&&(Nt.front.ctx.setTransform(1,0,0,1,0,0),Nt.front.ctx.clearRect(0,0,G,H),Nt.front.ctx.setTransform(U,0,0,U,0,0)),ae=Q.paint(Nt.back.ctx,(Nt.front??g).ctx)===!1&&It&&_t,ae||(_e=Nt,pe.w=G,pe.h=H,pe.skip=q,pe.at=ne)}}Z.length=fe.length=ze.length=0;const pt=Q?K((1-Q.frost)/.4):0,Gt=p.strength*Math.max(0,((jt=p.tune)==null?void 0:jt.mirror)??1)*pt,st=Gt>.001?p.reflection:void 0;if(h&&p.reflection&&!st){const ne=j.get(d);ne&&(ne.due=!0)}let Pt;if(st){let ne=j.get(d);ne||j.set(d,ne={pic:{tex:null,w:0,h:0},w:0,h:0,at:0,left:0,top:0,reach:0,due:!0,timer:0,busy:!1});const It=ne,_t=K(st.height*Xe.reach,Xe.reachMin,Math.max(Xe.reachMin,Xe.reachMax)),Yt=Math.max(2,Math.ceil((p.width+2*_t)*te)),gn=Math.max(2,Math.ceil((p.height+2*_t)*te)),Nt=performance.now();if((h||st.live&&E||ne.w!==Yt||ne.h!==gn||ne.reach!==_t)&&(ne.due=!0),ne.due&&ne.w&&R&&!st.live&&Nt-ne.at<B)ne.busy=!0;else if(ne.due&&ne.w&&Nt-ne.at<re)ne.timer||(ne.timer=window.setTimeout(()=>{It.timer=0,j.get(d)===It&&(d.repaint=!0,Oe())},re-(Nt-ne.at)));else if(ne.due){ne.due=!1,(P.canvas.width!==Yt||P.canvas.height!==gn)&&(P.canvas.width=Yt,P.canvas.height=gn);const wo=P.ctx;wo.setTransform(1,0,0,1,0,0),wo.clearRect(0,0,Yt,gn),wo.setTransform(te,0,0,te,_t*te,_t*te),st.paint(wo,_t),Pt=ne,ne.w=Yt,ne.h=gn,ne.at=Nt,ne.left=p.left,ne.top=p.top,ne.reach=_t,I.push(ne),ae=!1}T("uAroundBox",(ne.left-p.left-ne.reach)/Y,(ne.top-p.top-ne.reach)/Y,ne.w/te/Y,ne.h/te/Y),T("uAroundScale",te*Y),T("uReach",_t/Y)}else T("uAroundBox",0,0,1,1),T("uAroundScale",1),T("uReach",0);T("uTextured",Q?1:0),T("uRefract",(Q==null?void 0:Q.refract)??0),T("uMag",(Q==null?void 0:Q.magnify)??0),T("uDisp",(Q==null?void 0:Q.dispersion)??0),T("uBlurCenter",(Q==null?void 0:Q.blurCenter)??0),T("uBlurEdge",(Q==null?void 0:Q.blurEdge)??0),T("uBlurShift",Math.log2(Math.max(Y*U/2.27,.001))),T("uFrost",(Q==null?void 0:Q.frost)??0),T("uBackSkip",q),T("uFrostBlur",Math.max(0,(Q==null?void 0:Q.blur)??0)/Y),T("uFrostMix",K((Q==null?void 0:Q.blurMix)??1));const cn=Math.max(0,(Q==null?void 0:Q.radial)??0);T("uRadial",cn*window.innerWidth/Y,cn*window.innerHeight/Y);const Re=Q!=null&&Q.bezel&&Q.bezel.depth>0?Q.bezel:void 0;T("uBezel",Re?Re.depth/Y:0,Re?Re.bend/Y:0,Re?K(Re.zoom??1,.25,8):1,Re?Math.max(0,Re.split??0):0),T("uBezelShine",Re?K(Re.shine??0):0),T("uCssPx",1/Y),T("uSize",G,H),T("uUnit",Y*U),T("uDevicePx",1/(Y*U)),T("uCenter",p.cx/Y,p.cy/Y),T("uHalf",Math.max(p.hx/Y,.5),Math.max(p.hy/Y,.5));const Ht=Math.max(0,Math.min(p.radius,p.hx-.5,p.hy-.5)/Y);T("uRadius",Ht);const Ge=Q?Re?Re.depth/Y:p.band??0:0;T("uBand",Ge);const ot=ne=>Math.min(Math.max(ne,Ge),Math.max(0,(Math.min(p.hx,p.hy)-.5)/Y));T("uFieldRadius",ot(Ht));const[it,qt,Tt,yt]=p.corners?p.corners.map(ne=>Math.max(0,Math.min(ne,p.hx-.5,p.hy-.5)/Y)):[Ht,Ht,Ht,Ht];T("uCorners",it,qt,Tt,yt),T("uFieldCorners",ot(it),ot(qt),ot(Tt),ot(yt)),T("uBodyX",p.bodyX/Y),T("uDrop",(((Tn=p.droplet)==null?void 0:Tn.x)??0)/Y,(((Rn=p.droplet)==null?void 0:Rn.r)??0)/Y,(((vo=p.droplet)==null?void 0:vo.k)??0)/Y);const De=p.droplets,we=De?Math.min(br.length,De.length):0;T("uDropCount",we);for(let ne=0;ne<we;ne++)T(br[ne],De[ne].x/Y,De[ne].y/Y,De[ne].r/Y,De[ne].k/Y);const me=p.blob;T("uBlob",((me==null?void 0:me.x)??0)/Y,((me==null?void 0:me.y)??0)/Y,((me==null?void 0:me.hx)??0)/Y,((me==null?void 0:me.hy)??0)/Y),T("uBlobShape",((me==null?void 0:me.r)??0)/Y,((me==null?void 0:me.k)??0)/Y),T("uBlobNeck",(((An=me==null?void 0:me.neck)==null?void 0:An.x)??0)/Y,(((bn=me==null?void 0:me.neck)==null?void 0:bn.w)??0)/Y),T("uBlobFade",((un=me==null?void 0:me.fade)==null?void 0:un.amount)??0,((zt=me==null?void 0:me.fade)==null?void 0:zt.reach)??.5);const xe=me==null?void 0:me.material;T("uBlobMat",K((xe==null?void 0:xe.frost)??0),Math.max(0,(xe==null?void 0:xe.blur)??0)/Y,Math.max(.05,(xe==null?void 0:xe.bendCurve)??1.6),.35*Math.max(.05,(xe==null?void 0:xe.bendDepth)??1)),T("uBlobLine",Math.max(0,(xe==null?void 0:xe.borderWidth)??0)/Y,K((xe==null?void 0:xe.borderAlpha)??0),xe?1:0,K((xe==null?void 0:xe.borderShade)??1));const Ke=(xe==null?void 0:xe.color)??p.color;T("uBlobLook",Ke[0],Ke[1],Ke[2],Math.max(0,(xe==null?void 0:xe.saturation)??(($a=p.tune)==null?void 0:$a.saturation)??1)),T("uBevel",Math.max(p.bevel,2));const Qe=p.tune??{};T("uRim",.55*p.strength*(Qe.rim??1)),T("uCaustic",.08*p.strength*(Qe.caustic??1)),T("uInner",.1*p.strength*(Qe.inner??1)),T("uTopRefl",.3*p.strength*(Qe.reflection??1)),T("uTopBase",.02*p.strength*(Qe.reflection??1)),T("uRimWidth",Math.max(.05,Qe.rimWidth??1)),T("uFresnel",.02*(Qe.fresnel??1));const Rt=p.reflection?K(p.reflection.height*Xe.reach,Xe.reachMin,Math.max(Xe.reachMin,Xe.reachMax)):0,lt=Math.max(.01,Xe.depth)*Math.max(1,Math.min(p.hx,p.hy,Rt||1/0))/Y;T("uMirror",K(Xe.line)*Gt,Xe.band*Gt,lt,K(Xe.dim)),T("uSoft",Math.max(0,Xe.soft)*Rt/Y);const gt=Math.max(Xe.near+Xe.mid+Xe.far,.001);T("uSeen",Xe.near/gt,Xe.mid/gt,Xe.far/gt,Math.max(0,Xe.gain)),T("uBounce",Math.max(0,Xe.bounce),K(Xe.tint)*pt),T("uFall",Math.max(.05,Xe.fall)),T("uUnder",Math.max(0,Xe.under),Math.max(Xe.under+.001,Xe.underFull)),T("uBendCurve",Math.max(.05,Qe.bendCurve??1.6)),T("uEdgeBand",.35*Math.max(.05,Qe.bendDepth??1)),T("uSaturation",Math.max(0,Qe.saturation??1)),T("uFrostEdge",Math.max(.05,Qe.frostEdge??1)),T("uShadow",p.shadow*p.strength),T("uShadowSoft",p.shadowSoftness),T("uShadowOffset",p.shadowOffset),T("uShadowFlush",p.shadowFlush?1:0),T("uSurface",...p.surface),T("uColor",...p.color),T("uEdgeClear",p.edgeClear),T("uBorder",...p.border??p.color);const At=p.outline&&p.outline.alpha>0?Math.max(0,p.outline.width):0;T("uBorderWidth",p.border?(Math.max(0,p.borderWidth??1)+At)/Y:0),T("uOutline",...((Xa=p.outline)==null?void 0:Xa.color)??p.color,At?K(p.outline.alpha):0),T("uOutlineWidth",At/Y),T("uBorderAlpha",K(p.borderAlpha??1));const{aim:vt,mix:Zn}=O(p);T("uLightDir",Math.cos(vt),Math.sin(vt)),T("uLightMix",Zn);const He=p.glow??le(d);T("uGlow",((He==null?void 0:He.x)??0)/Y,((He==null?void 0:He.y)??0)/Y,((He==null?void 0:He.r)??0)/Y,Math.max(0,(He==null?void 0:He.amount)??0)),T("uGlowHalo",He!=null&&He.halo?He.halo.around==="blob"&&me?2:1:0,K(((Ga=He==null?void 0:He.halo)==null?void 0:Ga.amount)??0)),T("uGlowBlob",K((He==null?void 0:He.blob)??1));let Ye=Ce.get(d);const Qt=p.lightOf&&p.lightOf!==d?Ce.get(p.lightOf):void 0;if(Qt)Ye={...Qt,x:Qt.x+Qt.sx-Qt.bodyX-p.screenX,y:Qt.y+Qt.sy-p.screenY};else if(p.pointerLight!==!1){if(!Ye){const It=dt(d);Ye={glow:{x:0,v:0},x:0,y:0,press:!1,key:!1,free:!!It&&getComputedStyle(It).pointerEvents==="none",sx:0,sy:0,hx:0,hy:0,bodyX:0,blob:null,onBlob:!1},Ce.set(d,Ye)}Ye.sx=p.screenX+p.bodyX,Ye.sy=p.screenY,Ye.hx=p.hx,Ye.hy=p.hy,Ye.bodyX=p.bodyX,Ye.blob=me?{x:me.x,y:me.y,hx:me.hx,hy:me.hy}:null;const ne=Ye.press||Ae.id!==-1&&wt(d,Ye)&&Et(d);ne!==Ye.press&&(qe=!0,ne&&(Ye.x=Ae.x-p.screenX,Ye.y=Ae.y-p.screenY,Ye.onBlob=Bt(Ye)&&(Math.abs(Ae.x-Ye.sx)>Ye.hx||Math.abs(Ae.y-Ye.sy)>Ye.hy))),Ye.press=ne}const wn=Ye?ce(Ye,p):null;wn?T("uLight",wn[0]/Y,wn[1]/Y,wn[2]/Y,wn[3]):T("uLight",0,0,1,0);const Jt=d.button===!0&&yn.on?ue.get(d):void 0,pn=Jt?Math.min(se,Jt.length/Te):0;T("uNearCount",pn),pn&&T("uNearFade",Math.max(.01,yn.lightFade));for(let ne=0;ne<pn;ne++){const It=Me[ne];for(let _t=0;_t<It.length;_t++){const Yt=ne*Te+_t*4;T(It[_t],Jt[Yt],Jt[Yt+1],Jt[Yt+2],Jt[Yt+3])}T(Ie[ne],Jt[ne*Te+Te-2],Jt[ne*Te+Te-1])}if(ae&&k.sent.length===Z.length&&Z.every((ne,It)=>ne===k.sent[It]))return;k.sent=Z.slice(),(t.width<G||t.height<H)&&(t.width=Math.max(t.width,G),t.height=Math.max(t.height,H)),e.viewport(0,0,G,H),e.activeTexture(e.TEXTURE0),pe&&_e?pe.held=f(pe.back,_e.back.canvas,!0,bt):e.bindTexture(e.TEXTURE_2D,(pe==null?void 0:pe.back.tex)??D.back),e.activeTexture(e.TEXTURE1),pe&&(_e!=null&&_e.front)&&rt?f(pe.front,_e.front.canvas,!1):e.bindTexture(e.TEXTURE_2D,rt&&(pe==null?void 0:pe.front.tex)||D.front),e.activeTexture(e.TEXTURE2),Pt?f(Pt.pic,P.canvas,!0):e.bindTexture(e.TEXTURE_2D,st&&((Ha=j.get(d))==null?void 0:Ha.pic.tex)||D.back),ye();const Jn=Q&&!(me!=null&&me.material)?Math.max(0,Q.blur??0)*Math.min(1,Math.max(.05,Qe.frostEdge??1))*U:0,en=Jn>=N.sigma&&4*p.hx*p.hy*U*U>=N.area?Math.min(N.most,Math.floor(Jn/N.texel)):0,Qn=en>=2?Math.ceil(G/en)+1:0,eo=en>=2?Math.ceil(H/en)+1:0;if(en>=2&&ie(Qn,eo)){const ne=1/(en*$.w),It=1/(en*$.h);e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,D.front),e.bindFramebuffer(e.FRAMEBUFFER,$.fbo),e.invalidateFramebuffer(e.FRAMEBUFFER,[e.COLOR_ATTACHMENT0]),e.viewport(0,0,Qn,eo),e.uniform4f(X,1,en,ne,It),e.drawArrays(e.TRIANGLES,0,3),e.bindFramebuffer(e.FRAMEBUFFER,null),e.viewport(0,0,G,H),e.bindTexture(e.TEXTURE_2D,$.tex),e.uniform4f(X,2,en,ne,It),V=2}else V&&(e.uniform4f(X,0,1,0,0),V=0);const $e=$t(p,U,G,H,pn,!!(He!=null&&He.halo));$e&&(e.enable(e.SCISSOR_TEST),e.scissor($e.x,H-$e.y-$e.h,$e.w,$e.h)),e.drawArrays(e.TRIANGLES,0,3),d.ctx.clearRect(0,0,G,H),$e?(e.disable(e.SCISSOR_TEST),d.ctx.drawImage(t,$e.x,t.height-H+$e.y,$e.w,$e.h,$e.x,$e.y,$e.w,$e.h)):d.ctx.drawImage(t,0,t.height-H,G,H,0,0,G,H),(qa=d.drawn)==null||qa.call(d)},on=new Set,ln=d=>{let h=!1;for(const E of[...on])E(d)?h=!0:on.delete(E);return h};let Xt=!1,mn=0;const Zt=d=>{const h=mn?Math.min((d-mn)/1e3,.03333333333333333):.016666666666666666;mn=d,Xt=ln(h),Xt?requestAnimationFrame(Zt):mn=0},Sn=()=>{Xt||!on.size||(Xt=!0,requestAnimationFrame(Zt))};let Dt=0,Ot=0;const En=d=>{if(Dt=0,Je)return;const h=Ot?Math.min((d-Ot)/1e3,1/30):1/60;Ot=d;const E=Be.matches,S=Ee.active&&!E?1:0,p=Ee.mix;Ee.mix+=(S-Ee.mix)*Math.min(1,h*6),Math.abs(Ee.mix-S)<.002&&(Ee.mix=S);const k=Ee.moved||Ee.mix!==p;Ee.moved=!1;let C=Ee.mix!==S;R=F||C,ln(h)&&(C=R=!0);const U=[];let G=Ct;Ct=!1;for(const H of Se){const Y=H.step(h,E),Q=ft(H,h,E),ae=Y||Q,pe=tt(H,h,E),_e=J(H,h,E),rt=pe||_e;(ae||rt)&&(C=R=!0);const q=H.button===!0;if(q&&H.visible!==We.has(H)&&(G=!0),!H.visible)continue;const bt=H.repaint===!0;if(ae||rt||H.dirty||bt||k){const pt=H.dirty;H.dirty=!1,H.repaint=!1,q?U.push({v:H,refresh:pt,repaint:ae||pt||bt}):Kt(H,pt,ae||pt||bt)}}if(U.length||G){const H=new Map;for(const ae of U)H.set(ae.v,ae.v.lens(ae.refresh));const{changed:Y,regrouped:Q}=Le(H);for(const ae of U)Kt(ae.v,ae.refresh,ae.repaint||Q.has(ae.v),H.get(ae.v));for(const ae of Y)ae.visible&&!U.some(pe=>pe.v===ae)&&Kt(ae,!1,Q.has(ae),H.get(ae))}if(qe&&(C=!0),qe=!1,C)for(const H of I)H.busy=!0;if(I.length=0,F=C,C)Oe();else{Dt||(Ot=0);let H=!1;for(const[Y,Q]of j)Q.busy&&(Q.busy=!1,Q.due=!0,Q.at=0,Y.repaint=!0,H=!0);H&&Oe()}},Oe=()=>{!Dt&&!Je&&(Dt=requestAnimationFrame(En))},Fe=()=>{for(const d of Se)d.dirty=!0;Oe()};window.addEventListener("pointermove",d=>{d.pointerType==="mouse"&&(Ee.x=d.clientX,Ee.y=d.clientY,Ee.active=!0,Ee.moved=!0,Oe())},{passive:!0}),document.documentElement.addEventListener("pointerleave",()=>{Ee.active=!1,Ee.moved=!0,Oe()}),window.addEventListener("pointerdown",d=>{var k;if(d.button!==0||Be.matches||!(d.target instanceof Node)||aa.has(d))return;let h=null,E=null;for(const C of Se){const U=dt(C);if(!(C.pull!==!0||!U||!U.contains(d.target)||U.matches(':disabled, [data-disabled], [aria-disabled="true"]'))){if((k=he.get(C))!=null&&k.by)return;(!E||E.contains(U))&&(h=C,E=U)}}if(!h||!E)return;const S=je(h);if(!S.moved){const C=getComputedStyle(E).translate;S.own=!C||C==="none"?null:C.split(" ")}const p=ke(E,S);S.by={id:d.pointerId,x:d.clientX,y:d.clientY,nowX:d.clientX,nowY:d.clientY,cx:p.x,cy:p.y,lastX:p.x,lastY:p.y,size:Math.max(E.offsetWidth,E.offsetHeight)},S.driftX=S.driftY=0,h.held=!0,Oe()},{passive:!0,capture:!0}),window.addEventListener("pointermove",d=>{var h;for(const E of he.values())((h=E.by)==null?void 0:h.id)===d.pointerId&&(E.by.nowX=d.clientX,E.by.nowY=d.clientY,Oe())},{passive:!0,capture:!0});const Kn=d=>{var h;for(const[E,S]of he)((h=S.by)==null?void 0:h.id)===d.pointerId&&(nt(E,S),Oe())};window.addEventListener("pointerup",Kn,{passive:!0,capture:!0}),window.addEventListener("pointercancel",Kn,{passive:!0,capture:!0});const Dn=()=>{Ee.moved=!0,Oe()};window.addEventListener("pointermove",d=>{d.pointerId===Ae.id&&(Ae.x=d.clientX,Ae.y=d.clientY,Ae.over=d.target,Dn())},{passive:!0,capture:!0}),window.addEventListener("pointerdown",d=>{d.button!==0||aa.has(d)||(Ae.x=d.clientX,Ae.y=d.clientY,Ae.over=d.target,Ae.id=d.pointerId,Dn())},{passive:!0,capture:!0});const go=d=>{if(d.pointerId===Ae.id){Ae.id=-1;for(const h of Ce.values())h.press=!1;Dn()}};window.addEventListener("pointerup",go,{passive:!0,capture:!0}),window.addEventListener("pointercancel",go,{passive:!0,capture:!0}),window.addEventListener("pointerdown",d=>{if(d.button!==0||aa.has(d)||!(d.target instanceof Node))return;const h=d.target instanceof Element?d.target.closest(at):null,E=h&&!h.matches('[data-disabled], [aria-disabled="true"]')?h:null;let S=null,p=null;for(const C of Se){const U=dt(C);!U||U.matches(':disabled, [data-disabled], [aria-disabled="true"]')||(C.button===!0?!(C.pressArea??U).contains(d.target):!E||C.choices===!1||!C.visible||!U.contains(E))||(!p||p.contains(U))&&(S=C,p=U)}const k=S&&ee(S,d.clientX,d.clientY,S.button===!0?void 0:E??void 0);k&&(k.by=d.pointerId)},{passive:!0,capture:!0});const On=d=>{for(const h of Ve.values())h.by===d.pointerId&&(h.by=-1,Oe())};window.addEventListener("pointerup",On,{passive:!0,capture:!0}),window.addEventListener("pointercancel",On,{passive:!0,capture:!0});const zn=d=>{if(d.key!==" "&&d.key!=="Enter")return;const h=d.type==="keydown";if(h&&d.repeat)return;if(!h){for(const U of Ve.values())U.key=!1;return Oe()}const E=document.activeElement;if(!E)return;const S=E.closest(at),p=S&&!S.matches('[data-disabled], [aria-disabled="true"]')?S:null;let k=null,C=null;for(const U of Se){const G=dt(U);if(!(!G||G.matches(':disabled, [data-disabled], [aria-disabled="true"]')))if(U.button===!0){if(!E.contains(U.canvas))continue;const H=ee(U);H&&(H.key=!0)}else p&&U.choices!==!1&&U.visible&&G.contains(p)&&(!C||C.contains(G))&&(k=U,C=G)}if(k&&p){const U=p.getBoundingClientRect(),G=ee(k,U.left+U.width/2,U.top+U.height/2,p);G&&(G.key=!0)}Oe()};window.addEventListener("keydown",zn,!0),window.addEventListener("keyup",zn,!0),window.addEventListener("focusout",()=>{for(const d of Ve.values())d.key=!1;Oe()},!0);const kn=d=>{if(d.key!==" "&&d.key!=="Enter")return;const h=d.type==="keydown";if(h&&d.repeat)return;const E=document.activeElement;for(const[S,p]of Ce){const k=h&&!p.free&&!!E&&E.contains(S.canvas);k&&!p.key&&!p.press&&(p.x=p.bodyX,p.y=0),p.key=k}Oe()};return window.addEventListener("keydown",kn,!0),window.addEventListener("keyup",kn,!0),window.addEventListener("focusout",()=>{for(const d of Ce.values())d.key=!1;Oe()},!0),new MutationObserver(Fe).observe(document.documentElement,{attributes:!0,attributeFilter:["class","data-theme","style"]}),new MutationObserver(Fe).observe(document.body,{attributes:!0,attributeFilter:["data-theme"],subtree:!0}),window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change",Fe),window.addEventListener("resize",Fe,{passive:!0}),t.addEventListener("webglcontextlost",()=>{Je=!0;for(const d of Se)d.lost(),d.ctx.clearRect(0,0,d.canvas.width,d.canvas.height);for(const[d,h]of he){const E=dt(d);d.held=!1,E&&h.moved&&(E.style.translate=""),E&&h.scaled&&(E.style.scale="")}he.clear(),Sn(),Po=void 0}),{add:d=>{Se.add(d),Ct=!0,Oe()},remove:d=>{Se.delete(d),Ce.delete(d),Ve.delete(d),d.button===!0&&(Ct=!0,Oe()),ue.delete(d),We.delete(d),d.near=void 0;const h=he.get(d);if(h){he.delete(d),d.held=!1;const p=dt(d);p&&h.moved&&(p.style.translate=""),p&&h.scaled&&(p.style.scale="")}const E=j.get(d);E&&(j.delete(d),clearTimeout(E.timer),e.deleteTexture(E.pic.tex));const S=w.get(d);S&&(w.delete(d),e.deleteTexture(S.back.tex),e.deleteTexture(S.front.tex))},wake:Oe,light:(d,h)=>{d.button===!0||h!=null&&h.press?ee(d,void 0,void 0,void 0,h==null?void 0:h.on,(h==null?void 0:h.press)===!0&&d.button!==!0,h==null?void 0:h.brief):ee(d,void 0,void 0,(h==null?void 0:h.on)??dt(d)??void 0,void 0,!1,h==null?void 0:h.brief)},lit:d=>{var h,E;return(((h=Ve.get(d))==null?void 0:h.glow.x)??0)>.004||(((E=Ce.get(d))==null?void 0:E.glow.x)??0)>.004},drive:d=>(on.add(d),Je?Sn():Oe(),()=>void on.delete(d)),resolveColor:St}}let Po;function Vn(){return typeof window>"u"?null:(Po===void 0&&(Po=Pl()),Po)}const xr=1.08,Bl=1.04,yr=.08,Dl=6,Ol=.25,Mr=new WeakMap,Sr=.16,Er=.15,ko={x:24,y:20},ao={amount:.5,in:30,out:5,even:4,back:12},Bo={after:120,apart:50};let kr=0,vs=0;function zl(t,e){const n=()=>{const a=Math.max(kr,vs+Bo.after)-performance.now();if(a>0)return t(window.setTimeout(n,a));kr=performance.now()+Bo.apart,t(0),e()};t(window.setTimeout(n,Bo.after))}const ra=24,sa=128,Il=`
${gs}
/* Layered, so a utility class on the host (absolute, fixed) still wins over relative. */
@layer components{:where([data-glass-host]){position:relative;isolation:isolate}}
/* Unlayered on purpose: once the glass draws, it must beat the host's own fill utilities. */
/* No grey flash on a tap: the glass answers the press itself. */
[data-glass-host],[data-glass-anchor]{-webkit-tap-highlight-color:transparent}
[data-glass-host][data-glass-ready]{background:transparent!important;border-color:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
@keyframes glass-marquee{to{transform:translateX(-50%)}}
[data-glass-marquee]{animation:glass-marquee var(--glass-marquee-duration,5s) linear infinite}
/* Swapped labels and icons rise from a soft blur; a check draws itself in. */
@keyframes glass-in{from{opacity:0;filter:blur(3px);transform:translateY(4px)}}
[data-glass-in]{animation:glass-in var(--glass-swap-time,.38s) var(--glass-swap-ease,cubic-bezier(.2,.8,.2,1)) both}
/* What a button says changes letter by letter, each letter out of a blur and the dark (GlassSwap). */
@keyframes glass-letter{from{opacity:0;filter:blur(10px) brightness(0)}}
[data-glass-letter]{animation:glass-letter var(--glass-letter-time,.4s) var(--glass-letter-ease,ease-out) both;animation-delay:calc(var(--glass-c,0) * .01s)}
@keyframes glass-draw{from{stroke-dashoffset:25}}
[data-glass-draw]{stroke-dasharray:25;animation:glass-draw .42s cubic-bezier(.65,0,.35,1) .12s both}
@keyframes glass-spin{to{transform:rotate(1turn)}}
[data-glass-spin]{animation:glass-spin .8s linear infinite}
[data-glass-ready] [data-glass-fallback]{visibility:hidden}
/* A hidden fallback stops moving too. Its marquee ran on unseen, on the main thread, and made the browser work out the page's layers again on every frame of anything else on the page. */
[data-glass-ready] [data-glass-fallback] [data-glass-marquee]{animation:none}
/* Reduced motion keeps what is not movement: a swap fades, a spinner breathes instead of turning. */
@keyframes glass-fade{from{opacity:0}}
@keyframes glass-breathe{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){[data-glass-marquee],[data-glass-draw]{animation:none}[data-glass-in],[data-glass-letter]{animation:glass-fade .15s ease-out both}[data-glass-spin]{animation:glass-breathe 1.6s ease-in-out infinite}}
`;function Sa(t,e){if(Object.is(t,e))return!0;if(Array.isArray(t)&&Array.isArray(e))return t.length===e.length&&t.every((o,r)=>Sa(o,e[r]));if(!oe.isValidElement(t)||!oe.isValidElement(e)||t.type!==e.type||t.key!==e.key)return!1;const n=t.props,a=e.props;for(const o of new Set([...Object.keys(n),...Object.keys(a)])){const r=n[o],s=a[o];if(o==="children"){if(!Sa(r,s))return!1}else if((o==="icon"||(r===null||typeof r!="object")&&typeof r!="function"||(s===null||typeof s!="object")&&typeof s!="function")&&!Object.is(r,s)&&!(typeof r=="function"&&typeof s=="function"))return!1}return!0}function ws({children:t}){const[e,n]=oe.useState({look:t,turn:0}),a=Array.isArray(t);if(!a&&!Sa(e.look,t)&&n({look:t,turn:e.turn+1}),a)return ge.jsx(ge.Fragment,{children:t.map((o,r)=>ge.jsx(ws,{children:o},r))});if(e.turn===0||t===null||t===void 0||typeof t=="boolean")return ge.jsx(ge.Fragment,{children:t});if(typeof t=="string"||typeof t=="number"){const o=String(t);return ge.jsxs(ge.Fragment,{children:[ge.jsx("span",{"aria-hidden":!0,children:Array.from(o,(r,s)=>ge.jsx("span",{"data-glass-letter":"",style:{"--glass-c":s},children:r},s))},e.turn),ge.jsx("span",{className:"sr-only",children:o})]})}return ge.jsx("span",{"data-glass-in":"",style:{display:"inline-flex"},children:t},e.turn)}const Do="duration-[320ms] ease-[cubic-bezier(0.4,0,0.6,1)] motion-reduce:transition-none";function _l({word:t,shown:e,keep:n=!1,children:a}){const o=oe.useRef(null),r=oe.useRef(null),[s,l]=oe.useState();if(oe.useLayoutEffect(()=>{const u=o.current,f=r.current;if(!u)return;const m=()=>{const b=parseFloat(getComputedStyle(u).width),v=f?parseFloat(getComputedStyle(f).width):0;b>0&&(v>0||!f)&&l(A=>A&&A.word===b&&A.icon===v?A:{word:b,icon:v})};m();const g=new ResizeObserver(m);return g.observe(u),f&&g.observe(f),()=>g.disconnect()},[n]),n){const u=`max(var(--glass-open, 0), ${e?1:0})`;return ge.jsxs("span",{className:"inline-flex items-center",children:[a,ge.jsx("span",{"aria-hidden":!e,className:`block overflow-hidden [interpolate-size:numeric-only] transition-[width,opacity] ${Do}`,style:s?{width:`calc(${s.word}px * ${u})`,opacity:u}:{maxWidth:`calc(999px * ${u})`,opacity:u},children:ge.jsx("span",{ref:o,className:"block w-max ps-[var(--glass-gap,0.5em)] whitespace-nowrap",children:t})})]})}const i=s||e?"":"w-0",c=`col-start-1 row-start-1 transition-opacity ${Do}`;return ge.jsxs("span",{className:`relative grid items-center overflow-hidden [interpolate-size:numeric-only] transition-[width] ${Do}`,style:{width:s&&(e?s.word:s.icon)},children:[ge.jsx("span",{"aria-hidden":!e,className:`block ${c} ${i}`,style:{opacity:e?1:0},children:ge.jsx("span",{ref:o,className:"block w-max whitespace-nowrap",children:t})}),ge.jsx("span",{ref:r,"aria-hidden":e,className:`flex w-max items-center justify-self-start ${c}`,style:{opacity:e?0:1},children:a})]})}const ia=new WeakSet;function Nl(t){const e=Vn();if(!e||ia.has(t))return;ia.add(t);const n=new Map;let a=0;e.drive(o=>{let r=!1;const s=t.querySelectorAll("[data-glass-host]");for(const l of t.matches("[data-glass-host]")?[t,...s]:s){const i=l.getBoundingClientRect(),c=`${i.left.toFixed(2)}|${i.top.toFixed(2)}|${i.width.toFixed(2)}|${i.height.toFixed(2)}`;c!==n.get(l)&&(n.set(l,c),l.dispatchEvent(new Event("glass-measure")),r=!0)}return a=r?0:a+o,a<.25&&t.isConnected?!0:(ia.delete(t),!1)})}function _a(){return ge.jsx("style",{href:"liquid-glass",precedence:"default",children:Il})}function bs({material:t="clear",droplet:e="none",tint:n=.6,blur:a=0,backdrop:o,live:r=!1,slack:s=0,except:l,trigger:i,disabled:c=!1,swell:u=!0,pulse:f,pulseHold:m,pull:g=!0,restHeight:b,optics:v}){const A=oe.useRef(null),L=oe.useRef(e);L.current=e;const y=Math.max(0,typeof s=="number"?s:s.x??0),M=Math.max(0,typeof s=="number"?s:s.y??0),x=typeof s=="object"&&!!s.fixedWidth,w=oe.useRef({tint:n,blur:a,optics:v,restHeight:b});w.current={tint:n,blur:a,optics:v,restHeight:b};const P=oe.useRef(null);oe.useEffect(()=>{var R;return(R=P.current)==null?void 0:R.call(P)},[e,n,a,v,b]);const I=oe.useRef(null),j=oe.useRef(m);j.current=m;const te=oe.useRef(null),re=oe.useRef(e);oe.useEffect(()=>{var F;const R=re.current;re.current=e,R!==e&&R!=="none"&&e!=="none"&&((F=te.current)==null||F.call(te))},[e]);const B=oe.useRef(f);return oe.useEffect(()=>{var R;Object.is(B.current,f)||(B.current=f,(R=I.current)==null||R.call(I))},[f]),oe.useEffect(()=>{const R=A.current,F=R==null?void 0:R.parentElement,D=R==null?void 0:R.getContext("2d"),z=c?null:Vn();if(!R||!F||!D||!z)return;const N=t==="clear";let X=0,V=0,$=!1,ie=null,Pe=null,Ue=[1,1,1],Z=[[1,1,1],[1,1,1]],fe=null,ze=1,T=null,ve=!1,ye=1,Ne=!1,Se=!1,Be=!1,Je=!1,ut=!1;const W={canvas:document.createElement("canvas"),ctx:null,key:"",at:0,stale:!0,fill:"",size:"",lx:0,ly:0,sx:0,sy:0,pinned:[],painted:[],pins:[],rigid:!1,ex:0,ey:0,a:1,d:1,e:0,f:0,box:{left:0,top:0,right:0,bottom:0},read:"",scrolled:!1,timer:0,near:void 0},Mt={x:0,v:0},et={x:0,v:0},St={x:0,v:0},Ee={x:1,v:0},Ae={x:0,v:0};let Ce=[];const qe=[],dt=(Le,Lt,ht,mt)=>{const kt=`${Lt.toFixed(1)}|${ht.toFixed(3)}|${mt.toFixed(3)}`;if(qe[Le]===kt)return;qe[Le]=kt;const $t=Ce[Le].el.style;$t.setProperty("--glass-drop-x",`${Lt.toFixed(1)}px`),$t.setProperty("--glass-drop-size",ht.toFixed(3)),$t.setProperty("--glass-drop-out",mt.toFixed(3))};let Bt=0,wt=0;const Et=[];let tt=0,at=0,Ve=0,_=!1;const ee=()=>{_=!1,Je?(et.v+=ko.x,St.v+=ko.y):Ve=Sr};let J=0,le=0,he="",je="",ke="";const nt=Le=>{he!==Le&&(he=Le,Le?F.style.setProperty("--glass-bend",Le):F.style.removeProperty("--glass-bend"))},ft=()=>1+2*Dl/Math.max(X,1),O={canvas:R,ctx:D,dirty:!0,visible:!1,button:u,pull:g&&u,grow:1,step:(Le,Lt)=>{if(Lt){Mt.x=et.x=St.x=Mt.v=et.v=St.v=0,Ae.x=$&&L.current==="apart"?1:0,Ae.v=0;for(const Oe of Et)Oe.x=Ae.x,Oe.v=0;return tt=Ae.x?0:1,le=Je?1:0,at=Ve=J=0,_=!1,nt(""),Ee.x=1,O.grow=1,ye!==1&&(O.dirty=!0),ye=1,!1}const ht=at>0;at=Math.max(0,at-Le);const mt=Ve>0;Ve=Math.max(0,Ve-Le);const kt=Je||ht||mt?1:0,$t=Be||u&&O.held===!0||ht,Kt=$t?Math.min(xr,ft()):kt?Math.min(Bl,ft()):1,on=Ft(Mt,$t?1:0,Vt.press,Le),ln=Ft(et,kt,Vt.hoverX,Le),Xt=Ft(St,kt,Vt.hoverY,Le),mn=Ft(Ee,Kt,Vt.press,Le),Zt=L.current==="apart"&&O.visible&&!Be,Sn=Ce.length>0;let Dt=$?Ft(Ae,Zt?1:0,Sn?Zt?Vt.budBody:Vt.budIn:Zt?Vt.dropletOut:Vt.dropletIn,Le):!1;wt=Sn&&Zt?wt+Le:0;for(let Oe=0;Oe<Ce.length;Oe++){const Fe=Zt&&wt>=fn.wait+(Oe?fn.lead+(Oe-1)*fn.stagger:0);(Ft(Et[Oe]??(Et[Oe]={x:0,v:0}),Fe?1:0,Fe?Vt.budOut:Vt.budIn,Le)||Zt&&!Fe)&&(Dt=!0)}tt=K(tt+(Zt?-1:1)*Le*12),_&&(Zt||Ae.x<Er)&&ee(),J=K(J+((ht?1:0)-J)*Math.min(1,Le*(ht?ao.in:ao.out))),!ht&&J<.004&&(J=0),le=K(le+(kt-le)*Math.min(1,Le*(kt>le?ao.even:ao.back)));const Ot=J*ao.amount*2*yr;nt(J?`${(1+Ot*(et.x-le)*V/Math.max(X,1)).toFixed(4)} ${(1+Ot*(St.x-le)).toFixed(4)}`:""),O.grow=Ee.x;const En=1-ye>.004;return ye=En?ye+(1-ye)*Math.min(1,Le*14):1,on||ln||Xt||mn||Dt||ht||mt||_||J>0||En||N&&r&&O.visible},lens:Le=>{var Pt,cn,Re,Ht;if(Le){X=F.offsetWidth,V=F.offsetHeight;const Ge=getComputedStyle(F),ot=we=>we.endsWith("%")?Math.min(X,V)*parseFloat(we)/100:parseFloat(we)||0,it=ot(Ge.borderTopLeftRadius);ie=it>=Math.min(X,V)/2-.5?null:it;const qt=[it,ot(Ge.borderTopRightRadius),ot(Ge.borderBottomRightRadius),ot(Ge.borderBottomLeftRadius)];Pe=ie!==null&&qt.some(we=>Math.abs(we-it)>.01)?qt:null;const Tt=$,yt=L.current==="none"?[]:[...F.children].filter(we=>we.hasAttribute("data-glass-drop"));$=yt.length>0,Ce=yt.length>1?yt.map(we=>({x:we.offsetLeft+F.clientLeft+we.offsetWidth/2-X/2,y:we.offsetTop+F.clientTop+we.offsetHeight/2-V/2,r:we.offsetWidth/2,el:we})).sort((we,me)=>we.x-me.x).slice(0,4):[],qe.length=0,Bt=Ce.length?Math.max(0,X/2-(Ce[0].x-Ce[0].r-Math.max(0,Ce[1].x-Ce[1].r-Ce[0].x-Ce[0].r))):0,$!==Tt&&z.wake();const De=z.resolveColor(Ho(F.parentElement));if(Ue=[De[0],De[1],De[2]],N){const we=w.current.optics,me=.2126*Ue[0]+.7152*Ue[1]+.0722*Ue[2],xe=(we==null?void 0:we.tintColor)||getComputedStyle(F).getPropertyValue("--glass-tint").trim()||(me>.5?"":((Pt=we==null?void 0:we.dark)==null?void 0:Pt.tintColor)??""),Ke=xe?z.resolveColor(xe):null,Qe=Ke?[Ke[0],Ke[1],Ke[2]]:me>.5?[1,1,1]:[0,0,0],Rt=.2126*Qe[0]+.7152*Qe[1]+.0722*Qe[2]>.5?"light":"dark";F.dataset.glassTone!==Rt&&(F.dataset.glassTone=Rt),ve=Rt==="dark",Z=[Qe,Qe];const lt=ve?{...we,...we==null?void 0:we.dark}:we,gt=lt!=null&&lt.borderColor&&(lt.borderAlpha??0)>0?z.resolveColor(lt.borderColor):null;fe=gt?[[gt[0],gt[1],gt[2]],[gt[0],gt[1],gt[2]]]:null,ze=gt?K(((lt==null?void 0:lt.borderAlpha)??0)*gt[3]):1;const At=((lt==null?void 0:lt.outlineAlpha)??0)>0?z.resolveColor((lt==null?void 0:lt.outlineColor)||"#000000"):null;T=At?{color:[At[0],At[1],At[2]],alpha:K(((lt==null?void 0:lt.outlineAlpha)??0)*At[3])}:null,ye=1,Se=!0}else{const we="glassReady"in F.dataset,me=F.style.transition;F.style.transition="none",we&&delete F.dataset.glassReady;const xe=getComputedStyle(F),Ke=z.resolveColor(xe.backgroundColor),Qe=xe.borderTopStyle==="solid"&&parseFloat(xe.borderTopWidth)||0,Rt=z.resolveColor(xe.borderTopColor),lt=xe.backgroundImage!=="none"||xe.borderTopStyle!=="solid"&&xe.borderTopStyle!=="none";we&&(F.dataset.glassReady="",getComputedStyle(F).backgroundColor),F.style.transition=me;const gt=Un(Ue,[Ke[0],Ke[1],Ke[2]],Ke[3]),At=Qe>0&&Rt[3]>.02?Un(gt,[Rt[0],Rt[1],Rt[2]],Rt[3]):null;Ne=lt||Ke[3]<.02&&!At;const vt=Se?Un(Z[0],Z[1],ye):gt,Zn=Se&&fe?Un(fe[0],fe[1],ye):At??gt,He=Se&&(vt.some((Ye,Qt)=>Math.abs(Ye-gt[Qt])>.004)||!!fe!=!!At);Z=[vt,gt],fe=At?[Zn,At]:null,ye=He?0:1,Se=!0,He&&z.wake()}}if(X<2||V<2)return null;if(Ne)return ut&&(ut=!1,delete F.dataset.glassReady),null;const Lt=K(Mt.x,-.12,1.15),ht=Math.max(.5,Ee.x),mt=Ze(1,Math.min(xr,ft()),Lt)/ht,kt=V*yr/ht,$t=Ce.length>0,Kt=$?K(Ae.x,0,$t?1.2:1.06):0,on=$t?Bt*Kt:V*(1+Ol)*Kt,ln=Math.max(1,w.current.restHeight??V),Xt=V/2*mt+kt*St.x,mn=(X/2-V/2)*mt+kt*Ze(et.x-St.x,et.x*.5,hn(0,.15,Kt)),Zt=$t?Math.ceil((Ce[Ce.length-1].x-(X/2-Bt))*fn.overshoot)+2:0,Sn=Math.max(X/2*mt+kt*et.x,!$t&&Kt>.001?mn+Xt:0),Dt=((cn=O.pulled)==null?void 0:cn.sx)??1,Ot=((Re=O.pulled)==null?void 0:Re.sy)??1,En=Dt===1&&Ot===1?0:Math.max(X,V)<=ct.smallUntil?ct.smallStretchMax:ct.stretchMax,Oe=u?Math.ceil(ps(V)/4)+3:0,Fe=w.current.optics,Kn=((Fe==null?void 0:Fe.shadow)??1)>0,Dn=(u?34:34*.6)*Math.max(.05,(Fe==null?void 0:Fe.shadowSoftness)??1)*1.5,go=((u?22:22*.5)*Math.max(0,(Fe==null?void 0:Fe.shadowOffset)??1)*1.6+Dn)/lo,On=Kn&&((Fe==null?void 0:Fe.shadowSoftness)??1)>1?Math.ceil(ln*Dn/lo)+8:0,zn=(Fe==null?void 0:Fe.bendMode)!=="bezel"?0:Fe.bendDepth===void 0?Math.min(.3*Math.min(X,V),36):K(Fe.bendDepth)*Math.min(X,V)/2,kn=zn>0?{depth:zn,bend:((Fe==null?void 0:Fe.refraction)??2)*.5*zn,zoom:Fe==null?void 0:Fe.zoom,split:.2*Math.max(0,(Fe==null?void 0:Fe.dispersion)??.6),shine:Fe==null?void 0:Fe.rimShine}:void 0,d=kn&&kn.bend<0?Math.ceil(-kn.bend)+2:0,h=Math.max(8,Math.ceil(Sn*(1+En)-X/2+2),Oe,Zt,On,d),E=Math.max(10,Math.ceil(Xt*(1+En)-V/2+2),Oe,Math.ceil(On/3),d),S=Math.max(Kn?Math.round(ln*Math.max(.8,go+.08)+4)+(On?8:0):E,d),p=E+(y>0||M>0?(ra-(Math.ceil(V)+E+S)%ra)%ra:0),k=y>0&&!x?(sa-(Math.ceil(X)+2*h)%sa)%sa:0,C=`${h+X/2}px ${p+V/2}px`,U=Dt===1&&Ot===1?"":`${(1/Dt).toFixed(6)} ${(1/Ot).toFixed(6)}`;(U!==je||U&&C!==ke)&&(R.style.transformOrigin=ke=C,R.style.scale=je=U);const G=F.getBoundingClientRect(),H=K(Mt.x),Y=ln/lo,Q=Ze(lo*.42,62,H),ae=ie===null?999:ie*(Xt/(V/2)),pe=Pe?Pe.map(Ge=>Ge*(Xt/(V/2))):void 0,{tint:_e,blur:rt,optics:q}=w.current,bt=Math.max(K((q==null?void 0:q.light)??1,0,3),1e-4),pt=V*.34*Ot*hn(0,.15,Kt)*(1-hn(.8,1,Kt)),Gt=Math.hypot(Xt*Ot,on*mt*Dt/2)-Xt*Ot,st=$t?Ce.flatMap((Ge,ot)=>{var De;const it=Math.min(((De=Et[ot])==null?void 0:De.x)??0,1+fn.overshoot),qt=Ze(fn.seed,1,hn(0,Math.min(1,fn.grown+ot*fn.grownStep),it)),Tt=Ze(Ze(Ce[0].x,Ge.x,K(fn.from)),Ge.x,it);if(dt(ot,Tt-Ge.x,qt,K(it)),it<=.001)return[];const yt=ln*fn.softness*hn(0,.15,it)*(1-hn(.8,1,it));return[{x:Tt,y:Ge.y,r:Ge.r*qt,k:yt*(1-.6*tt)}]}):void 0;return{left:-h-F.clientLeft,top:-p-F.clientTop,width:X+2*h+k,height:V+p+S,unit:Y,cx:h+X/2,cy:p+V/2,hx:((X/2-on/2)*mt+kt*et.x)*Dt,hy:Xt*Ot,radius:ae,corners:pe,bodyX:-on/2*mt*Dt,droplets:st,droplet:!$t&&Kt>.001?{x:mn*Dt,r:Xt*Ot,k:Ze(pt,Math.min(pt,4*Gt),tt)}:void 0,bevel:(ie===null?Q:Math.min(Q,ae/Y*1.2))*Math.max(.05,(q==null?void 0:q.bevel)??1),band:ie===null||$?void 0:Q*.35*Math.max(.05,(q==null?void 0:q.bendDepth)??1),shadow:.12*Ze(.55,1,H)*Math.max(0,(q==null?void 0:q.shadow)??1)/bt,shadowSoftness:34*Ze(.6,1,H)*Math.max(.05,(q==null?void 0:q.shadowSoftness)??1),shadowOffset:22*Ze(.5,1,H)*Math.max(0,(q==null?void 0:q.shadowOffset)??1),shadowFlush:q==null?void 0:q.shadowFlush,strength:bt,tune:q&&{rim:q.rim,rimWidth:q.rimWidth,fresnel:q.fresnel,inner:q.inner,reflection:q.reflection,caustic:q.caustic,mirror:q.mirror,bendCurve:q.bendCurve,bendDepth:q.bendDepth,saturation:q.saturation,frostEdge:q.frostEdge},color:Un(Z[0],Z[1],ye),border:fe?Un(fe[0],fe[1],ye):void 0,borderAlpha:N?ze:void 0,borderWidth:N?q==null?void 0:q.borderWidth:void 0,outline:N&&T?{...T,width:Math.max(0,(q==null?void 0:q.outlineWidth)??1)}:void 0,surface:Ue,edgeClear:.2,cursorLight:(q==null?void 0:q.cursorLight)??!0,pointerLight:!0,reflection:N?{height:ln,live:r,paint:(Ge,ot)=>{const it=F.getBoundingClientRect(),qt={left:it.left+(it.width-X)/2-h,top:it.top+(it.height-V)/2-p,width:X+2*h+k,height:V+p+S};ms(Ge,(o?F.closest(o):null)??document.body,qt,ot,{skip:Tt=>Tt===F||Tt.hasAttribute("data-glass-skip")||!!l&&Tt.matches(l),onStale:se})}}:void 0,refraction:N?{paint:Ge=>{Ge.translate(h,p);const ot=Al(Ue),it=ot!==W.fill;W.fill=ot,Ge.fillStyle=ot,Ge.fillRect(-h,-p,X+2*h+k,V+p+S);const qt=(o?F.closest(o):null)??document.body,Tt=F.getBoundingClientRect(),yt=Tt.left+(Tt.width-X)/2,De=Tt.top+(Tt.height-V)/2,we=Ge.canvas,me=`${we.width}:${we.height}:${Math.round(yt*2)}:${Math.round(De*2)}:${Math.round(scrollX)}:${Math.round(scrollY)}`,xe=performance.now();W.ctx||(W.ctx=W.canvas.getContext("2d"));const Ke={left:yt-h,top:De-p,right:yt+X+h,bottom:De+V+S},Qe=yt-W.lx+scrollX-W.sx,Rt=De-W.ly+scrollY-W.sy,lt=W.pinned.filter($e=>{const jt=$e.getBoundingClientRect();return jt.width>0&&jt.height>0&&jt.right>Ke.left&&jt.left<Ke.right&&jt.bottom>Ke.top&&jt.top<Ke.bottom}),gt=scrollX===W.sx&&scrollY===W.sy?lt.every($e=>W.painted.includes($e)):W.rigid&&!lt.length&&!W.pins.some($e=>$e.right>Qe-h&&$e.left<Qe+X+h&&$e.bottom>Rt-p&&$e.top<Rt+V+S),At=!r&&gt&&W.size===`${we.width}:${we.height}`&&Math.abs(Qe)<.05&&Math.abs(Rt)<.05,vt=Ge.getTransform(),Zn=me!==W.key,He=!r&&W.ex+W.ey>0&&gt&&vt.a===W.a&&vt.d===W.d&&Qe-h>W.box.left-.05&&Rt-p>W.box.top-.05&&Qe+X+h<W.box.right+.05&&Rt+V+S<W.box.bottom+.05,Ye=W.scrolled;W.scrolled=!1,W.near!==O.near&&(W.near=O.near,W.stale=!0);const Qt=xe-W.at>(r?12:120),wn=At&&Ye,Jt=!!W.ctx&&(W.stale||(He?it:Zn&&!At||Qt&&!wn));if(clearTimeout(W.timer),W.timer=0,W.ctx&&Jt){W.stale=!1,W.key=me,W.at=xe,W.size=`${we.width}:${we.height}`,W.lx=yt,W.ly=De,W.sx=scrollX,W.sy=scrollY;const $e=r?0:y,jt=r?0:M,Tn=Math.round($e*vt.a),Rn=Math.round(jt*vt.d);W.ex=Tn,W.ey=Rn,W.a=vt.a,W.d=vt.d,W.e=vt.e,W.f=vt.f,W.box={left:-h-$e,top:-p-jt,right:X+h+$e,bottom:V+S+jt};const vo={left:Ke.left-$e,top:Ke.top-jt,right:Ke.right+$e,bottom:Ke.bottom+jt};(W.canvas.width!==we.width+2*Tn||W.canvas.height!==we.height+2*Rn)&&(W.canvas.width=we.width+2*Tn,W.canvas.height=we.height+2*Rn);const An=W.ctx;An.setTransform(1,0,0,1,0,0),An.clearRect(0,0,W.canvas.width,W.canvas.height),An.setTransform(vt.a,vt.b,vt.c,vt.d,vt.e+Tn,vt.f+Rn);const bn={pinned:[],touched:!1,loose:!1};Go(An,qt,{origin:{left:yt,top:De},region:vo,pinnedIn:Ke,skip:un=>{var zt;return un===F||un.hasAttribute("data-glass-skip")||!!((zt=O.near)!=null&&zt.includes(un))||!!l&&un.matches(l)},onStale:()=>{W.stale=!0,O.dirty=!0,z.wake()},found:bn}),W.pinned=bn.pinned,W.rigid=!bn.loose,W.painted=[],W.pins=[];for(const un of bn.touched?bn.pinned:[]){const zt=un.getBoundingClientRect();zt.width>0&&zt.height>0&&zt.right>Ke.left&&zt.left<Ke.right&&zt.bottom>Ke.top&&zt.top<Ke.bottom&&(W.painted.push(un),W.pins.push({left:zt.left-yt,top:zt.top-De,right:zt.right-yt,bottom:zt.bottom-De}))}}Ge.save(),Ge.setTransform(1,0,0,1,0,0);const pn=He&&!Jt,Jn=pn?-Math.round(W.ex+W.a*Qe+W.e-vt.e):-W.ex,en=pn?-Math.round(W.ey+W.d*Rt+W.f-vt.f):-W.ey;Ge.drawImage(W.canvas,Jn,en),Ge.restore(),(pn?!At||!Ye&&xe-W.at>Bo.after:wn&&Qt&&!Jt)&&zl($e=>W.timer=$e,()=>{W.stale=!0,O.repaint=!0,z.wake()});const Qn=`${we.width}:${we.height}:${Jn}:${en}`,eo=Qn!==W.read;return W.read=Qn,pn&&eo&&(vs=xe),Jt||it||eo},refract:Ze(44,37,H)*Math.max(0,(q==null?void 0:q.refraction)??1),magnify:Math.max(0,(q==null?void 0:q.magnify)??0),dispersion:Math.max(0,(q==null?void 0:q.dispersion)??.12),blurCenter:Math.max(0,(q==null?void 0:q.clearBlur)??.35),blurEdge:Math.max(0,(q==null?void 0:q.clearBlurEdge)??2.2),frost:K(ve?((Ht=q==null?void 0:q.dark)==null?void 0:Ht.tint)??_e:_e),blur:rt,blurMix:q==null?void 0:q.frostMix,radial:(q==null?void 0:q.bendMode)==="radial"?.065*Math.max(0,(q==null?void 0:q.refraction)??1):void 0,bezel:kn}:void 0,screenX:G.left+G.width/2,screenY:G.top+G.height/2,scale:G.width/Math.max(X*Dt,.001)}},drawn:()=>{ut||(ut=!0,F.dataset.glassReady="")},lost:()=>{delete F.dataset.glassReady,O.grow=1}},ce=()=>F.matches(":disabled, [aria-disabled='true']"),se=()=>{O.dirty=!0,z.wake()};P.current=se,te.current=()=>{!u||F.matches(":disabled")||($&&L.current==="merged"&&Ae.x>=Er?_=!0:ee(),se())},I.current=()=>{!u||F.matches(":disabled")||(Je&&(et.v+=ko.x,St.v+=ko.y),at=Math.max(0,j.current??Sr),z.light(O),se())},Mr.set(F,()=>{z.light(O),se()});const Me=()=>Mr.delete(F),Ie=()=>{!u||ce()||(Be=!0,z.wake())},Te=()=>{Be=!1,z.wake()},be=Le=>{!u||Le.pointerType!=="mouse"||ce()||(Je=!0,se())},de=()=>{Be=!1,Je=!1,se()},ue=(i?F.closest(i):null)??F;ue!==F&&(O.pressArea=ue),ue.addEventListener("pointerdown",Ie),ue.addEventListener("pointerup",Te),ue.addEventListener("pointercancel",Te),ue.addEventListener("pointerenter",be),ue.addEventListener("pointerleave",de);const We=new IntersectionObserver(([Le])=>{O.visible=Le.isIntersecting,se()});We.observe(F);const Ct=new ResizeObserver(se);Ct.observe(F),F.addEventListener("glass-measure",se);const rn=new MutationObserver(se);rn.observe(F,{childList:!0,attributes:!0,attributeFilter:["class","disabled","aria-pressed","aria-checked","aria-selected","aria-expanded","data-state"]});const sn=Le=>{const Lt=Le.target instanceof Element?Le.target:null;if(!Lt)W.scrolled=!0;else if(Lt.contains(F))W.stale=!0;else{const ht=Lt.getBoundingClientRect(),mt=R.getBoundingClientRect();if(!(ht.right>mt.left&&ht.left<mt.right&&ht.bottom>mt.top&&ht.top<mt.bottom))return}O.repaint=!0,z.wake()};return N&&addEventListener("scroll",sn,{passive:!0,capture:!0}),z.add(O),()=>{z.remove(O),clearTimeout(W.timer),D.clearRect(0,0,R.width,R.height),We.disconnect(),Ct.disconnect(),F.removeEventListener("glass-measure",se),rn.disconnect(),removeEventListener("scroll",sn,{capture:!0}),ue.removeEventListener("pointerdown",Ie),ue.removeEventListener("pointerup",Te),ue.removeEventListener("pointercancel",Te),ue.removeEventListener("pointerenter",be),ue.removeEventListener("pointerleave",de),delete F.dataset.glassReady,delete F.dataset.glassTone,F.style.removeProperty("--glass-bend");for(const Le of Ce)for(const Lt of["--glass-drop-x","--glass-drop-size","--glass-drop-out"])Le.el.style.removeProperty(Lt);R.style.scale="",P.current=null,I.current=null,te.current=null,Me()}},[t,o,r,y,M,x,l,i,c,u,g]),ge.jsxs(ge.Fragment,{children:[ge.jsx(_a,{}),ge.jsx("canvas",{ref:A,"aria-hidden":!0,style:{position:"absolute",zIndex:-1,maxWidth:"none",pointerEvents:"none",width:0,height:0}})]})}const Ut={span:420,reach:1.15,peek:.08,tight:28,pull:.16,falloff:.45,haze:16,crest:22,trough:8,wake:14,split:2},Ul=120,Wl=`#version 300 es
in vec2 aPos;
out vec2 vUV;
void main() {
  vUV = aPos * 0.5 + 0.5;
  vUV.y = 1.0 - vUV.y;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,$l=`#version 300 es
precision highp float;
in vec2 vUV;
out vec4 outColor;
uniform sampler2D uPage;
uniform vec2  uRes;     // the field, CSS px
uniform float uDpr;
uniform vec2  uO;       // the point, CSS px from the field's top left
uniform float uSpan;    // the length the lean is measured by, CSS px
uniform float uReach;   // where the field ends, CSS px from the point
uniform float uScale;   // 0..1, how hard the page moves, by the span
uniform float uGather;  // 0..1, pull towards the point (a lean its caller drives: up to 2)
uniform float uHaze;    // 0..1, how much the gather softens
uniform float uFront;   // the crest, CSS px from the point
uniform float uWidth;   // crest half-width, CSS px
uniform float uRing;    // 0..1, ripple strength (fades as it travels)
uniform vec2  uLean;    // the pull at the point, and the share of the span it fades over
uniform vec4  uWave;    // the haze, the crest, the trough and the wake, CSS px
uniform float uSplit;   // how far apart the colours are read at the crest, CSS px
uniform vec4  uKeep;    // what is left as it is: its centre and its half size, CSS px (no size: nothing is)
uniform float uKeepR;   // its corner radius, CSS px

vec4 page(vec2 p, float lod) {
  return textureLod(uPage, clamp(p / uRes, vec2(0.0), vec2(1.0)), lod);
}

vec4 soft(vec2 p, float r) {
  if (r < 0.4) return page(p, 0.0);
  float lod = max(0.0, log2(r * uDpr / 5.0));
  vec4 acc = page(p, lod);
  for (int i = 1; i < 16; i++) {
    float fi = float(i);
    float a = fi * 2.39996;
    acc += page(p + vec2(cos(a), sin(a)) * sqrt(fi / 16.0) * r, lod);
  }
  return acc / 16.0;
}

void main() {
  vec2 px = vUV * uRes;
  vec2 d = px - uO;
  float dist = length(d);
  vec2 dir = dist > 0.001 ? d / dist : vec2(0.0);
  // The field ends where nothing is moved any more: past it the page itself shows.
  float within = 1.0 - smoothstep(0.6 * uReach, uReach, dist);

  // Gather: read further out near the point, so the page there is drawn in towards it. The
  // softening rings it: the point is where something is about to stand, and the blur comes in around it.
  float near = exp(-dist / (uLean.y * uSpan));
  vec2 move = d * uGather * uLean.x * near;
  float blur = uHaze * uWave.x * uScale * near * near * smoothstep(48.0, 48.0 + 0.22 * uSpan, dist);

  // The crest pushes the page on as it passes and a weaker trough behind it pulls back, so the
  // surface ripples and springs flat. It runs out of the point, every way alike.
  float u = (dist - uFront) / uWidth;
  float crest = exp(-u * u);
  float trough = exp(-pow((u + 2.6) / 1.4, 2.0));
  move -= dir * (crest * uWave.y - trough * uWave.z) * uRing * uScale;
  // Heaviest just behind the crest, easing out ahead of it and over a longer run behind.
  blur += uWave.w * uScale * uRing * exp(-pow((u * 0.5 + 0.2) / 0.9, 2.0));

  move *= within;
  blur *= within;

  // The picture shows only where it differs from the page under it.
  float shown = smoothstep(0.2, 1.2, length(move) + blur);
  // What was pressed is left as it is, live: the page leans in around it.
  if (uKeep.z > 0.0) {
    vec2 q = abs(px - uKeep.xy) - uKeep.zw + uKeepR;
    shown *= smoothstep(-0.5, 0.5, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uKeepR);
  }
  // Where it does not show, the picture is not read at all. (Only this: the lines above stay as
  // they are written. Keeping the ripple's own lines for when a ripple runs would spare three
  // exponentials a pixel, and the compiler then rounds one value in two million another way.)
  if (shown <= 0.0) {
    outColor = vec4(0.0);
    return;
  }

  vec2 sp = px + move;
  vec4 col = soft(sp, blur);

  // A hairline of colour either side of the crest, as soft as the page around it.
  float split = crest * uRing * uSplit * uScale * within;
  if (split > 0.3) {
    float lod = max(0.0, log2(blur * uDpr / 5.0));
    col.r = page(sp + dir * split, lod).r;
    col.b = page(sp - dir * split, lod).b;
  }

  outColor = vec4(col.rgb * shown, shown);
}`,To=.19;function Xl(t,e,n,a){const o=l=>l*t*Math.exp(-l/n)+e*Math.exp(-2*l/n);if(t*n/Math.E+e*Math.exp(-96/n)<To)return 0;if(o(a)>=To)return a;let r=Math.min(n,a);if(o(r)<To)return r;let s=a;for(let l=0;l<24;l++){const i=(r+s)/2;o(i)>=To?r=i:s=i}return s}let Wn;function xs(){if(Wn!==void 0)return Wn;Wn=null;const t=document.createElement("canvas"),e=t.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1}),n=document.createElement("canvas"),a=n.getContext("2d");if(!e||!a)return null;const o=(u,f)=>{const m=e.createShader(u);return m?(e.shaderSource(m,f),e.compileShader(m),m):null},r=o(e.VERTEX_SHADER,Wl),s=o(e.FRAGMENT_SHADER,$l),l=e.createProgram();if(!r||!s||!l)return null;if(e.attachShader(l,r),e.attachShader(l,s),e.linkProgram(l),!e.getProgramParameter(l,e.LINK_STATUS)){for(const u of[r,s])e.getShaderParameter(u,e.COMPILE_STATUS)||console.warn("[liquid-glass] gather shader failed to compile",e.getShaderInfoLog(u));return null}e.useProgram(l),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW);const i=e.getAttribLocation(l,"aPos");e.enableVertexAttribArray(i),e.vertexAttribPointer(i,2,e.FLOAT,!1,0,0),e.uniform1i(e.getUniformLocation(l,"uPage"),0);const c={};for(const u of["uRes","uDpr","uO","uSpan","uReach","uScale","uGather","uHaze","uFront","uWidth","uRing","uLean","uWave","uSplit","uKeep","uKeepR"])c[u]=e.getUniformLocation(l,u);return t.setAttribute("aria-hidden","true"),t.setAttribute("data-glass-skip",""),t.setAttribute("data-glass-gather",""),t.style.cssText="position:fixed;z-index:2147482999;pointer-events:none;margin:0",t.addEventListener("webglcontextlost",()=>{tn==null||tn.end(),Wn=null}),Wn={canvas:t,gl:e,at:c,tex:null,tw:0,th:0,picture:n,ctx:a},Wn}let tn=null;function Gl(t,e,n,a){if(!Hl())return null;const o=Vn(),r=xs();if(!o||!r)return null;const{canvas:s,gl:l,at:i,picture:c,ctx:u}=r,f=Math.max(120,e.span??Ut.span),m=f*Ut.reach,g=Math.max(0,Math.floor(t.x-m)),b=Math.max(0,Math.ceil(e.above??0),Math.floor(t.y-m)),v=Math.min(innerWidth,Math.ceil(t.x+m)),A=Math.min(innerHeight,Math.ceil(t.y+m)),L=v-g,y=A-b;if(L<8||y<8)return null;const M=Math.min(2,devicePixelRatio||1),x=(tn==null?void 0:tn.gather)??0;tn==null||tn.end();const w=T=>{var ve;return T.hasAttribute("data-glass-skip")||!!((ve=e.skip)!=null&&ve.call(e,T))};let P=!1;const I=()=>{P=!1,u.setTransform(M,0,0,M,0,0),u.fillStyle=Ho(document.body),u.fillRect(0,0,L,y),Go(u,document.body,{origin:{left:g,top:b},region:{left:g,top:b,right:v,bottom:A},skip:w,onStale:()=>void(P=!0)}),l.texSubImage2D(l.TEXTURE_2D,0,0,0,l.RGBA,l.UNSIGNED_BYTE,c),l.generateMipmap(l.TEXTURE_2D)},j=()=>document.getAnimations().some(T=>{var Ne;if(T.playState!=="running")return!1;const ve=(Ne=T.effect)==null?void 0:Ne.target;if(!ve)return!1;for(let Se=ve;Se;Se=Se.parentElement)if(w(Se))return!1;const ye=ve.getBoundingClientRect();return ye.width>0&&ye.height>0&&ye.right>g&&ye.left<v&&ye.bottom>b&&ye.top<A});c.width=Math.round(L*M),c.height=Math.round(y*M),s.width=c.width,s.height=c.height,s.style.left=`${g}px`,s.style.top=`${b}px`,s.style.width=`${L}px`,s.style.height=`${y}px`,l.viewport(0,0,s.width,s.height),l.activeTexture(l.TEXTURE0),!r.tex||r.tw!==c.width||r.th!==c.height?(r.tex&&l.deleteTexture(r.tex),r.tex=l.createTexture(),l.bindTexture(l.TEXTURE_2D,r.tex),l.texParameteri(l.TEXTURE_2D,l.TEXTURE_WRAP_S,l.CLAMP_TO_EDGE),l.texParameteri(l.TEXTURE_2D,l.TEXTURE_WRAP_T,l.CLAMP_TO_EDGE),l.texParameteri(l.TEXTURE_2D,l.TEXTURE_MAG_FILTER,l.LINEAR),l.texParameteri(l.TEXTURE_2D,l.TEXTURE_MIN_FILTER,l.LINEAR_MIPMAP_LINEAR),l.texStorage2D(l.TEXTURE_2D,Math.floor(Math.log2(Math.max(c.width,c.height)))+1,l.RGBA8,c.width,c.height),r.tw=c.width,r.th=c.height):l.bindTexture(l.TEXTURE_2D,r.tex),I();let te=performance.now();const re=K(f/600,.25,1),B=.5*m/Math.sqrt(Ut.tight);l.uniform2f(i.uRes,L,y),l.uniform1f(i.uDpr,M),l.uniform2f(i.uO,t.x-g,t.y-b),l.uniform1f(i.uSpan,f),l.uniform1f(i.uReach,m),l.uniform1f(i.uScale,re),l.uniform1f(i.uWidth,B);const R=Ut.pull,F=Ut.falloff*f,D=(e.haze??Ut.haze)*re;l.uniform2f(i.uLean,R,Ut.falloff),l.uniform4f(i.uWave,e.haze??Ut.haze,Ut.crest,Ut.trough,Ut.wake),l.uniform1f(i.uSplit,Ut.split);const z=e.keep&&parseFloat(getComputedStyle(e.keep).borderTopLeftRadius)||0;let N="";const X=()=>{var ye;const T=(ye=e.keep)==null?void 0:ye.getBoundingClientRect(),ve=T?`${T.left},${T.top},${T.width},${T.height}`:"";!T||ve===N||(N=ve,l.uniform4f(i.uKeep,T.left+T.width/2-g,T.top+T.height/2-b,T.width/2,T.height/2),l.uniform1f(i.uKeepR,Math.min(T.width/2,T.height/2,z)))};l.uniform4f(i.uKeep,0,0,0,0),l.uniform1f(i.uKeepR,0),X();const V=performance.now();let $=!1,ie=()=>{};const Pe=()=>{$||($=!0,ie(),removeEventListener("scroll",Ue,{capture:!0}),removeEventListener("resize",Pe),s.remove(),tn===Z&&(tn=null))},Ue=()=>{a!=null&&a()||Pe()},Z={end:Pe,gather:x};tn=Z;let fe=!0;const ze=()=>{var W;if($)return!1;const T=performance.now();a!=null&&a()||(P?I():T-te>=Ul&&(te=T,j()&&I())),(W=e.keep)!=null&&W.isConnected&&!(a!=null&&a())&&X();const ve=n(T-V,x,m);if(!ve)return Pe(),!1;Z.gather=ve.gather;const ye=ve.ring>0?m:Xl(Math.abs(ve.gather)*R,Math.abs(ve.haze)*D,F,m);if(ye<=0)return fe||(fe=!0,l.clearColor(0,0,0,0),l.clear(l.COLOR_BUFFER_BIT)),!0;fe=!1,l.uniform1f(i.uGather,ve.gather),l.uniform1f(i.uHaze,ve.haze),l.uniform1f(i.uFront,ve.front),l.uniform1f(i.uRing,ve.ring),l.clearColor(0,0,0,0),l.clear(l.COLOR_BUFFER_BIT);const Ne=Math.max(0,Math.floor((t.x-g-ye-1)*M)),Se=Math.min(s.width,Math.ceil((t.x-g+ye+1)*M)),Be=Math.max(0,Math.floor((t.y-b-ye-1)*M)),Je=Math.min(s.height,Math.ceil((t.y-b+ye+1)*M)),ut=Se-Ne<s.width||Je-Be<s.height;return ut&&(l.enable(l.SCISSOR_TEST),l.scissor(Ne,s.height-Je,Math.max(0,Se-Ne),Math.max(0,Je-Be))),l.drawArrays(l.TRIANGLES,0,3),ut&&l.disable(l.SCISSOR_TEST),!0};return addEventListener("scroll",Ue,{capture:!0,passive:!0}),addEventListener("resize",Pe),l.clearColor(0,0,0,0),l.clear(l.COLOR_BUFFER_BIT),document.body.appendChild(s),ie=o.drive(ze),{end:Pe,canvas:s}}function Hl(){return typeof window>"u"||document.hidden||matchMedia("(prefers-reduced-motion: reduce)").matches?!1:!!Vn()&&!!xs()}const Tr=2;function ql(t,e={}){let n=0,a=0,o=0,r=0,s=!1;const l=Gl(t,e,(i,c,u)=>({gather:n,haze:a,front:o*u,ring:r}),()=>s);return l&&{lean:(i,c=i)=>{n=K(i,0,Tr),a=K(c)},ripple:(i,c)=>{o=K(i),r=K(c,0,Tr)},still:()=>void(s=!0),end:l.end,canvas:l.canvas}}const Rr={colorful:{colors:[[255,201,21],[126,196,255],[180,40,230],[235,100,160],[255,176,122],[154,160,255],[127,217,238]],ahead:[255,122,182],behind:[90,190,255]},green:{colors:[[53,186,0],[140,235,90],[0,196,110],[190,250,130],[40,160,60],[110,225,160],[90,210,40]],ahead:[196,255,120],behind:[0,150,70]}};function jl(t){const e={type:t,anticipation:.5,travel:2.28,launchGap:0,linger:-.35,rimFade:3.03,returnSpeed:1.45,pull:24,inhale:56,gatherGlow:.33,gatherDots:1,amplitude:34,lensWidth:150,aberration:.78,swell:22,blur:18,blurAhead:90,blurBehind:240,lead:130,tail:300,strength:.92,rimWidth:14,rimUnevenness:1,rimStrength:.82,rimSoftness:343,cornerRadius:62,rimPulse:.6,hairlineWidth:1.5,hairlineOpacity:.9,hairlineWhite:.95,hairlineLinger:.47,hairlineFade:3,orientation:.5,particleCount:64,particleSize:1.8,particleReach:150,particleFlight:30,particleGap:24,particleLife:2.19,particleSpread:1,palette:Rr.colorful};return t!=="center"?e:{...e,anticipation:.25,travel:3.43,rimFade:2.51,hairlineLinger:.96,strength:.6,rimStrength:.6,aberration:0,gatherGlow:0,gatherDots:0,particleCount:89,particleLife:3.93,particleSpread:.64,palette:Rr.green,cornerRadius:48,pull:14.4,inhale:33.6,amplitude:20.4,lensWidth:90,swell:13.2,blur:10.8,blurAhead:54,blurBehind:144,lead:78,tail:180,rimSoftness:205.8,particleReach:90,particleFlight:18,particleGap:11}}function ys(t){return t.anticipation+Math.max(t.travel*.6,t.linger+t.rimFade,t.linger+t.hairlineLinger+t.hairlineFade,t.particleLife)}function Na(t,e,n,a){const o=(r,s,l)=>{const i=1-r;return 3*i*i*r*s+3*i*r*r*l+r*r*r};return r=>{if(r<=0)return 0;if(r>=1)return 1;let s=0,l=1;for(let i=0;i<24;i++){const c=(s+l)/2;o(c,t,n)<r?s=c:l=c}return o((s+l)/2,e,a)}}const Ms=Na(.22,1,.36,1);let ro=[.22,1,.36,1],Ar=Ms;function Yl(t){const e=t.easeX1??.22,n=t.easeY1??1,a=t.easeX2??.36,o=t.easeY2??1;return e===.22&&n===1&&a===.36&&o===1?Ms:((e!==ro[0]||n!==ro[1]||a!==ro[2]||o!==ro[3])&&(ro=[e,n,a,o],Ar=Na(Math.min(Math.max(e,0),1),n,Math.min(Math.max(a,0),1),o)),Ar)}const Cr=Na(.42,0,.58,1),Wt=(t,e,n)=>{const a=Math.min(Math.max((n-t)/(e-t),0),1);return a*a*(3-2*a)};function Ss(){return{ox:0,oy:0,tilt:0,spine:0,radius:0,moved:0,squash:1,time:0,energy:0,swell:0,width:0,height:0,gravity:0,glow:0,clearRadius:0,hairClearRadius:0,rim:0,sparkle:0,flying:0,launched:!1,hasCleared:!1,ring:!1,sideways:!1,hold:0}}const Uo=60,Vl=1.4,Kl=.22,Zl=.5,Jl=100,Ql=.45,ec=.2,tc=.55;function nc(t,e,n,a,o,r,s){const l=ys(o),i=Math.min(Math.max(t,0),1)*l,c=i-o.anticipation,u=Wt(0,Math.max(o.anticipation,.001),i),f=Math.min(Math.max(c/o.travel,0),1),m=Yl(o)(f),g=o.type==="center",b=o.type==="horizontal",v=g?1:Vl,A=e.x+e.w/2,L=e.y+e.h/2,y=Math.min(e.w,e.h)/2,M=b?e.h:e.w,x=g?0:Math.max(0,M/2-y),w=b?Math.PI/2:0,P=Math.cos(w),I=Math.sin(w);let j=0;const te=j*M/2*o.orientation,re=j*o.orientation*Ql,B=w+re,R=Wt(0,.45,m),F=Math.cos(B),D=Math.sin(B);let z=0;for(let ze=0;ze<4;ze++){const T=(ze&1?n:0)-A-te*P,ve=(ze&2?a:0)-L-te*I;z=Math.max(z,Math.hypot((F*T+D*ve)*v,-D*T+F*ve))}const N=z+(o.swell+Uo)*v,X=1-Wt(ec,tc,f),V=y+Math.max(o.launchGap,0),$=c<0?V+o.inhale*(1-u):V+(N+Jl-V)*m,ie=Math.min(Zl*Math.max(o.gatherGlow,0),1),Pe=y-o.rimSoftness,Ue=z+(o.rimSoftness+o.swell)*v,Z=s??Ss(),fe=Wt(0,.1,m);return Z.ox=A+te*fe*P,Z.oy=L+te*fe*I,Z.tilt=w+re*fe,Z.spine=x*(1-R),Z.radius=$,Z.moved=m,Z.squash=1+(v-1)*Wt(0,.5,m),Z.time=i,Z.energy=Wt(0,.05,f)*X,Z.swell=o.swell*Wt(0,.3,m),Z.width=n,Z.height=a,Z.gravity=o.pull*u*(1-Wt(0,Kl,c)),Z.glow=c<0?ie*u:(ie+(1-ie)*Wt(0,.07,f))*X,Z.clearRadius=Pe+(Ue-Pe)*Cr((c-o.linger)/Math.max(o.rimFade,.01)),Z.hairClearRadius=Pe+(Ue-Pe)*Cr((c-o.linger-o.hairlineLinger)/Math.max(o.hairlineFade,.01)),Z.rim=o.rimStrength*Wt(0,.1,f)*(1-Wt(.9,1,i/l)),Z.sparkle=Wt(0,Math.max(o.anticipation,.001)*.35,i),Z.flying=Math.max(c,0),Z.launched=c>0,Z.hasCleared=$>N,Z.ring=g,Z.sideways=b,Z.hold=g?y:0,Z}const qn=7,oc=new Float32Array(qn*3),la=(t,e,n)=>{const a=Math.sin(t*e+n)*43758.5453;return a-Math.floor(a)};function ac(t,e,n,a,o){const r=Math.max(e/2-a,0),s=Math.max(n/2-a,0),l=4*(r+s+.5*Math.PI*a),i=oc;for(let c=0;c<qn;c++){const u=la(c,12.9898,1.3),f=la(c,78.233,4.1),m=la(c,39.425,2.7),g=l*(c+.35*u)/qn+t*(-22+44*f)*(1+2*o),b=l/qn*(.2+.25*m),v=(.25+.3*o)*Math.sin(t*(1.1+1.2*u)*(1+o)+c*2.4);i[c*3]=g,i[c*3+1]=b,i[c*3+2]=(.2+2.6*f)*(1+v)}return i}const rc=.22,sc=.3,Ro=(t,e,n)=>{const a=Math.sin(t*12.9898+e*78.233+n*37.719)*43758.5453;return a-Math.floor(a)};function ic(t){const e=[];for(let n=0;n<Math.round(t.particleCount);n++){const a=n+1,o=s=>a*s%1,r=o(.5497004779);e.push({index:a,column:(o(.7548776662)*2-1)*.92,heading:o(.7548776662)*2*Math.PI,pace:.35+.72*Math.sqrt(o(.8191725134)),drift:15+50*o(.6710436067),sway:3+11*o(.4142135624),swayRate:2.5+3.5*o(.7320508076),twinkleRate:8+12*o(.2360679775),phase:o(.6180339887)*2*Math.PI,life:t.particleLife*(.4+.6*o(.6457513111)),size:t.particleSize*(.55+.45*r*r),brightness:.3+.7*o(.6055512755),hop:.16+.14*o(.1231056256),hopOffset:o(.472135955)})}return e}function lc(t,e,n,a,o={x:0,y:0,a:0}){const r=.5+.5*Math.sin(e.time*t.twinkleRate+t.phase),s=t.brightness*(.7+.3*r),l=Math.min(Math.max(a.particleSpread,0),1),i=n.x+n.w/2,c=n.y+n.h/2;if(!e.launched){const M=e.time/t.hop+t.hopOffset,x=Math.floor(M),w=M-x,P=Wt(0,.25,w)*(1-Wt(.55,1,w)),I=1-Wt(a.anticipation*.75,a.anticipation,e.time),j=e.sparkle*P*I*s*a.gatherDots;if(e.ring){const Z=Ro(t.index,x,1)*2*Math.PI,fe=Math.min(n.w,n.h)/2+a.particleGap+a.particleFlight,T=fe+Math.max(a.particleReach-fe,0)*Ro(t.index,x,2)-a.particleFlight*w*w;return o.x=i+Math.cos(Z)*T,o.y=c+Math.sin(Z)*T,o.a=j,o}const te=(e.sideways?n.h:n.w)/2,re=(e.sideways?n.w:n.h)/2,B=(Ro(t.index,x,1)*2-1)*(te+24),R=a.particleGap+a.particleFlight,F=R+Math.max(a.particleReach-R,0)*Ro(t.index,x,2),D=Math.min(n.w,n.h)/2,z=re+F,N=Math.min(Math.max(B,-te+D),te-D),X=e.sideways?i+z:i+B,V=e.sideways?c+B:c-z,$=(e.sideways?i+re:i+N)-X,ie=(e.sideways?c+N:c-re)-V,Pe=Math.max(Math.hypot($,ie),1),Ue=a.particleFlight*w*w;return o.x=X+$/Pe*Ue,o.y=V+ie/Pe*Ue,o.a=j,o}const f=(1-Wt(t.life*.55,t.life,e.flying))*s,m=t.sway*Math.sin(t.swayRate*e.flying+t.phase)*Math.min(e.flying/.25,1);if(e.ring){const M=Math.min(n.w,n.h)/2,x=M+((e.radius-M)*t.pace+t.drift*e.flying)*l,w=Math.cos(t.heading),P=Math.sin(t.heading);return o.x=e.ox+w*x-P*m,o.y=e.oy+P*x+w*m,o.a=f,o}const g=Math.min(n.w,n.h)/2,b=1+rc*e.moved*t.pace*l,v=t.column*(e.sideways?n.h:n.w)/2*b+m,A=(g+(e.radius-g)*t.pace*l)*(1-sc*t.column*t.column)+t.drift*e.flying*l,L=Math.cos(e.tilt),y=Math.sin(e.tilt);return o.x=e.ox+L*v+y*A,o.y=e.oy+y*v-L*A,o.a=f,o}function ca(t){const e=i=>{const c=i/255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4)},[n,a,o]=[e(t[0]),e(t[1]),e(t[2])],r=Math.cbrt(.4122214708*n+.5363325363*a+.0514459929*o),s=Math.cbrt(.2119034982*n+.6806995451*a+.1073969566*o),l=Math.cbrt(.0883024619*n+.2817188376*a+.6299787005*o);return[.2104542553*r+.793617785*s-.0040720468*l,1.9779984951*r-2.428592205*s+.4505937099*l,.0259040371*r+.7827717662*s-.808675766*l]}const ua=`#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,cc=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uStep;
uniform float uSigma;
out vec4 outColor;
void main() {
  float r = ceil(uSigma * 3.0);
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (float i = -48.0; i <= 48.0; i += 1.0) {
    if (abs(i) > r) continue;
    float w = exp(-0.5 * i * i / (uSigma * uSigma));
    acc += texture(uTex, vUv + uStep * i) * w;
    wsum += w;
  }
  outColor = acc / wsum;
}`,uc=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uLod;
out vec4 outColor;
void main() { outColor = textureLod(uTex, vUv, uLod); }`,dc=`#version 300 es
precision highp float;
uniform vec2 uSize;
uniform vec2 uPx;
uniform float uF[19];
uniform sampler2D uC0;
uniform sampler2D uC1;
uniform sampler2D uC2;
uniform sampler2D uR0;
uniform sampler2D uR1;
uniform sampler2D uR2;
uniform int uContent;
uniform int uRevealed;
uniform int uLens;
uniform int uLive;
uniform int uSame;
uniform int uRound;
uniform float uFloor;
uniform float uRelease;
uniform float uAmplitude;
uniform float uLensWidth;
uniform float uAberration;
uniform float uBlur;
uniform float uBlurAhead;
uniform float uBlurBehind;
uniform float uNear;
uniform vec3 uPal[9];
uniform int uPalCount;
uniform vec3 uAhead;
uniform vec3 uBehind;
uniform float uLead;
uniform float uTail;
uniform float uStrength;
uniform float uRimWidth;
uniform float uRimSoftness;
uniform float uCorner;
uniform float uUneven;
uniform float uPulse;
uniform float uHairW;
uniform float uHairO;
uniform float uHairWhite;
uniform vec3 uLumps[${qn}];
out vec4 outColor;

const float coverZone = ${Uo.toFixed(1)};
const float PI = 3.14159265;

struct Field { float d; vec2 n; vec2 q; vec2 raw; float g; };

float heldAt(vec2 p) {
  if (uF[16] <= 0.0) return 1.0;
  return smoothstep(uF[16] * 0.9, uF[16] * 1.8, length(p - vec2(uF[0], uF[1])));
}

Field fieldAt(vec2 p) {
  vec2 raw = p - vec2(uF[0], uF[1]);
  float cs = cos(uF[14]), sn = sin(uF[14]);
  vec2 q = vec2(cs * raw.x + sn * raw.y, -sn * raw.x + cs * raw.y);
  float spine = uF[2], radius = uF[3], squash = uF[4], time = uF[5], swell = uF[7];
  float mx = q.x * squash;
  vec2 v = vec2(max(abs(mx) - spine, 0.0), q.y);
  float l = max(length(v), 1e-3);
  vec2 grad = vec2(v.x * sign(q.x) * squash, v.y) / l;
  float g = max(length(grad), 1e-3);
  float bend;
  if (uF[15] > 0.5) {
    float a = atan(q.y, q.x);
    bend = 0.62 * sin(2.0 * a + time * 1.1) + 0.38 * sin(3.0 * a - time * 1.5 + 1.7);
  } else {
    float s = mx * 0.0058;
    bend = 0.62 * sin(s + time * 1.1) + 0.38 * sin(s * 2.1 - time * 1.5 + 1.7);
  }
  vec2 n = grad / g;
  Field o;
  o.d = (l - radius) / g + swell * bend;
  o.n = vec2(cs * n.x - sn * n.y, sn * n.x + cs * n.y);
  o.q = q;
  o.raw = raw;
  o.g = g;
  return o;
}

/* The progressive blur, as the stacked blurred copies: near over sharp, far
   over that, each taking over where the last ends.

   Every read names its level. These calls sit inside branches that differ
   from one pixel to the next, where the derivatives a plain texture() picks
   its mip level from are undefined: along each branch's boundary it would
   read a far smaller level, and draw the boundary as a thin dotted line. */
vec3 side(sampler2D a, sampler2D b, sampler2D c, vec2 s, float tn, float tf) {
  vec2 uv = clamp(s, vec2(0.5), uSize - 0.5) / uSize;
  vec3 col = textureLod(a, uv, 0.0).rgb;
  if (tn > 0.0) col = mix(col, textureLod(b, uv, 0.0).rgb, tn);
  if (tf > 0.0) col = mix(col, textureLod(c, uv, 0.0).rgb, tf);
  return col;
}

const vec3 spectrum[5] = vec3[5](
  vec3(0.571, 0.0, 0.0), vec3(0.343, 0.206, 0.0), vec3(0.086, 0.588, 0.086), vec3(0.0, 0.206, 0.343), vec3(0.0, 0.0, 0.571)
);

vec3 lensed(int which, vec2 s, vec2 split, float tn, float tf) {
  if (dot(split, split) < 0.0625) {
    return which == 0 ? side(uC0, uC1, uC2, s, tn, tf) : side(uR0, uR1, uR2, s, tn, tf);
  }
  vec3 o = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float along = float(i) / 4.0 * 2.0 - 1.0;
    vec3 c = which == 0 ? side(uC0, uC1, uC2, s + split * along, tn, tf) : side(uR0, uR1, uR2, s + split * along, tn, tf);
    o += c * spectrum[i];
  }
  return o;
}

float continuousRectSDF(vec2 p, vec2 halfSize, float radius) {
  float a = min(radius * 1.528665, min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - (halfSize - a);
  if (q.x <= 0.0 || q.y <= 0.0) return max(abs(p.x) - halfSize.x, abs(p.y) - halfSize.y);
  const float n = 3.26;
  vec2 u = q / a;
  float norm = pow(pow(u.x, n) + pow(u.y, n), 1.0 / n);
  vec2 gg = pow(u / max(norm, 1e-4), vec2(n - 1.0));
  return (norm - 1.0) * a / max(length(gg), 1e-3);
}

/* The area's edge: the continuous corners of an iOS screen, or the circular
   ones CSS draws. */
float edgeSDF(vec2 p, vec2 halfSize, float radius) {
  if (uRound == 0) return continuousRectSDF(p, halfSize, radius);
  float r = min(radius, min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - (halfSize - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec2 perimeterAt(vec2 p, vec2 halfSize, float r) {
  float ex = max(halfSize.x - r, 0.0);
  float ey = max(halfSize.y - r, 0.0);
  float arc = 0.5 * PI * r;
  float P = 4.0 * (ex + ey + arc);
  float ax = abs(p.x), ay = abs(p.y);
  if (ax > ex && ay > ey) {
    vec2 v = p - vec2(sign(p.x) * ex, sign(p.y) * ey);
    float a, base;
    if (p.x >= 0.0 && p.y < 0.0) { a = atan(v.x, -v.y); base = ex; }
    else if (p.x >= 0.0) { a = atan(v.y, v.x); base = ex + arc + 2.0 * ey; }
    else if (p.y >= 0.0) { a = atan(-v.x, v.y); base = 3.0 * ex + 2.0 * arc + 2.0 * ey; }
    else { a = atan(-v.y, -v.x); base = 3.0 * ex + 3.0 * arc + 4.0 * ey; }
    return vec2(base + r * clamp(a, 0.0, 0.5 * PI), P);
  }
  bool sideHit = ax > ex ? true : (ay > ey ? false : (halfSize.x - ax) < (halfSize.y - ay));
  if (sideHit) return vec2(p.x >= 0.0 ? ex + arc + (p.y + ey) : 3.0 * ex + 3.0 * arc + 2.0 * ey + (ey - p.y), P);
  return vec2(p.y < 0.0 ? (p.x >= 0.0 ? p.x : P + p.x) : ex + 2.0 * arc + 2.0 * ey + (ex - p.x), P);
}

float rimThickness(float s, float P) {
  float t = 0.08;
  for (int i = 0; i < ${qn}; i++) {
    float ds = s - uLumps[i].x;
    ds -= P * floor(ds / P + 0.5);
    float k = ds / uLumps[i].y;
    t += uLumps[i].z * exp(-k * k);
  }
  return t / 1.0498;
}

float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }

vec3 paletteAt(float u) {
  float x = fract(u) * float(uPalCount);
  int i = min(int(x), uPalCount - 1);
  int j = i + 1 == uPalCount ? 0 : i + 1;
  float m = fract(x);
  m = m * m * (3.0 - 2.0 * m);
  return mix(uPal[i], uPal[j], m);
}

vec3 oklabToSRGB(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  vec3 lin = clamp(vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  ), 0.0, 1.0);
  return mix(12.92 * lin, 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), lin));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uPx.y - gl_FragCoord.y) * (uSize.x / uPx.x);

  if (uLive == 0) {
    outColor = vec4(uRevealed == 1 ? textureLod(uR0, p / uSize, 0.0).rgb : textureLod(uC0, p / uSize, 0.0).rgb, 1.0);
    return;
  }

  Field w = fieldAt(p);
  float energy = uF[6], gravity = uF[10];
  float held = heldAt(p);

  // ─── The two screens, through the swell (waveLens) ───
  vec2 s = p;
  vec2 split = vec2(0.0);
  if (uLens == 1) {
    float u = w.d / (uLensWidth * (w.d > 0.0 ? 0.85 : 1.5));
    float lift = exp(-u * u);
    float r = max(length(w.raw), 1.0);
    vec2 swollen = w.n * energy * uAmplitude * lift * held;
    vec2 inward = w.raw / r;
    s = p - swollen + inward * gravity * exp(-r / 900.0) * held;
    split = (swollen - inward * gravity * exp(-r / 240.0) * held) * uAberration;
  }
  // The progressive blur, read where the pixel is (waveBlurMask).
  float bu = w.d / (w.d > 0.0 ? uBlurAhead : uBlurBehind);
  float radius = energy * uBlur * exp(-bu * bu) * held;
  float tn = clamp(radius / max(uNear, 1e-3), 0.0, 1.0);
  tn = tn * tn * (3.0 - 2.0 * tn);
  float tf = clamp((radius - uNear) / max(uBlur - uNear, 1e-3), 0.0, 1.0);
  tf = tf * tf * (3.0 - 2.0 * tf);

  float cover = 1.0;
  if (uContent == 1 && uF[17] > 0.5) cover = smoothstep(-coverZone, coverZone, w.d);
  if (uContent == 0) cover = 0.0;

  // How much of this pixel the canvas owns. All of it when opaque; over a
  // page, only what the wave changes: where the lens moves, splits or blurs
  // the screen, and where the revealed screen has taken over from the
  // content the page is still showing. Each reaches 1 well before its
  // effect can be seen, so the hand-over to the page has no seam.
  float own = uFloor;
  if (own < 1.0) {
    float moved = max(smoothstep(0.03, 0.4, length(s - p)), smoothstep(0.03, 0.4, length(split)));
    own = max(own, max(moved, smoothstep(0.0, 0.6, radius)));
    // (Ours, for a whole page: behind the front the page itself is the revealed screen already, so
    // the canvas lets go of it uRelease points behind the front. 0: it keeps all of it, as the package does.)
    float kept = uRelease > 0.0 ? smoothstep(-uRelease - 40.0, -uRelease, w.d) : 1.0;
    if (uSame == 0 && uContent == 1) own = max(own, (1.0 - smoothstep(0.9, 1.0, cover)) * kept);
  }

  vec3 col = vec3(0.0);
  if (own > 0.0) {
    if (uSame == 1) {
      col = lensed(0, s, split, tn, tf);
    } else {
      bool showRevealed = uRevealed == 1 && w.d <= coverZone + 6.0 && cover < 1.0;
      if (showRevealed) col = lensed(1, s, split, tn, tf);
      if (cover > 0.0) col = mix(col, lensed(0, s, split, tn, tf), cover);
    }
  }

  // ─── The colour (waveBand) ───
  float d = w.d, time = uF[5], glow = uF[11], rim = uF[13];
  vec2 c = p - uSize * 0.5;
  float inset = max(-edgeSDF(c, uSize * 0.5, uCorner), 0.0);
  bool nearEdge = rim > 0.0 && inset < max(uRimWidth * 2.2 * (1.0 + 1.9 * uUneven), uHairW * 0.5 + 0.75);
  if (glow <= 0.0 && !nearEdge) {
    outColor = vec4((col + dither(gl_FragCoord.xy) / 255.0) * own, own);
    return;
  }
  bool ring = uF[15] > 0.5;
  float turn = atan(w.q.y, w.q.x);
  float along = w.q.x * 0.0068;
  float lobes = ring
    ? 0.5 + 0.5 * sin(2.0 * turn + time * 1.4) * cos(turn - time * 0.7 + 1.2)
    : 0.5 + 0.5 * sin(along * 1.3 + time * 1.4) * cos(along * 0.6 - time * 0.7 + 1.2);
  float bandA = 0.0;
  if (glow > 0.0 && d < uLead) {
    if (d >= 0.0) {
      float k = 1.0 - d / uLead;
      bandA = k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
    } else {
      bandA = pow(1.0 - clamp(-d / (uTail * mix(0.6, 1.3, lobes)), 0.0, 1.0), 2.3);
    }
    bandA *= glow * uStrength * mix(0.6, 1.0, exp(-inset / 140.0)) * held;
  }
  float aroundA = atan(c.y / uSize.y, c.x / uSize.x);
  float rimA = 0.0;
  float hairA = 0.0;
  float shimmer = 0.5;
  if (nearEdge) {
    vec2 edge = perimeterAt(c, uSize * 0.5, uCorner);
    float thickness = 1.0;
    if (uUneven > 0.0) thickness = max(1.0 + (rimThickness(edge.x, edge.y) - 1.0) * uUneven, 0.04);
    float hk = inset / (uRimWidth * thickness);
    float hug = exp(-hk * hk);
    float reached = 1.0 - smoothstep(-uLead * 0.7, uLead * 0.5, d);
    float kept = smoothstep(-uRimSoftness, uRimSoftness, d + (uF[3] - uF[12]) / w.g);
    shimmer = 0.5 + 0.5 * sin(time * 3.4 - edge.x / edge.y * 4.0 * PI);
    rimA = hug * reached * kept * rim * mix(1.0, 0.7 + 0.3 * shimmer, uPulse);
    if (uHairW > 0.0) {
      float line = 1.0 - smoothstep(uHairW * 0.5, uHairW * 0.5 + 0.75, inset);
      float hairKept = smoothstep(-uRimSoftness, uRimSoftness, d + (uF[3] - uF[18]) / w.g);
      hairA = line * reached * hairKept * rim * uHairO
        * mix(0.5, 1.0, smoothstep(0.1, 1.5, thickness))
        * mix(1.0, 0.55 + 0.45 * shimmer, uPulse);
    }
  }
  float a = 1.0 - (1.0 - bandA) * (1.0 - rimA);
  float total = 1.0 - (1.0 - a) * (1.0 - hairA);
  if (total <= 0.0005) {
    outColor = vec4((col + dither(gl_FragCoord.xy) / 255.0) * own, own);
    return;
  }
  float flow = 0.62 + (ring ? turn / (2.0 * PI) : along * 0.2) + time * 0.13 + d * 0.0015 + (ring ? 0.0 : 0.05 * sin(w.q.y * 0.009 + time));
  vec3 lab = paletteAt(flow);
  lab = mix(lab, uAhead, 0.5 * exp(-pow((d - 30.0) / 50.0, 2.0)));
  lab = mix(lab, uBehind, 0.5 * exp(-pow((d + 84.0) / 72.0, 2.0)));
  lab.yz *= 1.22;
  lab = mix(lab, vec3(0.99, 0.0, 0.0), 0.7 * exp(-pow((d + 8.0) / 26.0, 2.0)));
  vec3 rimLab = paletteAt(aroundA / (2.0 * PI) + time * (0.12 + 0.25 * uPulse) + inset * 0.0012);
  rimLab.yz *= 1.1;
  lab = mix(lab, rimLab, rimA / (rimA + bandA + 1e-4));
  vec3 rgb = oklabToSRGB(lab);
  if (hairA > 0.0) {
    vec3 hair = mix(oklabToSRGB(rimLab), vec3(1.0), uHairWhite * (0.5 + 0.5 * shimmer));
    rgb = (rgb * a * (1.0 - hairA) + hair * hairA) / total;
  }
  float noise = dither(gl_FragCoord.xy) * 2.0 / 255.0;
  // The colour over the screens, as the band view over the transition —
  // premultiplied, so it lies as well over the page where the canvas is clear.
  float over = clamp(total + noise, 0.0, 1.0);
  outColor = vec4(col * own * (1.0 - over) + clamp(rgb + noise, 0.0, 1.0) * over, 1.0 - (1.0 - own) * (1.0 - over));
}`,fc=`#version 300 es
in vec3 aDot;
uniform vec2 uSize;
uniform float uPoint;
out float vA;
void main() {
  vec2 clip = vec2(aDot.x / uSize.x * 2.0 - 1.0, 1.0 - aDot.y / uSize.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  gl_PointSize = uPoint;
  vA = aDot.z;
}`,hc=`#version 300 es
precision highp float;
in float vA;
uniform float uScale;
uniform float uPoint;
out vec4 outColor;
void main() {
  float a = fract(vA);
  float size = floor(vA) / 10.0;
  float r = length(gl_PointCoord - 0.5) * uPoint;
  float edge = size * uScale * 0.5;
  float cov = clamp(edge - r + 0.5, 0.0, 1.0);
  outColor = vec4(vec3(1.0) * a * cov, a * cov);
}`;function Lr(t,e,n){const a=t.createShader(e);if(t.shaderSource(a,n),t.compileShader(a),!t.getShaderParameter(a,t.COMPILE_STATUS))throw new Error(`${e===t.VERTEX_SHADER?"vertex":"fragment"} shader: ${t.isContextLost()?"context lost":t.getShaderInfoLog(a)}`);return a}function Ao(t,e,n){const a=t.createProgram();if(t.attachShader(a,Lr(t,t.VERTEX_SHADER,e)),t.attachShader(a,Lr(t,t.FRAGMENT_SHADER,n)),t.bindAttribLocation(a,0,"aPos"),t.bindAttribLocation(a,0,"aDot"),t.linkProgram(a),!t.getProgramParameter(a,t.LINK_STATUS))throw new Error(t.getProgramInfoLog(a)||"link");const o=new Map;return{p:a,loc:s=>(o.has(s)||o.set(s,t.getUniformLocation(a,s)),o.get(s))}}const mc=["uC0","uC1","uC2","uR0","uR1","uR2"],Cn=7;function Fr(t){const e=t;return{w:e.naturalWidth||e.videoWidth||e.displayWidth||e.width||1,h:e.naturalHeight||e.videoHeight||e.displayHeight||e.height||1}}class pc{constructor(e,n={}){xt(this,"gl");xt(this,"quad");xt(this,"dots");xt(this,"main");xt(this,"blur");xt(this,"copy");xt(this,"dot");xt(this,"screens",{content:null,revealed:null});xt(this,"blank",null);xt(this,"sizePt",{w:1,h:1});xt(this,"farBlur",-1);xt(this,"field",new Float32Array(19));xt(this,"dotsSize",0);xt(this,"pal",new Float32Array(27));xt(this,"palKey",null);xt(this,"ahead",new Float32Array(3));xt(this,"behind",new Float32Array(3));xt(this,"alpha");xt(this,"ok");xt(this,"scratches",new Map);this.canvas=e,this.alpha=!!n.alpha;const a=e.getContext("webgl2",{antialias:!1,premultipliedAlpha:!0,alpha:this.alpha,depth:!1,stencil:!1,preserveDrawingBuffer:!1});if(this.ok=!!a,this.gl=a,!a){this.quad=this.dots=null,this.main=this.blur=this.copy=this.dot=null;return}this.main=Ao(a,ua,dc),this.blur=Ao(a,ua,cc),this.copy=Ao(a,ua,uc),this.dot=Ao(a,fc,hc),this.quad=a.createBuffer(),a.bindBuffer(a.ARRAY_BUFFER,this.quad),a.bufferData(a.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),a.STATIC_DRAW),this.dots=a.createBuffer()}get lost(){return!this.ok||this.gl.isContextLost()}get maxTextureSize(){return this.ok?this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE):0}has(e){return!!this.screens[e]}texture(e,n,a,o=!1){const r=this.gl,s=r.createTexture();return r.bindTexture(r.TEXTURE_2D,s),r.pixelStorei(r.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),a?r.texImage2D(r.TEXTURE_2D,0,r.RGBA,r.RGBA,r.UNSIGNED_BYTE,a):r.texImage2D(r.TEXTURE_2D,0,r.RGBA,e,n,0,r.RGBA,r.UNSIGNED_BYTE,null),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MIN_FILTER,o?r.LINEAR_MIPMAP_LINEAR:r.LINEAR),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MAG_FILTER,r.LINEAR),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_S,r.CLAMP_TO_EDGE),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_T,r.CLAMP_TO_EDGE),o&&r.generateMipmap(r.TEXTURE_2D),s}target(e,n){const a=this.gl,o=this.texture(e,n),r=a.createFramebuffer();return a.bindFramebuffer(a.FRAMEBUFFER,r),a.framebufferTexture2D(a.FRAMEBUFFER,a.COLOR_ATTACHMENT0,a.TEXTURE_2D,o,0),{tex:o,fb:r,w:e,h:n}}drop(e){e&&(this.gl.deleteTexture(e.tex),this.gl.deleteFramebuffer(e.fb))}quadDraw(e){const n=this.gl;n.useProgram(e.p),n.bindBuffer(n.ARRAY_BUFFER,this.quad),n.enableVertexAttribArray(0),n.vertexAttribPointer(0,2,n.FLOAT,!1,0,0),n.drawArrays(n.TRIANGLE_STRIP,0,4)}blurred(e,n,a,o,r){const s=this.gl,l=n/this.sizePt.w,i=o*l,c=Math.max(1,Math.round(i/5)),u=Math.max(1,Math.round(n/c)),f=Math.max(1,Math.round(a/c));let m=r;(!m||m.w!==u||m.h!==f)&&(this.drop(m),m=this.target(u,f));const g=this.scratch(u,f);s.viewport(0,0,u,f),s.bindFramebuffer(s.FRAMEBUFFER,m.fb),s.activeTexture(s.TEXTURE0),s.bindTexture(s.TEXTURE_2D,e),s.useProgram(this.copy.p),s.uniform1i(this.copy.loc("uTex"),0),s.uniform1f(this.copy.loc("uLod"),Math.log2(c)),this.quadDraw(this.copy);const b=i/c;return s.useProgram(this.blur.p),s.uniform1i(this.blur.loc("uTex"),0),s.uniform1f(this.blur.loc("uSigma"),Math.max(b,.01)),s.bindFramebuffer(s.FRAMEBUFFER,g.fb),s.bindTexture(s.TEXTURE_2D,m.tex),s.uniform2f(this.blur.loc("uStep"),1/u,0),this.quadDraw(this.blur),s.bindFramebuffer(s.FRAMEBUFFER,m.fb),s.bindTexture(s.TEXTURE_2D,g.tex),s.uniform2f(this.blur.loc("uStep"),0,1/f),this.quadDraw(this.blur),s.bindFramebuffer(s.FRAMEBUFFER,null),m}scratch(e,n){const a=`${e}x${n}`;let o=this.scratches.get(a);return o||(o=this.target(e,n),this.scratches.set(a,o)),o}setScreen(e,n,a,o,r="content"){if(!this.ok)return;const s=this.gl,{w:l,h:i}=Fr(e);this.sizePt.w=n,this.sizePt.h=a;let c=this.screens[r];c&&(c.w!==l||c.h!==i)&&(this.dropScreen(c),c=null),c?(s.bindTexture(s.TEXTURE_2D,c.sharp),s.pixelStorei(s.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),s.texImage2D(s.TEXTURE_2D,0,s.RGBA,s.RGBA,s.UNSIGNED_BYTE,e),s.generateMipmap(s.TEXTURE_2D)):c={sharp:this.texture(l,i,e,!0),near:null,far:null,w:l,h:i},c.near=this.blurred(c.sharp,c.w,c.h,Cn,c.near),c.far=this.blurred(c.sharp,c.w,c.h,Math.max(o,Cn),c.far),this.screens[r]=c,this.farBlur=o}setSize(e,n){this.sizePt.w=Math.max(e,1),this.sizePt.h=Math.max(n,1)}clearScreen(e){this.ok&&(this.dropScreen(this.screens[e]),this.screens[e]=null)}dropScreen(e){e&&(this.gl.deleteTexture(e.sharp),this.drop(e.near),this.drop(e.far))}patchScreen(e,n,a,o){if(!this.ok)return;const r=this.screens[e];if(!r)return;const{w:s,h:l}=Fr(n);if(a<0||o<0||a+s>r.w||o+l>r.h)return;const i=this.gl;i.bindTexture(i.TEXTURE_2D,r.sharp),i.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),i.texSubImage2D(i.TEXTURE_2D,0,a,o,i.RGBA,i.UNSIGNED_BYTE,n),i.generateMipmap(i.TEXTURE_2D)}reblur(e){if(!this.ok)return;const n=this.screens[e];n&&(n.near=this.blurred(n.sharp,n.w,n.h,Cn,n.near),n.far=this.blurred(n.sharp,n.w,n.h,Math.max(this.farBlur,Cn),n.far))}setBlur(e){if(!(!this.ok||e===this.farBlur)){this.farBlur=e;for(const n of[this.screens.content,this.screens.revealed])n&&(n.far=this.blurred(n.sharp,n.w,n.h,Math.max(e,Cn),n.far))}}clear(){if(!this.ok)return;const e=this.gl;e.bindFramebuffer(e.FRAMEBUFFER,null),e.viewport(0,0,this.canvas.width,this.canvas.height),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT)}blankTexture(){if(!this.blank){const e=this.gl;this.blank=e.createTexture(),e.bindTexture(e.TEXTURE_2D,this.blank),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,1,1,0,e.RGBA,e.UNSIGNED_BYTE,new Uint8Array(4)),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST)}return this.blank}render(e,n,a,o,r={}){if(!this.ok)return;const s=this.screens.content;if(!s&&!this.alpha)return;if(!e&&this.alpha){this.clear();return}const l=r.same?s:this.screens.revealed??s,i=this.gl,c=this.canvas.width,u=this.canvas.height;i.bindFramebuffer(i.FRAMEBUFFER,null),i.viewport(0,0,c,u),i.disable(i.BLEND);const f=this.main;i.useProgram(f.p);const m=s?null:this.blankTexture();for(let x=0;x<6;x++){const w=x<3?s:l,P=w?x%3===0?w.sharp:x%3===1?w.near.tex:w.far.tex:m;i.activeTexture(i.TEXTURE0+x),i.bindTexture(i.TEXTURE_2D,P),i.uniform1i(f.loc(mc[x]),x)}i.uniform2f(f.loc("uSize"),this.sizePt.w,this.sizePt.h),i.uniform2f(f.loc("uPx"),c,u);const g=!!e;if(i.uniform1i(f.loc("uLive"),g?1:0),!e){i.uniform1i(f.loc("uRevealed"),0),this.quadDraw(f);return}const b=s?Math.min(Math.max(r.gain??1,0),1):0,v=e.energy*b,A=e.gravity*b,L=this.field;L[0]=e.ox,L[1]=e.oy,L[2]=e.spine,L[3]=e.radius,L[4]=e.squash,L[5]=e.time,L[6]=v,L[7]=e.swell,L[8]=e.width,L[9]=e.height,L[10]=A,L[11]=e.glow,L[12]=e.clearRadius,L[13]=e.rim,L[14]=e.tilt,L[15]=e.ring?1:0,L[16]=e.hold,L[17]=e.launched?1:0,L[18]=e.hairClearRadius,i.uniform1fv(f.loc("uF"),L);const y=v>0;i.uniform1i(f.loc("uContent"),e.hasCleared?0:1),i.uniform1i(f.loc("uRevealed"),e.launched?1:0),i.uniform1i(f.loc("uLens"),y||A>0?1:0),i.uniform1i(f.loc("uSame"),r.same||l===s?1:0),i.uniform1i(f.loc("uRound"),r.round?1:0),i.uniform1f(f.loc("uFloor"),Math.min(Math.max(r.floor??(this.alpha?0:1),0),1)),i.uniform1f(f.loc("uRelease"),Math.max(r.release??0,0)),i.uniform1f(f.loc("uAmplitude"),n.amplitude),i.uniform1f(f.loc("uLensWidth"),n.lensWidth),i.uniform1f(f.loc("uAberration"),n.aberration),i.uniform1f(f.loc("uBlur"),y?Math.max(n.blur,Cn):0),i.uniform1f(f.loc("uBlurAhead"),n.blurAhead),i.uniform1f(f.loc("uBlurBehind"),n.blurBehind),i.uniform1f(f.loc("uNear"),Cn);const M=Math.min(n.palette.colors.length,9);if(this.palKey!==n.palette){this.palKey=n.palette;for(let x=0;x<M;x++)this.pal.set(ca(n.palette.colors[x]),x*3);this.ahead.set(ca(n.palette.ahead)),this.behind.set(ca(n.palette.behind))}if(i.uniform3fv(f.loc("uPal"),this.pal),i.uniform1i(f.loc("uPalCount"),Math.max(M,1)),i.uniform3fv(f.loc("uAhead"),this.ahead),i.uniform3fv(f.loc("uBehind"),this.behind),i.uniform1f(f.loc("uLead"),n.lead),i.uniform1f(f.loc("uTail"),n.tail),i.uniform1f(f.loc("uStrength"),n.strength),i.uniform1f(f.loc("uRimWidth"),n.rimWidth),i.uniform1f(f.loc("uRimSoftness"),n.rimSoftness),i.uniform1f(f.loc("uCorner"),n.cornerRadius),i.uniform1f(f.loc("uUneven"),n.rimUnevenness),i.uniform1f(f.loc("uPulse"),n.rimPulse),i.uniform1f(f.loc("uHairW"),n.hairlineWidth),i.uniform1f(f.loc("uHairO"),n.hairlineOpacity),i.uniform1f(f.loc("uHairWhite"),n.hairlineWhite),i.uniform3fv(f.loc("uLumps"),a),this.quadDraw(f),o&&o.count>0){const x=this.dot;i.enable(i.BLEND),i.blendFunc(i.ONE,i.ONE_MINUS_SRC_ALPHA),i.useProgram(x.p),i.uniform2f(x.loc("uSize"),this.sizePt.w,this.sizePt.h);const w=c/this.sizePt.w;i.uniform1f(x.loc("uScale"),w),i.uniform1f(x.loc("uPoint"),Math.ceil((n.particleSize+1)*w)+2),i.bindBuffer(i.ARRAY_BUFFER,this.dots),this.dotsSize<o.data.length&&(i.bufferData(i.ARRAY_BUFFER,o.data.byteLength,i.DYNAMIC_DRAW),this.dotsSize=o.data.length),i.bufferSubData(i.ARRAY_BUFFER,0,o.data,0,o.count*3),i.enableVertexAttribArray(0),i.vertexAttribPointer(0,3,i.FLOAT,!1,0,0),i.drawArrays(i.POINTS,0,o.count),i.disable(i.BLEND)}}prime(e,n,a,o,r={}){if(!this.ok)return;const s=this.gl;s.enable(s.SCISSOR_TEST),s.scissor(0,0,1,1),this.render(e,n,a,o,r),s.disable(s.SCISSOR_TEST),this.clear()}dispose(){if(!this.ok)return;const e=this.gl;this.dropScreen(this.screens.content),this.dropScreen(this.screens.revealed),this.screens={content:null,revealed:null},this.blank&&e.deleteTexture(this.blank),this.blank=null;for(const n of this.scratches.values())this.drop(n);this.scratches.clear();for(const n of[this.main,this.blur,this.copy,this.dot])e.deleteProgram(n.p);e.deleteBuffer(this.quad),e.deleteBuffer(this.dots)}}const gc=["top","bottom","left","right","center"],Es={look:"wave",wave:{},letGo:240,from:"top",colors:null,edge:0,tones:1,soft:0,dusk:0,wake:600,line:30,dots:.5,linger:.5,drag:.2,dragCurve:3,dragHaze:1,warm:3e3,gather:1500,hold:1.35,strike:1.8,sink:0,beat:0,snap:700,ripple:1,rippleRun:900,release:1200,run:1700,ramp:140,peek:.08,tight:15,curve:.4,alpha:1.1,brightness:1.8,dim:1.8,swell:.3,palette:{a:[.3868,.4775,.9051],b:[.3987,.2431,.0931],c:[.5,.5,.5],d:[.4333,.0268,.7671]}},vc=`
html[data-sweep] { view-transition-name: root !important; }
html[data-sweep] [data-sweep-unnamed] { view-transition-name: none !important; }
html[data-sweep] [data-glass-gather] { view-transition-name: sweep-lean !important; }
html[data-sweep] [data-sweep-band] { view-transition-name: sweep-band !important; }
html[data-sweep] [data-sweep-kept] { view-transition-name: sweep-keep !important; }
@keyframes sweep-hold { from { opacity: 1; } to { opacity: 1; } }
html[data-sweep]::view-transition { pointer-events: none; }
html[data-sweep]::view-transition-group(*) { animation: sweep-hold 86400s linear both; }
html[data-sweep]::view-transition-image-pair(*) { isolation: auto; }
html[data-sweep]::view-transition-old(*),
html[data-sweep]::view-transition-new(*) { animation: none; mix-blend-mode: normal; opacity: 1; }
html[data-sweep]::view-transition-old(root) { z-index: 2; }
html[data-sweep]::view-transition-new(root) { z-index: 1; }
html[data-sweep]::view-transition-group(sweep-lean) { z-index: 2147483645; }
html[data-sweep]::view-transition-group(sweep-band) { z-index: 2147483646; }
html[data-sweep]::view-transition-group(sweep-keep) { z-index: 2147483647; }
html[data-sweep]::view-transition-old(sweep-lean),
html[data-sweep]::view-transition-old(sweep-band),
html[data-sweep]::view-transition-old(sweep-keep) { display: none; }
html[data-sweep]::view-transition-old(sweep-keep):only-child { display: block; }
`,ks=200,Wo=["pointerdown","wheel","keydown"],wc=`
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`,bc=`
precision mediump float;
uniform vec2  uRes;
uniform float uTime;
uniform float uProgress;    // 0..1 along the travel
uniform float uAlpha;
uniform float uTight;
uniform vec2  uTravel;      // where the crest starts and ends, in screens from the side it leaves
uniform float uFrom;        // 0 top, 1 bottom, 2 left, 3 right, 4 a ring from uOrigin
uniform vec2  uOrigin;      // where the ring opens, in pixels from the top left corner
uniform float uEdge;        // how far in from the edges its colour is left, in pixels (0: none)
uniform float uWake;        // how long the wake behind the front is, in pixels (0: a crest)
uniform float uLine;        // how thick the pale line at the front is, in pixels
uniform float uDots;        // how many specks of light the wake carries, 0..1
uniform float uDpr;
uniform float uLinger;      // how far past an edge the front is when its colour has gone, in screens
uniform vec4  uUnder;       // what a ring comes out from under: its centre and half size, in pixels (no size: nothing)
uniform float uUnderR;      // its corner radius, in pixels
uniform float uUnderA;      // 0..1, how much of it is still kept clear of the band
uniform float uDusk;        // 0..1, how much the page away from uOrigin darkens (while it leans in)
uniform float uTones;       // how far the colours run across the band and along it
uniform float uStops;       // 1: four colours of its own, 0: the palette
uniform vec3  uC0;
uniform vec3  uC1;
uniform vec3  uC2;
uniform vec3  uC3;
uniform float uHue;
uniform float uBrightness;
uniform float uSwell;
uniform float uCurve;       // how far the ends trail the middle, in screen heights
uniform float uCenter;      // where the curve centres, 0..1 across
uniform vec3  uPalA;
uniform vec3  uPalB;
uniform vec3  uPalC;
uniform vec3  uPalD;

#define PI 3.14159265359

vec3 pal(float t) {
  if (uStops < 0.5) return uPalA + uPalB * cos(2.0 * PI * (uPalC * t + uPalD));
  // Four colours in a ring, each run into the next.
  float f = fract(t) * 4.0;
  float k = smoothstep(0.0, 1.0, fract(f));
  if (f < 1.0) return mix(uC0, uC1, k);
  if (f < 2.0) return mix(uC1, uC2, k);
  if (f < 3.0) return mix(uC2, uC3, k);
  return mix(uC3, uC0, k);
}

// The page under the band darkens a little while it leans in, least at the point it leans towards.
vec4 dusked(vec4 c) {
  if (uDusk <= 0.0) return c;
  vec2 at = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float near = exp(-distance(at, uOrigin) / (0.45 * min(uRes.x, uRes.y)));
  return vec4(c.rgb, c.a + (1.0 - c.a) * uDusk * (1.0 - near));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 s = vec2(uv.x, 1.0 - uv.y);   // from the top left corner
  // What a ring comes out from under is left clear: the band is drawn around it, not over it.
  float clear = 1.0;
  if (uUnder.z > 0.0) {
    vec2 q = abs(s * uRes - uUnder.xy) - uUnder.zw + uUnderR;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uUnderR;
    clear = mix(1.0, smoothstep(-0.5 * uDpr, 0.5 * uDpr, edge), uUnderA);
  }
  float pos = uTravel.x + uProgress * (uTravel.y - uTravel.x);
  float cross = s.x;
  float unit = uRes.y;   // what d is measured in, in pixels
  float d;
  if (uFrom > 3.5) {
    // A ring: how far out from where it opened, in screen heights.
    d = distance(s * uRes, uOrigin) / uRes.y - pos;
  } else {
    // A band: away from the side it leaves, down the screen from the top.
    bool sideways = uFrom > 1.5;
    float axis = sideways ? s.x : s.y;
    if (sideways) cross = s.y;
    if (mod(uFrom, 2.0) > 0.5) axis = 1.0 - axis;
    float shape = sideways ? uRes.x / uRes.y : uRes.y / uRes.x;
    if (sideways) unit = uRes.x;

    // The ends trail the middle on a parabola.
    float c = (cross - uCenter) / 0.5;
    float cc = clamp(c, -1.0, 1.0);
    d = axis - pos + uCurve * cc * cc;
    // Measured square to the band, not along its travel: its slanted ends would come out thinner.
    // Past the end of the curve (a band centred on something near a side of the screen runs
    // straight from there on) the measure is let go over a quarter of the screen, not at once:
    // the band would change its width along a line.
    float bend = 2.0 * uCurve * cc / 0.5 * (1.0 - smoothstep(1.0, 1.5, abs(c))) * shape;
    d /= sqrt(1.0 + bend * bend);
  }
  if (uWake > 0.5 && uStops > 0.5) {
    // A front with a wake. From the front back: a pale line, the light colour, the vivid one,
    // then the deep one thinning out; ahead of it, a faint dark haze.
    float far = d * unit;
    vec2 at = s * uRes;
    float turn = uFrom > 3.5 ? atan(at.y - uOrigin.y, at.x - uOrigin.x) / (2.0 * PI) : cross;
    float uneven = 1.0 + uTones * (sin(turn * 2.0 * PI * 3.0 + uTime * 0.6) * 0.18 + sin(turn * 2.0 * PI * 7.0 - uTime * 0.4) * 0.08);
    float b = max(-far, 0.0) / (uWake * uneven);
    float a = max(far, 0.0) / (uWake * 0.3);
    vec3 wakeCol = b < 0.07 ? mix(uC3, uC2, b / 0.07) : b < 0.22 ? mix(uC2, uC1, (b - 0.07) / 0.15) : mix(uC1, uC0, clamp((b - 0.22) / 0.4, 0.0, 1.0));
    float wakeA = step(far, 0.0) * min(0.9 * exp(-b * 4.5) + 0.35 * (1.0 - smoothstep(0.35, 1.0, b)), 1.0);
    float hazeA = step(0.0, far) * 0.45 * exp(-a * a * 1.6);
    vec3 rgb = uC0 * 0.45 * hazeA + wakeCol * wakeA;
    float alpha = hazeA + wakeA;

    // Specks of light in the wake, each in a cell of its own, coming and going.
    vec2 cell = floor(at / (16.0 * uDpr));
    float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
    vec2 spot = (cell + 0.2 + 0.6 * vec2(fract(h * 17.0), fract(h * 71.0))) * 16.0 * uDpr;
    float speck = step(1.0 - uDots * 0.35, h) * (1.0 - smoothstep(0.5 * uDpr, 1.5 * uDpr, distance(at, spot)));
    speck *= (0.5 + 0.5 * sin(uTime * 3.0 + h * 40.0)) * step(far, 0.0) * (1.0 - smoothstep(0.1, 1.0, b));
    rgb = rgb * (1.0 - speck) + vec3(speck);
    alpha = alpha * (1.0 - speck) + speck;

    // The colour it leaves on the edges of the screen: pale as it arrives, then vivid, then deep, then gone.
    float behindIt = max(-d, 0.0);
    float inset = min(min(at.x, uRes.x - at.x), min(at.y, uRes.y - at.y)) / max(uEdge, 1.0);
    float age = clamp(behindIt / uLinger, 0.0, 1.0);
    vec3 rimCol = age < 0.12 ? mix(uC3, uC2, age / 0.12) : age < 0.4 ? mix(uC2, uC1, (age - 0.12) / 0.28) : mix(uC1, uC0, (age - 0.4) / 0.6);
    rimCol = mix(rimCol, uC0, clamp(inset * 0.6, 0.0, 1.0));
    float rimA = exp(-inset * inset) * smoothstep(0.0, 0.04, behindIt) * (1.0 - smoothstep(0.55, 1.0, age)) * step(0.5, uEdge);
    rgb = rgb * (1.0 - rimA) + rimCol * rimA;
    alpha = alpha * (1.0 - rimA) + rimA;

    // The line at the front, over all of it.
    float line = 0.85 * exp(-far * far / (uLine * uLine));
    rgb = rgb * (1.0 - line) + mix(uC3, vec3(1.0), 0.6) * line;
    alpha = alpha * (1.0 - line) + line;

    float k = min(uAlpha, 1.0);
    gl_FragColor = dusked(vec4(rgb * uBrightness * k, alpha * k) * clear);
    return;
  }

  float band = exp(-d * d * uTight);

  // The slope of the crest, as if it stood up from the page: the colours turn with it.
  float slope = -2.0 * d * uTight * band;
  vec3 N = normalize(vec3(0.0, -slope * 0.18, 1.0));

  // A short, faint wake behind the crest, and a halo while it is mid-screen.
  float behind = max(-d, 0.0);
  float trail = smoothstep(0.0, 0.08, behind) * (1.0 - smoothstep(0.12, 0.65, behind)) * 0.10;
  float halo = exp(-d * d * 2.5) * 0.05 * 4.0 * uProgress * (1.0 - uProgress);
  // The colour it leaves on the edges of the screen, where it has passed.
  vec2 px = s * uRes;
  float inset = min(min(px.x, uRes.x - px.x), min(px.y, uRes.y - px.y)) / max(uEdge, 1.0);
  float rim = exp(-inset * inset) * smoothstep(0.0, 0.12, behind) * step(0.5, uEdge);
  float intensity = clamp(max(band, trail) + halo * (1.0 - band) + rim, 0.0, 1.0);

  float ripple = sin(cross * 12.0 + uv.y * 3.0 + uTime * 0.40) * 0.015;
  float t = N.y * 0.08 + uv.y * 0.90 + cross * 0.16 + ripple + uHue + uTime * 0.04;
  // Several tones at once: the colours run across the band, front to back, and drift along it.
  float along = uFrom > 3.5 ? atan(s.y * uRes.y - uOrigin.y, s.x * uRes.x - uOrigin.x) / (2.0 * PI) : cross;
  t += uTones * (d * 2.4 + sin(along * 2.0 * PI * 2.0 + uTime * 0.30) * 0.14 + sin(along * 2.0 * PI * 5.0 - uTime * 0.22) * 0.06);
  // Neighbouring hues run into one another instead of standing in lanes (less so with tones on: they would run into one).
  float near = mix(0.18, 0.05, clamp(uTones, 0.0, 1.0));
  vec3 col = (pal(t) * 0.50 + pal(t - near) * 0.25 + pal(t + near) * 0.25) * uBrightness;

  vec3 H = normalize(normalize(vec3(0.35, 0.55, 0.9)) + vec3(0.0, 0.0, 1.0));
  float fresnel = pow(1.0 - clamp(N.z, 0.0, 1.0), 3.0);
  float spec = pow(clamp(dot(N, H), 0.0, 1.0), 80.0);

  // Weaker as it comes on and as it leaves the screen.
  float entry = mix(0.2, 1.0, 4.0 * uProgress * (1.0 - uProgress));
  float bodyA = intensity * uAlpha * entry;
  float high = band * uAlpha * entry * uSwell;
  vec3 emit = (col * fresnel * 0.55 + vec3(spec) * 1.1) * high;
  gl_FragColor = dusked(vec4(col * bodyA + emit, min(bodyA + (fresnel * 0.4 + spec * 0.9) * high, 1.0)) * clear);
}`;let $n;function xc(){if($n!==void 0)return $n;$n=null;const t=document.createElement("canvas"),e=t.getContext("webgl",{alpha:!0,antialias:!1,premultipliedAlpha:!0});if(!e)return null;const n=(i,c)=>{const u=e.createShader(i);return u?(e.shaderSource(u,c),e.compileShader(u),u):null},a=n(e.VERTEX_SHADER,wc),o=n(e.FRAGMENT_SHADER,bc),r=e.createProgram();if(!a||!o||!r)return null;if(e.attachShader(r,a),e.attachShader(r,o),e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))return console.warn("[sweep] the band shader failed to compile",e.getShaderInfoLog(o)),null;e.useProgram(r),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),e.STATIC_DRAW);const s=e.getAttribLocation(r,"a");e.enableVertexAttribArray(s),e.vertexAttribPointer(s,2,e.FLOAT,!1,0,0);const l={};for(const i of["uRes","uTime","uProgress","uAlpha","uTight","uTravel","uHue","uBrightness","uSwell","uCurve","uCenter","uFrom","uOrigin","uEdge","uWake","uLine","uDots","uDpr","uLinger","uUnder","uUnderR","uUnderA","uDusk","uTones","uStops","uC0","uC1","uC2","uC3","uPalA","uPalB","uPalC","uPalD"])l[i]=e.getUniformLocation(r,i);return t.setAttribute("aria-hidden","true"),t.setAttribute("data-glass-skip",""),t.setAttribute("data-sweep-band",""),t.style.cssText="position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;margin:0",t.addEventListener("webglcontextlost",()=>{t.remove(),$n=void 0}),Ts(),$n={canvas:t,gl:e,at:l,hue:Math.random()*.4,born:performance.now()},$n}function Ts(){if(document.querySelector("style[data-sweep-css]"))return;const t=document.createElement("style");t.setAttribute("data-sweep-css",""),t.textContent=vc,document.head.appendChild(t)}function $o(t){const e=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_ELEMENT);let n=e.nextNode();for(;n;){let a=!0;if(!t.has(n)&&!n.hasAttribute("data-glass-gather")&&!n.hasAttribute("data-sweep-band")){const o=getComputedStyle(n),r=o.getPropertyValue("view-transition-name");r&&r!=="none"&&(n.setAttribute("data-sweep-unnamed",""),t.add(n)),a=o.display!=="none"}n=a?e.nextNode():yc(e)}}function yc(t){do if(t.nextSibling())return t.currentNode;while(t.parentNode());return null}function Rs(t){for(const e of t)e.removeAttribute("data-sweep-unnamed");t.clear()}let so;const Mc=393*852,Sc=9e6,Ec={anticipation:0,pull:0,inhale:0,gatherGlow:0,gatherDots:0};function kc(){if(so!==void 0)return so;so=null;const t=document.createElement("canvas"),e=new pc(t,{alpha:!0});if(!e.ok)return null;t.setAttribute("aria-hidden","true"),t.setAttribute("data-glass-skip",""),t.setAttribute("data-sweep-band",""),t.style.cssText="position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;margin:0";const n=()=>{const o=document.createElement("canvas");return o.setAttribute("aria-hidden","true"),o.setAttribute("data-glass-skip",""),o.style.cssText="position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none",o},a={canvas:t,renderer:e,pictures:[n(),n()],cut:null};t.addEventListener("webglcontextlost",()=>{t.remove();for(const o of a.pictures)o.remove();so=void 0}),Ts();try{const o=document.createElement("style");o.setAttribute("data-sweep-cut",""),document.head.appendChild(o);const r=o.sheet;r&&(r.insertRule("html[data-sweep]::view-transition-old(root) {}",0),r.insertRule("html[data-sweep]::view-transition-new(sweep-lean) {}",1),a.cut=[r.cssRules[0],r.cssRules[1]])}catch{}return so=a,a}const Tc=t=>{const[e,n,a]=Cs(t);return[e*255,n*255,a*255]},Co=(t,e,n)=>[t[0]+(e[0]-t[0])*n,t[1]+(e[1]-t[1])*n,t[2]+(e[2]-t[2])*n];function Rc(t,e){if(t){const[a,o,r,s]=[0,1,2,3].map(l=>Tc(t[l%t.length]));return{colors:[o,r,a,s,o,Co(r,s,.5),Co(o,a,.5)],ahead:s,behind:a}}const n=a=>[0,1,2].map(o=>K(e.a[o]+e.b[o]*Math.cos(2*Math.PI*(e.c[o]*a+e.d[o])))*255);return{colors:[0,1,2,3,4,5,6].map(a=>n(a/7)),ahead:Co(n(.2),[255,255,255],.45),behind:Co(n(.7),[0,0,0],.3)}}function Ac({point:t,keep:e,under:n,span:a,above:o,work:r,change:s,S:l,from:i,colors:c,taken:u,engine:f,w:m}){Fn=!0;const g=e instanceof HTMLElement?e:null,b=g!=null&&g.contains(document.activeElement)?document.activeElement:null;g&&(g.inert=!0);const v=()=>{!g||!g.inert||(g.inert=!1,b!=null&&b.isConnected&&document.activeElement===document.body&&b.focus({preventScroll:!0}))},{canvas:A,renderer:L,pictures:y}=m,M=document.documentElement,x=innerWidth,w=innerHeight,P=u!=null&&u.lean.canvas.isConnected?u:null;let I=P?P.lean:Fs(t,a,e,o);const j=(P==null?void 0:P.gather)??0,te=(P==null?void 0:P.haze)??0,re=Ps(e,t,l.sink,j),B=()=>l.beat>0?jn(l.beat):void 0,R=i==="center",F=R?"center":i==="left"||i==="right"?"horizontal":"vertical",D=i==="right",z=i==="top",N=K(Math.sqrt(x*w/Mc),.6,2.2),X=x/N,V=w/N,$=jl(F),ie=$;for(const[O,ce]of Object.entries({...Ec,...l.wave}))typeof ce=="number"&&Number.isFinite(ce)&&(ie[O]=ce);$.palette=Rc(c,l.palette),$.cornerRadius=0,$.hairlineWidth/=Math.sqrt(N),$.particleSize/=Math.sqrt(N);const Pe=ys($),Ue=ic($),Z={data:new Float32Array(Ue.length*3),count:0},fe=Ss(),ze={x:0,y:0,a:0},T=R&&(n!=null&&n.isConnected)?n.getBoundingClientRect():null,ve=D?x-t.x:t.x,ye=z?w-t.y:t.y;let Ne;if(R)Ne=T&&T.width>0?{x:T.left,y:T.top,w:T.width,h:T.height}:{x:ve-29*N,y:ye-29*N,w:58*N,h:58*N};else if(F==="horizontal"){const O=Math.min(w*.5,240*N);Ne={x:-20*N,y:ye-O/2,w:40*N,h:O}}else{const O=Math.min(x-48*N,345*N);Ne={x:ve-O/2,y:w-20*N,w:O,h:40*N}}const Se={x:Ne.x/N,y:Ne.y/N,w:Ne.w/N,h:Ne.h/N},Be=Math.min(2,devicePixelRatio||1,Math.sqrt(Sc/(x*w))),Je=Math.max(1,Math.round(x*Be)),ut=Math.max(1,Math.round(w*Be)),W=O=>O.hasAttribute("data-glass-skip")||O===e,Mt=(O,ce)=>{const se=y[O];se.isConnected||document.body.appendChild(se),(se.width!==Je||se.height!==ut)&&(se.width=Je,se.height=ut);const Me=se.getContext("2d");return Me?(Me.setTransform(D?-Be:Be,0,0,z?-Be:Be,D?Je:0,z?ut:0),Me.globalAlpha=1,Me.fillStyle=Ho(document.body),Me.fillRect(0,0,x,w),Go(Me,document.body,{origin:{left:0,top:0},region:{left:0,top:0,right:x,bottom:w},skip:W}),L.setScreen(se,X,V,$.blur,ce),!0):!1};A.width=Je,A.height=ut,A.style.width=`${x}px`,A.style.height=`${w}px`,A.style.transform=D||z?`scale(${D?-1:1}, ${z?-1:1})`:"",L.clear();const et=(O=0,ce=0)=>{const se=fe.radius-Uo;if(se<=0)return"none";const Me=[],Ie=(de,ue)=>Me.push(`${(de-O).toFixed(1)}px ${(ue-ce).toFixed(1)}px`);for(const[de,ue]of[[-.02,-.02],[1.02,-.02],[1.02,1.02],[-.02,1.02],[-.02,-.02]])Ie(de*x,ue*w);const Te=Math.cos(fe.tilt),be=Math.sin(fe.tilt);for(let de=0;de<=56;de++){const ue=de/56*Math.PI*2,We=((Math.cos(ue)>=0?fe.spine:-fe.spine)+se*Math.cos(ue))/fe.squash,Ct=se*Math.sin(ue),rn=(fe.ox+Te*We-be*Ct)*N,sn=(fe.oy+be*We+Te*Ct)*N;Ie(D?x-rn:rn,z?w-sn:sn)}return`polygon(evenodd, ${Me.join(", ")})`},St=Uo+$.swell+12;let Ee="waiting";const Ae=performance.now();let Ce=0,qe=0,dt=0,Bt=1,wt={gather:j,haze:te},Et=!1,tt=null,at=null;const Ve=new Set,_=()=>{for(const O of m.cut??[])O.style.clipPath=""},ee=()=>{const O=!!tt&&!fe.hasCleared;tt==null||tt.skipTransition(),I==null||I.end(),I=null,v(),O&&Et&&(Et=!1,Mt(1,"content"))},J=O=>{ee(),O instanceof PointerEvent&&O.isPrimary&&O.button===0&&Ls(O)},le=()=>{tt=null,at==null||at.cancel(),at=null,_();for(const O of Wo)removeEventListener(O,J,!0);M.removeAttribute("data-sweep"),Rs(Ve),e==null||e.removeAttribute("data-sweep-kept"),Ee==="run"&&ee()},he=()=>{dt=performance.now(),Bt=wt.gather,Ee="run"},je=O=>O.catch(()=>{}).then(()=>{ee(),Et=!1,Mt(0,"content"),requestAnimationFrame(he)}),ke=()=>{Ee="turn",I==null||I.still(),Mt(0,"content"),document.body.appendChild(A),$o(Ve),M.setAttribute("data-sweep",""),T&&(e==null||e.setAttribute("data-sweep-kept",""));let O=Promise.resolve(),ce=!1;const se=document.startViewTransition(async()=>{O=Promise.resolve().then(s),ce=!await Promise.race([O.then(()=>!0,()=>!0),jn(ks).then(()=>!1)]),ce||(Et=Mt(1,"revealed"),$o(Ve))});tt=se,se.finished.catch(()=>{}).then(le),se.ready.then(()=>{if(ce){se.skipTransition(),je(O);return}if(T)try{at=M.animate({opacity:[1,0]},{duration:1e3,fill:"both",easing:"linear",pseudoElement:"::view-transition-old(sweep-keep)"}),at.pause()}catch{}for(const Me of Wo)addEventListener(Me,J,{capture:!0,passive:!0});he()},()=>void je(O))},nt=()=>{I==null||I.end(),I=null,re.end(),tt==null||tt.skipTransition(),_(),L.lost||L.clear(),A.remove(),Fn=!1,v()};Promise.all([r,jn(l.gather)]).then(B).then(()=>{Ce=performance.now(),qe=wt.gather,Ee="snap"},nt);const ft=T?Math.max(...[T.left,T.right].flatMap(O=>[T.top,T.bottom].map(ce=>Math.hypot(O-(T.left+T.width/2),ce-(T.top+T.height/2))))):0;return f.drive(()=>{if(!Fn)return!1;const O=performance.now();let{gather:ce,haze:se}=wt;if(Ee==="waiting"||Ee==="snap"){const Me=K((O-Ae)/(l.gather+l.beat));if(ce=j+Math.max(0,l.hold-j)*nn(Me)*Me,se=te,Ee==="snap"){const Ie=Math.max(l.strike,qe),Te=Ie>0?l.snap*(1-qe/Ie):0,be=Te>0?K((O-Ce)/Te):1;if(ce=qe+(Ie-qe)*As(be),se=te+(1-te)*nn(be),be>=1)return wt={gather:ce,haze:se},I==null||I.lean(ce,se),re.to(ce),ke(),!0}}else if(Ee==="run"){if(L.lost)return nt(),!1;const Me=O-dt,Ie=K(Me/(Pe*1e3)),Te=Math.max(0,1-Me/Math.max(1,l.letGo))**2;if(ce=Bt*Te,se=Math.min(1,Bt)*Te,Ie>=1)return nt(),!1;if(nc(Ie,Se,X,V,$,null,fe),tt){if(fe.hasCleared)ee();else if(m.cut){m.cut[0].style.clipPath=et();const de=I==null?void 0:I.canvas.getBoundingClientRect();m.cut[1].style.clipPath=de?et(de.left,de.top):""}at&&(at.currentTime=nn(K((fe.radius*N-ft-24)/(.3*w)))*1e3)}let be=0;for(const de of Ue)lc(de,fe,Se,$,ze),!(ze.a<=.002)&&(Z.data[be*3]=ze.x,Z.data[be*3+1]=ze.y,Z.data[be*3+2]=Math.floor(de.size*10)+Math.min(ze.a,.999),be++);Z.count=be,L.setSize(X,V),L.setBlur($.blur),L.render(fe,$,ac(Ie*Pe,X,V,0,$.rimPulse),Z,{floor:0,gain:1,round:!0,same:!Et,release:Et?St:0})}return wt={gather:ce,haze:se},I==null||I.lean(ce,se),re.to(ce),!0}),!0}const nn=t=>t*t*(3-2*t),As=t=>1-(1-t)**3,Cs=t=>{const e=t.replace("#",""),n=parseInt(e.length===3?e.replace(/./g,"$&$&"):e,16)||0;return[(n>>16)/255,(n>>8&255)/255,(n&255)/255]},jn=t=>new Promise(e=>setTimeout(e,t));function Ls(t){const e=o=>{var s;if(a(),o.target!==document.documentElement)return;const r=document.elementFromPoint(t.clientX,t.clientY);!(r instanceof HTMLElement)||r===document.documentElement||(o.stopImmediatePropagation(),(s=r.closest("a[href], button, input, select, textarea, summary, [tabindex]"))==null||s.focus({preventScroll:!0}),r.click())},n=setTimeout(()=>a(),1500),a=()=>{clearTimeout(n),removeEventListener("click",e,!0)};addEventListener("click",e,!0)}function Cc({zone:t,along:e,lag:n,center:a,sideways:o,far:r}){var A;const i=n+t,c=Math.ceil((i+t+1.5*e)/4),u=c*4,f=document.createElement("canvas");f.width=o?c:96,f.height=o?96:c;const m=f.getContext("2d");if(!m)return null;const g=m.createImageData(f.width,f.height);for(let L=0;L<96;L++){const y=K(((L+.5)/96-a)/.5,-1,1),M=i-n*y*y;for(let x=0;x<c;x++){const w=K(((x+.5)*4-M+t)/(2*t)),P=r?c-1-x:x;g.data[(o?L*f.width+P:P*f.width+L)*4+3]=Math.round(255*w*w*(3-2*w))}}m.putImageData(g,0,0);const b=f.toDataURL("image/png"),v=new Image;return v.src=b,(A=v.decode)==null||A.call(v).catch(()=>{}),{url:b,length:u,crest:i,read:v}}let Fn=!1;const Lc=()=>typeof document<"u"&&!document.hidden&&typeof document.startViewTransition=="function"&&!matchMedia("(prefers-reduced-motion: reduce)").matches,Fs=(t,e,n,a)=>ql(t,{span:e??Math.min(innerWidth,innerHeight),keep:n,above:a,skip:n&&(o=>o===n)});function Ps(t,e,n,a){const o=n>0&&t instanceof HTMLElement?t:null;if(!o)return{to:l=>{},end:()=>{}};const r=o.getBoundingClientRect(),s={origin:o.style.transformOrigin,transform:o.style.transform};return o.style.transformOrigin=`${e.x-r.left}px ${e.y-r.top}px`,{to:l=>void(o.style.transform=`scale(${(1/(1+n*Ut.pull*Math.max(0,l-a))).toFixed(4)})`),end:()=>{o.style.transformOrigin=s.origin,o.style.transform=s.transform}}}let Pr=null;function Su({at:t,keep:e,under:n=e,span:a,above:o,tune:r,work:s,change:l,...i}){const c={...Es,...r},u=i.from??c.from,f=i.colors!==void 0?i.colors:c.colors,m=Pr;Pr=null;const g=Lc()&&!Fn?Vn():null,b=g&&c.look==="wave"?kc():null;if(g&&b)return Ac({point:t,keep:e,under:n,span:a,above:o,work:s,change:l,S:c,from:u,colors:f!=null&&f.length?f:null,taken:m,engine:g,w:b});const v=g&&xc();if(!g||!v)return m==null||m.lean.end(),!1;Fn=!0;const A=e instanceof HTMLElement?e:null,L=A!=null&&A.contains(document.activeElement)?document.activeElement:null;A&&(A.inert=!0);const{canvas:y,gl:M,at:x}=v,w=document.documentElement,P=innerWidth,I=innerHeight,j=Math.min(2,devicePixelRatio||1),te=m!=null&&m.lean.canvas.isConnected?m:null;let re=te?te.lean:Fs(t,a,e,o);const B=(te==null?void 0:te.gather)??0,R=(te==null?void 0:te.haze)??0,F=Ps(e,t,c.sink,B),D=()=>c.beat>0?jn(c.beat):void 0,z=f!=null&&f.length?f:null,N=u==="center",X=u==="left"||u==="right",V=u==="bottom"||u==="right",$=c.wake>0&&!!z,ie=Math.max(.2,c.linger),Pe=$?ie:Math.max(.2,Math.sqrt(4.6/c.tight)),Ue=Math.hypot(Math.max(t.x,P-t.x),Math.max(t.y,I-t.y))/I,Z=N?{start:0,end:Ue+Pe}:{start:-.2,end:1+Pe+c.curve},fe=K(X?t.y/I:t.x/P),ze=(O,ce)=>{const se=V?1-ce:ce;return X?[se*P,O*I]:[O*P,se*I]},T=(O,ce=0,se=0)=>{const Me=Z.start+(Z.end-Z.start)*O,Ie=[],Te=(be,de)=>Ie.push(`${(be-ce).toFixed(1)}px ${(de-se).toFixed(1)}px`);if(N){const be=[[-.02,-.02],[1.02,-.02],[1.02,1.02],[-.02,1.02],[-.02,-.02]];for(const[de,ue]of be)Te(de*P,ue*I);for(let de=0;de<=48;de++){const ue=de/48*Math.PI*2;Te(t.x+Math.cos(ue)*Me*I,t.y+Math.sin(ue)*Me*I)}return`polygon(evenodd, ${Ie.join(", ")})`}for(let be=0;be<=32;be++){const de=-.02+1.04*be/32,ue=K((de-fe)/.5,-1,1);Te(...ze(de,Me-c.curve*ue*ue))}return Te(...ze(1.02,Me+3)),Te(...ze(-.02,Me+3)),`polygon(${Ie.join(", ")})`},ve=X?P:I,ye=N?0:Math.max(0,c.soft)*.5*ve/Math.sqrt(c.tight),Ne=ye>0?Cc({zone:ye,along:ve,lag:c.curve*ve,center:fe,sideways:X,far:V}):null,Se=((N?Ue:1+c.curve+ye/ve)-Z.start)/(Z.end-Z.start);y.width=Math.round(P*j),y.height=Math.round(I*j),y.style.width=`${P}px`,y.style.height=`${I}px`,M.viewport(0,0,y.width,y.height),M.uniform2f(x.uRes,y.width,y.height),M.uniform1f(x.uTight,c.tight),M.uniform2f(x.uTravel,Z.start,Z.end),M.uniform1f(x.uHue,v.hue),M.uniform1f(x.uBrightness,w.getAttribute("data-theme")==="dark"?c.dim:c.brightness),M.uniform1f(x.uSwell,c.swell),M.uniform1f(x.uCurve,c.curve),M.uniform1f(x.uCenter,fe),M.uniform1f(x.uFrom,gc.indexOf(u)),M.uniform2f(x.uOrigin,t.x*j,t.y*j),M.uniform1f(x.uEdge,c.edge*j),M.uniform1f(x.uTones,c.tones),M.uniform1f(x.uWake,c.wake*j),M.uniform1f(x.uLine,Math.max(.5,c.line)*j),M.uniform1f(x.uDots,c.dots),M.uniform1f(x.uDpr,j),M.uniform1f(x.uLinger,ie);const Be=N&&n?n.getBoundingClientRect():null,Je=()=>{const O=n!=null&&n.isConnected?n.getBoundingClientRect():null;if(!n||!O||O.width<=0)return;const ce=Math.min(O.width/2,O.height/2,parseFloat(getComputedStyle(n).borderTopLeftRadius)||0);M.uniform4f(x.uUnder,(O.left+O.width/2)*j,(O.top+O.height/2)*j,O.width/2*j,O.height/2*j),M.uniform1f(x.uUnderR,ce*j)};M.uniform4f(x.uUnder,0,0,0,0),Be&&Je();const ut=Be?Math.max(Math.hypot(Be.left-t.x,Be.top-t.y),Math.hypot(Be.right-t.x,Be.top-t.y),Math.hypot(Be.left-t.x,Be.bottom-t.y),Math.hypot(Be.right-t.x,Be.bottom-t.y)):0,W=[(ut+24)/(Z.end*I),(ut+24)/(Z.end*I)+.3/Z.end].map(O=>K(O,0,.98)),Mt=O=>1-nn(K((O-W[0])/Math.max(.001,W[1]-W[0])));if(M.uniform1f(x.uStops,z?1:0),z)for(let O=0;O<4;O++)M.uniform3f(x[`uC${O}`],...Cs(z[O%z.length]));const{a:et,b:St,c:Ee,d:Ae}=c.palette;M.uniform3f(x.uPalA,et[0],et[1],et[2]),M.uniform3f(x.uPalB,St[0],St[1],St[2]),M.uniform3f(x.uPalC,Ee[0],Ee[1],Ee[2]),M.uniform3f(x.uPalD,Ae[0],Ae[1],Ae[2]),M.clearColor(0,0,0,0),M.clear(M.COLOR_BUFFER_BIT),document.body.appendChild(y);const Ce=c.hold>=c.strike;let qe="waiting";const dt=performance.now();let Bt=0,wt=0,Et=0,tt=1,at=1,Ve={gather:B,haze:R,progress:0,strength:0},_=null,ee=[];const J=new Set,le=()=>{_==null||_.skipTransition(),re==null||re.end(),re=null},he=O=>{le(),O instanceof PointerEvent&&O.isPrimary&&O.button===0&&Ls(O)},je=()=>{_=null;for(const O of ee)O.cancel();ee=[];for(const O of Wo)removeEventListener(O,he,!0);w.removeAttribute("data-sweep"),Rs(J),e==null||e.removeAttribute("data-sweep-kept"),qe==="run"&&le()},ke=()=>{Et=performance.now(),tt=Ve.strength,at=Ve.gather,qe="run"},nt=()=>{qe="turn",re==null||re.still(),$o(J),w.setAttribute("data-sweep",""),Be&&(e==null||e.setAttribute("data-sweep-kept",""));let O=Promise.resolve(),ce=!1;const se=document.startViewTransition(async()=>{O=Promise.resolve().then(l),ce=!await Promise.race([O.then(()=>!0,()=>!0),jn(ks).then(()=>!1)]),ce||$o(J)});_=se,se.finished.catch(()=>{}).then(je),se.ready.then(()=>{if(ce){se.skipTransition(),O.catch(()=>{}).then(()=>{le(),requestAnimationFrame(ke)});return}const Me=(de,ue=0,We=0)=>{try{const Ct=w.animate({clipPath:[T(0,ue,We),T(1,ue,We)]},{duration:1e3,fill:"both",easing:"linear",pseudoElement:de});Ct.pause(),ee.push(Ct)}catch{}},Ie=(de,ue=0,We=0)=>{if(!Ne)return!1;try{const Ct=Lt=>{const ht=(Z.start+(Z.end-Z.start)*Lt)*ve-Ne.crest,mt=V?ve-ht-Ne.length:ht;return X?`${(mt-ue).toFixed(1)}px ${-We}px`:`${-ue}px ${(mt-We).toFixed(1)}px`},rn=X?`${Ne.length}px ${I}px`:`${P}px ${Ne.length}px`,sn=`url("${Ne.url}")`,Le=w.animate({maskImage:[sn,sn],maskSize:[rn,rn],maskRepeat:["no-repeat","no-repeat"],maskPosition:[Ct(0),Ct(1)]},{duration:1e3,fill:"both",easing:"linear",pseudoElement:de});return Le.pause(),ee.push(Le),!0}catch{return!1}},Te=(de,ue=0,We=0)=>void(Ie(de,ue,We)||Me(de,ue,We));Te("::view-transition-old(root)");const be=re==null?void 0:re.canvas.getBoundingClientRect();if(be&&Te("::view-transition-new(sweep-lean)",be.left,be.top),Be)try{const de=w.animate({opacity:[1,1,0,0],offset:[0,W[0],W[1],1]},{duration:1e3,fill:"both",easing:"linear",pseudoElement:"::view-transition-old(sweep-keep)"});de.pause(),ee.push(de)}catch{}for(const de of Wo)addEventListener(de,he,{capture:!0,passive:!0});ke()},()=>O.catch(()=>{}).then(()=>{le(),ke()}))},ft=()=>{re==null||re.end(),re=null,F.end(),_==null||_.skipTransition(),y.remove(),Fn=!1,A&&(A.inert=!1,L!=null&&L.isConnected&&document.activeElement===document.body&&L.focus({preventScroll:!0}))};return Promise.all([s,jn(c.gather)]).then(D).then(()=>{Bt=performance.now(),wt=Ve.gather,qe="snap"},ft),g.drive(()=>{if(!Fn)return!1;const O=performance.now();let{gather:ce,haze:se,progress:Me,strength:Ie}=Ve,Te={along:0,ring:0};if(qe==="waiting"||qe==="snap"){const be=K((O-dt)/(c.gather+c.beat));if(ce=B+Math.max(0,c.hold-B)*nn(be)*be,se=Ce?Math.max(R,Math.min(1,ce)):R,Ie=(Ce?1:.55)*nn(be),Me=c.peek*nn(be),qe==="snap"){const de=Math.max(c.strike,wt),ue=de>0?c.snap*(1-wt/de):0,We=ue>0?K((O-Bt)/ue):1;ce=wt+(de-wt)*As(We),se=R+(1-R)*nn(We),Ie=Math.max(Ie,nn(We)),We>=1&&nt()}}else if(qe==="run"){const be=O-Et,de=K(be/c.run),ue=Math.max(0,1-be/c.release)**2;ce=at*ue,se=Math.min(1,at)*ue;const We=c.rippleRun>0?K(be/c.rippleRun):1;Te={along:Ut.peek+(1-Ut.peek)*(1-(1-We)**2.4),ring:c.ripple*(1-We)**1.2*nn(K(be/c.ramp))},Me=c.peek+(1-c.peek)*(1-(1-de)**2.4),Ie=($?1-nn(K((de-.7)/.3)):(1-de)**1.2)*(tt+(1-tt)*nn(K(be/c.ramp)));for(const Ct of ee)Ct.currentTime=K(Me)*1e3;if(_&&Me>=Se&&le(),de>=1)return ft(),!1}return Ve={gather:ce,haze:se,progress:Me,strength:Ie},re==null||re.lean(ce,se),F.to(ce),re==null||re.ripple(Te.along,Te.ring),M.uniform1f(x.uTime,(O-v.born)/1e3),M.uniform1f(x.uProgress,Me),M.uniform1f(x.uAlpha,K(Ie*c.alpha,0,1.5)),M.uniform1f(x.uUnderA,qe==="run"?Mt(Me):1),M.uniform1f(x.uDusk,K(c.dusk)*K(ce)),Be&&Je(),M.clear(M.COLOR_BUFFER_BIT),M.drawArrays(M.TRIANGLE_STRIP,0,4),!0}),!0}function Eu(t,e=Es.from){const n=t.getBoundingClientRect(),a=e==="center"&&t.matches('[role="slider"]'),o={x:a?n.right-n.height/2:n.left+n.width/2,y:n.top+n.height/2};let r=0;for(const u of document.querySelectorAll("[data-sweep-above]"))r=Math.max(r,u.getBoundingClientRect().bottom);const s=r<o.y?r:0,l=e==="top"?{x:o.x,y:s}:e==="bottom"?{x:o.x,y:innerHeight}:e==="left"?{x:0,y:o.y}:e==="right"?{x:innerWidth,y:o.y}:o,i=e==="center"&&r<o.y?(o.y-r)/Ut.reach:1/0,c=a&&t.querySelector('[data-glass-slide="disc"]')||t;return{at:l,keep:t.closest("[data-sweep-keep]")??t,under:c,span:Math.min(innerWidth,innerHeight,i),above:s,from:e}}function Fc(){let t;return(e,n)=>(t===void 0&&n&&(t=e),t===e)}function Pc(t,e){const{store:n}=t,a=e.key,o=e.remember??!0,r=Xs(),s=Fc();let l=null,i=!1;const c=B=>{i=!0,n.set({[a]:B}),i=!1};let u=null,f=null;const m=()=>{var B;return((B=e.orientation)==null?void 0:B.call(e))??"vertical"},g=B=>{var R;return((R=e.disabled)==null?void 0:R.call(e,B))??!1},b=B=>{var R;return((R=e.focusable)==null?void 0:R.call(e,B))??!0},v=B=>{var R;return((R=e.preferred)==null?void 0:R.call(e,B))??!1};function A(B=v){const R=r.list();if(!R.length||u&&!R.some(({part:D})=>D.key===u.key&&b(D)))return;const F=R.map(({part:D})=>({key:D.key,disabled:g(D),focusable:b(D),preferred:B(D)}));return Xi(F,l)}function L(){const B=A();B!==void 0&&c(B)}let y=!1,M=!1;function x(B){M||(M=B),!y&&(y=!0,Ra(()=>{var R;y=!1,L(),I(),M&&((R=e.onItemsChange)==null||R.call(e)),M=!1}))}function w(B,R){const F=u={key:B,from:R},D=l;o&&(l=B),c(B),setTimeout(()=>{I(),u===F&&(u=null,l===B&&(l=D),x(!1))})}const P=B=>(B.focus(),B.ownerDocument.activeElement===B);function I(){if(!u)return;const B=r.list().find(({part:D})=>D.key===u.key);if(!B||!b(B.part))return;const R=B.el.ownerDocument.activeElement;(!(R===u.from||R===null||R===B.el.ownerDocument.body)||P(B.el))&&(u=null)}let j=n.get()[a];t.onDestroy(n.subscribe(()=>{const B=j;j=n.get()[a],j===null&&B!==null&&!i&&(l=null),j===B&&r.size()&&x(!1)}));function te(){return r.list().filter(({part:B})=>b(B)).map(({part:B,el:R})=>({key:B.key,props:B.props,el:R}))}const re={bind(B,R){const F=r.add({key:R.key,el:B,part:R});if(u!=null&&u.left&&u.from===B){const $=u.key;u.key=R.key,l===$&&(l=R.key),n.get()[a]===$&&c(R.key),B.ownerDocument.activeElement===B&&(f=B)}const D=()=>{f=B,o&&re.remember(R.key)},z=()=>{f===B&&(f=null)};B.addEventListener("focus",D),B.addEventListener("blur",z);let N=g(R),X=v(R);const V=es(R,()=>{g(R)===N&&v(R)===X||(N=g(R),X=v(R),x(!1))});return x(!0),()=>{V(),B.removeEventListener("focus",D),B.removeEventListener("blur",z);const $=B.ownerDocument,ie=!!$&&($.activeElement===B||f===B&&$.activeElement===$.body);if(f===B&&(f=null),F(),ie&&!u&&n.get()[a]===R.key){const Pe=u={key:R.key,from:B,left:!0};setTimeout(()=>{u===Pe&&(u=null,x(!1))})}x(!0)}},tabIndex(B,R){const F=B[a]??null;if(F!==null)return F===R.key?"0":"-1";const D=e.claims?e.claims(B,R):!g(R)&&b(R);return s(R.key,D)?"0":"-1"},keydown(B,R){var V,$;if(B.defaultPrevented||B.altKey)return;const F=te(),D=F.find(ie=>ie.el===R);if(!D)return;const z=La(R);let N;if(e.move)N=e.move(B,{from:D,items:F,rtl:z});else if(!B.ctrlKey&&!B.metaKey){const ie=rs(B.key,m(),z);ie!==void 0&&(N=($=F[Hi(F.indexOf(D),ie,F.length,((V=e.loop)==null?void 0:V.call(e))??!1)])==null?void 0:$.key)}if(N===void 0)return;B.preventDefault();const X=F.find(ie=>ie.key===N);return(!X||X!==D&&!P(X.el))&&w(N,R),{key:N,from:D.key,shift:B.shiftKey}},items:te,focus(B){var F;if(B!==void 0){const D=r.list().find(({part:z})=>z.key===B);if(D&&b(D.part)&&P(D.el))return;w(B,typeof document>"u"?null:document.activeElement);return}const R=r.list();(F=R.find(D=>D.key===j)??R[0])==null||F.el.focus()},remember(B){o&&(l=B,c(B))},check:L,stopFor:B=>r.list().some(({part:R})=>B(R))?A(B):void 0};return re}const Ea=80,Lo=Ea*1.35/120,Bc=.12,Dc=.35,Oc=100,zc=80;function Br(t,e,n){const a=getComputedStyle(t).borderTopLeftRadius;return a.endsWith("%")?Math.min(e,n)*parseFloat(a)/100:parseFloat(a)||0}const Dr=new WeakMap;function Or(t,e,n,a,o,r,s,l){let i=Dr.get(e);i||Dr.set(e,i=new Map);let c=i.get(n);if(!c){const u=e.cloneNode(!0);u.removeAttribute("class"),u.setAttribute("xmlns","http://www.w3.org/2000/svg"),u.setAttribute("width",String(r)),u.setAttribute("height",String(s)),u.style.color=n,c=new Image,c.onload=l,c.src=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(u))}`,i.set(n,c)}c.complete&&c.naturalWidth&&t.drawImage(c,a,o,r,s)}const zr=t=>!!t&&t!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(t)&&!/\/\s*0\)$/.test(t);function Ic(t,e,n,a,o,r){const s=n.getBoundingClientRect();let l;try{l=Intl.getCanonicalLocales(document.documentElement.lang)[0]}catch{}const i=c=>{var b;if(c instanceof HTMLCanvasElement||c.hasAttribute("data-glass-highlight"))return;const u=getComputedStyle(c);if(u.display==="none"||u.visibility==="hidden")return;const f=c.getBoundingClientRect(),m=f.left-s.left,g=f.top-s.top;if(c instanceof SVGSVGElement){if(f.width<1||f.height<1)return;Or(t,c,o(u.color),m,g,f.width,f.height,r),Or(e,c,a,m,g,f.width,f.height,r);return}if(u.display!=="contents"&&f.width>1&&f.height>1){const v=Math.min(parseFloat(u.borderTopLeftRadius)||0,f.width/2,f.height/2);zr(u.backgroundColor)&&(t.beginPath(),t.roundRect(m,g,f.width,f.height,v),t.fillStyle=u.backgroundColor,t.fill());const A=parseFloat(u.borderTopWidth)||0;A>0&&u.borderTopStyle!=="none"&&zr(u.borderTopColor)&&(t.beginPath(),t.roundRect(m+A/2,g+A/2,f.width-A,f.height-A,Math.max(0,v-A/2)),t.lineWidth=A,t.strokeStyle=u.borderTopColor,t.stroke())}for(const v of c.childNodes)if(v instanceof Element)i(v);else if(v.nodeType===Node.TEXT_NODE&&((b=v.textContent)!=null&&b.trim())){const A=document.createRange();A.selectNodeContents(v);const L=A.getBoundingClientRect();if(L.width<1)continue;const y=v.textContent.trim(),M=u.textTransform==="uppercase"?y.toLocaleUpperCase(l):u.textTransform==="lowercase"?y.toLocaleLowerCase(l):y;for(const[x,w]of[[t,o(u.color)],[e,a]]){x.font=`${u.fontStyle} ${u.fontWeight} ${u.fontSize} ${u.fontFamily}`,x.letterSpacing=u.letterSpacing==="normal"?"0px":u.letterSpacing,x.textAlign="left",x.textBaseline="alphabetic";const P=x.measureText(M);x.fillStyle=w,x.fillText(M,L.left-s.left,L.top-s.top+(L.height-P.fontBoundingBoxAscent-P.fontBoundingBoxDescent)/2+P.fontBoundingBoxAscent)}}};i(n)}function ku({value:t,orientation:e,disabled:n=!1}){const a=oe.useRef(null),o=oe.useRef(null);return oe.useEffect(()=>{const r=a.current,s=r==null?void 0:r.parentElement,l=r==null?void 0:r.getContext("2d"),i=n?null:Vn();if(!r||!s||!l||!i)return;const c=window.matchMedia("(prefers-reduced-motion: reduce)");let u=null,f=!1,m=!1,g=!1,b=-1,v=!1,A=null,L=null,y=!1,M=!1,x=0,w=0,P=null,I=[0,0,0],j=[1,1,1],te="white",re=[1,1,1];const B=_=>{const[ee,J,le]=_.map(he=>he<=.04045?he/12.92:((he+.055)/1.055)**2.4);return .2126*ee+.7152*J+.0722*le},R=_=>{const ee=i.resolveColor(_),J=B([0,1,2].map(he=>Ze(re[he],ee[he],ee[3]))),le=B(re);return(Math.max(J,le)+.05)/(Math.min(J,le)+.05)},F=_=>R(te)>=R(_)?te:_,D={x:0,v:0},z={x:0,v:0},N={x:0,v:0},X={x:0,v:0},V={x:0,v:0},$={x:0,v:0},ie={x:1,v:0},Pe=_=>{D.x=_.x,z.x=_.y,N.x=_.w,X.x=_.h,V.x=_.r??Math.min(_.w,_.h)/2,D.v=z.v=N.v=X.v=V.v=0},Ue=()=>[...s.querySelectorAll('[role="radio"], [role="tab"]')].map(_=>{const ee=s.getBoundingClientRect(),J=_.getBoundingClientRect();return{el:_,x:J.left-ee.left+J.width/2,y:J.top-ee.top+J.height/2,w:J.width,h:J.height}}),Z=_=>_.length>=2&&Math.min(..._.map(ee=>ee.x+ee.w/2))>Math.max(..._.map(ee=>ee.x-ee.w/2))&&Math.max(..._.map(ee=>ee.y))-Math.min(..._.map(ee=>ee.y))>.5,fe=()=>{if(e==="vertical"||e==="horizontal")m=e==="vertical";else{const _=s.getAttribute("aria-orientation")??s.getAttribute("data-orientation");m=_==="vertical"||_==="horizontal"?_==="vertical":Z(Ue())}s.style.touchAction=m?"pan-x":"pan-y"},ze=(_,ee,J,le,he)=>{if(m){const ke=J.map(nt=>nt.y);return{x:le.x,y:K(ee,Math.min(...ke),Math.max(...ke)),w:le.w,h:le.h,r:he}}const je=J.map(ke=>ke.x);return{x:K(_,Math.min(...je),Math.max(...je)),y:le.y,w:le.w,h:le.h,r:he}},T=(_,ee,J=Ue())=>{const le=m&&Z(J);let he=null,je=1/0;for(const ke of J){const nt=m?Math.abs(ke.y-ee)+(le?0:Math.max(0,Math.abs(ke.x-_)-ke.w/2)*4):Math.abs(ke.x-_)+Math.abs(ke.y-ee)*4;nt<je&&(je=nt,he=ke)}return he},ve=()=>{f=!1,$.x=$.v=0,y=M=!1,ie.x=1,ie.v=0,P==null||P.cancel(),P=null,u&&Pe(u),delete s.dataset.glassMoving,delete s.dataset.glassTraveling,Se.dirty=!0,setTimeout(()=>{var ee;const _=(ee=s.querySelector("[data-glass-highlight]"))==null?void 0:ee.parentElement;!f&&_&&(te=getComputedStyle(_).color)},400)};let ye=!1;const Ne=()=>{f||!u||(Pe(u),f=!0)},Se={canvas:r,ctx:l,dirty:!1,visible:!1,step:(_,ee)=>{if(!f||!u)return!1;if(ee)return ve(),!1;let J=u;const le=A!==null||L!==null;if(le){const be=Ue(),de=A??D.x,ue=L??z.x,We=T(de,ue,be);We&&be.length&&(J=ze(de,ue,be,We,u.r))}else y&&(J={x:D.x,y:z.x,w:N.x,h:X.x,r:u.r});const he=le?Vt.drag:Vt.slide,je=Ft(D,J.x,he,_),ke=Ft(z,J.y,he,_),nt=Ft(N,J.w,he,_),ft=Ft(X,J.h,he,_),O=J.r!==null&&Ft(V,J.r,he,_),ce=!le&&Math.hypot(D.x-J.x,z.x-J.y)>(m?u.h:u.w)*.06;ye&&!ce&&!g&&!y&&!M&&i.light(Se,{brief:!0}),ye=ce;const se=g||ce||y;!se||M?delete s.dataset.glassTraveling:"glassMoving"in s.dataset&&(s.dataset.glassTraveling="");const Me=Ft($,se?1:0,Vt.press,_),Ie=Ft(ie,M?0:1,Vt.press,_);if(M&&ie.x<.02)return ve(),!1;const Te=je||ke||nt||ft||Me||O||Ie;return!Te&&!g&&!y&&!i.lit(Se)&&ve(),Te},lens:()=>{if(!f||!u)return null;const _=K(ie.x,0,1.15);if(_<.02)return null;const ee=K($.x,-.12,1.15),J=K($.x),le=1-J,he=16,je=Math.max(u.h,X.x),ke=Math.round(je*.3+6),nt=Math.round(je*1.1+8),ft=s.getBoundingClientRect(),O=X.x/Ea*_,ce=1+Dc*ee,se=N.x/2*(1+Bc*ee)*_,Me=X.x/2*ce*_,Ie=Ze(Ea*.42,62*Lo,J),Te=u.r===null,be=Te?999:Math.min(V.x*ce*_,se,Me);return{left:-he,top:-ke,width:s.offsetWidth+2*he,height:s.offsetHeight+ke+nt,unit:O,cx:he+D.x,cy:ke+z.x,hx:se,hy:Me,radius:be,bodyX:0,bevel:Te?Ie:Math.min(Ie,be/O*1.2),band:Te?void 0:Ie*.35,shadow:.12*Ze(.55,1,J),shadowSoftness:34*Lo*Ze(.6,1,J),shadowOffset:22*Lo*Ze(.5,1,J),strength:J,color:I,surface:j,edgeClear:0,refraction:{paint:(de,ue)=>{de.translate(he,ke),ue.translate(he,ke),Ic(de,ue,s,te,F,()=>{Se.dirty=!0,i.wake()})},refract:Ze(6,37,J)*Lo*Ze(.06,1,J),magnify:.12*J,dispersion:.12*J,blurCenter:Ze(.35,4,le),blurEdge:Ze(2.2,4,le),frost:le},cursorLight:!0,pointerLight:!0,reflection:{height:je,paint:(de,ue)=>{ms(de,document.body,{left:ft.left-he,top:ft.top-ke,width:s.offsetWidth+2*he,height:s.offsetHeight+ke+nt},ue,{skip:We=>We===r||We.hasAttribute("data-glass-skip"),onStale:()=>{Se.dirty=!0,i.wake()}})}},screenX:ft.left+D.x,screenY:ft.top+z.x}},drawn:()=>{!f||"glassMoving"in s.dataset||(s.dataset.glassMoving="",s.dataset.glassTraveling="")},lost:()=>{clearTimeout(x),clearTimeout(w),g=!1,b=-1,A=L=null,ve()}},Be=()=>{const _=s.querySelector("[data-glass-highlight]"),ee=_==null?void 0:_.parentElement;if(!_||!ee)return null;const J=s.getBoundingClientRect(),le=ee.getBoundingClientRect();if(le.width<2||le.height<2)return null;const he=i.resolveColor(getComputedStyle(_).backgroundColor);I=[he[0],he[1],he[2]];const je=i.resolveColor(Ho(s.parentElement));j=[je[0],je[1],je[2]];const ke=i.resolveColor(getComputedStyle(s).backgroundColor);re=[Ze(je[0],ke[0],ke[3]),Ze(je[1],ke[1],ke[3]),Ze(je[2],ke[2],ke[3])];const nt=getComputedStyle(ee);f||(te=nt.color);let ft=Br(_,le.width,le.height);(nt.overflowX!=="visible"||nt.overflowY!=="visible")&&(ft=Math.max(ft,Br(ee,le.width,le.height)));const O=le.width,ce=le.height;return{x:le.left-J.left+O/2,y:le.top-J.top+ce/2,w:O,h:ce,r:ft>=Math.min(O,ce)/2-.5?null:ft}},Je=_=>{const ee=te,J=u,le=Be();if(!(le&&J&&Math.abs(le.x-J.x)<.5&&Math.abs(le.y-J.y)<.5&&Math.abs(le.w-J.w)<.5&&Math.abs(le.h-J.h)<.5&&le.r===J.r)){if(y&&(y=M=!1,clearTimeout(w),P==null||P.cancel(),P=null),!_||v||!le||!J||!Se.visible||c.matches){u=le,f&&!g&&ve();return}te=ee,Ne(),u=le,i.wake()}};o.current=Je,Je(!1);let ut=0,W=0,Mt=!1;const et=_=>_.clientX-s.getBoundingClientRect().left,St=_=>_.clientY-s.getBoundingClientRect().top,Ee=()=>{if(x=0,!g||f||!u||!Se.visible)return;const _=Ue();if(!_.length)return;const ee=A??ut,J=L??W,le=T(ee,J,_);if(!le)return;Pe(ze(ee,J,_,le,u.r)),ie.x=ie.v=0,$.x=1,$.v=0,y=f=!0,A=ee,L=J;const he=s.querySelector("[data-glass-highlight]");P=(he==null?void 0:he.animate([{opacity:getComputedStyle(he).opacity},{opacity:0}],{duration:140,easing:"ease-out",fill:"both"}))??null,i.wake()},Ae=()=>{w=0,!(!y||g)&&(M=!0,P==null||P.reverse(),i.wake())},Ce=_=>{if(_.pointerId!==b)return;const ee=et(_),J=St(_);!Mt&&Math.abs(m?J-W:ee-ut)<4||(Mt=!0,m?L=J:A=ee,x&&(clearTimeout(x),Ee()),i.wake())},qe=_=>{if(_.pointerId===b){if(b=-1,removeEventListener("pointermove",Ce),removeEventListener("pointerup",qe),removeEventListener("pointercancel",qe),clearTimeout(x),x=0,g=!1,Mt&&(A!==null||L!==null)&&_.type==="pointerup"){const ee=T(A??D.x,L??z.x);ee&&!ee.el.querySelector("[data-glass-highlight]")?(ee.el.dispatchEvent(new MouseEvent("mousedown",{bubbles:!0,cancelable:!0,button:0})),ee.el.click()):y=!1}y&&(_.type==="pointercancel"?Ae():w=window.setTimeout(Ae,zc)),A=L=null,i.wake()}},dt=_=>{if(v=!1,_.button!==0||b!==-1||c.matches||!u||!Se.visible)return;const ee=_.target instanceof Element?_.target.closest('[role="radio"], [role="tab"]'):null;if(!ee)return;clearTimeout(x),clearTimeout(w),M&&ve(),fe(),g=!0,b=_.pointerId,Mt=!1,ut=et(_),W=St(_),!f&&!ee.querySelector("[data-glass-highlight]")&&!ee.matches(':disabled, [aria-disabled="true"], [data-disabled]')?x=window.setTimeout(Ee,Oc):Ne(),addEventListener("pointermove",Ce),addEventListener("pointerup",qe),addEventListener("pointercancel",qe),i.wake()},Bt=()=>{v=!0},wt=_=>{b!==-1&&_.preventDefault()};s.addEventListener("pointerdown",dt),s.addEventListener("keydown",Bt,{capture:!0}),s.addEventListener("dragstart",wt);const Et=s.style.touchAction;fe();const tt=new MutationObserver(()=>fe());tt.observe(s,{attributes:!0,attributeFilter:["aria-orientation","data-orientation"]});const at=new IntersectionObserver(([_])=>{Se.visible=_.isIntersecting});at.observe(s);const Ve=new ResizeObserver(()=>{fe(),f||Je(!1)});return Ve.observe(s),i.add(Se),()=>{i.remove(Se),l.clearRect(0,0,r.width,r.height),at.disconnect(),Ve.disconnect(),tt.disconnect(),s.removeEventListener("pointerdown",dt),s.removeEventListener("keydown",Bt,{capture:!0}),s.removeEventListener("dragstart",wt),removeEventListener("pointermove",Ce),removeEventListener("pointerup",qe),removeEventListener("pointercancel",qe),clearTimeout(x),clearTimeout(w),P==null||P.cancel(),s.style.touchAction=Et,o.current=null,delete s.dataset.glassMoving,delete s.dataset.glassTraveling}},[n,e]),oe.useEffect(()=>{var r;(r=o.current)==null||r.call(o,!0)},[t]),ge.jsxs(ge.Fragment,{children:[ge.jsx(_a,{}),ge.jsx("canvas",{ref:a,"aria-hidden":!0,style:{position:"absolute",zIndex:30,maxWidth:"none",pointerEvents:"none",width:0,height:0}})]})}const _c={bendMode:"radial",borderColor:"#000000",borderAlpha:0,borderWidth:.95,outlineColor:"#000000",outlineAlpha:0,outlineWidth:.1,frostMix:1,frostEdge:1,saturation:1.5,refraction:1,bendDepth:.7,bendCurve:12,dispersion:0,magnify:0,light:0,cursorLight:!1,shadow:0},Nc="0 16.5px 36px rgba(0, 0, 0, 0.08), 0 26.4px 55.9px rgba(0, 0, 0, 0.08)",Ir=.85,Ln={tintColor:"#282828",tint:.62,borderColor:"#ffffff",borderAlpha:.45,outlineColor:"#000000",outlineAlpha:.17},Uc=3,Wc={clear:"border border-transparent bg-white/(--glass-card-tint) text-neutral-900 backdrop-blur-(--glass-card-blur) backdrop-saturate-150 dark:border-white/45 dark:bg-[#282828]/(--glass-card-tint-dark) dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900",tinted:""};function Tu({children:t,material:e="clear",tint:n,blur:a=Uc,live:o=!1,optics:r,className:s="",style:l,...i}){const c=/(^|\s)!?rounded-/.test(s)?"":"rounded-[28px]",u={"--glass-card-tint":`${Math.min(1,Math.max(0,n??Ir))*100}%`,"--glass-card-tint-dark":`${Math.min(1,Math.max(0,n??Ln.tint))*100}%`,"--glass-card-blur":`${Math.max(0,a)}px`},f=oe.useMemo(()=>({..._c,...r,dark:{tintColor:Ln.tintColor,tint:n??Ln.tint,borderColor:(r==null?void 0:r.borderColor)??Ln.borderColor,borderAlpha:(r==null?void 0:r.borderAlpha)??Ln.borderAlpha,outlineColor:(r==null?void 0:r.outlineColor)??Ln.outlineColor,outlineAlpha:(r==null?void 0:r.outlineAlpha)??Ln.outlineAlpha,...r==null?void 0:r.dark}}),[r,n]);return ge.jsxs("div",{"data-glass-host":"",className:`${c} ${Wc[e]} ${s}`,style:{...u,...l},...i,children:[ge.jsx(bs,{material:e,tint:n??Ir,blur:a,live:o,swell:!1,optics:f}),ge.jsx("span",{"aria-hidden":!0,className:"pointer-events-none absolute inset-0 rounded-[inherit]",style:{zIndex:-2,boxShadow:Nc}}),t]})}var $c=t=>{var e,n;return!!((n=(e=t.props).disabled)!=null&&n.call(e))},Xc=t=>{var e,n;return((n=(e=t.props).focusable)==null?void 0:n.call(e))??!0};function Gc(t){let e=!1;return()=>{e||(e=!0,queueMicrotask(()=>{e=!1,t()}))}}var Hc={stop:!0};function qc(t,e,n){const a=[Aa(t,Hc,n),ga(t,"stop",e,n),ga(t,"stop",null,n)];return()=>a.forEach(o=>o())}function jc(t,e){if(!(t instanceof HTMLInputElement||t instanceof HTMLTextAreaElement)||t.selectionStart===null)return;const n=e?t.value.length:0;t.setSelectionRange(n,n)}function Yc(t,e){return e instanceof HTMLInputElement||e instanceof HTMLTextAreaElement?Gi(t.key,{start:e.selectionStart,end:e.selectionEnd,length:e.value.length,rtl:La(e),usesUpDown:e instanceof HTMLTextAreaElement||e.type==="number"}):!1}var _r=(t,e)=>t.elements[e]??(t.bound?"button":"unknown"),da=t=>t==="horizontal"?"vertical":"horizontal",Gn=t=>t.disabled||t.formDisabled,Yn=(t,e)=>!!(e.disabled||e.groupDisabled||Gn(t)),Bs=(t,e)=>!Yn(t,e)||(e.focusableWhenDisabled??!0),Vc=new Set(["Enter"," ","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"]);function Kc(t){const{store:e,options:n,props:a}=t,o=()=>e.get().orientation,r=Pc(t,{slot:"button",key:"stop",orientation:o,loop:()=>n().loop??!0,disabled:$c,focusable:Xc}),s=new Map;function l(m,g){var L;if(m.shiftKey||(L=s.get(g))!=null&&L(m))return;const b=r.keydown(m,g),v=b&&b.key!==b.from&&r.items().find(y=>y.key===b.key);if(!v)return;const A=rs(m.key,o(),La(g));jc(v.el,A==="last"||typeof A=="number"&&A>0)}const i={bind:r.bind,claim:m=>r.tabIndex(e.get(),m)==="0",queueCheck:Gc(r.check),keydown:l,stop:()=>e.get().stop,follow:(m,g)=>qc(e,m,g),orientation:o,disabled:()=>Gn(e.get())},c={...i,disabled:()=>!0},u=(m,g)=>a(m,g)??{};function f(m,g,b){const{slot:v,key:A}=m,L=()=>Yn(e.get(),u(v,A)),y=()=>Bs(e.get(),u(v,A)),M=r.bind(g,{key:A,props:{disabled:L,focusable:y}});let x=[L(),y()];const w=es(m,()=>{x[0]===L()&&x[1]===y()||(x=[L(),y()],i.queueCheck())});b&&s.set(g,b);const P=j=>{if(L()){if(j instanceof KeyboardEvent){if(!Vc.has(j.key))return;l(j,g),b!=null&&b(j)||j.preventDefault(),j.stopImmediatePropagation();return}j.type!=="pointerdown"&&j.preventDefault(),j.stopImmediatePropagation()}},I=["click","pointerdown","keydown"];for(const j of I)g.addEventListener(j,P,!0);return()=>{w(),M(),s.get(g)===b&&s.delete(g);for(const j of I)g.removeEventListener(j,P,!0)}}return{focus:()=>r.focus(),internal:{orientation:o,scope:i,scopeIn:m=>m?c:i,join:f,isStop:(m,g)=>r.tabIndex(e.get(),{key:m,props:{disabled:()=>!g}})==="0",keydown:m=>l(m,m.target),setElement(m,g){const b=ka(g),{elements:v}=e.get();(v[m]??"button")!==b&&e.set({elements:{...v,[m]:b}})}}}}var Zc=Kc;function fa(t,e,n,a){const o=Yn(t,n),r=Bs(t,n);return{disabled:o,focusable:r,tabindex:r?a.internal.isStop(e,!o)?"0":"-1":void 0,data:{"data-disabled":o?"":void 0,"data-orientation":t.orientation}}}var Nr=t=>({orientation:t.orientation==="vertical"?"vertical":"horizontal",disabled:!!t.disabled}),Jc=Ui({name:"toolbar",options:{orientation:"string",loop:"boolean",disabled:"boolean",controller:"value"},state:t=>({...Nr(t),formDisabled:!1,stop:null,elements:{},bound:!1}),sync:Nr,api:Zc,slots:t=>({root:t({role:"toolbar",keys:e=>[...e.orientation==="vertical"?["ArrowUp","ArrowDown"]:["ArrowLeft","ArrowRight"],"Home","End"],state:e=>({orientation:e.orientation,disabled:Gn(e)}),attrs:e=>({"aria-orientation":e.orientation,"data-orientation":e.orientation,"data-disabled":Gn(e)?"":void 0}),on:{keydown:(e,{api:n})=>n.internal.keydown(e)},bind:(e,{store:n})=>{const a=[ji(n,"bound",{now:!0}),js(e,n)];return()=>a.forEach(o=>o())}}),button:t({...Ys((e,{key:n})=>_r(e,n)),focus:"roving",press:{none:"The author's click does the work, and Enter and Space on other elements send one."},props:{id:"id",disabled:"boolean",focusableWhenDisabled:"boolean",groupDisabled:{kind:"boolean",from:"group.disabled"}},selects:Vo({stop:({key:e})=>[e,null],elements:({key:e})=>[e]}),state:(e,{props:n})=>({disabled:Yn(e,n),orientation:e.orientation}),attrs:(e,{key:n,props:a,api:o})=>{const r=fa(e,n,a,o);return{...Vs(_r(e,n),{type:"button",disabled:r.disabled,focusable:r.focusable,tabindex:r.tabindex}),...r.data}},on:{keydown:(e,{el:n})=>Ks(e,n),keyup:(e,{el:n})=>Zs(e,n)},bind(e,n){return n.api.internal.setElement(n.key,e),n.api.internal.join(n,e)}}),link:t({props:{id:"id",groupDisabled:{kind:"boolean",from:"group.disabled"}},selects:Vo({stop:({key:e})=>[e,null],elements:[],bound:[]}),state:(e,{props:n})=>({disabled:Yn(e,n),orientation:e.orientation}),attrs:(e,{key:n,props:a,api:o})=>{const r=fa(e,n,a,o);return{tabindex:r.tabindex,"aria-disabled":r.disabled?"true":void 0,...r.data}},bind:(e,n)=>n.api.internal.join(n,e)}),input:t({props:{id:"id",disabled:"boolean",focusableWhenDisabled:"boolean",groupDisabled:{kind:"boolean",from:"group.disabled"}},selects:Vo({stop:({key:e})=>[e,null],elements:[],bound:[]}),state:(e,{props:n})=>({disabled:Yn(e,n),orientation:e.orientation}),attrs:(e,{key:n,props:a,api:o})=>{const r=fa(e,n,a,o),s=r.disabled&&!r.focusable;return{tabindex:r.tabindex,disabled:s?"":void 0,readonly:r.disabled&&!s?"":void 0,"aria-disabled":r.disabled&&!s?"true":void 0,...r.data}},bind:(e,n)=>n.api.internal.join(n,e,a=>Yc(a,e))}),group:t({role:"group",props:{id:"id",disabled:"boolean"},state:(e,{props:n})=>({disabled:!!n.disabled||Gn(e),orientation:e.orientation}),attrs:(e,{props:n})=>({"data-disabled":n.disabled||Gn(e)?"":void 0,"data-orientation":e.orientation})}),separator:t({role:"separator",state:e=>({orientation:da(e.orientation)}),attrs:e=>({"aria-orientation":da(e.orientation),"data-orientation":da(e.orientation)})})})}),Ua=Jc,Qc=oe.createContext(null),eu=oe.createContext(!1),qo=hl(Ua,{button:"button",link:"a",input:"input",separator:"div"});function tu({orientation:t,loop:e,disabled:n,controller:a,debug:o,...r}){const s=fs(Ua,{orientation:t,loop:e,disabled:n,controller:a,debug:o});return ge.jsx(Qc.Provider,{value:s,children:No(s,"root",{},r)})}var nu=qo.Button;qo.Link;qo.Input;function ou({disabled:t,children:e,...n}){const a=o=>ge.jsx(eu.Provider,{value:o.disabled,children:typeof e=="function"?e(o):e});return No(Ua,"group",{id:oe.useId(),disabled:t},{...n,children:a})}var au=qo.Separator;const ru=["--glass-ride-x","--glass-ride-y","--glass-zoom","--glass-clip","--glass-soft"],ha={duration:.4,gap:.01,blur:10},su=`
${gs}
${[...ru,"--glass-list-lit"].map(t=>`@property ${t}{syntax:'*';inherits:false}`).join(`
`)}
[data-glass-popup]{isolation:isolate;overflow:visible!important;background:transparent}
[data-glass-popup][data-glass-off]{background:rgb(255 255 255 / .86);border:1px solid rgb(0 0 0 / .1);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}
:is(.dark,[data-theme=dark]) [data-glass-popup][data-glass-off]{background:rgb(23 23 23 / .86);border-color:rgb(255 255 255 / .14)}
[data-glass-popup]:not([data-glass-off]) :is([role=listbox],[role=menu],[data-glass-list]){opacity:var(--glass-out,0)}
[data-glass-popup]:not([data-glass-off]) :is([role=option],[role=menuitem],[data-glass-item]){--glass-in:clamp(0,calc((var(--glass-items,0) - var(--glass-i,0) * var(--glass-gap)) / var(--glass-fade)),1);opacity:calc(var(--glass-base,1) * var(--glass-in));translate:0 calc((1 - var(--glass-in)) * 6px)}
[data-glass-popup] :is([role=option],[role=menuitem],[data-glass-item])[data-disabled]{--glass-base:.4}
[data-glass-popup][data-glass-arriving] :is([role=listbox],[role=menu],[data-glass-list]){overflow:hidden}
[data-glass-popup][data-glass-off] :is([role=listbox],[role=menu],[data-glass-list]){transition:opacity .16s ease}
[data-glass-popup][data-glass-off]:is([data-starting-style],[data-ending-style]) :is([role=listbox],[role=menu],[data-glass-list]){opacity:0}
[data-glass-anchor]>:not(canvas){translate:0 var(--glass-sway-y,0px);scale:var(--glass-sway-sx,1) var(--glass-sway-sy,1);filter:var(--glass-lit,none)}
[data-glass-popup]:not([data-glass-off]) :is([role=listbox],[role=menu],[data-glass-list]){translate:var(--glass-ride-x,0px) var(--glass-ride-y,0px);scale:var(--glass-zoom,1);clip-path:var(--glass-clip,none);filter:var(--glass-list-lit,) var(--glass-soft,)}
[data-glass-anchor][data-glass-morphing]>:not(canvas){filter:var(--glass-lit,) blur(var(--glass-label-blur,0px)) opacity(var(--glass-label,1))}
[data-glass-hold]{position:absolute;width:0;height:0;opacity:1;pointer-events:none}
[data-glass-card-shadow]{position:absolute;inset:0;z-index:-2;border-radius:inherit;pointer-events:none;opacity:0;box-shadow:0 20px 48px oklch(0 0 0 / .105),0 3px 10px oklch(0 0 0 / .045)}
[data-glass-popup][data-glass-tone=dark]>[data-glass-card-shadow]{box-shadow:0 22px 55px oklch(0 0 0 / .34)}
[data-glass-popup][data-glass-off]>[data-glass-card-shadow]{opacity:1!important}
[data-glass-anchor][data-glass-label=in] :is([data-glass-char],svg){animation:glass-char var(--glass-letter-time,${ha.duration}s) var(--glass-letter-ease,ease-out) both;animation-delay:calc(var(--glass-at,0s) + var(--glass-c,0) * ${ha.gap}s)}
[data-glass-anchor][data-glass-morphing] :is([data-glass-char],svg){opacity:0}
@keyframes glass-char{from{opacity:0;filter:blur(${ha.blur}px) brightness(0)}to{opacity:1;filter:blur(0) brightness(1)}}
@keyframes glass-char-fade{from{opacity:0}}
@keyframes glass-hold{to{opacity:0}}
[data-glass-popup]:not([data-glass-off])[data-ending-style]>[data-glass-hold]{animation:glass-hold 60s linear forwards}
@media (prefers-reduced-motion:reduce){
[data-glass-anchor]:not([data-glass-label=in]) :is([data-glass-char],svg){opacity:1!important;animation:none!important}
[data-glass-anchor][data-glass-label=in] :is([data-glass-char],svg){animation:glass-char-fade .15s ease-out both!important}
[data-glass-popup]:not([data-glass-off])[data-ending-style]>[data-glass-hold]{animation:none}
}
`,iu=oe.createContext(null),lu={position:"absolute",zIndex:-1,maxWidth:"none",pointerEvents:"none",width:0,height:0};function cu({popup:t}){const e=oe.useRef(null);return oe.useEffect(()=>t.setTrigger(e.current),[t]),ge.jsxs(ge.Fragment,{children:[ge.jsx(_a,{}),ge.jsx("style",{href:"liquid-glass-popup",precedence:"default",children:su}),ge.jsx("canvas",{ref:e,"aria-hidden":!0,style:lu})]})}const Wa=oe.createContext({size:"md",vertical:!1}),Xo=oe.createContext(!1);function Ur({children:t,orientation:e,disabled:n,loop:a,...o}){return oe.useContext(Xo)?ge.jsx(ou,{disabled:n,...o,children:t}):ge.jsx(tu,{orientation:e,disabled:n,loop:a,...o,children:ge.jsx(Xo.Provider,{value:!0,children:t})})}const Wr={sm:{pad:"p-0.5",stacked:"rounded-[16px]"},md:{pad:"p-1",stacked:"rounded-[20px]"},lg:{pad:"p-1",stacked:"rounded-[24px]"}},uu={sm:"h-3.5",md:"h-4",lg:"h-5"},du={sm:"h-7 min-w-7 gap-1.5 px-3 text-[13px] [&_svg]:size-3.5",md:"h-8 min-w-8 gap-2 px-3.5 text-sm [&_svg]:size-4",lg:"h-10 min-w-10 gap-2 px-4.5 text-[15px] [&_svg]:size-[18px]"},fu={sm:12,md:14,lg:18},hu={sm:6,md:8,lg:8},mu=1200,pu={shadowOffset:.35,shadowSoftness:.35},gu="bg-white text-neutral-900",vu={clear:"border border-black/10 bg-white/60 text-neutral-900 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-white/10 dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900",tinted:""};function wu({children:t,orientation:e="horizontal",size:n="md",material:a="tinted",tint:o,disabled:r,loop:s,tempo:l,className:i="",...c}){const u=e==="vertical",f=oe.useContext(iu);if(oe.Children.toArray(t).some(b=>oe.isValidElement(b)&&b.type===wu))return ge.jsx(Ur,{orientation:e,disabled:r,loop:s,"data-glass-tempo":l,className:`inline-flex shrink-0 gap-2 ${u?"flex-col items-stretch":"items-center"} ${i}`,...c,children:t});const m=a==="tinted"&&!/(^|\s)!?bg-/.test(i)?gu:"",g=/(^|\s)!?rounded-/.test(i)?"":u?Wr[n].stacked:"rounded-full";return ge.jsxs(Ur,{orientation:e,disabled:r,loop:s,"data-glass-host":"","data-glass-tempo":l,"data-glass-fill":f&&a==="tinted"?"":void 0,className:`inline-flex shrink-0 ${u?"flex-col items-stretch":"items-center"} ${g} ${Wr[n].pad} font-semibold whitespace-nowrap select-none ${vu[a]} ${m} ${i}`,...c,children:[f?ge.jsx(cu,{popup:f}):ge.jsx(bs,{material:a,tint:o,optics:u?pu:void 0}),ge.jsx(Wa.Provider,{value:{size:n,vertical:u},children:t})]})}function Ru({children:t,asChild:e=!1,reveal:n,className:a="",type:o="button",...r}){const{size:s}=oe.useContext(Wa),l=oe.useContext(Xo),i=`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full ${du[s]} outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] disabled:pointer-events-none disabled:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40 [&_svg]:shrink-0`,[c,u]=oe.useState(!1),f=oe.useRef(0);oe.useEffect(()=>()=>clearTimeout(f.current),[]);const m=n!==void 0&&!e,g=(I,j,te=0)=>{clearTimeout(f.current);const re=()=>{u(j),Nl(I.closest('[role="toolbar"]')??I.closest("[data-glass-host]")??I)};te?f.current=window.setTimeout(re,te):re()},{onPointerEnter:b,onPointerLeave:v,onFocus:A,onBlur:L,style:y,...M}=r,x=m?{"aria-label":n,...M,style:{"--glass-gap":`${hu[s]}px`,...y,paddingInline:`calc(${fu[s]}px * max(var(--glass-open, 0), ${c?1:0}))`},onPointerEnter:I=>(b==null||b(I),g(I.currentTarget,!0)),onPointerLeave:I=>(v==null||v(I),g(I.currentTarget,!1,I.pointerType==="touch"?mu:0)),onFocus:I=>(A==null||A(I),I.currentTarget.matches(":focus-visible")&&g(I.currentTarget,!0)),onBlur:I=>(L==null||L(I),g(I.currentTarget,!1))}:r,w=m?`transition-[padding] ${Do}`:"",P=m?ge.jsx(_l,{word:n,shown:c,keep:!0,children:t}):ge.jsx(ws,{children:t});if(l)return ge.jsx(nu,{render:e?oe.Children.only(t):void 0,type:o,className:`${i} ${w} ${a}`,...x,children:e?void 0:P});if(e){const I=oe.Children.only(t);return oe.cloneElement(I,{...r,className:`${i} ${I.props.className??""} ${a}`})}return ge.jsx("button",{type:o,className:`${i} ${w} ${a}`,...x,children:P})}function Au({className:t=""}){const{size:e,vertical:n}=oe.useContext(Wa),a=oe.useContext(Xo),o=ge.jsx("span",{role:"separator","aria-orientation":n?"horizontal":"vertical",className:`shrink-0 bg-current opacity-20 ${n?"mx-2.5 my-0.5 h-px":`mx-0.5 ${uu[e]} w-px`} ${t}`});return a?ge.jsx(au,{render:o}):o}export{ku as G,yu as _,Eu as a,Tu as b,wu as c,Ru as d,Au as e,bs as f,Mu as g,Su as s};
