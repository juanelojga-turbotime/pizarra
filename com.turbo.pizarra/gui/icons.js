// Icons: Hugeicons only (pizarra-product.md, section 5). Most come from the design
// system's own set (design/pana.js, PanaIcons). The few it lacks are added here,
// copied as is from the Hugeicons free stroke-rounded set (@hugeicons/core-free-icons
// 4.4.0, MIT licence, see design/fonts/LICENSES.md for the design system's own).
const STROKE = 'stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"';
const EXTRA = {
  hand: `<path d="M18.5 11.5V8.75C18.5 7.7835 19.2835 7 20.25 7C21.2165 7 22 7.7835 22 8.75V14.8C22 18.7765 18.7764 22 14.8 22H12.0588M8 14L5.61507 11.2176C5.22468 10.7621 4.65476 10.5 4.05489 10.5H3.91898C2.85916 10.5 2 11.3592 2 12.419C2 12.7978 2.11214 13.1682 2.32229 13.4834L5.7812 18.6718C7.16738 20.7511 9.50102 22 12 22" ${STROKE}/><path d="M18.5 8.5V5.75C18.5 4.7835 17.7165 4 16.75 4C15.7835 4 15 4.7835 15 5.75V10.5" ${STROKE}/><path d="M15 10.5V3.75C15 2.7835 14.2165 2 13.25 2C12.2835 2 11.5 2.7835 11.5 3.75V10" ${STROKE}/><path d="M11.5 10V5.75C11.5 4.7835 10.7165 4 9.75 4C8.7835 4 8 4.7835 8 5.75V14" ${STROKE}/>`,
  'minus-sign': `<path d="M20 12L4 12" ${STROKE}/>`,
  'center-focus': `<path d="M9.13432 2.5C6.46805 2.56075 4.9107 2.81456 3.84664 3.87493C2.91537 4.80297 2.60406 6.10756 2.5 8.2M14.8657 2.5C17.532 2.56075 19.0893 2.81456 20.1534 3.87493C21.0846 4.80297 21.3959 6.10756 21.5 8.2M14.8657 21.5C17.532 21.4392 19.0893 21.1854 20.1534 20.1251C21.0846 19.197 21.3959 17.8924 21.5 15.8M9.13432 21.5C6.46805 21.4392 4.9107 21.1854 3.84664 20.1251C2.91537 19.197 2.60406 17.8924 2.5 15.8" ${STROKE}/><path d="M16 12C16 14.2091 14.2091 16 12 16C9.79086 16 8 14.2091 8 12C8 9.79086 9.79086 8 12 8C14.2091 8 16 9.79086 16 12Z" ${STROKE}/>`,
  'user-group': `<path d="M18.4995 20.5C18.2663 17.5685 15.8417 15.2477 12.808 15.0521L11.9995 15C11.7107 15.0076 11.4416 15.0178 11.1877 15.0298C8.18075 15.1723 5.7304 17.5974 5.49951 20.5" ${STROKE}/><path d="M15.2495 9.25C15.2495 11.0449 13.7944 12.5 11.9995 12.5C10.2046 12.5 8.74952 11.0449 8.74952 9.25C8.74952 7.45507 10.2046 6 11.9995 6C13.7944 6 15.2495 7.45507 15.2495 9.25Z" ${STROKE}/><path d="M5.50249 8.5C5.17908 7.99485 4.99158 7.39432 4.99158 6.75C4.99158 4.95507 6.44665 3.5 8.24157 3.5C8.68752 3.5 9.1125 3.58982 9.49939 3.75235" ${STROKE}/><path d="M18.4963 8.5C18.8197 7.99485 19.0072 7.39432 19.0072 6.75C19.0072 4.95507 17.5521 3.5 15.7572 3.5C15.3113 3.5 14.8863 3.58982 14.4994 3.75235" ${STROKE}/><path d="M22.0007 17.9996C21.8208 15.7374 19.9995 13.5 17.9995 13" ${STROKE}/><path d="M1.99927 17.9996C2.17923 15.7374 4.00049 13.5 6.00049 13" ${STROKE}/>`,
};

export function iconSvg(name, cls = 'pana-icon pana-icon--sm') {
  if (EXTRA[name]) {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" aria-hidden="true" data-icon="${name}">${EXTRA[name]}</svg>`;
  }
  return window.PanaIcons.svg(name, cls);
}

// An icon as a DOM node. Names are always constants in Pizarra's code, never input.
export function icon(name, cls) {
  const tpl = document.createElement('template');
  tpl.innerHTML = iconSvg(name, cls);
  return tpl.content.firstChild;
}
