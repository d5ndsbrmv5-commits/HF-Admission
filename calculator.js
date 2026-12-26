/* Calculation engine. No network, storage, or DOM access. */
(function (root) {
  "use strict";
  const HISTORY = {
    hf:"心不全", ht:"高血圧", dm:"糖尿病", ischemic:"脳梗塞", tia:"TIA", hemorrhagic:"脳出血",
    embolism:"全身性塞栓症", vascular:"血管疾患", af:"AF既往", copd:"COPD", smoker:"現在喫煙",
    hfLong:"心不全診断から18か月超", beta:"β遮断薬", ace:"ACE阻害薬/ARB",
    renalHistory:"維持透析・腎移植歴", liver:"HAS-BLED肝障害", bleeding:"出血歴・出血素因",
    labile:"Labile INR", drugs:"抗血小板薬・NSAIDs", alcohol:"過量飲酒"
  };
  const NUMBERS = {
    age:{label:"年齢", min:18,max:130,integer:true},
    height:{label:"身長",min:1,max:300}, weight:{label:"体重",min:0.1,max:600},
    cr:{label:"Cr",min:0.001,max:100}, alb:{label:"Alb",min:0.001,max:20},
    bil:{label:"T-Bil",min:0.001,max:1000},
    sbp:{label:"収縮期血圧",min:1,max:350}, ef:{label:"LVEF",min:0,max:100},
    antiht:{label:"降圧薬剤数",min:0,max:20,integer:true},
    ee:{label:"平均E/e′",min:0.01,max:100},
    trpg:{label:"TRPG",min:0.01,max:250},
    ivcMax:{label:"IVC最大径（呼気時）",min:0.1,max:100}, ivcMin:{label:"IVC最小径",min:0,max:100},
    lvdd:{label:"LVDd",min:1,max:200}, lvds:{label:"LVDs",min:1,max:200}, lad:{label:"LAD",min:1,max:150},
    ivsd:{label:"IVSd",min:0.1,max:100}, pwd:{label:"PWd",min:0.1,max:100},
    es:{label:"中隔側e′",min:0,max:40}, el:{label:"側壁側e′",min:0,max:40},
    gls:{label:"GLS",min:-100,max:100,signed:true},
    lavi:{label:"LAVI",min:0.01,max:500},
    bnp:{label:"BNP",min:0,max:1000000}, ntp:{label:"NT-proBNP",min:0,max:10000000}
  };
  function parseNumber(raw,spec){
    const text=String(raw??"").normalize("NFKC").trim().replace(/^−/,"-");
    if(text==="")return {value:null,error:""};
    const regex=spec.signed?/^-?(?:\d+(?:\.\d*)?|\.\d+)$/:/^(?:\d+(?:\.\d*)?|\.\d+)$/;
    if(!regex.test(text))return {value:null,error:"数値を確認してください"};
    const value=Number(text);
    if(!Number.isFinite(value)||value<spec.min||value>spec.max||(spec.integer&&!Number.isInteger(value)))
      return {value:null,error:spec.integer?spec.min+"～"+spec.max+"の整数を入力":spec.min+"～"+spec.max+"の範囲で入力"};
    return {value,error:""};
  }
  const ready=v=>v!==null&&Number.isFinite(v);
  const historyValue=v=>v==="y"?1:v==="n"?0:null;
  const out=(value,why="",detail="",extra={})=>({value:Number.isFinite(value)?value:null,why,detail,...extra});
  function gradeALBI(v){return v<=-2.6?1:v<=-1.39?2:3}
  function gradeGNRI(v){return v<82?"高度リスク":v<92?"中等度リスク":v<98?"軽度リスク":"リスクなし"}
  // A positive OR defines the feature even when another component is unknown.
  const any=(...vs)=>vs.includes(1)?1:vs.every(v=>v===0)?0:null;
  const all=(...vs)=>vs.includes(0)?0:vs.every(v=>v===1)?1:null;
  const flag=(v,predicate)=>ready(v)?Number(predicate(v)):null;
  function missing(pairs){return pairs.filter(([,v])=>v===null||v===undefined).map(([k])=>k).join("、")}
  const pair=(key,v)=>[NUMBERS[key]?.label??HISTORY[key]??key,v];
  function simple(pairs,calc,detail=""){
    const why=missing(pairs);return why?out(null,why):out(calc(),"",detail);
  }
  // HFA-PEFF: the score within a domain is the maximum, not sum.
  const criterion=(cond,points)=>cond===null?[0,points]:[cond?points:0,cond?points:0];
  const rangeMax=(...ranges)=>[Math.max(...ranges.map(v=>v[0])),Math.max(...ranges.map(v=>v[1]))];
  const rangeText=r=>r[0]===r[1]?String(r[0]):r.join("–");
  const between=(v,low,high)=>ready(v)?(v>high?2:v>=low?1:0):null;
  function hfaRange(v,sex,rhythm){
    const {age,es,el,ee,pasp,trv,gls,lavi,lvmi,rwt,lvwt,bnp,ntp}=v;
    // If age is unknown, evaluate both age groups: retain the possible range.
    const eScore=(x,young,old)=>{
      if(!ready(x))return [0,2];
      if(ready(age))return criterion(Number(x<(age<75?young:old)),2);
      return [x<old?2:0,x<young?2:0];
    };
    const pulm=any(flag(pasp,x=>x>35),flag(trv,x=>x>2.8));
    const f=rangeMax(eScore(es,7,5),eScore(el,10,7),
      criterion(flag(ee,x=>x>=15),2),criterion(pulm,2),
      criterion(flag(ee,x=>x>=9&&x<15),1),
      criterion(flag(gls,x=>Math.abs(x)<16),1));
    const mLavi=(r)=>between(lavi,r==="af"?34:29,r==="af"?40:34);
    const mLR=ready(lavi)?(rhythm?criterion(mLavi(rhythm)>0?1:0,mLavi(rhythm)):[Math.min(mLavi("sr"),mLavi("af")),Math.max(mLavi("sr"),mLavi("af"))]):[0,2];
    const massMajor=sex?flag(lvmi,x=>x>=(sex==="m"?149:122)):ready(lvmi)?lvmi>=149?1:lvmi<122?0:null:null;
    const massMinor=sex?flag(lvmi,x=>x>=(sex==="m"?115:95)):ready(lvmi)?lvmi>=115?1:lvmi<95?0:null:null;
    const thick=flag(rwt,x=>x>.42);
    const m=rangeMax(mLR,criterion(all(massMajor,thick),2),
      criterion(massMinor,1),criterion(thick,1),criterion(flag(lvwt,x=>x>=12),1));
    const np=(r)=>{
      const vals=[between(bnp,r==="af"?105:35,r==="af"?240:80),between(ntp,r==="af"?375:125,r==="af"?660:220)].filter(x=>x!==null);
      return vals.length?Math.max(...vals):null;
    };
    // BNP and NT-proBNP are alternative biomarkers; one measurement suffices.
    const n=(!ready(bnp)&&!ready(ntp))?[0,2]:rhythm?[np(rhythm),np(rhythm)]:[Math.min(np("sr"),np("af")),Math.max(np("sr"),np("af"))];
    return {functional:f,morphology:m,biomarker:n,total:[f[0]+m[0]+n[0],f[1]+m[1]+n[1]]};
  }
  // Pocock et al. Eur Heart J 2013, Figure 2 and Table 2; bins are lower inclusive.
  const maggicMortality1=[1.5,1.6,1.8,2.0,2.2,2.4,2.7,2.9,3.2,3.6,3.9,4.3,4.8,5.2,5.8,6.3,7.0,7.7,8.4,9.3,10.2,11.1,12.2,13.4,14.7,16.0,17.5,19.1,20.9,22.7,24.8,26.9,29.2,31.6,34.2,36.9,39.8,42.7,45.8,49.0,52.3,55.7,59.1,62.5,65.9,69.2,72.5,75.7,78.7,81.6,84.2];
  const maggicMortality3=[3.9,4.3,4.8,5.2,5.8,6.3,7.0,7.7,8.4,9.2,10.2,11.1,12.2,13.4,14.6,16.0,17.5,19.1,20.9,22.7,24.7,26.9,29.2,31.6,34.2,36.9,39.7,42.7,45.8,49.0,52.3,55.6,59.0,62.5,65.8,69.2,72.5,75.6,78.7,81.5,84.2,86.6,88.9,90.8,92.6,94.1,95.3,96.4,97.3,98.0,98.5];
  function bins(v,cuts,points){return points[cuts.filter(c=>v>=c).length]}
  function maggicPoints({age,ef,sbp,bmi,cr,nyha,sex,smoker,dm,copd,hfLong,beta,ace}){
    const row=ef<30?0:ef<40?1:2;
    const ageRows=[[0,1,2,4,6,8,10],[0,2,4,6,8,10,13],[0,3,5,7,9,12,15]];
    const sbpRows=[[5,4,3,2,1,0],[3,2,1,1,0,0],[2,1,1,0,0,0]];
    const parts={
      "LVEF":bins(ef,[20,25,30,35,40],[7,6,5,3,2,0]),
      "年齢":bins(age,[55,60,65,70,75,80],ageRows[row]),
      "SBP":bins(sbp,[110,120,130,140,150],sbpRows[row]),
      "BMI":bins(bmi,[15,20,25,30],[6,5,3,2,0]),
      "Cr":bins(cr*88.4,[90,110,130,150,170,210,250],[0,1,2,3,4,5,6,8]),
      "NYHA":[0,0,2,6,8][nyha],
      "男性":Number(sex==="m"),"現在喫煙":smoker,"糖尿病":dm*3,"COPD":copd*2,
      "心不全期間":hfLong*2,"β遮断薬なし":(1-beta)*3,"ACEi/ARBなし":1-ace
    };
    const total=Object.values(parts).reduce((a,b)=>a+b,0);
    return {total,parts,mortality:total<=50?[maggicMortality1[total],maggicMortality3[total]]:null};
  }
  // ASE/EACVI 2015 linear LV mass and ASE 2025 IVC-derived RAP.
  // No RAP value is assumed when mode or measurements are absent.
  function deriveEcho(v,bsa,mode){
    const {lvdd,lvds,lad,ivsd,pwd,trpg,ivcMax,ivcMin}=v;
    const ivcOK=ready(ivcMax)&&ready(ivcMin)&&ivcMin<=ivcMax;
    const collapse=ivcOK?100*(ivcMax-ivcMin)/ivcMax:null;
    const validMode=mode==="sniff"||mode==="quiet";
    const threshold=mode==="quiet"?20:50;
    const collapsing=ready(collapse)&&collapse>=threshold-1e-9;
    const rap=ivcOK&&validMode?(ivcMax<=21?(collapsing?3:8):(collapsing?8:15)):null;
    const trv=ready(trpg)?Math.sqrt(trpg/4):null;
    const pasp=ready(trpg)&&ready(rap)?trpg+rap:null;
    const rwt=ready(lvdd)&&ready(pwd)?2*pwd/lvdd:null;
    const lvm=[lvdd,ivsd,pwd].every(ready)?
      .8*1.04*(((lvdd+ivsd+pwd)/10)**3-(lvdd/10)**3)+.6:null;
    const lvmi=ready(lvm)&&ready(bsa)&&bsa>0?lvm/bsa:null;
    // A measured wall ≥12 mm can establish the positive criterion alone.
    // A single measured wall <12 mm does not prove both walls are <12 mm.
    const knownWalls=[ivsd,pwd].filter(ready);
    const maxWall=knownWalls.length?Math.max(...knownWalls):null;
    const lvwt=knownWalls.length===2||(ready(maxWall)&&maxWall>=12)?maxWall:null;
    return {mode,collapse,rap,trv,pasp,rwt,lvm,lvmi,lvwt,lvdd,lvds,lad,
      ivcDiscordant:ready(rap)&&rap===8,ivcInvalid:ready(ivcMax)&&ready(ivcMin)&&ivcMin>ivcMax,
      sizeInvalid:ready(lvdd)&&ready(lvds)&&lvds>lvdd};
  }
  function calculate(raw){
    const values={},errors={};
    for(const [key,spec] of Object.entries(NUMBERS)){
      const p=parseNumber(raw[key],spec);values[key]=p.value;errors[key]=p.error;
    }
    const {age,height,weight,cr,alb,bil,sbp,ef,antiht,ee}=values;
    const sex=raw.sex==="m"||raw.sex==="f"?raw.sex:null;
    const rhythm=raw.rhythm==="sr"||raw.rhythm==="af"?raw.rhythm:null;
    const nyha=["1","2","3","4"].includes(String(raw.nyha))?Number(raw.nyha):null;
    const history={};
    for(const key of Object.keys(HISTORY))history[key]=historyValue(raw[key]);
    const {hf,ht,dm,ischemic,tia,hemorrhagic,embolism,vascular,af,copd,smoker,hfLong,beta,ace,renalHistory,liver,bleeding,labile,drugs,alcohol}=history;
    const renal=["steady","aki","dialysis","unknown"].includes(raw.renal)?raw.renal:"unknown";
    const results={};
    const body=[pair("height",height),pair("weight",weight)];
    results.bmi=simple(body,()=>weight/(height/100)**2);
    results.bsa=simple(body,()=>Math.sqrt(height*weight/3600));
    const bmi=results.bmi.value;
    const echo=deriveEcho(values,results.bsa.value,raw.ivcMode);
    if(echo.ivcInvalid)errors.ivcMin="最小径は最大径以下で入力";
    if(echo.sizeInvalid)errors.lvds="LVDsがLVDdより大きい：計測値を確認";
    const {pasp,trv,lvmi,rwt,lvwt}=echo;
    Object.assign(values,{pasp,trv,lvmi,rwt,lvwt});
    const renalMissing=[pair("age",age),pair("cr",cr),pair("weight",weight),["性別",sex]];
    results.ccr=renal==="dialysis"?out(null,"透析中のため非表示"):renal==="aki"?out(null,"Cr非定常のため非表示"):
      simple(renalMissing,()=>(140-age)*weight/(72*cr)*(sex==="f"?.85:1),renal==="unknown"?"Cr安定性未確認（参考値）":"");
    const albiMissing=missing([pair("alb",alb),pair("bil",bil)]);
    if(albiMissing)results.albi=out(null,albiMissing);
    else{const v=.66*Math.log10(bil*17.104)-.085*alb*10;results.albi=out(v,"","Grade "+gradeALBI(v))}
    const gnriMissing=missing([pair("alb",alb),["身長・体重",bmi]]);
    if(gnriMissing)results.gnri=out(null,gnriMissing);
    else{const v=14.89*alb+41.7*Math.min(bmi/22,1);results.gnri=out(v,"",gradeGNRI(v)+"・BMI22法")}
    // CHADS2 uses prior ischemic stroke/TIA; CHA2DS2-VASc also arterial systemic embolism.
    const strokeTIA=any(ischemic,tia),s2=any(ischemic,tia,embolism);
    const afCommon=[pair("age",age),pair("hf",hf),pair("ht",ht),pair("dm",dm)];
    results.chads=simple([...afCommon,["脳梗塞・TIA",strokeTIA]],()=>hf+ht+dm+2*strokeTIA+Number(age>=75));
    results.vasc=simple([...afCommon,["脳梗塞・TIA・全身性塞栓",s2],pair("vascular",vascular),["性別",sex]],
      ()=>hf+ht+dm+2*s2+vascular+(age>=75?2:age>=65?1:0)+Number(sex==="f"));
    // Classic HAS-BLED. Serum creatinine >=200 umol/L (≈2.26 mg/dL).
    const renalHB=renal==="dialysis"?1:any(renalHistory,flag(cr,x=>x*88.4>=200));
    const strokeHB=any(ischemic,hemorrhagic), bleedingHB=any(bleeding,hemorrhagic);
    const hbParts={"H：SBP >160":flag(sbp,x=>x>160),"A：腎":renalHB,"A：肝":liver,"S：脳卒中":strokeHB,
      "B：出血":bleedingHB,"L：INR":labile,"E：年齢 >65":flag(age,x=>x>65),"D：薬剤":drugs,"D：飲酒":alcohol};
    const hbMissing=missing(Object.entries(hbParts));
    if(hbMissing)results.hasbled=out(null,hbMissing);
    else{const score=Object.values(hbParts).reduce((a,b)=>a+b,0);results.hasbled=out(score,"",score>=3?"高出血リスク（≥3点）":"", {breakdown:hbParts})}
    const knownAF=rhythm==="af"?1:af;
    const h2Parts={"BMI >30":ready(bmi)?2*Number(bmi>30):null,"降圧薬≥2":flag(antiht,x=>x>=2),
      "AF（既往含む）":knownAF===null?null:3*knownAF,"PASP >35":flag(pasp,x=>x>35),
      "年齢 >60":flag(age,x=>x>60),"平均E/e′ >9":flag(ee,x=>x>9)};
    const h2Missing=missing(Object.entries(h2Parts));
    const efBlocked=ready(ef)&&ef<50;
    const efCaution=ready(ef)?"":"・LVEF未確認";
    if(efBlocked)results.h2=out(null,"LVEF 50%未満（対象外）");
    else if(h2Missing)results.h2=out(null,h2Missing);
    else{const score=Object.values(h2Parts).reduce((a,b)=>a+b,0);
      results.h2=out(score,"",(score<=1?"低確率":score<=5?"中間確率":"高確率")+efCaution,{breakdown:h2Parts})}
    if(efBlocked)results.hfa=out(null,"LVEF 50%未満（対象外）");
    else{
      const ranges=hfaRange(values,sex,rhythm);
      const [lo,hi]=ranges.total;
      const breakdown={"機能":rangeText(ranges.functional),"形態":rangeText(ranges.morphology),"バイオマーカー":rangeText(ranges.biomarker)};
      const detail=Object.entries(breakdown).map(([k,v])=>k+" "+v).join(" / ");
      const measured=["es","el","ee","pasp","trv","gls","lavi","lvmi","rwt","lvwt","bnp","ntp"].some(k=>ready(values[k]));
      if(!measured)results.hfa=out(null,"心エコー・BNP等");
      else if(lo!==hi)results.hfa=out(null,"未測定・未確認あり",detail,{partial:rangeText(ranges.total)+"点",breakdown});
      else results.hfa=out(lo,"",(lo<=1?"低確率":lo<=4?"中間・追加評価":"HFpEFを支持")+efCaution,{breakdown});
    }
    const magPairs=[pair("age",age),pair("ef",ef),pair("sbp",sbp),["BMI",bmi],pair("cr",cr),
      ["NYHA",nyha],["性別",sex],...Object.keys({smoker,dm,copd,hfLong,beta,ace}).map(k=>pair(k,history[k])),pair("hf",hf)];
    const magMissing=missing(magPairs);
    if(hf===0)results.maggic=out(null,"心不全なし（対象外）");
    else if(magMissing)results.maggic=out(null,magMissing);
    else{
      const m=maggicPoints({age,ef,sbp,bmi,cr,nyha,sex,smoker,dm,copd,hfLong,beta,ace});
      const detail=m.mortality?"1年 "+m.mortality[0].toFixed(1)+"% / 3年 "+m.mortality[1].toFixed(1)+"% 死亡率（原著）":"死亡率：原著表の範囲外（51点以上）";
      results.maggic=out(m.total,"",detail,{breakdown:m.parts});
    }
    return {values,errors,results,renal,echo};
  }
  const api={calculate,gradeALBI,gradeGNRI,parseNumber,hfaRange,maggicPoints,deriveEcho,NUMBERS,HISTORY};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.ClinicalCalculator=api;
})(typeof globalThis!=="undefined"?globalThis:this);
