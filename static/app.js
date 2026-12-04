const $=id=>document.getElementById(id);
const numericControl=(id,fallback)=>{const control=$(id);return control?(Number(control.value)||fallback):fallback;};
let analyzed=false, generatedTotal=0, meaningfulTotal=0, lastSuccessfulMeaningfulQuery=null;
let recognizedWordResults=[], recognizedWordPage=0;
const RECOGNIZED_WORD_PAGE_SIZE=500;
function recognitionCountText(value){
  if(typeof value==="bigint")return value.toLocaleString();
  const count=Number(value);
  return Number.isFinite(count)?count.toLocaleString():"many";
}
const formats=[["docx","Word (.docx)"],["pdf","PDF"],["xlsx","Excel (.xlsx)"],["csv","CSV"],["txt","Text (.txt)"],["accdb","Access Database (.accdb)"]];
document.querySelectorAll(".format").forEach(select=>formats.forEach(([value,label])=>{
  const option=document.createElement("option"); option.value=value; option.textContent=label; select.appendChild(option);
}));
$("localScanFormat").value="txt";

function payload(){return {alphabet:$("alphabet").value,min_length:Number($("min").value),max_length:Number($("max").value)}}
async function post(url,data){
  const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  return readJsonResponse(response);
}
function clearLocalScanOutput(message=""){
  $("localScanResults").replaceChildren();
  $("localScanInfo").textContent=message;
  $("localScanPrevious").disabled=true;
  $("localScanNext").disabled=true;
  $("localScanDownload").disabled=true;
}
async function requestJson(url,options){
  const response=await fetch(url,options);
  return readJsonResponse(response);
}
async function readJsonResponse(response){
  const contentType=response.headers.get("content-type")||"";
  if(!contentType.toLowerCase().includes("json")){
    throw Error(`The server returned a non-JSON page (HTTP ${response.status}). It may be waking up or temporarily unavailable; please try again.`);
  }
  let result;
  try{result=await response.json();}
  catch{throw Error(`The server returned invalid JSON (HTTP ${response.status}). Please try again.`);}
  if(!response.ok)throw Error(result.error||`Request failed (HTTP ${response.status}).`);
  return result;
}
async function refreshAiStatus(){
  try{
    const result=await requestJson("/api/ai/status");
    $("aiStatus").textContent=result.configured
      ? `Gemini key detected (${result.model}). The key stays on the server.`
      : "Gemini is not connected. Add GEMINI_API_KEY to this server's environment to use AI word recognition and sense search.";
  }catch(error){$("aiStatus").textContent=`Gemini status unavailable: ${error.message}`;}
}
function markConfigurationChanged(){
  analyzed=false;
  recognizedWordResults=[];recognizedWordPage=0;
  clearLocalScanOutput("Settings changed. Recalculate combinations before scanning.");
  $("recognizeGenerated").disabled=true;
  $("copyRecognized").disabled=true;
  $("downloadRecognized").disabled=true;
  $("recognizedResults").hidden=true;
  $("recognitionPager").hidden=true;
  $("recognitionStatus").textContent="";
  $("status").textContent="Settings changed. Recalculate before viewing or exporting.";
}
["alphabet","min","max"].forEach(id=>$(id).addEventListener("input",markConfigurationChanged));

async function runAnalysis(){
  const result=await post("/api/analyze",payload()); analyzed=true; generatedTotal=result.total;
  try{localStorage.setItem("amareLastAlphabet",$("alphabet").value);localStorage.setItem("amareLastMin",String($("min").value));localStorage.setItem("amareLastMax",String($("max").value));}catch{}
  $("status").textContent=`${result.unique_count} unique symbols (${result.duplicates_removed} duplicate inputs removed)`;
  $("counts").textContent=result.counts.map(item=>`${item.length} symbols: ${item.count.toLocaleString()} results`).join("\n")+
    `\nTOTAL: ${result.total.toLocaleString()} combinations, lengths ${result.min_length}–${result.max_length}.`;
  $("dictcount").textContent=result.dictionary_loaded?result.dictionary_words.toLocaleString():"—";
  $("sourcecount").textContent=result.dictionary_loaded?result.dictionary_source_files.toLocaleString():"—";
  $("mcount").textContent=result.meaningful_count==null?"—":result.meaningful_count.toLocaleString();
  $("verifiedcount").textContent=result.verified_words==null?"—":result.verified_words.toLocaleString();
  $("corpuscount").textContent=result.corpus_words==null?"—":result.corpus_words.toLocaleString();
  $("mdupes").textContent=result.dictionary_duplicates_removed==null?"—":result.dictionary_duplicates_removed.toLocaleString();
  populateLengthFilters(result.min_length,result.max_length);
  populateLetterFilters();
  updateRecognitionAvailability();
  $("gstart").value=1; $("mstart").value=1;
  return result;
}
function recognitionUniverseTotal(){
  const symbols=[...new Set($("alphabet").value.split(/[\s,;|]+/).map(value=>value.trim().normalize("NFC")).filter(Boolean))];
  if(!symbols.length)return 0n;
  const selectedLength=Number($("glength").value)||0;
  const min=selectedLength||Number($("min").value),max=selectedLength||Math.min(Number($("max").value),symbols.length);
  if(!Number.isInteger(min)||!Number.isInteger(max)||min<1||max<min)return 0n;
  const permutations=(n,k)=>{
    if(k<0||k>n)return 0n;
    let count=1n;
    for(let index=0;index<k;index++)count*=BigInt(n-index);
    return count;
  };
  let total=0n;
  for(let length=min;length<=max;length++)total+=permutations(symbols.length,length);
  return total;
}
function updateRecognitionAvailability(){
  const total=recognitionUniverseTotal();
  $("recognizeGenerated").disabled=!analyzed||total<=0n;
  if(analyzed&&total===0n)$("recognitionStatus").textContent="No generated combinations match the selected lengths.";
}
function populateLengthFilters(min,max){
  for(const id of ["glength","mlength"]){
    const select=$(id), previous=select.value;
    select.replaceChildren(new Option(id==="glength"?"All selected lengths":"All selected lengths",""));
    for(let length=min;length<=max;length++)select.add(new Option(`${length} symbols`,String(length)));
    if([...select.options].some(option=>option.value===previous))select.value=previous;
  }
}
function populateLetterFilters(){
  const symbols=[...new Set($("alphabet").value.split(/[\s,;|]+/).map(value=>value.trim().normalize("NFC")).filter(Boolean))];
  for(const [id,label] of [["mfirst","Any starting symbol"],["mlast","Any ending symbol"],["localScanFirst","Any first symbol"],["localScanLast","Any last symbol"]]){
    const select=$(id),previous=select.value;
    select.replaceChildren(new Option(label,""));
    symbols.forEach(symbol=>select.add(new Option(symbol,symbol)));
    if([...select.options].some(option=>option.value===previous))select.value=previous;
  }
}
$("analyze").onclick=async()=>{
  try{await runAnalysis();$("ginfo").textContent="Ready to show generated results.";$("mstatus").textContent="";}
  catch(error){analyzed=false;$("status").textContent=error.message;}
};

function showGeneratedTable(records,containerId="generated"){
  const grid=document.createElement("div");
  grid.className="combination-grid";
  grid.setAttribute("role","list");
  grid.style.setProperty("--combination-columns",String(numericControl("gcolumns",10)));
  records.forEach((item,index)=>{
    const tile=document.createElement("div");
    tile.className="combination-tile";
    tile.setAttribute("role","listitem");
    tile.textContent=item.combination;
    grid.appendChild(tile);
  });
  $(containerId).replaceChildren(grid);
}
async function loadGenerated(){
  $("copyRecognized").disabled=true;
  $("downloadRecognized").disabled=true;
  recognizedWordResults=[];recognizedWordPage=0;
  $("recognizedResults").hidden=true;
  $("recognitionPager").hidden=true;
  $("recognitionStatus").textContent="";
  try{
    if(!analyzed)await runAnalysis();
    const start=Math.max(0,Number($("gstart").value)-1),limit=Number($("glimit").value);
    const query=$("gsearch").value.trim();
    const result=await post("/api/generated",{...payload(),start,limit,generated_length:$("glength").value,search_exact:query});
    generatedTotal=result.total;showGeneratedTable(result.result_rows);
    updateRecognitionAvailability();
    $("ginfo").textContent=query?(result.total?`Exact combination found at result ${result.result_rows[0].ordinal.toLocaleString()}.`:"No exact combination matches the supplied symbols and selected lengths."):`Showing ${(result.start+1).toLocaleString()}–${result.end.toLocaleString()} of ${result.total.toLocaleString()} generated combinations.`;
    $("gprev").disabled=start===0;$("gnext").disabled=!result.has_more;
  }catch(error){$("ginfo").textContent=error.message;}
}
$("generate").onclick=loadGenerated;
$("glength").onchange=()=>{$("gstart").value=1;$("localScanStart").value=1;clearLocalScanOutput("Length changed. Run a new local scan.");updateRecognitionAvailability();loadGenerated();};
$("localScanFirst").onchange=()=>{$("localScanStart").value=1;clearLocalScanOutput("Start filter changed. Run a new local scan.");};
$("localScanLast").onchange=()=>{$("localScanStart").value=1;clearLocalScanOutput("End filter changed. Run a new local scan.");};
$("glimit").onchange=()=>{$("gstart").value=1;loadGenerated();};
$("gcolumns").onchange=()=>{
  for(const id of ["generated","meaningful"]){
    const grid=$(id).querySelector(".combination-grid");
    if(grid)grid.style.setProperty("--combination-columns",String(numericControl("gcolumns",10)));
  }
};
$("gsearchButton").onclick=()=>{$("gstart").value=1;loadGenerated();};
$("gsearch").addEventListener("keydown",event=>{if(event.key==="Enter"){$("gstart").value=1;loadGenerated();}});
$("gprev").onclick=()=>{$("gstart").value=Math.max(1,Number($("gstart").value)-Number($("glimit").value));loadGenerated();};
$("gnext").onclick=()=>{$("gstart").value=Number($("gstart").value)+Number($("glimit").value);loadGenerated();};

let localScanLoading=false;
async function loadLocalScan(){
  if(localScanLoading)return;
  localScanLoading=true;
  const controls=["alphabet","min","max","analyze","glength","localScanFirst","localScanLast","localScanStart","localScanLimit","localScanButton"].map(id=>$(id));
  const previousStates=controls.map(control=>control.disabled);
  controls.forEach(control=>control.disabled=true);
  $("localScanInfo").textContent="Scanning combinations locally…";
  $("localScanDownload").disabled=true;
  try{
    if(!analyzed)await runAnalysis();
    const start=Math.max(0,Number($("localScanStart").value)-1),limit=Number($("localScanLimit").value);
    const result=await post("/api/generated-filtered",{
      ...payload(),generated_length:$("glength").value,
      first_symbol:$("localScanFirst").value,last_symbol:$("localScanLast").value,start,limit
    });
    showGeneratedTable(result.result_rows,"localScanResults");
    if(result.total){
      $("localScanStart").value=start+1;
      $("localScanInfo").textContent=`Showing ${(result.start+1).toLocaleString()}–${result.end.toLocaleString()} of ${recognitionCountText(result.total)} matching combinations. Scanned locally; Gemini was not used.`;
      $("localScanPrevious").disabled=start===0;
      $("localScanNext").disabled=!result.has_more;
      $("localScanDownload").disabled=false;
    }else{
      $("localScanInfo").textContent="No combinations match these length and start/end filters. Gemini was not used.";
      $("localScanPrevious").disabled=true;$("localScanNext").disabled=true;
    }
  }catch(error){clearLocalScanOutput(error.message);}
  finally{controls.forEach((control,index)=>control.disabled=previousStates[index]);localScanLoading=false;}
}
$("localScanButton").onclick=loadLocalScan;
$("localScanStart").onchange=loadLocalScan;
$("localScanPrevious").onclick=()=>{$("localScanStart").value=Math.max(1,Number($("localScanStart").value)-Number($("localScanLimit").value));loadLocalScan();};
$("localScanNext").onclick=()=>{$("localScanStart").value=Number($("localScanStart").value)+Number($("localScanLimit").value);loadLocalScan();};
$("localScanLimit").onchange=()=>{$("localScanStart").value=1;clearLocalScanOutput("Page size changed. Run a new local scan.");};

function renderRecognitionGrid(container,words){
  const grid=$(container);grid.replaceChildren();
  words.forEach(word=>{
    const tile=document.createElement("div");tile.className="combination-tile";tile.textContent=word;
    grid.appendChild(tile);
  });
  grid.style.setProperty("--combination-columns",String(numericControl("gcolumns",10)));
}
function renderRecognizedWordPage(){
  const start=recognizedWordPage*RECOGNIZED_WORD_PAGE_SIZE;
  renderRecognitionGrid("recognizedWords",recognizedWordResults.slice(start,start+RECOGNIZED_WORD_PAGE_SIZE));
  const end=Math.min(start+RECOGNIZED_WORD_PAGE_SIZE,recognizedWordResults.length);
  $("recognizedPageInfo").textContent=recognizedWordResults.length
    ?`Showing ${(start+1).toLocaleString()}–${end.toLocaleString()} of ${recognizedWordResults.length.toLocaleString()} meaningful words.`:"";
  $("recognitionPager").hidden=recognizedWordResults.length<=RECOGNIZED_WORD_PAGE_SIZE;
  $("recognizedPrevious").disabled=recognizedWordPage===0;
  $("recognizedNext").disabled=end>=recognizedWordResults.length;
}
function clearRecognitionOutput(){
  recognizedWordResults=[];recognizedWordPage=0;
  $("recognizedWords").replaceChildren();
  $("recognizedPageInfo").textContent="";
  $("recognitionPager").hidden=true;
  $("recognizedResults").hidden=true;
  $("copyRecognized").disabled=true;
  $("downloadRecognized").disabled=true;
}
async function recognizeAllGenerated(){
  const total=recognitionUniverseTotal();
  if(!total){$("recognitionStatus").textContent="Calculate combinations first, then select a word length if needed.";return;}
  const button=$("recognizeGenerated");button.disabled=true;$("copyRecognized").disabled=true;$("downloadRecognized").disabled=true;
  clearRecognitionOutput();
  const lockedControls=["alphabet","min","max","glength","recognitionSource","analyze"].map(id=>$(id));
  const previousStates=lockedControls.map(control=>control.disabled);
  lockedControls.forEach(control=>control.disabled=true);
  $("recognitionStatus").textContent=`Starting recognition across ${recognitionCountText(total)} combinations…`;
  try{
    const started=await post("/api/creative/write",{
      ...payload(),generated_length:$("glength").value,content_type:"recognize",language:"amharic",scope:"all",
      recognition_source:$("recognitionSource").value,
      prompt:"Recognize meaningful Amharic words from all generated combinations.",history:[]
    });
    if(!started.job_id)throw Error("The meaningful-word recognition job could not be started.");
    const jobUrl="/api/creative/search-jobs/"+encodeURIComponent(started.job_id);
    let job,pausedMessage="";
    while(true){
      await new Promise(resolve=>setTimeout(resolve,1200));
      job=await requestJson(jobUrl);
      if(job.status==="complete")break;
      if(job.status==="paused"){pausedMessage=job.error||"Gemini paused this scan. Click again later to resume.";break;}
      if(job.status==="failed")throw Error(job.error||"Meaningful-word recognition failed.");
      const progress=job.total?` (${recognitionCountText(job.done||0)} of ${recognitionCountText(job.total)})`:"";
      $("recognitionStatus").textContent=(job.stage||"Checking all generated combinations")+progress+"…";
    }
    const result=job.result||{};
    recognizedWordResults=(result.entries||[]).map(entry=>entry.word).filter(Boolean);
    recognizedWordPage=0;renderRecognizedWordPage();
    $("recognizedResults").hidden=false;
    $("copyRecognized").disabled=recognizedWordResults.length===0;
    $("downloadRecognized").disabled=recognizedWordResults.length===0;
    const scanned=Number(result.scanned_count)||0,totalScanned=Number(result.candidate_count)||total;
    const sourceSummary=`Dictionary: ${recognitionCountText(result.dictionary_count||0)}; previously saved: ${recognitionCountText(result.saved_count||0)}; Gemini: ${recognitionCountText(result.ai_count||0)}.`;
    const savedSummary=` Saved ${recognitionCountText(result.newly_saved||0)} new AI words for future scans.`;
    const recognitionMode=$("recognitionSource").selectedOptions[0].textContent;
    $("recognitionStatus").textContent=pausedMessage
      ?`${recognitionMode}: scan paused after ${recognitionCountText(scanned)} of ${recognitionCountText(totalScanned)} combinations. Found ${recognizedWordResults.length.toLocaleString()} meaningful Amharic words so far. ${sourceSummary}${savedSummary} ${pausedMessage}`
      :`${recognitionMode}: checked ${recognitionCountText(totalScanned)} combinations and found ${recognizedWordResults.length.toLocaleString()} meaningful Amharic words. ${sourceSummary}${savedSummary}`;
  }catch(error){$("recognitionStatus").textContent=error.message;}
  finally{lockedControls.forEach((control,index)=>control.disabled=previousStates[index]);button.disabled=!analyzed||recognitionUniverseTotal()<=0n;}
}
$("recognizedPrevious").onclick=()=>{recognizedWordPage=Math.max(0,recognizedWordPage-1);renderRecognizedWordPage();};
$("recognizedNext").onclick=()=>{recognizedWordPage+=1;renderRecognizedWordPage();};
$("recognizeGenerated").onclick=recognizeAllGenerated;
$("copyRecognized").onclick=async()=>{
  const words=recognizedWordResults;
  if(!words.length){$("recognitionStatus").textContent="There are no recognized words to copy.";return;}
  await copyText(words.join("\n"));$("recognitionStatus").textContent="Copied "+words.length.toLocaleString()+" Amharic words.";
};
$("downloadRecognized").onclick=async()=>{
  const words=recognizedWordResults;
  if(!words.length){$("recognitionStatus").textContent="There are no recognized words to download.";return;}
  const button=$("downloadRecognized");button.disabled=true;
  try{
    const response=await fetch("/api/export-recognized",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({words,format:$("recognitionFormat").value})
    });
    if(!response.ok){
      const contentType=response.headers.get("content-type")||"";
      if(contentType.toLowerCase().includes("json")){
        const error=await response.json();throw Error(error.error||"Recognized-word export failed.");
      }
      throw Error("Recognized-word export failed (HTTP "+response.status+").");
    }
    const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url;link.download="amharic_words."+$("recognitionFormat").value;link.hidden=true;
    document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    $("recognitionStatus").textContent="Downloaded "+words.length.toLocaleString()+" Amharic words.";
  }catch(error){$("recognitionStatus").textContent=error.message;}
  finally{button.disabled=words.length===0;}
};

function meaningfulFilterPayload(){return {search:$("msearch").value,word_length:$("mlength").value,first_symbol:$("mfirst").value,last_symbol:$("mlast").value,sense:$("msense").value,source:$("msource").value,word_kind:$("mkind").value};}
function meaningfulQueryKey(){return JSON.stringify({...payload(),...meaningfulFilterPayload()});}
const selectedCreativeWordSet=new Set();
function showMeaningfulGrid(records){
  const grid=document.createElement("div");
  grid.className="combination-grid";
  grid.setAttribute("role","list");
  grid.style.setProperty("--combination-columns",String(numericControl("gcolumns",10)));
  records.forEach(item=>{
    const listItem=document.createElement("div");
    listItem.className="meaningful-grid-item";
    listItem.setAttribute("role","listitem");
    const tile=document.createElement("button");
    tile.type="button";
    tile.className="combination-tile meaningful-tile";
    const alreadySelected=selectedCreativeWordSet.has(item.word);
    tile.setAttribute("aria-pressed",String(alreadySelected));
    tile.classList.toggle("selected",alreadySelected);
    tile.textContent=item.word;
    tile.title=item.verification+": "+item.source_names.join(", ");
    tile.addEventListener("click",()=>{
      const selected=tile.getAttribute("aria-pressed")==="true";
      if(selected)selectedCreativeWordSet.delete(item.word);else selectedCreativeWordSet.add(item.word);
      tile.setAttribute("aria-pressed",String(!selected));
      tile.classList.toggle("selected",!selected);
    });
    listItem.appendChild(tile);
    grid.appendChild(listItem);
  });
  $("meaningful").replaceChildren(grid);
}
async function fetchMeaningfulResults(data){
  const started=await post("/api/meaningful-search-jobs",data);
  const jobUrl="/api/meaningful-search-jobs/"+encodeURIComponent(started.job_id);
  while(true){
    await new Promise(resolve=>setTimeout(resolve,1500));
    const job=await requestJson(jobUrl);
    if(job.status==="complete")return job.result;
    if(job.status==="failed")throw Error(job.error||"Gemini word search failed.");
    $("mstatus").textContent=job.total
      ? data.sense
        ? "Gemini has classified "+job.done.toLocaleString()+" of "+job.total.toLocaleString()+" candidate words…"
        : "Filtering "+job.done.toLocaleString()+" of "+job.total.toLocaleString()+" dictionary words…"
      : `${job.stage|| (data.sense?"Preparing matching words for Gemini":"Loading dictionary words and applying filters")}…`;
  }
}
let meaningfulLoading=false;
async function loadMeaningful(){
  if(meaningfulLoading)return;
  meaningfulLoading=true;
  const controls=[...document.querySelectorAll(".filter-fields input,.filter-fields select"),$("filter"),$("mstart"),$("mlimit"),$("mprev"),$("mnext")];
  const disabledState=controls.map(control=>control.disabled);
  controls.forEach(control=>control.disabled=true);
  try{
    if(!analyzed)await runAnalysis();
    $("mstatus").textContent=$("msense").value
      ? "Gemini is classifying matching words by sense. First-time searches may take longer…"
      : "Loading vocabulary sources and checking matching forms…";
    const start=Math.max(0,Number($("mstart").value)-1),limit=Number($("mlimit").value);
    const result=await fetchMeaningfulResults({...payload(),...meaningfulFilterPayload(),start,limit});
    meaningfulTotal=result.total;showMeaningfulGrid(result.records);
    lastSuccessfulMeaningfulQuery=meaningfulQueryKey();
    $("mcount").textContent=result.total.toLocaleString();
    $("verifiedcount").textContent=result.verified_count.toLocaleString();
    $("corpuscount").textContent=result.corpus_count.toLocaleString();
    $("mstatus").textContent=`${result.total.toLocaleString()} matching forms found.`;
    $("minfo").textContent=result.total?`Showing ${(result.start+1).toLocaleString()}–${result.end.toLocaleString()} of ${result.total.toLocaleString()} matching words.`:"No dictionary forms match these symbols and filters.";
    $("mprev").disabled=start===0;$("mnext").disabled=!result.has_more;
    await refreshSources();
  }catch(error){
    meaningfulTotal=0;
    lastSuccessfulMeaningfulQuery=null;
    $("mstatus").textContent=error.message;
    $("minfo").textContent=error.message.includes("per-search limit")
      ?"No page loaded. Narrow the filters below 250,000 candidates, then search again."
      :"The previous page was cleared because this search did not complete.";
    $("meaningful").replaceChildren();
    $("mcount").textContent="—";$("verifiedcount").textContent="—";$("corpuscount").textContent="—";
    $("mstart").value=1;$("mprev").disabled=true;$("mnext").disabled=true;
  }finally{
    meaningfulLoading=false;
    controls.forEach((control,index)=>{
      if(control.id!=="mprev"&&control.id!=="mnext")control.disabled=disabledState[index];
    });
  }
}
$("filter").onclick=()=>{$("mstart").value=1;loadMeaningful();};
$("msearch").addEventListener("keydown",event=>{if(event.key==="Enter"){$("mstart").value=1;loadMeaningful();}});
$("mlength").onchange=()=>{$("mstart").value=1;loadMeaningful();};
$("msource").onchange=()=>{$("mstart").value=1;loadMeaningful();};
$("mkind").onchange=()=>{$("mstart").value=1;loadMeaningful();};
$("mfirst").onchange=()=>{$("mstart").value=1;loadMeaningful();};
$("mlast").onchange=()=>{$("mstart").value=1;loadMeaningful();};
function updateSenseSearchButton(){
  $("filter").textContent=$("msense").value?"Search this sense with Gemini":"Find matching words";
}
$("msense").onchange=()=>{
  $("mstart").value=1;updateSenseSearchButton();
  $("mstatus").textContent=$("msense").value?"Sense selected. Click Search this sense with Gemini to classify the matching words.":"";
};
$("mlimit").onchange=()=>{$("mstart").value=1;loadMeaningful();};
$("mprev").onclick=()=>{$("mstart").value=Math.max(1,Number($("mstart").value)-Number($("mlimit").value));loadMeaningful();};
$("mnext").onclick=()=>{$("mstart").value=Number($("mstart").value)+Number($("mlimit").value);loadMeaningful();};

const CREATIVE_HISTORY_KEY="amareCreativeHistoryAiOnlyV2";
let creativeMessages=[];
try{
  const saved=JSON.parse(localStorage.getItem(CREATIVE_HISTORY_KEY)||"[]");
  if(Array.isArray(saved))creativeMessages=saved.filter(item=>item&&["user","assistant"].includes(item.role)&&typeof item.text==="string").slice(-30);
}catch{}
function saveCreativeMessages(){
  try{localStorage.setItem(CREATIVE_HISTORY_KEY,JSON.stringify(creativeMessages.slice(-30)));}catch{}
}
function renderCreativeMessages(){
  const transcript=$("creativeTranscript"),fragment=document.createDocumentFragment();
  if(!transcript)return;
  creativeMessages.forEach(message=>{
    const card=document.createElement("article");card.className="creative-message "+message.role;
    const role=document.createElement("strong");
    role.textContent=message.role!=="assistant"?"You":message.mode==="ai-word-list"?"AI word list":"AI writer";
    const text=document.createElement("p");text.textContent=message.role==="assistant"&&message.mode==="ai-word-list"?"Amharic words generated by AI:":message.text;
    card.append(role,text);
    if(message.role==="assistant"&&Array.isArray(message.detected_senses)&&message.detected_senses.length){
      const topics=document.createElement("p");topics.className="creative-topics";
      topics.textContent="Topic found in your prompt: "+message.detected_senses.join(" · ");
      card.appendChild(topics);
    }
    if(message.role==="assistant"&&Array.isArray(message.entries)&&message.entries.length){
      if(message.mode==="ai-word-list"){
        const grid=document.createElement("div");grid.className="combination-grid word-list-grid";grid.setAttribute("role","list");
        message.entries.forEach(entry=>{
          const tile=document.createElement("div");tile.className="combination-tile word-list-tile";tile.setAttribute("role","listitem");
          const word=document.createElement("strong");word.textContent=entry.word;tile.appendChild(word);
          grid.appendChild(tile);
        });
        card.appendChild(grid);
      }else{
        const title=document.createElement("strong");
        title.textContent="Words";
        const list=document.createElement("ul");
        message.entries.forEach(entry=>{
          const item=document.createElement("li");
          item.textContent=entry.word;list.appendChild(item);
        });
        card.append(title,list);
      }
    }
    fragment.appendChild(card);
  });
  transcript.replaceChildren(fragment);transcript.scrollTop=transcript.scrollHeight;
}
async function completeCreativeJob(data){
  let result=await post("/api/creative/write",data);
  if(result.job_id){
    const jobUrl="/api/creative/search-jobs/"+encodeURIComponent(result.job_id);
    while(true){
      await new Promise(resolve=>setTimeout(resolve,1500));
      const job=await requestJson(jobUrl);
      if(job.status==="complete"){result=job.result;break;}
      if(job.status==="failed")throw Error(job.error||"The AI request failed.");
      const progress=job.total?` (${Number(job.done||0).toLocaleString()} of ${Number(job.total).toLocaleString()} words)`:"";
      $("creativeStatus").textContent=(job.stage||"Waiting for Gemini")+progress+"…";
    }
  }
  return result;
}
$("creativeClear").onclick=()=>{
  creativeMessages=[];saveCreativeMessages();renderCreativeMessages();
  $("creativeStatus").textContent="This browser’s chat history was cleared.";
};
function updateCreativeWordMode(){
  const type=$("creativeType").value;
  $("creativeWordFilters").hidden=type!=="words";
  const labels={poem:"Write my poem",words:"Generate Amharic words",song:"Write my song",story:"Write my story","love-letter":"Write my love letter",speech:"Write my speech",quote:"Write my quote",motivation:"Write my message",chat:"Send chat message",report:"Create report"};
  $("creativeSend").textContent=labels[type]||"Create writing";
  $("creativeSelection").textContent=type==="words"
    ?"Gemini generates Amharic words from your topic or sense. It returns words only, without definitions, and does not search a dictionary."
    :"Gemini writes directly from your prompt using its language knowledge; it does not search a dictionary.";
}
for(const option of [...$("msense").options].slice(1))$("creativeSense").add(new Option(option.textContent,option.value));
for(let length=1;length<=40;length++)$("creativeWordLength").add(new Option(`${length} Ethiopic characters`,String(length)));
function isAiWordListRequest(prompt){
  const text=prompt.normalize("NFC");
  return /\b(?:find|show|list|search|look\s+up|give(?:\s+me)?)\b.{0,60}\b(?:words?|vocabulary|terms?)\b|\b(?:words?|vocabulary|terms?)\b.{0,50}\b(?:about|for|related\s+to|on)\b/i.test(text)
    ||/(?:ቃላት|ቃል).{0,50}(?:ፈልግ|አሳየኝ|ዘርዝር|አግኝ)|(?:ፈልግ|አሳየኝ|ዘርዝር|አግኝ).{0,50}(?:ቃላት|ቃል)/u.test(text);
}
$("creativeType").onchange=updateCreativeWordMode;
updateCreativeWordMode();
$("creativeSend").onclick=async()=>{
  const prompt=$("creativePrompt").value.trim(),button=$("creativeSend"),wordList=$("creativeType").value==="words";
  const senseFilter=wordList?$("creativeSense").value:"";
  const requestPrompt=prompt||(wordList?senseFilter:"");
  const chatWordList=$("creativeType").value==="chat"&&isAiWordListRequest(prompt);
  const requestContentType=wordList||chatWordList?"words":$("creativeType").value;
  if(!requestPrompt){$("creativeStatus").textContent=wordList?"Enter a topic or choose an emotion / sense first.":"Enter a writing request first.";return;}
  const userText=prompt||(wordList?`Words for ${senseFilter}`:requestPrompt);
  creativeMessages.push({role:"user",text:userText});saveCreativeMessages();renderCreativeMessages();
  button.disabled=true;
  $("creativeStatus").textContent=wordList||chatWordList?"Generating Amharic words with Gemini…":"Writing with Gemini…";
  try{
    const history=creativeMessages.slice(0,-1).slice(-8);
    const requestData={
      prompt:requestPrompt,scope:"ai",
      language:$("creativeLanguage").value,content_type:requestContentType,history
    };
    if(wordList)Object.assign(requestData,{sense_filter:senseFilter,word_length:$("creativeWordLength").value,limit:Number($("creativeWordLimit").value)});
    const result=await completeCreativeJob(requestData);
    const usedCount=Number.isFinite(result.words_used)?result.words_used:(result.entries||[]).length;
    const assistantMessage={id:"ai-response-"+Date.now()+"-"+Math.random().toString(36).slice(2),role:"assistant",text:result.text,entries:result.entries||[],words_used:usedCount,detected_senses:result.detected_senses||[],mode:result.mode||"ai-writing"};
    creativeMessages.push(assistantMessage);
    saveCreativeMessages();renderCreativeMessages();$("creativePrompt").value="";
    if(result.mode==="ai-word-list"){
      $("creativeStatus").textContent=`Gemini generated ${usedCount.toLocaleString()} Amharic words. No definitions or dictionary results were used.`;
    }else{
      $("creativeStatus").textContent="Gemini completed your request using its language knowledge.";
    }
  }catch(error){$("creativeStatus").textContent=error.message;}
  finally{button.disabled=false;}
};
renderCreativeMessages();
$("creativePrompt").addEventListener("keydown",event=>{
  if(event.key==="Enter"&&(event.ctrlKey||event.metaKey)){event.preventDefault();$("creativeSend").click();}
});

async function copyText(value){
  try{await navigator.clipboard.writeText(value);}
  catch{const input=document.createElement("textarea");input.value=value;document.body.appendChild(input);input.select();document.execCommand("copy");input.remove();}
}
function copyRows(container,selectedOnly){
  const tiles=[...$(container).querySelectorAll(".meaningful-tile")];
  const chosen=selectedOnly?tiles.filter(tile=>tile.getAttribute("aria-pressed")==="true"):tiles;
  if(!chosen.length){alert(selectedOnly?"Select at least one word first.":"There are no words on this page.");return;}
  copyText(chosen.map(tile=>tile.textContent).join("\n"));
}
$("copyMeaningfulPage").onclick=()=>copyRows("meaningful",false);
$("copyMeaningfulSelected").onclick=()=>copyRows("meaningful",true);

async function startExportJob(kind,format,extra,button,status,progress){
  if(!analyzed){alert("Please calculate combinations first.");return;}
  button.disabled=true;progress.hidden=false;progress.value=0;status.textContent="Starting export…";
  try{
    const created=await post("/api/export-jobs",{...payload(),kind,format,...extra});
    let job=created.job;
    while(job.status==="queued"||job.status==="running"){
      progress.value=job.percent||0;
      status.textContent=job.total?`${job.stage}: ${recognitionCountText(job.done)} of ${recognitionCountText(job.total)} (${job.percent}%).`:`${job.stage}…`;
      await new Promise(resolve=>setTimeout(resolve,1000));
      job=(await requestJson(`/api/export-jobs/${job.id}`)).job;
    }
    if(job.status!=="complete")throw Error(job.error||"Export failed.");
    progress.value=100;status.textContent=`Export ready: ${recognitionCountText(job.total)} records. Download starting.`;
    const link=document.createElement("a");link.href=`/api/export-jobs/${job.id}/download`;link.hidden=true;
    document.body.appendChild(link);link.click();link.remove();
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
}
function updateGeneratedDownloadButton(){
  $("gdownload").textContent=$("gexportScope").value==="page"?"Download this page":"Download all matching results";
}
$("gexportScope").onchange=updateGeneratedDownloadButton;
$("gdownload").onclick=()=>startExportJob("generated",$("gformat").value,{
  generated_length:$("glength").value,
  page_only:$("gexportScope").value==="page",
  start:Math.max(0,Number($("gstart").value)-1),
  limit:Number($("glimit").value),
  columns:numericControl("gdownloadColumns",42),
  search_exact:$("gsearch").value.trim()
},$("gdownload"),$("gexportStatus"),$("gprogress"));
$("localScanDownload").onclick=()=>startExportJob("generated",$("localScanFormat").value,{
  generated_length:$("glength").value,local_scan:true,page_only:false,start:0,limit:500,columns:1,
  first_symbol:$("localScanFirst").value,last_symbol:$("localScanLast").value
},$("localScanDownload"),$("localScanExportStatus"),$("localScanProgress"));
$("mdownload").onclick=()=>startExportJob("meaningful",$("mformat").value,meaningfulFilterPayload(),$("mdownload"),$("mexportStatus"),$("mprogress"));

async function refreshSources(){
  try{
    const result=await requestJson("/api/dictionary/sources"),select=$("msource"),previous=select.value;
    select.replaceChildren(new Option("All sources",""));
    result.sources.forEach(source=>select.add(new Option(source.name,source.id)));
    if([...select.options].some(option=>option.value===previous))select.value=previous;
    const list=$("sourceList");
    if(list){
      list.replaceChildren();
      result.sources.forEach(source=>{
        const row=document.createElement("div");row.className="source-row";
        const details=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("span");
        name.textContent=source.name;
        meta.textContent=`${source.kind==="dictionary"?"Dictionary":"Corpus"} · ${source.language} · ${source.words==null?"Not loaded yet":`${source.words.toLocaleString()} word forms`}`;
        details.append(name,meta);row.append(details);
        if(source.removable){
          const remove=document.createElement("button");remove.type="button";remove.className="small-button";remove.textContent="Remove";
          remove.onclick=async()=>{
            remove.disabled=true;
            try{
              const deleted=await requestJson("/api/dictionary/source",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({source:source.id})});
              $("sourceStatus").textContent=deleted.message;$("mstart").value=1;await refreshSources();
            }catch(error){$("sourceStatus").textContent=error.message;remove.disabled=false;}
          };
          row.append(remove);
        }
        list.append(row);
      });
    }
    if(result.loaded){
      $("dictcount").textContent=result.total_words.toLocaleString();
      $("sourcecount").textContent=result.sources.length.toLocaleString();
      $("mdupes").textContent=result.duplicates_removed.toLocaleString();
    }
  }catch(error){const status=$("sourceStatus");if(status)status.textContent=error.message;}
}
$("dictionaryImport").onclick=async()=>{
  const file=$("dictionaryFile").files[0],button=$("dictionaryImport"),status=$("sourceStatus");
  if(!file){status.textContent="Choose a vocabulary file first.";return;}
  const form=new FormData();form.append("file",file);form.append("kind",$("dictionaryKind").value);form.append("language",$("dictionaryLanguage").value);
  button.disabled=true;status.textContent="Importing and checking word forms…";
  try{
    const result=await requestJson("/api/dictionary/import",{method:"POST",body:form});
    $("dictionaryFile").value="";status.textContent=result.message+" Saved words are available to future scans and dictionary filters.";
    $("dictcount").textContent="—";$("sourcecount").textContent="—";$("mdupes").textContent="—";$("mstart").value=1;
    await refreshSources();
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
};
refreshSources();
refreshAiStatus();
updateSenseSearchButton();
