const $=id=>document.getElementById(id);
const PAGE_SIZE=100;
let currentStart=0,currentTotal=0,currentWords=[];
async function readJson(response){
  const type=response.headers.get('content-type')||'';
  if(!type.toLowerCase().includes('json'))throw Error(`The server returned a non-JSON page (HTTP ${response.status}). Please try again.`);
  const result=await response.json();if(!response.ok)throw Error(result.error||`Request failed (HTTP ${response.status}).`);return result;
}
async function post(url,data){return readJson(await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}));}
function dictionaryDownloadUrl(format,source=''){
  const query=new URLSearchParams({format});if(source)query.set('source',source);
  return `/api/dictionary/download?${query.toString()}`;
}
function dictionarySourceUrl(source,download=false){
  const query=new URLSearchParams({source});if(download)query.set('download','1');
  return `/api/dictionary/source/open?${query.toString()}`;
}
let activeEditorSource=null;
function updateSourceEditorCount(){
  const words=$('sourceWordsEditor').value.split(/\s+/).map(word=>word.trim().normalize('NFC')).filter(Boolean);
  $('sourceWordsCount').textContent=`Word count: ${new Set(words).size.toLocaleString()}`;
}
async function openSourceEditor(source){
  activeEditorSource=source;
  $('sourceEditorTitle').textContent=source.name;
  $('sourceEditorMeta').textContent='Loading words…';
  $('sourceEditorStatus').textContent='';
  $('sourceWordsEditor').value='';$('sourceWordsEditor').disabled=true;
  $('sourceWordsCount').textContent='Word count: —';$('sourceEditorSave').disabled=true;
  $('sourceEditorOriginal').href=dictionarySourceUrl(source.id,true);
  $('sourceEditorOriginal').hidden=false;
  $('sourceEditorNotice').hidden=true;$('sourceEditorSave').hidden=true;
  const dialog=$('sourceEditorDialog');if(!dialog.open)dialog.showModal();
  try{
    const result=await readJson(await fetch(`/api/dictionary/source/words?${new URLSearchParams({source:source.id})}`));
    $('sourceEditorMeta').textContent=`${result.language} · ${result.kind} · ${Number(result.word_count).toLocaleString()} unique words`;
    if(Array.isArray(result.words))$('sourceWordsEditor').value=result.words.join('\n');
    $('sourceWordsCount').textContent=`Word count: ${Number(result.word_count).toLocaleString()}`;
    $('sourceWordsEditor').disabled=!result.can_edit;
    $('sourceEditorSave').hidden=!result.can_edit;
    $('sourceEditorNotice').hidden=!result.can_edit;
    $('sourceEditorSave').disabled=!result.can_edit;
    if(!result.can_edit){
      $('sourceEditorStatus').textContent=Number(result.word_count)>Number(result.editor_limit)
        ?`This source is too large for in-page editing (limit ${Number(result.editor_limit).toLocaleString()}). Use Download words or Replace file.`
        :source.removable?'This source format can be viewed here but not edited in-page. Use Replace file to edit it.':'Built-in sources are read-only.';
    }
    if(Array.isArray(result.words))updateSourceEditorCount();
  }catch(error){$('sourceEditorMeta').textContent='Could not open this source.';$('sourceEditorStatus').textContent=error.message;}
}
function dictionaryFilters(){return {
  dictionary_mode:true,search:$('dictSearch').value.trim(),language:$('dictLanguage').value,
  word_length:$('dictLength').value.trim(),first_symbol:$('dictStarts').value.trim(),last_symbol:$('dictEnds').value.trim(),
  sense:$('dictSense').value,sense_method:$('dictSenseMethod').value,source:$('dictSource').value,word_kind:$('dictKind').value,
};}
function renderDictionaryWords(records){
  const grid=$('dictWords'),fragment=document.createDocumentFragment();currentWords=records.map(row=>row.word);
  records.forEach(record=>{
    const tile=document.createElement('div');tile.className='combination-tile dictionary-word-tile';tile.textContent=record.word;
    tile.title=`${record.verification} · ${record.source_names.join(', ')}`;fragment.append(tile);
  });
  grid.replaceChildren(fragment);$('dictCopy').disabled=!currentWords.length;
}
async function runDictionarySearch(start=0){
  const button=$('dictFind');button.disabled=true;$('dictStatus').textContent='Loading dictionary words…';
  const payload={...dictionaryFilters(),start,limit:PAGE_SIZE};
  try{
    const started=await post('/api/meaningful-search-jobs',payload);let job;
    while(true){
      await new Promise(resolve=>setTimeout(resolve,900));job=await readJson(await fetch('/api/meaningful-search-jobs/'+encodeURIComponent(started.job_id)));
      if(job.status==='complete')break;
      if(job.status==='failed')throw Error(job.error||'The dictionary search failed.');
      const count=job.total?` · ${Number(job.done||0).toLocaleString()} of ${Number(job.total).toLocaleString()}`:'';
      $('dictStatus').textContent=(job.stage||'Searching dictionary')+count+'…';
    }
    const result=job.result||{};currentStart=result.start||0;currentTotal=Number(result.total)||0;renderDictionaryWords(result.records||[]);
    $('dictionaryCount').textContent=`${currentTotal.toLocaleString()} matches`;
    $('dictPageInfo').textContent=currentTotal?`Showing ${(result.start+1).toLocaleString()}–${result.end.toLocaleString()} of ${currentTotal.toLocaleString()} words.`:'No words matched. Try a shorter search or remove a filter.';
    $('dictPrevious').disabled=currentStart===0;$('dictNext').disabled=!result.has_more;
    $('dictStatus').textContent=$('dictSense').value
      ?($('dictSenseMethod').value==='ai'?'Meaning matches classified by Gemini.':'Fast matches from dictionary meaning terms.')
      :'Matching dictionary forms.';
    await refreshSources();
  }catch(error){$('dictStatus').textContent=error.message;$('dictPageInfo').textContent='';$('dictWords').replaceChildren();$('dictCopy').disabled=true;}
  finally{button.disabled=false;}
}
async function refreshSources(){
  try{
    const result=await readJson(await fetch('/api/dictionary/sources'));
    const select=$('dictSource'),previous=select.value;select.replaceChildren(new Option('All sources',''));
    result.sources.forEach(source=>select.add(new Option(source.name,source.id)));
    if([...select.options].some(option=>option.value===previous))select.value=previous;
    $('sourceCount').textContent=`${result.sources.length.toLocaleString()} files`;
    const list=$('sourceList');list.replaceChildren();
    result.sources.forEach(source=>{
      const row=document.createElement('div');row.className='source-row';
      const details=document.createElement('div'),name=document.createElement('strong'),meta=document.createElement('span');
      name.textContent=source.name;meta.textContent=`${source.kind==='dictionary'?'Dictionary':'Corpus'} · ${source.language}${source.words==null?'':' · '+source.words.toLocaleString()+' words'}`;
      details.append(name,meta);row.append(details);
      const actions=document.createElement('div');actions.className='source-actions';
      const open=document.createElement('button');open.type='button';open.className='small-button open-source';open.textContent='Open';open.onclick=()=>openSourceEditor(source);actions.append(open);
      const download=document.createElement('a');download.className='small-button source-download';download.textContent='Download words';download.href=dictionaryDownloadUrl($('sourceDownloadFormat').value,source.id);actions.append(download);
      if(source.removable){
        const edit=document.createElement('button');edit.type='button';edit.className='small-button edit-source';edit.textContent='Replace file';
        const replacement=document.createElement('input');replacement.type='file';replacement.hidden=true;
        const extension=source.name.match(/\.[^.]+$/)?.[0]||'';replacement.accept=extension;
        replacement.onchange=async()=>{
          const file=replacement.files[0];if(!file)return;
          const form=new FormData();form.append('source',source.id);form.append('file',file);
          edit.disabled=true;$('sourceStatus').textContent=`Updating ${source.name}…`;
          try{const result=await readJson(await fetch('/api/dictionary/source/replace',{method:'POST',body:form}));$('sourceStatus').textContent=result.message;await refreshSources();}
          catch(error){$('sourceStatus').textContent=error.message;}
          finally{edit.disabled=false;replacement.value='';}
        };
        edit.onclick=()=>replacement.click();actions.append(edit,replacement);
        const remove=document.createElement('button');remove.type='button';remove.className='small-button delete-source';remove.textContent='Delete';remove.onclick=async()=>{
          if(!window.confirm(`Delete the imported source “${source.name}”?`))return;
          remove.disabled=true;
          try{const result=await readJson(await fetch('/api/dictionary/source',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({source:source.id})}));$('sourceStatus').textContent=result.message;await refreshSources();}
          catch(error){$('sourceStatus').textContent=error.message;remove.disabled=false;}
        };actions.append(remove);
      }
      row.append(actions);
      list.append(row);
    });
  }catch(error){$('sourceStatus').textContent=error.message;}
}
$('dictionaryImport').onclick=async()=>{
  const file=$('dictionaryFile').files[0],button=$('dictionaryImport');
  if(!file){$('sourceStatus').textContent='Choose a dictionary file first.';return;}
  const data=new FormData();data.append('file',file);data.append('kind',$('dictionaryKind').value);data.append('language',$('dictionaryLanguage').value);
  button.disabled=true;$('sourceStatus').textContent='Importing file and checking its word forms…';
  try{
    const result=await readJson(await fetch('/api/dictionary/import',{method:'POST',body:data}));
    $('dictionaryFile').value='';$('sourceStatus').textContent=result.message+' You can now search these words.';await refreshSources();
  }catch(error){$('sourceStatus').textContent=error.message;}
  finally{button.disabled=false;}
};
$('dictFind').onclick=()=>runDictionarySearch(0);
$('dictPrevious').onclick=()=>runDictionarySearch(Math.max(0,currentStart-PAGE_SIZE));
$('dictNext').onclick=()=>runDictionarySearch(currentStart+PAGE_SIZE);
$('dictCopy').onclick=async()=>{
  try{await navigator.clipboard.writeText(currentWords.join('\n'));$('dictStatus').textContent=`Copied ${currentWords.length.toLocaleString()} words.`;}
  catch{$('dictStatus').textContent='Could not access the clipboard. Select and copy the words manually.';}
};
$('sourceDownloadFormat').addEventListener('change',()=>{
  $('downloadAllDictionaryWords').href=dictionaryDownloadUrl($('sourceDownloadFormat').value);
  document.querySelectorAll('.source-download').forEach(link=>{
    const url=new URL(link.href,window.location.origin),source=url.searchParams.get('source');
    link.href=dictionaryDownloadUrl($('sourceDownloadFormat').value,source);
  });
});
$('sourceEditorClose').onclick=()=>$('sourceEditorDialog').close();
$('sourceWordsEditor').addEventListener('input',updateSourceEditorCount);
$('sourceEditorSave').onclick=async()=>{
  if(!activeEditorSource)return;
  if(!window.confirm('Saving replaces this source with a word-only list. Definitions and document formatting will be removed. Download the original first if you need to keep it. Continue?'))return;
  const button=$('sourceEditorSave');button.disabled=true;$('sourceEditorStatus').textContent='Saving edited word list…';
  try{
    const result=await post('/api/dictionary/source/words',{source:activeEditorSource.id,words:$('sourceWordsEditor').value});
    $('sourceEditorStatus').textContent=result.message;$('sourceEditorMeta').textContent=`${activeEditorSource.language} · ${activeEditorSource.kind} · ${Number(result.word_count).toLocaleString()} unique words`;
    $('sourceWordsCount').textContent=`Word count: ${Number(result.word_count).toLocaleString()}`;
    await refreshSources();
  }catch(error){$('sourceEditorStatus').textContent=error.message;}
  finally{button.disabled=false;}
};
$('dictSearch').addEventListener('keydown',event=>{if(event.key==='Enter')runDictionarySearch(0);});
$('dictSense').addEventListener('change',()=>{$('dictStatus').textContent=$('dictSense').value
  ?($('dictSenseMethod').value==='ai'?'Gemini will analyze matching words when you click Find words.':'Dictionary-definition matching is selected; Gemini is not needed.')
  :'';});
$('dictSenseMethod').addEventListener('change',()=>{$('dictStatus').textContent=$('dictSense').value
  ?($('dictSenseMethod').value==='ai'?'Gemini will analyze dictionary meanings and may use API quota.':'Fast dictionary-definition matching is selected; Gemini is not needed.')
  :'';});
refreshSources();
