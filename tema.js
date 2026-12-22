// Keepy: modo claro/escuro. Roda antes da tela aparecer para não piscar na cor errada.
// O padrão vem das Configurações (claro, escuro ou automático = igual ao aparelho) e fica copiado neste aparelho.
// O botão do topo troca só enquanto o app está aberto (sessionStorage): ao abrir de novo, volta ao padrão.
(function(){
  const raiz=document.documentElement, CH="keepy.tema", sis=matchMedia("(prefers-color-scheme: dark)");
  const ok=t=> t==="dark"||t==="light"? t : "";
  const le=(onde)=>{ try{ return ok(window[onde].getItem(CH)); }catch(_){ return ""; } };
  const grava=(onde,t)=>{ try{ t? window[onde].setItem(CH,t) : window[onde].removeItem(CH); }catch(_){ } };
  let padrao=le("localStorage"), agora=le("sessionStorage");
  const atual=()=> agora || padrao || (sis.matches? "dark" : "light");
  const SVG='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  const LUA=SVG+'<path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z"/></svg>';
  const SOL=SVG+'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.2 4.2l1.5 1.5M18.3 18.3l1.5 1.5M2.5 12h2M19.5 12h2M4.2 19.8l1.5-1.5M18.3 5.7l1.5-1.5"/></svg>';
  const aplica=()=>{
    const t=agora||padrao; if(t) raiz.dataset.theme=t; else delete raiz.dataset.theme;
    const b=document.getElementById("temaBtn"); if(!b) return;
    const esc=atual()==="dark", txt=esc? "Mudar para o modo claro" : "Mudar para o modo escuro";
    b.innerHTML=esc? SOL : LUA; b.title=txt; b.setAttribute("aria-label",txt);
  };
  aplica();
  document.addEventListener("DOMContentLoaded",()=>{
    aplica();
    const b=document.getElementById("temaBtn"); if(b) b.addEventListener("click",()=>{ agora=atual()==="dark"? "light" : "dark"; grava("sessionStorage",agora); aplica(); });
  });
  sis.addEventListener("change",aplica);
  // Chamado pelo app: padrão salvo na conta. limpar=true quando a pessoa acabou de escolher nas Configurações.
  window.KeepyTema={ padrao(t,limpar){ padrao=ok(t); grava("localStorage",padrao); if(limpar){ agora=""; grava("sessionStorage",""); } aplica(); } };
})();
