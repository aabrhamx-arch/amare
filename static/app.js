const $=id=>document.getElementById(id);
const numericControl=(id,fallback)=>{const control=$(id);return control?(Number(control.value)||fallback):fallback;};
let analyzed=false, generatedTotal=0, meaningfulTotal=0, lastSuccessfulMeaningfulQuery=null, generatedCurrentWords=[];
const formats=[["docx","Word (.docx)"],["pdf","PDF"],["xlsx","Excel (.xlsx)"],["csv","CSV"],["txt","Text (.txt)"],["accdb","Access Database (.accdb)"]];
document.querySelectorAll(".format").forEach(select=>formats.forEach(([value,label])=>{
  const option=document.createElement("option"); option.value=value; option.textContent=label; select.appendChild(option);
}));

function payload(){return {alphabet:$("alphabet").value,min_length:Number($("min").value),max_length:Number($("max").value)}}
async function post(url,data){
  const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  return readJsonResponse(response);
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
  generatedCurrentWords=[];
  $("recognizeGenerated").disabled=true;
  $("copyRecognized").disabled=true;
  $("copyReview").disabled=true;
  $("downloadRecognized").disabled=true;
  $("recognizedResults").hidden=true;
  $("recognitionStatus").textContent="";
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
  generatedCurrentWords=[];
  $("recognizeGenerated").disabled=true;
  $("copyRecognized").disabled=true;
  $("copyReview").disabled=true;
  $("downloadRecognized").disabled=true;
  $("recognizedResults").hidden=true;
  $("recognitionStatus").textContent="";
  try{
    if(!analyzed)await runAnalysis();
    const start=Math.max(0,Number($("gstart").value)-1),limit=Number($("glimit").value);
    const query=$("gsearch").value.trim();
    const result=await post("/api/generated",{...payload(),start,limit,generated_length:$("glength").value,search_exact:query});
    generatedCurrentWords=result.result_rows.map(item=>item.combination);
    generatedTotal=result.total;showGeneratedTable(result.result_rows);
    $("recognizeGenerated").disabled=generatedCurrentWords.length===0;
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

function renderRecognitionGrid(container,words){
  const grid=$(container);grid.replaceChildren();
  words.forEach(word=>{
    const tile=document.createElement("div");tile.className="combination-tile";tile.textContent=word;
    grid.appendChild(tile);
  });
  grid.style.setProperty("--combination-columns",String(numericControl("gcolumns",10)));
}
async function recognizeGeneratedPage(){
  if(!generatedCurrentWords.length){$("recognitionStatus").textContent="Show a generated-combinations page first.";return;}
  const button=$("recognizeGenerated");button.disabled=true;$("copyRecognized").disabled=true;
  $("recognizedResults").hidden=true;
  $("recognitionStatus").textContent="Starting Amharic word recognition…";
  try{
    const started=await post("/api/creative/write",{
      ...payload(),generated_length:$("glength").value,content_type:"recognize",language:"amharic",scope:"automatic",
      prompt:"Recognize established Amharic words in the supplied generated combinations.",
      candidates:generatedCurrentWords,history:[]
    });
    if(!started.job_id)throw Error("The Amharic recognition job could not be started.");
    const jobUrl="/api/creative/search-jobs/"+encodeURIComponent(started.job_id);
    let job;
    while(true){
      await new Promise(resolve=>setTimeout(resolve,1200));
      job=await requestJson(jobUrl);
      if(job.status==="complete")break;
      if(job.status==="failed")throw Error(job.error||"Amharic word recognition failed.");
      const progress=job.total?" ("+Number(job.done||0).toLocaleString()+" of "+Number(job.total).toLocaleString()+")":"";
      $("recognitionStatus").textContent=(job.stage||"Checking Amharic words")+progress+"…";
    }
    const result=job.result||{},accepted=(result.entries||[]).map(entry=>entry.word).filter(Boolean);
    const review=Array.isArray(result.review_words)?result.review_words:[];
    renderRecognitionGrid("recognizedWords",accepted);
    renderRecognitionGrid("recognitionReview",review);
    $("recognizedResults").hidden=false;
    $("copyRecognized").disabled=accepted.length===0;
    $("copyReview").disabled=review.length===0;
    $("downloadRecognized").disabled=accepted.length===0;
    $("recognitionStatus").textContent="Gemini recognized "+accepted.length.toLocaleString()+" of "+generatedCurrentWords.length.toLocaleString()+" candidates; "+review.length.toLocaleString()+" need review.";
  }catch(error){$("recognitionStatus").textContent=error.message;}
  finally{button.disabled=generatedCurrentWords.length===0;}
}
$("recognizeGenerated").onclick=recognizeGeneratedPage;
$("copyRecognized").onclick=async()=>{
  const words=[...$("recognizedWords").querySelectorAll(".combination-tile")].map(tile=>tile.textContent);
  if(!words.length){$("recognitionStatus").textContent="There are no recognized words to copy.";return;}
  await copyText(words.join("\n"));$("recognitionStatus").textContent="Copied "+words.length.toLocaleString()+" Amharic words.";
};
$("copyReview").onclick=async()=>{
  const words=[...$("recognitionReview").querySelectorAll(".combination-tile")].map(tile=>tile.textContent);
  if(!words.length){$("recognitionStatus").textContent="There are no uncertain words to copy.";return;}
  await copyText(words.join("\n"));$("recognitionStatus").textContent="Copied "+words.length.toLocaleString()+" Amharic words for review.";
};
$("downloadRecognized").onclick=async()=>{
  const words=[...$("recognizedWords").querySelectorAll(".combination-tile")].map(tile=>tile.textContent);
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

const CREATIVE_HISTORY_KEY="amareCreativeHistory";
let creativeMessages=[];
try{
  const saved=JSON.parse(localStorage.getItem(CREATIVE_HISTORY_KEY)||"[]");
  if(Array.isArray(saved))creativeMessages=saved.filter(item=>item&&["user","assistant"].includes(item.role)&&typeof item.text==="string").slice(-30);
}catch{}
function saveCreativeMessages(){
  try{localStorage.setItem(CREATIVE_HISTORY_KEY,JSON.stringify(creativeMessages.slice(-30)));}catch{}
}
let creativeWordPageLoadingId=null;
function renderCreativeMessages(){
  const transcript=$("creativeTranscript"),fragment=document.createDocumentFragment();
  if(!transcript)return;
  creativeMessages.forEach(message=>{
    const card=document.createElement("article");card.className="creative-message "+message.role;
    const role=document.createElement("strong");
    role.textContent=message.role!=="assistant"?"You":message.mode==="dictionary-search"?"Dictionary search":"Dictionary writer";
    const text=document.createElement("p");text.textContent=message.role==="assistant"&&message.word_list_query?"Matching dictionary words:":message.text;
    card.append(role,text);
    if(message.role==="assistant"&&Array.isArray(message.detected_senses)&&message.detected_senses.length){
      const topics=document.createElement("p");topics.className="creative-topics";
      topics.textContent="Topic found in your prompt: "+message.detected_senses.join(" · ");
      card.appendChild(topics);
    }
    if(message.role==="assistant"&&Array.isArray(message.entries)&&message.entries.length){
      if(message.word_list_query){
        const wordCount=Number(message.words_used)||message.entries.length;
        const grid=document.createElement("div");grid.className="combination-grid word-list-grid";grid.setAttribute("role","list");
        message.entries.forEach(entry=>{
          const tile=document.createElement("div");tile.className="combination-tile word-list-tile";tile.setAttribute("role","listitem");
          const word=document.createElement("strong");word.textContent=entry.word;tile.appendChild(word);
          grid.appendChild(tile);
        });
        card.appendChild(grid);
        const start=Number(message.start)||0,end=start+message.entries.length;
        const pageInfo=document.createElement("p");pageInfo.className="word-list-page-info";
        pageInfo.textContent=`Showing ${wordCount?`${(start+1).toLocaleString()}–${end.toLocaleString()} of `:""}${wordCount.toLocaleString()} matching dictionary words.`;
        card.appendChild(pageInfo);
        const nav=document.createElement("div");nav.className="word-list-pager";
        const previous=document.createElement("button");previous.type="button";previous.textContent="Previous";
        previous.dataset.wordPage=message.id;previous.dataset.wordStart=String(Math.max(0,start-(Number(message.limit)||100)));
        previous.disabled=start<=0||creativeWordPageLoadingId===message.id;
        const next=document.createElement("button");next.type="button";next.textContent="Next";
        next.dataset.wordPage=message.id;next.dataset.wordStart=String(start+(Number(message.limit)||100));
        next.disabled=!message.has_more||creativeWordPageLoadingId===message.id;
        nav.append(previous,next);card.appendChild(nav);
      }else{
        const title=document.createElement("strong"),wordCount=Number(message.words_used)||message.entries.length;
        title.textContent=wordCount>message.entries.length
          ? `Dictionary word sources (showing ${message.entries.length} of ${wordCount.toLocaleString()})`
          : "Dictionary words and sources";
        const list=document.createElement("ul");
        message.entries.forEach(entry=>{
          const item=document.createElement("li");
          const gloss=entry.meaning&&entry.meaning!=="No imported gloss"?" — "+entry.meaning:"";
          const sources=entry.sources&&entry.sources.length?" · "+entry.sources.join(", "):"";
          item.textContent=entry.word+gloss+sources;list.appendChild(item);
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
      if(job.status==="failed")throw Error(job.error||"Dictionary word search failed.");
      const progress=job.total?` (${Number(job.done||0).toLocaleString()} of ${Number(job.total).toLocaleString()} words)`:"";
      $("creativeStatus").textContent=(job.stage||"Searching imported dictionary words and meanings")+progress+"…";
    }
  }
  return result;
}
async function loadCreativeWordPage(messageId,start){
  const message=creativeMessages.find(item=>item.id===messageId),query=message&&message.word_list_query;
  if(!query||creativeWordPageLoadingId)return;
  creativeWordPageLoadingId=messageId;renderCreativeMessages();
  $("creativeSend").disabled=true;
  $("creativeStatus").textContent="Loading the next dictionary word page…";
  try{
    const result=await completeCreativeJob({
      prompt:query.prompt,scope:"automatic",language:query.language,content_type:"words",
      sense_filter:query.sense_filter,word_length:query.word_length,start,
      limit:query.limit,history:[]
    });
    message.entries=Array.isArray(result.entries)?result.entries:[];
    message.text=result.text||"Dictionary search complete.";
    message.start=Number(result.start)||0;message.limit=Number(result.limit)||query.limit;
    message.has_more=Boolean(result.has_more);message.words_used=Number(result.words_used)||0;
    message.detected_senses=result.detected_senses||[];
    saveCreativeMessages();
    const first=message.words_used?message.start+1:0,last=message.start+message.entries.length;
    $("creativeStatus").textContent=message.words_used
      ? `Showing ${first.toLocaleString()}–${last.toLocaleString()} of ${message.words_used.toLocaleString()} matching dictionary words.`
      : "No matching dictionary words were found for these filters.";
  }catch(error){$("creativeStatus").textContent=error.message;}
  finally{creativeWordPageLoadingId=null;$("creativeSend").disabled=false;renderCreativeMessages();}
}
$("creativeTranscript").addEventListener("click",event=>{
  const button=event.target.closest("button[data-word-page]");
  if(button)loadCreativeWordPage(button.dataset.wordPage,Number(button.dataset.wordStart));
});
$("creativeClear").onclick=()=>{
  creativeMessages=[];saveCreativeMessages();renderCreativeMessages();
  $("creativeStatus").textContent="This browser’s chat history was cleared.";
};
function updateCreativeWordSourceButton(){
  const type=$("creativeType").value;
  $("creativeWordFilters").hidden=type!=="words";
  const labels={poem:"Write my poem",words:"Find related dictionary words",song:"Write my song",story:"Write my story","love-letter":"Write my love letter",speech:"Write my speech",quote:"Write my quote",motivation:"Write my message",chat:"Send chat message",report:"Create word report"};
  $("creativeSend").textContent=labels[type]||"Create writing";
}
for(const option of [...$("msense").options].slice(1))$("creativeSense").add(new Option(option.textContent,option.value));
for(let length=1;length<=40;length++)$("creativeWordLength").add(new Option(`${length} Ethiopic characters`,String(length)));
function isDictionarySearchRequest(prompt){
  const text=prompt.normalize("NFC");
  return /\b(?:find|show|list|search|look\s+up|give(?:\s+me)?)\b.{0,60}\b(?:words?|vocabulary|terms?)\b|\b(?:words?|vocabulary|terms?)\b.{0,50}\b(?:about|for|related\s+to|on)\b/i.test(text)
    ||/(?:ቃላት|ቃል).{0,50}(?:ፈልግ|አሳየኝ|ዘርዝር|አግኝ)|(?:ፈልግ|አሳየኝ|ዘርዝር|አግኝ).{0,50}(?:ቃላት|ቃል)/u.test(text);
}
$("creativeType").onchange=updateCreativeWordSourceButton;
updateCreativeWordSourceButton();
$("creativeSend").onclick=async()=>{
  const prompt=$("creativePrompt").value.trim(),button=$("creativeSend"),wordList=$("creativeType").value==="words";
  const senseFilter=wordList?$("creativeSense").value:"";
  const requestPrompt=prompt||(wordList?senseFilter:"");
  const explicitDictionarySearch=isDictionarySearchRequest(prompt);
  const dictionarySearch=wordList||(explicitDictionarySearch&&$("creativeType").value==="chat");
  const scope=wordList?"automatic":"filtered";
  const requestContentType=$("creativeType").value;
  if(!requestPrompt){$("creativeStatus").textContent=wordList?"Enter a topic or choose an emotion / sense first.":"Enter a writing request first.";return;}
  let words=[];
  if(scope==="filtered"){
    button.disabled=true;
    try{
      while(meaningfulLoading)await new Promise(resolve=>setTimeout(resolve,100));
      if(!lastSuccessfulMeaningfulQuery||lastSuccessfulMeaningfulQuery!==meaningfulQueryKey())await loadMeaningful();
    }finally{button.disabled=false;}
    if(!lastSuccessfulMeaningfulQuery||lastSuccessfulMeaningfulQuery!==meaningfulQueryKey()){
      $("creativeStatus").textContent=$("mstatus").textContent||"The current meaningful-word filter could not be applied.";return;
    }
    if(!meaningfulTotal){$("creativeStatus").textContent="The current filters have no matching words to write with.";return;}
  }
  const userText=prompt||(wordList?`Words for ${senseFilter}`:requestPrompt);
  creativeMessages.push({role:"user",text:userText});saveCreativeMessages();renderCreativeMessages();
  button.disabled=true;
  $("creativeStatus").textContent=scope==="filtered"
    ?"Gathering the current filtered meaningful dictionary words…"
    :dictionarySearch?"Searching the project dictionaries for matching words…"
    :scope==="automatic"?"Finding the topic in your prompt and writing…":"Checking selected dictionary words and writing…";
  try{
    const history=creativeMessages.slice(0,-1).slice(-8);
    const query={prompt:requestPrompt,sense_filter:senseFilter,word_length:wordList?$("creativeWordLength").value:"",limit:wordList?Number($("creativeWordLimit").value):100,language:$("creativeLanguage").value};
    const requestData={
      ...payload(),...meaningfulFilterPayload(),prompt:requestPrompt,words,scope,
      language:$("creativeLanguage").value,content_type:requestContentType,history
    };
    if(wordList)Object.assign(requestData,{sense_filter:query.sense_filter,word_length:query.word_length,start:0,limit:query.limit});
    const result=await completeCreativeJob(requestData);
    const usedCount=Number.isFinite(result.words_used)?result.words_used:(result.entries||[]).length;
    const assistantMessage={id:"word-list-"+Date.now()+"-"+Math.random().toString(36).slice(2),role:"assistant",text:result.text,entries:result.entries||[],words_used:usedCount,detected_senses:result.detected_senses||[],mode:result.mode||"creative-writing"};
    if(wordList)Object.assign(assistantMessage,{word_list_query:query,start:Number(result.start)||0,limit:Number(result.limit)||query.limit,has_more:Boolean(result.has_more)});
    creativeMessages.push(assistantMessage);
    saveCreativeMessages();renderCreativeMessages();$("creativePrompt").value="";
    if(result.mode==="dictionary-search"){
      if(usedCount){
        $("creativeStatus").textContent=wordList
          ?`Showing ${(Number(result.start||0)+1).toLocaleString()}–${(Number(result.start||0)+(result.entries||[]).length).toLocaleString()} of ${usedCount.toLocaleString()} matching dictionary words.`
          :"Found "+usedCount.toLocaleString()+" matching dictionary words. Meanings and sources are shown in the chat.";
      }else $("creativeStatus").textContent="No matching dictionary words were found. Try another sense or word length.";
    }else{
      const sourceLabel=scope==="automatic"?"prompt topic":scope==="filtered"?"current filter":"selection";
      const filteredCount=Number(result.filtered_words)||0;
      $("creativeStatus").textContent=scope==="filtered"&&filteredCount>usedCount
        ?`Created using ${usedCount.toLocaleString()} relevant words from all ${filteredCount.toLocaleString()} matching filtered dictionary words.`
        :"Created from "+usedCount.toLocaleString()+" project dictionary words using the "+sourceLabel+".";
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
      detail.textContent+=" · "+(source.language==="english"?"English":"Amharic");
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
  const data=new FormData();data.append("file",file);data.append("kind",$("importKind").value);data.append("language",$("importLanguage").value);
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
