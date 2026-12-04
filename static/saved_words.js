const $=id=>document.getElementById(id);
let savedStart=0,savedTotal=0,savedBusy=false;
function savedFilters(){
  return {
    search:$('savedSearch').value.trim(),
    word_length:$('savedLength').value.trim(),
    starts_with:$('savedStarts').value.trim(),
    ends_with:$('savedEnds').value.trim(),
  };
}
function savedUrl(path,includePage=false){
  const params=new URLSearchParams(savedFilters());
  if(includePage){params.set('start',String(savedStart));params.set('limit',$('savedLimit').value);}
  return `${path}?${params.toString()}`;
}
async function loadSavedWords(reset=false){
  if(savedBusy)return;
  if(reset)savedStart=0;
  savedBusy=true;$('savedFind').disabled=true;$('savedStatus').textContent='Loading saved words…';
  try{
    const response=await fetch(savedUrl('/api/saved-amharic-words',true));
    const contentType=response.headers.get('content-type')||'';
    if(!contentType.toLowerCase().includes('json'))throw Error(`The server returned a non-JSON page (HTTP ${response.status}). Please try again.`);
    const result=await response.json();
    if(!response.ok)throw Error(result.error||`Request failed (HTTP ${response.status}).`);
    savedTotal=Number(result.total)||0;
    const grid=$('savedWordGrid');grid.replaceChildren();
    result.words.forEach(word=>{
      const tile=document.createElement('div');tile.className='combination-tile';tile.textContent=word;grid.append(tile);
    });
    const shown=result.end-result.start;
    $('savedPageInfo').textContent=savedTotal
      ?`Showing ${(result.start+1).toLocaleString()}–${result.end.toLocaleString()} of ${savedTotal.toLocaleString()} saved words.`
      :'No saved words match these filters yet.';
    $('savedPrevious').disabled=result.start<=0;
    $('savedNext').disabled=!result.has_more;
    $('savedStatus').textContent=savedTotal?`${savedTotal.toLocaleString()} saved AI words in the database.`:'Run an AI or dictionary + AI scan to add words to this list.';
    $('savedDownload').disabled=savedTotal===0;
  }catch(error){$('savedStatus').textContent=error.message;}
  finally{savedBusy=false;$('savedFind').disabled=false;}
}
$('savedFind').onclick=()=>loadSavedWords(true);
$('savedClear').onclick=()=>{
  $('savedSearch').value='';$('savedLength').value='';$('savedStarts').value='';$('savedEnds').value='';
  loadSavedWords(true);
};
$('savedPrevious').onclick=()=>{savedStart=Math.max(0,savedStart-Number($('savedLimit').value));loadSavedWords();};
$('savedNext').onclick=()=>{savedStart+=Number($('savedLimit').value);loadSavedWords();};
$('savedLimit').onchange=()=>loadSavedWords(true);
$('savedDownload').onclick=()=>{
  const link=document.createElement('a');link.href=savedUrl('/api/saved-amharic-words/download');link.hidden=true;
  document.body.append(link);link.click();link.remove();
};
loadSavedWords(true);
