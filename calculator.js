/* Calculation engine. No network, storage, or DOM access. */
(function (root) {
  "use strict";
  const HISTORY = {
    hf:"心不全", ht:"高血圧", dm:"糖尿病", stroke:"脳梗塞・TIA",
    embolism:"全身性塞栓症", vascular:"血管疾患"
  };
  const NUMBERS = {
    age:{label:"年齢", min:18,max:130,integer:true},
    height:{label:"身長",min:1,max:300},
    weight:{label:"体重",min:0.1,max:600},
    cr:{label:"Cr",min:0.001,max:100},
    alb:{label:"Alb",min:0.001,max:20},
    bil:{label:"T-Bil",min:0.001,max:1000}
  };
  function parseNumber(raw, spec) {
    const text=String(raw??"").normalize("NFKC").trim();
    if(text==="") return {value:null,error:""};
    if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))
      return {value:null,error:"数値を確認してください"};
    const value=Number(text);
    if(!Number.isFinite(value)||value<spec.min||value>spec.max||(spec.integer&&!Number.isInteger(value)))
      return {value:null,error:spec.integer?"成人の年齢（18～130歳、整数）を入力":spec.min+"～"+spec.max+"の範囲で入力"};
    return {value,error:""};
  }
  const ready=value=>value!==null && Number.isFinite(value);
  const historyValue=v=>v==="y"?1:v==="n"?0:null;
  const out=(value,why="",detail="")=>({value:Number.isFinite(value)?value:null,why,detail});
  function gradeALBI(value) {return value<=-2.6?1:value<=-1.39?2:3}
  function missing(names,values){return names.filter((_,i)=>!ready(values[i])).join("、")}
  function calculate(raw) {
    const values={},errors={};
    for(const [key,spec] of Object.entries(NUMBERS)){
      const p=parseNumber(raw[key],spec);values[key]=p.value;errors[key]=p.error;
    }
    const {age,height,weight,cr,alb,bil}=values;
    const sex=raw.sex==="m"||raw.sex==="f"?raw.sex:null;
    const sexOK=sex!==null;
    const history={};
    for(const key of Object.keys(HISTORY)) history[key]=historyValue(raw[key]);
    const {hf,ht,dm,stroke,embolism,vascular}=history;
    const renal=["steady","aki","dialysis","unknown"].includes(raw.renal)?raw.renal:"unknown";
    const renalBlocked=renal==="aki"||renal==="dialysis";
    const renalReason=renal==="dialysis"?"透析中のため非表示":"Cr非定常のため非表示";
    const results={};
    const bodyMissing=missing(["身長","体重"],[height,weight]);
    results.bmi=bodyMissing?out(null,bodyMissing):out(weight/(height/100)**2);
    results.bsa=bodyMissing?out(null,bodyMissing):out(Math.sqrt(height*weight/3600));
    const egfrMissing=[missing(["年齢","Cr"],[age,cr]),sexOK?"":"性別"].filter(Boolean).join("、");
    const ccrMissing=[egfrMissing,ready(weight)?"":"体重"].filter(Boolean).join("、");
    const renalDetail=renal==="unknown"?"Cr安定性未確認（参考値）":"";
    results.egfr=renalBlocked?out(null,renalReason):egfrMissing?out(null,egfrMissing):out(194*cr**-1.094*age**-0.287*(sex==="f"?0.739:1),"",renalDetail);
    results.absolute=renalBlocked?out(null,renalReason):(results.egfr.value===null||results.bsa.value===null)?out(null,[egfrMissing,bodyMissing].filter(Boolean).join("、")):out(results.egfr.value*results.bsa.value/1.73,"",renalDetail);
    results.ccr=renalBlocked?out(null,renalReason):ccrMissing?out(null,ccrMissing):out((140-age)*weight/(72*cr)*(sex==="f"?0.85:1),"",renalDetail);
    const albiMissing=missing(["Alb","T-Bil"],[alb,bil]);
    if(albiMissing)results.albi=out(null,albiMissing);
    else{
      const v=.66*Math.log10(bil*17.104)-.085*alb*10;
      results.albi=out(v,"","Grade "+gradeALBI(v));
    }
    const chadsMissing=missing(["年齢",HISTORY.hf,HISTORY.ht,HISTORY.dm,HISTORY.stroke],[age,hf,ht,dm,stroke]);
    results.chads=chadsMissing?out(null,chadsMissing):out(hf+ht+dm+2*stroke+Number(age>=75));
    // For the combined S2 item, either positive finding establishes 2 points.
    // If neither is positive, both must be confirmed absent to award 0.
    const s2=stroke===1||embolism===1?1:stroke===0&&embolism===0?0:null;
    const vascMissing=[
      missing(["年齢",HISTORY.hf,HISTORY.ht,HISTORY.dm,HISTORY.vascular],[age,hf,ht,dm,vascular]),
      sexOK?"":"性別",s2===null?"脳梗塞・TIA／全身性塞栓症":""
    ].filter(Boolean).join("、");
    results.vasc=vascMissing?out(null,vascMissing):out(hf+ht+dm+2*s2+vascular+(age>=75?2:age>=65?1:0)+Number(sex==="f"));
    return {values,errors,results,renal};
  }
  const api={calculate,gradeALBI,parseNumber,NUMBERS,HISTORY};
  if(typeof module==="object"&&module.exports) module.exports=api;
  else root.ClinicalCalculator=api;
})(typeof globalThis!=="undefined"?globalThis:this);
