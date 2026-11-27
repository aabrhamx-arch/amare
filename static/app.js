const $=id=>document.getElementById(id);
const numericControl=(id,fallback)=>{const control=$(id);return control?(Number(control.value)||fallback):fallback;};
let analyzed=false, generatedTotal=0, meaningfulTotal=0;
const formats=[["docx","Word (.docx)"],["pdf","PDF"],["xlsx","Excel (.xlsx)"],["csv","CSV"],["txt","Text (.txt)"],["accdb","Access Database (.accdb)"]];
document.querySelectorAll(".format").forEach(select=>formats.forEach(([value,label])=>{
  const option=document.createElement("option"); option.value=value; option.textContent=label; select.appendChild(option);
}));

function payload(){return {alphabet:$("alphabet").value,min_length:Number($("min").value),max_length:Number($("max").value)}}
async function post(url,data){
  const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  const result=await response.json(); if(!response.ok)throw Error(result.error||"Request failed"); return result;
}
async function requestJson(url,options){
  const response=await fetch(url,options); const result=await response.json();
  if(!response.ok)throw Error(result.error||"Request failed"); return result;
}
async function refreshAiStatus(){
  try{
    const result=await requestJson("/api/ai/status");
    $("aiStatus").textContent=result.configured
      ? `Gemini key detected (${result.model}). The key stays on the server.`
      : "Gemini is not linked yet. Set GEMINI_API_KEY for your Windows user, then search by sense.";
  }catch(error){$("aiStatus").textContent=`Gemini status unavailable: ${error.message}`;}
}
function markConfigurationChanged(){
  analyzed=false;
  $("status").textContent="Settings changed. Recalculate before viewing or exporting.";
}
["alphabet","min","max"].forEach(id=>$(id).addEventListener("input",markConfigurationChanged));

async function runAnalysis(){
  const result=await post("/api/analyze",payload()); analyzed=true; generatedTotal=result.total;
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
  $("gstart").value=1; $("mstart").value=1;
  return result;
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
  for(const [id,label] of [["mfirst","Any starting symbol"],["mlast","Any ending symbol"]]){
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

function showGeneratedTable(records){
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
  $("generated").replaceChildren(grid);
}
async function loadGenerated(){
  try{
    if(!analyzed)await runAnalysis();
    const start=Math.max(0,Number($("gstart").value)-1),limit=Number($("glimit").value);
    const query=$("gsearch").value.trim();
    const result=await post("/api/generated",{...payload(),start,limit,generated_length:$("glength").value,search_exact:query});
    generatedTotal=result.total;showGeneratedTable(result.result_rows);
    $("ginfo").textContent=query?(result.total?`Exact combination found at result ${result.result_rows[0].ordinal.toLocaleString()}.`:"No exact combination matches the supplied symbols and selected lengths."):`Showing ${(result.start+1).toLocaleString()}–${result.end.toLocaleString()} of ${result.total.toLocaleString()} generated combinations.`;
    $("gprev").disabled=start===0;$("gnext").disabled=!result.has_more;
  }catch(error){$("ginfo").textContent=error.message;}
}
$("generate").onclick=loadGenerated;
$("glength").onchange=()=>{$("gstart").value=1;loadGenerated();};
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

function meaningfulFilterPayload(){return {search:$("msearch").value,word_length:$("mlength").value,first_symbol:$("mfirst").value,last_symbol:$("mlast").value,sense:$("msense").value,source:$("msource").value,word_kind:$("mkind").value};}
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
    tile.setAttribute("aria-pressed","false");
    tile.textContent=item.word;
    tile.title=item.verification+": "+item.source_names.join(", ");
    tile.addEventListener("click",()=>{
      const selected=tile.getAttribute("aria-pressed")==="true";
      tile.setAttribute("aria-pressed",String(!selected));
      tile.classList.toggle("selected",!selected);
    });
    listItem.appendChild(tile);
    grid.appendChild(listItem);
  });
  $("meaningful").replaceChildren(grid);
}
async function loadMeaningful(){
  try{
    if(!analyzed)await runAnalysis();
    $("mstatus").textContent=$("msense").value
      ? "Gemini is classifying matching words by sense. First-time searches may take longer…"
      : "Loading vocabulary sources and checking matching forms…";
    const start=Math.max(0,Number($("mstart").value)-1),limit=Number($("mlimit").value);
    const result=await post("/api/meaningful",{...payload(),...meaningfulFilterPayload(),start,limit});
    meaningfulTotal=result.total;showMeaningfulGrid(result.records);
    $("mcount").textContent=result.total.toLocaleString();
    $("verifiedcount").textContent=result.verified_count.toLocaleString();
    $("corpuscount").textContent=result.corpus_count.toLocaleString();
    $("mstatus").textContent=`${result.total.toLocaleString()} matching forms found.`;
    $("minfo").textContent=result.total?`Showing ${(result.start+1).toLocaleString()}–${result.end.toLocaleString()} of ${result.total.toLocaleString()} matching words.`:"No dictionary forms match these symbols and filters.";
    $("mprev").disabled=start===0;$("mnext").disabled=!result.has_more;
    await refreshSources();
  }catch(error){
    meaningfulTotal=0;
    $("mstatus").textContent=error.message;
    $("minfo").textContent=error.message.includes("per-search limit")
      ?"No page loaded. Narrow the filters below 250,000 candidates, then search again."
      :"The previous page was cleared because this search did not complete.";
    $("meaningful").replaceChildren();
    $("mcount").textContent="—";$("verifiedcount").textContent="—";$("corpuscount").textContent="—";
    $("mstart").value=1;$("mprev").disabled=true;$("mnext").disabled=true;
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
      status.textContent=job.total?`${job.stage}: ${job.done.toLocaleString()} of ${job.total.toLocaleString()} (${job.percent}%).`:`${job.stage}…`;
      await new Promise(resolve=>setTimeout(resolve,1000));
      job=(await requestJson(`/api/export-jobs/${job.id}`)).job;
    }
    if(job.status!=="complete")throw Error(job.error||"Export failed.");
    progress.value=100;status.textContent=`Export ready: ${job.total.toLocaleString()} records. Download starting.`;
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
$("mdownload").onclick=()=>startExportJob("meaningful",$("mformat").value,meaningfulFilterPayload(),$("mdownload"),$("mexportStatus"),$("mprogress"));

async function refreshSources(){
  try{
    const result=await requestJson("/api/dictionary/sources"),select=$("msource"),previous=select.value;
    select.replaceChildren(new Option("All sources",""));
    result.sources.forEach(source=>select.add(new Option(source.name,source.id)));
    if([...select.options].some(option=>option.value===previous))select.value=previous;
    const list=$("sourceList");list.replaceChildren();
    result.sources.forEach(source=>{
      const row=document.createElement("div");row.className="source-row";
      const label=document.createElement("div"),title=document.createElement("strong"),detail=document.createElement("span");
      title.textContent=source.name;detail.textContent=`${source.words==null?"Not loaded yet":source.words.toLocaleString()+" unique forms"} · ${source.kind==="corpus"?"corpus-derived":"dictionary source"}`;
      label.append(title,detail);row.appendChild(label);
      if(source.removable){const remove=document.createElement("button");remove.type="button";remove.textContent="Remove";remove.addEventListener("click",()=>removeSource(source.id));row.appendChild(remove);}
      list.appendChild(row);
    });
    if(result.loaded){
      $("dictcount").textContent=result.total_words.toLocaleString();
      $("sourcecount").textContent=result.sources.length.toLocaleString();
      $("mdupes").textContent=result.duplicates_removed.toLocaleString();
    }
  }catch(error){$("sourceStatus").textContent=error.message;}
}
async function removeSource(source){
  if(!confirm("Remove this imported vocabulary file from the project?"))return;
  try{
    const result=await requestJson("/api/dictionary/source",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({source})});
    $("sourceStatus").textContent=result.message;await refreshSources();markConfigurationChanged();
  }catch(error){$("sourceStatus").textContent=error.message;}
}
$("dictionaryForm").addEventListener("submit",async event=>{
  event.preventDefault();const file=$("dictionaryFile").files[0];
  if(!file){$("sourceStatus").textContent="Choose a vocabulary file first.";return;}
  const data=new FormData();data.append("file",file);data.append("kind",$("importKind").value);
  $("sourceStatus").textContent="Importing vocabulary file…";
  try{
    const result=await requestJson("/api/dictionary/import",{method:"POST",body:data});
    $("sourceStatus").textContent=result.message;$("dictionaryFile").value="";await refreshSources();
    if(analyzed){await runAnalysis();await loadMeaningful();}
  }catch(error){$("sourceStatus").textContent=error.message;}
});
refreshSources();
refreshAiStatus();
updateSenseSearchButton();
