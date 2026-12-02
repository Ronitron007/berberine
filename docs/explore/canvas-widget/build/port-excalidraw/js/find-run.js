{ const FIND = ".sidebar-trigger, .default-sidebar-trigger";
// FIND: a CSS selector or text:<label>. Returns the center of the first visible match and a list of visible menu texts.
(() => {
  let el = null
  if (FIND.startsWith('text:')) {
    const want = FIND.slice(5).toLowerCase()
    el = [...document.querySelectorAll('button, a, label, [role=menuitem], .dropdown-menu-item, div')].find((e) => e.offsetParent !== null && e.textContent.trim().toLowerCase() === want) ?? null
  } else el = document.querySelector(FIND)
  const menu = [...document.querySelectorAll('.dropdown-menu-item, [role=menuitem], .context-menu-item, .layer-ui__library button, .sidebar button')].filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim()).filter(Boolean).slice(0, 40)
  if (el === null) return JSON.stringify({ found: false, menu })
  const r = el.getBoundingClientRect()
  return JSON.stringify({ found: true, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), tag: el.tagName, href: el.getAttribute('href'), menu })
})()

}
