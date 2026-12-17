/** Shared shell for standalone credential pages, using the existing Feed
 * palette and controls. Only the theme preference is read from browser storage. */
type AuthPageTitle = "Create account with access key"|"Replace access key"|"Sign in with access key"|"Family recovery";
export function authPageStart(title:AuthPageTitle,homeHref:'/'|'/social/devices'|'/access-key'){
 return `<!doctype html><html lang="en"><head>
 <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta name="theme-color" content="#ffffff"><meta name="color-scheme" content="light dark">
 <title>ownsfera · ${title}</title><link rel="icon" href="/icon.svg" type="image/svg+xml">
 <script id="auth-theme">
 (()=>{let preference=null;try{preference=localStorage.getItem('secondwatch-theme')??localStorage.getItem('secondwatch-feed-theme')}catch{}
 const dark=preference==='dark'||(preference!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
 document.documentElement.dataset.secondwatchTheme=dark?'dark':'light';
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#201729':'#ffffff');
 })();
 </script>
 <link rel="stylesheet" href="/social.css">
 <script>window.__VW_ACCESS_KEY_AUTH__=true;</script><script src="/i18n.js"></script><script defer src="/passkeys.js"></script>
 <style>
 .sw-auth-page{min-height:100vh;min-height:100dvh}
 .sw-auth-page .sw-logo img{width:34px;height:34px;object-fit:contain}
 .sw-auth-page .sw-globalbar{flex-wrap:wrap}
 .sw-auth-page .nav{display:flex;align-items:center;gap:8px;min-width:0}
 .sw-auth-page .sw-language-picker{display:flex;align-items:center;margin:0}
 .sw-auth-page .sw-language-label{display:none}
 .sw-auth-page .sw-lang-select{max-width:145px;border:1px solid var(--stroke);border-radius:8px;background:var(--paper);color:var(--ink);font:inherit;padding:7px;min-height:40px}
 .sw-auth-page .sw-auth-card.sw-card:not(.sw-form){width:min(calc(100% - 32px),560px);margin:24px auto 36px;padding:clamp(16px,4vw,28px);overflow:visible}
 .sw-auth-page h1{font-size:clamp(22px,5vw,28px);letter-spacing:-.035em;line-height:1.2;margin:0 0 20px;overflow-wrap:anywhere}
 .sw-auth-page h2{font-size:20px;letter-spacing:-.025em;line-height:1.3;margin:20px 0 8px}
 .sw-auth-page p{line-height:1.55;margin:0 0 14px}
 .sw-auth-page form{display:grid;gap:14px}
 .sw-auth-page form label{display:grid;gap:6px;color:var(--ink);font-weight:650}
 .sw-auth-page input:not([type=checkbox]){min-width:0;width:100%;min-height:46px;padding:10px 12px;border:1px solid var(--stroke);border-radius:10px;background:var(--bg);color:var(--ink);font:inherit}
 .sw-auth-page input[type=checkbox]{accent-color:var(--purple);width:18px;height:18px;margin:0}
 .sw-auth-page #saved-label{display:flex;align-items:center;gap:9px;margin:14px 0 0}
 .sw-auth-page .sw-primary,.sw-auth-page .sw-secondary{display:flex;min-height:46px;align-items:center;justify-content:center;text-align:center;text-decoration:none;width:100%;white-space:normal}
 .sw-auth-page .sw-auth-actions{display:grid;gap:10px;margin-top:16px}
 .sw-auth-page .sw-auth-section{border-top:1px solid var(--stroke);margin-top:22px;padding-top:2px}
 .sw-auth-page code{display:block;max-width:100%;padding:14px;margin:12px 0;border:1px solid var(--stroke);border-radius:10px;background:var(--bg);color:var(--ink);overflow-wrap:anywhere;user-select:all;white-space:normal}
 .sw-auth-page #error:not(:empty),.sw-auth-page #status:not(:empty){border-radius:10px;border:1px solid var(--stroke);background:var(--bg);padding:12px;margin:14px 0}
 .sw-auth-page #error{color:#a12746}
 :root[data-secondwatch-theme="dark"] .sw-auth-page #error{color:#ffb6c4}
 .sw-auth-page #error:empty,.sw-auth-page #status:empty{display:none}
 .sw-auth-page dialog{width:min(calc(100% - 32px),420px);border:1px solid var(--stroke);border-radius:17px;background:var(--paper);color:var(--ink);padding:24px;box-shadow:0 14px 48px #0005}
 .sw-auth-page dialog::backdrop{background:#15101d99}
 .sw-auth-page dialog button{min-height:44px;background:var(--purple);color:white;border:1px solid var(--purple);border-radius:10px;padding:10px 15px;font-weight:750}
 .sw-auth-page dialog button[type=button]{background:var(--bg);color:var(--ink);border-color:var(--stroke)}
 .sw-auth-page [hidden]{display:none!important}
 </style></head>
 <body class="sw-auth-page"><header class="sw-globalbar"><a class="sw-logo" href="${homeHref}"><img src="/icon.svg" alt="">ownsfera</a><nav class="nav"></nav></header>
 <main class="sw-card sw-auth-card"><h1>${title}</h1>`;
}
