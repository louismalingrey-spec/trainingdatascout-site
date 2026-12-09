// Mobile menu: the "Menu" button opens a full-width list under the header.
// Closes on link tap, on Escape, on a tap outside, and when the screen widens.
(function () {
  var bar = document.querySelector(".bar");
  var btn = document.querySelector(".menu-btn");
  var nav = document.getElementById("nav");
  if (!bar || !btn || !nav) return;
  var label = btn.querySelector(".label");

  function set(open) {
    bar.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (label) label.textContent = open ? "Close" : "Menu";
  }
  btn.addEventListener("click", function () {
    var open = btn.getAttribute("aria-expanded") !== "true";
    set(open);
    if (open) { var first = nav.querySelector("a"); if (first) first.focus(); }
  });
  nav.addEventListener("click", function (e) { if (e.target.closest("a")) set(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && bar.classList.contains("open")) { set(false); btn.focus(); }
  });
  document.addEventListener("click", function (e) {
    if (bar.classList.contains("open") && !bar.contains(e.target)) set(false);
  });
  var mq = window.matchMedia("(min-width: 1000px)");
  var onmq = function () { if (mq.matches) set(false); };
  if (mq.addEventListener) mq.addEventListener("change", onmq); else if (mq.addListener) mq.addListener(onmq);
})();
