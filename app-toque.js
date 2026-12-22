// Keepy: gestos de toque (sem zoom de pinça e puxar para atualizar)
// Sem zoom: o iPhone ignora user-scalable em alguns casos, então bloqueamos o gesto de pinça (o toque duplo já é desligado pelo touch-action).
["gesturestart","gesturechange","gestureend"].forEach(t=>document.addEventListener(t,e=>e.preventDefault(),{passive:false}));
document.addEventListener("touchmove",e=>{ if(e.touches.length>1) e.preventDefault(); },{passive:false});
// Puxar para baixo para atualizar (o app na tela de início do iPhone não tem isso sozinho).
(function(){
  const el=document.getElementById("ptr"), ico=el.querySelector(".ptr-ico"), LIM=80;
  let y0=null, dy=0, ativo=false;
  const topo=()=> (window.scrollY||document.documentElement.scrollTop)<=0;
  const bloqueado=t=> !!(t.closest && t.closest(".sheet-bg,input,textarea,select,.sheet"));
  document.addEventListener("touchstart",e=>{ if(e.touches.length!==1 || !topo() || bloqueado(e.target)){ y0=null; return; } y0=e.touches[0].clientY; dy=0; ativo=false; },{passive:true});
  document.addEventListener("touchmove",e=>{
    if(y0===null) return;
    dy=e.touches[0].clientY-y0;
    if(dy<=0 || !topo()){ el.style.opacity=0; el.style.transform="translateY(-70px)"; ativo=false; return; }
    ativo=true;
    const d=Math.min(dy*0.5, LIM+20);
    el.style.transition="none"; el.style.opacity=Math.min(1,d/LIM); el.style.transform=`translateY(${d-50}px)`;
    ico.style.transform=`rotate(${d*4}deg)`; el.classList.toggle("pronto", d>=LIM);
  },{passive:true});
  document.addEventListener("touchend",()=>{
    if(y0===null) return; y0=null;
    const d=Math.min(dy*0.5, LIM+20);
    el.style.transition="transform .2s, opacity .2s";
    if(ativo && d>=LIM){ el.style.transform="translateY(20px)"; ico.style.transform=""; el.classList.add("girando"); setTimeout(()=>location.reload(),250); }
    else { el.style.opacity=0; el.style.transform="translateY(-70px)"; }
    ativo=false;
  });
})();
