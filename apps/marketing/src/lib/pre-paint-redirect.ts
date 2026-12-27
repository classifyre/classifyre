import { LOCALE_COOKIE, LOCALES, type Locale } from "./locale";
import topicSlugs from "./topic-slugs.json";

/**
 * Before the first paint, send a reader without a language in the URL to
 * theirs: the one they chose before, else the first of the browser's that the
 * site has. `locale.ts` holds the same rule for navigation in the page; the
 * test runs both side by side. A string because it stands in the page's head,
 * ahead of every bundle.
 */
export function prePaintRedirectScript(): string {
  const [english, ...others] = LOCALES;
  const slugsFor = (locale: Locale) =>
    Object.fromEntries(
      topicSlugs
        .filter((topic) => topic[locale] !== topic[english])
        .map((topic) => [topic[english], topic[locale]]),
    );
  const slugs = Object.fromEntries(
    others.map((locale) => [locale, slugsFor(locale)]),
  );
  const slugsJson = JSON.stringify(slugs).replace(/</g, "\\u003c");
  return `(function(){try{
var all=${JSON.stringify(LOCALES)},slugs=${slugsJson};
var path=location.pathname;
if(all.indexOf(path.split('/')[1])>0)return;
var cookie=document.cookie.match(/(?:^|;\\s*)${LOCALE_COOKIE}=([^;]*)/);
var lang=cookie&&all.indexOf(cookie[1])>=0?cookie[1]:null;
var wanted=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||''];
for(var i=0;i<wanted.length&&!lang;i++){
var tag=wanted[i].split('-')[0].toLowerCase();
if(all.indexOf(tag)>=0)lang=tag;
}
if(!lang||lang===all[0])return;
var page=path.replace(/^\\/|\\/$/g,'');
location.replace('/'+lang+'/'+(page?(slugs[lang][page]||page)+'/':'')+location.search+location.hash);
}catch(e){}})();`;
}
