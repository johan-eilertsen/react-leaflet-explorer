export function navbar({ page, revision = '', mark, name, role, label, lang, home = '/' }) {
  const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(page) || ![mark, name, role, label, lang].every(value => typeof value === 'string' && value.trim())) {
    throw new TypeError('Invalid navigation identity')
  }
  if (home !== '/' && (new URL(home).protocol !== 'https:' || new URL(home).origin + '/' !== home)) {
    throw new TypeError('Expected an HTTPS home origin')
  }
  const brand = `<span class="wordmark">${escape(mark)}</span><span data-by><strong>${escape(name)}</strong><span data-bio>${escape(role)}</span></span>`
  const back = page === 'home' ? '' : `<a href="${escape(home)}" rel="noreferrer" data-lab-revision="${escape(revision)}">← ${escape(label)}</a>`
  const html = `<div role="navigation" aria-label="${escape(label)}" data-lab-nav="${escape(page)}" lang="${escape(lang)}"><div data-bar>${brand}${back}</div></div>`
  const css = `
[data-lab-nav] {
  --bar-bg: var(--background,var(--color-background,var(--wall,#eeeee8)));
  --bar-fg: var(--foreground,var(--color-foreground,var(--coal,#212421)));
  --bar-hover: var(--primary,var(--color-primary,var(--pine,#00704e)));
  container:lab-bar / inline-size;display:block;flex:none;width:100%;background:var(--bar-bg);color:var(--bar-fg);
  font:400 .72rem/1.45 var(--font-mono,var(--mono-face,"IBM Plex Mono",monospace));
  letter-spacing:.04em;text-transform:uppercase;text-align:left;white-space:nowrap;
}
[data-lab-nav] *{box-sizing:border-box}
[data-lab-nav] [data-bar]{display:flex;align-items:center;max-width:1800px;margin:auto;padding:14px clamp(12px,2.25vw,44px) 22px;gap:clamp(12px,5.8vw,104px)}
[data-lab-nav] .wordmark{all:unset;box-sizing:border-box;display:grid;place-items:center;border:1px solid;width:32px;height:32px;flex:none;font:inherit;letter-spacing:inherit}
[data-lab-nav] strong{display:block;font:inherit;font-weight:500}
[data-lab-nav] a{all:unset;margin-inline-start:auto;display:inline-flex;align-items:center;min-height:44px;cursor:pointer;text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1px}
[data-lab-nav] a:hover{color:var(--bar-hover)}
[data-lab-nav] a:focus-visible{outline:2px solid currentColor;outline-offset:2px}
@media(max-width:54em){
  [data-lab-nav] [data-bar]{gap:12px;padding-block:8px 12px}
}
@media(max-width:42em){
  [data-lab-nav]{font-size:.68rem}
  [data-lab-nav] [data-bio]{display:none}
}
@media(max-width:23.5em){[data-lab-nav] [data-by]{display:none}}
@container lab-bar (max-width:64em) {
  [data-lab-nav] [data-bar]{gap:12px}
  [data-lab-nav] [data-bio]{display:none}
}
@container lab-bar (max-width:33em){[data-lab-nav] [data-by]{display:none}}
`
  return { html, css }
}
