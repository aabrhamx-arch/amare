const $=id=>document.getElementById(id);
const PAGE_SIZE=100;
let savedStart=0,savedTotal=0,savedBusy=false,scanWords=[],scanPage=0;
async function readJson(response){
  const type=response.headers.get('content-type')||'';
  if(!type.toLowerCase().includes('json'))throw Error(`The server returned a non-JSON page (HTTP ${response.status}). Please try again.`);
  const data=await response.json();if(!response.ok)throw Error(data.error||`Request failed (HTTP ${response.status}).`);return data;
}
async function post(url,data){return readJson(await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}));}
function savedFilters(){return {search:$('savedSearch').value.trim(),word_length:$('savedLength').value.trim(),starts_with:$('savedStarts').value.trim(),ends_with:$('savedEnds').value.trim()};}
function savedUrl(path,includePage=false){
  const params=new URLSearchParams(savedFilters());
  if(includePage){params.set('start',String(savedStart));params.set('limit',$('savedLimit').value);}
  return `${path}?${params.toString()}`;
}
function renderSavedWords(words){
  const grid=$('savedWordGrid'),fragment=document.createDocumentFragment();
  words.forEach(word=>{const tile=document.createElement('div');tile.className='combination-tile';tile.textContent=word;fragment.append(tile);});
  grid.replaceChildren(fragment);
}
async function loadSavedWords(reset=false){
  if(savedBusy)return;
  if(reset)savedStart=0;
  savedBusy=true;$('savedFind').disabled=true;$('savedStatus').textContent='Loading saved words…';
  try{
    const result=await readJson(await fetch(savedUrl('/api/saved-amharic-words',true)));
    savedTotal=Number(result.total)||0;renderSavedWords(result.words);
    $('savedPageInfo').textContent=savedTotal
      ?`Showing ${(result.start+1).toLocaleString()}–${result.end.toLocaleString()} of ${savedTotal.toLocaleString()} saved words.`
      :'No saved words match these filters yet.';
    $('savedPrevious').disabled=result.start<=0;$('savedNext').disabled=!result.has_more;
    $('savedDownload').disabled=savedTotal===0;
    $('savedCountBadge').textContent=`${savedTotal.toLocaleString()} words`;
    $('savedStatus').textContent=savedTotal?'Saved AI words from your database.':'No saved words match. Run an AI scan to start building your list.';
  }catch(error){$('savedStatus').textContent=error.message;$('savedCountBadge').textContent='Unavailable';}
  finally{savedBusy=false;$('savedFind').disabled=false;}
}
function renderScanPage(){
  const start=scanPage*PAGE_SIZE,page=scanWords.slice(start,start+PAGE_SIZE),grid=$('scanWords'),fragment=document.createDocumentFragment();
  page.forEach(word=>{const tile=document.createElement('div');tile.className='combination-tile';tile.textContent=word;fragment.append(tile);});
  grid.replaceChildren(fragment);$('scanResultArea').hidden=false;
  $('scanPageInfo').textContent=scanWords.length?`Showing ${start+1}–${start+page.length} of ${scanWords.length.toLocaleString()} words.`:'No meaningful words were found in this scan.';
  $('scanPrevious').disabled=scanPage===0;$('scanNext').disabled=start+PAGE_SIZE>=scanWords.length;$('scanDownload').disabled=!scanWords.length;
}
async function runMeaningfulScan(){
  const button=$('scanButton');button.disabled=true;$('scanStatus').textContent='Preparing your scan…';
  $('scanResultArea').hidden=true;scanWords=[];
  try{
    const data={alphabet:$('scanAlphabet').value,min_length:Number($('scanMin').value),max_length:Number($('scanMax').value)};
    const analysis=await post('/api/analyze',data);
    const selected=Number($('scanLength').value)||0;
    const total=analysis.counts.filter(item=>!selected||item.length===selected).reduce((sum,item)=>sum+item.count,0);
    if(!total)throw Error('No combinations fit these lengths.');
    localStorage.setItem('amareLastAlphabet',data.alphabet);localStorage.setItem('amareLastMin',String(data.min_length));localStorage.setItem('amareLastMax',String(data.max_length));
    const started=await post('/api/creative/write',{
      ...data,generated_length:selected||'',content_type:'recognize',language:'amharic',scope:'all',
      recognition_source:$('scanSource').value,prompt:'Recognize meaningful Amharic words from all generated combinations.',history:[]
    });
    if(!started.job_id)throw Error('The word-recognition scan could not be started.');
    const url='/api/creative/search-jobs/'+encodeURIComponent(started.job_id);let job,paused=false;
    while(true){
      await new Promise(resolve=>setTimeout(resolve,1200));job=await readJson(await fetch(url));
      if(job.status==='complete')break;
      if(job.status==='paused'){paused=true;break;}
      if(job.status==='failed')throw Error(job.error||'The scan failed.');
      $('scanStatus').textContent=`${job.stage||'Scanning combinations'} · ${Number(job.done||0).toLocaleString()} of ${Number(job.total||0).toLocaleString()}`;
    }
    const result=job.result||{};scanWords=(result.entries||[]).map(entry=>entry.word).filter(Boolean);scanPage=0;renderScanPage();
    const sourceLabel=$('scanSource').selectedOptions[0].textContent;
    $('scanSummary').textContent=`${scanWords.length.toLocaleString()} words · ${Number(result.dictionary_count||0).toLocaleString()} dictionary · ${Number(result.saved_count||0).toLocaleString()} reused · ${Number(result.ai_count||0).toLocaleString()} Gemini`;
    $('scanStatus').textContent=paused?`${sourceLabel} paused at ${Number(result.scanned_count||0).toLocaleString()} of ${Number(result.candidate_count||total).toLocaleString()}. ${job.error||''}`:`${sourceLabel} scan complete. Saved ${Number(result.newly_saved||0).toLocaleString()} new AI words.`;
    await loadSavedWords(true);
  }catch(error){$('scanStatus').textContent=error.message;}
  finally{button.disabled=false;}
}
function fillScanLengthOptions(min,max){
  const select=$('scanLength'),prior=select.value;select.replaceChildren(new Option('All lengths above',''));
  for(let size=min;size<=max;size++)select.add(new Option(`${size} symbols`,String(size)));
  if([...select.options].some(option=>option.value===prior))select.value=prior;
}
async function refreshScanLengthOptions(){
  try{
    const result=await post('/api/analyze',{alphabet:$('scanAlphabet').value,min_length:Number($('scanMin').value),max_length:Number($('scanMax').value)});
    fillScanLengthOptions(result.min_length,result.max_length);
  }catch{}
}
const oldAlphabet=localStorage.getItem('amareLastAlphabet');if(oldAlphabet)$('scanAlphabet').value=oldAlphabet;
if(localStorage.getItem('amareLastMin'))$('scanMin').value=localStorage.getItem('amareLastMin');
if(localStorage.getItem('amareLastMax'))$('scanMax').value=localStorage.getItem('amareLastMax');
refreshScanLengthOptions();
['scanAlphabet','scanMin','scanMax'].forEach(id=>$(id).addEventListener('change',refreshScanLengthOptions));
$('scanButton').onclick=runMeaningfulScan;
$('scanPrevious').onclick=()=>{scanPage=Math.max(0,scanPage-1);renderScanPage();};
$('scanNext').onclick=()=>{scanPage+=1;renderScanPage();};
$('scanDownload').onclick=async()=>{
  const button=$('scanDownload');button.disabled=true;
  try{
    const response=await fetch('/api/export-recognized',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({words:scanWords,format:'txt'})});
    if(!response.ok)throw Error((await response.json()).error||'Download failed.');
    const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='meaningful_amharic_words.txt';link.click();URL.revokeObjectURL(url);
  }catch(error){$('scanStatus').textContent=error.message;}
  finally{button.disabled=!scanWords.length;}
};
$('savedFind').onclick=()=>loadSavedWords(true);
$('savedClear').onclick=()=>{$('savedSearch').value='';$('savedLength').value='';$('savedStarts').value='';$('savedEnds').value='';loadSavedWords(true);};
$('savedPrevious').onclick=()=>{savedStart=Math.max(0,savedStart-Number($('savedLimit').value));loadSavedWords();};
$('savedNext').onclick=()=>{savedStart+=Number($('savedLimit').value);loadSavedWords();};
$('savedLimit').onchange=()=>loadSavedWords(true);
$('savedDownload').onclick=()=>{const link=document.createElement('a');link.href=savedUrl('/api/saved-amharic-words/download');link.hidden=true;document.body.append(link);link.click();link.remove();};
$('savedSearch').addEventListener('keydown',event=>{if(event.key==='Enter')loadSavedWords(true);});
loadSavedWords(true);
