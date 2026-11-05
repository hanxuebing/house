// Original 16px line icons; inline, local, and hidden from the accessibility name.
const paths={
 fire:'M8 1C9 5 13 5 13 10A5 5 0 0 1 3 10C3 7 6 5 5 3C7 4 8 6 8 7C10 5 9 3 8 1ZM8 9C6 11 6 13 8 14C11 13 10 11 8 9Z',
 salvage:'M2 5L8 2L14 5V12L8 15L2 12ZM2 5L8 8L14 5M8 8V15M5 3.5L11 6.5',
 shelter:'M1 8L8 2L15 8M3 7V14H13V7M6 14V9H10V14',
 water:'M8 1C6 5 3 7 3 10A5 5 0 0 0 13 10C13 7 10 5 8 1ZM5 10C5 12 6 13 8 13',
 tools:'M2 14L7 9M5 2L7 4L10 3L13 6L12 9L14 11M3 3L1 5L5 9L7 7ZM10 10L14 14',
 signal:'M8 6V14M5 14H11M6 7L8 4L10 7M4 3C1 6 1 9 4 11M12 3C15 6 15 9 12 11',
 next:'M2 8H13M9 3L14 8L9 13',
 home:'M13 4H7A4 4 0 0 0 7 12H14M5 1L2 4L5 7',
 link:'M6 5L8 3A3 3 0 0 1 12 7L10 9M6 7L4 9A3 3 0 0 0 8 13L10 11M5 11L11 5',
 restart:'M3 5A6 6 0 1 1 2 10M3 1V5H7',
 gift:'M2 6H14V10H2ZM3 10V15H13V10M8 6V15M8 6C2 6 2 1 5 2C7 2 8 6 8 6C14 6 14 1 11 2C9 2 8 6 8 6Z',
 talk:'M2 2H14V11H7L3 15V11H2ZM5 5H11M5 8H9',
 bypass:'M3 14V10A3 3 0 0 1 6 7H10A3 3 0 0 0 13 4V1M10 3L13 0L16 3M1 14H5',
 sound:'M2 6H5L9 2V14L5 10H2ZM12 4C15 6 15 10 12 12M11 6C12 7 12 9 11 10',
 muted:'M2 6H5L9 2V14L5 10H2ZM12 6L15 10M15 6L12 10',
 display:'M1 2H15V12H1ZM5 15H11M8 12V15M4 5H12M4 8H10',
 book:'M2 2H7L8 4L9 2H14V14H9L8 15L7 14H2ZM8 4V15M4 5H6M10 5H12',
 disconnect:'M6 2V6M10 2V6M4 6H12V8A4 4 0 0 1 4 8ZM8 12V15',
 close:'M3 3L13 13M13 3L3 13',
 expand:'M1 6V1H6M10 1H15V6M15 10V15H10M6 15H1V10'
};
export function icon(name){return '<span class="control-icon" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="square" stroke-linejoin="miter" focusable="false"><path d="'+(paths[name]||paths.next)+'"/></svg></span>';}
export function actionIcon(action){if(action.startsWith('build:'))return {hut:'shelter',collector:'water',bench:'tools',beacon:'signal'}[action.slice(6)]||'tools';return {ignite:'fire',gather:'salvage',stoke:'fire',next:'next',home:'home',again:'restart','finish:connect':'link','finish:independent':'signal'}[action]||'next';}

