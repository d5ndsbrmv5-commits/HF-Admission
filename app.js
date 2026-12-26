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
    raw.ivcMode=$("ivcMode").value;
    return raw;
  }
  function format(value,digits){
    const formatted=value.toFixed(digits);
    // Avoid displaying a negative zero.
    return Number(formatted)===0?(0).toFixed(digits):formatted;
  }
  const echoMeta=[
    {key:"lvmi",label:"LVMI",unit:"g/m²",digits:1},
    {key:"rwt",label:"RWT",unit:"",digits:2},
    {key:"trv",label:"TRV（TRPG換算）",unit:"m/s",digits:2},
    {key:"collapse",label:"IVC虚脱率",unit:"%",digits:1},
    {key:"rap",label:"推定RAP",unit:"mmHg",digits:0},
    {key:"pasp",label:"推定PASP",unit:"mmHg",digits:1}
  ];
  function updateEcho(state){
    const e=state.echo,lines=[],notes=[];
    const mode=e.mode==="sniff"?"Sniff":e.mode==="quiet"?"安静呼吸":"";
    for(const item of echoMeta){
      const val=e[item.key];
      $("echo-"+item.key).textContent=val===null?"—":format(val,item.digits);
      if(val!==null){
        const suffix=item.key==="rap"?(e.ivcDiscordant?"（"+mode+"・補助所見要確認）":"（"+mode+"）"):"";
        lines.push(item.label+"："+format(val,item.digits)+(item.unit?" "+item.unit:"")+suffix);
      }
    }
    if(e.ivcInvalid)notes.push("IVC最小径が最大径を超えています。");
    if(state.values.ivcMax!==null&&state.values.ivcMin!==null&&!mode)
      notes.push(e.mode==="ventilation"?"陽圧換気・評価不能：RAP/PASPは算出しません。":"RAP/PASP算出には呼吸条件を選択してください。");
    if(e.ivcDiscordant)notes.push("RAP 8 mmHgは簡易推定です。肝静脈血流などで補正を検討してください。");
    if(e.rap!==null&&state.values.ivcMax>25&&e.collapse<20)
      notes.push("IVC著明拡大・虚脱不良：補助所見によってはRAP 20 mmHgを検討する場合があります。");
    if(e.pasp!==null)notes.push("PASPはRVOT・肺動脈弁狭窄等がない場合の推定値です。高度TR・不良波形では注意。");
    if(e.lvmi!==null)notes.push("LVMIは線形法。著しい左室形態異常・非対称性肥大では精度が低下します。");
    $("echo-note").textContent=notes.join(" ")||(lines.length?"入力値をもとに自動算出。":"測定値を入力すると自動算出されます。");
    const measurements=[
      ["LVEF","ef","%"],["LAD","lad","mm"],["LVDd","lvdd","mm"],["LVDs","lvds","mm"],
      ["IVSd","ivsd","mm"],["PWd","pwd","mm"],["平均E/e′","ee",""],["中隔側e′","es","cm/s"],
      ["側壁側e′","el","cm/s"],["GLS","gls","%"],["LAVI","lavi","mL/m²"],
      ["TRPG","trpg","mmHg"],["IVC最大径","ivcMax","mm"],["IVC最小径","ivcMin","mm"]
    ].filter(([,k])=>state.values[k]!==null&&!state.errors[k]&&!(e.ivcInvalid&&k==="ivcMax"))
      .map(([label,k,unit])=>label+"："+state.values[k]+(unit?" "+unit:""));
    if(mode&&e.collapse!==null)measurements.push("IVC呼吸条件："+mode);
    return [...measurements,...lines];
  }
  function update(){
    const state=engine.calculate(read());
    for(const [key,error] of Object.entries(state.errors)){
      $(key+"-error").textContent=error;
      $(key).setAttribute("aria-invalid",error?"true":"false");
    }
    const chart=[];
    const notices=[];
    const echoLines=updateEcho(state);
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
    const sections=[];
    if(chart.length)sections.push("【Clinical scoring】\n"+chart.join("\n"));
    if(echoLines.length)sections.push("【心エコー所見・自動算出（参考）】\n"+echoLines.join("\n"));
    $("chart-text").textContent=sections.length?sections.join("\n\n"):"算出済みの項目はありません。";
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
