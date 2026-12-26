"use strict";
(() => {
  const $=id=>document.getElementById(id);
  const form=$("clinical-form");
  const engine=window.ClinicalCalculator;
  const meta=[
    {key:"bmi",group:"body",label:"BMI",sub:"体格指数",unit:"kg/m²",digits:1,chart:"BMI"},
    {key:"bsa",group:"body",label:"BSA",sub:"Mosteller式",unit:"m²",digits:2,chart:"BSA（Mosteller）"},
    {key:"ccr",group:"renal",label:"Ccr",sub:"Cockcroft–Gault・実測体重",unit:"mL/min",digits:1,chart:"推算Ccr（C-G・実測体重）"},
    {key:"albi",group:"liver",label:"ALBI score",sub:"Alb・T-Bil",unit:"",digits:3,chart:"ALBI score"},
    {key:"gnri",group:"liver",label:"GNRI",sub:"BMI22法",unit:"",digits:1,chart:"GNRI"},
    {key:"chads",group:"af",label:"CHADS₂",sub:"0～6点",unit:"点",digits:0,chart:"CHADS₂"},
    {key:"vasc",group:"af",label:"CHA₂DS₂-VASc",sub:"従来式・0～9点",unit:"点",digits:0,chart:"CHA₂DS₂-VASc"},
    {key:"hasbled",group:"af",label:"HAS-BLED",sub:"従来式・0～9点",unit:"点",digits:0,chart:"HAS-BLED"},
    {key:"h2",group:"hf",label:"H₂FPEF",sub:"0～9点",unit:"点",digits:0,chart:"H₂FPEF"},
    {key:"hfa",group:"hf",label:"HFA-PEFF",sub:"Step 2・0～6点",unit:"点",digits:0,chart:"HFA-PEFF"},
    {key:"maggic",group:"hf",label:"MAGGIC",sub:"13項目・長期予後",unit:"点",digits:0,chart:"MAGGIC"}
  ];
  const cards={};
  function node(tag,cls,text){
    const e=document.createElement(tag);
    if(cls)e.className=cls;
    if(text!==undefined)e.textContent=text;
    return e;
  }
  for(const item of meta){
    const card=node("div","result-card");
    const label=node("div","result-label",item.label);
    const sub=node("div","result-sub",item.sub);
    const value=node("div","result-value");
    value.id="result-"+item.key;
    const unit=node("div","result-unit",item.unit);
    const detail=node("div","result-detail");
    const points=node("details","result-points");
    points.hidden=true;
    points.append(node("summary","","配点内訳"),node("ul"));
    card.append(label,sub,value,unit,detail,points);
    $(item.group+"-results").append(card);
    cards[item.key]={value,detail,points};
  }
  function read(){
    const raw={};
    for(const key of Object.keys(engine.NUMBERS))raw[key]=$(key).value;
    for(const key of ["sex","renal","rhythm",...Object.keys(engine.HISTORY)]){
      raw[key]=form.querySelector('input[name="'+key+'"]:checked')?.value??null;
    }
    raw.nyha=$("nyha").value;
    return raw;
  }
  function format(value,digits){
    const formatted=value.toFixed(digits);
    // Avoid displaying a negative zero.
    return Number(formatted)===0?(0).toFixed(digits):formatted;
  }
  function update(){
    const state=engine.calculate(read());
    for(const [key,error] of Object.entries(state.errors)){
      $(key+"-error").textContent=error;
      $(key).setAttribute("aria-invalid",error?"true":"false");
    }
    const chart=[];
    const notices=[];
    for(const item of meta){
      const result=state.results[item.key],card=cards[item.key];
      const valid=result.value!==null;
      const val=valid?format(result.value,item.digits):result.partial?"参考 "+result.partial:"算出不可";
      card.value.textContent=val;
      card.value.classList.toggle("missing",!valid&&!result.partial);
      card.value.classList.toggle("partial",!!result.partial);
      card.detail.textContent=valid?result.detail:result.partial?result.why+"（確定値なし）":(result.why.includes("非表示")||result.why.includes("対象外"))?result.why:"要確認："+result.why;
      card.points.hidden=!result.breakdown;
      const ul=card.points.querySelector("ul");
      if(result.breakdown){
        ul.replaceChildren(...Object.entries(result.breakdown).map(([name,score])=>{
          const li=node("li");li.append(node("span","",name),node("span","",String(score)+"点"));return li;
        }));
      }else ul.replaceChildren();
      if(valid){
        const suffix=item.unit?(item.unit==="点"?"点":" "+item.unit):"";
        chart.push(item.chart+"："+val+suffix+(result.detail?"（"+result.detail+"）":""));
      }
    }
    if(state.renal==="unknown"&&state.results.ccr.value!==null)
      notices.push("腎機能推算：Crの安定性が未確認です。急性腎障害等では誤差が大きくなります。");
    if(state.results.ccr.value!==null)
      notices.push("Ccrは実測体重を使用。肥満・浮腫などでは別の体重設定が必要な場合があります。");
    if(state.results.chads.value!==null||state.results.vasc.value!==null||state.results.hasbled.value!==null)
      notices.push("AF用スコアです。HAS-BLED高値のみで抗凝固の開始・中止を決定しないでください。");
    if(state.results.albi.value!==null)
      notices.push("ALBI Gradeは丸め前の値で判定します。原著は肝細胞癌患者を対象とした指標です。");
    if(state.results.h2.value!==null||state.results.hfa.value!==null||state.results.hfa.partial)
      notices.push("HFpEF評価：適応（原因不明の息切れ、LVEF ≥50%など）を確認。HFA-PEFFはStep 2のみ。参考範囲は確定スコアに含めません。");
    if(state.results.maggic.value!==null)
      notices.push("MAGGICは安定時の長期予後推定です。急性期の短期死亡率ではなく、個々の予後を確定するものではありません。");
    if(state.results.gnri.value!==null)
      notices.push("GNRI：BMI22法・実測体重で計算。浮腫や体液貯留による影響に留意してください。");
    $("result-notices").replaceChildren(...notices.map(v=>node("p","",v)));
    $("result-count").textContent=chart.length+" / "+meta.length+" 項目";
    $("chart-text").textContent=chart.length?"【Clinical scoring】\n"+chart.join("\n"):"算出済みの項目はありません。";
  }
  function clearData(){
    if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
    form.reset();
    for(const key of Object.keys(engine.NUMBERS))$(key).value="";
    for(const el of form.querySelectorAll('input[name="sex"]'))el.checked=false;
    update();
  }
  form.addEventListener("input",update);
  form.addEventListener("change",update);
  form.addEventListener("submit",event=>event.preventDefault());
  $("all-no").addEventListener("click",()=>{
    if(!window.confirm("この既往歴・合併症欄の全項目を「なし」に設定します。すべて確認済みですか？"))return;
    for(const el of $("history-fields").querySelectorAll('input[value="n"]'))el.checked=true;
    update();
  });
  $("clear").addEventListener("click",()=>{
    if(!window.confirm("入力内容と計算結果をすべて消去しますか？"))return;
    clearData();window.scrollTo({top:0,behavior:"smooth"});
  });
  $("jump").addEventListener("click",()=>{
    if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
    $("results").focus({preventScroll:true});
    $("results").scrollIntoView({behavior:"smooth",block:"start"});
  });
  // The inputs are transient. Clear on page navigation, reload and bfcache restore.
  addEventListener("pagehide",clearData);
  addEventListener("pageshow",clearData);
  clearData();
  const status=$("offline-status");
  if(!("serviceWorker" in navigator)){
    status.textContent="オフライン準備にはHTTPSで開いてください。";
    return;
  }
  const mark=()=>{
    status.textContent=navigator.serviceWorker.controller?"オフライン用ファイル準備済み":"オフライン準備中…";
  };
  navigator.serviceWorker.addEventListener("controllerchange",mark);
  navigator.serviceWorker.register("./sw.js").then(()=>{
    mark();
    return navigator.serviceWorker.ready;
  }).then(mark).catch(()=>{
    status.textContent="オフライン準備に失敗：通信環境を確認してください。";
  });
})();
