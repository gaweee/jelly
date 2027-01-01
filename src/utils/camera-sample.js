// Original camera placeholders. All geometry and lighting are local to the image.
const backdrop = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
<defs>
  <linearGradient id="sky" x2="0" y2="1">
    <stop stop-color="#46557f"/><stop offset=".42" stop-color="#c195a1"/>
    <stop offset=".68" stop-color="#ffca99"/><stop offset="1" stop-color="#ff9970"/>
  </linearGradient>
  <linearGradient id="stone" x2="0" y2="1">
    <stop stop-color="#9b8982"/><stop offset=".48" stop-color="#685f68"/><stop offset="1" stop-color="#373949"/>
  </linearGradient>
  <linearGradient id="window" x2="0" y2="1">
    <stop stop-color="#ffb475"/><stop offset=".32" stop-color="#ffdf9d"/><stop offset="1" stop-color="#ad644d"/>
  </linearGradient>
  <radialGradient id="glow">
    <stop stop-color="#fff5bb" stop-opacity=".9"/><stop offset=".28" stop-color="#ffa752" stop-opacity=".45"/>
    <stop offset="1" stop-color="#ff9742" stop-opacity="0"/>
  </radialGradient>
  <pattern id="wood" width="12" height="12" patternUnits="userSpaceOnUse">
    <path fill="#332c35" d="M0 0h12v12H0z"/><path fill="#895744" d="M0 0h9v12H0z"/>
    <path fill="#bc8061" d="M0 0h2v12H0z"/>
  </pattern>
  <g id="tree">
    <path fill="#182534" d="M-10 0l6-112-50-64 51 45 9-116 5 133 56-53-55 71L12 0Z"/>
    <path fill="#293f48" d="M-96-164q-44-42 9-71-6-47 51-47 36-50 82-6 60-6 56 57 43 63-31 76-35 18-64-7-41 36-103-2Z"/>
    <path fill="#172f39" d="M-111-190q49 17 69-28 56 23 78-24 35 38 75 19 17 55-40 68-35 18-64-7-80 46-118-28Z"/>
    <path fill="#46605a" d="M-86-237q-6-44 50-45 32-48 82-6-47-11-60 24-40-6-72 27Z"/>
  </g>
  <g id="plant" fill="#274842">
    <path d="M0 0Q-56-3-80-48q56 7 70 34-38-45-28-77Q-6-72 0-25q8-55 45-77-8 54-32 83 28-32 74-32Q60-11 0 0Z"/>
    <path fill="#142c31" d="M0 0Q-35-32-72-29q26 34 72 29 60 6 72-21-34-1-58 10 16-22 14-53Q6-38 0 0Z"/>
  </g>
  <g id="lamp">
    <ellipse rx="91" ry="23" fill="url(#glow)" opacity=".7"/>
    <rect x="-7" y="-52" width="14" height="53" rx="2" fill="#121e28"/>
    <circle cy="-40" r="53" fill="url(#glow)"/>
    <rect x="-5" y="-46" width="10" height="13" rx="1" fill="#fff6bb"/>
  </g>
</defs>
<path fill="url(#sky)" d="M0 0h960v330H0z"/>
<circle cx="562" cy="161" r="104" fill="url(#glow)"/>
<circle cx="562" cy="161" r="25" fill="#ffe9b7"/>
<path fill="#ffd4bf" opacity=".52" d="M278 124l157-9 65 8zm219 57 151-13 82 10zM132 159l73-8 124 9z"/>
<path fill="#696176" d="M0 213l105-43 121 38 84-24 59 19 111-34 151 42 145-68 184 51v140H0z"/>
<path fill="#394154" d="M0 212l167 29 119-37 85 25 66-30 96 26 143-33 88 30 196-41v162H0z"/>
<path fill="#1a3238" d="M0 258h960v282H0z"/>`;

const gate = `
<use href="#tree" transform="translate(309 272) scale(.56)"/>
<use href="#tree" transform="translate(709 277) scale(.85)"/>
<path fill="#5a5359" d="M0 186l368 50v85L0 390zm960 0-368 50v85l368 69z"/>
<path fill="#242a38" d="M0 180l368 50v9L0 198zm960 0-368 50v9l368-41z"/>
<path fill="url(#wood)" stroke="#212432" stroke-width="8" d="M363 220h234v94H363z"/>
<path stroke="#282433" stroke-width="7" d="M480 220v94"/>
<path fill="#cfa17a" d="M463 260h4v26h-4zm30 0h4v26h-4z"/>
<path fill="#47404a" d="M327 201h36v121h-36zm270 0h36v121h-36z"/>
<path fill="#151e2d" d="M321 197h47v9h-47zm270 0h47v9h-47z"/>
<path fill="url(#stone)" d="M357 318h246l242 222H115z"/>
<path stroke="#292a39" stroke-width="3" opacity=".8" d="M334 340h292m-330 35h368m-422 49h476m-558 75h640M480 318v222"/>
<use href="#lamp" transform="translate(345 262) scale(.7)"/>
<use href="#lamp" transform="translate(615 262) scale(.7)"/>
<use href="#tree" transform="translate(165 409) scale(1.27)"/>
<use href="#tree" transform="translate(810 397) scale(1.32)"/>
<use href="#plant" transform="translate(267 357) scale(.77)"/>
<use href="#plant" transform="translate(697 357) scale(.72)"/>
<use href="#lamp" transform="translate(310 352) scale(.6)"/>
<use href="#lamp" transform="translate(650 352) scale(.6)"/>
<use href="#lamp" transform="translate(207 445)"/>
<use href="#lamp" transform="translate(753 445)"/>
<path fill="#171b28" d="M0 0h960v114L667 32H293L0 114zM0 88h72v452H0zm960 0h-72v540h72z"/>`;

const garden = `
<use href="#tree" transform="translate(432 282) scale(.65)"/>
<use href="#tree" transform="translate(254 323) scale(.99)"/>
<path fill="url(#wood)" d="M507 213l358-66v170l-358-22z"/>
<path fill="#121f2f" d="M453 203l478-104v54l-478 70z"/>
<path fill="url(#window)" d="M541 224l247-35v110l-247-12z"/>
<path stroke="#342e37" stroke-width="9" d="M599 212v83m83-94v98m83-111v114"/>
<path fill="#76615a" d="M476 292l444 26v23l-510-39z"/>
<path fill="#151f2b" d="M410 302l510 39v22l-510-51z"/>
<path fill="#31646a" d="M400 316l560 59v165H64z"/>
<path fill="#e6a36d" opacity=".65" d="M525 339l242 27-109 8-147-22zm-40 22 200 22-189-8zm57 42 115 10-148 1z"/>
<path fill="url(#stone)" d="M407 314l127 12-192 214H0zm163 226 390-181v181z"/>
<path stroke="#273344" stroke-width="6" d="M317 360l178 18m-292 47 237 29m-343 32 293 33M816 423l144 19m-294 51 294 44"/>
<use href="#plant" transform="translate(386 312) scale(.6)"/>
<use href="#lamp" transform="translate(388 325) scale(.7)"/>
<use href="#lamp" transform="translate(226 427)"/>
<use href="#lamp" transform="translate(788 459) scale(1.25)"/>
<use href="#tree" transform="translate(886 394) scale(1.47)"/>
<path fill="#171b28" d="M0 0h960v34H240L0 100zM8 67h96v473H8z"/>`;

const foreground = `
<use href="#plant" transform="translate(88 550) scale(2.3)"/>
<use href="#plant" transform="translate(927 568) scale(2.8)"/>
<path fill="#0d1825" d="M0 527h960v13H0z"/>
</svg>`;

const samples = [];
export function cameraSample(index = 0) {
  const angle = index === 1 ? 1 : 0;
  const scene = angle ? garden : gate;
  return samples[angle] ??= "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent((backdrop + scene + foreground).replace(/>\s+</g, "><"));
}
