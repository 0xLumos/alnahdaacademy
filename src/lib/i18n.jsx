// Arabic / English switch. Arabic is the source language: the Arabic text itself is the lookup key,
// so pages read naturally and a missing translation simply shows the Arabic.
import { createContext, Fragment, useContext, useEffect, useState } from "react";
import { EN } from "./i18n-en";

const KEY = "nahda-lang";
let current = (() => { try { return localStorage.getItem(KEY) === "en" ? "en" : "ar"; } catch { return "ar"; } })();

export const getLang = () => current;
export const isEn = () => current === "en";

// t("نص {name}", { name }) -> English when the site is in English; {placeholders} are filled in both languages.
export function t(ar, vars) {
  let s = ar;
  if (current === "en") {
    s = EN[ar];
    if (s === undefined) {
      if (import.meta.env.DEV) console.warn("[i18n] missing English for:", ar);
      s = ar;
    }
  }
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : s;
}

function applyToDocument(lang) {
  const el = document.documentElement;
  el.lang = lang;
  el.dir = lang === "en" ? "ltr" : "rtl";
  document.title = lang === "en" ? "Al-Nahda Sports Academy" : "أكاديمية النهضة الرياضية";
}
applyToDocument(current);

const LangCtx = createContext({ lang: current, setLang: () => {} });

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(current);
  useEffect(() => { applyToDocument(lang); }, [lang]);
  const setLang = (l) => {
    current = l;
    try { localStorage.setItem(KEY, l); } catch { /* not saved; still switches for this visit */ }
    setLangState(l);
  };
  // Keying by language remounts the app so every t() call re-runs in the new language.
  return <LangCtx.Provider value={{ lang, setLang }}><Fragment key={lang}>{children}</Fragment></LangCtx.Provider>;
}

export const useLang = () => useContext(LangCtx);

// The EN / عربي button. Shows the language you would switch to.
export function LangToggle({ className = "" }) {
  const { lang, setLang } = useLang();
  const next = lang === "en" ? "ar" : "en";
  return (
    <button type="button" className={`btn btn-ghost btn-sm lang-toggle ${className}`}
      onClick={() => setLang(next)} lang={next}
      aria-label={next === "en" ? "Switch to English" : "التبديل إلى العربية"}>
      {next === "en" ? "EN" : "عربي"}
    </button>
  );
}
