import { useState, useEffect, useRef, useCallback } from "react";

const SEED = [
  { id:"s1", source:"ESPN / Al Jazeera", fetchedAt:Date.now()-13*3600000, title:"Xavi Simons ACL jarohati: Niderlandiya Jahon Chempionati orzusi tugadi", summary:"Tottenham va Niderlandiya o'yinchisi Xavi Simons Wolves o'yinida o'ng tizzasining old xoch boylamini uzib qo'ydi. 23 yoshli futbolchi 2026 Jahon Chempionatini o'tkazib yuboradi.", emoji:"🤕", tag:"Jarohat", tagColor:"#ef4444" },
  { id:"s2", source:"CBS Sports", fetchedAt:Date.now()-8*3600000, title:"Serge Gnabry Jahon Chempionatidan mahrum: Bayern hujumchisi og'ir jarohat oldi", summary:"Bayern Munxen va Germaniya yulduzi Serge Gnabry o'ng adduktor tendon jarohatini olib 2026 JChdan chetlashdi.", emoji:"🇩🇪", tag:"Germaniya", tagColor:"#ffcc00" },
  { id:"s3", source:"Sky Sports", fetchedAt:Date.now()-5*86400000, title:"Chelsea murabbiyi Liam Rosenior ishdan bo'shatildi", summary:"Chelsea Roseniorni 5 ketma-ket yutqazishdan keyin ishdan bo'shatdi. Brighton'ga 3-0 mag'lubiyat so'nggi tomchi bo'ldi.", emoji:"🔵", tag:"Premier Liga", tagColor:"#3b82f6" },
  { id:"s4", source:"Bolavip / ESPN", fetchedAt:Date.now()-4*86400000, title:"Ronaldo va Al Nassr AFC Chempionlar Ligasi 2 finaliga chiqdi", summary:"Al Nassr Al Ahlini 5-1 mag'lub etib finalga yo'l oldi. Coman hat-trick urdi. 16-may Gamba Osaka bilan final.", emoji:"🏆", tag:"Ronaldo", tagColor:"#10b981" },
  { id:"s5", source:"Fox Sports", fetchedAt:Date.now()-16*3600000, title:"2026 FIFA Jahon Chempionati: 48 jamoa, 3 mamlakat — tarixiy turnir", summary:"JCh 2026 tarixda birinchi marta 48 jamoali AQSh, Kanada va Meksikada o'tkaziladi.", emoji:"🌍", tag:"JCh 2026", tagColor:"#8b5cf6" },
];

const IVLS=[{l:"5 daqiqa",v:300},{l:"15 daqiqa",v:900},{l:"30 daqiqa",v:1800},{l:"1 soat",v:3600},{l:"2 soat",v:7200}];
const fmt=s=>`${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;
function ago(ts){const s=Math.floor((Date.now()-ts)/1000);if(s<60)return`${s}s`;if(s<3600)return`${Math.floor(s/60)}d`;if(s<86400)return`${Math.floor(s/3600)}s`;return`${Math.floor(s/86400)}k`;}

async function apiFetch(news){
  const today=new Date().toLocaleDateString("uz-UZ",{day:"numeric",month:"long",year:"numeric"});
  const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:1000,tools:[{type:"web_search_20250305",name:"web_search"}],system:"Faqat JSON massiv qaytaring. Hech qanday boshqa matn yozmang.",messages:[{role:"user",content:`Bugun (${today}) eng so'nggi 5 ta futbol yangiliklarini top saytlardan toping. Faqat JSON: [{"title":"...","summary":"2-3 jumla inglizcha","source":"manba nomi","emoji":"emoji","tag":"toifa","tagColor":"#hex"}]`}]})});
  const d=await r.json();
  const txt=(d.content||[]).filter(b=>b.type==="text").map(b=>b.text).join("");
  const m=txt.match(/\[[\s\S]*?\]/);
  if(!m)throw new Error("JSON topilmadi");
  const existing=new Set(news.map(n=>n.title.slice(0,50)));
  return JSON.parse(m[0]).map((x,i)=>({...x,id:`a${Date.now()}${i}`,fetchedAt:Date.now()})).filter(x=>!existing.has(x.title.slice(0,50)));
}

async function apiTranslate(item){
  const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:700,system:"Professional futbol jurnalistisiz. Sifatli tabiiy o'zbek tiliga tarjima qiling. Faqat JSON: {\"title\":\"...\",\"summary\":\"...\",\"tags\":[\"tag1\",\"tag2\"]}",messages:[{role:"user",content:`SARLAVHA: ${item.title}\nXABAR: ${item.summary}\nFaqat JSON:`}]})});
  const d=await r.json();
  return JSON.parse((d.content?.[0]?.text||"{}").replace(/```json|```/g,"").trim());
}

async function apiSend(tok,ch,item,tr){
  const tags=(tr.tags||[]).map(t=>`#${t.replace(/\s/g,"_")}`).join(" ");
  const text=`⚽ *FUTBOL YANGILIKLARI*\n━━━━━━━━━━━━━━━\n\n${item.emoji} *${tr.title}*\n\n${tr.summary}\n\n${tags}\n\n🌐 _${item.source}_`;
  const r=await fetch(`https://api.telegram.org/bot${tok}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:ch,text,parse_mode:"Markdown",disable_web_page_preview:true})});
  const d=await r.json();if(!d.ok)throw new Error(d.description);
}

export default function App(){
  const [news,setNews]=useState(SEED);
  const [tr,setTr]=useState({});
  const [sent,setSent]=useState(new Set());
  const [loading,setLoading]=useState(new Set());
  const [log,setLog]=useState([]);
  const [tok,setTok]=useState("");
  const [ch,setCh]=useState("");
  const [ivl,setIvl]=useState(1800);
  const [aFetch,setAFetch]=useState(false);
  const [aTr,setATr]=useState(false);
  const [aSend,setASend]=useState(false);
  const [tab,setTab]=useState("news");
  const [fetching,setFetching]=useState(false);
  const [cd,setCd]=useState(0);
  const tmr=useRef();const cdTmr=useRef();

  const log_=useCallback((msg,type="info")=>{
    const icon={info:"ℹ️",success:"✅",error:"❌",warn:"⚠️"}[type];
    setLog(p=>[{msg,type,icon,time:new Date().toLocaleTimeString("uz-UZ")},...p.slice(0,49)]);
  },[]);

  const doFetch=useCallback(async()=>{
    setFetching(true);log_("🔍 Yangiliklar qidirilmoqda...","info");
    try{
      const fresh=await apiFetch(news);
      if(!fresh.length){log_("Yangi yangilik topilmadi","warn");}
      else{setNews(p=>[...fresh,...p].slice(0,50));log_(`${fresh.length} ta yangi yangilik!`,"success");}
      return fresh;
    }catch(e){log_(`Xato: ${e.message}`,"error");return[];}
    finally{setFetching(false);}
  },[news,log_]);

  const doTr=useCallback(async(item)=>{
    if(tr[item.id]||loading.has(item.id))return tr[item.id]||null;
    setLoading(p=>new Set([...p,item.id]));
    log_(`Tarjima: "${item.title.slice(0,38)}..."`);
    try{
      const t=await apiTranslate(item);
      setTr(p=>({...p,[item.id]:t}));
      log_(`✓ "${t.title?.slice(0,38)}..."`,"success");
      return t;
    }catch(e){log_(`Tarjima xatosi: ${e.message}`,"error");return null;}
    finally{setLoading(p=>{const s=new Set(p);s.delete(item.id);return s;});}
  },[tr,loading,log_]);

  const doSend=useCallback(async(item,t)=>{
    if(!tok||!ch){log_("Token yoki kanal ID yo'q!","error");setTab("settings");return;}
    if(sent.has(item.id))return;
    log_("📢 Kanalga yuborilmoqda...");
    try{
      await apiSend(tok,ch,item,t);
      setSent(p=>new Set([...p,item.id]));
      log_(`✓ Yuborildi: "${t.title?.slice(0,35)}..."`,"success");
    }catch(e){log_(`Yuborish xatosi: ${e.message}`,"error");}
  },[tok,ch,sent,log_]);

  const cycle=useCallback(async()=>{
    const fresh=await doFetch();
    if(aTr&&fresh.length>0){
      for(const item of fresh){
        const t=await doTr(item);
        if(t&&aSend)await doSend(item,t);
        await new Promise(r=>setTimeout(r,800));
      }
    }
  },[doFetch,aTr,aSend,doTr,doSend]);

  useEffect(()=>{
    if(!aFetch){clearInterval(tmr.current);clearInterval(cdTmr.current);setCd(0);return;}
    setCd(ivl);
    tmr.current=setInterval(()=>{cycle();setCd(ivl);},ivl*1000);
    cdTmr.current=setInterval(()=>setCd(p=>Math.max(0,p-1)),1000);
    return()=>{clearInterval(tmr.current);clearInterval(cdTmr.current);};
  },[aFetch,ivl,cycle]);

  const trAll=async()=>{
    const p=news.filter(n=>!tr[n.id]&&!loading.has(n.id));
    log_(`${p.length} ta tarjima qilinmoqda...`,"warn");
    for(const item of p){await doTr(item);await new Promise(r=>setTimeout(r,600));}
  };
  const sendAll=async()=>{
    const r=news.filter(n=>tr[n.id]&&!sent.has(n.id));
    if(!r.length){log_("Tarjima qilingan yangilik yo'q!","warn");return;}
    for(const item of r){await doSend(item,tr[item.id]);await new Promise(r=>setTimeout(r,1000));}
  };

  const C=Object.keys(tr).length,S2=sent.size;
  const G=(bg,cl)=>({background:bg,color:cl});
  const Card={background:"rgba(255,255,255,.02)",border:"1px solid rgba(255,255,255,.05)",borderRadius:12,padding:18};
  const Btn=(active,cl="#60a5fa",bg="rgba(59,130,246,.12)")=>({padding:"7px 13px",borderRadius:7,border:`1px solid ${active?cl+"44":"rgba(255,255,255,.07)"}`,background:active?bg:"transparent",color:active?cl:"#3d4455",cursor:"pointer",fontSize:11,fontWeight:600,fontFamily:"sans-serif"});

  return(
    <div style={{minHeight:"100vh",background:"#07090f",color:"#dde1f0",fontFamily:"Georgia,serif"}}>
      <div style={{position:"fixed",inset:0,zIndex:0,pointerEvents:"none",background:"radial-gradient(ellipse at 15% 15%,rgba(16,185,129,.05),transparent 55%),radial-gradient(ellipse at 85% 85%,rgba(59,130,246,.04),transparent 55%)"}}/>

      {/* HEADER */}
      <div style={{position:"sticky",top:0,zIndex:100,borderBottom:"1px solid rgba(255,255,255,.06)",background:"rgba(7,9,15,.97)",backdropFilter:"blur(12px)"}}>
        <div style={{maxWidth:980,margin:"0 auto",padding:"0 20px",height:54,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <div style={{width:32,height:32,borderRadius:7,fontSize:16,background:"linear-gradient(135deg,#10b981,#059669)",display:"flex",alignItems:"center",justifyContent:"center",boxShadow:"0 0 12px rgba(16,185,129,.4)"}}>⚽</div>
            <div>
              <div style={{fontWeight:700,fontSize:13,letterSpacing:1,textTransform:"uppercase",color:"#fff"}}>FUTBOL BOT</div>
              <div style={{fontSize:9,fontFamily:"sans-serif",letterSpacing:2,color:aFetch?"#10b981":"#3d4455"}}>
                {aFetch?`● ISHLAYAPTI — keyingi: ${fmt(cd)}`:"● TO'XTATILGAN"}
              </div>
            </div>
          </div>
          <div style={{display:"flex",gap:4,alignItems:"center"}}>
            {aFetch&&<div style={{padding:"3px 9px",borderRadius:20,background:"rgba(16,185,129,.1)",border:"1px solid rgba(16,185,129,.2)",fontSize:10,color:"#10b981",fontFamily:"sans-serif",fontWeight:600}}>🔄 {IVLS.find(i=>i.v===ivl)?.l}</div>}
            {[["news","📰 Yangiliklar"],["settings","⚙️ Sozlamalar"],["log","📋 Log"]].map(([t,l])=>(
              <button key={t} onClick={()=>setTab(t)} style={{padding:"5px 11px",borderRadius:6,border:"none",cursor:"pointer",fontFamily:"sans-serif",background:tab===t?"rgba(16,185,129,.15)":"transparent",color:tab===t?"#10b981":"#3d4455",fontSize:11,fontWeight:600,borderBottom:tab===t?"2px solid #10b981":"2px solid transparent"}}>{l}</button>
            ))}
          </div>
        </div>
      </div>

      <div style={{maxWidth:980,margin:"0 auto",padding:"20px",position:"relative",zIndex:1}}>

        {/* STATS */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:8,marginBottom:20}}>
          {[
            {n:news.length,l:"Yangilik",c:"#3b82f6"},
            {n:C,l:"Tarjima",c:"#10b981"},
            {n:S2,l:"Yuborildi",c:"#8b5cf6"},
            {n:aFetch?fmt(cd):"—",l:"Keyingi",c:"#f59e0b",m:true},
            {n:aFetch?"🟢":"🔴",l:aFetch?"Ishlaydi":"To'xtatilgan",c:aFetch?"#10b981":"#ef4444"},
          ].map((s,i)=>(
            <div key={i} style={{background:"rgba(255,255,255,.02)",border:"1px solid rgba(255,255,255,.05)",borderRadius:10,padding:"12px 14px"}}>
              <div style={{fontSize:s.m?17:22,fontWeight:700,color:s.c,lineHeight:1,fontFamily:"monospace"}}>{s.n}</div>
              <div style={{fontSize:10,color:"#4b5563",marginTop:4,fontFamily:"sans-serif"}}>{s.l}</div>
            </div>
          ))}
        </div>

        {/* NEWS TAB */}
        {tab==="news"&&<>
          <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap"}}>
            <button onClick={doFetch} disabled={fetching} style={{...Btn(!fetching,"#60a5fa"),opacity:fetching?.5:1}}>{fetching?"⏳ Qidirilmoqda...":"🔍 Yangiliklar topib kel"}</button>
            <button onClick={trAll} style={Btn(true,"#10b981","rgba(16,185,129,.1)")}>🌐 Hammasini tarjima qil</button>
            <button onClick={sendAll} style={Btn(true,"#a78bfa","rgba(139,92,246,.1)")}>📢 Kanalga yukor</button>
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:2}}>
            {news.map((item,idx)=>{
              const t=tr[item.id],isL=loading.has(item.id),isSent=sent.has(item.id),isNew=Date.now()-item.fetchedAt<10*60*1000;
              return(
                <div key={item.id} style={{background:isSent?"rgba(16,185,129,.03)":idx%2===0?"rgba(255,255,255,.015)":"transparent",border:`1px solid ${isSent?"rgba(16,185,129,.15)":"rgba(255,255,255,.04)"}`,borderRadius:10,padding:"13px 14px"}}>
                  <div style={{display:"flex",gap:10,alignItems:"flex-start"}}>
                    <div style={{width:24,height:24,borderRadius:5,display:"flex",alignItems:"center",justifyContent:"center",background:"rgba(255,255,255,.04)",fontSize:10,color:"#3d4455",fontFamily:"monospace",flexShrink:0,marginTop:2}}>{idx+1}</div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:4,flexWrap:"wrap"}}>
                        <span style={{fontSize:13}}>{item.emoji}</span>
                        <span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:item.tagColor+"22",color:item.tagColor,fontFamily:"sans-serif"}}>{item.tag}</span>
                        {isNew&&<span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(16,185,129,.15)",color:"#10b981",fontFamily:"sans-serif"}}>✦ YANGI</span>}
                        <span style={{fontSize:9,color:"#3d4455",fontFamily:"sans-serif"}}>{item.source} • {ago(item.fetchedAt)}</span>
                        {isSent&&<span style={{fontSize:9,color:"#10b981",fontWeight:700,fontFamily:"sans-serif"}}>✓ YUBORILDI</span>}
                      </div>
                      <div style={{fontWeight:600,fontSize:13,color:"#c8cfe0",marginBottom:2,lineHeight:1.45}}>{item.title}</div>
                      <div style={{fontSize:11,color:"#4b5563",lineHeight:1.6,fontFamily:"sans-serif"}}>{item.summary}</div>
                      {t&&<div style={{marginTop:9,padding:"9px 11px",background:"rgba(16,185,129,.05)",borderRadius:7,borderLeft:"2px solid #10b981"}}>
                        <div style={{fontSize:9,color:"#10b981",fontWeight:700,marginBottom:4,letterSpacing:1,fontFamily:"sans-serif"}}>🇺🇿 O'ZBEK TARJIMASI</div>
                        <div style={{fontWeight:600,fontSize:13,color:"#e8f0e8",marginBottom:2,lineHeight:1.4}}>{t.title}</div>
                        <div style={{fontSize:11,color:"#6b7280",lineHeight:1.6,fontFamily:"sans-serif"}}>{t.summary}</div>
                        {t.tags?.length>0&&<div style={{marginTop:5,display:"flex",gap:5}}>{t.tags.map(g=><span key={g} style={{fontSize:9,color:"#10b981",fontFamily:"sans-serif"}}>#{g}</span>)}</div>}
                      </div>}
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:5,flexShrink:0,minWidth:108}}>
                      {!t&&<button onClick={()=>doTr(item)} disabled={isL} style={{padding:"5px 9px",borderRadius:5,border:"1px solid rgba(59,130,246,.25)",background:isL?"transparent":"rgba(59,130,246,.1)",color:isL?"#3d4455":"#60a5fa",cursor:isL?"default":"pointer",fontSize:10,fontWeight:600,fontFamily:"sans-serif"}}>{isL?"⏳ Tarjima...":"🌐 Tarjima qil"}</button>}
                      {t&&<button onClick={()=>doSend(item,t)} disabled={isSent} style={{padding:"5px 9px",borderRadius:5,border:`1px solid ${isSent?"rgba(16,185,129,.25)":"rgba(139,92,246,.25)"}`,background:isSent?"rgba(16,185,129,.08)":"rgba(139,92,246,.1)",color:isSent?"#10b981":"#a78bfa",cursor:isSent?"default":"pointer",fontSize:10,fontWeight:600,fontFamily:"sans-serif"}}>{isSent?"✓ Yuborildi":"📢 Kanalga yukor"}</button>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{marginTop:14,padding:"9px 13px",background:"rgba(255,255,255,.01)",border:"1px solid rgba(255,255,255,.04)",borderRadius:9}}>
            <div style={{fontSize:9,color:"#2d3340",fontFamily:"sans-serif",letterSpacing:1,marginBottom:5,textTransform:"uppercase"}}>Top 10 yangilik manbalari</div>
            <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
              {["BBC Sport","Goal.com","ESPN FC","Al Jazeera","Sky Sports","CBS Sports","Fox Sports","NBC Sports","Bolavip","Daily Sports"].map(s=>(
                <span key={s} style={{padding:"2px 7px",borderRadius:4,background:"rgba(255,255,255,.03)",color:"#3d4455",fontSize:10,fontFamily:"sans-serif"}}>{s}</span>
              ))}
            </div>
          </div>
        </>}

        {/* SETTINGS TAB */}
        {tab==="settings"&&<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
          <div style={Card}>
            <div style={{fontWeight:700,fontSize:14,color:"#fff",marginBottom:3}}>🤖 Telegram</div>
            <div style={{fontSize:11,color:"#3d4455",fontFamily:"sans-serif",marginBottom:14}}>Bot token va kanal ID</div>
            {[{l:"BOT TOKEN",p:"1234567890:ABCDef...",v:tok,s:setTok,t:"password"},{l:"KANAL ID",p:"@kanal_nomi",v:ch,s:setCh}].map(f=>(
              <div key={f.l} style={{marginBottom:11}}>
                <div style={{fontSize:9,fontWeight:700,color:"#4b5563",marginBottom:4,letterSpacing:1,fontFamily:"sans-serif"}}>{f.l}</div>
                <input type={f.t||"text"} value={f.v} onChange={e=>f.s(e.target.value)} placeholder={f.p}
                  style={{width:"100%",padding:"8px 11px",borderRadius:6,border:"1px solid rgba(255,255,255,.08)",background:"rgba(0,0,0,.35)",color:"#dde1f0",fontSize:12,boxSizing:"border-box",fontFamily:"monospace",outline:"none"}}/>
              </div>
            ))}
            <div style={{padding:"7px 11px",borderRadius:6,fontFamily:"sans-serif",fontSize:11,background:tok&&ch?"rgba(16,185,129,.08)":"rgba(239,68,68,.06)",border:`1px solid ${tok&&ch?"rgba(16,185,129,.2)":"rgba(239,68,68,.15)"}`,color:tok&&ch?"#10b981":"#ef4444"}}>
              {tok&&ch?"✓ Tayyor — Telegram ulangan":"⚠ Token va kanal ID kiriting"}
            </div>
          </div>

          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            <div style={Card}>
              <div style={{fontWeight:700,fontSize:13,color:"#fff",marginBottom:11}}>⏱ Yangilash intervali</div>
              <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
                {IVLS.map(iv=>(
                  <button key={iv.v} onClick={()=>setIvl(iv.v)} style={{padding:"5px 11px",borderRadius:6,border:`1px solid ${ivl===iv.v?"rgba(16,185,129,.4)":"rgba(255,255,255,.06)"}`,background:ivl===iv.v?"rgba(16,185,129,.15)":"transparent",color:ivl===iv.v?"#10b981":"#4b5563",cursor:"pointer",fontSize:11,fontWeight:600,fontFamily:"sans-serif"}}>{iv.l}</button>
                ))}
              </div>
            </div>

            <div style={Card}>
              <div style={{fontWeight:700,fontSize:13,color:"#fff",marginBottom:12}}>🤖 Avtomatik rejimlar</div>
              {[
                {l:"Yangilik topish",d:"Har intervalda yangiliklar qidiradi",v:aFetch,s:setAFetch,c:"#3b82f6",dep:true},
                {l:"Avtomatik tarjima",d:"Yangi yangilikni o'zbek tiliga tarjima qiladi",v:aTr,s:setATr,c:"#10b981",dep:aFetch},
                {l:"Avtomatik yuborish",d:"Tarjima bo'lgach kanalga yuboradi",v:aSend,s:setASend,c:"#8b5cf6",dep:aFetch&&aTr},
              ].map(o=>(
                <div key={o.l} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 0",borderBottom:"1px solid rgba(255,255,255,.04)"}}>
                  <div>
                    <div style={{fontSize:12,color:o.dep?"#c8cfe0":"#3d4455",fontWeight:600,fontFamily:"sans-serif"}}>{o.l}</div>
                    <div style={{fontSize:10,color:"#3d4455",fontFamily:"sans-serif",marginTop:1}}>{o.d}</div>
                  </div>
                  <button onClick={()=>o.dep&&o.s(!o.v)} style={{width:42,height:22,borderRadius:11,border:"none",cursor:o.dep?"pointer":"default",background:o.v&&o.dep?o.c:"rgba(255,255,255,.08)",position:"relative",transition:"background .25s",flexShrink:0}}>
                    <div style={{width:16,height:16,borderRadius:"50%",background:"#fff",position:"absolute",top:3,left:o.v&&o.dep?23:3,transition:"left .25s",boxShadow:"0 1px 4px rgba(0,0,0,.4)"}}/>
                  </button>
                </div>
              ))}
            </div>

            {aFetch?(
              <div style={{...Card,background:"rgba(16,185,129,.05)",border:"1px solid rgba(16,185,129,.15)"}}>
                <div style={{fontSize:11,color:"#10b981",fontWeight:700,fontFamily:"sans-serif",marginBottom:5}}>🟢 BOT ISHLAYAPTI</div>
                <div style={{fontSize:11,color:"#4b5563",fontFamily:"sans-serif",lineHeight:1.8}}>
                  ⏳ Keyingi: <span style={{color:"#f59e0b",fontFamily:"monospace"}}>{fmt(cd)}</span><br/>
                  📊 {IVLS.find(i=>i.v===ivl)?.l}da yangilanadi<br/>
                  🌐 Tarjima: {aTr?"Avtomatik":"Qo'lda"}<br/>
                  📢 Yuborish: {aSend?"Avtomatik":"Qo'lda"}
                </div>
                <button onClick={()=>{setAFetch(false);setATr(false);setASend(false);log_("Bot to'xtatildi","warn");}}
                  style={{marginTop:10,padding:"6px 12px",borderRadius:6,border:"1px solid rgba(239,68,68,.3)",background:"rgba(239,68,68,.1)",color:"#ef4444",cursor:"pointer",fontSize:11,fontFamily:"sans-serif"}}>
                  ⏹ Botni to'xtatish
                </button>
              </div>
            ):(
              <button onClick={()=>{setAFetch(true);log_(`Bot ishga tushdi — ${IVLS.find(i=>i.v===ivl)?.l}da yangilanadi`,"success");}}
                style={{padding:"13px",borderRadius:10,border:"1px solid rgba(16,185,129,.3)",background:"rgba(16,185,129,.12)",color:"#10b981",cursor:"pointer",fontSize:13,fontWeight:700,fontFamily:"sans-serif"}}>
                ▶ Botni ishga tushirish
              </button>
            )}
          </div>

          <div style={{gridColumn:"1/-1",...Card,background:"rgba(255,255,255,.01)"}}>
            <div style={{fontWeight:700,fontSize:13,color:"#fff",marginBottom:12}}>📖 To'liq avtomatik rejim</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10}}>
              {[
                ["1️⃣ Telegram ulash","@BotFather → /newbot → token oling → botni kanalga admin qiling"],
                ["2️⃣ Interval tanlang","30 daqiqa optimal. Juda tez yangilanish uchun 5 daqiqa"],
                ["3️⃣ Avtomatik yoqing","Uchala toggle yoqing: topsin → tarjima → kanalga yuborsin"],
              ].map(([t,d])=>(
                <div key={t} style={{padding:"11px 13px",background:"rgba(255,255,255,.02)",borderRadius:8}}>
                  <div style={{fontSize:12,fontWeight:700,color:"#c8cfe0",marginBottom:5,fontFamily:"sans-serif"}}>{t}</div>
                  <div style={{fontSize:11,color:"#4b5563",lineHeight:1.6,fontFamily:"sans-serif"}}>{d}</div>
                </div>
              ))}
            </div>
          </div>
        </div>}

        {/* LOG TAB */}
        {tab==="log"&&<div style={{...Card,background:"rgba(0,0,0,.4)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:13}}>
            <div style={{fontWeight:700,fontSize:14,color:"#fff"}}>📋 Harakatlar jurnali ({log.length})</div>
            <button onClick={()=>setLog([])} style={{padding:"4px 11px",borderRadius:5,border:"1px solid rgba(255,255,255,.07)",background:"transparent",color:"#4b5563",cursor:"pointer",fontSize:10,fontFamily:"sans-serif"}}>Tozalash</button>
          </div>
          {log.length===0?<div style={{color:"#3d4455",fontSize:12,fontFamily:"sans-serif",textAlign:"center",padding:"36px 0"}}>Hali hech qanday harakat amalga oshirilmagan</div>
          :log.map((l,i)=>(
            <div key={i} style={{display:"flex",gap:9,padding:"5px 7px",borderRadius:5,background:i===0?"rgba(255,255,255,.03)":"transparent",fontFamily:"monospace",fontSize:11,color:l.type==="success"?"#10b981":l.type==="error"?"#ef4444":l.type==="warn"?"#f59e0b":"#4b5563"}}>
              <span style={{color:"#2d3340",flexShrink:0}}>{l.time}</span>
              <span>{l.icon} {l.msg}</span>
            </div>
          ))}
        </div>}
      </div>
    </div>
  );
}
