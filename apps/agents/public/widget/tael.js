"use strict";(()=>{var b,he,$e,A,G,Y,fe,B,ve,ee,X,Fe,O=Symbol.for("pv"),K={},J=[],qe=/^m(i|n|o|s|text|space)$/,te=Array.isArray,ge=J.slice,z=Object.assign;function D(e){e&&e.parentNode&&e.remove()}function W(e,t,n,o,i){var r={type:e,props:t,key:n,ref:o,__k:null,__:null,__b:0,__e:null,__c:null,constructor:O,__v:i||++he,__i:-1,__u:0};return!i&&b.vnode&&b.vnode(r),r}function H(e){return e.children}function V(e,t){this.props=e,this.context=t,this.__g=0}function E(e,t){if(t==null)return e.__&&E(e.__,e.__i+1);for(var n;t<e.__k.length;t++)if((n=e.__k[t])&&n.__e)return n.__e;return typeof e.type!="function"||e.props.__P?null:E(e)}function me(e){if((e=e.__)&&e.__c&&!e.props.__P)return e.__e=null,e.__k.some(function(t){return t&&(e.__e=t.__e)}),me(e)}function _e(e){(8&e.__g||(e.__g|=8,A.push(e),Y++))&&G==b.debounceRendering||((G=b.debounceRendering)||queueMicrotask)(be)}function be(){var e,t,n,o,i,r,l,s,u;try{for(t=1;A.length;)A.length>t&&A.sort(fe),e=A.shift(),t=A.length,8&e.__g&&(o=void 0,i=void 0,r=(i=(n=e).__v).__e,l=[],s=[],(u=n.__P)&&((o=z({constructor:O},i)).__v=i.__v+1,b.vnode&&b.vnode(o),ne(u,o,i,n.__n,u.namespaceURI,32&i.__u?[r]:null,l,r||E(i),32&i.__u,s),o.__v=i.__v,o.__.__k[o.__i]=o,we(l,o,s),i.__=i.__e=null,o.__e!=r&&me(o)))}finally{(Y=A.length)&&(G||queueMicrotask)(be)}}function xe(e,t,n,o,i,r,l,s,u,g,c){var x,m,a,d,f,_,h=o.__k||J,v=t.length;for(u=Be(n,t,h,u,v),x=0;x<v;x++)(a=n.__k[x])!=null&&(m=~a.__i&&h[a.__i]||K,a.__i=x,_=ne(e,a,m,i,r,l,s,u,g,c),d=a.__e,(m.ref!=a.ref||8&m.__u)&&(m.ref&&oe(m.ref,null,a,m),a.ref&&c.push(a.ref,a.__c||d,a)),f=f||d,4&a.__u?(u=ye(a,u,e,!m.__v),m.__e&&(m.__e=null)):typeof a.type=="function"&&_!==void 0?u=_:d&&(u=d.nextSibling),a.__u&=-21);return n.__e=f,u}function Be(e,t,n,o,i){var r,l,s,u,g,c,x,m,a,d=n.length,f=d,_=0,h=0,v=e.__k=Array(i);for(r=0;r<i;r++)(l=t[r])!=null&&typeof l!="boolean"&&typeof l!="function"?(typeof l!="object"||l.constructor===String?l=v[r]=W(null,l):te(l)?l=v[r]=W(H,{children:l}):l.constructor===O&&l.__b?l=v[r]=W(l.type,l.props,l.key,l.ref,l.__v):v[r]=l,u=r+_,l.__=e,l.__b=e.__b+1,s=null,~(g=l.__i=We(l,n,u,f))&&(f--,(s=n[g])&&(s.__u|=2)),s&&s.__v?(l.__u|=16,g==u-1?_--:g==u+1?_++:g!=u&&(g>u?_--:_++,h=1)):(~g||(i>d?_--:i<d&&_++),typeof l.type!="function"&&(l.__u|=4))):v[r]=null;if(h){for(c=[],x=[],r=0;r<i;r++)if((l=v[r])&&16&l.__u){for(_=0,m=c.length;_<m;)c[a=_+m>>1]<l.__i?_=a+1:m=a;c[_]=l.__i,x[r]=_+1}for(_=c.length;r--;)x[r]&&(x[r]==_?_--:v[r].__u|=4)}if(f)for(r=0;r<d;r++)!(s=n[r])||2&s.__u||(s.__e==o&&(o=E(s)),re(s,s));return o}function ye(e,t,n,o){var i,r,l,s;if(typeof e.type=="function"){if(e.props.__P)return t;if(i=e.__k)for(r=0;r<i.length;r++)i[r]&&(i[r].__=e,t=ye(i[r],t,n,!1));return t}for(t&&!t.parentNode&&(t=E(e))&&!t.parentNode&&(t=null),l=e.__e,s=t;s&&s.nodeType==8;)s=s.nextSibling;for(l!=s&&(!o&&n.moveBefore&&l.parentNode?n.moveBefore(l,t):n.insertBefore(l,t||null)),t=l;(t=t&&t.nextSibling)&&t.nodeType==8&&!t.data.startsWith("$s"););return t}function We(e,t,n,o){var i,r=e.key,l=e.type,s=t[n],u=s&&!(2&s.__u);if(s===null&&r==null||u&&r==s.key&&l==s.type)return n;if(o>(u?1:0)){for(i=n-1;i>=0;i--)if((s=t[i])&&!(2&s.__u)&&r==s.key&&l==s.type)return i;for(i=n+1;i<t.length;i++)if((s=t[i])&&!(2&s.__u)&&r==s.key&&l==s.type)return i}return-1}function ue(e,t,n){n==null&&(n=""),t[0]=="-"?e.setProperty(t,n):e[t]=n}function q(e,t,n,o,i){var r,l;if(t=="style")if(typeof n=="string")e.style.cssText=n;else{if(typeof o=="string"&&(e.style.cssText=o=""),o)for(t in o)n&&t in n||ue(e.style,t);if(n)for(t in n)o&&n[t]==o[t]||ue(e.style,t,n[t])}else if(t[0]=="o"&&t[1]=="n")(e.__e||(e.__e={}))[t]=n,n&&o||(l=X[t]||(X[t]=Ve(t)),(e.__a||(e.__a={}))[t]=ee,r=t!=(t=t.replace(ve,"$1")),(t=t.slice(2))[0]<"a"&&(t=t.toLowerCase()),n?e.addEventListener(t,l,r):e.removeEventListener(t,l,r));else{if(i=="http://www.w3.org/2000/svg")t=t.replace(/xlink(H|:h)/,"h").replace(/sName$/,"s");else if(t!="width"&&t!="height"&&t!="href"&&t!="list"&&t!="form"&&t!="tabIndex"&&t!="download"&&t!="rowSpan"&&t!="colSpan"&&t!="role"&&t!="popover"&&t in e)try{return void(e[t]=n??"")}catch{}if(typeof n=="function")return;n==null||n===!1&&t[4]!="-"?e.removeAttribute(t):e.setAttribute(t,t=="popover"&&n==1?"":n)}}function Ve(e){return function(t){var n=this.__e;if(n){if(n=n[e],t[B]==null)t[B]=ee++;else if(t[B]<this.__a[e])return;return n(b.event?b.event(t):t)}}}function ne(e,t,n,o,i,r,l,s,u,g){var c,x,m,a,d,f,_,h,v,C,y,k,de,F,N,I,P,j,M=t.type;if(t.constructor!==O)return null;128&n.__u&&(u=32&n.__u,c=n.__c.__z)&&(t.__u|=u,x=r=[],c.nodeType==8?s=Q(c,r):r.push(c),s=r[0]||s),(c=b.__b)&&c(t);e:if(typeof M=="function"){m=l.length;try{if(h=t.props,v=(c=M.prototype)&&c.render,C=(c=M.contextType)&&o[c.__c],y=c?C?C.props.value:c.__:o,(a=n.__c)?(t.__c=a,2&a.__g&&(a.__g|=1)):(v?t.__c=a=new M(h,y):(t.__c=a=new V(h,y),a.constructor=M,a.render=Ke),C&&C.sub(a),a.state||(a.state={}),a.__n=o,a.__g|=8,a.__h=[],a.__k=[]),v&&(a.__s||(a.__s=a.state),M.getDerivedStateFromProps&&(a.__s==a.state&&(a.__s=z({},a.__s)),z(a.__s,M.getDerivedStateFromProps(h,a.__s)))),d=a.props,f=a.state,a.__v=t,n.__c){if(h!==d&&v&&!M.getDerivedStateFromProps&&a.componentWillReceiveProps&&a.componentWillReceiveProps(h,y),t.__v==n.__v&&!(8&a.__g)||!(4&a.__g)&&a.shouldComponentUpdate&&a.shouldComponentUpdate(h,a.__s,y)===!1){t.__v!=n.__v&&(a.props=h,a.state=a.__s,a.__g&=-9),t.__e=n.__e,t.__k=n.__k,t.__k.some(function(S){S&&(S.__=t)}),J.push.apply(a.__h,a.__k),a.__k=[],a.__h.length&&l.push(a),s=E(n);break e}a.componentWillUpdate&&a.componentWillUpdate(h,a.__s,y),v&&a.componentDidUpdate&&a.__h.push(function(){a.componentDidUpdate(d,f,_)})}else v&&!M.getDerivedStateFromProps&&a.componentWillMount&&a.componentWillMount(),v&&a.componentDidMount&&a.__h.push(a.componentDidMount);if(a.context=y,a.props=h,a.__P=e,a.__g&=-5,k=b.__r,de=0,v)a.state=a.__s,a.__g&=-9,k&&k(t),c=a.render(a.props,a.state,a.context),J.push.apply(a.__h,a.__k),a.__k=[];else do a.__g&=-9,k&&k(t),c=a.render(a.props,a.state,a.context),a.state=a.__s;while(8&a.__g&&++de<25);a.state=a.__s,a.getChildContext&&(o=z({},o,a.getChildContext())),v&&n.__c&&a.getSnapshotBeforeUpdate&&(_=a.getSnapshotBeforeUpdate(d,f)),F=c&&c.type===H&&c.key==null?c.props.children:c,h.__P&&(c=s,i=(e=h.__P).namespaceURI,u=r=null,n.props&&n.props.__P!=e&&(n.__k.some(function(S){S&&re(S,S)}),n.__k=null),s=n.__k?E(n,0):null),s=xe(e,te(F)?F:[F],t,n,o,i,r,l,s,u,g),h.__P&&(t.__e=null,s=c),t.__u&=-161,x&&x.some(D),a.__h.length&&l.push(a),1&a.__g&&(a.__g&=-4)}catch(S){if(l.length=m,t.__v=null,u||r)if(S.then){if(N=0,t.__u|=128|u,r){for(~(P=r.indexOf(s||void 0))||(P=r.length);(j=r[P-1])&&j.nodeType==8;)P--;for(;P<r.length;P++)if(j=r[P]){if(r[P]=null,j.nodeType==8){if(j.data.startsWith("$s"))N++||(I=j);else if(N&&j.data.startsWith("/$s")&&!--N)break}else if(!N)break}}if(!I){for(;s&&s.nodeType==8&&s.nextSibling;)s=s.nextSibling;I=s}(c=Q(I=t.__c.__z||(t.__c.__z=I)))?(t.__e=I,s=c):t.__e=s,s=s&&s.nextSibling}else r&&r.some(D);else t.__e=n.__e;t.__k||(t.__k=n.__k||[]),S.then||ke(t),b.__e(S,t,n)}}else s=t.__e=Ye(n.__e,t,n,o,i,r,l,u,g,e);return(c=b.diffed)&&c(t),s}function Q(e,t){if(e&&e.nodeType==8&&e.data.startsWith("$s"))for(var n=1;e=e.nextSibling;){if(e.nodeType==8){if(e.data.startsWith("$s"))n++;else if(e.data.startsWith("/$s")&&!--n)return e}t&&t.push(e)}}function ke(e){e&&(e.__c&&(e.__c.__g|=4),e.__k&&e.__k.some(ke))}function we(e,t,n){for(var o=0;o<n.length;)oe(n[o++],n[o++],n[o++]);b.__c&&b.__c(t,e),e.some(function(i){try{e=i.__h,i.__h=[],e.some(function(r){r.call(i)})}catch(r){b.__e(r,i.__v)}})}function Ye(e,t,n,o,i,r,l,s,u,g){var c,x,m,a,d,f,_,h,v,C=n.props||K,y=t.props,k=t.type;if(k=="svg"?i="http://www.w3.org/2000/svg":k=="math"?i="http://www.w3.org/1998/Math/MathML":i||(i="http://www.w3.org/1999/xhtml"),r){for(c=0;c<r.length;c++)if((d=r[c])&&(k?d.localName==k:d.nodeType==3)){e=d,r[c]=null;break}}if(!e){if(h=g.ownerDocument||document,!k)return h.createTextNode(y);e=h.createElementNS(i,k,y.is&&y),s&&(b.__m&&b.__m(t,r),s=!1),r=null}if(k){if(g=k=="template"?e.content:e,r=k=="textarea"&&y.defaultValue!=null?null:r&&ge.call(g.childNodes),!s&&r)for(C={},c=0;c<e.attributes.length;c++)C[(d=e.attributes[c]).name]=d.value;for(c in C)d=C[c],c=="dangerouslySetInnerHTML"?m=d:c=="children"||c in y||c=="value"&&"defaultValue"in y||c=="checked"&&"defaultChecked"in y||q(e,c,null,d,i);for(c in v=1&n.__u,y)d=y[c],c=="children"?a=d:c=="dangerouslySetInnerHTML"?x=d:c=="value"?f=d:c=="checked"?_=d:s&&typeof d!="function"||!(C[c]!==d||v&&d!=null)||q(e,c,d,C[c],i);x?(s||m&&(x.__html==m.__html||x.__html==e.innerHTML)||(e.innerHTML=x.__html),t.__k=[]):(m&&(e.textContent=""),(k=="foreignObject"||i=="http://www.w3.org/1998/Math/MathML"&&qe.test(k))&&(i="http://www.w3.org/1999/xhtml"),xe(g,te(a)?a:[a],t,n,o,i,r,l,r?r[0]:n.__k&&E(n,0),s,u),r&&r.some(D)),s&&k!="textarea"||(c="value",k=="progress"&&f==null?e.removeAttribute(c):f==null||f===e[c]&&(k!="progress"||f)||q(e,c,f,C[c],i),c="checked",_!=null&&_!=e[c]&&q(e,c,_,C[c],i))}else C===y||s&&e.data==y||(e.data=y);return e}function oe(e,t,n,o){try{typeof e=="function"?t?t.__x=e(t)||1:o&&(o=o.__c||o.__e)&&(t=o.__x)&&(o.__x=null,typeof t=="function"?t():e(null)):e.current=t}catch(i){b.__e(i,n)}}function re(e,t,n){var o,i,r,l;if(b.unmount&&b.unmount(e),!(o=e.ref)||o.current&&o.current!=e.__e||oe(o,null,t,e),o=e.__c){if(o.componentWillUnmount)try{o.componentWillUnmount()}catch(s){b.__e(s,t)}o.__P=o.__n=null}if(o=e.__k)for(l=0;l<o.length;l++)o[l]&&re(o[l],t,typeof e.type!="function"||n&&!e.props.__P);!n&&(o=e.__c)&&(o=o.__z)&&(i=Q(o,r=[]))&&(o==e.__e&&r.some(D),D(i),D(o)),(o=e.__e)&&(n||D(o),o.__e&&(o.__e=null)),e.__e=e.__c=e.__=null}function Ke(e,t,n){return this.constructor(e,n)}function Ce(e,t){var n,o,i,r;b.__&&b.__(e,t),t.nodeType==9&&(t=t.documentElement),o=(n=e&&32&e.__u)?null:t.__k,t.__k=W(H,{children:[e]}),i=[],r=[],ne(t,t.__k,o||K,K,t.namespaceURI,o?null:t.firstChild?ge.call(t.childNodes):null,i,o?o.__e:t.firstChild,n,r),we(i,t.__k,r),t.__k.props.children=null}b={__e:function(e,t,n,o){for(var i,r,l;t=t.__;)if((i=t.__c)&&!(1&i.__g)){i.__g|=4;try{if((l=(r=i.constructor)&&r.getDerivedStateFromError)&&i.setState(r.getDerivedStateFromError(e)),i.componentDidCatch&&(i.componentDidCatch(e,o||{}),l=1),l&&8&i.__g)return void(i.__g|=2)}catch(s){e=s}}throw Y=0,e}},he=0,$e=function(e){return e!=null&&e.constructor===O},V.prototype.setState=function(e,t){var n=this.__s;n&&n!=this.state||(n=this.__s=z({},this.state)),typeof e=="function"&&(e=e(z({},n),this.props)),e&&(z(n,e),this.__v&&(t&&this.__k.push(t),_e(this)))},V.prototype.forceUpdate=function(e){this.__v&&(this.__g|=4,e&&this.__h.push(e),_e(this))},V.prototype.render=H,A=[],Y=0,fe=function(e,t){return e.__v.__b-t.__v.__b},B=Symbol(),ve=/(PointerCapture)$|Capture$/i,ee=0,X={},Fe=0;var L,T,ae,Te,ie=Object.is,R=0,ze=[],se=[],w=b,Se=w.__b,Me=w.__r,Pe=w.diffed,Ae=w.__c,Ee=w.unmount,He=w.__;function ce(e,t){w.__h&&w.__h(T,e,R||t),R=0;var n=T.__H||(T.__H={__:[],__h:[]});return e>=n.__.length&&n.__.push({}),n.__[e]}function $(e){return R=1,Je(Ue,e)}function Je(e,t,n){var o=ce(L++,2);if(o.t=e,!o.__c&&(o.__=[n?n(t):Ue(void 0,t),function(r){var l=o.__N?o.__N[0]:o.__[0],s=o.t(l,r);ie(l,s)||(o.__N=[s,o.__[1]],o.__c.setState({}))}],o.__c=T,!T.__f)){T.__f=!0;var i=T.shouldComponentUpdate;T.shouldComponentUpdate=function(r,l,s){var u=this.__H;if(!u)return!0;var g=!1,c=this.props!=r;if(u.__.some(function(m){m.__N&&(g=!0,ie(m.__[0],m.__N[0])||(c=!0))}),i){var x=i.call(this,r,l,s);return g?x||c:x}return!g||c}}return o.__}function Ie(e,t){var n=ce(L++,3);!w.__s&&Oe(n.__H,t)&&(n.__P=!0,n.__=e,n.u=t,T.__H.__h.push(n))}function pe(e){return R=5,Ne(function(){return{current:e}},[])}function Ne(e,t){var n=ce(L++,7);return Oe(n.__H,t)&&(n.__=e(),n.__H=t),n.__}function Z(e,t){return R=8,Ne(function(){return e},t)}function Ze(){var e;do{for(;e=se.shift();)try{U(e)}catch(n){w.__e(n,{__:(e=e.__P)&&e.__v})}for(;e=ze.shift();){var t=e.__H;if(e.__P&&t)try{t.__h.some(U),t.__h.some(le),t.__h=[]}catch(n){t.__h=[],w.__e(n,e.__v)}}}while(se.length)}w.__b=function(e){T=null,Se&&Se(e)},w.__=function(e,t){e&&t.__k&&t.__k.__m&&(e.__m=t.__k.__m),He&&He(e,t)},w.__r=function(e){Me&&Me(e),L=0;var t=(T=e.__c).__H;t&&(ae==T?T.__h=[]:(t.__h.some(U),t.__h.some(le),L=0),t.__h=[],t.__.some(function(n){n.__N&&(n.__=n.__N),n.u=n.__N=void 0})),ae=T},w.diffed=function(e){Pe&&Pe(e);var t=e.__c;t&&t.__H&&(t.__H.__h.length&&De(ze.push(t)),t.__H.__.some(function(n){n.u&&(n.__H=n.u)})),ae=T=null},w.__c=function(e,t){t.some(function(n){try{n.__h.some(U),n.__h=n.__h.filter(function(o){return!o.__||le(o)})}catch(o){n.__h=[function(){throw o}]}}),Ae&&Ae(e,t)},w.unmount=function(e){Ee&&Ee(e);var t,n,o=e.__c;o&&o.__H&&(o.__H.__.some(function(i){try{if(i.__P&&i.__c){if(n===void 0){for(n=e.__;n&&(!n.__c||!n.__c.__P);)n=n.__;n=n&&n.__c}i.__P=n,De(se.push(i))}else U(i)}catch(r){t=r}}),o.__H=void 0,t&&w.__e(t,o.__v))};var je=typeof requestAnimationFrame=="function";function Ge(e){var t,n=function(){clearTimeout(o),je&&cancelAnimationFrame(t),setTimeout(e)},o=setTimeout(n,35);je&&(t=requestAnimationFrame(n))}function De(e){e!=1&&Te==w.requestAnimationFrame||((Te=w.requestAnimationFrame)||Ge)(Ze)}function U(e){var t=T,n=e.__c;typeof n=="function"&&(e.__c=void 0,n()),T=t}function le(e){var t=T;e.__c=e.__(),T=t}function Oe(e,t){return!e||e.length!=t.length||t.some(function(n,o){return!ie(n,e[o])})}function Ue(e,t){return typeof t=="function"?t(e):t}var Le=`
:host, * { box-sizing: border-box; }

:host {
  /* Stronger than the built-in curves, which are too weak to feel deliberate. */
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);

  --bg: #f7f7f8;
  --card: #ffffff;
  --ink: #1c1c1e;
  --ink-2: #6b6b70;
  --ink-3: #9b9ba1;
  --line: #ebebed;
  --bubble: #ececee;
  --send: #e7e7ea;
  --send-ink: #35353a;
  --accent: #5566d6;
  --shadow: 0 1px 2px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.08);

  /* The smile is punched out of the bubble in the launcher's own ground
     colour, so it reads as a hole rather than a drawn stroke. */
  --launcher-bg: #ffffff;
  --launcher-ink: #15151a;

  /* The app's radii, from app/globals.css. Matching them is what makes the
     widget read as the same product rather than a bolt-on. */
  --r-chip: 6px;
  --r-control: 8px;
  --r-card: 10px;
  --r-window: 14px;
}

/* \u2500\u2500 launcher \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

.launcher {
  position: fixed; right: 18px; bottom: 18px; z-index: 2147483000;
  display: grid; place-items: center;
  width: 48px; height: 48px; border-radius: 50%;
  border: none; cursor: pointer; padding: 0;
  background: var(--launcher-bg); color: var(--launcher-ink);
  box-shadow: 0 2px 6px rgba(0,0,0,.10), 0 10px 28px rgba(0,0,0,.16);
  transition: transform 160ms var(--ease-out);
}
.launcher .icon { width: 21px; height: 21px; display: block; }
/* Instant feedback on press \u2014 the interface confirming it heard you. */
.launcher:active { transform: scale(0.94); }
.launcher:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }

@media (hover: hover) and (pointer: fine) {
  .launcher:hover { transform: translateY(-1px); }
}

/* \u2500\u2500 panel \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

.panel {
  position: fixed; right: 18px; bottom: 76px; z-index: 2147483000;
  display: flex; flex-direction: column;
  width: 384px; height: min(620px, calc(100vh - 110px));
  background: var(--bg); color: var(--ink);
  border: 1px solid var(--line); border-radius: var(--r-window);
  box-shadow: 0 2px 8px rgba(0,0,0,.05), 0 20px 56px rgba(0,0,0,.14);
  /* 13px is the app's body size \u2014 see the text-[13px] density across
     components/primitives. 15px read as a different product. */
  font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
  overflow: hidden;

  /* Scales out of the launcher it came from, not the middle of itself.
     A panel that grows from its own centre reads as unanchored. */
  transform-origin: bottom right;
  animation: panel-in 220ms var(--ease-out);
}

@keyframes panel-in {
  from { opacity: 0; transform: scale(0.96) translateY(6px); }
  to   { opacity: 1; transform: scale(1) translateY(0); }
}

/* A fixed 396px column is unusable on a phone, and most support traffic
   is mobile. */
@media (max-width: 460px) {
  .panel {
    right: 8px; left: 8px; bottom: 8px;
    width: auto; height: calc(100vh - 92px); max-height: none;
  }
}

/* \u2500\u2500 header \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

.header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 11px 12px 11px 14px;
  border-bottom: 1px solid var(--line);
  flex-shrink: 0;
}
.title { font-size: 13px; font-weight: 600; letter-spacing: -.005em; }

.reset {
  display: grid; place-items: center;
  width: 26px; height: 26px; border-radius: var(--r-control);
  border: none; cursor: pointer; background: transparent; color: var(--ink-2);
  transition: background-color 140ms ease, transform 140ms var(--ease-out);
}
.reset:active { transform: scale(0.92); }
.reset:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.reset svg { width: 14px; height: 14px; display: block; }

@media (hover: hover) and (pointer: fine) {
  .reset:hover { background: #ececee; color: var(--ink); }
}

/* \u2500\u2500 thread \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

.thread {
  flex: 1; overflow-y: auto; padding: 14px;
  display: flex; flex-direction: column; gap: 10px;
}

/* Centred in the empty panel, not stranded at the top. */
.empty {
  margin: auto; padding: 0 20px;
  display: flex; flex-direction: column; align-items: center; gap: 14px;
}
.empty p {
  margin: 0; text-align: center; text-wrap: balance;
  color: var(--ink-2); font-size: 13px; line-height: 1.5;
}

/* Starter prompts.
   
   An empty chat asks the visitor to invent a question, which is the hardest
   moment in the whole interaction. Offering a few real ones turns a blank
   box into a first click \u2014 and they are drawn from the indexed content, so
   they can't suggest something the agent cannot answer. */
.starters { display: flex; flex-direction: column; gap: 6px; width: 100%; }
.starter {
  width: 100%; text-align: left; cursor: pointer;
  padding: 8px 11px; border-radius: var(--r-card);
  border: 1px solid var(--line); background: var(--card);
  font: inherit; font-size: 12.5px; color: var(--ink);
  transition: transform 140ms var(--ease-out), border-color 140ms ease;
}
.starter:active { transform: scale(0.98); }
.starter:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
@media (hover: hover) and (pointer: fine) {
  .starter:hover { border-color: var(--ink-3); }
}

.msg { display: flex; flex-direction: column; gap: 5px; max-width: 84%; }
.msg.user { align-self: flex-end; align-items: flex-end; }
.msg.assistant { align-self: flex-start; }

/* Enters from 4px away, not from nothing. */
.msg {
  animation: msg-in 200ms var(--ease-out) both;
}
@keyframes msg-in {
  from { opacity: 0; transform: translateY(4px); }
  to   { opacity: 1; transform: translateY(0); }
}

.bubble {
  padding: 8px 11px; border-radius: var(--r-card);
  white-space: pre-wrap; word-break: break-word;
  font-size: 13px; line-height: 1.5;
}
.msg.user .bubble { background: var(--ink); color: #fff; border-bottom-right-radius: var(--r-chip); }
.msg.assistant .bubble { background: var(--bubble); border-bottom-left-radius: var(--r-chip); }

/* Chips that wrap, not a stack of full-width links.
   
   Three citations as blue block links took more vertical space than the
   answer itself and pushed it off screen. A citation is a reference, not a
   result \u2014 it should sit quietly under the answer and be there when wanted. */
.cites {
  list-style: none; margin: 0; padding: 0;
  display: flex; flex-wrap: wrap; gap: 4px;
}
.cites a {
  display: inline-flex; align-items: center; gap: 4px;
  max-width: 168px;
  padding: 3px 7px; border-radius: var(--r-chip);
  background: var(--bubble); color: var(--ink-2);
  font-size: 11px; line-height: 1.35; text-decoration: none;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  transition: color 140ms ease, background-color 140ms ease;
}
.cites a svg { width: 10px; height: 10px; flex-shrink: 0; opacity: .7; }
@media (hover: hover) and (pointer: fine) {
  .cites a:hover { color: var(--ink); background: var(--send); }
}

/* The repo's loader, ported from components/primitives/LoadingState.tsx and
   the pixel-on keyframes in app/globals.css.
   
   A 3x3 grid where cells light in a chevron wavefront moving right. The 650ms
   cycle is shorter than the sweep, so two fronts are always in flight \u2014 it
   reads as work in progress rather than a timer counting down.
   
   Re-implemented rather than imported: the widget is a standalone Preact
   bundle and cannot pull in a React component from the app. The delays and
   timing are copied exactly so the two stay visually identical. */
.loader {
  display: grid; grid-template-columns: repeat(3, 3px); gap: 1.5px;
  padding: 9px 11px; width: fit-content;
}
.loader span {
  width: 3px; height: 3px; border-radius: 1px;
  background: var(--ink); opacity: .15;
  animation: pixel-on 650ms ease-in-out infinite;
}
/* Chevron wavefront: (column + |row - 1|) * 90ms */
.loader span:nth-child(1) { animation-delay:  90ms; }
.loader span:nth-child(2) { animation-delay: 180ms; }
.loader span:nth-child(3) { animation-delay: 270ms; }
.loader span:nth-child(4) { animation-delay:   0ms; }
.loader span:nth-child(5) { animation-delay:  90ms; }
.loader span:nth-child(6) { animation-delay: 180ms; }
.loader span:nth-child(7) { animation-delay:  90ms; }
.loader span:nth-child(8) { animation-delay: 180ms; }
.loader span:nth-child(9) { animation-delay: 270ms; }

@keyframes pixel-on {
  0%, 100% { opacity: .15; }
  18%, 42% { opacity: 1; }
  62%      { opacity: .15; }
}

/* \u2500\u2500 approval \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

/* The confirmation boundary, in the thread.

   A card rather than a bubble, because this is not the assistant talking \u2014 it
   is a control the visitor has to operate. It borrows the composer's grammar
   (white card, hairline, --r-card) so it reads as something you act on, and
   deliberately does NOT get the bubble's tail. */
.approve {
  margin-top: 6px;
  background: var(--card); border: 1px solid var(--line);
  border-radius: var(--r-card); overflow: hidden;
}

.approve-head { padding: 9px 11px 10px; }

/* The action name is the one thing that must be unambiguous \u2014 it is what the
   visitor is being asked to authorise, so it is set as code, not prose. */
.approve-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px; color: var(--ink); word-break: break-all;
}

.approve-args {
  display: flex; flex-direction: column; gap: 2px;
  margin-top: 7px; font-size: 12px; line-height: 1.45;
}
.approve-args > div { display: flex; gap: 6px; }
.approve-args dt { color: var(--ink-3); flex-shrink: 0; }
.approve-args dd {
  margin: 0; color: var(--ink-2); word-break: break-word;
  font-variant-numeric: tabular-nums;
}

.approve-why { margin-top: 8px; font-size: 12px; color: var(--ink-3); line-height: 1.45; }

.approve-foot {
  display: flex; gap: 6px; justify-content: flex-end;
  padding: 8px 8px 8px 11px; border-top: 1px solid var(--line);
}

.approve-btn {
  padding: 6px 11px; border-radius: var(--r-control);
  border: none; cursor: pointer; font: inherit; font-size: 12.5px; font-weight: 500;
  /* transform and background only \u2014 both composite, neither reflows the thread
     while the panel is scrolling. */
  transition: transform 140ms var(--ease-out), background-color 140ms ease, opacity 140ms ease;
}
.approve-btn:active { transform: scale(0.98); }
.approve-btn:disabled { opacity: .5; cursor: default; }
.approve-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }

.approve-btn.no { background: var(--send); color: var(--send-ink); }
/* Dark for the committing action \u2014 the same weight the composer gives send. */
.approve-btn.yes { background: var(--ink); color: var(--card); }

@media (hover: hover) and (pointer: fine) {
  .approve-btn.no:hover { background: var(--bubble); }
  .approve-btn.yes:not(:disabled):hover { background: #000; }
}

/* Settled: the card stays in the thread as a record of what was decided.
   Removing it would erase the only place the visitor can see what they
   authorised. */
.approve.settled { background: transparent; }
.approve.settled .approve-head { padding-bottom: 9px; }
.approve-settled-row {
  display: flex; align-items: center; gap: 6px;
  padding: 8px 11px; border-top: 1px solid var(--line);
  font-size: 12px; color: var(--ink-2);
  animation: settle-in 160ms ease both;
}
.approve-settled-row svg { width: 12px; height: 12px; flex-shrink: 0; }

@keyframes settle-in { from { opacity: 0 } to { opacity: 1 } }

/* \u2500\u2500 composer \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

/* A white card floating on the grey panel \u2014 the input is the object you
   reach for, so it sits above the surface rather than inside it. */
/* A card with the input above and an action row below.
   
   The left slot carries attribution rather than sitting empty \u2014 a widget on
   someone else's site needs a mark, and giving the row something real to hold
   is what stops the send button floating alone in dead space. */
.composer {
  flex-shrink: 0; margin: 0 10px 10px;
  background: var(--card); border-radius: 16px;
  box-shadow: var(--shadow);
  transition: box-shadow 160ms ease;
}
.composer:focus-within { box-shadow: 0 1px 2px rgba(0,0,0,.05), 0 6px 18px rgba(0,0,0,.10); }

.composer textarea {
  display: block; width: 100%; resize: none;
  padding: 12px 14px 4px; border: none; background: transparent;
  font: inherit; font-size: 13px; line-height: 1.5; color: var(--ink);
  height: 38px; min-height: 38px; max-height: 108px;
}
.composer textarea:focus { outline: none; }
.composer textarea::placeholder { color: var(--ink-3); }

.actions {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px; padding: 2px 8px 8px 12px;
}

.brand {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 11px; color: var(--ink-3); user-select: none;
}
.brand svg { width: 11px; height: 11px; display: block; opacity: .75; }

.send {
  display: grid; place-items: center; flex-shrink: 0;
  width: 28px; height: 28px; border-radius: var(--r-control);
  border: none; cursor: pointer;
  background: var(--send); color: var(--send-ink);
  transition: transform 150ms var(--ease-out), opacity 150ms ease, background-color 150ms ease;
}
.send:active { transform: scale(0.93); }
.send:disabled { opacity: .4; cursor: default; }
.send:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.send svg { width: 14px; height: 14px; display: block; }

/* Ready to send reads as ready: the control darkens once there is input. */
.send:not(:disabled) { background: var(--ink); color: #fff; }

@media (hover: hover) and (pointer: fine) {
  .send:not(:disabled):hover { background: #000; }
}

/* \u2500\u2500 dark \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
/* The widget sits on someone else's site. A glaring white panel on a dark
   page reads as broken, so it follows the visitor's own preference. */

@media (prefers-color-scheme: dark) {
  :host {
    --bg: #161619;
    --card: #202024;
    --ink: #ededf0;
    --ink-2: #a0a0a8;
    --ink-3: #6f6f78;
    --line: #2a2a2f;
    --bubble: #2a2a2f;
    --send: #32323a;
    --send-ink: #ededf0;
    --accent: #96a4ff;
    --shadow: 0 1px 2px rgba(0,0,0,.4), 0 8px 24px rgba(0,0,0,.45);
  }
  .panel { box-shadow: 0 2px 8px rgba(0,0,0,.4), 0 20px 56px rgba(0,0,0,.5); }
  /* The launcher stays white in both themes. It sits on the host page, not
     on ours, so it needs to read as a consistent mark rather than invert
     with a surface it isn't part of. */
  .msg.user .bubble { background: #ededf0; color: #161619; }
  .send:not(:disabled) { background: #ededf0; color: #161619; }
  /* --ink is the page's text colour, which inverts; the approve button needs
     the light-on-dark pairing to invert with it rather than going white-on-white. */
  .approve-btn.yes { background: #ededf0; color: #161619; }
  @media (hover: hover) and (pointer: fine) {
    .approve-btn.yes:not(:disabled):hover { background: #fff; }
  }
  .reset:hover { background: #2a2a2f; }
  @media (hover: hover) and (pointer: fine) {
    .send:not(:disabled):hover { background: #fff; }
  }
}

/* Fewer and gentler, not none: opacity still aids comprehension, movement
   is what causes motion sickness. */
@media (prefers-reduced-motion: reduce) {
  .panel, .msg { animation: none; }
  .launcher, .send, .reset { transition: none; }
  /* The settle row keeps its fade \u2014 opacity aids comprehension and causes no
     motion. Only the button's movement goes. */
  .approve-btn { transition: background-color 140ms ease, opacity 140ms ease; }
  /* Freeze the grid dim rather than stopping mid-flash \u2014 matches
     LoadingState's reduced-motion behaviour. */
  .loader span { animation: none; opacity: .28; }
}
`;var Xe=Symbol.for("pv"),Qe=0;function p(e,t,n,o,i,r){t||(t={});var l,s,u=t;if("ref"in u&&typeof e!="function")for(s in u={},t)s=="ref"?l=t[s]:u[s]=t[s];var g={type:e,props:u,key:n,ref:l,__k:null,__:null,__b:0,__e:null,__c:null,constructor:Xe,__v:--Qe,__i:-1,__u:0};return(i||r)&&(g.__source=i,g.__self=r),b.vnode&&b.vnode(g),g}function et(e){if(!e)return null;let t=e.split(">").map(n=>n.trim()).filter(Boolean);return t[t.length-1]??null}function tt(e){return e==null?"\u2014":typeof e=="object"?JSON.stringify(e):String(e)}function nt({config:e}){let[t,n]=$(!1),[o,i]=$([]),[r,l]=$(""),[s,u]=$(!1),g=pe(null),c=pe(null);Ie(()=>{c.current?.scrollTo({top:c.current.scrollHeight,behavior:"smooth"})},[o,s]);let x=Z(async d=>{let f=(d??r).trim();if(!(!f||s)){l(""),i(_=>[..._,{role:"user",text:f}]),u(!0);try{let _=await fetch(e.endpoint,{method:"POST",headers:{"Content-Type":"application/json","X-Tael-Key":e.key},body:JSON.stringify({question:f,conversationId:g.current??void 0,userToken:e.userToken??void 0})}),h=await _.json();if(!_.ok)throw new Error(h.error??"Request failed");g.current=h.conversationId,i(v=>[...v,{role:"assistant",text:h.answer,citations:h.citations,status:h.status,pending:h.pending}])}catch{i(_=>[..._,{role:"assistant",text:"Sorry \u2014 something went wrong. Please try again.",status:"escalated"}])}finally{u(!1)}}},[r,s,e]),m=Z(async(d,f,_)=>{if(!s){i(h=>h.map((v,C)=>C===d?{...v,settled:_?"approved":"declined"}:v)),u(!0);try{let h=await fetch(e.approveEndpoint,{method:"POST",headers:{"Content-Type":"application/json","X-Tael-Key":e.key},body:JSON.stringify({conversationId:g.current,callId:f,approved:_,userToken:e.userToken??void 0})}),v=await h.json();if(!h.ok)throw new Error(v.error??"Request failed");i(C=>[...C,{role:"assistant",text:v.answer,citations:v.citations,status:v.status}])}catch{i(h=>[...h,{role:"assistant",text:"Sorry \u2014 something went wrong. Please try again.",status:"escalated"}])}finally{u(!1)}}},[s,e]),a=Z(()=>{g.current=null,i([]),l("")},[]);return p(H,{children:[p("button",{class:"launcher","aria-label":t?"Close support chat":"Open support chat","aria-expanded":t,onClick:()=>n(d=>!d),children:t?p("svg",{class:"icon",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"2.2","stroke-linecap":"round","aria-hidden":"true",children:p("path",{d:"M18 6 6 18M6 6l12 12"})}):p("svg",{class:"icon",viewBox:"0 0 24 24",fill:"currentColor","aria-hidden":"true",children:[p("path",{d:"M5.4 3h13.2A2.4 2.4 0 0 1 21 5.4v8.7a2.4 2.4 0 0 1-2.4 2.4H10l-3.9 3.6a.9.9 0 0 1-1.5-.66V16.5H5.4A2.4 2.4 0 0 1 3 14.1V5.4A2.4 2.4 0 0 1 5.4 3Z"}),p("path",{d:"M8.8 9.6a.95.95 0 0 1 1.46-.3 2.8 2.8 0 0 0 3.48 0 .95.95 0 1 1 1.18 1.49 4.7 4.7 0 0 1-5.84 0 .95.95 0 0 1-.28-1.19Z",fill:"var(--launcher-bg)"})]})}),t&&p("div",{class:"panel",role:"dialog","aria-label":e.title,children:[p("header",{class:"header",children:[p("span",{class:"title",children:e.title}),p("button",{class:"reset",type:"button","aria-label":"Start a new conversation",onClick:a,children:p("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"2","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",children:[p("path",{d:"M21 12a9 9 0 1 1-3.5-7.1"}),p("path",{d:"M21 3v6h-6"})]})})]}),p("div",{class:"thread",ref:c,children:[o.length===0&&p("div",{class:"empty",children:[p("p",{children:e.greeting}),e.starters.length>0&&p("div",{class:"starters",children:e.starters.map((d,f)=>p("button",{class:"starter",type:"button",onClick:()=>{x(d)},children:d},f))})]}),o.map((d,f)=>p("div",{class:`msg ${d.role}`,children:[p("div",{class:"bubble",children:d.text}),d.pending?.map(_=>p("div",{class:`approve${d.settled?" settled":""}`,children:[p("div",{class:"approve-head",children:[p("div",{class:"approve-name",children:_.name}),Object.keys(_.input).length>0&&p("dl",{class:"approve-args",children:Object.entries(_.input).map(([h,v])=>p("div",{children:[p("dt",{children:h}),p("dd",{children:tt(v)})]},h))}),_.reason&&p("div",{class:"approve-why",children:_.reason})]}),d.settled?p("div",{class:"approve-settled-row",children:[p("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"2.4","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",children:d.settled==="approved"?p("path",{d:"M20 6 9 17l-5-5"}):p("path",{d:"M18 6 6 18M6 6l12 12"})}),d.settled==="approved"?"You approved this":"You declined this"]}):p("div",{class:"approve-foot",children:[p("button",{type:"button",class:"approve-btn no",disabled:s,onClick:()=>{m(f,_.callId,!1)},children:"Decline"}),p("button",{type:"button",class:"approve-btn yes",disabled:s,onClick:()=>{m(f,_.callId,!0)},children:"Approve"})]})]},_.callId)),d.citations&&d.citations.length>0&&p("ul",{class:"cites",children:d.citations.map((_,h)=>p("li",{children:p("a",{href:_.url,target:"_blank",rel:"noopener noreferrer",title:_.heading??_.url,children:[p("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"2","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",children:[p("path",{d:"M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"}),p("path",{d:"M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"})]}),et(_.heading)??"Source"]})},h))})]},f)),s&&p("div",{class:"msg assistant",children:p("div",{class:"bubble loader",role:"status","aria-label":"Thinking",children:[p("span",{}),p("span",{}),p("span",{}),p("span",{}),p("span",{}),p("span",{}),p("span",{}),p("span",{}),p("span",{})]})})]}),p("form",{class:"composer",onSubmit:d=>{d.preventDefault(),x()},children:[p("textarea",{value:r,rows:1,placeholder:"Reply","aria-label":"Your question",onInput:d=>{let f=d.target;l(f.value),f.style.height="38px",f.style.height=`${Math.min(f.scrollHeight,108)}px`},onKeyDown:d=>{d.key==="Enter"&&!d.shiftKey&&(d.preventDefault(),x())}}),p("div",{class:"actions",children:[p("span",{class:"brand",children:[p("svg",{viewBox:"0 0 24 24",fill:"currentColor","aria-hidden":"true",children:p("path",{d:"M5.4 3h13.2A2.4 2.4 0 0 1 21 5.4v8.7a2.4 2.4 0 0 1-2.4 2.4H10l-3.9 3.6a.9.9 0 0 1-1.5-.66V16.5H5.4A2.4 2.4 0 0 1 3 14.1V5.4A2.4 2.4 0 0 1 5.4 3Z"})}),"Tael"]}),p("button",{class:"send",type:"submit",disabled:s||!r.trim(),"aria-label":"Send",children:p("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"2.2","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",children:[p("path",{d:"M12 19V5"}),p("path",{d:"m5 12 7-7 7 7"})]})})]})]})]})]})}function Re(){let e=document.currentScript??document.querySelector("script[data-tael-key]"),t=e?.dataset.taelKey;if(!t){console.error("[tael] missing data-tael-key on the script tag");return}let n=e?.dataset.taelEndpoint??new URL("/api/widget/ask",e?.src??location.href).toString(),o=n.replace(/\/ask(\?|$)/,"/approve$1"),i=e?.dataset.taelUserToken??null,r=document.createElement("div");r.setAttribute("data-tael-widget",""),document.body.appendChild(r);let l=r.attachShadow({mode:"closed"}),s=document.createElement("style");s.textContent=Le,l.appendChild(s);let u=document.createElement("div");l.appendChild(u),Ce(p(nt,{config:{key:t,endpoint:n,approveEndpoint:o,userToken:i,title:e?.dataset.taelTitle??"Chat",greeting:e?.dataset.taelGreeting??"Ask a question and I'll answer from our docs.",starters:(e?.dataset.taelStarters??"").split("|").map(g=>g.trim()).filter(Boolean)}}),u)}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",Re):Re();})();
