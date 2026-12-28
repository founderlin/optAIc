const symbols = {
  spark:'M9 3C10 9 11 10 17 11C11 12 10 13 9 19C8 13 7 12 1 11C7 10 8 9 9 3ZM18 2v6m-3-3h6m-2 10v6m-3-3h6',
  cube:'M12 2 22 7.5v10L12 23 2 17.5v-10L12 2ZM2 7.5l10 5.4 10-5.4M12 13v10',
  adjust:'M3 5h5m4 0h9M3 12h11m4 0h3M3 19h3m4 0h11M12 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm6 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm-8 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  down:'m6 9 6 6 6-6',up:'m5 15 7-7 7 7',right:'m9 6 6 6-6 6',
  help:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM9.3 9A2.8 2.8 0 1 1 14 11c-1.4 1.2-2 1.4-2 3m0 3h.02',
  expand:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',collapse:'M3 9h6V3M15 3v6h6M21 15h-6v6M9 21v-6H3',
  plus:'M4 12h16M12 4v16',minus:'M4 12h16', close:'m5 5 14 14M5 19 19 5',
  compare:'M10 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h6m4 0h6a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-6m-2-3v20',
  list:'M4 3h16v18H4zM8 8h8M8 12h8M8 16h5',
  edit:'m15 5 4 4M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16Z',
  move:'M2 12h20M12 2v20m-7-13-3 3 3 3m14 0 3-3-3-3M9 5l3-3 3 3M9 19l3 3 3-3',
  check:'m4 12 5 5L20 6',reset:'M4 5v6h6M4.3 10.4a8.5 8.5 0 1 1 .9 6',
  camera:'M3 4h18v16H3ZM17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM6 7h.2M18 17h.2',
  lens:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Zm-5 0a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
  photo:'M3 3h18v18H3Zm0 14 6-6 5 5 3-3 4 4M15 8h.5', warning:'M12 3 1 21h22L12 3Zm0 6v5m0 3v.5',
  focus:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6'
};
export const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+symbols[name]+'"/></svg>';
export function initIcons(root=document){root.querySelectorAll('[data-i]').forEach(n=>n.innerHTML=icon(n.dataset.i))}
