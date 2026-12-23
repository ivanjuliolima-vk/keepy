// Keepy: código do app (antes ficava dentro do index.html; separado para a política de segurança só aceitar scripts do próprio site)
(function(){
const CAT = {
  receita:["Salário","Freelas e bicos","13º e férias","Rendimentos","Reembolsos","Outras entradas"],
  despesa:["Moradia","Contas da casa","Mercado","Alimentação fora","Transporte","Saúde","Cuidados pessoais","Educação","Lazer","Assinaturas","Seguros","Compras","Cartão de crédito","Dízimo e doações","Dívidas e empréstimos","Investimentos","Outros gastos"]
};
const CAT_PADRAO = {
  receita: CAT.receita.map(nome=>({nome})),
  despesa: CAT.despesa.map(nome=>({nome, dia1: nome==="Assinaturas"||nome==="Seguros", guardar: nome==="Investimentos"}))
};
function catsSalvas(tipo){ return (state.catCfg && Array.isArray(state.catCfg[tipo]) && state.catCfg[tipo].length)? state.catCfg[tipo] : CAT_PADRAO[tipo]; }
function catsDe(tipo){
  const base=catsSalvas(tipo), nomes=new Set(base.map(c=>c.nome));
  const extras=[...new Set(state.items.filter(i=>i.tipo===tipo && !i.mov && i.categoria && !nomes.has(i.categoria)).map(i=>i.categoria))].map(nome=>({nome}));
  return [...base, ...extras];
}
function catInfo(tipo,nome){ return catsDe(tipo).find(c=>c.nome===nome) || {}; }
// Investimentos: aplicação (sai do caixa, entra nas reservas) ou resgate (sai das reservas, volta ao caixa)
const catsInv = () => { const l=catsDe("despesa").filter(c=>c.guardar).map(c=>c.nome); return l.length? l : ["Investimentos"]; };
// Rendimento: o que o investimento rendeu. Soma nas reservas, não passa pelo caixa e não é entrada do mês (tipo próprio, "rendimento").
const movOf = i => (i.mov==="aplicacao"||i.mov==="resgate"||i.mov==="rendimento")? i.mov : i.tipo==="rendimento"? "rendimento" : (i.tipo==="despesa" && catInfo("despesa",i.categoria).guardar? "aplicacao" : null);
const isInv = i => !!movOf(i);
const tipoDoMov = m => m==="resgate"? "receita" : m==="rendimento"? "rendimento" : "despesa";
const sinalRes = i => { const m=movOf(i); return m==="aplicacao"||m==="rendimento"? i.valor : m==="resgate"? -i.valor : 0; };
const sinalCaixa = i => i.tipo==="receita"? i.valor : i.tipo==="despesa"? -i.valor : 0;
const limpaCat = (c,tipo) => tipo==="despesa"? {nome:c.nome, dia1:!!c.dia1, guardar:!!c.guardar} : {nome:c.nome};
const BRL = new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const fmt = v => BRL.format(v||0);
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2,"0");
const todayStr = () => { const d=new Date(); return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()); };
const ym = s => s.slice(0,7);
const brDate = s => s ? s.slice(8,10)+"/"+s.slice(5,7) : "";
const monthName = (y,m) => new Date(y,m-1,1).toLocaleDateString("pt-BR",{month:"long",year:"numeric"});
const shortMonth = key => { const [y,m]=key.split("-").map(Number); return new Date(y,m-1,1).toLocaleDateString("pt-BR",{month:"short"}).replace(".",""); };
const addMonths = (key,n) => { let [y,m]=key.split("-").map(Number); m+=n; while(m>12){m-=12;y++} while(m<1){m+=12;y--} return y+"-"+pad(m); };

let senhaDoLogin = ""; // senha digitada no login, só na memória, para trocar a provisória
let state = { tab:"inicio", prevTab:"inicio", cfgTab:"usuario", month: ym(todayStr()), filtro:"todos", busca:"", items:[], catCfg:null, catTipo:"despesa", editCat:null, meiosCfg:null, editMeio:null, cfg:{saldoInicial:0}, atrasos:[], me:null, saiu:false, loaded:false, db:null, canWrite:true, readOnly:false };
try{ const t=localStorage.getItem("prumo.tab"); if(t && t!=="config") state.tab=t; }catch(e){}
try{ state.ultimoEmail = localStorage.getItem("keepy.email")||""; }catch(e){}


const $ = id => document.getElementById(id);
// Olhinho: os valores em reais abrem sempre borrados; um toque no olho mostra ou esconde.
const OLHO_ON=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`, OLHO_OFF=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.7 17.7 0 0 1-3.2 4.1M6.6 6.6A17.3 17.3 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`;
document.body.classList.add("oculto");
const RX_VALOR=/[−-]?\s?R\$\s?[\d.]+(?:,\d{2})?(?:\s?mil)?/g;
function marcarValores(raiz){
  if(!raiz) return;
  const w=document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT), ns=[];
  while(w.nextNode()) ns.push(w.currentNode);
  for(const n of ns){
    const par=n.parentNode; if(!par || (par.closest && par.closest(".mv"))) continue;
    if(par.namespaceURI==="http://www.w3.org/2000/svg"){ if(/\d/.test(n.nodeValue)) par.classList.add("mv"); continue; }
    RX_VALOR.lastIndex=0; if(!RX_VALOR.test(n.nodeValue)) continue;
    RX_VALOR.lastIndex=0;
    const f=document.createElement("span"); f.innerHTML=n.nodeValue.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c])).replace(RX_VALOR,m=>`<span class="mv">${m}</span>`);
    const frag=document.createDocumentFragment(); while(f.firstChild) frag.appendChild(f.firstChild); par.replaceChild(frag,n);
  }
}
["main","selBar"].forEach(id=>{ const el=$(id); if(!el) return; new MutationObserver(()=>marcarValores(el)).observe(el,{childList:true,subtree:true,characterData:true}); });
$("olhoBtn").onclick=()=>{ const oc=document.body.classList.toggle("oculto"); const b=$("olhoBtn"); b.innerHTML=oc? OLHO_OFF : OLHO_ON; b.setAttribute("aria-pressed",String(!oc)); const t=oc? "Mostrar valores" : "Esconder valores"; b.title=t; b.setAttribute("aria-label",t); };
// Cada conta tem seu próprio espaço privado: data/users/<id>/...
const colL = () => state.db.doc(state.base+"/conta").collection("lancamentos");
const docG = () => state.db.doc(state.base+"/geral");
const docC = () => state.db.doc(state.base+"/categorias");

function status(it){ return it.pago? "ok" : "open"; }
// Lançamentos em atraso: o original fica no mês dele só como registro (não entra nas contas)
// e uma cópia vai para o mês seguinte, com campos de juros e multa.
function setItens(lista){ state.atrasos=lista.filter(i=>i.emAtraso); state.items=lista.filter(i=>!i.emAtraso); }
const todosItens = () => [...state.items, ...(state.atrasos||[])];
const podeAtrasar = it => !!it && !it.pago && !it.emAtraso && !isInv(it) && !isCredito(it);
const nomeMesSo = k => nomeMes(k).split(" de ")[0];
function pillFor(it){
  if(it.emAtraso) return `<span class="pill late">Em atraso → ${esc(nomeMesSo(addMonths(ym(it.vencimento),1)).slice(0,3))}</span>`;
  const s=status(it);
  if(s==="ok") return `<span class="pill ok">${isInv(it)? ({resgate:"Resgatado",rendimento:"Creditado"}[movOf(it)]||"Aplicado") : it.tipo==="receita"?"Recebido":"Pago"}</span>`;
  return `<span class="pill open">Em aberto</span>`;
}
function rowHTML(it, conferir){
  if(it.isFatura) return rowFatura(it);
  const r = it.tipo==="receita" || it.tipo==="rendimento", cf = conferir===true && !state.sel;
  return `<div class="row${state.sel&&state.sel.has(it.id)?" picked":""}${cf&&it.conferido?" conf":""}" data-id="${esc(it.id)}" tabindex="0" role="${state.sel?"checkbox":"button"}"${state.sel?` aria-checked="${state.sel.has(it.id)}"`:""}>
    ${state.sel? `<div class="ck ${state.sel.has(it.id)?"on":""}" aria-hidden="true">${state.sel.has(it.id)?"✓":""}</div>` : cf? `<button type="button" class="ckc${it.conferido?" on":""}" data-conf="${esc(it.id)}" aria-pressed="${!!it.conferido}" aria-label="${it.conferido?"Desmarcar":"Marcar"} ${esc(it.descricao)} como conferido">${it.conferido?"✓":""}</button>` : isInv(it)? `<div class="dot i" aria-hidden="true">${movOf(it)==="rendimento"?"✦":"⇄"}</div>` : `<div class="dot ${r?"r":"d"}" aria-hidden="true">${r?"↓":"↑"}</div>`}
    <div class="desc"><b>${esc(it.descricao)}</b>${it.origemAtraso?`<span class="atrtag">atrasado${(it.juros||it.multa)?` · +${fmt((it.juros||0)+(it.multa||0))}`:""}</span>`:""}
      <small><span>${brDate(it.vencimento)}</span><span>·</span>${isInv(it)?`<span class="invtag">${({resgate:"Resgate",rendimento:"Rendimento"}[movOf(it)]||"Aplicação")}</span><span>·</span>`:""}<span>${esc(it.categoria)}</span>${it.meio&&meioNome(it.meio)?`<span>·</span><span class="meiotag">${esc(meioNome(it.meio))}</span>`:""}${it.contato?`<span>·</span><span>${esc(it.contato)}</span>`:""}${it.recorrente?`<span class="recmark" title="Repete todo mês">↻ mensal</span>`:""}${it.exemplo?`<span class="pill ex">exemplo</span>`:""}</small></div>
    <div class="amt"><b class="${it.emAtraso?"riscado":r?"pos":"neg"}">${r?"+":"−"} ${fmt(it.valor)}</b>${pillFor(it)}</div>
  </div>`;
}

/* ---------- cálculos ---------- */
function ordemOf(it){
  if(typeof it.ordem==="number") return it.ordem;
  const t = Date.parse(it.criadoEm||"");
  return isNaN(t)? 9e15 : t;
}
function saldoRealizadoAte(dateStr){
  let s = baseCaixa();
  for(const it of state.items){ if(it.pago && (it.dataPagamento||it.vencimento) <= dateStr) s += sinalCaixa(it); }
  return s;
}
function caixaHoje(){ return saldoRealizadoAte(todayStr()); }
function reservaHoje(){
  const h=todayStr();
  return baseReserva() + state.items.filter(i=>isInv(i) && i.pago && (i.dataPagamento||i.vencimento)<=h).reduce((a,i)=>a+sinalRes(i),0);
}
// O saldo e as reservas iniciais são os valores que a pessoa digitou em Configurações e o app nunca muda.
// Correções do saldo de hoje e o que sai do histórico ficam em ajustes separados.
const baseCaixa = () => (Number(state.cfg.saldoInicial)||0) + (Number(state.cfg.ajusteCaixa)||0);
const baseReserva = () => (Number(state.cfg.reservaInicial)||0) + (Number(state.cfg.ajusteReserva)||0);
function ajusteCaixaPara(caixa){ return Math.round((caixa - (caixaHoje() - (Number(state.cfg.ajusteCaixa)||0)))*100)/100; }
const RETENCAO = {
  trimestre:{rotulo:"3 meses",  desc:"este mês e os 2 anteriores"},
  semestre: {rotulo:"6 meses",  desc:"este mês e os 5 anteriores"},
  ano:      {rotulo:"1 ano",    desc:"este mês e os 11 anteriores"}
};
const retAtual = () => RETENCAO[state.cfg.retencao]? state.cfg.retencao : "trimestre";
function corteRet(ret){
  return addMonths(ym(todayStr()), -(({trimestre:3,semestre:6,ano:12}[ret]||3)-1))+"-01";
}
// Com backup no Drive ligado, só apaga meses que já foram salvos (cfg.backupAte = "AAAA-MM").
function corteEfetivo(ret){
  const c=corteRet(ret);
  /* todos: só apaga meses fechados com relatório gerado */
  const b=state.cfg.backupAte; if(!/^\d{4}-\d{2}$/.test(b||"")) return "0000-01-01";
  const lim=addMonths(b,1)+"-01"; return lim<c? lim : c;
}
const antigos = ret => todosItens().filter(i=>i.vencimento < corteEfetivo(ret));
const dataBR = s => s.slice(8,10)+"/"+s.slice(5,7)+"/"+s.slice(0,4);
// Apaga lançamentos anteriores ao corte. O que já foi pago entra no saldo em caixa e nas reservas,
// para esses números continuarem iguais depois da limpeza.
async function limparHistorico(ret){
  await atualizarFichas(); // sem a ficha salva, nada é apagado (o erro sobe e a limpeza para aqui)
  const velhos=antigos(ret);
  let dCaixa=0, dRes=0;
  for(const i of velhos){ if(!i.pago) continue; dCaixa += sinalCaixa(i); dRes += sinalRes(i); }
  const r2=v=>Math.round(v*100)/100;
  await docG().set({...state.cfg, retencao:ret, ajusteCaixa:r2((Number(state.cfg.ajusteCaixa)||0)+dCaixa), ajusteReserva:r2((Number(state.cfg.ajusteReserva)||0)+dRes)});
  for(const i of velhos) await colL().doc(i.id).delete();
  return velhos.length;
}
let limpezaFeita=false, itensOk=false, cfgOk=false, fichasOk=false;
async function limpezaAutomatica(){
  if(limpezaFeita || !itensOk || !cfgOk || !fichasOk || state.readOnly || travado()) return;
  limpezaFeita=true;
  await enviarPendentes();
  const ret=retAtual();
  if(!antigos(ret).length) return;
  try{ const n=await limparHistorico(ret); if(n) toast(`${n} ${n===1?"lançamento antigo foi apagado":"lançamentos antigos foram apagados"} (histórico de ${RETENCAO[ret].rotulo})`); }catch(e){}
}
const br2 = v => (Number(v)||0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
function doMes(key){ return state.items.filter(it=>ym(it.vencimento)===key); }
function somar(arr,tipo,fn){ return arr.filter(i=>i.tipo===tipo && (!fn||fn(i))).reduce((a,i)=>a+i.valor,0); }

/* ---------- views ---------- */
// Compras parceladas do mês: lançamentos cuja descrição termina em (NN/TT), como o Keepy cria ao parcelar.
const RX_PARC = /^(.*?)\s*\((\d{1,3})\/(\d{1,3})\)\s*$/;
function quadroParcelas(k){
  const its = doMes(k).filter(i=>i.tipo==="despesa" && !isInv(i) && RX_PARC.test(i.descricao||""))
    .map(i=>{ const [,nome,n,t]=i.descricao.match(RX_PARC); return {i, nome, n:+n, t:+t}; })
    .sort((a,b)=>b.i.valor-a.i.valor);
  if(!its.length) return "";
  const total=its.reduce((a,x)=>a+x.i.valor,0);
  // Saldo parcelado: tudo o que ainda falta pagar de parcelas, deste mês em diante.
  const saldoParc=state.items.filter(i=>i.tipo==="despesa" && !isInv(i) && !i.pago && ym(i.vencimento)>=k && RX_PARC.test(i.descricao||"")).reduce((a,i)=>a+i.valor,0);
  const fim = x => { const m=addMonths(ym(x.i.vencimento), x.t-x.n); return x.n===x.t? "última parcela" : "termina em "+shortMonth(m)+(m.slice(0,4)!==k.slice(0,4)? "/"+m.slice(2,4) : ""); };
  const aberta=!!state.parcAberta;
  return `<section class="card sec parcs${aberta?" aberta":""}">
    <button type="button" class="parchead" data-parctoggle="1" aria-expanded="${aberta}"><span class="ph"><h2>Compras parceladas</h2><span class="label">${its.length} ${its.length===1?"parcela":"parcelas"} no mês</span></span><span class="chev" aria-hidden="true">›</span></button>
    <div class="parctot"><b class="neg">${fmt(total)}</b><small>Saldo parcelado total: <b>${fmt(saldoParc)}</b></small></div>
    ${aberta? "" : `<button type="button" class="parcver" data-parctoggle="1">${its.length===1? "Ver a compra" : `Ver as ${its.length} compras`}</button>`}
    <div class="parclist"${aberta? "" : " hidden"}>${its.map(x=>`<button type="button" class="parcrow" data-parc="${esc(x.i.id)}"><span class="pn"><b>${esc(x.nome)}</b><small>${x.n}/${x.t} · ${fim(x)}${x.i.meio&&meioNome(x.i.meio)? " · "+esc(meioNome(x.i.meio)) : ""}</small></span><span class="pv">${fmt(x.i.valor)}</span></button>`).join("")}</div>
  </section>`;
}
// Orçamento por categoria: cada categoria de saída pode ter um teto em % das entradas do mês (cfg.orcamento = {categoria: %}).
function quadroOrcamento(k){
  const cfgO=state.cfg.orcamento||{}, cats=Object.keys(cfgO).filter(c=>Number(cfgO[c])>0); if(!cats.length) return "";
  const mes=doMes(k), ent=somar(mes,"receita",i=>!isInv(i));
  const linhas=cats.map(c=>{ const orc=ent*Number(cfgO[c])/100, sai=somar(mes,"despesa",i=>!isInv(i)&&i.categoria===c); return {c, pct:Number(cfgO[c]), orc, sai, uso: orc? sai/orc : (sai?2:0)}; }).sort((a,b)=>b.uso-a.uso);
  const orcT=linhas.reduce((a,l)=>a+l.orc,0), saiT=linhas.reduce((a,l)=>a+l.sai,0), usoT=orcT? saiT/orcT : 0, resta=orcT-saiT;
  const cor=u=> u>1? "var(--neg)" : u>=.85? "var(--warn)" : "var(--accent)";
  const barra=u=>`<div class="orcbar"><i style="width:${Math.min(100,Math.round(u*100))}%;background:${cor(u)}"></i></div>`;
  const passaram=linhas.filter(l=>l.uso>1).length, aberta=!!state.orcAberta;
  return `<section class="card sec orc${aberta?" aberta":""}">
    <button type="button" class="parchead" data-orctoggle="1" aria-expanded="${aberta}"><span class="ph"><h2>Orçamento do mês</h2><span class="label">${linhas.length} categorias</span></span><span class="chev" aria-hidden="true">›</span></button>
    <div class="orcnums"><div><small>Orçado</small><b>${fmt(orcT)}</b></div><div><small>Já saiu</small><b>${fmt(saiT)}</b></div><div><small>${resta>=0?"Ainda pode sair":"Passou do orçado"}</small><b class="${resta>=0?"pos":"neg"}">${fmt(Math.abs(resta))}</b></div></div>
    ${barra(usoT)}
    <small class="orcfoot">${Math.round(usoT*100)}% usado${passaram? ` · <span class="neg">${passaram} ${passaram===1?"categoria passou":"categorias passaram"} do orçado</span>` : ""}</small>
    ${aberta? `<div class="orclist">${linhas.map(l=>`<div class="orcrow"><div class="ol"><b>${esc(l.c)}</b><span class="${l.uso>1?"neg":""}">${fmt(l.sai)} <small>de ${fmt(l.orc)}</small></span></div>${barra(l.uso)}<small class="orcsub">${l.pct}% das entradas · ${l.orc-l.sai>=0? "restam "+fmt(l.orc-l.sai) : "passou "+fmt(l.sai-l.orc)}</small></div>`).join("")}</div>` : `<button type="button" class="parcver" data-orctoggle="1">Ver por categoria</button>`}
  </section>`;
}
function viewInicio(){
  const hoje = todayStr();
  const saldo = saldoRealizadoAte(hoje);
  const investido = reservaHoje(), recursos = saldo + investido;
  const mes = doMes(state.month);
  const mesCx = doMesCaixa(state.month);
  const aReceber = somar(mesCx,"receita",i=>!i.pago);
  const aPagar = somar(mesCx,"despesa",i=>!i.pago);
  const reservaMes = mes.filter(i=>isInv(i) && movOf(i)!=="rendimento").reduce((a,i)=>a+sinalRes(i),0), rendMes = mes.filter(i=>movOf(i)==="rendimento").reduce((a,i)=>a+i.valor,0);
  const reservaTot = baseReserva() + state.items.filter(i=>isInv(i) && ym(i.vencimento)<=state.month).reduce((a,i)=>a+sinalRes(i),0);
  const previsto = saldo + somar(state.items,"receita",i=>!i.pago && ym(i.vencimento)<=state.month) - somar(state.items,"despesa",i=>!i.pago && ym(dataCaixa(i))<=state.month);
  // Últimos lançamentos = o que foi lançado por último (ordem de cadastro), não a data do lançamento.
  // Cópias automáticas de séries não são "lançadas por você": valem pela data em que a série foi criada.
  const origSerie = i => i.serie && i.id!==i.serie && /_\d{6}$/.test(i.id)? (state.items.find(x=>x.id===i.serie) || state.items.filter(x=>x.serie===i.serie).sort((a,b)=>a.vencimento.localeCompare(b.vencimento))[0] || i) : i;
  const quando = i0 => { const i=origSerie(i0); const t=Date.parse(i.criadoEm||""); return !isNaN(t)? t : (typeof i.ordem==="number" && i.ordem>1e12? i.ordem : 0); };
  const ultimos = doMes(state.month).slice().sort((a,b)=>quando(b)-quando(a)||ordemOf(b)-ordemOf(a)).slice(0,6);
  const temEx = state.items.some(i=>i.exemplo);
  return `${bannerFechar(proximoAFechar())}
  ${temEx && !state.readOnly ? `<div class="banner"><span>Os lançamentos marcados como <b>exemplo</b> mostram como o app funciona. Apague quando for usar com seus dados.</span><button class="btn" id="clearEx">Apagar exemplos</button></div>`:""}
  ${state.vendo? `<div class="hello">Finanças de ${esc(state.vendo.nome||"")}</div>` : nomeExibido()?`<div class="hello">Olá, ${esc(nomeExibido())}</div>`:""}
  <section class="card hero">
    <span class="label">${state.vendo? "Recursos" : "Meus recursos"}</span>
    <span class="big ${recursos<0?"neg":""}">${fmt(recursos)}</span>
    <span class="sub"><button class="linkbtn" id="editSaldo">Saldo em caixa: ${fmt(saldo)}</button> · Em investimento: <b>${fmt(investido)}</b></span>
    <span class="sub">Caixa previsto no fim de ${esc(monthName(...state.month.split("-").map(Number)).split(" de ")[0])}: <b class="${previsto<0?"neg":""}">${fmt(previsto)}</b></span>
  </section>
  ${quadroPatrimonio()}
  ${quadroSaidasJuntos()}
  ${quadroOrcamento(state.month)}
  <section class="kpis tres">
    <div class="kpi"><span class="label">A receber no mês</span><b class="pos">${fmt(aReceber)}</b><small>em aberto</small></div>
    <div class="kpi"><span class="label">A pagar no mês</span><b class="neg">${fmt(aPagar)}</b><small>em aberto</small></div>
    <div class="kpi wide"><span class="label">Reservas em investimento</span><b>${fmt(reservaTot)}</b><small>${reservaMes>0? `+ ${fmt(reservaMes)} aplicados` : reservaMes<0? `− ${fmt(-reservaMes)} resgatados` : mes.some(i=>isInv(i)&&movOf(i)!=="rendimento")? "Aplicações e resgates se anulam" : rendMes? "" : "Nenhuma aplicação ou resgate neste mês · use o tipo Investimento ao lançar"}${rendMes? `${reservaMes||mes.some(i=>isInv(i)&&movOf(i)!=="rendimento")?" · ":""}<b class="pos">+ ${fmt(rendMes)} de rendimento</b>` : ""}${reservaMes||rendMes||mes.some(isInv)? " neste mês" : ""}</small></div>
  </section>
  <section class="card sec">
    <div class="sechead"><h2>Fluxo de caixa</h2><span class="label">6 meses</span></div>
    ${chartFluxo()}
  </section>
  ${quadroParcelas(state.month)}
  <section class="sec">
    <div class="sechead"><h2>Últimos lançamentos</h2><button class="linkbtn" data-go="lanc">Ver todos</button></div>
    <div class="list">${ultimos.length? ultimos.map(rowHTML).join("") : `<div class="empty">Nenhum lançamento neste mês. Toque em “Novo lançamento” para registrar uma entrada ou uma saída.</div>`}</div>
  </section>`;
}

function chartFluxo(){
  const keys=[]; for(let i=-4;i<=1;i++) keys.push(addMonths(state.month,i));
  const data = keys.map(k=>{ const m=doMesCaixa(k); return {k, r:somar(m,"receita"), d:somar(m,"despesa")}; });
  let acc = null; const saldos=[];
  for(const x of data){ const fim=x.k+"-31"; saldos.push(saldoRealizadoAte(fim) + somar(state.items,"receita",i=>!i.pago&&i.vencimento<=fim) - somar(state.items,"despesa",i=>!i.pago&&dataCaixa(i)<=fim)); }
  const W=600,H=230,L=56,R=12,T=14,B=30, iw=W-L-R, ih=H-T-B;
  const maxV = Math.max(1,...data.map(x=>Math.max(x.r,x.d)),...saldos);
  const minV = Math.min(0,...saldos);
  const nice = v => { const p=Math.pow(10,Math.floor(Math.log10(Math.abs(v)||1))); return Math.ceil(v/p)*p; };
  const top = nice(maxV), bot = minV<0? -nice(-minV):0;
  const y = v => T + ih*(top-v)/(top-bot);
  const step = iw/data.length, bw = Math.min(22,step*0.28);
  const kfmt = v => Math.abs(v)>=1000? (v/1000).toLocaleString("pt-BR",{maximumFractionDigits:1})+" mil" : v.toLocaleString("pt-BR");
  let g="";
  const ticks=4; for(let i=0;i<=ticks;i++){ const v=bot+(top-bot)*i/ticks; g+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="var(--muted)">${kfmt(v)}</text>`; }
  if(bot<0) g+=`<line x1="${L}" x2="${W-R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--muted)" stroke-width="1"/>`;
  data.forEach((x,i)=>{
    const cx=L+step*i+step/2;
    g+=`<rect x="${cx-bw-2}" y="${y(x.r)}" width="${bw}" height="${Math.max(0,y(0)-y(x.r))}" rx="3" fill="var(--pos)"><title>Entradas ${fmt(x.r)}</title></rect>`;
    g+=`<rect x="${cx+2}" y="${y(x.d)}" width="${bw}" height="${Math.max(0,y(0)-y(x.d))}" rx="3" fill="var(--neg)" opacity=".85"><title>Saídas ${fmt(x.d)}</title></rect>`;
    const cur = x.k===state.month;
    g+=`<text x="${cx}" y="${H-10}" text-anchor="middle" font-size="12" font-weight="${cur?700:400}" fill="${cur?"var(--ink)":"var(--muted)"}">${shortMonth(x.k)}</text>`;
  });
  const pts = saldos.map((s,i)=>[L+step*i+step/2, y(s)]);
  g+=`<polyline points="${pts.map(p=>p.join(",")).join(" ")}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>`;
  pts.forEach((p,i)=>{ g+=`<circle cx="${p[0]}" cy="${p[1]}" r="${i===pts.length-1?4.5:3}" fill="var(--surface)" stroke="var(--ink)" stroke-width="2"><title>Saldo previsto ${fmt(saldos[i])}</title></circle>`; });
  return `<div class="chartbox"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Entradas, saídas e saldo previsto por mês">${g}</svg></div>
  <div class="legend"><span><i style="background:var(--pos)"></i>Entradas</span><span><i style="background:var(--neg)"></i>Saídas</span><span><i style="background:var(--ink);height:3px"></i>Saldo previsto no fim do mês</span></div>`;
}

function norm(s){ return String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").trim(); }
function casaBusca(it,q){
  if(norm(it.descricao).includes(q)||norm(it.contato).includes(q)||norm(it.categoria).includes(q)||norm(meioNome(it.meio)).includes(q)) return true;
  const v=it.valor.toFixed(2), vbr=v.replace(".",","), vmil=it.valor.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
  const qn=q.replace(/^r\$\s*/,"");
  if(/^[\d.,]+$/.test(qn) && /\d/.test(qn)){
    if(vbr.includes(qn)||v.includes(qn)||vmil.includes(qn)||(qn.includes(",")&&vbr.includes(qn.replace(/\./g,"")))) return true;
  }
  const [y,m,d]=it.vencimento.split("-");
  const datas=[`${d}/${m}/${y}`,`${d}/${m}/${y.slice(2)}`,`${d}/${m}`,`${m}/${y}`,it.vencimento,`${+d}/${+m}`,`${+d}/${+m}/${y}`];
  return datas.some(s=>s.startsWith(qn)||s===qn);
}
function visiveisLanc(){
  const q=norm(state.busca);
  // A pesquisa procura só no mês escolhido (inclui as compras do cartão uma a uma).
  if(state.catVer){ const {tipo,nome}=state.catVer; return todosItens().filter(i=>i.categoria===nome && (i.tipo===tipo || (tipo==="despesa" && isInv(i) && movOf(i)!=="rendimento"))).sort((a,b)=>b.vencimento.slice(0,7).localeCompare(a.vencimento.slice(0,7))||a.vencimento.localeCompare(b.vencimento)||ordemOf(a)-ordemOf(b)); }
  let arr = q? todosItens().filter(i=>ym(i.vencimento)===state.month && casaBusca(i,q)) : [...lancDoMes(state.month), ...state.atrasos.filter(i=>ym(i.vencimento)===state.month)];
  const f=state.filtro;
  if(f==="receita"||f==="despesa") arr=arr.filter(i=>i.tipo===f && !isInv(i));
  if(f==="inv") arr=arr.filter(isInv);
  if(f==="aberto") arr=arr.filter(i=>!i.pago);
  return arr.sort((a,b)=>a.vencimento.localeCompare(b.vencimento)||ordemOf(a)-ordemOf(b));
}
function listaLanc(){
  const q=norm(state.busca);
  const arr=visiveisLanc();
  if(state.catVer){
    const tot=arr.filter(i=>!i.emAtraso).reduce((a,i)=>a+i.valor,0), meses=new Set(arr.map(i=>ym(i.vencimento))).size;
    const head=`<div class="catverbar"><div><span class="label">Categoria</span><b>${esc(state.catVer.nome)}</b><small>${arr.length} ${arr.length===1?"lançamento":"lançamentos"} em ${meses} ${meses===1?"mês":"meses"} · ${fmt(tot)}</small></div><button type="button" class="btn sm" data-catverfim="1">Voltar ao mês</button></div>`;
    if(!arr.length) return head+`<div class="list"><div class="empty">Nenhum lançamento nesta categoria.</div></div>`;
    let html="", cur="";
    for(const it of arr){ const k=ym(it.vencimento); if(k!==cur){ if(cur) html+="</div>"; cur=k; const [yy,mm]=k.split("-").map(Number); const sub=arr.filter(i=>ym(i.vencimento)===k && !i.emAtraso).reduce((a,i)=>a+i.valor,0); html+=`<div class="label grp catgrp"><span>${esc(monthName(yy,mm))}</span><span>${fmt(sub)}</span></div><div class="list">`; } html+=rowHTML(it); }
    return head+html+"</div>";
  }
  if(!q) return `<div class="list">${arr.length? arr.map(rowHTML).join("") : `<div class="empty">Nada neste mês com esse filtro.</div>`}</div>`;
  const rec=somar(arr,"receita"), des=somar(arr,"despesa");
  const head=`<div class="buscainfo">${arr.length} ${arr.length===1?"resultado":"resultados"} em ${esc(nomeMes(state.month).split(" de ")[0])}${arr.length?` · <span class="pos">${fmt(rec)}</span> · <span class="neg">− ${fmt(des)}</span>`:""}</div>`;
  if(!arr.length) return head+`<div class="list"><div class="empty">Nada encontrado para “${esc(state.busca)}” em ${esc(nomeMes(state.month).split(" de ")[0])}. Para procurar em outro mês, troque o mês no topo. Tente parte da descrição, um valor como 180,00 ou uma data como 31/10.</div></div>`;
  let html="", cur="";
  for(const it of arr){ const k=ym(it.vencimento); if(k!==cur){ if(cur) html+="</div>"; cur=k; const [yy,mm]=k.split("-").map(Number); html+=`<div class="label grp">${esc(monthName(yy,mm))}</div><div class="list">`; } html+=rowHTML(it); }
  return head+html+"</div>";
}
function viewLanc(){
  let arr = doMes(state.month);
  const f=state.filtro;
  if(f==="receita"||f==="despesa") arr=arr.filter(i=>i.tipo===f && !isInv(i));
  if(f==="inv") arr=arr.filter(isInv);
  if(f==="aberto") arr=arr.filter(i=>!i.pago);
  arr.sort((a,b)=>a.vencimento.localeCompare(b.vencimento)||ordemOf(a)-ordemOf(b));
  const mes=doMes(state.month);
  const rec=somar(mes,"receita",i=>!isInv(i)), des=somar(mes,"despesa",i=>!isInv(i)&&!isCredito(i))+faturasDoMes(state.month).reduce((a,x)=>a+x.valor,0), invL=mes.filter(i=>isInv(i)&&movOf(i)!=="rendimento").reduce((a,i)=>a+sinalRes(i),0);
  const chip=(k,t)=>`<button class="chip" data-f="${k}" aria-pressed="${state.filtro===k}">${t}</button>`;
  const kF=proximoAFechar();
  return `${kF===state.month? bannerFechar(kF,true) : ""}${bannerFechado(state.month)}
  <section class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
    <div class="kpi"><span class="label">Entradas</span><b class="pos">${fmt(rec)}</b></div>
    <div class="kpi"><span class="label">Saídas</span><b class="neg">${fmt(des)}</b></div>
    <div class="kpi"><span class="label">Sobra do mês</span><b class="${rec-des<0?"neg":"pos"}">${fmt(rec-des)}</b>${invL? `<small>${invL>0? fmt(invL)+" investido" : fmt(-invL)+" resgatado"} · ${fmt(rec-des-invL)} no caixa</small>` : ""}</div>
  </section>
  <div class="toolbar"><button type="button" class="btn sm" id="btnSel" aria-pressed="${!!state.sel}">${state.sel?"Sair da seleção":"Selecionar"}</button><button type="button" class="btn sm" id="btnImport">Importar planilha</button></div>
  <div class="busca"><label for="fBusca" class="sr">Pesquisar lançamentos</label><input id="fBusca" type="search" autocomplete="off" placeholder="Pesquisar por descrição, valor ou data" value="${esc(state.busca)}"></div>
  <div class="filters">${chip("todos","Todos")}${chip("receita","Entradas")}${chip("despesa","Saídas")}${chip("inv","Investimentos")}${chip("aberto","Em aberto")}</div>
  <div id="lancList" class="sec">${listaLanc()}</div>`;
}

function viewRel(){
  const mes=doMes(state.month);
  const rs=resumoDe(mes), R=rs.R, G=rs.G, tr=rs.tr, gastos=rs.gastos, aplic=rs.aplic, resg=rs.resg, rend=rs.rend;
  const td=gastos;
  const poup = tr? ((tr-gastos)/tr*100):0;
  const pct = v => tr? " <span style=\"color:var(--muted);font-weight:400\">"+(v/tr*100).toFixed(0)+"%</span>":"";
  const recRealiz = somar(mes,"receita",i=>i.pago && !isInv(i)), desRealiz=somar(mes,"despesa",i=>i.pago && !isInv(i));
  const maxD = Math.max(1,...G.map(x=>x[1]));
  return `
  <div class="toolbar"><button type="button" class="btn sm" id="btnPdf">Exportar PDF</button></div>
  <section class="card sec">
    <div class="sechead"><h2>Resumo do mês</h2><span class="label">pela data do lançamento</span></div>
    <table class="dre"><tbody>
      <tr><td><b>Entradas</b></td><td class="pos"><b>${fmt(tr)}</b></td></tr>
      ${R.map(([c,v])=>`<tr class="sub"><td>${esc(c)}</td><td>${fmt(v)}</td></tr>`).join("")}
      <tr><td><b>Saídas</b></td><td class="neg"><b>${fmt(-gastos)}</b>${pct(gastos)}</td></tr>
      ${G.map(([c,v])=>`<tr class="sub"><td>${esc(c)}</td><td>${fmt(-v)}</td></tr>`).join("")}
      <tr class="tot"><td>Sobra do mês <span style="color:var(--muted);font-size:12.5px;font-weight:400">(entradas − saídas)</span></td><td class="${tr-gastos<0?"neg":"pos"}">${fmt(tr-gastos)}</td></tr>
      <tr class="sub"><td>Quanto da renda não saiu</td><td>${tr? poup.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"—"}</td></tr>
    </tbody></table>
  </section>
  ${aplic||resg||rend? `<section class="card sec">
    <div class="sechead"><h2>Investimentos do mês</h2><span class="label">à parte</span></div>
    <table class="dre"><tbody>
      <tr><td>Aplicado</td><td>${fmt(aplic)}</td></tr>
      <tr><td>Resgatado</td><td>${fmt(resg)}</td></tr>
      ${rend? `<tr><td>Rendimentos</td><td>${fmt(rend)}</td></tr>` : ""}
      <tr class="tot"><td>${aplic-resg+rend<0?"Saiu das reservas":"Entrou nas reservas"}</td><td>${fmt(Math.abs(aplic-resg+rend))}</td></tr>
    </tbody></table>
  </section>` : ""}
  <section class="kpis">
    <div class="kpi"><span class="label">Já entrou</span><b class="pos">${fmt(recRealiz)}</b><small>de ${fmt(tr)} previsto</small></div>
    <div class="kpi"><span class="label">Já pago</span><b class="neg">${fmt(desRealiz)}</b><small>de ${fmt(td)} previsto</small></div>
    <div class="kpi"><span class="label">Saldo até agora</span><b class="${recRealiz-desRealiz<0?"neg":"pos"}">${fmt(recRealiz-desRealiz)}</b><small>já entrou menos já pago</small></div>
    <div class="kpi"><span class="label">Lançamentos</span><b>${mes.length}</b><small>${mes.filter(i=>!i.pago).length} em aberto</small></div>
  </section>
  <section class="card sec anelsec${state.anelAberto?" aberta":""}">
    ${anelGastos(G,gastos,maxD)}
  </section>${meiosRel(mes)}${quadroComparar()}`;
}

// Para onde foi o dinheiro: anel com as categorias; ao tocar, abre a lista detalhada.
const CORES_ANEL=["#0E6A4E","#E0A526","#3E8EC9","#C8553D","#7A5CC4","#2FA38C","#D77FA1","#8A9A5B"];
function anelGastos(G,gastos,maxD){
  const head=`<button type="button" class="parchead" data-aneltoggle="1" aria-expanded="${!!state.anelAberto}"><span class="ph"><h2>Para onde foi o dinheiro</h2><span class="label">saídas</span></span><span class="chev" aria-hidden="true">›</span></button>`;
  if(!G.length) return head+`<div class="empty">Sem saídas neste mês.</div>`;
  // até 7 fatias; o resto vira "Outros"
  const top=G.slice(0,7), resto=G.slice(7).reduce((a,[,v])=>a+v,0);
  const fat=resto? [...top,[`Outras ${G.length-7} categorias`,resto]] : top;
  const R=56, C=2*Math.PI*R; let acc=0;
  const arcos=fat.map(([c,v],i)=>{ const f=v/gastos, len=Math.max(0,f*C-1.5); const a=`<circle cx="70" cy="70" r="${R}" fill="none" stroke="${CORES_ANEL[i%CORES_ANEL.length]}" stroke-width="15" stroke-dasharray="${len} ${C-len}" stroke-dashoffset="${-acc*C}" transform="rotate(-90 70 70)"/>`; acc+=f; return a; }).join("");
  const svg=`<svg viewBox="0 0 140 140" class="anel" role="img" aria-label="Saídas por categoria">${arcos}<text x="70" y="63" text-anchor="middle" class="anel-l">Saídas</text><text x="70" y="80" text-anchor="middle" class="anel-v">${esc(fmt(gastos).replace(",00",""))}</text></svg>`;
  const leg=`<div class="anel-leg">${fat.map(([c,v],i)=>`<div><i style="background:${CORES_ANEL[i%CORES_ANEL.length]}"></i><span>${esc(c)}</span><b>${Math.round(v/gastos*100)}%</b></div>`).join("")}</div>`;
  const cor=c=>{ const i=fat.findIndex(x=>x[0]===c); return CORES_ANEL[(i<0? fat.length-1 : i)%CORES_ANEL.length]; };
  const lista=`<div class="bars">${G.map(([c,v])=>`<div class="bar"><div class="t"><span><i class="dot" style="background:${cor(c)}"></i>${esc(c)}</span><span><b>${fmt(v)}</b> <span style="color:var(--muted)">${(v/gastos*100).toFixed(0)}%</span></span></div><div class="track"><div class="fill" style="width:${(v/maxD*100).toFixed(1)}%;background:${cor(c)}"></div></div></div>`).join("")}</div>`;
  return head+`<div class="anelbox" data-aneltoggle="1">${svg}${leg}</div>`+(state.anelAberto? lista : `<button type="button" class="parcver" data-aneltoggle="1">Ver detalhes por categoria</button>`);
}

/* ---------- configurações ---------- */
function nomeExibido(){ return (state.cfg.apelido||"").trim() || ((state.me&&state.me.name)||"").split(" ")[0] || ""; }
function viewConfig(){
  const sub=state.cfgTab;
  const st=(k,t)=>`<button type="button" data-cfg="${k}" aria-pressed="${sub===k}">${t}</button>`;
  return `<div class="cfghead"><button type="button" class="iconbtn" id="cfgBack" aria-label="Voltar">‹</button><h2>Configurações</h2></div>
  <div class="seg ${state.admin?"seg5":"seg4"}" role="tablist">${st("usuario","Usuário")}${st("categorias","Categorias")}${st("meios","Pagamentos")}${state.admin? st("acessos","Acessos") : ""}${st("sair","Sair")}</div>
  ${sub==="categorias"? cfgCats() : sub==="meios"? cfgMeios() : sub==="sair"? cfgSair() : sub==="acessos"&&state.admin? cfgAcessos() : cfgUsuario()}`;
}
function retInfoTxt(k){ const n=antigos(k).length; return `Apaga lançamentos com data anterior a <b>${dataBR(corteRet(k))}</b>, só depois de fechados e com o relatório gerado${state.cfg.backupAte?` (até ${nomeMes(state.cfg.backupAte)})`:" (nenhum mês fechado ainda)"}. ${n? `Hoje isso apagaria <b>${n} ${n===1?"lançamento":"lançamentos"}</b>.` : "Hoje nada seria apagado."}`; }
function retBtnTxt(k){ const n=antigos(k).length; return k===retAtual()? "Salvo" : n? `Salvar e apagar ${n} ${n===1?"lançamento":"lançamentos"}` : "Salvar"; }
function cfgUsuario(){
  const me=state.me||{};
  const meses=[...new Set(state.items.map(i=>ym(i.vencimento)))].sort();
  const mf=k=>{ const [y,m]=k.split("-").map(Number); return new Date(y,m-1,1).toLocaleDateString("pt-BR",{month:"short",year:"numeric"}).replace(".","").replace(" de "," "); };
  return `<section class="card sec">
    <div class="perfil">${me.avatarUrl?`<img class="avatar" src="${esc(me.avatarUrl)}" alt="">`:""}<div><b>${esc(me.name||"Sua conta")}</b><small>${esc(me.email? "usuário: "+usuarioDe(me.email) : "Usuário usado para entrar no Keepy")}</small></div></div>
  </section>
  <form class="card sec" id="frmUser" novalidate>
    <h2>Seus dados no Keepy</h2>
    <div class="field"><label for="fApelido">Como quer ser chamado</label><input id="fApelido" maxlength="40" value="${esc(state.cfg.apelido||"")}" placeholder="${esc(((me.name||"").split(" ")[0])||"Seu nome")}"><span class="hint">Aparece na saudação da Visão geral.</span></div>
    <div class="field"><label for="fSaldoIni">Saldo inicial em caixa (R$)</label><input id="fSaldoIni" inputmode="decimal" value="${br2(Number(state.cfg.saldoInicial)||0)}"><span class="hint">Quanto você tinha na conta corrente quando começou a usar o Keepy. Não inclua investimentos.</span></div>
    <div class="field"><label for="fResIni">Reservas iniciais (R$)</label><input id="fResIni" inputmode="decimal" value="${(Number(state.cfg.reservaInicial)||0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}"><span class="hint">Quanto você já tinha investido quando começou a usar o Keepy. As aplicações e resgates lançados somam a esse valor.</span></div>
    <div class="err" id="uerr" hidden></div>
    <div class="actions"><button class="btn primary" type="submit" id="uSave">Salvar alterações</button></div>
  </form>
  <section class="card sec">
    <h2>Aparência</h2>
    <div class="field"><label>O Keepy sempre abre no modo</label>
      <div class="seg seg3">${[["light","Claro"],["dark","Escuro"],["","Automático"]].map(([v,n])=>`<button type="button" data-tema="${v}" aria-pressed="${(state.cfg.tema||"")===v}">${n}</button>`).join("")}</div>
      <span class="hint">Automático segue o modo do seu aparelho. O botão no topo muda a qualquer momento, só até você fechar o app.</span></div>
  </section>
  <form class="card sec" id="frmSenha" novalidate>
    <h2>Trocar senha</h2>
    <div class="grid2">
      <div class="field" style="grid-column:1/-1"><label for="sAtual">Senha atual</label><input id="sAtual" type="password" autocomplete="current-password"></div>
      <div class="field"><label for="sNova">Nova senha</label><input id="sNova" type="password" autocomplete="new-password"></div>
      <div class="field"><label for="sConf">Repita a nova senha</label><input id="sConf" type="password" autocomplete="new-password"></div>
    </div>
    <div class="err" id="sErr" hidden></div>
    <div class="actions"><button class="btn primary" type="submit" id="sGo">Trocar senha</button></div>
  </form>
  <form class="card sec" id="frmOrc" novalidate>
    <h2>Orçamento por categoria</h2>
    <p class="muted" style="font-size:14px">Quanto das entradas de cada mês você se permite gastar em cada categoria. Deixe vazio as que não quer acompanhar.</p>
    ${(()=>{ const o=state.cfg.orcamento||{}, ent=somar(doMes(ym(todayStr())),"receita",i=>!isInv(i)); const cs=catsDe("despesa").filter(c=>!c.guardar); const tot=cs.reduce((a,c)=>a+(Number(o[c.nome])||0),0);
      return `<div class="orccfg">${cs.map(c=>`<label class="orccfgrow"><span>${esc(c.nome)}</span><span class="orcin"><input inputmode="numeric" data-orccat="${esc(c.nome)}" value="${Number(o[c.nome])||""}" placeholder="—"><i>%</i></span><small data-orcval="${esc(c.nome)}">${o[c.nome]? fmt(ent*Number(o[c.nome])/100) : ""}</small></label>`).join("")}</div>
      <div class="orctot" data-orcent="${ent}"><span>Total orçado</span><b id="orcTotPct" class="${tot>100?"neg":""}">${tot}% das entradas</b><small id="orcTotVal">${fmt(ent*tot/100)} este mês</small></div><div class="err" id="orcErr" hidden></div>`; })()}
    <div class="actions"><button class="btn primary" type="submit">Salvar orçamento</button></div>
  </form>
  <section class="card sec">
    <h2>Seus registros</h2>
    <table class="dre reg"><tbody>
      <tr><td>Lançamentos</td><td><b>${state.items.length}</b></td></tr>
      <tr><td>Meios de pagamento</td><td><b>${meiosLista().length}</b></td></tr>
      <tr><td>Em aberto</td><td><b>${state.items.filter(i=>!i.pago).length}</b></td></tr>
      <tr><td>Categorias</td><td><b>${catsDe("despesa").length} de saídas · ${catsDe("receita").length} de entradas</b></td></tr>
      <tr><td>Período</td><td><b>${meses.length? mf(meses[0])+" a "+mf(meses[meses.length-1]) : "—"}</b></td></tr>
    </tbody></table>
  </section>`;
}
const nLanc = n => n===1? "1 lançamento" : `${n} lançamentos`;
function cfgCats(){
  const tipo=state.catTipo, list=catsDe(tipo), salvas=new Set(catsSalvas(tipo).map(c=>c.nome));
  const uso=nome=>{ const its=state.items.filter(i=>i.tipo===tipo&&i.categoria===nome); return [its.length, its.reduce((a,i)=>a+i.valor,0)]; };
  const sT=(k,t)=>`<button type="button" data-cattipo="${k}" aria-pressed="${tipo===k}">${t}</button>`;
  const flags=c=>`${c.dia1?`<span class="pill open">Dia 1º</span>`:""}${c.guardar?`<span class="pill ok">Investimento</span>`:""}${salvas.has(c.nome)?"":`<span class="pill ex">fora da lista</span>`}`;
  const checks=(c,pfx)=> tipo!=="despesa"? "" : `
      <label class="check"><input type="checkbox" id="${pfx}Dia1" ${c.dia1?"checked":""}> Sempre no dia 1º do mês</label>
      <span class="hint" style="margin-top:-6px">Bom para assinaturas e seguros. Vale para os próximos lançamentos.</span>
      <label class="check"><input type="checkbox" id="${pfx}Guardar" ${c.guardar?"checked":""}> Categoria de investimento</label>
      <span class="hint" style="margin-top:-6px">Os lançamentos dela são aplicações ou resgates: não contam como saída nem como renda e movem o valor entre o caixa e as reservas.</span>`;
  const linha=(c,idx)=>{
    const [n,v]=uso(c.nome), trav=catTravada(tipo,c.nome), nG=Math.max(usoGrupo(tipo,c.nome),n);
    if(state.editCat===c.nome && trav){
      return `<form class="tedit" id="frmCatEd" data-nome="${esc(c.nome)}" data-trav="1" novalidate>
        <div class="field"><label for="fCatNome">Nome da categoria</label><input id="fCatNome" maxlength="40" value="${esc(c.nome)}" disabled>
        <span class="hint">🔒 ${nG===1?"Há 1 lançamento":`Há ${nG} lançamentos`} de vocês nesta categoria. Por isso ela não pode ser renomeada, excluída nem mudar de tipo.</span></div>
        ${tipo!=="despesa"? "" : `<label class="check"><input type="checkbox" id="edDia1" ${c.dia1?"checked":""}> Sempre no dia 1º do mês</label>
        <label class="check"><input type="checkbox" id="edGuardar" ${c.guardar?"checked":""} disabled> Categoria de investimento</label>`}
        <div class="err" id="ceerr" hidden></div>
        <div class="actions"><button type="button" class="btn sm" data-catcancel="1">Cancelar</button>${tipo==="despesa"?`<button type="submit" class="btn primary sm" id="ceSave">Salvar categoria</button>`:""}</div>
      </form>`;
    }
    if(state.editCat===c.nome){
      const outras=list.filter(x=>x.nome!==c.nome);
      return `<form class="tedit" id="frmCatEd" data-nome="${esc(c.nome)}" novalidate>
        <div class="field"><label for="fCatNome">Nome da categoria</label><input id="fCatNome" maxlength="40" value="${esc(c.nome)}">${n?`<span class="hint">Ao renomear, ${n===1?"o lançamento desta categoria muda":`os ${n} lançamentos desta categoria mudam`} junto.</span>`:""}</div>
        ${checks(c,"ed")}
        <div class="err" id="ceerr" hidden></div>
        <div class="actions"><button type="button" class="btn sm" data-catcancel="1">Cancelar</button><button type="submit" class="btn primary sm" id="ceSave">Salvar categoria</button></div>
        <div class="sec" style="border-top:1px solid var(--line);padding-top:12px;gap:8px">
          ${n? `<div class="field"><label for="fCatDest">Para excluir, mova ${n===1?"o lançamento":`os ${n} lançamentos`} para</label><select id="fCatDest">${outras.map(o=>`<option>${esc(o.nome)}</option>`).join("")}</select></div>` : ""}
          <div class="actions"><button type="button" class="btn sm danger" id="catDel" ${list.length<2?"disabled":""}>${n?"Mover e excluir categoria":"Excluir categoria"}</button></div>
        </div>
      </form>`;
    }
    return `<div class="trow"><div class="info"><b style="font-weight:600">${esc(c.nome)}</b><small>${state.catGrupo? `${nG} ${nG===1?"lançamento":"lançamentos"} de vocês${trav?" · 🔒":""}` : `${n} ${n===1?"lançamento":"lançamentos"}${v?` · ${fmt(v)}`:""}`}</small>${(c.dia1||c.guardar||!salvas.has(c.nome))?`<div style="display:flex;gap:4px;flex-wrap:wrap">${flags(c)}</div>`:""}</div>
      <div class="acts"><button type="button" class="btn sm" data-catmove="${idx}" data-dir="-1" aria-label="Subir ${esc(c.nome)}" ${idx===0?"disabled":""}>↑</button><button type="button" class="btn sm" data-catmove="${idx}" data-dir="1" aria-label="Descer ${esc(c.nome)}" ${idx===list.length-1?"disabled":""}>↓</button>${n?`<button type="button" class="btn sm" data-catver="${esc(c.nome)}">Ver</button>`:""}<button type="button" class="btn sm" data-catedit="${esc(c.nome)}">Editar</button></div></div>`;
  };
  return `<div class="seg">${sT("despesa","Saídas")}${sT("receita","Entradas")}</div>
  <form class="card sec" id="frmCat" novalidate>
    <h2>Nova categoria de ${tipo==="despesa"?"saída":"entrada"}</h2>
    <div class="field"><label for="fCatNova">Nome</label><input id="fCatNova" maxlength="40" placeholder="${tipo==="despesa"?"Ex.: Pets, Presentes, Academia":"Ex.: Aluguel recebido, Vendas"}"></div>
    ${checks({},"nv")}
    <div class="err" id="cerr" hidden></div>
    <div class="actions"><button class="btn primary" type="submit" id="cSave">Adicionar categoria</button></div>
  </form>
  <section class="sec">
    <div class="sechead"><h2>Categorias de ${tipo==="despesa"?"saídas":"entradas"}</h2><span class="label">${list.length}</span></div>
    <p class="muted" style="font-size:13.5px">A ordem desta lista é a mesma do formulário de lançamento.</p>
    ${state.catGrupo? `<div class="banner"><span>Esta lista é <b>compartilhada</b> com as contas vinculadas à sua. Qualquer um pode criar e reordenar categorias. As que já têm lançamentos (🔒) não podem ser renomeadas nem excluídas.</span></div>` : ""}
    <div class="list">${list.map(linha).join("")}</div>
  </section>`;
}
/* ---------- patrimônio somado e vínculos entre contas ---------- */
// Cada conta publica só os totais (caixa e reservas) para quem estiver ligada a ela. Os lançamentos continuam privados.
let resumoTimer=null; const r2=v=>Math.round((Number(v)||0)*100)/100;
function publicarResumoLogo(){ if(state.readOnly || !state.db || !itensOk || !cfgOk) return; clearTimeout(resumoTimer); resumoTimer=setTimeout(publicarResumo,2500); }
function aplicadoNoMes(k){ return state.items.filter(i=>isInv(i) && movOf(i)!=="rendimento" && i.pago && ym(i.dataPagamento||i.vencimento)===k).reduce((a,i)=>a+sinalRes(i),0); }
async function publicarResumo(){
  if(state.readOnly || !state.db) return;
  const hoje=todayStr(), r={caixa:r2(caixaHoje()), reservas:r2(reservaHoje()), aplicadoMes:r2(aplicadoNoMes(ym(hoje))), mes:ym(hoje), saidas:saidasPorMes(ym(hoje))};
  const ant=state.resumoSalvo||{};
  if(["caixa","reservas","aplicadoMes","mes"].every(k=>ant[k]===r[k]) && JSON.stringify(ant.saidas||{})===JSON.stringify(r.saidas) && String(ant.em||"").slice(0,10)===hoje) return;
  try{ await state.db.doc(state.base+"/resumo").set({...r, em:new Date().toISOString()}); }catch(_){ }
}
// Só os totais de saída por categoria (sem os lançamentos), de 3 meses antes a 3 meses depois.
function saidasPorMes(k0){
  const out={};
  for(let d=-3; d<=3; d++){ const k=addMonths(k0,d), G=resumoDe(doMes(k)).G.filter(([,v])=>v>0); if(G.length) out[k]=Object.fromEntries(G.map(([c,v])=>[c||"Sem categoria", r2(v)])); }
  return out;
}
async function carregarPatrimonio(){
  try{ const {data,error}=await sb.rpc("keepy_patrimonio"); if(error) throw error; state.patr=data||[]; }catch(_){ state.patr=state.patr||[]; }
  if(state.vendo){ const r=state.patr.find(x=>x.user_id===state.vendo.uid); state.vendo.nome = r? primeiroNome(r) : ""; state.vendo.negado = !(r&&r.pode_ver); }
  if(state.loaded) render();
}
const primeiroNome = r => ((r.nome||"").trim().split(" ")[0]) || r.usuario || "";
function quadroPatrimonio(){
  const lista=state.patr||[];
  if(state.vendo || lista.length<2) return "";
  const hoje=todayStr(), mesHoje=ym(hoje);
  const pessoas=lista.map(r=>{
    if(r.voce) return {r, nome:nomeExibido()||primeiroNome(r), caixa:caixaHoje(), res:reservaHoje(), apl:aplicadoNoMes(mesHoje), em:hoje, ok:true};
    const z=r.resumo||{};
    return {r, nome:primeiroNome(r), caixa:Number(z.caixa)||0, res:Number(z.reservas)||0, apl: z.mes===mesHoje? Number(z.aplicadoMes)||0 : 0, em:String(z.em||"").slice(0,10), ok:!!r.resumo};
  }).sort((a,b)=>(b.r.voce-a.r.voce)||a.nome.localeCompare(b.nome));
  const cx=pessoas.reduce((a,p)=>a+p.caixa,0), rs=pessoas.reduce((a,p)=>a+p.res,0);
  const dt=d=>d? d.split("-").reverse().slice(0,2).join("/") : "";
  const nota=p=> p.r.voce? "Você" : !p.ok? "ainda não abriu o Keepy" : p.apl>0? `+ ${fmt(p.apl)} aplicados no mês` : p.apl<0? `− ${fmt(-p.apl)} resgatados no mês` : p.em && p.em<hoje? `atualizado em ${dt(p.em)}` : p.r.pode_ver? "você acompanha" : "só os totais";
  const sem=v=>`<span class="mv">${fmt(v).replace("R$","").trim()}</span>`;
  const linha=(p,i)=>`<div class="pr"><span class="av c${i%5}">${esc((p.nome||"?")[0].toUpperCase())}</span><div class="grow"><b>${esc(p.nome)}</b><small>caixa ${sem(p.caixa)} · reservas ${sem(p.res)}</small></div><div class="v"><b>${fmt(p.caixa+p.res)}</b><small>${nota(p)}</small></div></div>`;
  const ver=pessoas.filter(p=>p.r.pode_ver).map(p=>`<button type="button" class="parcver" data-verconta="${esc(p.r.user_id)}">Ver as finanças de ${esc(p.nome)}</button>`).join("");
  return `<section class="card sec patr">
    <div class="sechead"><h2>Patrimônio somado</h2><span class="label">caixa + reservas</span></div>
    <div class="tot ${cx+rs<0?"neg":""}">${fmt(cx+rs)}</div>
    <div class="kp"><div><small>Caixa</small><b>${fmt(cx)}</b></div><div><small>Reservas</small><b>${fmt(rs)}</b></div></div>
    ${pessoas.map(linha).join("")}
    ${ver}
  </section>`;
}
const CORES_PESSOA=["#0E6A4E","#E0A526","#3E8EC9","#C8553D","#7A5CC4"];
function quadroSaidasJuntos(){
  const lista=state.patr||[];
  if(state.vendo || lista.length<2) return "";
  const k=state.month, mesNome=nomeMes(k).split(" de ")[0];
  const pessoas=lista.map(r=>({r, nome: r.voce? (nomeExibido()||primeiroNome(r)) : primeiroNome(r),
    cats: r.voce? Object.fromEntries(resumoDe(doMes(k)).G) : (((r.resumo||{}).saidas||{})[k]||{}) })).sort((a,b)=>(b.r.voce-a.r.voce)||a.nome.localeCompare(b.nome));
  pessoas.forEach((p,i)=>{ p.cor=CORES_PESSOA[i%CORES_PESSOA.length]; p.tot=Object.values(p.cats).reduce((a,v)=>a+(Number(v)||0),0); });
  const nomes=[...new Set(pessoas.flatMap(p=>Object.keys(p.cats)))];
  const cats=nomes.map(c=>({c, vs:pessoas.map(p=>Number(p.cats[c])||0)})).map(x=>({...x, t:x.vs.reduce((a,v)=>a+v,0)})).filter(x=>x.t>0).sort((a,b)=>b.t-a.t);
  const total=cats.reduce((a,x)=>a+x.t,0), aberta=!!state.juntoAberto;
  const head=`<button type="button" class="parchead" data-juntotoggle="1" aria-expanded="${aberta}"><span class="ph"><h2>Saídas de vocês</h2><span class="label">${esc(mesNome)}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
  if(!total) return `<section class="card sec anelsec junto">${head}<div class="empty">Nenhuma saída de vocês em ${esc(mesNome)}.</div></section>`;
  const split=`<div class="jsplit">${pessoas.map(p=>p.tot? `<i style="flex:${p.tot};background:${p.cor}"></i>` : "").join("")}</div>
    <div class="jt">${pessoas.map(p=>`<span><i style="background:${p.cor}"></i>${esc(p.nome)} <b>${fmt(p.tot)}</b></span>`).join("")}</div>`;
  const top=cats.slice(0,7), resto=cats.slice(7).reduce((a,x)=>a+x.t,0), fat=[...top.map(x=>[x.c,x.t]), ...(resto? [["Outros",resto]] : [])];
  const R=56, C=2*Math.PI*R; let acc=0;
  const arcos=fat.map(([c,v],i)=>{ const f=v/total, len=Math.max(0,f*C-1.5); const a=`<circle cx="70" cy="70" r="${R}" fill="none" stroke="${CORES_ANEL[i%CORES_ANEL.length]}" stroke-width="15" stroke-dasharray="${len} ${C-len}" stroke-dashoffset="${-acc*C}" transform="rotate(-90 70 70)"/>`; acc+=f; return a; }).join("");
  const svg=`<svg viewBox="0 0 140 140" class="anel" role="img" aria-label="Saídas de vocês por categoria">${arcos}<text x="70" y="63" text-anchor="middle" class="anel-l">Saídas</text><text x="70" y="80" text-anchor="middle" class="anel-v">${esc(fmt(total).replace(/,\d\d$/,""))}</text></svg>`;
  const leg=`<div class="anel-leg">${fat.map(([c,v],i)=>`<div><i style="background:${CORES_ANEL[i%CORES_ANEL.length]}"></i><span>${esc(c)}</span><b>${Math.round(v/total*100)}%</b></div>`).join("")}</div>`;
  const mx=cats[0].t;
  const lista2=`<div class="jlist">${cats.map(x=>`<div class="jr"><div class="t"><span>${esc(x.c)}</span><b>${fmt(x.t)}</b></div><div class="trk" style="width:${(x.t/mx*100).toFixed(1)}%">${x.vs.map((v,i)=>v? `<i style="flex:${v};background:${pessoas[i].cor}"></i>` : "").join("")}</div><small>${x.vs.map((v,i)=>v? `${esc(pessoas[i].nome)} ${fmt(v)}` : "").filter(Boolean).join(" · ")}</small></div>`).join("")}</div>`;
  const velho=pessoas.filter(p=>!p.r.voce && (!p.r.resumo || !(p.r.resumo.saidas)));
  return `<section class="card sec anelsec junto${aberta?" aberta":""}">${head}${split}<div class="anelbox" data-juntotoggle="1">${svg}${leg}</div>${aberta? lista2 : `<button type="button" class="parcver" data-juntotoggle="1">Ver por categoria e por pessoa</button>`}${velho.length? `<small class="muted" style="display:block;font-size:12.5px;margin-top:6px">${velho.map(p=>esc(p.nome)).join(", ")} ainda não abriu a versão nova do Keepy; as saídas aparecem depois disso.</small>` : ""}</section>`;
}
async function carregarVinculos(){
  const {data,error}=await sb.from("vinculos").select("id,tipo,a,b,b_ve_soma,criado_em").order("criado_em");
  state.vinculos = error? (state.vinculos||[]) : (data||[]);
  if(state.tab==="config" && state.cfgTab==="acessos") render();
}
function cfgVinculos(){
  const us=state.acessos||[], nm=id=>{ const u=us.find(x=>x.id===id); return u? (u.nome||usuarioDe(u.email)) : "Conta removida"; };
  const idx=id=>Math.max(0,us.findIndex(x=>x.id===id));
  const av=id=>`<span class="av c${idx(id)%5}">${esc(nm(id)[0].toUpperCase())}</span>`;
  const vs=state.vinculos||[];
  const ed=state.vnEdit && state.vnEdit!=="novo"? vs.find(v=>v.id===state.vnEdit) : null;
  const tipo=ed? ed.tipo : (state.vnTipo||"supervisao");
  const opts=sel=>us.map(u=>`<option value="${u.id}" ${u.id===sel?"selected":""}>${esc(u.nome||usuarioDe(u.email))}</option>`).join("");
  const form=`<form id="frmVinculo" data-tipo="${tipo}" data-id="${ed?ed.id:""}" novalidate class="acsenha">
    <div class="field"><label>Tipo</label>
      <label class="vopt"><input type="radio" name="vnTipo" value="supervisao" ${tipo==="supervisao"?"checked":""}><span><b>Supervisão</b><small>Uma pessoa acompanha as finanças da outra, somente leitura. Ex.: pai e filho, casal.</small></span></label>
      <label class="vopt" style="margin-top:8px"><input type="radio" name="vnTipo" value="conectado" ${tipo==="conectado"?"checked":""}><span><b>Contas conectadas</b><small>As duas pessoas veem só o Patrimônio somado (caixa + reservas). Ninguém vê os lançamentos da outra.</small></span></label>
    </div>
    <div class="field"><label for="vnA"><span class="so-sup">Quem supervisiona</span><span class="so-con">Pessoa 1</span></label><select id="vnA">${opts(ed? ed.a : state.uid)}</select></div>
    <div class="field"><label for="vnB"><span class="so-sup">Quem é supervisionado</span><span class="so-con">Pessoa 2</span></label><select id="vnB"><option value="">Escolha…</option>${opts(ed? ed.b : "")}</select></div>
    <label class="vck so-sup"><input type="checkbox" id="vnSoma" ${ed&&ed.b_ve_soma?"checked":""}><span>A pessoa supervisionada também vê o Patrimônio somado</span></label>
    <div class="err" id="vnErr" hidden></div>
    <div class="actions">${ed?`<button class="btn" type="button" data-vncancel="1">Cancelar</button>`:""}<button class="btn primary" type="submit" id="vnGo">${ed?"Salvar vínculo":"Criar vínculo"}</button></div>
  </form>`;
  const card=v=>`<div class="vin">
    <span class="vtag ${v.tipo==="supervisao"?"s":"c"}">${v.tipo==="supervisao"?"Supervisão":"Contas conectadas"}</span>
    <div class="pp">${av(v.a)}${esc(nm(v.a))} <span class="ar">${v.tipo==="supervisao"?"→":"↔"}</span> ${av(v.b)}${esc(nm(v.b))}</div>
    <small>${v.tipo==="supervisao"? `${esc(nm(v.a))} vê as finanças de ${esc(nm(v.b))} (somente leitura).${v.b_ve_soma? ` ${esc(nm(v.b))} também vê o Patrimônio somado.` : ""}` : "As duas pessoas veem o Patrimônio somado. Os lançamentos de cada uma continuam privados."}</small>
    ${state.vnEdit===v.id? form : `<div class="actions"><button type="button" class="btn sm" data-vnedit="${v.id}">Editar</button><button type="button" class="btn sm danger" data-vnrem="${v.id}">Desfazer vínculo</button></div>`}
  </div>`;
  return `<section class="card sec">
    <div class="sechead"><h2>Vínculos entre contas</h2><button type="button" class="btn sm ${state.vnEdit==="novo"?"":"primary"}" id="vnNovoBtn">${state.vnEdit==="novo"?"Cancelar":"+ Novo vínculo"}</button></div>
    <p class="muted" style="font-size:14px">Você decide quem acompanha quem. Só o administrador cria, muda ou desfaz vínculos, e as pessoas não recebem aviso.</p>
    ${state.vnEdit==="novo"? form : ""}
    ${!state.vinculos? `<p class="muted">${us.length?"Carregando…":""}</p>` : vs.length? `<div class="aclist">${vs.map(card).join("")}</div>` : state.vnEdit==="novo"? "" : `<p class="muted" style="font-size:14px">Nenhum vínculo ainda.</p>`}
  </section>`;
}
async function salvarVinculo(f){
  const er=$("vnErr"), b=$("vnGo"), tipo=f.dataset.tipo, a=$("vnA").value, bb=$("vnB").value, soma=tipo==="supervisao" && $("vnSoma").checked;
  er.hidden=true; const falha=t=>{ er.textContent=t; er.hidden=false; };
  if(!a || !bb) return falha("Escolha as duas pessoas.");
  if(a===bb) return falha("Escolha duas pessoas diferentes.");
  b.disabled=true;
  const reg={tipo, a, b:bb, b_ve_soma:soma};
  const {error} = f.dataset.id? await sb.from("vinculos").update(reg).eq("id",f.dataset.id) : await sb.from("vinculos").insert(reg);
  if(error){ b.disabled=false; return falha(error.code==="23505"? "Essas duas pessoas já têm um vínculo. Edite o que já existe." : "Não foi possível salvar agora."); }
  state.vnEdit=null; toast(f.dataset.id? "Vínculo atualizado" : "Vínculo criado"); await carregarVinculos(); carregarPatrimonio();
}
async function removerVinculo(btn){
  if(!btn.dataset.armed){ btn.dataset.armed="1"; btn.classList.add("armed"); btn.textContent="Confirmar: desfazer"; return; }
  btn.disabled=true;
  const {error}=await sb.from("vinculos").delete().eq("id",btn.dataset.vnrem);
  if(error){ toast("Não foi possível desfazer agora."); btn.disabled=false; return; }
  toast("Vínculo desfeito"); await carregarVinculos(); carregarPatrimonio();
}

/* ---------- acessos (administrador) ---------- */
async function chamaAcessos(body){
  const {data, error} = await sb.functions.invoke("acessos", {body});
  if(error){ let det={}; try{ det=await error.context.json(); }catch(_){ } return {erro: det.erro||"falha"}; }
  return data||{};
}
async function carregarAcessos(){
  state.acCarregando=true; render();
  carregarVinculos();
  const r=await chamaAcessos({acao:"listar"});
  state.acCarregando=false; state.acErro = r.erro? "Não foi possível carregar os acessos agora." : ""; if(r.erro) conferirSessao(); if(!r.erro) state.acessos=r.usuarios||[];
  if(state.tab==="config" && state.cfgTab==="acessos") render();
}
async function abrirRelatorios(id){
  if(state.acRelId===id){ state.acRelId=null; render(); return; }
  state.acRelId=id; state.acRels=null; state.acSenhaId=null; render();
  const {data, error} = await sb.storage.from("relatorios").list(id, {limit:200, sortBy:{column:"name", order:"desc"}});
  if(state.acRelId!==id) return;
  state.acRels = error? [] : (data||[]).filter(f=>/^\d{4}-\d{2}\.pdf$/.test(f.name)).map(f=>({k:f.name.slice(0,7)}));
  render();
}
async function baixarRelatorio(btn){
  const [id,k]=btn.dataset.acpdf.split("|"), u=(state.acessos||[]).find(x=>x.id===id);
  btn.disabled=true; const t=btn.textContent; btn.textContent="Abrindo…";
  try{
    const {data, error} = await sb.storage.from("relatorios").download(`${id}/${k}.pdf`);
    if(error||!data) throw 0;
    const nm=cap1(nomeMes(k)), quem=(u&&(u.nome||usuarioDe(u.email)))||"";
    await salvarArquivo(`Keepy – ${quem? quem+" – " : ""}${nm}.pdf`, new Blob([data],{type:"application/pdf"}));
  }catch(e){ if(!(e&&e.code==="declined")) toast("Não foi possível abrir o relatório agora."); }
  btn.disabled=false; btn.textContent=t;
}
async function removerAcesso(btn){
  const id=btn.dataset.acrem, u=(state.acessos||[]).find(x=>x.id===id); if(!u) return;
  if(!btn.dataset.armed){ btn.dataset.armed="1"; btn.classList.add("armed"); btn.textContent="Confirmar: remover e apagar dados"; return; }
  btn.disabled=true; btn.textContent="Removendo…";
  const r=await chamaAcessos({acao:"remover", id});
  if(r.erro){ toast("Não foi possível remover agora."); btn.disabled=false; return; }
  state.acOk=`Acesso de <b>${esc(u.nome||usuarioDe(u.email))}</b> removido, junto com os lançamentos dessa pessoa.`; carregarAcessos();
}
function cfgAcessos(){
  const lista=state.acessos;
  const dt=s=>s? new Date(s).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric"}) : "";
  const card=u=>`<div class="accard">
    <div class="achead"><div><b>${esc(u.nome||usuarioDe(u.email))}</b>${u.voce?` <span class="pill ok">Você</span>`:""}${u.admin&&!u.voce?` <span class="pill ok">Administrador</span>`:""}<small>usuário: ${esc(usuarioDe(u.email))}</small></div></div>
    <small class="muted">${u.pendente? "Aguardando o primeiro acesso" : u.ultimoAcesso? `Último acesso em ${dt(u.ultimoAcesso)}` : "Ainda não entrou"} · ${u.lancamentos} ${u.lancamentos===1?"lançamento":"lançamentos"} · desde ${dt(u.criadoEm)}</small>
    ${u.voce? "" : `<div class="actions"><button type="button" class="btn sm" data-acrel="${u.id}" aria-expanded="${state.acRelId===u.id}">${state.acRelId===u.id?"Esconder relatórios":"Relatórios"}</button><button type="button" class="btn sm" data-acsenha="${u.id}">${state.acSenhaId===u.id?"Cancelar":"Redefinir senha"}</button>${u.admin? "" : `<button type="button" class="btn sm danger" data-acrem="${u.id}">Remover acesso</button>`}</div>`}
    ${state.acRelId===u.id? `<div class="acsenha">${!state.acRels? `<small class="muted">Carregando…</small>` : !state.acRels.length? `<small class="muted">Nenhum mês fechado ainda.</small>` : state.acRels.map(r=>`<div class="relrow"><span>${esc(cap1(nomeMes(r.k)))}</span><button type="button" class="btn sm" data-acpdf="${u.id}|${r.k}">Abrir PDF</button></div>`).join("")}</div>` : ""}
    ${state.acSenhaId===u.id? `<form id="frmAcSenha" data-id="${u.id}" novalidate class="acsenha">
      <div class="field"><label for="asSenha">Nova senha provisória</label><input id="asSenha" autocomplete="off" autocapitalize="none" placeholder="Mínimo 6 caracteres"></div>
      <div class="err" id="asErr" hidden></div>
      <div class="actions"><button type="submit" class="btn primary sm" id="asGo">Salvar senha provisória</button></div>
    </form>` : ""}
  </div>`;
  return `${state.acOk? `<div class="banner"><span>${state.acOk}</span></div>` : ""}
  <section class="card sec">
    <div class="sechead"><h2>Acessos</h2><button type="button" class="btn sm ${state.acNovo?"":"primary"}" id="acNovoBtn">${state.acNovo?"Cancelar":"+ Novo acesso"}</button></div>
    <p class="muted" style="font-size:14px">Quem tem acesso ao Keepy. Cada pessoa vê só os próprios lançamentos.</p>
    ${state.acNovo? `<form id="frmAcesso" novalidate class="acsenha">
      <div class="field"><label for="acNome">Nome</label><input id="acNome" maxlength="60" autocomplete="off"></div>
      <div class="grid2">
        <div class="field"><label for="acUser">Usuário</label><input id="acUser" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="Ex.: raquel"></div>
        <div class="field"><label for="acSenha">Senha provisória</label><input id="acSenha" autocomplete="off" autocapitalize="none" placeholder="Mínimo 6 caracteres"></div>
      </div>
      <span class="hint">No primeiro acesso, a pessoa troca a senha provisória por uma só dela.</span>
      <div class="err" id="acErr" hidden></div><div class="okmsg" id="acOk" hidden></div>
      <div class="actions"><button class="btn primary" type="submit" id="acGo">Criar acesso</button></div>
    </form>` : ""}
    ${state.acErro? `<div class="err">${state.acErro}</div>` : ""}
    ${!lista? `<p class="muted">${state.acCarregando?"Carregando…":""}</p>` : `<div class="aclist">${lista.map(card).join("")}</div>`}
  </section>
  ${lista? cfgVinculos() : ""}`;
}
function cfgSair(){
  const me=state.me||{};
  return `<section class="card sec">
    <h2>Sair do Keepy</h2>
    <p>Encerra o acesso neste aparelho. Para entrar de novo, é preciso o usuário e a senha.</p>
    <p class="muted" style="font-size:14px">Seus dados continuam salvos na sua conta${me.email?` (usuário ${esc(usuarioDe(me.email))})`:""}.</p>
    <div class="actions"><button type="button" class="btn danger armed" id="btnSair">Sair do Keepy</button></div>
  </section>`;
}
// Login de verdade (Supabase Auth). Cada conta só enxerga os próprios dados.
const precisaSenha = () => state.auth!=="ok" || !!state.trocarSenha;
const travado = () => precisaSenha();
function lockHTML(){
  if(!state.auth) return `<section class="card lock"><span class="big">Carregando…</span></section>`;
  if(state.auth==="ok" && state.trocarSenha) return `<form class="card lock" id="frmNovaSenha" novalidate style="text-align:left">
    <span class="big">${state.recuperando? "Crie uma nova senha" : "Crie a sua senha"}</span>
    <p style="margin:0">${state.recuperando? "Escolha a nova senha da sua conta." : "Este é o seu primeiro acesso. Troque a senha provisória por uma só sua."}</p>
    ${state.recuperando || senhaDoLogin? "" : `<div class="field" style="width:100%"><label for="nsAtual">Senha provisória (a que você usou para entrar)</label><input id="nsAtual" type="password" autocomplete="current-password"></div>`}
    <div class="field" style="width:100%"><label for="nsNova">Nova senha</label><input id="nsNova" type="password" autocomplete="new-password"></div>
    <div class="field" style="width:100%"><label for="nsConf">Repita a nova senha</label><input id="nsConf" type="password" autocomplete="new-password"></div>
    <div class="err" id="nsErr" hidden></div>
    <div class="actions" style="width:100%"><button class="btn primary" type="submit" id="nsGo">Salvar senha</button></div>
  </form>`;
  return `<form class="card lock" id="frmLogin" novalidate style="text-align:left">
    <span class="big">Entrar no Keepy</span>
    <div class="field" style="width:100%"><label for="lgUser">Usuário</label><input id="lgUser" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(usuarioDe(state.ultimoEmail||""))}"></div>
    <div class="field" style="width:100%"><label for="lgPass">Senha</label><input id="lgPass" type="password" autocomplete="current-password"></div>
    <div class="err" id="lgErr" hidden></div>
    <div class="okmsg" id="lgOk" hidden></div>
    <div class="actions" style="width:100%"><button class="btn primary" type="submit" id="lgGo">Entrar</button></div>
    <button type="button" class="linkbtn" id="lgEsqueci">Esqueci minha senha</button>
  </form>`;
}

function render(){
  const [y,m]=state.month.split("-").map(Number);
  $("mLabel").textContent = new Date(y,m-1,1).toLocaleDateString("pt-BR",{month:"short",year:"numeric"}).replace(".","").replace(" de "," ");
  document.querySelectorAll(".tab").forEach(t=>t.setAttribute("aria-selected", t.dataset.tab===state.tab));
  document.body.classList.toggle("locked", travado());
  document.body.classList.toggle("incfg", state.tab==="config" && !travado());
  if(state.tab!=="lanc" || travado()) state.sel=null;
  $("fab").hidden = state.readOnly || !state.db || state.tab==="config" || travado() || !!state.sel;
  renderSelBar();
  if(travado()){ closeSheet(); $("main").innerHTML=lockHTML(); const u=$("lgUser"), pw=$("lgPass"); if(u&&pw&&!document.activeElement.closest?.("#frmLogin")&&matchMedia("(min-width:600px)").matches) (u.value?pw:u).focus(); return; }
  if(!state.loaded){ return; }
  if(!state.db){ $("main").innerHTML=`<div class="card empty">Não foi possível carregar seus dados. Verifique a conexão e abra o Keepy de novo.</div>`; return; }
  const ae=document.activeElement, focada = ae && ae.id==="fBusca", pos = focada? ae.selectionStart : 0;
  if(state.vendo && state.tab==="config") state.tab="inicio";
  $("cfgBtn").hidden = !!state.vendo;
  if(state.vendo && state.vendo.negado){ $("main").innerHTML=`<section class="card sec"><h2>Sem acesso</h2><p>Você não tem acesso às finanças dessa pessoa.</p><div class="actions"><button class="btn primary" type="button" data-voltarminhas="1">Voltar às minhas finanças</button></div></section>`; return; }
  $("main").innerHTML = (state.vendo? `<div class="supbar"><span>Você está vendo as finanças de <b>${esc(state.vendo.nome||"outra pessoa")}</b>. Somente leitura.</span><button class="btn sm" type="button" data-voltarminhas="1">Voltar às minhas</button></div>` : "") + (state.tab==="inicio"? viewInicio() : state.tab==="lanc"? viewLanc() : state.tab==="config"? viewConfig() : state.tab==="cartoes"? viewCartoes() : viewRel());
  publicarResumoLogo();
  if(focada && $("fBusca")){ const el=$("fBusca"); el.focus(); try{ el.setSelectionRange(pos,pos); }catch(e){} }
}

// Divide o total da compra em n parcelas; os centavos que sobram vão para a 1ª parcela.
function valorParcelas(total,n){
  const t=Math.round((typeof total==="number"? total : parseFloat(String(total||"").replace(/\./g,"").replace(",",".")))*100)||0;
  const base=Math.floor(t/n), resto=t-base*n;
  return Array.from({length:n},(_,i)=>(base+(i===0?resto:0))/100);
}
/* ---------- atraso ---------- */
const numBR = v => { const n=parseFloat(String(v||"").replace(/[R$\s]/g,"").replace(/\./g,"").replace(",",".")); return isNaN(n)||n<0? 0 : Math.round(n*100)/100; };
const totalAtr = d => Math.round(((Number(d.valorOriginal)||0)+(Number(d.juros)||0)+(Number(d.multa)||0))*100)/100;
async function marcarAtraso(it){
  // Vai para o dia 1º do mês seguinte, com a referência do mês de origem na descrição,
  // para não se confundir com o lançamento do próprio mês (ex.: a conta de luz do mês seguinte).
  const k=addMonths(ym(it.vencimento),1), ref=colL().doc(), refMes=it.refMes||ym(it.vencimento);
  const [ry,rm]=refMes.split("-").map(Number), refTxt=new Date(ry,rm-1,1).toLocaleDateString("pt-BR",{month:"short"}).replace(".","")+"/"+ry;
  const baseDesc=String(it.descricao).replace(/\s*\(ref\. [^)]*\)\s*$/,"");
  const novo={tipo:it.tipo, descricao:`${baseDesc} (ref. ${refTxt})`, refMes, categoria:it.categoria, contato:it.contato||"", meio:it.meio||"", mov:null,
    valor:it.valor, valorOriginal:it.valorOriginal??it.valor, juros:it.juros||0, multa:it.multa||0,
    vencimento:k+"-01", pago:false, dataPagamento:null, origemAtraso:it.id,
    criadoEm:new Date().toISOString(), ordem: typeof it.ordem==="number"? it.ordem : Date.now()};
  await ref.set(novo);
  try{ await colL().doc(it.id).update({emAtraso:true, atrasoPara:ref.id}); }
  catch(e){ try{ await ref.delete(); }catch(_){ } throw e; }
  toast(`${baseDesc} passou para 1º de ${nomeMes(k)}. Lá você pode lançar juros e multa.`);
}
function openAtraso(it){
  if(state.readOnly) return;
  const k=addMonths(ym(it.vencimento),1), mes=nomeMesSo(k), novo=state.items.find(i=>i.id===it.atrasoPara);
  $("sheetRoot").innerHTML=`<div class="sheet-bg" id="sbg"><div class="sheet">
    <div class="sechead"><h2>Em atraso</h2><button type="button" class="iconbtn" id="sx" aria-label="Fechar">✕</button></div>
    <p style="margin:0"><b>${esc(it.descricao)}</b> · ${fmt(it.valor)}</p>
    <p class="muted" style="margin:0;font-size:14px">${it.tipo==="receita"?"Não foi recebido":"Não foi pago"} em ${esc(nomeMesSo(ym(it.vencimento)))} e passou para ${esc(mes)}${novo&&(novo.juros||novo.multa)?`, com ${fmt((novo.juros||0)+(novo.multa||0))} de juros e multa`:""}. Aqui ele fica só como registro e não entra nas contas deste mês.${itemFechado(it)&&novo? ` Como ${esc(nomeMesSo(ym(it.vencimento)))} está fechado, para tirar o lançamento de ${esc(mes)} basta excluí-lo lá.` : ""}</p>
    <div class="err" id="aErr" hidden></div>
    <div class="actions">${novo&&!novo.pago&&!itemFechado(it)? `<button type="button" class="btn danger" id="aDesf">Desfazer atraso</button>`:""}<button type="button" class="btn primary" id="aVer">Ver em ${esc(mes)}</button></div>
  </div></div>`;
  $("sx").onclick=closeSheet; $("sbg").onclick=e=>{ if(e.target.id==="sbg") closeSheet(); };
  $("aVer").onclick=()=>{ closeSheet(); state.month=k; state.tab="lanc"; render(); window.scrollTo(0,0); };
  if($("aDesf")){ let armed=false; $("aDesf").onclick=async()=>{
    if(!armed){ armed=true; $("aDesf").classList.add("armed"); $("aDesf").textContent=`Confirmar: apagar de ${mes} e voltar para cá`; return; }
    $("aDesf").disabled=true;
    try{ await colL().doc(it.id).update({emAtraso:false, atrasoPara:null}); await colL().doc(novo.id).delete(); closeSheet(); toast("Atraso desfeito"); }
    catch(e){ $("aErr").textContent=e&&e.code==="mes_fechado"? "Um dos meses está fechado. Reabra o mês para desfazer." : "Não foi possível desfazer agora."; $("aErr").hidden=false; $("aDesf").disabled=false; }
  }; }
}

/* ---------- formulário ---------- */
function hintRep(it,n){ const k1=addMonths(ym(it.vencimento),1), kn=addMonths(ym(it.vencimento),n); return n===1? `Cria uma cópia em ${nomeMesCurto(k1)}, no mesmo dia.` : `Cria ${n} cópias, de ${nomeMesCurto(k1)} a ${nomeMesCurto(kn)}, no mesmo dia.`; }
function openSheet(it){
  if(state.readOnly) return;
  if(it && itemFechado(it)) return toast(msgFechado(ym(it.vencimento)));
  const novo=!it;
  const d = it? {...it} : {tipo:"despesa",descricao:"",valor:"",categoria:"",vencimento:todayStr(),pago:false,contato:"",meio:meioPadrao(),repetir:1};
  let modoRep="meses", qtdRep=3, repOn=false;
  const prox = it? proximosDaSerie(it) : [];
  const futMeio = it? futurosRelacionados(it) : [];
  let aplicaMeioFut = true;
  if(it) d.mov=movOf(it);
  const atr = !!(it && it.origemAtraso);
  if(atr){ d.valorOriginal=it.valorOriginal??it.valor; d.juros=it.juros||0; d.multa=it.multa||0; const o=todosItens().find(i=>i.id===it.origemAtraso); d.origemMes=o? ym(o.vencimento) : ""; }
  const draw=()=>{
    const inv=!!d.mov;
    const cats = inv? catsInv() : catsDe(d.tipo).filter(c=>d.tipo!=="despesa" || !c.guardar).map(c=>c.nome);
    if(!cats.includes(d.categoria)) d.categoria=cats[0];
    $("sheetRoot").innerHTML=`<div class="sheet-bg" id="sbg"><form class="sheet" id="frm" novalidate>
      <div class="sechead"><h2>${novo?"Novo lançamento":"Editar lançamento"}</h2><button type="button" class="iconbtn" id="sx" aria-label="Fechar">✕</button></div>
      <div class="seg seg3"><button type="button" data-t="receita" aria-pressed="${!inv&&d.tipo==="receita"}">Entrada</button><button type="button" data-t="despesa" aria-pressed="${!inv&&d.tipo==="despesa"}">Saída</button><button type="button" data-t="inv" aria-pressed="${inv}">Investimento</button></div>
      ${inv? `<div class="seg seg3"><button type="button" data-mov="aplicacao" aria-pressed="${d.mov==="aplicacao"}">Aplicação</button><button type="button" data-mov="resgate" aria-pressed="${d.mov==="resgate"}">Resgate</button><button type="button" data-mov="rendimento" aria-pressed="${d.mov==="rendimento"}">Rendimento</button></div>
        <span class="hint" style="margin-top:-6px">${d.mov==="aplicacao"? "Sai do caixa e vai para as reservas em investimento. Não conta como saída." : d.mov==="rendimento"? "O que o investimento rendeu. Soma nas reservas sem passar pelo caixa. Não conta como entrada do mês." : "Sai das reservas em investimento e volta para o caixa. Não conta como renda."}</span>` : ""}
      <div class="field"><label for="fDesc">Descrição</label><input id="fDesc" required maxlength="120" value="${esc(d.descricao)}" placeholder="${inv?"Ex.: Tesouro Selic, CDB, reserva de emergência":d.tipo==="receita"?"Ex.: Salário de outubro":"Ex.: Conta de luz"}"></div>
      <div class="grid2">
        ${atr? `<div class="field"><label for="fVal">Valor original (R$)</label><input id="fVal" inputmode="decimal" value="${String(d.valorOriginal).replace(".",",")}" readonly></div>` : `<div class="field"><label for="fVal">${novo&&(d.repetir||1)>1&&!repOn&&!d.mov? "Valor total (R$)" : "Valor (R$)"}</label><input id="fVal" inputmode="decimal" value="${esc(d.valor===""||d.valor==null? "" : typeof d.valor==="number"? String(d.valor).replace(".",",") : String(d.valor))}" placeholder="0,00"></div>`}
        <div class="field"><label for="fVenc">Data</label><input id="fVenc" type="date" value="${esc(d.vencimento)}"></div>
      </div>
      ${atr? `<div class="grid2">
        <div class="field"><label for="fJuros">Juros (R$)</label><input id="fJuros" inputmode="decimal" value="${d.juros? String(d.juros).replace(".",","):""}" placeholder="0,00"></div>
        <div class="field"><label for="fMulta">Multa (R$)</label><input id="fMulta" inputmode="decimal" value="${d.multa? String(d.multa).replace(".",","):""}" placeholder="0,00"></div>
      </div>
      <span class="hint" id="fTotAtr">Veio atrasado${d.origemMes?` de ${esc(nomeMesSo(it.refMes||d.origemMes))}`:""}. Total: <b>${fmt(totalAtr(d))}</b></span>` : ""}
      <div class="field"><label for="fCat">Categoria</label><select id="fCat">${cats.map(c=>`<option ${c===d.categoria?"selected":""}>${esc(c)}</option>`).join("")}</select>${!inv&&d.tipo==="despesa"&&catInfo("despesa",d.categoria).dia1?`<small style="color:var(--muted);font-size:12.5px">${esc(d.categoria)} fica sempre no dia 1º do mês escolhido.</small>`:""}</div>
      <div class="grid2">
        ${d.mov==="rendimento"? "" : `<div class="field"><label for="fMeio">${inv? (d.mov==="resgate"?"Caiu em":"Saiu de") : d.tipo==="receita"?"Recebido por":"Meio de pagamento"}</label>${meioSelect("fMeio", d.meio||"")}</div>`}
        <div class="field"><label for="fCont">${inv?"Banco ou corretora":d.tipo==="receita"?"De quem":"Para quem"} (opcional)</label><input id="fCont" maxlength="80" value="${esc(d.contato)}"></div>
      </div>
      ${!novo && futMeio.length && (d.meio||"")!==(it.meio||"")? `<label class="check"><input type="checkbox" id="fMeioFut" ${aplicaMeioFut?"checked":""}> Usar ${esc(meioNome(d.meio)||"“Não informado”")} também ${futMeio.length===1?"no próximo lançamento":`nos ${futMeio.length} próximos lançamentos`} ${it.serie?"desta série":"desta compra parcelada"}</label>` : ""}
      ${novo && !(repOn) && !inv ?`<div class="field"><label for="fRep">Parcelas</label><select id="fRep">${Array.from({length:24},(_,k)=>k+1).map(n=>`<option value="${n}" ${n==d.repetir?"selected":""}>${n===1?"À vista":n+"x"}</option>`).join("")}</select><small style="color:var(--muted);font-size:12.5px" id="fRepHint">${(d.repetir||1)>1? `O valor é o total da compra: ${d.repetir}x de <b>${fmt(valorParcelas(d.valor,d.repetir)[0])}</b>. ` : ""}A 1ª parcela fica na data escolhida; as demais, no dia 1º dos meses seguintes.</small></div>`:""}
      ${novo && d.repetir<=1? `<label class="check"><input type="checkbox" id="fRepOn" ${repOn?"checked":""}> Replicar lançamento</label>
        ${!repOn? "" : `<div class="seg segrep"><button type="button" data-rm="meses" aria-pressed="${modoRep==="meses"}">Por meses</button><button type="button" data-rm="rec" aria-pressed="${modoRep==="rec"}">Recorrente</button></div>
          ${modoRep==="meses"? `<div class="field"><label for="fRepM">Copiar para os próximos</label><select id="fRepM">${Array.from({length:24},(_,k)=>k+1).map(n=>`<option value="${n}" ${n===qtdRep?"selected":""}>${n===1?"1 mês":n+" meses"}</option>`).join("")}</select></div>
            <span class="hint" id="repHint">${/^\d{4}-\d{2}-\d{2}$/.test(d.vencimento)? "Além deste, "+hintRep(d,qtdRep).charAt(0).toLowerCase()+hintRep(d,qtdRep).slice(1) : ""}</span>`
          : `<span class="hint">Repete todo mês, no mesmo dia, sem data para acabar. O Keepy mantém os próximos 3 meses lançados e cria os seguintes sozinho.</span>`}`}` : ""}
      ${!novo && prox.length? `<label class="check"><input type="checkbox" id="fAplic"> Aplicar as alterações aos próximos ${prox.length===1?"lançamento":prox.length+" lançamentos"} desta série</label>`:""}
      <label class="check"><input type="checkbox" id="fPago" ${d.pago?"checked":""}> ${inv? ({resgate:"Já resgatado",rendimento:"Já creditado"}[d.mov]||"Já aplicado") : d.tipo==="receita"?"Já recebido":"Já pago"}</label>
      <div class="err" id="ferr" hidden></div>
      ${!novo && podeAtrasar(it)? `<div class="actions"><button type="button" class="btn" id="fAtraso">${it.tipo==="receita"?"Não recebi: marcar em atraso":"Não paguei: marcar em atraso"}</button></div>` : ""}
      <div class="actions">${!novo?`<button type="button" class="btn danger" id="fDel">Excluir</button>`:""}${!novo&&prox.length?`<button type="button" class="btn danger" id="fDelProx">Excluir este e os próximos (${prox.length})</button>`:""}<button class="btn primary" type="submit" id="fSave">${novo?"Salvar lançamento":"Salvar alterações"}</button></div>
      ${novo? "" : `<div class="replic">
        ${it.recorrente? `<span class="flabel">Lançamento recorrente</span>`:""}
        ${it.recorrente? `<span class="hint">↻ Recorrente: repete todo mês e o Keepy mantém os próximos 3 meses lançados.</span>
          <div class="actions"><button type="button" class="btn sm" id="fParar">Parar a recorrência depois deste mês</button></div>`
        : `<label class="check"><input type="checkbox" id="fRepOn" ${repOn?"checked":""}> Replicar lançamento</label>
          ${!repOn? "" : `<div class="seg segrep"><button type="button" data-rm="meses" aria-pressed="${modoRep==="meses"}">Por meses</button><button type="button" data-rm="rec" aria-pressed="${modoRep==="rec"}">Recorrente</button></div>
          ${modoRep==="meses"? `<div class="field"><label for="fRepM">Copiar para os próximos</label><select id="fRepM">${Array.from({length:24},(_,k)=>k+1).map(n=>`<option value="${n}" ${n===qtdRep?"selected":""}>${n===1?"1 mês":n+" meses"}</option>`).join("")}</select></div>
            <span class="hint" id="repHint">${hintRep(it,qtdRep)}</span>`
          : `<span class="hint">Repete todo mês, no mesmo dia, sem data para acabar. O Keepy mantém os próximos 3 meses lançados e cria os seguintes sozinho. Para parar, abra qualquer um deles.</span>`}
          <div class="actions"><button type="button" class="btn sm" id="fReplicar">${modoRep==="meses"?"Replicar":"Tornar recorrente"}</button></div>
          <span class="hint">Usa os dados já salvos deste lançamento. As cópias entram em aberto.</span>`}`}
      </div>`}
    </form></div>`;
    const keep=()=>{ d.descricao=$("fDesc").value; d.valor=$("fVal").value; if(atr){ d.juros=numBR($("fJuros").value); d.multa=numBR($("fMulta").value); d.valor=totalAtr(d).toFixed(2).replace(".",","); } d.vencimento=$("fVenc").value; d.contato=$("fCont").value; d.meio=$("fMeio")? $("fMeio").value : d.meio; d.pago=$("fPago").checked; d.categoria=$("fCat").value; if($("fRep")) d.repetir=Number($("fRep").value); };
    document.querySelectorAll(".seg [data-t]").forEach(b=>b.onclick=()=>{ keep(); if(b.dataset.t==="inv"){ d.mov=d.mov||"aplicacao"; d.tipo=tipoDoMov(d.mov); d.repetir=1; } else { d.mov=null; d.tipo=b.dataset.t; } draw(); });
    document.querySelectorAll(".seg [data-mov]").forEach(b=>b.onclick=()=>{ keep(); d.mov=b.dataset.mov; d.tipo=tipoDoMov(d.mov); draw(); });
    if($("fRepOn")) $("fRepOn").onchange=e=>{ keep(); repOn=e.target.checked; draw(); };
    document.querySelectorAll("[data-rm]").forEach(b=>b.onclick=()=>{ keep(); modoRep=b.dataset.rm; draw(); });
    if($("fRep")) $("fRep").onchange=()=>{ keep(); draw(); };
    if($("fRepHint") && (d.repetir||1)>1) $("fVal").oninput=()=>{ const v=valorParcelas($("fVal").value,d.repetir); $("fRepHint").querySelector("b").textContent=fmt(v[0]); };
    ["fJuros","fMulta"].forEach(id=>{ if($(id)) $(id).oninput=()=>{ const j=numBR($("fJuros").value), m=numBR($("fMulta").value); $("fTotAtr").querySelector("b").textContent=fmt(totalAtr({...d,juros:j,multa:m})); }; });
    if($("fAtraso")){ let armed=false; $("fAtraso").onclick=async()=>{ if(!armed){ armed=true; $("fAtraso").classList.add("armed"); $("fAtraso").textContent=`Confirmar: passar para ${nomeMesSo(addMonths(ym(it.vencimento),1))}`; return; } $("fAtraso").disabled=true; try{ await marcarAtraso(it); closeSheet(); }catch(e){ showErr(e); $("fAtraso").disabled=false; } }; }
    if($("fRepM")) $("fRepM").onchange=e=>{ keep(); qtdRep=Number(e.target.value); $("repHint").textContent = novo? "Além deste, "+hintRep(d,qtdRep).charAt(0).toLowerCase()+hintRep(d,qtdRep).slice(1) : hintRep(it,qtdRep); };
    if($("fReplicar")) $("fReplicar").onclick=async()=>{
      const b=$("fReplicar"); b.disabled=true; b.textContent="Replicando…";
      try{
        if(modoRep==="meses"){ const n=await replicar(it,qtdRep); closeSheet(); toast(n? `${n} ${n===1?"cópia criada":"cópias criadas"}` : "Esses meses já tinham este lançamento"); }
        else { await tornarRecorrente(it); closeSheet(); toast("Lançamento agora é recorrente"); }
      }catch(e){ b.disabled=false; b.textContent="Tentar de novo"; showErr(e); }
    };
    if($("fParar")){ let armed=false; $("fParar").onclick=async()=>{
      const n=proximosDaSerie(it).length;
      if(!armed){ armed=true; $("fParar").classList.add("danger","armed"); $("fParar").textContent= n? `Confirmar: apagar os ${n} próximos` : "Confirmar"; return; }
      try{ const k=await pararRecorrencia(it); closeSheet(); toast(k? `Recorrência parada. ${k} ${k===1?"lançamento futuro apagado":"lançamentos futuros apagados"}` : "Recorrência parada"); }catch(e){ showErr(e); }
    }; }
    if($("fDelProx")){ let armed=false; $("fDelProx").onclick=async()=>{
      if(!armed){ armed=true; $("fDelProx").classList.add("armed"); $("fDelProx").textContent="Toque de novo para excluir todos"; return; }
      try{ const fut=proximosDaSerie(it); if(it.serie) await marcarFimSerie(it.serie, addMonths(ym(it.vencimento),-1)); for(const i of fut) await colL().doc(i.id).delete(); for(const i of daSerie(it).filter(i=>i.vencimento<it.vencimento && i.recorrente)) await semFalhar(()=>colL().doc(i.id).update({recorrente:false})); await colL().doc(it.id).delete(); closeSheet(); toast(`${fut.length+1} lançamentos excluídos`); }catch(e){ showErr(e); }
    }; }
    $("fCat").onchange=()=>{ keep(); draw(); };
    if($("fMeio")) $("fMeio").onchange=()=>{ keep(); draw(); };
    if($("fMeioFut")) $("fMeioFut").onchange=e=>{ aplicaMeioFut=e.target.checked; };
    $("sx").onclick=closeSheet;
    $("sbg").onclick=e=>{ if(e.target.id==="sbg") closeSheet(); };
    if($("fDel")){ let armed=false; $("fDel").onclick=async()=>{ if(!armed){armed=true;$("fDel").classList.add("armed");$("fDel").textContent="Toque de novo para excluir";return;} try{ const orig=it.origemAtraso? state.atrasos.find(a=>a.id===it.origemAtraso) : null, volta=orig && !itemFechado(orig); if(it.serie && it.recorrente) await marcarPulado(it.id); if(volta) await colL().doc(orig.id).update({emAtraso:false, atrasoPara:null}); await colL().doc(it.id).delete(); closeSheet(); toast(volta? "Lançamento excluído. O original voltou para o mês dele." : "Lançamento excluído"); }catch(e){ showErr(e); } }; }
    $("frm").onsubmit=async e=>{
      e.preventDefault(); keep();
      const valor = parseFloat(String(d.valor).replace(/\./g,"").replace(",","."));
      if(!d.descricao.trim()) return fErr("Escreva uma descrição.");
      if(!(valor>0)) return fErr("Informe um valor maior que zero, por exemplo 150,00.");
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d.vencimento)) return fErr("Escolha a data do lançamento.");
      if(mesFechado(ym(d.vencimento))) return fErr(msgFechado(ym(d.vencimento)));
      const base={tipo:d.tipo,descricao:d.descricao.trim(),valor:Math.round(valor*100)/100,categoria:d.categoria,vencimento:d.vencimento,pago:!!d.pago,dataPagamento:d.pago?(it&&it.pago&&it.dataPagamento?it.dataPagamento:todayStr()):null,contato:d.contato.trim(),meio:d.mov==="rendimento"? "" : (d.meio||""),mov:d.mov||null};
      if(!base.mov && base.tipo==="despesa" && catInfo("despesa",base.categoria).dia1) base.vencimento = base.vencimento.slice(0,8)+"01";
      $("fSave").disabled=true;
      try{
        const col=colL();
        if(novo && repOn){
          const ref=col.doc(), dia=+d.vencimento.slice(8,10), rec=modoRep==="rec";
          const doc={...base, serie:ref.id, dia, recorrente:rec, criadoEm:new Date().toISOString(), ordem:Date.now()};
          await ref.set(doc);
          if(rec) await gerarRecorrencias({...doc, id:ref.id});
          else await replicar({...doc, id:ref.id}, qtdRep);
        } else if(novo){
          const n=d.repetir||1, partes=valorParcelas(base.valor,n);
          for(let i=0;i<n;i++){
            const v = i===0? d.vencimento : addMonths(ym(d.vencimento),i)+"-01";
            await col.add({...base, valor:partes[i], vencimento:v, pago: i===0?base.pago:false, dataPagamento: i===0?base.dataPagamento:null, descricao: n>1? `${base.descricao} (${pad(i+1)}/${pad(n)})`:base.descricao, criadoEm:new Date().toISOString(), ordem: Date.now()+i});
          }
        } else {
          const serieInfo = it.serie? {serie:it.serie, dia:it.dia||+it.vencimento.slice(8,10), recorrente:!!it.recorrente} : {};
          const atrInfo = atr? {origemAtraso:it.origemAtraso, refMes:it.refMes||null, valorOriginal:d.valorOriginal, juros:d.juros||0, multa:d.multa||0} : {};
          await col.doc(it.id).set({...base, ...serieInfo, ...atrInfo, exemplo: !!it.exemplo, ...(it.conferido && base.valor===it.valor && base.meio===it.meio? {conferido:true} : {}), criadoEm: it.criadoEm||new Date().toISOString(), ordem: typeof it.ordem==="number"? it.ordem : Date.now()});
          if($("fMeioFut") && $("fMeioFut").checked){ for(const i of futMeio) await col.doc(i.id).update({meio:base.meio}); }
          if($("fAplic") && $("fAplic").checked){ for(const i of proximosDaSerie(it)) await col.doc(i.id).update({tipo:base.tipo, mov:base.mov, descricao:base.descricao, valor:base.valor, categoria:base.categoria, contato:base.contato, meio:base.meio}); }
        }
        closeSheet(); toast(novo? (repOn? (modoRep==="rec"?"Lançamento recorrente salvo":`Lançamento salvo e replicado em ${qtdRep} ${qtdRep===1?"mês":"meses"}`) : "Lançamento salvo") : "Alterações salvas");
      }catch(err){ $("fSave").disabled=false; showErr(err); }
    };
  };
  const fErr=m=>{ $("ferr").textContent=m; $("ferr").hidden=false; };
  const showErr=err=>{ const m = err&&err.code==="quota_exceeded"? "Limite de armazenamento atingido. Exclua lançamentos antigos para continuar." : err&&err.code==="invalid_argument"? "Sua conta só pode ver o Keepy, não salvar. Peça a quem compartilhou o app para te convidar pelo seu e-mail com acesso de Editor." : "Não foi possível salvar agora. Verifique a conexão e tente de novo."; fErr(m); };
  draw();
  setTimeout(()=>{ const el=$("fDesc"); if(el&&novo) el.focus(); },50);
}
/* ---------- meios de pagamento ---------- */
const TIPOS_MEIO = {
  credito:"Cartão de crédito", debito:"Débito / conta corrente", pix:"Pix", dinheiro:"Dinheiro",
  boleto:"Boleto", transferencia:"Transferência", vale:"Vale-refeição / alimentação", outro:"Outro"
};
const MEIOS_PADRAO = [
  {id:"pix", nome:"Pix", tipo:"pix"},
  {id:"debito", nome:"Débito em conta", tipo:"debito"},
  {id:"dinheiro", nome:"Dinheiro", tipo:"dinheiro"}
];
const docM = () => state.db.doc(state.base+"/meios");
function meiosLista(){ return (state.meiosCfg && Array.isArray(state.meiosCfg.lista))? state.meiosCfg.lista : MEIOS_PADRAO; }
const meioPadrao = () => (state.meiosCfg && state.meiosCfg.padrao && meiosLista().some(m=>m.id===state.meiosCfg.padrao))? state.meiosCfg.padrao : "";
const meioById = id => meiosLista().find(m=>m.id===id);
const meioNome = id => { const m=meioById(id); return m? m.nome : ""; };
async function salvarMeios(lista, padrao){
  const p = padrao!==undefined? padrao : meioPadrao();
  await docM().set({ lista: lista.map(m=>{ const o={id:m.id, nome:m.nome, tipo:TIPOS_MEIO[m.tipo]? m.tipo : "outro"}; if(o.tipo==="credito"){ if(m.venc>=1 && m.venc<=31) o.venc=Math.round(m.venc); o.mesFatura = m.mesFatura==="mesmo"? "mesmo" : "seguinte"; } return o; }), padrao: lista.some(m=>m.id===p)? p : "" });
}
const novoIdMeio = () => "m"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function meioSelect(id, sel, vazio){
  return `<select id="${id}"><option value="">${vazio||"Não informado"}</option>${meiosLista().map(m=>`<option value="${esc(m.id)}" ${m.id===sel?"selected":""}>${esc(m.nome)}</option>`).join("")}</select>`;
}
// Valores do campo "Para quem" que na verdade são meios de pagamento (ex.: "Cartão Nubank")
const RE_MEIO = /^(cart[aã]o|cartao|pix|dinheiro|d[eé]bito|cr[eé]dito|boleto|vale|vr\b|va\b|nubank|inter\b|santander|amazon|c6|ita[uú]|bradesco|caixa|picpay|mercado pago|banco)/i;
function candidatosMeio(){
  const nomes=new Set(meiosLista().map(m=>norm(m.nome)));
  const cont={};
  for(const i of state.items){ const c=(i.contato||"").trim(); if(c && !i.meio && RE_MEIO.test(c) && !nomes.has(norm(c))) cont[c]=(cont[c]||0)+1; }
  return Object.entries(cont).sort((a,b)=>b[1]-a[1]);
}
function tipoPorNome(n){ const s=norm(n); return /credit|cart/.test(s)? "credito" : /pix/.test(s)? "pix" : /dinheiro/.test(s)? "dinheiro" : /debit/.test(s)? "debito" : /boleto/.test(s)? "boleto" : /vale|vr|va\b/.test(s)? "vale" : "outro"; }

function cfgMeios(){
  const lista=meiosLista(), pad=meioPadrao();
  const uso=id=>{ const its=state.items.filter(i=>i.meio===id); return [its.length, its.filter(i=>i.tipo==="despesa").reduce((a,i)=>a+i.valor,0)]; };
  const cand=candidatosMeio();
  const linha=(m,idx)=>{
    const [n,v]=uso(m.id);
    if(state.editMeio===m.id) return `<form class="tedit" id="frmMeioEd" data-id="${esc(m.id)}" novalidate>
      <div class="field"><label for="fMeioNome">Nome</label><input id="fMeioNome" maxlength="40" value="${esc(m.nome)}"></div>
      <div class="field"><label for="fMeioTipo">Tipo</label><select id="fMeioTipo">${Object.entries(TIPOS_MEIO).map(([k,t])=>`<option value="${k}" ${k===m.tipo?"selected":""}>${t}</option>`).join("")}</select></div>
      ${m.tipo==="credito"? `<div class="grid2">
        <div class="field"><label for="fMeioVenc">Dia de vencimento</label><select id="fMeioVenc"><option value="" ${!m.venc?"selected":""}>Escolha…</option>${Array.from({length:30},(_,d)=>d+1).map(d=>`<option value="${d}" ${m.venc===d?"selected":""}>Dia ${d}</option>`).join("")}<option value="31" ${m.venc===31?"selected":""}>Último dia do mês</option></select></div>
        <div class="field"><label for="fMeioMesF">Compras de um mês vencem</label><select id="fMeioMesF"><option value="seguinte" ${m.mesFatura!=="mesmo"?"selected":""}>No mês seguinte</option><option value="mesmo" ${m.mesFatura==="mesmo"?"selected":""}>No mesmo mês</option></select></div>
      </div><span class="hint">Ex.: com vencimento dia 4 e “no mês seguinte”, as compras de outubro formam a fatura que vence em 04/11.</span>` : ""}
      <label class="check"><input type="checkbox" id="fMeioPad" ${pad===m.id?"checked":""}> Usar como padrão em lançamentos novos</label>
      <div class="err" id="meErr" hidden></div>
      <div class="actions"><button type="button" class="btn sm" data-meiocancel="1">Cancelar</button><button type="submit" class="btn primary sm" id="meSave">Salvar</button></div>
      <div class="sec" style="border-top:1px solid var(--line);padding-top:12px;gap:8px">
        ${n? `<div class="field"><label for="fMeioDest">Ao excluir, ${n===1?"o lançamento que usa este meio fica":`os ${n} lançamentos que usam este meio ficam`} com</label>${meioSelect("fMeioDest","",`Não informado`).replace(`<option value="${esc(m.id)}"`,`<option disabled value="${esc(m.id)}"`)}</div>` : ""}
        <div class="actions"><button type="button" class="btn sm danger" id="meioDel">${n?"Excluir e mover lançamentos":"Excluir meio de pagamento"}</button></div>
      </div>
    </form>`;
    return `<div class="trow"><div class="info"><b style="font-weight:600">${esc(m.nome)}</b><small>${TIPOS_MEIO[m.tipo]||"Outro"} · ${n} ${n===1?"lançamento":"lançamentos"}${v?` · ${fmt(v)} em saídas`:""}</small>${pad===m.id?`<span class="pill open">Padrão</span>`:""}</div>
      <div class="acts"><button type="button" class="btn sm" data-meiomove="${idx}" data-dir="-1" aria-label="Subir ${esc(m.nome)}" ${idx===0?"disabled":""}>↑</button><button type="button" class="btn sm" data-meiomove="${idx}" data-dir="1" aria-label="Descer ${esc(m.nome)}" ${idx===lista.length-1?"disabled":""}>↓</button>${n?`<button type="button" class="btn sm" data-meiover="${esc(m.id)}">Ver</button>`:""}<button type="button" class="btn sm" data-meioedit="${esc(m.id)}">Editar</button></div></div>`;
  };
  const totCand=cand.reduce((a,x)=>a+x[1],0);
  return `${cand.length? `<section class="banner" style="display:grid;gap:8px">
      <span>Encontrei meios de pagamento no campo “Para quem”: <b>${cand.map(([c,n])=>`${esc(c)} (${n})`).join(", ")}</b>. Posso cadastrá-los aqui e passar os ${totCand} lançamentos para o campo Meio de pagamento, limpando o “Para quem” deles.</span>
      <div class="actions"><button type="button" class="btn sm" id="meioConv">Converter ${totCand} lançamentos</button></div>
    </section>` : ""}
  <form class="card sec" id="frmMeio" novalidate>
    <h2>Novo meio de pagamento</h2>
    <div class="grid2">
      <div class="field"><label for="fMeioNovo">Nome</label><input id="fMeioNovo" maxlength="40" placeholder="Ex.: Cartão Nubank"></div>
      <div class="field"><label for="fMeioNovoTipo">Tipo</label><select id="fMeioNovoTipo">${Object.entries(TIPOS_MEIO).map(([k,t])=>`<option value="${k}" ${k==="credito"?"selected":""}>${t}</option>`).join("")}</select></div>
    </div>
    <label class="check"><input type="checkbox" id="fMeioNovoPad"> Usar como padrão em lançamentos novos</label>
    <div class="err" id="mErr" hidden></div>
    <div class="actions"><button class="btn primary" type="submit" id="mSave">Adicionar</button></div>
  </form>
  <section class="sec">
    <div class="sechead"><h2>Seus meios de pagamento</h2><span class="label">${lista.length}</span></div>
    <p class="muted" style="font-size:13.5px">A ordem desta lista é a mesma do formulário de lançamento.${pad?"":" Nenhum está marcado como padrão: lançamentos novos começam com “Não informado”."}</p>
    <div class="list">${lista.length? lista.map(linha).join("") : `<div class="empty">Nenhum meio de pagamento cadastrado.</div>`}</div>
  </section>`;
}

async function meiosSubmit(f){
  if(f.id==="frmMeio"){
    const nome=$("fMeioNovo").value.trim(), er=$("mErr");
    if(!nome){ er.textContent="Dê um nome, por exemplo Cartão Nubank."; er.hidden=false; return true; }
    if(meiosLista().some(m=>norm(m.nome)===norm(nome))){ er.textContent="Já existe um meio de pagamento com esse nome."; er.hidden=false; return true; }
    const m={id:novoIdMeio(), nome, tipo:$("fMeioNovoTipo").value};
    $("mSave").disabled=true;
    try{ await salvarMeios([...meiosLista(), m], $("fMeioNovoPad").checked? m.id : undefined); toast("Meio de pagamento adicionado"); render(); }
    catch(e){ er.textContent="Não foi possível salvar agora. Verifique a conexão e tente de novo."; er.hidden=false; $("mSave").disabled=false; }
    return true;
  }
  if(f.id==="frmMeioEd"){
    const id=f.dataset.id, nome=$("fMeioNome").value.trim(), er=$("meErr");
    if(!nome){ er.textContent="O meio de pagamento precisa de um nome."; er.hidden=false; return true; }
    if(meiosLista().some(m=>m.id!==id && norm(m.nome)===norm(nome))){ er.textContent="Já existe outro com esse nome."; er.hidden=false; return true; }
    const pad = $("fMeioPad").checked? id : (meioPadrao()===id? "" : undefined);
    $("meSave").disabled=true;
    try{ await salvarMeios(meiosLista().map(m=>m.id===id? {...m, nome, tipo:$("fMeioTipo").value, venc: $("fMeioVenc")? (parseInt($("fMeioVenc").value,10)||null) : m.venc, mesFatura: $("fMeioMesF")? $("fMeioMesF").value : m.mesFatura} : m), pad); state.editMeio=null; toast("Meio de pagamento salvo"); render(); }
    catch(e){ er.textContent="Não foi possível salvar agora."; er.hidden=false; $("meSave").disabled=false; }
    return true;
  }
  return false;
}
async function meiosClick(e){
  const ed=e.target.closest("[data-meioedit]"); if(ed){ state.editMeio=ed.dataset.meioedit; render(); setTimeout(()=>{ const el=$("fMeioNome"); if(el) el.focus(); },30); return true; }
  if(e.target.closest("[data-meiocancel]")){ state.editMeio=null; render(); return true; }
  const vr=e.target.closest("[data-meiover]"); if(vr){ state.tab="lanc"; state.filtro="todos"; state.busca=meioNome(vr.dataset.meiover); render(); window.scrollTo(0,0); return true; }
  const mv=e.target.closest("[data-meiomove]"); if(mv){
    const l=[...meiosLista()], i=Number(mv.dataset.meiomove), k=i+Number(mv.dataset.dir);
    if(k<0||k>=l.length) return true;
    [l[i],l[k]]=[l[k],l[i]];
    try{ await salvarMeios(l); render(); }catch(_){ toast("Não foi possível mudar a ordem agora"); }
    return true;
  }
  const del=e.target.closest("#meioDel"); if(del){
    const id=del.closest("form").dataset.id, its=state.items.filter(i=>i.meio===id);
    if(!del.dataset.armed){ del.dataset.armed="1"; del.classList.add("armed"); del.textContent="Confirmar exclusão"; return true; }
    del.disabled=true;
    try{
      const dest=$("fMeioDest")? $("fMeioDest").value : "";
      for(const it of its) await colL().doc(it.id).update({meio:dest});
      await salvarMeios(meiosLista().filter(m=>m.id!==id));
      state.editMeio=null; render(); toast(its.length? `Excluído. ${its.length} ${its.length===1?"lançamento foi":"lançamentos foram"} para ${dest? meioNome(dest) : "Não informado"}` : "Meio de pagamento excluído");
    }catch(_){ toast("Não foi possível excluir agora"); del.disabled=false; }
    return true;
  }
  const cv=e.target.closest("#meioConv"); if(cv){
    const cand=candidatosMeio(), tot=cand.reduce((a,x)=>a+x[1],0);
    if(!cv.dataset.armed){ cv.dataset.armed="1"; cv.classList.add("primary"); cv.textContent=`Confirmar: converter ${tot} lançamentos`; return true; }
    cv.disabled=true;
    try{
      const novos=cand.map(([c])=>({id:novoIdMeio(), nome:c, tipo:tipoPorNome(c)}));
      await salvarMeios([...meiosLista(), ...novos]);
      const porNome=Object.fromEntries(novos.map(m=>[m.nome,m.id])); let n=0;
      for(const it of state.items.filter(i=>!i.meio && porNome[(i.contato||"").trim()])){ await colL().doc(it.id).update({meio:porNome[it.contato.trim()], contato:""}); n++; cv.textContent=`Convertendo ${n} de ${tot}…`; }
      render(); toast(`${novos.length} meios cadastrados e ${n} lançamentos convertidos`);
    }catch(_){ toast("A conversão parou no meio. Toque de novo para terminar."); render(); }
    return true;
  }
  return false;
}

/* futuros da mesma compra parcelada ou série */
function baseParcela(desc){ const m=String(desc||"").match(/^(.*?)\s*\((\d{1,2})\/(\d{1,2})\)\s*$/); return m? {base:norm(m[1]), n:+m[2], tot:+m[3]} : null; }
function futurosRelacionados(it){
  const p=baseParcela(it.descricao);
  return state.items.filter(i=>{
    if(i.id===it.id || i.vencimento<=it.vencimento || i.tipo!==it.tipo) return false;
    if(it.serie && i.serie===it.serie) return true;
    if(!p) return false;
    const q=baseParcela(i.descricao);
    return !!q && q.base===p.base && q.tot===p.tot && q.n>p.n && Math.abs(i.valor-it.valor)<0.011;
  });
}
/* pagamento em lote */
function openMeioLote(){
  const itens=state.items.filter(i=>state.sel.has(i.id));
  let alvo=null, comFuturos=true;
  const futurosLote=()=>{ const ids=new Set(itens.map(i=>i.id)), out=new Map(); for(const it of itens) for(const f of futurosRelacionados(it)) if(!ids.has(f.id)) out.set(f.id,f); return [...out.values()]; };
  const draw=()=>{
    const futs = alvo===null? [] : futurosLote().filter(i=>(i.meio||"")!==alvo);
    const muda = alvo===null? 0 : itens.filter(i=>(i.meio||"")!==alvo).length + (comFuturos? futs.length : 0);
    const atuais=[...new Set(itens.map(i=>meioNome(i.meio)||"Não informado"))];
    $("sheetRoot").innerHTML=`<div class="sheet-bg" id="sbg"><div class="sheet" role="dialog" aria-labelledby="mlT">
      <div class="sechead"><h2 id="mlT">Mudar meio de pagamento</h2><button type="button" class="iconbtn" id="sx" aria-label="Fechar">✕</button></div>
      <p class="muted" style="font-size:14px">${itens.length} ${itens.length===1?"lançamento selecionado":"lançamentos selecionados"}. Hoje ${itens.length===1?"está em":"estão em"} ${esc(atuais.slice(0,4).join(", "))}${atuais.length>4?` e mais ${atuais.length-4}`:""}.</p>
      <div class="field"><label for="mlSel">Novo meio de pagamento</label><select id="mlSel"><option value="__" ${alvo===null?"selected":""} disabled>Escolha…</option><option value="" ${alvo===""?"selected":""}>Não informado</option>${meiosLista().map(m=>`<option value="${esc(m.id)}" ${m.id===alvo?"selected":""}>${esc(m.nome)}</option>`).join("")}</select></div>
      ${futs.length && alvo!==null? `<label class="check"><input type="checkbox" id="mlFut" ${comFuturos?"checked":""}> Aplicar também ${futs.length===1?"ao lançamento futuro":`aos ${futs.length} lançamentos futuros`} (parcelas e séries) dos selecionados</label>` : ""}
      <div class="err" id="mlErr" hidden></div>
      <div class="actions"><button type="button" class="btn primary" id="mlGo" ${muda?"":"disabled"}>${muda? `Mudar ${muda} ${muda===1?"lançamento":"lançamentos"}` : alvo===null? "Escolha o meio de pagamento" : "Nada para mudar"}</button></div>
    </div></div>`;
    $("sx").onclick=closeSheet; $("sbg").onclick=e=>{ if(e.target.id==="sbg") closeSheet(); };
    $("mlSel").onchange=e=>{ alvo=e.target.value; draw(); };
    if($("mlFut")) $("mlFut").onchange=e=>{ comFuturos=e.target.checked; draw(); };
    $("mlGo").onclick=async()=>{
      const b=$("mlGo"); b.disabled=true; let n=0; const lista=[...itens, ...(comFuturos? futurosLote() : [])].filter(i=>(i.meio||"")!==alvo);
      try{ for(const it of lista){ await colL().doc(it.id).update({meio:alvo}); n++; b.textContent=`Mudando ${n} de ${lista.length}…`; }
        closeSheet(); state.sel=null; render(); toast(`Meio de pagamento alterado em ${n} ${n===1?"lançamento":"lançamentos"}`); }
      catch(_){ const er=$("mlErr"); er.textContent=`Parou no meio: ${n} de ${lista.length} foram alterados. Tente de novo para terminar.`; er.hidden=false; b.disabled=false; b.textContent="Tentar de novo"; }
    };
  };
  draw();
}

/* relatório por meio */
function meiosRel(mes){
  const gastos=mes.filter(i=>i.tipo==="despesa" && !isInv(i));
  if(!gastos.length) return "";
  const m={}; gastos.forEach(i=>{ const k=i.meio&&meioById(i.meio)? i.meio : ""; m[k]=(m[k]||0)+i.valor; });
  const rows=Object.entries(m).sort((a,b)=>b[1]-a[1]), tot=gastos.reduce((a,i)=>a+i.valor,0), max=Math.max(1,...rows.map(r=>r[1]));
  return `<section class="card sec"><div class="sechead"><h2>Por meio de pagamento</h2><span class="label">saídas</span></div>
    <div class="bars">${rows.map(([k,v])=>`<div class="bar"><div class="t"><span>${esc(k? meioNome(k) : "Não informado")}</span><span><b>${fmt(v)}</b> <span style="color:var(--muted)">${(v/tot*100).toFixed(0)}%</span></span></div><div class="track"><div class="fill" style="width:${(v/max*100).toFixed(1)}%;background:${k?"var(--accent)":"var(--line)"}"></div></div></div>`).join("")}</div>
  </section>`;
}

/* ---------- cartões de crédito: faturas ---------- */
// As compras no crédito ficam na data da compra (para categorias e relatórios),
// mas pesam no caixa pela fatura, na data de vencimento do cartão.
const cartoes = () => meiosLista().filter(m=>m.tipo==="credito");
const cartaoDe = i => { if(!i || i.tipo!=="despesa" || isInv(i)) return null; const m=meioById(i.meio); return m && m.tipo==="credito"? m : null; };
const isCredito = i => !!cartaoDe(i);
const mesFatura = (card,i) => card.mesFatura==="mesmo"? ym(i.vencimento) : addMonths(ym(i.vencimento),1);
const vencFatura = (card,k) => dataNoMes(k, card.venc||10);
const dataCaixa = i => { const c=cartaoDe(i); return c? vencFatura(c, mesFatura(c,i)) : i.vencimento; };
const chaveFatura = (cardId,k) => cardId+"_"+k.replace("-","");
function faturaDe(card,k){
  const its=state.items.filter(i=>{ const c=cartaoDe(i); return c && c.id===card.id && mesFatura(c,i)===k; }).sort((a,b)=>a.vencimento.localeCompare(b.vencimento)||ordemOf(a)-ordemOf(b));
  const total=its.reduce((a,i)=>a+i.valor,0), pagos=its.filter(i=>i.pago), aberto=its.filter(i=>!i.pago).reduce((a,i)=>a+i.valor,0);
  const status = !its.length? "vazia" : !aberto? "paga" : pagos.length? "parcial" : "aberta";
  const datas=[...new Set(pagos.map(i=>i.dataPagamento).filter(Boolean))].sort();
  const meses=[...new Set(its.map(i=>ym(i.vencimento)))].sort();
  return {card,k,its,total,aberto,pago:total-aberto,status,pagoEm:datas[datas.length-1]||null,venc:vencFatura(card,k),meses};
}
// Linhas de fatura que aparecem em Lançamentos no mês do vencimento
function faturasDoMes(k){
  return cartoes().map(c=>faturaDe(c,k)).filter(f=>f.its.length).map(f=>({
    id:"fat:"+f.card.id+":"+k, isFatura:true, f, tipo:"despesa", descricao:"Fatura "+f.card.nome, valor:f.total,
    vencimento:f.venc, pago:!f.aberto, categoria:"Cartão de crédito", ordem:-1
  }));
}
function rowFatura(x){
  const f=x.f, st=f.status==="paga"? `<span class="pill ok">Paga</span>` : f.status==="parcial"? `<span class="pill open">Parcial</span>` : `<span class="pill open">Em aberto</span>`;
  return `<div class="row frow" data-fatura="${esc(f.card.id)}|${f.k}" tabindex="0" role="button">
    <div class="dot f" aria-hidden="true"><span class="fchip sm"></span></div>
    <div class="desc"><b>Fatura ${esc(f.card.nome)}</b><small><span>vence ${brDate(f.venc)}</span><span>·</span><span>${f.its.length} ${f.its.length===1?"compra":"compras"} de ${f.meses.map(m=>nomeMes(m).split(" de ")[0]).join(" e ")}</span></small></div>
    <div class="amt"><b class="neg">− ${fmt(f.total)}</b>${st}</div>
  </div>`;
}
function viewCartoes(){
  const cs=cartoes(), k=state.month, mesNome=nomeMes(k).split(" de ")[0];
  if(!cs.length) return `<section class="card empty">Nenhum cartão de crédito cadastrado. Em Configurações › Pagamentos, cadastre seus cartões com o tipo “Cartão de crédito” para ver as faturas aqui.</section>`;
  const fs=cs.map(c=>faturaDe(c,k));
  const tot=fs.reduce((a,f)=>a+f.total,0), ab=fs.reduce((a,f)=>a+f.aberto,0);
  const semMeio=state.items.filter(i=>i.tipo==="despesa" && !i.meio && /cart/i.test(i.contato||"")).length;
  const pill=f=> f.status==="paga"? `<span class="pill ok">Paga${f.pagoEm?` em ${brDate(f.pagoEm)}`:""}</span>` : f.status==="parcial"? `<span class="pill open">Parcialmente paga</span>` : f.status==="aberta"? `<span class="pill open">Em aberto</span>` : `<span class="pill ex">Sem compras</span>`;
  return `
  <section class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
    <div class="kpi"><span class="label">Vencem em ${esc(mesNome)}</span><b>${fmt(tot)}</b><small>${cs.length} ${cs.length===1?"cartão":"cartões"}</small></div>
    <div class="kpi"><span class="label">A pagar</span><b class="${ab?"neg":""}">${fmt(ab)}</b><small>em aberto</small></div>
    <div class="kpi"><span class="label">Já pago</span><b class="pos">${fmt(tot-ab)}</b><small>neste mês</small></div>
  </section>
  ${semMeio? `<div class="banner"><span>${semMeio} ${semMeio===1?"compra tem":"compras têm"} um cartão em “Para quem”, mas não no meio de pagamento, e ${semMeio===1?"fica":"ficam"} fora das faturas.</span><button class="btn sm" data-gocfg="meios">Converter</button></div>` : ""}
  ${fs.map(f=>{ const c=f.card; return `
  <section class="card fatura">
    <div class="fhead">
      <div class="fcard"><span class="fchip" aria-hidden="true"></span><div><b>${esc(c.nome)}</b><small>Vence ${brDate(f.venc)}${f.meses.length?` · compras de ${f.meses.map(m=>nomeMes(m).split(" de ")[0]).join(" e ")}`:""}${c.venc?"":` · <a href="#" data-gocfg="meios">definir vencimento</a>`}</small></div></div>
      ${pill(f)}
    </div>
    <div class="ftotal"><span class="big">${fmt(f.total)}</span><small>${f.its.length} ${f.its.length===1?"compra":"compras"}${f.status==="parcial"?` · ${fmt(f.aberto)} em aberto`:""}</small></div>
    ${f.its.length && state.fAberta!==c.id? resumoConferencia(c,f,k) : ""}
    ${f.its.length? `<div class="actions">
      <button type="button" class="btn sm" data-fver="${esc(c.id)}" aria-expanded="${state.fAberta===c.id}">${state.fAberta===c.id?"Esconder compras":"Ver compras"}</button>
      ${f.aberto? `<button type="button" class="btn primary sm" data-fpagar="${esc(c.id)}">Pagar ${fmt(f.aberto)}</button>` : f.its.some(i=>i.fatura===chaveFatura(c.id,k))? `<button type="button" class="btn sm" data-fdesfazer="${esc(c.id)}">Desfazer pagamento</button>` : ""}
    </div>` : ""}
    ${state.fAberta===c.id && f.its.length? quadroConferencia(c,f,k)+`<div class="list">${f.its.map(i=>rowHTML(i,true)).join("")}</div>` : ""}
  </section>`; }).join("")}`;
}
// Conferência da fatura: marca compra por compra e compara com o total que o banco mostra.
// Valor do Keepy que se compara com a fatura do banco: o que está em aberto (compras já pagas antes não vêm no total do banco).
// Depois de paga, vale o que foi quitado no último "Pagar fatura", para a comparação não mudar com o pagamento.
function valorParaBanco(f){
  if(f.status!=="paga") return Math.round(f.aberto*100)/100;
  const chave=chaveFatura(f.card.id,f.k), q=f.its.filter(i=>i.fatura===chave);
  if(!q.length) return Math.round(f.total*100)/100;
  const ult=q.map(i=>i.dataPagamento||"").sort().pop();
  return Math.round(q.filter(i=>(i.dataPagamento||"")===ult).reduce((a,i)=>a+i.valor,0)*100)/100;
}
function quadroConferencia(c,f,k){
  const its=f.its, tot=f.total, ok=its.filter(i=>i.conferido), conf=ok.reduce((a,i)=>a+i.valor,0), falta=tot-conf;
  const chave=chaveFatura(c.id,k), banco=((state.cfg.faturaBanco||{})[chave]);
  const temBanco=typeof banco==="number", dif=temBanco? Math.round((banco-valorParaBanco(f))*100)/100 : 0;
  const pct=tot? Math.min(100,conf/tot*100) : 0, todas=ok.length===its.length;
  return `<div class="confbox">
    <div class="ct"><span>Conferido</span><b>${fmt(conf)} <span class="de">de ${fmt(tot)}</span></b></div>
    <div class="trk"><i style="width:${pct.toFixed(1)}%"></i></div>
    <small>${todas? `Todas as ${its.length} compras conferidas ✓` : `${ok.length} de ${its.length} ${its.length===1?"compra conferida":"compras conferidas"} · faltam ${fmt(falta)}`}</small>
    <div class="bank"><label for="fb_${esc(c.id)}">Total na fatura do banco</label><input id="fb_${esc(c.id)}" data-fbanco="${esc(chave)}" inputmode="decimal" placeholder="0,00" value="${temBanco? br2(banco) : ""}"></div>
    <div class="ct" style="margin-top:8px"><span>${f.status==="paga"? "Pago nesta fatura" : "Em aberto no Keepy"}</span><b>${fmt(valorParaBanco(f))}</b></div>
    ${temBanco? (Math.abs(dif)<0.005? `<div class="ct" style="margin-top:8px"><span>Diferença</span><b class="pos">Bateu certinho ✓</b></div>` : `<div class="ct" style="margin-top:8px"><span>Diferença</span><b class="neg">${fmt(Math.abs(dif))} a ${dif>0?"mais":"menos"} no banco</b></div><small style="margin-top:2px">${dif>0? "Tem algo na fatura que não foi lançado no Keepy, ou um valor diferente." : "Tem algo lançado no Keepy que não está nesta fatura, ou um valor diferente."}</small>`) : ""}
  </div>
  <div class="confacts"><span>Toque no círculo para marcar como conferido</span><button class="linkbtn" type="button" data-confall="${esc(c.id)}">${todas?"Desmarcar todas":"Marcar todas"}</button></div>`;
}
// Resumo da conferência com a fatura fechada (lista escondida).
function resumoConferencia(c,f,k){
  const its=f.its, ok=its.filter(i=>i.conferido), conf=ok.reduce((a,i)=>a+i.valor,0), tot=f.total, pct=tot? Math.min(100,conf/tot*100) : 0;
  const banco=(state.cfg.faturaBanco||{})[chaveFatura(c.id,k)], temBanco=typeof banco==="number", dif=temBanco? Math.round((banco-valorParaBanco(f))*100)/100 : 0;
  const todas=ok.length===its.length;
  return `<button type="button" class="confmini" data-fver="${esc(c.id)}">
    <span class="cm1"><b>${todas? "Conferência completa ✓" : ok.length? "Conferência" : "Ainda não conferida"}</b><span>${ok.length} de ${its.length} ${its.length===1?"compra":"compras"}</span></span>
    <span class="trk"><i style="width:${pct.toFixed(1)}%"></i></span>
    <span class="cm3">${fmt(conf)} de ${fmt(tot)} conferidos</span>
    ${temBanco? `<span class="cm2 ${Math.abs(dif)<0.005?"pos":"neg"}">${Math.abs(dif)<0.005? "Bate com a fatura do banco ✓" : `${fmt(Math.abs(dif))} a ${dif>0?"mais":"menos"} na fatura do banco`}</span>` : ""}
  </button>`;
}
async function marcarConferido(ids, valor){
  try{ for(const id of ids) await colL().doc(id).update({conferido:valor}); }
  catch(e){ toast(e&&e.code==="mes_fechado"? "Este mês está fechado. Reabra o mês para mudar a conferência." : "Não foi possível salvar agora."); }
  render();
}
function openPagarFatura(cardId){
  const c=meioById(cardId), k=state.month, f=faturaDe(c,k), abertos=f.its.filter(i=>!i.pago);
  const contas=meiosLista().filter(m=>m.tipo!=="credito");
  const hoje=todayStr(), sugerida = f.venc<hoje? hoje : f.venc;
  $("sheetRoot").innerHTML=`<div class="sheet-bg" id="sbg"><form class="sheet" id="frmFat" novalidate>
    <div class="sechead"><h2>Pagar fatura</h2><button type="button" class="iconbtn" id="sx" aria-label="Fechar">✕</button></div>
    <div class="impresumo"><b>${esc(c.nome)} · vence ${dataBR(f.venc)}</b><span class="ftotal"><span class="big">${fmt(f.aberto)}</span></span><span>${abertos.length} ${abertos.length===1?"compra em aberto":"compras em aberto"}</span></div>
    <div class="grid2">
      <div class="field"><label for="fatData">Data do pagamento</label><input id="fatData" type="date" value="${sugerida}"></div>
      <div class="field"><label for="fatConta">Pago com</label><select id="fatConta">${contas.map(m=>`<option value="${esc(m.id)}" ${m.tipo==="debito"?"selected":""}>${esc(m.nome)}</option>`).join("")}</select></div>
    </div>
    <span class="hint">A fatura fica como paga, e o valor sai do seu saldo em caixa nesta data. Dá para desfazer depois.</span>
    <div class="err" id="fatErr" hidden></div>
    <div class="actions"><button class="btn primary" type="submit" id="fatGo">Confirmar pagamento de ${fmt(f.aberto)}</button></div>
  </form></div>`;
  $("sx").onclick=closeSheet; $("sbg").onclick=e=>{ if(e.target.id==="sbg") closeSheet(); };
  $("frmFat").onsubmit=async e=>{
    e.preventDefault();
    const data=$("fatData").value, conta=$("fatConta").value, b=$("fatGo"), er=$("fatErr");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(data)){ er.textContent="Escolha a data do pagamento."; er.hidden=false; return; }
    b.disabled=true; let n=0;
    try{
      for(const it of abertos){ await colL().doc(it.id).update({pago:true, dataPagamento:data, fatura:chaveFatura(c.id,k), pagoCom:conta||""}); n++; b.textContent=`Pagando ${n} de ${abertos.length}…`; }
      closeSheet(); toast(`Fatura do ${c.nome} paga: ${fmt(f.aberto)}`);
    }catch(err){ er.textContent=`Parou no meio: ${n} de ${abertos.length} compras foram marcadas como pagas. Toque de novo para terminar.`; er.hidden=false; b.disabled=false; b.textContent="Tentar de novo"; }
  };
}
async function desfazerFatura(cardId,btn){
  const c=meioById(cardId), k=state.month, chave=chaveFatura(c.id,k);
  const its=faturaDe(c,k).its.filter(i=>i.pago && i.fatura===chave);
  if(!btn.dataset.armed){ btn.dataset.armed="1"; btn.classList.add("danger","armed"); btn.textContent=`Confirmar: voltar para em aberto`; return; }
  btn.disabled=true;
  try{ for(const it of its) await colL().doc(it.id).update({pago:false, dataPagamento:null, fatura:null, pagoCom:null}); toast("Pagamento da fatura desfeito"); }
  catch(_){ toast("Não foi possível desfazer agora"); btn.disabled=false; }
}

function doMesCaixa(k){ return state.items.filter(i=> ym(isCredito(i)? dataCaixa(i) : i.vencimento)===k); }
function lancDoMes(k){ return [...doMes(k).filter(i=>!isCredito(i)), ...faturasDoMes(k)]; }
/* ---------- seleção em lote ---------- */
function renderSelBar(){
  const bar=$("selBar"); if(!bar) return;
  if(!state.sel){ bar.innerHTML=""; return; }
  const n=state.sel.size, vis=visiveisLanc().filter(i=>!i.isFatura), todos=vis.length && vis.every(i=>state.sel.has(i.id));
  const sel=state.items.filter(i=>state.sel.has(i.id)), aPagar=sel.filter(podePagarLote);
  bar.innerHTML=`<div class="selbar" role="region" aria-label="Lançamentos selecionados"><div class="wrap selin">
    <div class="selinfo"><b>${n? `${n} ${n===1?"selecionado":"selecionados"}` : "Toque nos lançamentos para selecionar"}</b>${n?`<span class="hint">${fmt(somar(sel,"receita"))} em entradas · ${fmt(somar(sel,"despesa"))} em saídas</span>`:""}
      ${vis.length?`<button type="button" class="linkbtn" id="selAll">${todos?"Limpar os desta lista":`Selecionar todos desta lista (${vis.length})`}</button>`:""}</div>
    <div class="selacts"><button type="button" class="btn sm" id="selCancel">Cancelar</button><button type="button" class="btn sm primary" id="selPagar" ${aPagar.length?"":"disabled"}>${aPagar.length? `Pagar ${aPagar.length}` : "Pagar"}</button><button type="button" class="btn sm" id="selCat" ${n?"":"disabled"}>Categoria</button><button type="button" class="btn sm" id="selMeio" ${n?"":"disabled"}>Pagamento</button><button type="button" class="btn sm" id="selRep" ${n?"":"disabled"}>Replicar</button><button type="button" class="btn sm danger" id="selDel" ${n?"":"disabled"}>Excluir</button></div>
  </div></div>`;
}
// Pagar em lote: só o que está em aberto (compras no cartão são pagas pela fatura).
const podePagarLote = i => !i.pago && !i.isFatura && !isCredito(i) && !i.emAtraso;
function atualizaSel(){ const box=$("lancList"); if(box) box.innerHTML=listaLanc(); renderSelBar(); }
async function ajustaSeriesAposExcluir(excluidos){
  // Se a exclusão tirou o fim de uma série recorrente, a recorrência para ali (senão o app recriaria os meses apagados).
  const ids=new Set(excluidos.map(i=>i.id)); let paradas=0;
  const series=[...new Set(excluidos.filter(i=>i.serie).map(i=>i.serie))];
  for(const sid of series){
    const resto=todosItens().filter(i=>i.serie===sid && !ids.has(i.id));
    const tinhaRec=todosItens().some(i=>i.serie===sid && i.recorrente);
    if(!tinhaRec || !resto.length) continue;
    const ultExcl=excluidos.filter(i=>i.serie===sid).reduce((a,b)=>a.vencimento>b.vencimento?a:b);
    const ultResto=resto.reduce((a,b)=>a.vencimento>b.vencimento?a:b);
    if(ultExcl.vencimento>ultResto.vencimento){ await marcarFimSerie(sid, ym(ultResto.vencimento)); for(const i of resto.filter(i=>i.recorrente)) await semFalhar(()=>colL().doc(i.id).update({recorrente:false})); paradas++; }
    else for(const i of excluidos.filter(i=>i.serie===sid && i.recorrente)) await marcarPulado(i.id);
  }
  return paradas;
}
function openCatLote(){
  const itens=state.items.filter(i=>state.sel.has(i.id));
  const gastos=itens.filter(i=>i.tipo==="despesa"), entradas=itens.filter(i=>i.tipo==="receita");
  const escolha={despesa:"", receita:""};
  const bloco=(tipo,lista)=>{
    if(!lista.length) return "";
    const atuais=[...new Set(lista.map(i=>i.categoria))];
    const c=escolha[tipo], d1= tipo==="despesa" && c && catInfo("despesa",c).dia1, mudaData = d1 && lista.some(i=>i.vencimento.slice(8)!=="01");
    return `<div class="field"><label for="cl_${tipo}">${lista.length} ${tipo==="despesa"?(lista.length===1?"saída":"saídas"):(lista.length===1?"entrada":"entradas")} → nova categoria</label>
      <select id="cl_${tipo}" data-cl="${tipo}"><option value="">Manter como está</option>${catsDe(tipo).map(x=>`<option ${x.nome===c?"selected":""}>${esc(x.nome)}</option>`).join("")}</select>
      <span class="hint">Hoje ${lista.length===1?"está em":"estão em"} ${esc(atuais.slice(0,4).join(", "))}${atuais.length>4?` e mais ${atuais.length-4}`:""}.${mudaData?` ${esc(c)} fica sempre no dia 1º: as datas vão para o dia 1º de cada mês.`:""}</span></div>`;
  };
  const draw=()=>{
    const total=(escolha.despesa?gastos.filter(i=>i.categoria!==escolha.despesa).length:0)+(escolha.receita?entradas.filter(i=>i.categoria!==escolha.receita).length:0);
    $("sheetRoot").innerHTML=`<div class="sheet-bg" id="sbg"><div class="sheet" role="dialog" aria-labelledby="clT">
      <div class="sechead"><h2 id="clT">Mudar categoria</h2><button type="button" class="iconbtn" id="sx" aria-label="Fechar">✕</button></div>
      <p class="muted" style="font-size:14px">${itens.length} ${itens.length===1?"lançamento selecionado":"lançamentos selecionados"}.${gastos.length&&entradas.length?" Saídas e entradas têm categorias diferentes, então escolha uma para cada.":""}</p>
      ${bloco("despesa",gastos)}${bloco("receita",entradas)}
      <div class="err" id="clErr" hidden></div>
      <div class="actions"><button type="button" class="btn primary" id="clGo" ${total?"":"disabled"}>${total? `Mudar ${total} ${total===1?"lançamento":"lançamentos"}` : "Escolha a nova categoria"}</button></div>
    </div></div>`;
    $("sx").onclick=closeSheet; $("sbg").onclick=e=>{ if(e.target.id==="sbg") closeSheet(); };
    document.querySelectorAll("[data-cl]").forEach(sl=>sl.onchange=()=>{ escolha[sl.dataset.cl]=sl.value; draw(); });
    $("clGo").onclick=async()=>{
      const b=$("clGo"); b.disabled=true; let n=0;
      const alvo=[...(escolha.despesa?gastos.filter(i=>i.categoria!==escolha.despesa).map(i=>[i,escolha.despesa]):[]), ...(escolha.receita?entradas.filter(i=>i.categoria!==escolha.receita).map(i=>[i,escolha.receita]):[])];
      try{
        for(const [it,cat] of alvo){
          const upd={categoria:cat};
          if(it.tipo==="despesa" && catInfo("despesa",cat).dia1) upd.vencimento=it.vencimento.slice(0,8)+"01";
          await colL().doc(it.id).update(upd); n++; b.textContent=`Mudando ${n} de ${alvo.length}…`;
        }
        closeSheet(); state.sel=null; render(); toast(`Categoria alterada em ${n} ${n===1?"lançamento":"lançamentos"}`);
      }catch(err){ const er=$("clErr"); er.textContent=`Parou no meio: ${n} de ${alvo.length} foram alterados. Tente de novo para terminar.`; er.hidden=false; b.disabled=false; b.textContent="Tentar de novo"; }
    };
  };
  draw();
}
function openRepLote(){
  const itens=state.items.filter(i=>state.sel.has(i.id)).sort((a,b)=>a.vencimento.localeCompare(b.vencimento));
  let modo="meses", qtd=3;
  const draw=()=>{
    const jaRec=itens.filter(i=>i.recorrente).length, alvoRec=itens.length-jaRec;
    const k1=addMonths(ym(itens[0].vencimento),1), kn=addMonths(ym(itens[itens.length-1].vencimento),qtd);
    $("sheetRoot").innerHTML=`<div class="sheet-bg" id="sbg"><div class="sheet" role="dialog" aria-labelledby="rlT">
      <div class="sechead"><h2 id="rlT">Replicar ${itens.length} ${itens.length===1?"lançamento":"lançamentos"}</h2><button type="button" class="iconbtn" id="sx" aria-label="Fechar">✕</button></div>
      <div class="list">${itens.slice(0,5).map(rowHTML).join("")}</div>${itens.length>5?`<span class="hint">e mais ${itens.length-5}…</span>`:""}
      <div class="seg segrep"><button type="button" data-rl="meses" aria-pressed="${modo==="meses"}">Por meses</button><button type="button" data-rl="rec" aria-pressed="${modo==="rec"}">Recorrente</button></div>
      ${modo==="meses"? `<div class="field"><label for="rlQ">Copiar cada um para os próximos</label><select id="rlQ">${Array.from({length:24},(_,k)=>k+1).map(n=>`<option value="${n}" ${n===qtd?"selected":""}>${n===1?"1 mês":n+" meses"}</option>`).join("")}</select></div>
        <span class="hint">Cria até ${itens.length*qtd} lançamentos: ${qtd} ${qtd===1?"cópia":"cópias"} de cada um, no mesmo dia, entre ${nomeMesCurto(k1)} e ${nomeMesCurto(kn)}. Meses que já tiverem a cópia são pulados.</span>`
      : `<span class="hint">${alvoRec? `${alvoRec} ${alvoRec===1?"lançamento passa":"lançamentos passam"} a repetir todo mês, no mesmo dia, sem data para acabar. O Keepy mantém os próximos 3 meses lançados.` : "Todos os selecionados já são recorrentes."}${jaRec&&alvoRec?` ${jaRec} já ${jaRec===1?"era recorrente e fica":"eram recorrentes e ficam"} como está.`:""}</span>`}
      <span class="hint">As cópias entram em aberto.</span>
      <div class="err" id="rlErr" hidden></div>
      <div class="actions"><button type="button" class="btn primary" id="rlGo" ${modo==="rec"&&!alvoRec?"disabled":""}>${modo==="meses"?"Replicar":"Tornar recorrentes"}</button></div>
    </div></div>`;
    $("sheetRoot").querySelectorAll(".row").forEach(rw=>{ rw.removeAttribute("role"); rw.removeAttribute("tabindex"); rw.removeAttribute("aria-checked"); rw.style.cursor="default"; });
    $("sx").onclick=closeSheet; $("sbg").onclick=e=>{ if(e.target.id==="sbg") closeSheet(); };
    document.querySelectorAll("[data-rl]").forEach(b=>b.onclick=()=>{ modo=b.dataset.rl; draw(); });
    if($("rlQ")) $("rlQ").onchange=e=>{ qtd=Number(e.target.value); draw(); };
    $("rlGo").onclick=async()=>{
      const b=$("rlGo"); b.disabled=true; let feitos=0, criadas=0;
      try{
        for(const it of itens){
          if(modo==="meses") criadas+=await replicar(it,qtd);
          else if(!it.recorrente){ await colL().doc(it.id).update({serie:it.serie||it.id, dia:it.dia||+it.vencimento.slice(8,10), recorrente:true}); }
          feitos++; b.textContent=`Processando ${feitos} de ${itens.length}…`;
        }
        if(modo==="rec"){ b.textContent="Criando os próximos meses…"; const extras=itens.filter(i=>!i.recorrente).map(i=>({...i, serie:i.serie||i.id, dia:i.dia||+i.vencimento.slice(8,10), recorrente:true})); for(const x of extras) criadas+=await gerarRecorrencias(x); }
        closeSheet(); state.sel=null; render();
        toast(modo==="meses"? `${criadas} ${criadas===1?"cópia criada":"cópias criadas"}` : `${feitos} ${feitos===1?"lançamento agora é recorrente":"lançamentos agora são recorrentes"}`);
      }catch(err){ const er=$("rlErr"); er.textContent=(err&&err.code==="quota_exceeded"?"O espaço do Keepy acabou. ":"Parou no meio. ")+`${feitos} de ${itens.length} foram processados. Você pode tentar de novo: o que já foi feito não é duplicado.`; er.hidden=false; b.disabled=false; b.textContent="Tentar de novo"; }
    };
  };
  draw();
}

/* ---------- replicar e recorrência ---------- */
const HORIZONTE_REC = 3; // meses à frente mantidos lançados para recorrentes
function dataNoMes(k,dia){ const [y,m]=k.split("-").map(Number); return k+"-"+pad(Math.min(dia,new Date(y,m,0).getDate())); }
const idCopia = (serie,k) => serie+"_"+k.replace("-","");
const nomeMesCurto = k => { const [y,m]=k.split("-").map(Number); return new Date(y,m-1,1).toLocaleDateString("pt-BR",{month:"short",year:"numeric"}).replace(".","").replace(" de ","/"); };
function copiaPara(base,k,rec){
  const dia=base.dia||+base.vencimento.slice(8,10);
  const v=(base.tipo==="despesa" && catInfo("despesa",base.categoria).dia1)? k+"-01" : dataNoMes(k,dia);
  return {tipo:base.tipo, descricao:base.descricao, valor:base.valor, categoria:base.categoria, contato:base.contato||"", meio:base.meio||"", vencimento:v, pago:false, dataPagamento:null,
    serie:base.serie, recorrente:!!rec, dia, mov:base.mov||null, criadoEm:base.criadoEm||new Date().toISOString(), ordem: typeof base.ordem==="number"? base.ordem : Date.now()};
}
const daSerie = it => it.serie? state.items.filter(i=>i.serie===it.serie && i.id!==it.id) : [];
const proximosDaSerie = it => daSerie(it).filter(i=>i.vencimento>it.vencimento);
async function replicar(it,meses){
  const serie=it.serie||it.id, dia=it.dia||+it.vencimento.slice(8,10);
  if(!it.serie) await colL().doc(it.id).update({serie, dia});
  const ja=new Set([it, ...state.items.filter(i=>i.serie===serie)].map(i=>ym(i.vencimento)));
  let n=0;
  for(let j=1;j<=meses;j++){ const k=addMonths(ym(it.vencimento),j); if(ja.has(k)) continue; await colL().doc(idCopia(serie,k)).set(copiaPara({...it,serie,dia},k,false)); n++; }
  return n;
}
let gerandoRec=false;
// Onde cada série recorrente termina (cfg.recFim[serie] = último mês) e meses excluídos um a um (cfg.recPular = ids),
// para o app não recriar o que você apagou — mesmo quando o lançamento anterior está num mês fechado.
const fimSerie = sid => (state.cfg.recFim||{})[sid] || "";
const pulado = id => (state.cfg.recPular||[]).includes(id);
async function marcarFimSerie(sid,k){ if(!sid) return; await salvarCfg({recFim:{...(state.cfg.recFim||{}), [sid]:k}}); }
async function marcarPulado(id){ if(!id || pulado(id)) return; await salvarCfg({recPular:[...(state.cfg.recPular||[]), id].slice(-300)}); }
async function semFalhar(fn){ try{ await fn(); }catch(_){ } }
async function gerarRecorrencias(extra){
  if(gerandoRec || state.readOnly) return 0;
  gerandoRec=true; let n=0;
  try{
    const horiz=addMonths(ym(todayStr()),HORIZONTE_REC);
    const itens = extra? [...todosItens().filter(i=>i.id!==extra.id), extra] : todosItens();
    const series={}; for(const i of itens) if(i.serie) (series[i.serie]=series[i.serie]||[]).push(i);
    for(const [sid,its] of Object.entries(series)){
      const alem = x => x.recorrente && !x.pago && x.id!==sid && x.id.startsWith(sid+"_") && ym(x.vencimento)>horiz;
      for(const x of its) if(alem(x)){ await colL().doc(x.id).delete(); n++; }
      const restam=its.filter(x=>!alem(x)); if(!restam.length) continue;
      const ult=restam.reduce((a,b)=>a.vencimento>=b.vencimento?a:b);
      if(!ult.recorrente) continue;
      let k=ym(ult.vencimento);
      const fim=fimSerie(sid);
      while(addMonths(k,1)<=horiz){ k=addMonths(k,1); if(fim && k>fim) break; if(pulado(idCopia(sid,k))) continue; await colL().doc(idCopia(sid,k)).set(copiaPara(ult,k,true)); n++; }
    }
  }catch(e){}
  gerandoRec=false; return n;
}
async function tornarRecorrente(it){
  const serie=it.serie||it.id, dia=it.dia||+it.vencimento.slice(8,10);
  await colL().doc(it.id).update({serie, dia, recorrente:true});
  if(fimSerie(serie)){ const f={...(state.cfg.recFim||{})}; delete f[serie]; await salvarCfg({recFim:f}); }
  return gerarRecorrencias({...it, serie, dia, recorrente:true});
}
async function pararRecorrencia(it){
  let n=0;
  await marcarFimSerie(it.serie, ym(it.vencimento));
  for(const i of [it, ...daSerie(it)]){
    if(i.vencimento>it.vencimento){ await colL().doc(i.id).delete(); n++; }
    else if(i.recorrente) await semFalhar(()=>colL().doc(i.id).update({recorrente:false}));
  }
  return n;
}
let recFeita=false;
function recorrenciaAutomatica(){ if(recFeita || !itensOk || !cfgOk) return; recFeita=true; gerarRecorrencias(); }
function shiftDate(s,n){ const [y,m,d]=s.split("-").map(Number); const k=addMonths(y+"-"+pad(m),n); const [ny,nm]=k.split("-").map(Number); const last=new Date(ny,nm,0).getDate(); return k+"-"+pad(Math.min(d,last)); }
function closeSheet(){ $("sheetRoot").innerHTML=""; }
function toast(msg){ $("toastRoot").innerHTML=`<div class="toast" role="status">${esc(msg)}</div>`; clearTimeout(toast.t); toast.t=setTimeout(()=>$("toastRoot").innerHTML="",Math.max(2200,String(msg).length*55)); }

function openSaldo(){
  if(state.readOnly) return;
  $("sheetRoot").innerHTML=`<div class="sheet-bg" id="sbg"><form class="sheet" id="frm" novalidate>
    <div class="sechead"><h2>Saldo em caixa</h2><button type="button" class="iconbtn" id="sx" aria-label="Fechar">✕</button></div>
    <p style="margin:0;color:var(--muted);font-size:14px">Quanto você tem hoje na conta corrente. Não inclua investimentos: eles aparecem em “Em investimento”.</p>
    <div class="field"><label for="fSI">Saldo na conta corrente hoje (R$)</label><input id="fSI" inputmode="decimal" value="${br2(caixaHoje())}"></div>
    <div class="err" id="ferr" hidden></div>
    <div class="actions"><button class="btn primary" type="submit">Salvar saldo</button></div></form></div>`;
  $("sx").onclick=closeSheet; $("sbg").onclick=e=>{ if(e.target.id==="sbg") closeSheet(); };
  $("frm").onsubmit=async e=>{ e.preventDefault(); const v=parseFloat($("fSI").value.replace(/\./g,"").replace(",",".")); if(isNaN(v)){ $("ferr").textContent="Digite um número, por exemplo 12.500,00."; $("ferr").hidden=false; return; }
    try{ await docG().set({...state.cfg, ajusteCaixa:ajusteCaixaPara(v)}); closeSheet(); toast("Saldo em caixa atualizado"); }catch(err){ $("ferr").textContent="Não foi possível salvar agora."; $("ferr").hidden=false; } };
}

/* ---------- bibliotecas sob demanda ---------- */
const LIB = {
  xlsx: "/vendor/xlsx-0.20.3.full.min.js",
  jspdf: "/vendor/jspdf-4.2.1.umd.js",
  autotable: "/vendor/jspdf-autotable-5.0.9.min.js"
};
const libsCarregadas = {};
function carregarLib(src){
  return libsCarregadas[src] || (libsCarregadas[src] = new Promise((ok,falha)=>{
    const s=document.createElement("script"); s.src=src; s.onload=ok;
    s.onerror=()=>{ delete libsCarregadas[src]; falha(new Error("lib")); };
    document.head.appendChild(s);
  }));
}
async function salvarArquivo(nome, dados){
  const blob = dados instanceof Blob? dados : new Blob([dados]);
  const file = (()=>{ try{ return new File([blob], nome, {type: blob.type||"application/octet-stream"}); }catch(_){ return null; } })();
  // No iPhone (app na tela de início), a folha de compartilhar permite "Salvar em Arquivos".
  if(file && navigator.canShare && /iPhone|iPad|iPod/.test(navigator.userAgent) && navigator.canShare({files:[file]})){
    try{ await navigator.share({files:[file], title:nome}); return {status:"saved"}; }
    catch(e){ if(e && e.name==="AbortError") throw {code:"declined"}; }
  }
  const url=URL.createObjectURL(blob), a=document.createElement("a");
  a.href=url; a.download=nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 4000);
  return {status:"saved"};
}
function msgDownload(e){
  const c=e&&e.code;
  if(c==="declined") return "";
  if(c==="rate_limited") return "Já há um download aguardando sua confirmação. Responda a ele e tente de novo.";
  return "Não foi possível baixar o arquivo agora. Tente de novo.";
}

/* ---------- importar planilha ---------- */
const COLS = {
  data:["data","dt","date","data lancamento","data do lancamento","data de lancamento","vencimento","dia"],
  descricao:["descricao","historico","item","nome","lancamento","detalhe","detalhes","descricao do lancamento"],
  valor:["valor","valor (r$)","valor r$","value","montante","quantia","total","preco"],
  tipo:["tipo","natureza","entrada/saida","entrada ou gasto","e/s","movimento"],
  categoria:["categoria","category","grupo","classificacao"],
  contato:["para quem / de quem","para quem","de quem","contato","fornecedor","cliente","favorecido","estabelecimento","loja"],
  pago:["pago","status","situacao","recebido","pago?","quitado"],
  meio:["meio de pagamento","meio","forma de pagamento","pagamento","forma","cartao","conta","pago com"]
};
function achaColunas(linha){
  const m={};
  linha.forEach((cel,i)=>{ const h=norm(cel).replace(/\s+/g," "); for(const [k,lista] of Object.entries(COLS)){ if(m[k]===undefined && lista.includes(h)) m[k]=i; } });
  return m;
}
function serialParaData(n){ const d=new Date(Date.UTC(1899,11,30)+Math.round(n)*86400000); return d.getUTCFullYear()+"-"+pad(d.getUTCMonth()+1)+"-"+pad(d.getUTCDate()); }
function parseData(v){
  if(v===null||v===undefined||v==="") return null;
  if(typeof v==="number") return (v>20000&&v<90000)? serialParaData(v) : null;
  if(v instanceof Date && !isNaN(v)) return v.getFullYear()+"-"+pad(v.getMonth()+1)+"-"+pad(v.getDate());
  const s=String(v).trim();
  let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if(m) return valida(+m[1],+m[2],+m[3]);
  m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/);
  if(m){ let y=m[3]? +m[3] : +todayStr().slice(0,4); if(y<100) y+=2000; return valida(y,+m[2],+m[1]); }
  return null;
  function valida(y,mo,d){ if(mo<1||mo>12||d<1||d>new Date(y,mo,0).getDate()) return null; return y+"-"+pad(mo)+"-"+pad(d); }
}
function parseValor(v){
  if(typeof v==="number") return v;
  let s=String(v??"").trim(); if(!s) return NaN;
  const neg=/^\(.*\)$/.test(s)||s.includes("-");
  s=s.replace(/[^\d.,]/g,"");
  if(s.includes(",")) s=s.replace(/\./g,"").replace(",",".");
  else if(!/^\d+\.\d{1,2}$/.test(s)) s=s.replace(/\./g,"");
  const n=parseFloat(s); return isNaN(n)? NaN : (neg? -n : n);
}
function parseTipo(v){
  const s=norm(v); if(!s) return null;
  if(/aplic|aporte|investi/.test(s)) return "aplicacao";
  if(/resgat/.test(s)) return "resgate";
  if(/rendiment|rendeu|dividend|juros receb/.test(s)) return "rendimento";
  if(/^(e|c|\+)$/.test(s)||/entr|receit|credit|recebi|ganho|renda/.test(s)) return "receita";
  if(/^(s|d|g|-)$/.test(s)||/gast|desp|said|debit|pag|compra/.test(s)) return "despesa";
  return null;
}
const parsePago = v => ["sim","s","x","pago","paga","recebido","recebida","ok","true","1","yes","quitado","quitada"].includes(norm(v));

function lerCSV(texto){
  const primeira=(texto.split(/\r?\n/).find(l=>l.trim())||"");
  const sep=[";","\t",","].map(c=>[c,primeira.split(c).length]).sort((a,b)=>b[1]-a[1])[0][0];
  const linhas=[]; let lin=[], cel="", aspas=false;
  for(let i=0;i<texto.length;i++){
    const c=texto[i];
    if(aspas){ if(c==='"'){ if(texto[i+1]==='"'){ cel+='"'; i++; } else aspas=false; } else cel+=c; continue; }
    if(c==='"') aspas=true;
    else if(c===sep){ lin.push(cel); cel=""; }
    else if(c==="\n"||c==="\r"){ if(c==="\r"&&texto[i+1]==="\n") i++; lin.push(cel); linhas.push(lin); lin=[]; cel=""; }
    else cel+=c;
  }
  if(cel!==""||lin.length){ lin.push(cel); linhas.push(lin); }
  return linhas.filter(l=>l.some(c=>String(c).trim()!==""));
}
async function lerArquivo(file){
  const buf=await file.arrayBuffer();
  if(/\.csv$/i.test(file.name)){
    let txt=new TextDecoder("utf-8").decode(buf);
    if(txt.includes("\uFFFD")) txt=new TextDecoder("windows-1252").decode(buf);
    return lerCSV(txt.replace(/^﻿/,""));
  }
  await carregarLib(LIB.xlsx);
  const wb=window.XLSX.read(buf,{type:"array"});
  const ws=wb.Sheets[wb.SheetNames[0]];
  return window.XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:""}).filter(l=>l.some(c=>String(c).trim()!==""));
}
function analisar(linhas, modoSinal){
  let hi=-1, mapa=null;
  for(let i=0;i<Math.min(10,linhas.length);i++){ const m=achaColunas(linhas[i]); if(m.data!==undefined && m.valor!==undefined){ hi=i; mapa=m; break; } }
  if(hi<0) return {erro:"Não encontrei as colunas Data e Valor. A primeira linha da planilha precisa ter os títulos das colunas, como na planilha modelo."};
  const corte=corteRet(retAtual());
  const existentes=new Set(state.items.map(i=>i.vencimento+"|"+i.valor.toFixed(2)+"|"+norm(i.descricao)));
  const temNeg = linhas.slice(hi+1).some(l=>parseValor(l[mapa.valor])<0);
  const modo = modoSinal || (temNeg? "sinal" : "gastos");
  const vistos=new Set();
  const out=linhas.slice(hi+1).map((l,k)=>{
    const linhaN=hi+2+k;
    const data=parseData(l[mapa.data]);
    const bruto=parseValor(l[mapa.valor]);
    if(!data) return {linha:linhaN, st:"erro", motivo:"data inválida"};
    if(isNaN(bruto)||bruto===0) return {linha:linhaN, st:"erro", motivo:"valor inválido"};
    let tipo = mapa.tipo!==undefined? parseTipo(l[mapa.tipo]) : null;
    if(!tipo) tipo = modo==="entradas"? "receita" : modo==="gastos"? "despesa" : (bruto<0? "despesa" : "receita");
    let mov=null; if(tipo==="aplicacao"||tipo==="resgate"||tipo==="rendimento"){ mov=tipo; tipo=tipoDoMov(mov); }
    const catTxt = mapa.categoria!==undefined? String(l[mapa.categoria]).trim() : "";
    const cats= mov? catsInv().map(nome=>({nome})) : catsDe(tipo);
    let cat = catTxt? ((cats.find(c=>norm(c.nome)===norm(catTxt))||{}).nome || catTxt) : (mov? catsInv()[0] : tipo==="receita"? "Outras entradas" : "Outros gastos");
    if(mov && !catsInv().includes(cat)) cat=catsInv()[0];
    const desc = (mapa.descricao!==undefined? String(l[mapa.descricao]).trim() : "") || catTxt || "Lançamento importado";
    let venc=data;
    if(!mov && tipo==="despesa" && catInfo("despesa",cat).dia1) venc=venc.slice(0,8)+"01";
    const item={tipo, mov, descricao:desc.slice(0,120), valor:Math.round(Math.abs(bruto)*100)/100, categoria:cat.slice(0,40), vencimento:venc,
      contato: mapa.contato!==undefined? String(l[mapa.contato]).trim().slice(0,80) : "",
      pago: mapa.pago!==undefined? parsePago(l[mapa.pago]) : false,
      meioNome: mapa.meio!==undefined? String(l[mapa.meio]).trim().slice(0,40) : ""};
    const chave=item.vencimento+"|"+item.valor.toFixed(2)+"|"+norm(item.descricao);
    if(item.vencimento<corte) return {linha:linhaN, st:"fora", motivo:`anterior a ${dataBR(corte)}, fora do tempo de histórico`, item};
    if(existentes.has(chave)) return {linha:linhaN, st:"dup", motivo:"já existe no Keepy", item};
    if(vistos.has(chave)) return {linha:linhaN, st:"dup", motivo:"repetido na planilha", item};
    vistos.add(chave);
    return {linha:linhaN, st:"ok", item};
  });
  return {linhas:out, temTipo: mapa.tipo!==undefined, modo, temNeg};
}

let imp=null;
function openImport(){
  imp={linhas:null, analise:null, modo:null, nome:""};
  $("sheetRoot").innerHTML=`<div class="sheet-bg" id="sbg"><div class="sheet" role="dialog" aria-labelledby="impT">
    <div class="sechead"><h2 id="impT">Importar planilha</h2><button type="button" class="iconbtn" id="sx" aria-label="Fechar">✕</button></div>
    <p class="muted" style="font-size:14px">Use um arquivo do Excel (.xlsx), do Google Planilhas baixado como .xlsx, ou CSV. A primeira linha precisa ter os títulos das colunas.</p>
    <div class="colsimp">
      <span><b>Data</b> obrigatória</span><span><b>Descrição</b></span><span><b>Valor</b> obrigatório</span>
      <span><b>Tipo</b> Entrada, Saída, Aplicação, Resgate ou Rendimento</span><span><b>Categoria</b></span><span><b>Para quem / De quem</b></span><span><b>Pago</b> Sim ou Não</span><span><b>Meio de pagamento</b></span>
    </div>
    <div class="actions">
      <button type="button" class="btn" id="impModelo">Baixar planilha modelo</button>
      <label class="btn primary filebtn" for="impFile">Escolher arquivo</label>
      <input type="file" id="impFile" class="sr" accept=".xlsx,.xls,.csv,.ods">
    </div>
    <div id="impRes" class="sec"></div>
  </div></div>`;
  $("sx").onclick=closeSheet; $("sbg").onclick=e=>{ if(e.target.id==="sbg") closeSheet(); };
  $("impModelo").onclick=baixarModelo;
  $("impFile").onchange=async e=>{
    const f=e.target.files[0]; if(!f) return;
    const box=$("impRes"); box.innerHTML=`<div class="hint">Lendo ${esc(f.name)}…</div>`;
    try{ imp.linhas=await lerArquivo(f); imp.nome=f.name; imp.modo=null; mostrarAnalise(); }
    catch(err){ box.innerHTML=`<div class="err">Não consegui ler esse arquivo. Confira se é uma planilha .xlsx ou .csv e tente de novo.</div>`; }
    e.target.value="";
  };
}
function mostrarAnalise(){
  const box=$("impRes"); if(!box) return;
  const a=analisar(imp.linhas, imp.modo); imp.analise=a;
  if(a.erro){ box.innerHTML=`<div class="err">${esc(a.erro)}</div>`; return; }
  imp.modo=a.modo;
  const ok=a.linhas.filter(x=>x.st==="ok"), dup=a.linhas.filter(x=>x.st==="dup"), fora=a.linhas.filter(x=>x.st==="fora"), err=a.linhas.filter(x=>x.st==="erro");
  const r=somar(ok.map(x=>x.item),"receita"), g=somar(ok.map(x=>x.item),"despesa");
  const prob=[...err,...dup,...fora].sort((x,y)=>x.linha-y.linha);
  box.innerHTML=`
    <div class="impresumo"><b>${esc(imp.nome)}</b><span>${a.linhas.length} ${a.linhas.length===1?"linha":"linhas"} · <b class="pos">${ok.length} ${ok.length===1?"pronta":"prontas"} para importar</b>${prob.length?` · ${prob.length} ignoradas`:""}</span>
      ${ok.length?`<span><span class="pos">+ ${fmt(r)}</span> em entradas · <span class="neg">− ${fmt(g)}</span> em saídas</span>`:""}</div>
    ${a.temTipo? "" : `<div class="field"><label for="impModo">A planilha não tem coluna Tipo. Como ler os valores?</label><select id="impModo">
      <option value="gastos" ${a.modo==="gastos"?"selected":""}>Todos são saídas</option>
      <option value="sinal" ${a.modo==="sinal"?"selected":""}>Negativos são saídas, positivos são entradas</option>
      <option value="entradas" ${a.modo==="entradas"?"selected":""}>Todos são entradas</option></select></div>`}
    ${ok.length? `<div class="label">Prévia</div><div class="list">${ok.slice(0,8).map((x,i)=>rowHTML({...x.item,id:"prev"+i})).join("")}</div>${ok.length>8?`<div class="hint">e mais ${ok.length-8}…</div>`:""}` : ""}
    ${prob.length? `<details class="probs"><summary>${prob.length} ${prob.length===1?"linha ignorada":"linhas ignoradas"}</summary><ul>${prob.slice(0,30).map(x=>`<li>Linha ${x.linha}: ${esc(x.motivo)}</li>`).join("")}${prob.length>30?`<li>e mais ${prob.length-30}…</li>`:""}</ul></details>` : ""}
    <div class="err" id="impErr" hidden></div>
    <div class="actions"><button type="button" class="btn primary" id="impGo" ${ok.length?"":"disabled"}>${ok.length? `Importar ${ok.length} ${ok.length===1?"lançamento":"lançamentos"}` : "Nada para importar"}</button></div>`;
  box.querySelectorAll(".row").forEach(rw=>{ rw.removeAttribute("role"); rw.removeAttribute("tabindex"); rw.style.cursor="default"; });
  if($("impModo")) $("impModo").onchange=e=>{ imp.modo=e.target.value; mostrarAnalise(); };
  $("impGo").onclick=async()=>{
    const b=$("impGo"); b.disabled=true;
    const base=Date.now(); let n=0;
    try{
      const novosM=[...new Set(ok.map(x=>x.item.meioNome).filter(n=>n && !meiosLista().some(m=>norm(m.nome)===norm(n))))].map(n=>({id:novoIdMeio(), nome:n, tipo:tipoPorNome(n)}));
      if(novosM.length) await salvarMeios([...meiosLista(), ...novosM]);
      const todosM=[...meiosLista(), ...novosM];
      for(const x of ok){
        const {meioNome:mn, ...it0}=x.item;
        const it={...it0, meio: mn? ((todosM.find(m=>norm(m.nome)===norm(mn))||{}).id||"") : meioPadrao()};
        await colL().add({...it, dataPagamento: it.pago? it.vencimento : null, criadoEm:new Date().toISOString(), ordem: base+n});
        n++; b.textContent=`Importando ${n} de ${ok.length}…`;
      }
      closeSheet(); toast(`${n} ${n===1?"lançamento importado":"lançamentos importados"}`);
    }catch(e){
      const er=$("impErr"); er.textContent = (e&&e.code==="quota_exceeded"? "O espaço do Keepy acabou. " : "A importação parou no meio. ") + `${n} de ${ok.length} foram importados. Escolha o arquivo de novo para importar o restante; os que já entraram serão ignorados.`; er.hidden=false; b.disabled=false; b.textContent="Tentar de novo";
    }
  };
}
async function baixarModelo(){
  const b=$("impModelo"); b.disabled=true;
  try{
    await carregarLib(LIB.xlsx);
    const X=window.XLSX;
    const ws=X.utils.aoa_to_sheet([
      ["Data","Descrição","Valor","Tipo","Categoria","Meio de pagamento","Para quem / De quem","Pago"],
      ["30/10/2026","Salário",4764.17,"Entrada","Salário","Débito em conta","Empresa","Não"],
      ["31/10/2026","Mercado",95.33,"Saída","Mercado","Cartão Inter","Supermercado","Não"],
      ["01/11/2026","Spotify",40.90,"Saída","Assinaturas","Cartão Inter","","Sim"]
    ]);
    ws["!cols"]=[{wch:12},{wch:28},{wch:12},{wch:10},{wch:18},{wch:20},{wch:22},{wch:8}];
    const wb=X.utils.book_new(); X.utils.book_append_sheet(wb,ws,"Lançamentos");
    const out=X.write(wb,{type:"array",bookType:"xlsx"});
    await salvarArquivo("modelo-keepy.xlsx", new Uint8Array(out));
  }catch(e){ const m=e&&e.code? msgDownload(e) : "Não foi possível gerar a planilha modelo agora."; if(m) toast(m); }
  b.disabled=false;
}

/* ---------- exportar PDF ---------- */
function resumoDe(itens){
  const grupo=tipo=>{ const m={}; itens.filter(i=>i.tipo===tipo && !isInv(i)).forEach(i=>{ m[i.categoria]=(m[i.categoria]||0)+i.valor; }); return Object.entries(m).sort((a,b)=>b[1]-a[1]); };
  const R=grupo("receita"), G=grupo("despesa");
  const tr=R.reduce((a,x)=>a+x[1],0), gastos=G.reduce((a,x)=>a+x[1],0);
  const aplic=itens.filter(i=>movOf(i)==="aplicacao").reduce((a,i)=>a+i.valor,0), resg=itens.filter(i=>movOf(i)==="resgate").reduce((a,i)=>a+i.valor,0);
  const rend=itens.filter(i=>movOf(i)==="rendimento").reduce((a,i)=>a+i.valor,0);
  return {R,G,tr,gastos,aplic,resg,rend,inv:aplic-resg,sobra:tr-gastos-aplic+resg};
}
function mesesDisponiveis(){
  const ks=new Set(state.items.map(i=>ym(i.vencimento))); ks.add(state.month);
  const ord=[...ks].sort(); const out=[]; let k=ord[0];
  while(k<=ord[ord.length-1]){ out.push(k); k=addMonths(k,1); }
  return out;
}
const nomeMes = k => { const [y,m]=k.split("-").map(Number); return monthName(y,m); };
function openExport(){
  const ms=mesesDisponiveis(), opt=sel=>ms.map(k=>`<option value="${k}" ${k===sel?"selected":""}>${esc(nomeMes(k))}</option>`).join("");
  $("sheetRoot").innerHTML=`<div class="sheet-bg" id="sbg"><form class="sheet" id="frmPdf" novalidate>
    <div class="sechead"><h2>Exportar relatório em PDF</h2><button type="button" class="iconbtn" id="sx" aria-label="Fechar">✕</button></div>
    <p class="muted" style="font-size:14px">O relatório traz seus recursos, o resumo por categoria e a lista de lançamentos do período.</p>
    <div class="grid2">
      <div class="field"><label for="pdfIni">De</label><select id="pdfIni">${opt(state.month)}</select></div>
      <div class="field"><label for="pdfFim">Até</label><select id="pdfFim">${opt(state.month)}</select></div>
    </div>
    <div class="err" id="pdfErr" hidden></div>
    <div class="actions"><button class="btn primary" type="submit" id="pdfGo">Gerar PDF</button></div>
  </form></div>`;
  $("sx").onclick=closeSheet; $("sbg").onclick=e=>{ if(e.target.id==="sbg") closeSheet(); };
  $("frmPdf").onsubmit=async e=>{
    e.preventDefault();
    let ini=$("pdfIni").value, fim=$("pdfFim").value; if(fim<ini) [ini,fim]=[fim,ini];
    const b=$("pdfGo"), er=$("pdfErr"); er.hidden=true; b.disabled=true; b.textContent="Gerando…";
    try{
      const blob=await gerarPDF(ini,fim);
      b.textContent="Baixando…";
      await salvarArquivo(`keepy-relatorio-${ini}${ini!==fim?"-a-"+fim:""}.pdf`, blob);
      closeSheet(); toast("Relatório salvo");
    }catch(err){
      const m = err&&err.code? msgDownload(err) : "Não foi possível gerar o PDF agora. Verifique a conexão e tente de novo.";
      if(m){ er.textContent=m; er.hidden=false; }
      b.disabled=false; b.textContent="Gerar PDF";
    }
  };
}
function logoPDF(doc,x,y,s){
  const k=s/1024;
  doc.setFillColor(11,84,62); doc.roundedRect(x,y,s,s,230*k,230*k,"F");
  doc.setFillColor(242,244,241); doc.roundedRect(x+300*k,y+210*k,130*k,604*k,65*k,65*k,"F");
  doc.setDrawColor(242,244,241); doc.setLineWidth(130*k); doc.setLineCap("round"); doc.line(x+470*k,y+600*k,x+700*k,y+800*k);
  doc.setFillColor(242,193,78); doc.circle(x+640*k,y+400*k,128*k,"F");
  doc.setDrawColor(217,164,44); doc.setLineWidth(18*k); doc.circle(x+640*k,y+400*k,84*k,"S");
  doc.setLineCap("butt");
}
async function gerarPDF(ini,fim){
  await carregarLib(LIB.jspdf); await carregarLib(LIB.autotable);
  const { jsPDF } = window.jspdf;
  const doc=new jsPDF({unit:"mm",format:"a4"});
  const W=210, M=14, verde=[14,106,78], tinta=[21,32,27], cinza=[94,107,100], linha=[214,220,213], pos=[14,122,79], neg=[184,58,38];
  const itens=state.items.filter(i=>{ const k=ym(i.vencimento); return k>=ini && k<=fim; }).sort((a,b)=>a.vencimento.localeCompare(b.vencimento)||ordemOf(a)-ordemOf(b));
  const periodo = ini===fim? nomeMes(ini) : `${nomeMes(ini)} a ${nomeMes(fim)}`;
  const cap = s => s.charAt(0).toUpperCase()+s.slice(1);
  const money = v => fmt(v).replace(/ /g," ");

  doc.setFillColor(...verde); doc.rect(0,0,W,32,"F");
  logoPDF(doc,M,8,16);
  doc.setTextColor(255,255,255); doc.setFont("helvetica","bold"); doc.setFontSize(20); doc.text("Keepy",M+21,17);
  doc.setFont("helvetica","normal"); doc.setFontSize(9.5); doc.text("Relatório financeiro"+(nomeExibido()?" de "+nomeExibido():""),M+21,23);
  doc.setFont("helvetica","bold"); doc.setFontSize(12); doc.text(cap(periodo),W-M,17,{align:"right"});
  doc.setFont("helvetica","normal"); doc.setFontSize(9); doc.text("Gerado em "+dataBR(todayStr()),W-M,23,{align:"right"});

  // Saldos do período (pela data de lançamento): o que havia no início e o que ficou no fim.
  const sinalCx = sinalCaixa;
  const antes = state.items.filter(i=>ym(i.vencimento)<ini), doPer = state.items.filter(i=>{ const k=ym(i.vencimento); return k>=ini && k<=fim; });
  const cxIni = baseCaixa() + antes.reduce((a,i)=>a+sinalCx(i),0), cxFim = cxIni + doPer.reduce((a,i)=>a+sinalCx(i),0);
  const rsIni = baseReserva() + antes.filter(isInv).reduce((a,i)=>a+sinalRes(i),0), rsFim = rsIni + doPer.filter(isInv).reduce((a,i)=>a+sinalRes(i),0);
  const mIni=nomeMes(ini).split(" de ")[0], mFim=nomeMes(fim).split(" de ")[0];
  const kpis=[["Caixa no início de "+mIni,cxIni],["Reservas no início de "+mIni,rsIni],["Caixa no fim de "+mFim,cxFim],["Reservas no fim de "+mFim,rsFim]];
  let y=40; const bw=(W-2*M-3*4)/4;
  kpis.forEach(([t,v],i)=>{
    const x=M+i*(bw+4);
    doc.setDrawColor(...linha); doc.setLineWidth(0.3); doc.roundedRect(x,y,bw,20,2,2,"S");
    doc.setTextColor(...cinza); doc.setFontSize(7.5); doc.setFont("helvetica","bold"); doc.text(t.toUpperCase(),x+3,y+6,{maxWidth:bw-6});
    doc.setTextColor(...(v<0?neg:tinta)); doc.setFontSize(12); doc.text(money(v),x+3,y+15);
  });
  y+=30;

  const r=resumoDe(itens);
  const corpo=[[{content:"Entradas",styles:{fontStyle:"bold"}},{content:money(r.tr),styles:{fontStyle:"bold",textColor:pos}}],
    ...r.R.map(([c,v])=>["    "+c,money(v)]),
    [{content:"Saídas",styles:{fontStyle:"bold"}},{content:money(-r.gastos),styles:{fontStyle:"bold",textColor:neg}}],
    ...r.G.map(([c,v])=>["    "+c,money(-v)]),
    [{content:"Sobra do período (entradas - saídas)",styles:{fontStyle:"bold"}},{content:money(r.tr-r.gastos),styles:{fontStyle:"bold",textColor:(r.tr-r.gastos)<0?neg:pos}}],
    ["Aplicado em investimentos (não é saída)",money(r.aplic)],
    ...(r.resg? [["Resgatado de investimentos (não é entrada)",money(r.resg)]] : []),
    [{content:"Variação do caixa (sobra - aplicado + resgatado)",styles:{fontStyle:"bold"}},{content:money(r.sobra),styles:{fontStyle:"bold",textColor:r.sobra<0?neg:pos}}],
    ...(r.rend? [[ "Rendimentos dos investimentos (ficam nas reservas)", {content:money(r.rend),styles:{textColor:pos}} ]] : [])];
  doc.setTextColor(...tinta); doc.setFont("helvetica","bold"); doc.setFontSize(13); doc.text("Resumo do período",M,y);
  doc.autoTable({startY:y+3, margin:{left:M,right:M}, body:corpo, theme:"plain",
    styles:{fontSize:9.5, cellPadding:{top:1.6,bottom:1.6,left:2,right:2}, textColor:tinta, lineColor:linha, lineWidth:{bottom:0.2}},
    columnStyles:{1:{halign:"right",cellWidth:45}}});
  y=doc.lastAutoTable.finalY+10;

  if(ini!==fim){
    const meses=[]; let k=ini; while(k<=fim){ meses.push(k); k=addMonths(k,1); }
    doc.setFont("helvetica","bold"); doc.setFontSize(13); doc.text("Mês a mês",M,y);
    doc.autoTable({startY:y+3, margin:{left:M,right:M}, theme:"plain",
      head:[["Mês","Entradas","Saídas","Investido (líquido)","Sobra"]],
      body:meses.map(k=>{ const x=resumoDe(itens.filter(i=>ym(i.vencimento)===k)); return [cap(nomeMes(k)),money(x.tr),money(-x.gastos),money(x.inv),money(x.tr-x.gastos)]; }),
      styles:{fontSize:9, cellPadding:1.8, textColor:tinta, lineColor:linha, lineWidth:{bottom:0.2}},
      headStyles:{fontStyle:"bold", textColor:cinza, fontSize:8},
      columnStyles:{1:{halign:"right"},2:{halign:"right"},3:{halign:"right"},4:{halign:"right"}}});
    y=doc.lastAutoTable.finalY+10;
  }

  doc.setFont("helvetica","bold"); doc.setFontSize(13); doc.setTextColor(...tinta); doc.text(`Lançamentos (${itens.length})`,M,y);
  doc.autoTable({startY:y+3, margin:{left:M,right:M,bottom:16}, theme:"plain",
    head:[["Data","Descrição","Categoria","Pagamento","Valor","Situação"]],
    body: itens.length? itens.map(i=>[dataBR(i.vencimento), i.descricao, i.categoria, meioNome(i.meio)||"", (i.tipo!=="despesa"?"+ ":"- ")+money(i.valor), i.pago?(isInv(i)? ({resgate:"Resgatado",rendimento:"Creditado"}[movOf(i)]||"Aplicado") : i.tipo==="receita"?"Recebido":"Pago"):"Em aberto"]) : [[{content:"Nenhum lançamento no período.",colSpan:6,styles:{textColor:cinza}}]],
    styles:{fontSize:8.5, cellPadding:1.6, textColor:tinta, lineColor:linha, lineWidth:{bottom:0.2}, overflow:"linebreak"},
    headStyles:{fontStyle:"bold", textColor:cinza, fontSize:7.5},
    columnStyles:{0:{cellWidth:20},2:{cellWidth:30},3:{cellWidth:32},4:{halign:"right",cellWidth:27},5:{cellWidth:18}},
    didParseCell:d=>{ if(d.section==="body" && d.column.index===4 && itens[d.row.index]) d.cell.styles.textColor = itens[d.row.index].tipo==="receita"? pos : neg; }});

  const n=doc.internal.getNumberOfPages();
  for(let p=1;p<=n;p++){
    doc.setPage(p); doc.setFont("helvetica","normal"); doc.setFontSize(8); doc.setTextColor(...cinza);
    doc.text("Keepy · "+cap(periodo),M,290); doc.text(`Página ${p} de ${n}`,W-M,290,{align:"right"});
  }
  return doc.output("blob");
}

/* ---------- fechar o mês + relatório por e-mail ---------- */
// O administrador fecha cada mês que terminou. Mês fechado não aceita lançamentos nem mudanças.
// Só meses fechados têm o PDF enviado para o e-mail da conta; só depois de enviado o mês pode sair do histórico.
const fechadoAte = () => /^\d{4}-\d{2}$/.test(state.cfg.fechadoAte||"")? state.cfg.fechadoAte : "";
const mesFechado = k => !!fechadoAte() && k<=fechadoAte();
const itemFechado = i => !!i && !!i.vencimento && mesFechado(ym(i.vencimento));
const tituloBackup = k => { const nm=nomeMes(k); return `Keepy – ${nm.charAt(0).toUpperCase()+nm.slice(1)}.pdf`; };
const msgFechado = k => `${cap1(nomeMes(k))} está fechado. ${k===fechadoAte()? "Reabra o mês em Lançamentos para alterar." : "Só o último mês fechado pode ser reaberto."}`;
const cap1 = t => t.charAt(0).toUpperCase()+t.slice(1);
// Próximo mês que já terminou e ainda não foi fechado (o mais antigo primeiro).
function proximoAFechar(){
  const ultimo=addMonths(ym(todayStr()),-1);
  const meses=[...new Set(state.items.map(i=>ym(i.vencimento)))].sort();
  const k = meses.find(m=>(!fechadoAte() || m>fechadoAte()));
  return k && k<=ultimo? k : null;
}
async function salvarCfg(extra){ state.cfg={...state.cfg, ...extra}; await docG().set(state.cfg); }
async function fecharMes(k, btn){
  if(!btn.dataset.armed){ btn.dataset.armed="1"; btn.classList.add("danger","armed"); btn.textContent=`Confirmar: fechar ${nomeMes(k).split(" de ")[0]}`; return; }
  btn.disabled=true; btn.textContent="Fechando…";
  try{
    await salvarCfg({fechadoAte:k}); fichasAutomaticas();
    toast(`${cap1(nomeMes(k))} fechado`);
    render(); enviarPendentes();
  }catch(e){ toast("Não foi possível fechar o mês agora. Verifique a conexão."); btn.disabled=false; }
}
async function reabrirMes(btn){
  const k=fechadoAte(); if(!k) return;
  if(!btn.dataset.armed){ btn.dataset.armed="1"; btn.classList.add("danger","armed"); btn.textContent=`Confirmar: reabrir ${nomeMes(k).split(" de ")[0]}`; return; }
  btn.disabled=true;
  try{
    const ant=addMonths(k,-1), extra={fechadoAte: state.items.some(i=>ym(i.vencimento)<=ant)? ant : ""};
    if(state.cfg.backupAte && state.cfg.backupAte>=k) extra.backupAte = ant;
    await salvarCfg(extra); fichasAutomaticas(); toast(`${cap1(nomeMes(k))} reaberto. Ao fechar de novo, o relatório é reenviado.`); render();
  }catch(e){ toast("Não foi possível reabrir agora."); btn.disabled=false; }
}
function bannerFechar(k, ondeLanc){
  if(!k || state.readOnly) return "";
  const mes=nomeMes(k).split(" de ")[0];
  return `<div class="banner fechar"><span><b>${cap1(mes)} terminou.</b> Confira os lançamentos e feche o mês. Depois de fechado, ninguém mais altera ${mes}${state.cfg.backupEmail?` e o relatório em PDF vai para o seu e-mail`:" e o relatório em PDF fica guardado"}.</span>${ondeLanc||state.month===k? "" : `<button class="btn sm" data-vermes="${k}">Ver ${mes}</button>`}<button class="btn primary sm" data-fecharmes="${k}">Fechar ${mes}</button></div>`;
}
function bannerFechado(k){
  if(!mesFechado(k)) return "";
  const enviado = state.cfg.backupAte && k<=state.cfg.backupAte;
  const podeReabrir = k===fechadoAte();
  return `<div class="banner fechado"><span>🔒 <b>${cap1(nomeMes(k))} está fechado.</b> ${state.cfg.backupEmail? (enviado? "Relatório enviado por e-mail." : "Relatório aguardando envio por e-mail.") : (enviado? "Relatório guardado." : "Guardando o relatório…")}</span>${podeReabrir? `<button class="btn sm" data-reabrir="1">Reabrir</button>` : ""}</div>`;
}
// Mesmos números do topo de Lançamentos: entradas, gastos (com as faturas do mês) e o que sobrou no caixa.
function resumoMes(k){
  const mes=doMes(k);
  const rec=somar(mes,"receita",i=>!isInv(i)), des=somar(mes,"despesa",i=>!isInv(i)&&!isCredito(i))+faturasDoMes(k).reduce((a,x)=>a+x.valor,0), invL=mes.filter(i=>isInv(i)&&movOf(i)!=="rendimento").reduce((a,i)=>a+sinalRes(i),0);
  // Aplicação não é gasto: a sobra é entradas − gastos; o que foi investido vai à parte.
  return {entradas:fmt(rec), gastos:fmt(des), saldo:fmt(rec-des), investido: invL>0? fmt(invL) : "", resgatado: invL<0? fmt(-invL) : ""};
}
// Ficha do mês: totais de cada mês fechado, guardados em cfg/fichas. Continuam existindo depois que os lançamentos saem do histórico.
const docF = () => state.db.doc(state.base+"/fichas");
const fichas = () => (state.fichas&&state.fichas.meses)||{};
function montarFicha(k){
  const r2=v=>Math.round(v*100)/100, obj=l=>Object.fromEntries(l.map(([c,v])=>[c,r2(v)]));
  const r=resumoDe(doMes(k)), fim=addMonths(k,1)+"-00";
  return {entradas:r2(r.tr), saidas:r2(r.gastos), aplicado:r2(r.aplic), resgatado:r2(r.resg), rendimento:r2(r.rend),
    caixa:r2(saldoRealizadoAte(fim)), reservas:r2(baseReserva()+state.items.filter(i=>isInv(i)&&i.pago&&(i.dataPagamento||i.vencimento)<=fim).reduce((a,i)=>a+sinalRes(i),0)),
    catSaidas:obj(r.G), catEntradas:obj(r.R)};
}
// Cria a ficha que falta de cada mês fechado e descarta a de mês reaberto. Nunca refaz uma ficha pronta nem mexe em mês que já saiu do histórico.
// Uma gravação por vez: a cópia em memória muda antes de o servidor confirmar, então quem vem depois espera a resposta.
let filaFichas=Promise.resolve();
const naFila = fn => { const p=filaFichas.then(fn); filaFichas=p.catch(()=>{}); return p; };
const atualizarFichas = () => naFila(gravarFichas);
async function gravarFichas(){
  if(state.readOnly || travado()) return;
  if(!itensOk || !cfgOk || !fichasOk) throw {code:"fichas_nao_carregadas"};
  const meses={...fichas()}; let mudou=false;
  for(const k of new Set(state.items.map(i=>ym(i.vencimento)))){
    if(mesFechado(k) && !meses[k]){ meses[k]=montarFicha(k); mudou=true; }
    else if(!mesFechado(k) && meses[k]){ delete meses[k]; mudou=true; }
  }
  if(mudou) await docF().set({meses});
}
const fichasAutomaticas = () => { if(itensOk && cfgOk && fichasOk) atualizarFichas().catch(()=>{}); };
// Ao renomear uma categoria, as fichas acompanham o nome novo.
const renomearNasFichas = (tipo,antigo,nome) => naFila(async()=>{
  const campo= tipo==="receita"? "catEntradas" : "catSaidas", meses=JSON.parse(JSON.stringify(fichas())); let mudou=false;
  for(const f of Object.values(meses)){ const c=f[campo]||{}; if(!(antigo in c)) continue; c[nome]=Math.round(((c[nome]||0)+c[antigo])*100)/100; delete c[antigo]; mudou=true; }
  if(mudou) await docF().set({meses});
});
// Comparar meses: até 6 meses, terminando no mês da tela (no máximo o atual). Mês sem ficha, como o atual, é calculado na hora.
const MIN_MEDIA=4;
function compararComMedia(v,m){
  const dif=v-m, p=m? Math.round(dif/m*100) : 0;
  if(m && Math.abs(p)<=5) return ["na sua média","var(--muted)"];
  if(Math.abs(dif)<50) return ["perto da sua média","var(--muted)"];
  if(!m) return ["sem gasto nos meses anteriores","var(--neg)"];
  if(p>=200) return [`${(v/m).toLocaleString("pt-BR",{maximumFractionDigits:1})} vezes a sua média`,"var(--neg)"];
  return p>0? [`${p}% acima da média`,"var(--neg)"] : [`${-p}% abaixo da média`,"var(--pos)"];
}
function quadroComparar(){
  const hoje=ym(todayStr()), ate=state.month<hoje? state.month : hoje, prontas=fichas();
  const ks=[...new Set([...Object.keys(prontas), ...state.items.map(i=>ym(i.vencimento))])].sort().filter(k=>k<=ate).slice(-6), n=ks.length;
  if(n<2) return "";
  const fs=ks.map(k=>prontas[k]||montarFicha(k)), at=fs[n-1], ant=fs.slice(0,-1), kAt=ks[n-1], kAnt=ks[n-2];
  const andando=kAt===hoje;
  // No mês em andamento, estar abaixo da média ainda não é economia: sai em cinza e com "até agora".
  const comp=(v,m)=>{ const r=compararComMedia(v,m); return andando && v<m && r[1]==="var(--pos)"? [r[0]+" até agora","var(--muted)"] : r; };
  const mes1=k=>nomeMes(k).split(" de ")[0], comMedia=n>=MIN_MEDIA, media=fn=>ant.reduce((a,f)=>a+fn(f),0)/ant.length;
  const [tt,tc]=comMedia? comp(at.saidas,media(f=>f.saidas)) : [`em ${mes1(kAnt)}: ${fmt(fs[n-2].saidas)}`,"var(--muted)"];
  const aberta=!!state.compAberta;
  const topo=`<button type="button" class="parchead" data-comptoggle="1" aria-expanded="${aberta}"><span class="ph"><h2>Comparar meses</h2><span class="label">${n} meses</span></span><span class="chev" aria-hidden="true">›</span></button>
    <div class="parctot"><b class="neg">${fmt(at.saidas)}</b><small>de saídas em ${mes1(kAt)}${andando? ", até agora" : ""}<br><span style="color:${tc}">${tt}</span></small></div>`;
  if(!aberta) return `<section class="card sec compsec">${topo}<button type="button" class="parcver" data-comptoggle="1">Ver a comparação por categoria</button></section>`;
  const mx=Math.max(1,...fs.flatMap(f=>[f.entradas,f.saidas])), alt=v=>Math.max(v>0?2:0,v/mx*120);
  const graf=`<div class="compleg"><span><i style="background:var(--accent)"></i>Entradas</span><span><i class="cs"></i>Saídas</span></div>
    <div class="compg${n<5?" pouco":""}">${ks.map((k,i)=>`<div class="compm${k===kAt?" on":""}" role="img" aria-label="${esc(nomeMes(k))}: entradas ${fmt(fs[i].entradas)}, saídas ${fmt(fs[i].saidas)}"><div><i style="height:${alt(fs[i].entradas)}px;background:var(--accent)"></i><i class="cs" style="height:${alt(fs[i].saidas)}px"></i></div><span>${shortMonth(k)}</span></div>`).join("")}</div>`;
  const val=(f,c)=>(f.catSaidas||{})[c]||0;
  const cats=[...new Set(fs.flatMap(f=>Object.keys(f.catSaidas||{})))].map(c=>({c, v:val(at,c), m:media(f=>val(f,c))})).sort((a,b)=>b.v-a.v||b.m-a.m);
  const linhas=cats.map(({c,v,m})=>{
    const [t,cor]=comMedia? comp(v,m) : [`em ${mes1(kAnt)}: ${fmt(val(fs[n-2],c))}`,"var(--muted)"], ab=state.compCat===c, mc=Math.max(1,...fs.map(f=>val(f,c)));
    return `<button type="button" class="parcrow${ab?" ab":""}" data-compcat="${esc(c)}" aria-expanded="${ab}"><span class="pn"><b>${esc(c)}</b><small style="color:${cor}">${t}</small></span><span class="pv">${fmt(v)}<span class="cv" aria-hidden="true">›</span></span></button>${ab? `<div class="compd">${ks.map((k,i)=>`<div class="${k===kAt?"on":""}"><span>${shortMonth(k)}</span><span><i class="cs" style="width:${val(fs[i],c)/mc*100}%"></i></span><b>${fmt(val(fs[i],c))}</b></div>`).join("")}${comMedia? `<small>Média dos ${ant.length} meses anteriores: ${fmt(m)}</small>` : ""}</div>` : ""}`; }).join("");
  return `<section class="card sec compsec aberta">${topo}${graf}${comMedia? "" : `<div class="compav">A média aparece a partir de ${MIN_MEDIA} meses. Até lá, o Keepy mostra só o mês anterior.</div>`}<div>${linhas}</div></section>`;
}
let enviando=false;
async function enviarPendentes(){
  if(state.readOnly || enviando || !fechadoAte()) return;
  const porEmail=!!state.cfg.backupEmail;
  enviando=true; const feitos=[];
  try{
    const meses=[...new Set(state.items.map(i=>ym(i.vencimento)))].sort();
    let k = /^\d{4}-\d{2}$/.test(state.cfg.backupAte||"")? addMonths(state.cfg.backupAte,1) : meses[0];
    while(k && k<=fechadoAte()){
      if(state.items.some(i=>ym(i.vencimento)===k)){
        const blob=await gerarPDF(k,k);
        if(porEmail){
          const pdf=await blobB64(blob);
          const {data, error} = await sb.functions.invoke("enviar-relatorio", {body:{titulo:tituloBackup(k), periodo:nomeMes(k), pdf, nome:nomeExibido(), resumo:resumoMes(k)}});
          if(error){ let det={}; try{ det=await error.context.json(); }catch(_){ } throw {code: det.erro||"envio"}; }
        } else {
          // Guarda no Keepy; o administrador vê na aba Acessos.
          const {error} = await sb.storage.from("relatorios").upload(`${state.uid}/${k}.pdf`, blob, {upsert:true, contentType:"application/pdf"});
          if(error) throw {code:"guardar"};
        }
        feitos.push(k);
      }
      await salvarCfg({backupAte:k});
      k=addMonths(k,1);
    }
  }catch(e){
    const c=e&&e.code;
    toast(c==="sem_chave"? "O envio de e-mail ainda não está configurado. O relatório fica guardado para enviar depois." : c==="limite"? "Você chegou ao limite de 10 e-mails por dia. O relatório está guardado e segue quando o limite liberar." : porEmail? "Não consegui enviar o relatório por e-mail agora. Tento de novo na próxima vez que você abrir." : "Não consegui guardar o relatório agora. Tento de novo na próxima vez que você abrir.");
  }
  enviando=false;
  if(feitos.length){ toast(porEmail? (feitos.length===1? `Relatório de ${nomeMes(feitos[0])} enviado para o seu e-mail` : `${feitos.length} relatórios enviados para o seu e-mail`) : (feitos.length===1? `Relatório de ${nomeMes(feitos[0])} guardado` : `${feitos.length} relatórios guardados`)); render(); limpezaFeita=false; limpezaAutomatica(); }
}
const blobB64 = b => new Promise((ok,falha)=>{ const r=new FileReader(); r.onload=()=>ok(String(r.result).split(",")[1]); r.onerror=falha; r.readAsDataURL(b); });

async function salvarCats(tipo,lista){
  const doc={ receita: catsSalvas("receita").map(c=>limpaCat(c,"receita")), despesa: catsSalvas("despesa").map(c=>limpaCat(c,"despesa")) };
  doc[tipo]=lista.map(c=>limpaCat(c,tipo));
  if(state.catGrupo){
    if(state.readOnly) throw {code:"somente_leitura"};
    const {error}=await sb.rpc("keepy_salvar_categorias",{novo:doc});
    if(error) throw (/categoria_em_uso/.test(error.message||"")? {code:"em_uso"} : error);
    state.catCfg=doc; carregarCatsGrupo(); return;
  }
  await docC().set(doc);
}
// Contas vinculadas usam uma lista de categorias só (a da conta mais antiga do grupo).
let catsJuntou=false;
async function carregarCatsGrupo(){
  try{
    const {data,error}=await sb.rpc("keepy_categorias"); if(error) throw error;
    if(data && data.grupo){ state.catGrupo={dono:data.dono, uso:data.uso||{}, pessoas:data.pessoas}; state.catCfg=data.data||null; juntarCatsProprias(); }
    else if(state.catGrupo){ state.catGrupo=null; state.catCfg=state.catProprio||null; }
  }catch(_){ }
  if(state.loaded) render();
}
// Ao entrar num grupo, as categorias que a pessoa já usa entram na lista compartilhada.
async function juntarCatsProprias(){
  if(catsJuntou || state.readOnly || !state.catGrupo || !itensOk) return; catsJuntou=true;
  const doc={ receita: catsSalvas("receita").map(c=>limpaCat(c,"receita")), despesa: catsSalvas("despesa").map(c=>limpaCat(c,"despesa")) }; let add=0;
  for(const t of ["receita","despesa"]){
    const nomes=new Set(doc[t].map(c=>c.nome)), meus=(state.catProprio&&state.catProprio[t])||[];
    for(const nome of new Set(state.items.filter(i=>i.tipo===t && !i.mov && i.categoria).map(i=>i.categoria))) if(!nomes.has(nome)){ doc[t].push(limpaCat(meus.find(c=>c.nome===nome)||{nome},t)); nomes.add(nome); add++; }
  }
  if(add){ const {error}=await sb.rpc("keepy_salvar_categorias",{novo:doc}); if(!error){ state.catCfg=doc; if(state.loaded) render(); } }
}
const usoGrupo = (tipo,nome) => state.catGrupo? (Number(state.catGrupo.uso[tipo+"|"+nome])||0) : 0;
const catTravada = (tipo,nome) => !!state.catGrupo && Math.max(usoGrupo(tipo,nome), state.items.filter(i=>i.tipo===tipo&&i.categoria===nome).length)>0;
/* ---------- eventos ---------- */
document.querySelectorAll(".tab").forEach(t=>t.onclick=()=>{ state.tab=t.dataset.tab; state.catVer=null; try{localStorage.setItem("prumo.tab",state.tab)}catch(e){} render(); window.scrollTo(0,0); });
$("prevM").onclick=()=>{ state.month=addMonths(state.month,-1); render(); };
$("nextM").onclick=()=>{ state.month=addMonths(state.month,1); render(); };
$("fab").onclick=()=>openSheet(null);
$("cfgBtn").onclick=()=>{ if(state.tab==="config"){ state.tab=state.prevTab||"inicio"; } else { state.prevTab=state.tab; state.tab="config"; state.editCat=null; } render(); window.scrollTo(0,0); };
const parseBR = s => parseFloat(String(s).replace(/[R$\s]/g,"").replace(/\./g,"").replace(",","."));
document.addEventListener("input",e=>{
  const inp=e.target.closest&&e.target.closest("[data-orccat]"); if(!inp) return;
  const box=inp.closest("form"), ent=Number((box.querySelector("[data-orcent]")||{}).dataset?.orcent)||0;
  const num=x=>{ const v=Number(String(x).trim().replace(",",".")); return v>0? v : 0; };
  const sm=box.querySelector(`[data-orcval="${CSS.escape(inp.dataset.orccat)}"]`); if(sm) sm.textContent = num(inp.value)? fmt(ent*num(inp.value)/100) : "";
  let tot=0; box.querySelectorAll("[data-orccat]").forEach(i=>tot+=num(i.value)); tot=Math.round(tot*10)/10;
  const tp=$("orcTotPct"), tv=$("orcTotVal"); if(tp){ tp.textContent=`${String(tot).replace(".",",")}% das entradas`; tp.classList.toggle("neg",tot>100); } if(tv) tv.textContent=`${fmt(ent*tot/100)} este mês`;
});
$("main").addEventListener("submit",async e=>{
  e.preventDefault();
  const f=e.target;
  if(f.id==="frmLogin"){
    const er=$("lgErr"), b=$("lgGo"), login=$("lgUser").value.trim(), email=emailDe(login), senha=$("lgPass").value;
    er.hidden=true; if(!login||!senha){ er.textContent="Digite seu usuário e sua senha."; er.hidden=false; return; }
    b.disabled=true; b.textContent="Entrando…";
    const {data, error} = await sb.auth.signInWithPassword({email, password:senha});
    if(error){ er.textContent = /confirm/i.test(error.message)? "Confirme seu e-mail antes de entrar." : "Usuário ou senha incorretos."; er.hidden=false; b.disabled=false; b.textContent="Entrar"; $("lgPass").value=""; return; }
    try{ localStorage.setItem("keepy.email", email); }catch(_){ }
    // Só na memória desta página, para a troca da senha provisória no primeiro acesso (o Supabase pede a senha atual).
    senhaDoLogin = (data.user && data.user.user_metadata && data.user.user_metadata.trocar_senha)? senha : "";
    iniciar(data.user); return;
  }
  if(f.id==="frmNovaSenha" || f.id==="frmSenha"){
    const p = f.id==="frmSenha"? "s" : "ns", er=$(p+"Err"), nova=$(p+"Nova").value, conf=$(p+"Conf").value, b=$(p+"Go");
    const atual = $(p+"Atual")? $(p+"Atual").value : (p==="ns"? senhaDoLogin : "");
    er.hidden=true; const falha=t=>{ er.textContent=t; er.hidden=false; };
    if(!state.recuperando && !atual) return falha(p==="s"? "Digite a sua senha atual." : "Digite a senha provisória que você usou para entrar.");
    if(nova.length<6) return falha("A senha precisa ter pelo menos 6 caracteres.");
    if(nova!==conf) return falha("A confirmação não é igual à nova senha.");
    b.disabled=true;
    const {error} = await sb.auth.updateUser(state.recuperando? {password:nova, data:{trocar_senha:false}} : {password:nova, current_password:atual, data:{trocar_senha:false}});
    if(error){ b.disabled=false; return falha(/current|mismatch|invalid.*password|incorrect/i.test((error.code||"")+" "+error.message)? (p==="s"? "A senha atual está incorreta." : "A senha provisória está incorreta.") : /different|same/i.test(error.message)? "Escolha uma senha diferente da atual." : /weak|short|pwned|leak/i.test(error.message)? "Essa senha é fraca demais. Escolha outra." : "Não foi possível salvar a senha agora."); }
    senhaDoLogin=""; if($(p+"Atual")) $(p+"Atual").value=""; $(p+"Nova").value=""; $(p+"Conf").value="";
    state.trocarSenha=false; state.recuperando=false; toast("Senha salva"); render(); limpezaAutomatica(); return;
  }
  if(f.id==="frmVinculo"){ await salvarVinculo(f); return; }
  if(f.id==="frmAcesso"){
    const er=$("acErr"), ok=$("acOk"), b=$("acGo"), nome=$("acNome").value.trim(), usuario=$("acUser").value.trim().toLowerCase(), senha=$("acSenha").value;
    er.hidden=true; ok.hidden=true; const falha=t=>{ er.textContent=t; er.hidden=false; };
    if(!/^[a-z0-9._-]{3,30}$/.test(usuario)) return falha("O usuário precisa ter de 3 a 30 letras ou números, sem espaços e sem acentos. Pode usar ponto, hífen e sublinhado.");
    if(senha.length<6) return falha("A senha provisória precisa ter pelo menos 6 caracteres.");
    b.disabled=true; b.textContent="Criando…";
    const r = await chamaAcessos({acao:"criar", nome, usuario, senha});
    b.disabled=false; b.textContent="Criar acesso";
    if(r.erro) return falha(r.erro==="ja_existe"? "Esse usuário já existe. Escolha outro." : r.erro==="sem_permissao"? "Só o administrador cria acessos." : "Não foi possível criar o acesso agora.");
    state.acOk=`Acesso criado: usuário <b>${esc(usuario)}</b>. Envie para a pessoa o link do Keepy (keepy-xp.vercel.app), o usuário e a senha provisória. No primeiro acesso, ela cria a própria senha.`;
    state.acNovo=false; carregarAcessos(); return;
  }
  if(f.id==="frmAcSenha"){
    const id=f.dataset.id, senha=$("asSenha").value, er=$("asErr"), b=$("asGo");
    if(senha.length<6){ er.textContent="A senha provisória precisa ter pelo menos 6 caracteres."; er.hidden=false; return; }
    b.disabled=true;
    const r=await chamaAcessos({acao:"senha", id, senha});
    if(r.erro){ er.textContent="Não foi possível redefinir agora."; er.hidden=false; b.disabled=false; return; }
    const u=(state.acessos||[]).find(x=>x.id===id); state.acSenhaId=null;
    state.acOk=`Senha de <b>${esc(u?(u.nome||usuarioDe(u.email)):"")}</b> redefinida. Envie a senha provisória para a pessoa; no próximo acesso ela cria uma nova.`;
    carregarAcessos(); return;
  }
  if(f.id==="frmOrc"){
    const o={}; let ruim=false;
    f.querySelectorAll("[data-orccat]").forEach(inp=>{ const t=inp.value.trim().replace(",","."); if(!t) return; const v=Number(t); if(!(v>0) || v>100){ ruim=true; return; } o[inp.dataset.orccat]=Math.round(v*10)/10; });
    if(ruim){ $("orcErr").textContent="Use porcentagens entre 1 e 100, por exemplo 30."; $("orcErr").hidden=false; return; }
    try{ await salvarCfg({orcamento:o}); toast(Object.keys(o).length? "Orçamento salvo" : "Orçamento desligado"); render(); }
    catch(err){ $("orcErr").textContent="Não foi possível salvar agora. Verifique a conexão e tente de novo."; $("orcErr").hidden=false; }
    return;
  }
  if(f.id==="frmUser"){
    const v=parseBR($("fSaldoIni").value), r=parseBR($("fResIni").value||"0"), er=$("uerr");
    if(isNaN(v)){ er.textContent="Digite o saldo inicial como número, por exemplo 1.250,00."; er.hidden=false; return; }
    if(isNaN(r)||r<0){ er.textContent="Digite as reservas como número, por exemplo 5.000,00."; er.hidden=false; return; }
    $("uSave").disabled=true;
    try{ await docG().set({...state.cfg, apelido:$("fApelido").value.trim(), saldoInicial:Math.round(v*100)/100, reservaInicial:Math.round(r*100)/100}); toast("Dados salvos"); }
    catch(err){ er.textContent="Não foi possível salvar agora. Verifique a conexão e tente de novo."; er.hidden=false; }
    const b=$("uSave"); if(b) b.disabled=false;
    return;
  }
  if(f.id==="frmRet"){
    const sel=(f.querySelector('input[name="ret"]:checked')||{}).value, b=$("rSave"), er=$("rerr");
    if(!sel || sel===retAtual()) return;
    const n=antigos(sel).length;
    if(n && !b.dataset.armed){ b.dataset.armed="1"; b.classList.remove("primary"); b.classList.add("danger","armed"); b.textContent=`Confirmar: apagar ${n} ${n===1?"lançamento":"lançamentos"}`; return; }
    b.disabled=true;
    try{
      if(n){ await limparHistorico(sel); toast(`Histórico de ${RETENCAO[sel].rotulo} salvo. ${n} ${n===1?"lançamento apagado":"lançamentos apagados"}`); }
      else { await docG().set({...state.cfg, retencao:sel}); toast(`Histórico de ${RETENCAO[sel].rotulo} salvo`); }
      render();
    }catch(err){ er.textContent="Não foi possível salvar agora. Verifique a conexão e tente de novo."; er.hidden=false; b.disabled=false; }
    return;
  }
  if(await meiosSubmit(f)) return;
  if(f.id==="frmCat"){
    const tipo=state.catTipo, nome=$("fCatNova").value.trim(), er=$("cerr");
    if(!nome){ er.textContent="Dê um nome para a categoria."; er.hidden=false; return; }
    if(catsDe(tipo).some(c=>norm(c.nome)===norm(nome))){ er.textContent="Já existe uma categoria com esse nome."; er.hidden=false; return; }
    const nova={nome, dia1: !!($("nvDia1")&&$("nvDia1").checked), guardar: !!($("nvGuardar")&&$("nvGuardar").checked)};
    $("cSave").disabled=true;
    try{ await salvarCats(tipo,[...catsDe(tipo), nova]); toast("Categoria adicionada"); render(); }
    catch(err){ er.textContent="Não foi possível salvar agora. Verifique a conexão e tente de novo."; er.hidden=false; const b=$("cSave"); if(b) b.disabled=false; }
    return;
  }
  if(f.id==="frmCatEd"){
    const tipo=state.catTipo, antigo=f.dataset.nome, nome=$("fCatNome").value.trim(), er=$("ceerr");
    if(!nome){ er.textContent="A categoria precisa de um nome."; er.hidden=false; return; }
    if(catsDe(tipo).some(c=>c.nome!==antigo && norm(c.nome)===norm(nome))){ er.textContent="Já existe outra categoria com esse nome."; er.hidden=false; return; }
    if(state.catGrupo && catTravada(tipo,antigo) && (nome!==antigo || (!!($("edGuardar")&&$("edGuardar").checked))!==!!catInfo(tipo,antigo).guardar)){ er.textContent="Esta categoria já tem lançamentos e não pode ser renomeada nem mudar de tipo."; er.hidden=false; return; }
    $("ceSave").disabled=true;
    try{
      const lista=catsDe(tipo).map(c=>c.nome===antigo? {nome, dia1: !!($("edDia1")&&$("edDia1").checked), guardar: !!($("edGuardar")&&$("edGuardar").checked)} : c);
      let n=0;
      if(nome!==antigo){ for(const it of state.items.filter(i=>i.tipo===tipo&&i.categoria===antigo)){ await colL().doc(it.id).update({categoria:nome}); n++; } }
      await salvarCats(tipo,lista);
      if(nome!==antigo) await renomearNasFichas(tipo,antigo,nome);
      state.editCat=null; toast(n? `Categoria renomeada em ${nLanc(n)}` : "Categoria salva"); render();
    }catch(err){ er.textContent= err&&err.code==="em_uso"? "Esta categoria já tem lançamentos (de alguém do grupo) e não pode ser renomeada, excluída nem mudar de tipo." : "Não foi possível salvar agora. Verifique a conexão e tente de novo."; er.hidden=false; const b=$("ceSave"); if(b) b.disabled=false; }
  }
});
$("main").addEventListener("click",async e=>{
  if(e.target.closest("#btnEntrar")){ state.saiu=false; try{localStorage.removeItem("prumo.saiu")}catch(_){ } state.tab="inicio"; render(); limpezaAutomatica(); return; }
  if(e.target.closest("#btnExport")){ exportarDados(e.target.closest("#btnExport")); return; }
  const tm=e.target.closest("[data-tema]"); if(tm){ const t=tm.dataset.tema; KeepyTema.padrao(t,true); salvarCfg({tema:t}).then(()=>{ toast("Aparência salva"); render(); }).catch(()=>toast("Não foi possível salvar agora.")); return; }
  if(e.target.closest("#btnSair")){ sairNesteAparelho(); return; }
  const fm=e.target.closest("[data-fecharmes]"); if(fm){ fecharMes(fm.dataset.fecharmes, fm); return; }
  const vm=e.target.closest("[data-vermes]"); if(vm){ state.month=vm.dataset.vermes; state.tab="lanc"; render(); window.scrollTo(0,0); return; }
  const rb=e.target.closest("[data-reabrir]"); if(rb){ reabrirMes(rb); return; }
  if(e.target.closest("#btnBackup")){ $("fBackup").click(); return; }
  if(e.target.closest("#lgEsqueci")){ esqueciSenha(); return; }
  if(e.target.closest("#cfgBack")){ state.tab=state.prevTab||"inicio"; render(); window.scrollTo(0,0); return; }
  const cf=e.target.closest("[data-cfg]"); if(cf){ state.cfgTab=cf.dataset.cfg; state.editCat=null; state.editMeio=null; state.acOk=""; state.acSenhaId=null; render(); if(state.cfgTab==="acessos") carregarAcessos(); if(state.cfgTab==="categorias" && state.catGrupo) carregarCatsGrupo(); return; }
  if(e.target.closest("#acNovoBtn")){ state.acNovo=!state.acNovo; state.acOk=""; render(); return; }
  const acs=e.target.closest("[data-acsenha]"); if(acs){ state.acSenhaId = state.acSenhaId===acs.dataset.acsenha? null : acs.dataset.acsenha; state.acOk=""; render(); const i=$("asSenha"); if(i) i.focus(); return; }
  if(e.target.closest("#vnNovoBtn")){ state.vnEdit = state.vnEdit==="novo"? null : "novo"; state.vnTipo="supervisao"; render(); return; }
  if(e.target.closest("[data-vncancel]")){ state.vnEdit=null; render(); return; }
  const vne=e.target.closest("[data-vnedit]"); if(vne){ state.vnEdit=vne.dataset.vnedit; render(); return; }
  const vnr=e.target.closest("[data-vnrem]"); if(vnr){ removerVinculo(vnr); return; }
  const vc=e.target.closest("[data-verconta]"); if(vc){ location.href=location.pathname+"?ver="+encodeURIComponent(vc.dataset.verconta); return; }
  if(e.target.closest("[data-voltarminhas]")){ location.href=location.pathname; return; }
  const acr=e.target.closest("[data-acrem]"); if(acr){ removerAcesso(acr); return; }
  const arl=e.target.closest("[data-acrel]"); if(arl){ abrirRelatorios(arl.dataset.acrel); return; }
  const apf=e.target.closest("[data-acpdf]"); if(apf){ baixarRelatorio(apf); return; }
  if(await meiosClick(e)) return;
  const ct=e.target.closest("[data-cattipo]"); if(ct){ state.catTipo=ct.dataset.cattipo; state.editCat=null; render(); return; }
  const ce=e.target.closest("[data-catedit]"); if(ce){ state.editCat=ce.dataset.catedit; render(); setTimeout(()=>{ const el=$("fCatNome"); if(el) el.focus(); },30); return; }
  if(e.target.closest("[data-catcancel]")){ state.editCat=null; render(); return; }
  const cv=e.target.closest("[data-catver]"); if(cv){ state.tab="lanc"; state.filtro="todos"; state.busca=""; state.catVer={tipo:state.catTipo, nome:cv.dataset.catver}; render(); setTimeout(()=>{ const el=$("lancList"); if(el) window.scrollTo(0, el.getBoundingClientRect().top+window.scrollY-90); },30); return; }
  if(e.target.closest("[data-catverfim]")){ state.catVer=null; const box=$("lancList"); if(box) box.innerHTML=listaLanc(); return; }
  const cm=e.target.closest("[data-catmove]"); if(cm){
    const tipo=state.catTipo, lista=[...catsDe(tipo)], i=Number(cm.dataset.catmove), k=i+Number(cm.dataset.dir);
    if(k<0||k>=lista.length) return;
    [lista[i],lista[k]]=[lista[k],lista[i]];
    try{ await salvarCats(tipo,lista); render(); }catch(err){ toast("Não foi possível mudar a ordem agora"); }
    return;
  }
  const cd=e.target.closest("#catDel"); if(cd){
    const f=cd.closest("form"), tipo=state.catTipo, nome=f.dataset.nome, its=state.items.filter(i=>i.tipo===tipo&&i.categoria===nome);
    if(catTravada(tipo,nome)){ toast("Esta categoria tem lançamentos e não pode ser excluída."); return; }
    if(!cd.dataset.armed){ cd.dataset.armed="1"; cd.classList.add("armed"); cd.textContent= its.length? `Confirmar: mover ${nLanc(its.length)} e excluir` : "Confirmar exclusão"; return; }
    cd.disabled=true;
    try{
      const dest=$("fCatDest")? $("fCatDest").value : null;
      for(const it of its) await colL().doc(it.id).update({categoria:dest});
      await salvarCats(tipo, catsDe(tipo).filter(c=>c.nome!==nome));
      state.editCat=null; toast(its.length? `Categoria excluída. ${nLanc(its.length)} ${its.length===1?"foi":"foram"} para ${dest}` : "Categoria excluída"); render();
    }catch(err){ toast(err&&err.code==="em_uso"? "Esta categoria tem lançamentos e não pode ser excluída." : "Não foi possível excluir agora"); cd.disabled=false; }
    return;
  }
  const fr=e.target.closest("[data-fatura]"); if(fr && !fr.closest(".sheet")){ const [cid,k]=fr.dataset.fatura.split("|"); state.sel=null; state.tab="cartoes"; state.month=k; state.fAberta=cid; render(); window.scrollTo(0,0); return; }
  if(e.target.closest("[data-parctoggle]")){ state.parcAberta=!state.parcAberta; render(); return; }
  if(e.target.closest("[data-orctoggle]")){ state.orcAberta=!state.orcAberta; render(); return; }
  if(e.target.closest("[data-juntotoggle]")){ state.juntoAberto=!state.juntoAberto; render(); return; }
  if(e.target.closest("[data-comptoggle]")){ state.compAberta=!state.compAberta; state.compCat=null; render(); return; }
  const cpc=e.target.closest("[data-compcat]"); if(cpc){ state.compCat= state.compCat===cpc.dataset.compcat? null : cpc.dataset.compcat; render(); return; }
  if(e.target.closest("[data-aneltoggle]")){ state.anelAberto=!state.anelAberto; render(); return; }
  const pc=e.target.closest("[data-parc]"); if(pc){ const it=state.items.find(i=>i.id===pc.dataset.parc); if(it) openSheet(it); return; }
  const cfb=e.target.closest("[data-conf]"); if(cfb){ const it=state.items.find(i=>i.id===cfb.dataset.conf); if(it) marcarConferido([it.id], !it.conferido); return; }
  const cfa=e.target.closest("[data-confall]"); if(cfa){ const f=faturaDe(meioById(cfa.dataset.confall), state.month), todas=f.its.every(i=>i.conferido); marcarConferido(f.its.filter(i=>!!i.conferido===todas).map(i=>i.id), !todas); return; }
  const row=e.target.closest(".row"); if(row){
    if(state.sel && state.tab==="lanc"){ const id=row.dataset.id; state.sel.has(id)? state.sel.delete(id) : state.sel.add(id); atualizaSel(); return; }
    const it=state.items.find(i=>i.id===row.dataset.id); if(it) openSheet(it); else { const a=state.atrasos.find(i=>i.id===row.dataset.id); if(a) openAtraso(a); } return; }
  if(e.target.closest("#btnSel")){ state.sel = state.sel? null : new Set(); render(); return; }
  const go=e.target.closest("[data-go]"); if(go){ state.tab=go.dataset.go; state.filtro="todos"; render(); return; }
  const ch=e.target.closest("[data-f]"); if(ch){ state.catVer=null; state.filtro=ch.dataset.f; document.querySelectorAll("[data-f]").forEach(c=>c.setAttribute("aria-pressed",c===ch)); const box=$("lancList"); if(box) box.innerHTML=listaLanc(); return; }
  if(e.target.closest("#editSaldo")){ openSaldo(); return; }
  if(e.target.closest("#btnImport")){ openImport(); return; }
  if(e.target.closest("#btnPdf")){ openExport(); return; }
  const fv=e.target.closest("[data-fver]"); if(fv){ state.fAberta = state.fAberta===fv.dataset.fver? null : fv.dataset.fver; render(); return; }
  const fp=e.target.closest("[data-fpagar]"); if(fp){ openPagarFatura(fp.dataset.fpagar); return; }
  const fd=e.target.closest("[data-fdesfazer]"); if(fd){ await desfazerFatura(fd.dataset.fdesfazer, fd); return; }
  const gc=e.target.closest("[data-gocfg]"); if(gc){ e.preventDefault(); state.prevTab=state.tab; state.tab="config"; state.cfgTab=gc.dataset.gocfg; render(); window.scrollTo(0,0); return; }
  const cl=e.target.closest("#clearEx"); if(cl){
    if(!cl.dataset.armed){ cl.dataset.armed="1"; cl.textContent="Confirmar: apagar exemplos"; cl.classList.add("danger","armed"); return; }
    cl.disabled=true;
    try{ for(const it of state.items.filter(i=>i.exemplo)) await colL().doc(it.id).delete(); toast("Exemplos apagados"); }catch(err){ toast("Não foi possível apagar agora"); }
  }
});
$("main").addEventListener("change",e=>{
  if(e.target.dataset && e.target.dataset.fbanco){ const k=e.target.dataset.fbanco, txt=e.target.value.trim(), v=parseBR(txt), m={...(state.cfg.faturaBanco||{})};
    if(!txt) delete m[k]; else if(isFinite(v) && v>=0) m[k]=Math.round(v*100)/100; else { toast("Digite um valor, por exemplo 1.250,90"); return; }
    salvarCfg({faturaBanco:m}).then(render).catch(()=>toast("Não foi possível salvar agora.")); return; }
  if(e.target.name==="vnTipo"){ const f=$("frmVinculo"); if(f) f.dataset.tipo=e.target.value; state.vnTipo=e.target.value; return; }
  if(e.target.name!=="ret") return;
  const k=e.target.value, b=$("rSave");
  $("retInfo").innerHTML=retInfoTxt(k);
  if(b){ b.textContent=retBtnTxt(k); delete b.dataset.armed; b.classList.remove("danger","armed"); b.classList.add("primary"); }
});
$("main").addEventListener("input",e=>{
  if(e.target.id!=="fBusca") return;
  state.busca=e.target.value; state.catVer=null;
  const box=$("lancList"); if(box) box.innerHTML=listaLanc();
});
$("main").addEventListener("keydown",e=>{
  if(e.target.id==="fBusca" && e.key==="Escape"){ e.stopPropagation(); state.busca=""; e.target.value=""; const box=$("lancList"); if(box) box.innerHTML=listaLanc(); return; } if((e.key==="Enter"||e.key===" ")&&e.target.classList.contains("row")){ e.preventDefault(); e.target.click(); }});
document.addEventListener("keydown",e=>{ if(e.key==="Escape"){ if($("sheetRoot").innerHTML) closeSheet(); else if(state.sel){ state.sel=null; render(); } } });
$("selBar").addEventListener("click",async e=>{
  if(!state.sel) return;
  if(e.target.closest("#selCancel")){ state.sel=null; render(); return; }
  if(e.target.closest("#selAll")){ const vis=visiveisLanc().filter(i=>!i.isFatura).map(i=>i.id); const todos=vis.length && vis.every(id=>state.sel.has(id)); vis.forEach(id=> todos? state.sel.delete(id) : state.sel.add(id)); atualizaSel(); return; }
  if(e.target.closest("#selRep")){ if(state.sel.size) openRepLote(); return; }
  const pg=e.target.closest("#selPagar"); if(pg){
    const its=state.items.filter(i=>state.sel.has(i.id) && podePagarLote(i)); if(!its.length) return;
    if(!pg.dataset.armed){ pg.dataset.armed="1"; pg.classList.add("armed"); pg.textContent=`Confirmar: pagar ${its.length}`; return; }
    pg.disabled=true; let n=0; const hoje=todayStr();
    try{ for(const it of its){ await colL().doc(it.id).update({pago:true, dataPagamento:hoje}); n++; pg.textContent=`Pagando ${n} de ${its.length}…`; }
      state.sel=null; render(); toast(`${n} ${n===1?"lançamento marcado como pago":"lançamentos marcados como pagos"}`); }
    catch(err){ toast(err&&err.code==="mes_fechado"? `Parou no mês fechado: ${n} de ${its.length} foram pagos.` : `O pagamento parou: ${n} de ${its.length} foram marcados.`); state.sel=null; render(); }
    return;
  }
  if(e.target.closest("#selCat")){ if(state.sel.size) openCatLote(); return; }
  if(e.target.closest("#selMeio")){ if(state.sel.size) openMeioLote(); return; }
  const del=e.target.closest("#selDel"); if(del && state.sel.size){
    if(!del.dataset.armed){ del.dataset.armed="1"; del.classList.add("armed"); del.textContent=`Confirmar: excluir ${state.sel.size}`; return; }
    del.disabled=true;
    const ids=[...state.sel]; let n=0;
    try{
      const itens=ids.map(id=>state.items.find(i=>i.id===id)).filter(Boolean);
      for(const it of itens){ await colL().doc(it.id).delete(); n++; del.textContent=`Excluindo ${n} de ${itens.length}…`; }
      const paradas=await ajustaSeriesAposExcluir(itens);
      state.sel=null; render();
      toast(`${n} ${n===1?"lançamento excluído":"lançamentos excluídos"}${paradas?` · recorrência parada em ${paradas} ${paradas===1?"série":"séries"}`:""}`);
    }catch(err){ toast(`A exclusão parou: ${n} de ${ids.length} foram excluídos.`); state.sel=null; render(); }
  }
});

/* ---------- dados (Supabase) ---------- */
// Mesmo formato de antes: documentos de configuração (geral, categorias, meios) e lançamentos.
// Tudo fica na tabela docs, protegida por usuário; o app mantém uma cópia em memória e sincroniza em tempo real.
const novoId = () => Date.now().toString(36)+Math.random().toString(36).slice(2,10);
function criarStore(uid, somenteLeitura){
  const cfg=new Map(), lanc=new Map(), subsL=[], subsC={};
  const emitL=()=>{ const docs=[...lanc].map(([id,d])=>({id, data:()=>d})); subsL.forEach(cb=>cb({docs})); };
  const emitC=id=>(subsC[id]||[]).forEach(cb=>{ const d=cfg.get(id); cb(d? {exists:true, data:()=>d} : {exists:false}); });
  const geral=()=>cfg.get("geral")||{};
  const fech=()=>{ const f=geral().fechadoAte; return /^\d{4}-\d{2}$/.test(f||"")? f : ""; };
  const trava=(antes,depois,apagando)=>{
    const f=fech(); if(!f) return;
    const mA=antes&&antes.vencimento? antes.vencimento.slice(0,7) : null, mD=depois&&depois.vencimento? depois.vencimento.slice(0,7) : null;
    if(apagando){ const bk=geral().backupAte||""; if(mA && mA<=f && !(bk && mA<=bk)) throw {code:"mes_fechado"}; return; }
    if((mA && mA<=f) || (mD && mD<=f)){ if(pagamentoLiberado(antes,depois,f)) return; throw {code:"mes_fechado"}; }
  };
  // Compra no cartão de mês fechado ainda pode ser paga (ou desfeita/conferida) se o pagamento cai num mês aberto. (Igual ao gatilho do banco.)
  const CAMPOS_PAGTO=["pago","dataPagamento","fatura","pagoCom","conferido"];
  const pagamentoLiberado=(antes,depois,f)=>{
    if(!antes || !depois) return false;
    const semPg=o=>JSON.stringify(Object.keys(o).filter(k=>!CAMPOS_PAGTO.includes(k)&&o[k]!==undefined).sort().map(k=>[k,o[k]]));
    if(semPg(antes)!==semPg(depois)) return false;
    const meios=((cfg.get("meios")||{}).lista)||[];
    if(!meios.some(m=>m.id===antes.meio && m.tipo==="credito")) return false;
    const dp=o=> o.pago && o.dataPagamento? String(o.dataPagamento).slice(0,7) : null;
    return (!dp(antes) || dp(antes)>f) && (!dp(depois) || dp(depois)>f);
  };
  const ro=()=>{ if(somenteLeitura) throw {code:"somente_leitura"}; };
  const grava=async(col,id,data)=>{ ro(); const {error}=await sb.from("docs").upsert({user_id:uid, colecao:col, id, data, updated_at:new Date().toISOString()}); if(error) throw error; };
  const apaga=async(col,id)=>{ ro(); const {error}=await sb.from("docs").delete().eq("user_id",uid).eq("colecao",col).eq("id",id); if(error) throw error; };
  const docLanc=id=>({ id,
    set: async d=>{ ro(); trava(lanc.get(id),d); const v=JSON.parse(JSON.stringify(d)), ant=lanc.get(id); lanc.set(id,v); emitL(); try{ await grava("lanc",id,v); }catch(e){ ant? lanc.set(id,ant) : lanc.delete(id); emitL(); throw e; } },
    update: async u=>{ ro(); const ant=lanc.get(id); if(!ant) throw {code:"not_found"}; const v=JSON.parse(JSON.stringify({...ant,...u})); trava(ant,v); lanc.set(id,v); emitL(); try{ await grava("lanc",id,v); }catch(e){ lanc.set(id,ant); emitL(); throw e; } },
    delete: async()=>{ ro(); const ant=lanc.get(id); trava(ant,null,true); lanc.delete(id); emitL(); try{ await apaga("lanc",id); }catch(e){ if(ant){ lanc.set(id,ant); emitL(); } throw e; } },
  });
  const colAPI={
    onSnapshot:(cb)=>{ subsL.push(cb); return ()=>{}; },
    doc:(id)=>docLanc(id||novoId()),
    add:async d=>{ const r=docLanc(novoId()); await r.set(d); return r; },
  };
  const docCfg=id=>({
    onSnapshot:(cb)=>{ (subsC[id]=subsC[id]||[]).push(cb); return ()=>{}; },
    set: async d=>{ ro(); const v=JSON.parse(JSON.stringify(d)), ant=cfg.get(id); cfg.set(id,v); emitC(id); try{ await grava("cfg",id,v); }catch(e){ ant? cfg.set(id,ant) : cfg.delete(id); emitC(id); throw e; } },
  });
  const api={ doc:p=>{ const k=p.split("/").pop(); return k==="conta"? {collection:()=>colAPI} : docCfg(k); } };
  api.carregar=async()=>{
    for(let de=0;;de+=1000){
      const {data,error}=await sb.from("docs").select("colecao,id,data").eq("user_id",uid).order("colecao").order("id").range(de,de+999);
      if(error) throw error;
      for(const r of data){ (r.colecao==="lanc"? lanc : cfg).set(r.id, r.data); }
      if(data.length<1000) break;
    }
    emitL(); ["fichas","geral","categorias","meios","resumo"].forEach(emitC);
    // Mudanças feitas em outro aparelho chegam em tempo real.
    sb.channel("docs-"+uid).on("postgres_changes",{event:"*",schema:"public",table:"docs",filter:"user_id=eq."+uid},p=>{
      const r=p.new&&p.new.id? p.new : p.old; if(!r||!r.colecao) return;
      const m=r.colecao==="lanc"? lanc : cfg;
      if(p.eventType==="DELETE"){ if(!m.has(r.id)) return; m.delete(r.id); }
      else { if(JSON.stringify(m.get(r.id))===JSON.stringify(p.new.data)) return; m.set(r.id,p.new.data); }
      r.colecao==="lanc"? emitL() : emitC(r.id);
    }).subscribe();
  };
  api.importar=async(lista)=>{
    ro();
    for(let i=0;i<lista.length;i+=200){
      const lote=lista.slice(i,i+200).map(x=>({user_id:uid, colecao:x.colecao, id:x.id, data:x.data, updated_at:new Date().toISOString()}));
      const {error}=await sb.from("docs").upsert(lote); if(error) throw error;
      lote.forEach(x=>(x.colecao==="lanc"? lanc : cfg).set(x.id,x.data));
    }
    emitL(); ["fichas","geral","categorias","meios","resumo"].forEach(emitC);
  };
  return api;
}
// Login por usuário: por baixo, cada usuário vira um endereço interno que nunca recebe e-mail.
const DOM_USUARIO = "keepy-xp.vercel.app";
const emailDe = login => { const l=String(login||"").trim().toLowerCase(); return l.includes("@")? l : `${l}@${DOM_USUARIO}`; };
const usuarioDe = email => { const e=String(email||""); return e.endsWith("@"+DOM_USUARIO)? e.slice(0, -DOM_USUARIO.length-1) : e; };
async function esqueciSenha(){
  const er=$("lgErr"), ok=$("lgOk");
  er.hidden=true; ok.textContent="Peça para o administrador do Keepy redefinir a sua senha. Ele cria uma senha provisória e você troca no primeiro acesso."; ok.hidden=false;
}
async function importarBackup(file){
  const er=$("bkErr"); er.hidden=true;
  let etapa="ler";
  try{
    const txt=await file.text(); etapa="formato";
    const j=JSON.parse(txt.replace(/^\uFEFF/,""));
    if(!j || j.app!=="keepy" || !Array.isArray(j.docs)) throw 0;
    etapa="salvar";
    const lista=j.docs.filter(x=>x && (x.colecao==="lanc"||x.colecao==="cfg") && typeof x.id==="string" && x.data && typeof x.data==="object");
    if(!lista.length) throw 0;
    const f=fechadoAte(); if(f && lista.some(x=>x.colecao==="lanc" && x.data.vencimento && x.data.vencimento.slice(0,7)<=f)){ er.textContent="O arquivo tem lançamentos de meses já fechados. Reabra esses meses antes de trazer os dados."; er.hidden=false; return; }
    // Mantém as travas de fechamento e envio já existentes na versão nova.
    lista.forEach(x=>{ if(x.colecao==="cfg" && x.id==="geral"){ const {fechadoAte,backupAte,backupEmail}=state.cfg; x.data={...x.data}; ["fechadoAte","backupAte","backupEmail"].forEach(k=>delete x.data[k]); Object.assign(x.data, JSON.parse(JSON.stringify({fechadoAte,backupAte,backupEmail}))); } });
    const bt=$("btnBackup"); if(bt){ bt.disabled=true; bt.textContent="Trazendo dados…"; }
    await state.db.importar(lista);
    const n=lista.filter(x=>x.colecao==="lanc").length;
    toast(`${n} ${n===1?"lançamento trazido":"lançamentos trazidos"} do Keepy antigo`); render();
  }catch(e){
    er.textContent = etapa==="salvar"? `Li o arquivo, mas não consegui salvar os dados (${(e&&e.message)||"erro de conexão"}). Tente de novo.` : etapa==="formato"? `O arquivo “${file.name}” não é o arquivo de dados do Keepy antigo. Ele se chama keepy-dados.json.` : "Não consegui abrir esse arquivo. Tente escolher de novo.";
    er.hidden=false;
  }
}
document.addEventListener("change",e=>{ if(e.target.id==="fBackup" && e.target.files[0]){ importarBackup(e.target.files[0]); e.target.value=""; } });

// Supervisão: ?ver=<conta> abre as finanças de outra pessoa, somente leitura (o banco só libera se houver vínculo).
const VER_CONTA = (new URLSearchParams(location.search).get("ver")||"").trim();
// Na conta de outra pessoa nada pode ser alterado: os botões que mudam dados ficam bloqueados.
document.addEventListener("click",e=>{
  if(!state.readOnly || !state.vendo) return;
  const b=e.target.closest("#editSaldo,#btnSel,[data-fpagar],[data-fdesfazer],#clearEx,#btnImport,[data-fecharmes],[data-gocfg],#cfgBtn,#fab");
  if(b){ e.preventDefault(); e.stopImmediatePropagation(); toast("Somente leitura: você está vendo as finanças de outra pessoa."); }
},true);
// Sai só neste aparelho e limpa a sessão guardada, mesmo que o servidor já a tenha encerrado.
async function sairNesteAparelho(){
  try{ await sb.auth.signOut({scope:"local"}); }catch(_){ }
  try{ Object.keys(localStorage).filter(k=>k.startsWith("sb-")).forEach(k=>localStorage.removeItem(k)); }catch(_){ }
  location.href=location.pathname;
}
// Se a sessão foi encerrada em outro lugar, volta para a tela de entrada em vez de ficar meio logado.
async function conferirSessao(){
  try{ const {error}=await sb.auth.getUser(); if(error && (error.status===401 || error.status===403)) sairNesteAparelho(); }catch(_){ }
}
async function iniciar(user){
  state.auth="ok"; state.uid=user.id; state.base="u/"+user.id;
  const alvo = VER_CONTA && VER_CONTA!==user.id? VER_CONTA : "";
  if(alvo){ state.readOnly=true; state.vendo={uid:alvo, nome:""}; state.base="u/"+alvo; state.tab="inicio"; }
  state.me={name:(user.user_metadata&&user.user_metadata.nome)||"", email:user.email};
  state.trocarSenha = state.trocarSenha || !!(user.user_metadata&&user.user_metadata.trocar_senha);
  const db=criarStore(alvo||user.id, !!alvo); state.db=db; render();
  carregarPatrimonio(); conferirSessao(); carregarCatsGrupo();
  state.db.doc(state.base+"/resumo").onSnapshot(s=>{ state.resumoSalvo = s.exists? s.data() : null; });
  docF().onSnapshot(s=>{ state.fichas = s.exists? s.data() : null; fichasOk=true; if(state.loaded) render(); });
  colL().onSnapshot(snap=>{
    setItens(snap.docs.map(d=>({id:d.id,...d.data()})).filter(i=>i.vencimento&&typeof i.valor==="number"));
    state.loaded=true; itensOk=true; render(); fichasAutomaticas(); limpezaAutomatica(); recorrenciaAutomatica(); juntarCatsProprias();
  });
  docG().onSnapshot(s=>{ state.cfg = s.exists? s.data() : {saldoInicial:0}; cfgOk=true; if(!state.vendo) KeepyTema.padrao(state.cfg.tema); if(state.loaded) render(); fichasAutomaticas(); limpezaAutomatica(); recorrenciaAutomatica(); });
  docC().onSnapshot(s=>{ state.catProprio = s.exists? s.data() : null; if(!state.catGrupo) state.catCfg=state.catProprio; if(state.loaded) render(); });
  docM().onSnapshot(s=>{ state.meiosCfg = s.exists? s.data() : null; if(state.loaded) render(); });
  if(alvo) state.admin=false; else { try{ const {data}=await sb.from("admins").select("user_id").eq("user_id",user.id).maybeSingle(); state.admin=!!data; }catch(_){ state.admin=false; } }
  try{ await db.carregar(); }catch(e){ state.db=null; state.loaded=true; render(); }
}
const sb = window.supabase.createClient("https://xjczvyjkmjjesxxvaebj.supabase.co", "sb_publishable_CEWZ5cH7eO_fzrbSXIJhJw_FRGm1xT1", {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true}});
render();
sb.auth.onAuthStateChange((ev, ses)=>{
  if(ev==="SIGNED_OUT" && state.auth==="ok"){ sairNesteAparelho(); return; }
  if(ev==="PASSWORD_RECOVERY"){ state.trocarSenha=true; state.recuperando=true; if(ses&&ses.user&&state.auth!=="ok") iniciar(ses.user); else render(); }
});
(async()=>{
  const {data:{session}} = await sb.auth.getSession();
  if(session && session.user){ iniciar(session.user); return; }
  if(state.auth!=="ok"){ state.auth="login"; render(); }
})();
})();
