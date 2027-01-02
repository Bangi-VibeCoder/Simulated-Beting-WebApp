// Wuppertipp Quoten-Server (Cloudflare Workers, Gratis-Tarif)
// Holt morgens die Quoten und merkt sie sich. Der API-Key liegt als Secret ODDS_KEY bei Cloudflare, nie hier im Code.
// Zugang hat nur, wer denselben Key in der App eingetragen hat: Die App schickt dessen Prüfsumme, nicht den Key.
const API='https://api.the-odds-api.com/v4/sports/',APP='https://bangi-vibecoder.github.io',STD=36e5;
const LIGEN={bl1:['soccer_germany_bundesliga',2],bl2:['soccer_germany_bundesliga2',2],cl:['soccer_uefa_champs_league',2],epl:['soccer_epl',2],nfl:['americanfootball_nfl',3]};
const ANBIETER='tipico_de,bwin_de,betano_de,interwetten_de,winamax_de,merkurbets_de,pinnacle,betfair_ex_eu,marathonbet,betsson';
const RESERVE=150,VORLAUF=48*STD; // Automatik stoppt bei 150 Credits und lädt nur Ligen, die in 48 Stunden spielen
const MORGENS=['bl1','cl','nfl']; // 2. Bundesliga und Premier League nur auf Nachfrage in der App

const hash=s=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function darf(req,env){const a=await hash(hex(await hash(env.ODDS_KEY))),b=await hash(req.headers.get('x-wuppertipp')||'');return crypto.subtle.timingSafeEqual(a,b)}
const kopf=h=>({'access-control-allow-origin':APP,'access-control-allow-headers':'x-wuppertipp','access-control-allow-methods':'GET,POST,OPTIONS','access-control-expose-headers':'x-stand,x-credits','access-control-max-age':'86400','cache-control':'no-store',vary:'origin',...h});
const antwort=(status,body,h)=>new Response(body===null?null:typeof body==='string'||body instanceof ReadableStream?body:JSON.stringify(body),{status,headers:kopf({'content-type':'application/json',...h})});
const rest=r=>{const v=r.headers.get('x-requests-remaining');return v===null?null:+v};
const hol=u=>fetch(u,{signal:AbortSignal.timeout(12000)});

// Handys schreiben gern „Odds_Key“: Groß- und Kleinschreibung des Secret-Namens ist egal, Leerzeichen am Rand auch
const mitKey=env=>{const n=Object.keys(env).find(k=>k.toUpperCase()==='ODDS_KEY');return{QUOTEN:env.QUOTEN,ODDS_KEY:n?String(env[n]||'').trim():''}};

async function laden(env,id){
  const[sport,]=LIGEN[id],basis=`${API}${sport}/odds/?markets=${id==='nfl'?'h2h,spreads,totals':'h2h,totals'}&oddsFormat=decimal&apiKey=${encodeURIComponent(env.ODDS_KEY)}`;
  let r=await hol(`${basis}&bookmakers=${ANBIETER}`);if(r.status===422)r=await hol(`${basis}&regions=de`);
  if(!r.ok)return{status:r.status};
  const text=await r.text(),meta={at:Date.now(),credits:rest(r)};
  await env.QUOTEN.put(id,text,{metadata:meta});return{status:200,text,...meta};
}
async function automatik(env){
  for(const id of MORGENS){try{
    const e=await hol(`${API}${LIGEN[id][0]}/events?apiKey=${encodeURIComponent(env.ODDS_KEY)}`); // kostenlos
    if(!e.ok){console.log(JSON.stringify({liga:id,status:e.status}));continue}
    const frei=rest(e),bald=(await e.json()).some(x=>{const t=Date.parse(x.commence_time)-Date.now();return t>0&&t<VORLAUF});
    if(!bald||frei===null||frei-LIGEN[id][1]<RESERVE){console.log(JSON.stringify({liga:id,uebersprungen:bald?'Reserve':'kein Spiel',credits:frei}));continue}
    const q=await laden(env,id);console.log(JSON.stringify({liga:id,status:q.status,credits:q.credits}));
  }catch(x){console.error(JSON.stringify({liga:id,fehler:x.name}))}}
}
export default{
  async fetch(req,env0){
    const env=mitKey(env0),u=new URL(req.url);if(req.method==='OPTIONS')return antwort(204,null);
    if(u.pathname==='/')return antwort(200,{dienst:'Wuppertipp Quoten',bereit:!!env.ODDS_KEY});
    const id=u.searchParams.get('l');if(!Object.hasOwn(LIGEN,id||'')||!['/quoten','/laden'].includes(u.pathname))return antwort(404,{fehler:'unbekannt'});
    if(!env.ODDS_KEY)return antwort(503,{fehler:'kein Key hinterlegt'});
    if(!await darf(req,env))return antwort(403,{fehler:'kein Zugang'});
    try{
      if(u.pathname==='/quoten'&&req.method==='GET'){
        const{value,metadata}=await env.QUOTEN.getWithMetadata(id,'stream');if(!value)return antwort(204,null);
        if(metadata.at<=+(u.searchParams.get('seit')||0)){await value.cancel();return antwort(204,null,{'x-stand':String(metadata.at)})}
        return antwort(200,value,{'x-stand':String(metadata.at),...(metadata.credits===null?{}:{'x-credits':String(metadata.credits)})});
      }
      if(u.pathname==='/laden'&&req.method==='POST'){
        const q=await laden(env,id);if(q.status!==200)return antwort(q.status,{fehler:'Anbieter'});
        return antwort(200,q.text,{'x-stand':String(q.at),...(q.credits===null?{}:{'x-credits':String(q.credits)})});
      }
      return antwort(405,{fehler:'Methode'});
    }catch(x){console.error(JSON.stringify({pfad:u.pathname,liga:id,fehler:x.name}));return antwort(502,{fehler:'nicht erreichbar'})}
  },
  async scheduled(_,env0){const env=mitKey(env0);if(env.ODDS_KEY)await automatik(env)}
};
