/* tight-layout.js (v1) - places the page content a fixed gap away from the left sidebar */
(function () {
  var GAP = 24;           /* space between sidebar and content, in px (change to taste) */
  var MIN_WIDTH = 900;    /* below this width the nav is a bottom bar, so do nothing */
  var FALLBACK_NAV = 178; /* sidebar width if it can't be measured */

  function navRight() {
    var nav = document.querySelector('kognitpod-bottom-nav');
    if (nav) {
      var r = nav.getBoundingClientRect();
      if (r.width > 100 && r.width < 400 && r.left <= 2) return r.right;
    }
    return FALLBACK_NAV;
  }

  function fit() {
    var mains = document.querySelectorAll('.app-main');
    for (var i = 0; i < mains.length; i++) {
      var m = mains[i];
      if (window.innerWidth < MIN_WIDTH) { m.style.removeProperty('margin-left'); continue; }
      m.style.setProperty('margin-left', '0px', 'important');
      var left0 = m.getBoundingClientRect().left;
      m.style.setProperty('margin-left', (navRight() + GAP - left0) + 'px', 'important');
    }
  }

  fit();
  window.addEventListener('load', fit);
  window.addEventListener('resize', fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
})();